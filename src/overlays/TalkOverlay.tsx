// ─────────────────────────────────────────────────────────────
// TALK — the full-screen chat with the talk agent. Say (tap MIC — the agent
// hears you directly) or type what you'll do or how the day went; the agent
// replies and proposes changes as cards you tick and APPLY. Nothing is
// written until you apply.
// ─────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { firebaseReady } from '../firebaseConfig';
import { describe } from '../agent/apply';
import { useAgent } from '../agent/useAgent';
import { useVoiceInput, type VoicePhase } from '../agent/useVoiceInput';
import type { ChatItem, Route } from '../agent/types';
import { useStore } from '../store/useStore';
import { C, FONT, osw } from '../theme';
import { AngledCard } from '../components/AngledCard';
import { PrimaryButton, SkewTag } from '../components/bits';
import { Enter, Halftone } from '../components/primitives';

const QUICK = [
  { label: 'PLAN TODAY', text: 'Plan the rest of my day.' },
  { label: 'DAILY RECALL', text: "Let's do my daily recall." },
  { label: 'DEBRIEF', text: 'How did I do this week?' },
  { label: 'PLAN MY WEEK', text: 'Plan my next few days.' },
];

function TopButton({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ borderWidth: 2, borderColor: on ? C.white : C.muted3, backgroundColor: on ? C.red : 'transparent', paddingHorizontal: 9, paddingVertical: 6, transform: [{ skewX: '-9deg' }] }}>
      <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1, color: on ? C.white : C.muted, transform: [{ skewX: '9deg' }] }}>{label}</Text>
    </Pressable>
  );
}

/** MIC: tap to record, tap again to stop and send it to the agent. */
function MicButton({ phase, seconds, disabled, onPress }: { phase: VoicePhase; seconds: number; disabled: boolean; onPress: () => void }) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (phase === 'recording') pulse.value = withRepeat(withTiming(0.55, { duration: 600 }), -1, true);
    else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
  }, [phase, pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  const recording = phase === 'recording';
  const label = recording ? `■ ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : 'MIC';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || phase === 'reading'}
      accessibilityRole="button"
      accessibilityLabel={recording ? 'Stop and send' : 'Record your voice'}
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: recording ? C.white : C.red, transform: [{ skewX: '-9deg' }] }} />
      <Animated.View style={[{ minWidth: 64, alignItems: 'center', backgroundColor: recording ? C.red : C.ink, borderWidth: 2, borderColor: C.white, paddingHorizontal: 12, paddingVertical: 11, transform: [{ skewX: '-9deg' }] }, recording ? pulseStyle : null]}>
        {phase === 'reading' ? (
          <ActivityIndicator color={C.white} size="small" style={{ height: 22 }} />
        ) : (
          <Text style={{ fontFamily: FONT.anton, fontSize: 15, letterSpacing: 1, color: C.white, transform: [{ skewX: '9deg' }] }}>{label}</Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

function Proposals({ item, index }: { item: ChatItem; index: number }) {
  const toggle = useAgent((s) => s.toggle);
  const apply = useAgent((s) => s.apply);
  const dismiss = useAgent((s) => s.dismiss);
  const pending = item.status === 'pending';
  const count = item.picks?.filter(Boolean).length ?? 0;

  return (
    <View style={{ marginTop: 12, gap: 9 }}>
      {item.proposals!.map((p, k) => {
        const d = describe(p);
        const on = !!item.picks?.[k];
        const lit = pending ? on : item.status === 'applied' && on;
        return (
          <Enter key={p.id} type="swipe" delay={k * 50}>
            <Pressable
              disabled={!pending}
              onPress={() => toggle(index, k)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: !pending }}
              accessibilityLabel={`${d.tag}: ${d.title}. ${d.meta}`}
              style={{ opacity: lit ? 1 : 0.5 }}
            >
              <AngledCard shape="leftLow" r={4} fill={C.card} stroke={lit ? C.white : C.muted3} strokeWidth={2} shadow={lit ? { dx: 4, dy: 4, color: 'rgba(228,19,43,0.85)' } : undefined} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 11, paddingTop: 11, paddingBottom: 10 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                    <SkewTag label={d.tag} bg={lit ? C.red : C.muted3} fg={C.white} />
                    <Text style={{ flex: 1, fontFamily: FONT.anton, fontSize: 14, color: C.white }} numberOfLines={1}>{d.title}</Text>
                  </View>
                  <Text style={{ fontFamily: osw(300), fontSize: 12, lineHeight: 16, color: C.muted, marginTop: 4 }}>{d.meta}</Text>
                </View>
                <View style={{ width: 20, height: 20, borderWidth: 2, borderColor: on ? C.white : C.muted3, backgroundColor: on ? C.red : 'transparent', alignItems: 'center', justifyContent: 'center', transform: [{ skewX: '-9deg' }] }}>
                  {on ? <Text style={{ fontFamily: FONT.anton, fontSize: 12, lineHeight: 15, color: C.white }}>✓</Text> : null}
                </View>
              </AngledCard>
            </Pressable>
          </Enter>
        );
      })}
      {pending ? (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 6 }}>
          <PrimaryButton label={count ? `APPLY ${count}` : 'NOTHING PICKED'} onPress={() => (count ? apply(index) : dismiss(index))} style={{ flex: 1 }} />
          <Pressable onPress={() => dismiss(index)} style={{ paddingHorizontal: 14, paddingVertical: 12, borderWidth: 2, borderColor: C.muted3, transform: [{ skewX: '-9deg' }] }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1, color: C.muted, transform: [{ skewX: '9deg' }] }}>SKIP</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1.4, color: item.status === 'applied' ? C.green : C.muted2 }}>
          {item.status === 'applied' ? '▸ APPLIED' : item.status === 'replaced' ? '▸ REPLACED BELOW' : '▸ SKIPPED'}
        </Text>
      )}
    </View>
  );
}

/**
 * Which model answered, e.g. "▸ JEV → FAST · 190 MS", or with the
 * self-hosted tier "▸ JEV → FAST · QWEN3-8B · 190 MS". When the
 * self-hosted model was cold or down: "▸ SELF-HOSTED COLD → GEMINI-…".
 */
function RouteTag({ route }: { route: Route }) {
  const label = route.fallback
    ? `▸ SELF-HOSTED ${route.fallback.toUpperCase()} → ${route.model.toUpperCase()}`
    : route.backend === 'vllm'
      ? `▸ JEV → ${route.tier.toUpperCase()} · ${route.model.toUpperCase()}${route.ms != null ? ` · ${route.ms} MS` : ''}`
      : route.smartLimited
        ? `▸ JEV → SMART · DAILY LIMIT, FAST USED`
        : route.ms != null
          ? `▸ JEV → ${route.tier.toUpperCase()} · ${route.ms} MS`
          : `▸ ${route.tier.toUpperCase()} MODEL`;
  return <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.2, color: route.tier === 'fast' ? C.muted : C.red, marginTop: 5 }}>{label}</Text>;
}

function Bubble({ item, index }: { item: ChatItem; index: number }) {
  if (item.role === 'user') {
    const clock = item.voice != null ? `${Math.floor(item.voice / 60)}:${String(item.voice % 60).padStart(2, '0')}` : '';
    return (
      <View style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: C.white, paddingHorizontal: 12, paddingVertical: 8, transform: [{ skewX: '-6deg' }] }}>
        <View style={{ transform: [{ skewX: '6deg' }] }}>
          {item.voice != null ? (
            <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.2, color: C.red, marginBottom: item.text ? 3 : 0 }}>▸ VOICE · {clock}</Text>
          ) : null}
          {item.text ? <Text style={{ fontFamily: osw(400), fontSize: 14, lineHeight: 19, color: C.ink }}>{item.text}</Text> : null}
        </View>
      </View>
    );
  }
  return (
    <View style={{ alignSelf: 'stretch' }}>
      <View style={{ flexDirection: 'row', gap: 9 }}>
        <View style={{ width: 4, backgroundColor: C.red }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: osw(300), fontSize: 15, lineHeight: 21, color: C.white }}>{item.text}</Text>
          {item.route ? <RouteTag route={item.route} /> : null}
        </View>
      </View>
      {item.proposals?.length ? <Proposals item={item} index={index} /> : null}
    </View>
  );
}

export function TalkOverlay() {
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollView>(null);
  const [draft, setDraft] = useState('');
  const { items, busy, error, voice, hide, reset, send, sendVoice, toggleVoice } = useAgent();
  const mic = useVoiceInput(sendVoice);
  const authed = useStore((s) => s.authed);
  const openAuth = useStore((s) => s.openAuth);

  const submit = (text: string) => {
    if (!text.trim() || busy) return;
    setDraft('');
    send(text);
  };

  const ready = firebaseReady && authed;

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 78, backgroundColor: C.ink }}>
      <Halftone width={500} height={1000} color={C.white} cell={8} dot={1.1} opacity={0.07} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* header */}
        <View style={{ paddingTop: insets.top + 12, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 3, borderBottomColor: C.white, flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 2, color: C.muted }}>SAY WHAT YOU'LL DO · OR HOW IT WENT</Text>
            <Enter type="swipe">
              <Text style={{ fontFamily: FONT.anton, fontSize: 34, lineHeight: 40, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.red, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>TALK</Text>
            </Enter>
          </View>
          <TopButton label={voice ? 'VOICE ON' : 'VOICE OFF'} on={voice} onPress={toggleVoice} />
          {items.length ? <TopButton label="NEW" onPress={reset} /> : null}
          <TopButton label="✕" onPress={hide} />
        </View>

        {!ready ? (
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 26, gap: 14 }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 24, color: C.white, transform: [{ skewX: '-8deg' }] }}>
              {firebaseReady ? 'SIGN IN TO TALK' : 'CLOUD NOT SET UP'}
            </Text>
            <Text style={{ fontFamily: osw(300), fontSize: 14, lineHeight: 20, color: C.muted }}>
              {firebaseReady
                ? 'The agent runs in the cloud on your account, so it needs you signed in.'
                : 'The agent runs as a Firebase Cloud Function. Add your Firebase config to .env, then see README-AGENT.md.'}
            </Text>
            {firebaseReady ? <PrimaryButton label="SIGN IN" onPress={openAuth} /> : null}
          </View>
        ) : (
          <>
            <ScrollView
              ref={scroller}
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 16, gap: 16, flexGrow: 1 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              // Follow the conversation: new messages, "thinking", and transcripts filling in all grow the content.
              onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}
            >
              {!items.length ? (
                <View style={{ gap: 8, marginTop: 8 }}>
                  <Text style={{ fontFamily: osw(300), fontSize: 15, lineHeight: 22, color: C.white }}>
                    Tell me what you're doing — “gym at 6 tomorrow with Ren”, “chem exam Friday 9am”, “spent 800 on lunch”. Or tell me how today went and I'll log it to your bonds and journal.
                  </Text>
                  <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 1, color: C.muted2 }}>▸ TIP: TAP MIC, TALK, TAP AGAIN — IT REPLIES RIGHT AWAY</Text>
                </View>
              ) : null}
              {items.map((it, i) => (
                <Enter key={i} type={it.role === 'user' ? 'swipe' : 'rise'}>
                  <Bubble item={it} index={i} />
                </Enter>
              ))}
              {busy ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ActivityIndicator color={C.red} size="small" />
                  <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 2, color: C.muted }}>THINKING…</Text>
                </View>
              ) : null}
              {error ? <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 0.6, color: C.red }}>▸ {error}</Text> : null}
            </ScrollView>

            {/* quick prompts */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8, gap: 7 }}>
              {QUICK.map((q) => (
                <Pressable key={q.label} disabled={busy} onPress={() => submit(q.text)} style={{ borderWidth: 1, borderColor: C.muted3, backgroundColor: C.card, paddingHorizontal: 10, paddingVertical: 7, opacity: busy ? 0.4 : 1, transform: [{ skewX: '-9deg' }] }}>
                  <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1, color: C.white, transform: [{ skewX: '9deg' }] }}>{q.label}</Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* composer */}
            {mic.error ? <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 0.6, color: C.red, paddingHorizontal: 16, paddingBottom: 6 }}>▸ {mic.error}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 4, paddingBottom: insets.bottom + 12 }}>
              <MicButton phase={mic.phase} seconds={mic.seconds} disabled={busy} onPress={mic.toggle} />
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={mic.phase === 'recording' ? 'Listening…' : mic.phase === 'reading' ? 'Sending…' : 'Tap MIC and talk, or type…'}
                placeholderTextColor={C.muted2}
                selectionColor={C.red}
                multiline
                maxLength={4000}
                style={{ flex: 1, maxHeight: 110, backgroundColor: C.card, borderWidth: 2, borderColor: C.white, color: C.white, fontFamily: osw(400), fontSize: 15, paddingHorizontal: 11, paddingTop: 10, paddingBottom: 10 }}
              />
              <Pressable onPress={() => submit(draft)} disabled={busy || mic.phase !== 'idle' || !draft.trim()} accessibilityRole="button" accessibilityLabel="Send" style={{ opacity: busy || mic.phase !== 'idle' || !draft.trim() ? 0.4 : 1 }}>
                <View style={{ backgroundColor: C.red, borderWidth: 2, borderColor: C.white, paddingHorizontal: 14, paddingVertical: 11, transform: [{ skewX: '-9deg' }] }}>
                  <Text style={{ fontFamily: FONT.anton, fontSize: 15, letterSpacing: 1, color: C.white, transform: [{ skewX: '9deg' }] }}>SEND</Text>
                </View>
              </Pressable>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
