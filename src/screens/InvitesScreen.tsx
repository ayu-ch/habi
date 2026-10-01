// ─────────────────────────────────────────────────────────────
// INVITES — hangout invites between people who use the app: your
// profile (name + whether friends can find you), invites waiting for
// you (ACCEPT adds the task to your day), and invites you've sent.
// ─────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SLOT_NAMES } from '../data/seed';
import { shortDate } from '../logic/clock';
import { reportError } from '../lib/report';
import { NAME_MAX, type Invite } from '../social/api';
import { useSocial } from '../social/useSocial';
import { useStore } from '../store/useStore';
import { C, FONT, osw, SCREEN_PAD } from '../theme';
import { AngledCard } from '../components/AngledCard';
import { Chip, PrimaryButton, SectionHeading, SkewTag } from '../components/bits';
import { FieldLabel, TextField } from '../components/form';

const STATUS_COL: Record<Invite['status'], string> = { pending: C.muted, accepted: C.green, declined: C.red, cancelled: C.muted3 };

const when = (inv: Invite) => `${shortDate(inv.task.date)} · ${SLOT_NAMES[inv.task.slot]}${inv.task.time ? ' ' + inv.task.time : ''}`;

/** Small slanted action button (ACCEPT / DECLINE / CANCEL). */
function ActionChip({ label, primary, busy, onPress }: { label: string; primary?: boolean; busy?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" accessibilityLabel={label} style={{ opacity: busy ? 0.5 : 1 }}>
      <View style={{ backgroundColor: primary ? C.red : 'transparent', borderWidth: 2, borderColor: primary ? C.white : C.muted3, paddingHorizontal: 12, paddingVertical: 7, transform: [{ skewX: '-9deg' }] }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 13, letterSpacing: 1, color: primary ? C.white : C.muted, transform: [{ skewX: '9deg' }] }}>{label}</Text>
      </View>
    </Pressable>
  );
}

function InviteCard({ inv, incoming }: { inv: Invite; incoming: boolean }) {
  const { accept, decline, cancel } = useSocial();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      reportError(e, 'invite action');
      setErr('Didn’t go through — check your connection.');
    } finally {
      setBusy(false);
    }
  };
  const pending = inv.status === 'pending';

  return (
    <AngledCard shape="leftLow" r={4} fill={C.card} stroke={pending ? C.white : C.muted3} strokeWidth={2} shadow={incoming && pending ? { dx: 4, dy: 4, color: 'rgba(228,19,43,0.85)' } : undefined} style={{ paddingHorizontal: 13, paddingTop: 12, paddingBottom: 11, opacity: pending ? 1 : 0.6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        <SkewTag label={incoming ? `FROM ${inv.fromName.toUpperCase()}` : inv.status.toUpperCase()} bg={incoming ? C.red : 'transparent'} fg={incoming ? C.white : STATUS_COL[inv.status]} border={incoming ? undefined : STATUS_COL[inv.status]} />
      </View>
      <Text style={{ fontFamily: FONT.anton, fontSize: 18, color: C.white, marginTop: 6 }}>{inv.task.title}</Text>
      <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 1, color: C.muted, marginTop: 2 }}>{when(inv)}</Text>
      {inv.task.note ? <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted, marginTop: 4, lineHeight: 16 }}>{inv.task.note}</Text> : null}
      {pending ? (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
          {incoming ? (
            <>
              <ActionChip label="ACCEPT" primary busy={busy} onPress={run(() => accept(inv))} />
              <ActionChip label="DECLINE" busy={busy} onPress={run(() => decline(inv))} />
            </>
          ) : (
            <ActionChip label="CANCEL" busy={busy} onPress={run(() => cancel(inv))} />
          )}
          {busy ? <ActivityIndicator color={C.red} size="small" /> : null}
        </View>
      ) : null}
      {err ? <Text style={{ fontFamily: FONT.mono, fontSize: 9, color: C.red, marginTop: 6 }}>▸ {err}</Text> : null}
    </AngledCard>
  );
}

function ProfileCard() {
  const { profile, saveProfile } = useSocial();
  const [name, setName] = useState<string | undefined>(undefined); // undefined = untouched (falls back to saved name)
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!profile) return <ActivityIndicator color={C.red} style={{ marginVertical: 12 }} />;

  const shown = name ?? profile.name;
  const dirty = name !== undefined && name.trim() && name.trim() !== profile.name;
  const save = async (p: { name: string; discoverable: boolean }) => {
    setBusy(true);
    setErr(null);
    try {
      await saveProfile(p);
      setName(undefined);
    } catch (e) {
      reportError(e, 'save profile');
      setErr('Couldn’t save — check your connection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AngledCard shape="leftLow" r={4} fill={C.card} stroke={C.white} strokeWidth={2} style={{ paddingHorizontal: 13, paddingTop: 12, paddingBottom: 13, gap: 12 }}>
      <View>
        <FieldLabel>YOUR NAME (FRIENDS SEE THIS)</FieldLabel>
        <TextField value={shown} onChangeText={setName} placeholder="Your name" />
        {dirty ? <PrimaryButton label={busy ? 'SAVING…' : 'SAVE NAME'} onPress={() => !busy && save({ name: shown, discoverable: profile.discoverable })} style={{ marginTop: 10 }} /> : null}
        {shown.length > NAME_MAX ? <Text style={{ fontFamily: FONT.mono, fontSize: 9, color: C.red, marginTop: 4 }}>▸ MAX {NAME_MAX} CHARACTERS</Text> : null}
      </View>
      <View>
        <FieldLabel>CAN FRIENDS FIND YOU BY EMAIL?</FieldLabel>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Chip label="PUBLIC" on={profile.discoverable} onPress={() => !busy && !profile.discoverable && save({ ...profile, discoverable: true })} style={{ flex: 1 }} />
          <Chip label="PRIVATE" on={!profile.discoverable} tone={C.muted3} onPress={() => !busy && profile.discoverable && save({ ...profile, discoverable: false })} style={{ flex: 1 }} />
        </View>
        <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2, marginTop: 5, lineHeight: 15 }}>
          {profile.discoverable
            ? 'Friends who know your email can link you to a bond and send you invites. They only ever see your name — never your tasks, notes or journal.'
            : 'Nobody can find you or send you new invites. Invites already sent still show here.'}
        </Text>
      </View>
      {err ? <Text style={{ fontFamily: FONT.mono, fontSize: 9, color: C.red }}>▸ {err}</Text> : null}
    </AngledCard>
  );
}

export function InvitesScreen() {
  const authed = useStore((s) => s.authed);
  const openAuth = useStore((s) => s.openAuth);
  const { incoming, sent, error } = useSocial();
  const waiting = incoming.filter((i) => i.status === 'pending');

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={SCREEN_PAD} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 9, marginBottom: 7 }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 38, lineHeight: 41, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.red, textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 0 }}>
          HANGOUT{'\n'}INVITES
        </Text>
        <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 1.2, color: C.muted, paddingBottom: 5 }}>{waiting.length} WAITING</Text>
      </View>
      <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted, marginBottom: 16, lineHeight: 17 }}>
        Plan something with a friend who uses the app. When they accept, it lands on their day too.
      </Text>

      {!authed ? (
        <View style={{ borderWidth: 2, borderColor: C.muted3, borderStyle: 'dashed', paddingVertical: 22, paddingHorizontal: 16, alignItems: 'center', gap: 12 }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 17, color: C.white }}>SIGN IN TO USE INVITES</Text>
          <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted, textAlign: 'center' }}>Invites go between accounts, so both of you need to be signed in.</Text>
          <PrimaryButton label="SIGN IN" onPress={openAuth} />
        </View>
      ) : (
        <>
          {error ? <Text style={{ fontFamily: FONT.mono, fontSize: 10, color: C.red, marginBottom: 12 }}>▸ {error}</Text> : null}

          <SectionHeading label="FOR YOU" right={<Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.muted }}>{waiting.length}</Text>} style={{ marginBottom: 12 }} />
          <View style={{ gap: 12 }}>
            {waiting.map((inv) => (
              <InviteCard key={inv.id} inv={inv} incoming />
            ))}
            {!waiting.length ? (
              <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted3 }}>Nothing waiting. Invites from friends show up here.</Text>
            ) : null}
          </View>

          <SectionHeading label="SENT" labelBg={C.wine} labelFg={C.white} ruleColor={C.white} style={{ marginTop: 26, marginBottom: 12 }} />
          <View style={{ gap: 10 }}>
            {sent.map((inv) => (
              <InviteCard key={inv.id} inv={inv} incoming={false} />
            ))}
            {!sent.length ? (
              <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted3, lineHeight: 17 }}>
                To invite someone: link their bond to their account (edit the bond → LINK ACCOUNT), then add a task with them and keep SEND AS INVITE on.
              </Text>
            ) : null}
          </View>

          <SectionHeading label="YOUR PROFILE" style={{ marginTop: 26, marginBottom: 12 }} />
          <ProfileCard />
        </>
      )}
    </ScrollView>
  );
}
