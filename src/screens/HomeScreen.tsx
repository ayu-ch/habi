// ─────────────────────────────────────────────────────────────
// HOME — time-slot picker, today's plan (interactive task cards),
// momentum tiles and the evening forecast.
// ─────────────────────────────────────────────────────────────
import React, { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SLOT_META, SLOT_NAMES, yen } from '../data/seed';
import { TODAY_ISO } from '../logic/clock';
import { daysSinceSeen } from '../logic/seen';
import { useSocial } from '../social/useSocial';
import { useStore } from '../store/useStore';
import { C, EASE, FONT, osw, SCREEN_PAD, TINTS } from '../theme';
import { AngledCard } from '../components/AngledCard';
import { AnimatedPressable, PrimaryButton, SectionHeading, SkewTag } from '../components/bits';
import { Halftone } from '../components/primitives';
import type { Task } from '../types';

interface Disp {
  rot: number;
  op: number;
  interactive: boolean;
  sh: { dx: number; dy: number; color: string } | undefined;
  strike: boolean;
  mark: string;
  markCol: string;
  markBg: string;
  markLabel: string;
  amt: string;
  tint: string;
  unit: string;
  tag: string;
  hasYen: boolean;
  yenStr: string;
  hasBond: boolean;
  bondStr: string;
  slotName: string;
}

const TaskCard = React.memo(function TaskCard({ t, d, onAct, onEdit }: { t: Task; d: Disp; onAct: () => void; onEdit: () => void }) {
  const rot = useSharedValue(d.rot);
  const lift = useSharedValue(0);
  const pIn = () => {
    if (!d.interactive) return;
    rot.value = withTiming(0, { duration: 160, easing: EASE });
    lift.value = withTiming(1, { duration: 160, easing: EASE });
  };
  const pOut = () => {
    rot.value = withTiming(d.rot, { duration: 200, easing: EASE });
    lift.value = withTiming(0, { duration: 200, easing: EASE });
  };
  const anim = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }, { translateX: lift.value * -2 }, { translateY: lift.value * -2 }],
    opacity: d.op,
  }));

  return (
    <Animated.View style={anim}>
      <AngledCard shape="leftLow" r={5} fill={C.card} stroke={C.white} strokeWidth={2} shadow={d.sh}>
        <View style={{ flexDirection: 'row' }}>
          <AnimatedPressable
            onPress={onAct}
            onPressIn={pIn}
            onPressOut={pOut}
            disabled={!d.interactive}
            accessibilityRole="button"
            accessibilityState={{ disabled: !d.interactive, checked: t.done }}
            accessibilityLabel={`${t.title}${t.done ? ', completed' : d.interactive ? ', tap to complete' : ', locked'}`}
            style={{ flex: 1, flexDirection: 'row', minWidth: 0 }}
          >
            {/* tint amount column */}
            <View style={{ width: 54, backgroundColor: d.tint, alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 20, color: C.white, transform: [{ skewX: '-7deg' }] }}>{d.amt}</Text>
              <Text style={{ fontFamily: FONT.mono, fontSize: 7, letterSpacing: 0.6, color: 'rgba(255,255,255,0.85)' }}>{d.unit}</Text>
            </View>
            {/* body */}
            <View style={{ flex: 1, paddingHorizontal: 10, paddingTop: 11, paddingBottom: 12, minWidth: 0 }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 16, lineHeight: 21, letterSpacing: 0.3, color: C.white, textDecorationLine: d.strike ? 'line-through' : 'none' }}>
                {t.title}
              </Text>
              <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted, marginTop: 3, lineHeight: 16 }}>{t.sub}</Text>
              <View style={{ flexDirection: 'row', gap: 5, marginTop: 9, flexWrap: 'wrap', alignItems: 'center' }}>
                <SkewTag label={d.tag} bg={C.white} fg={C.ink} />
                {d.hasYen ? <SkewTag label={d.yenStr} bg={C.orange} fg={C.white} /> : null}
                {d.hasBond ? <SkewTag label={d.bondStr} bg={C.wine} fg={C.white} /> : null}
                <SkewTag label={d.slotName} bg="transparent" fg={C.muted} border={C.muted} />
              </View>
            </View>
          </AnimatedPressable>
          {/* right controls */}
          <View style={{ width: 34, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.18)' }}>
            <Pressable onPress={onAct} disabled={!d.interactive} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
              <View style={{ width: 19, height: 19, borderWidth: 2, borderColor: d.markCol, backgroundColor: d.markBg, alignItems: 'center', justifyContent: 'center', transform: [{ skewX: '-9deg' }] }}>
                <Text style={{ fontFamily: FONT.anton, fontSize: 13, lineHeight: 15, color: C.white }}>{d.mark}</Text>
              </View>
              <Text style={{ fontFamily: FONT.mono, fontSize: 6, letterSpacing: 0.6, fontWeight: '700', color: d.markCol }}>{d.markLabel}</Text>
            </Pressable>
            <Pressable onPress={onEdit} style={{ height: 30, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1, color: C.muted }}>···</Text>
            </Pressable>
          </View>
        </View>
      </AngledCard>
    </Animated.View>
  );
});

export function HomeScreen() {
  const waitingInvites = useSocial((s) => s.incoming.filter((i) => i.status === 'pending').length);
  const setScreen = useStore((s) => s.setScreen);
  const stats = useStore((s) => s.stats);
  const tasks = useStore((s) => s.tasks);
  const links = useStore((s) => s.links);
  const wallet = useStore((s) => s.wallet);
  const slot = useStore((s) => s.slot);
  const settings = useStore((s) => s.settings);
  const setSlot = useStore((s) => s.setSlot);
  const completeTask = useStore((s) => s.completeTask);
  const openTask = useStore((s) => s.openTask);
  const linkOf = useStore((s) => s.linkOf);

  const lock = settings.slotLock;
  const slotSpent = (sl: number) => tasks.some((t) => t.date === TODAY_ISO && t.slot === sl && t.done);

  const todays = useMemo(() => tasks.filter((t) => t.date === TODAY_ISO), [tasks]);
  const doneToday = todays.filter((t) => t.done).length;

  const planNow = useMemo(
    () =>
      todays
        .filter((t) => t.slot === slot)
        .map((t, i) => {
          const blocked = lock && slotSpent(t.slot) && !t.done;
          const si = stats.findIndex((s) => s.id === t.stat);
          const bonds = t.linkIds.map((id) => linkOf(id)).filter(Boolean);
          const interactive = !(t.done || blocked);
          const d: Disp = {
            rot: i % 2 ? 0.7 : -0.9,
            op: t.done ? 0.5 : blocked ? 0.34 : 1,
            interactive,
            sh: interactive ? { dx: 5, dy: 5, color: 'rgba(228,19,43,0.9)' } : undefined,
            strike: t.done,
            mark: t.done ? '✓' : blocked ? '—' : '',
            markCol: t.done ? C.red : C.muted,
            markBg: t.done ? C.red : 'transparent',
            markLabel: t.done ? 'DONE' : blocked ? 'LOCKED' : 'TAP',
            amt: '+' + t.amt,
            tint: TINTS[si % TINTS.length],
            unit: stats[si].name.slice(0, 4),
            tag: stats[si].name,
            hasYen: !!t.yen,
            yenStr: yen(t.yen),
            hasBond: bonds.length > 0,
            bondStr:
              bonds.length === 1
                ? bonds[0]!.name.split(' ')[0] + ' +14'
                : bonds.length > 1
                  ? bonds.length + ' PEOPLE +14'
                  : '',
            slotName: blocked ? 'SLOT SPENT' : SLOT_NAMES[t.slot] + (t.time ? ' · ' + t.time : ''),
          };
          return { t, d };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todays, slot, lock, stats, links],
  );

  const totalDone = tasks.filter((t) => t.done).length;
  const tended = links.filter((l) => daysSinceSeen(l) <= 7).length;

  const momentum = [
    { label: 'TASKS DONE', value: String(totalDone), note: totalDone ? 'and counting' : 'none yet', ghost: String(totalDone), col: C.white },
    { label: 'WALLET', value: yen(wallet), note: wallet < 0 ? 'in the red' : wallet > 0 ? 'in hand' : 'empty', ghost: '¥', col: wallet < 0 ? C.red : C.white },
    { label: 'BONDS', value: `${tended} / ${links.length}`, note: links.length === 0 ? 'none yet' : tended < links.length ? 'someone is slipping' : 'all current', ghost: String(links.length), col: C.white },
    { label: 'TODAY', value: `${doneToday} / ${todays.length}`, note: todays.length === 0 ? 'nothing planned' : doneToday >= todays.length ? 'day cleared' : 'still open', ghost: String(doneToday), col: C.white },
  ];

  const remaining = todays.length - doneToday;
  const forecast =
    todays.length === 0
      ? 'Nothing planned for today yet. Add a task to get the day moving.'
      : remaining <= 0
        ? 'Everything planned for today is done. The evening is yours.'
        : `${remaining} task${remaining === 1 ? '' : 's'} left today. Chip away before it closes.`;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={SCREEN_PAD} showsVerticalScrollIndicator={false}>
      {waitingInvites ? (
        <Pressable onPress={() => setScreen('invites')} accessibilityRole="button" accessibilityLabel={`${waitingInvites} hangout invites waiting`} style={{ marginBottom: 16 }}>
          <AngledCard shape="leftLow" r={4} fill={C.red} stroke={C.white} strokeWidth={2} shadow={{ dx: 4, dy: 4, color: C.white }} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, paddingVertical: 10 }}>
            <Text style={{ flex: 1, fontFamily: FONT.anton, fontSize: 15, letterSpacing: 0.6, color: C.white }}>
              {waitingInvites} HANGOUT {waitingInvites === 1 ? 'INVITE' : 'INVITES'} WAITING
            </Text>
            <Text style={{ fontFamily: FONT.monoB, fontSize: 10, letterSpacing: 1, color: C.white }}>VIEW ›</Text>
          </AngledCard>
        </Pressable>
      ) : null}
      {/* slot picker */}
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
        {SLOT_NAMES.map((n, i) => {
          const on = i === slot;
          const spent = lock && slotSpent(i);
          return (
            <Pressable
              key={n}
              onPress={() => setSlot(i)}
              style={{
                flex: 1,
                paddingVertical: 9,
                borderWidth: 2,
                borderColor: C.white,
                backgroundColor: on ? C.red : spent ? 'rgba(255,255,255,0.1)' : C.card,
                transform: [{ skewX: '-9deg' }],
                ...(on ? { shadowColor: C.white } : null),
              }}
            >
              <View style={{ transform: [{ skewX: '9deg' }], alignItems: 'flex-start', paddingHorizontal: 4 }}>
                <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1, color: on ? C.white : C.muted }}>{n}</Text>
                <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 0.8, color: on ? C.white : C.muted, opacity: 0.7, marginTop: 1 }}>
                  {spent ? 'SPENT' : SLOT_META[i]}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <SectionHeading
        label="TODAY'S PLAN"
        labelBg={C.white}
        labelFg={C.ink}
        ruleColor={C.red}
        rotate={-1.4}
        right={<Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.muted }}>{`${doneToday}/${todays.length} DONE`}</Text>}
        style={{ marginBottom: 13 }}
      />

      <View style={{ gap: 12 }}>
        {planNow.map(({ t, d }) => (
          <TaskCard key={t.id} t={t} d={d} onAct={() => completeTask(t)} onEdit={() => openTask(t)} />
        ))}
        {planNow.length === 0 ? (
          <View style={{ borderWidth: 2, borderColor: C.muted3, borderStyle: 'dashed', paddingVertical: 22, paddingHorizontal: 16, alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 17, color: C.muted2, letterSpacing: 0.5 }}>NOTHING PLANNED FOR THIS SLOT</Text>
            <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted3, marginTop: 4 }}>An empty slot is a wasted one.</Text>
          </View>
        ) : null}
      </View>

      <PrimaryButton label="+ NEW TASK" onPress={() => openTask(null)} style={{ marginTop: 13 }} />

      <SectionHeading label="MOMENTUM" labelBg={C.red} labelFg={C.white} ruleColor={C.white} rotate={1.2} style={{ marginTop: 26, marginBottom: 13 }} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 11 }}>
        {momentum.map((m) => (
          <AngledCard key={m.label} shape="rightLow" r={4} fill={C.card} stroke={C.white} strokeWidth={2} style={{ width: '47%', flexGrow: 1, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 13, overflow: 'hidden' }}>
            <Text style={{ position: 'absolute', top: -16, right: -10, fontFamily: FONT.anton, fontSize: 58, color: C.white, opacity: 0.05 }}>{m.ghost}</Text>
            <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.4, color: C.muted }}>{m.label}</Text>
            <Text style={{ fontFamily: FONT.anton, fontSize: 24, lineHeight: 30, marginTop: 3, color: m.col, transform: [{ skewX: '-6deg' }] }}>{m.value}</Text>
            <Text style={{ fontFamily: osw(500), fontSize: 11, color: C.red, marginTop: 1 }}>{m.note}</Text>
          </AngledCard>
        ))}
      </View>

      <AngledCard shape="leftBias" r={7} fill={C.red} style={{ marginTop: 24, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 18, overflow: 'hidden' }}>
        <Halftone width={370} height={120} color={C.ink} cell={10} dot={1.4} opacity={0.28} />
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 2, color: C.ink }}>EVENING FORECAST</Text>
        <Text style={{ fontFamily: osw(500), fontSize: 15, lineHeight: 21, color: C.white, marginTop: 5 }}>{forecast}</Text>
      </AngledCard>
    </ScrollView>
  );
}
