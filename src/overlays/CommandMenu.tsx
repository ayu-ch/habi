// ─────────────────────────────────────────────────────────────
// COMMAND MENU — the full-screen navigation takeover: sweeping red
// bands, staggered "cut-in" menu items and a quick-stats footer.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { yen } from '../data/seed';
import { DATE_MMDD, DAY_OF_YEAR, TODAY_ISO, YEAR_LEN } from '../logic/clock';
import type { ScreenId } from '../types';
import { useStore } from '../store/useStore';
import { C, FONT } from '../theme';
import { Halftone, useProgress } from '../components/primitives';
import { SyncPill } from '../components/SyncBanner';
import { useSocial } from '../social/useSocial';

const DEFS: { label: string; num: string; id: ScreenId; size: number }[] = [
  { label: 'HOME', num: '01', id: 'home', size: 36 },
  { label: 'SOCIAL STATS', num: '02', id: 'stats', size: 30 },
  { label: 'SOCIAL LINKS', num: '03', id: 'links', size: 30 },
  { label: 'CALENDAR', num: '04', id: 'cal', size: 32 },
  { label: 'WALLET', num: '05', id: 'money', size: 32 },
  { label: 'INVITES', num: '06', id: 'invites', size: 30 },
];

function MenuItem({ def, active, index, onPress }: { def: (typeof DEFS)[number]; active: boolean; index: number; onPress: () => void }) {
  const p = useProgress(40 + index * 50, 320);
  const anim = useAnimatedStyle(() => {
    const v = p.value;
    const tx = v < 0.7 ? interpolate(v, [0, 0.7], [34, -4]) : interpolate(v, [0.7, 1], [-4, 0]);
    const sk = v < 0.7 ? interpolate(v, [0, 0.7], [-14, 2]) : interpolate(v, [0.7, 1], [2, 0]);
    return { opacity: Math.min(1, v / 0.7), transform: [{ translateX: tx }, { skewX: `${sk}deg` }] };
  });
  const rot = index % 2 ? -1.4 : 1.1;

  return (
    <Animated.View style={anim}>
      <Pressable onPress={onPress} style={{ paddingHorizontal: 18, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1, color: active ? C.white : C.muted }}>{active ? '▸ ' + def.num : def.num}</Text>
        <View style={{ backgroundColor: active ? C.white : 'transparent', paddingHorizontal: active ? 10 : 0, paddingTop: active ? 1 : 0, paddingBottom: active ? 4 : 0, transform: [{ skewX: '-9deg' }, { rotate: `${rot}deg` }] }}>
          <Text
            style={{
              fontFamily: FONT.anton,
              fontSize: def.size,
              lineHeight: Math.round(def.size * 1.22),
              letterSpacing: 0.5,
              color: active ? C.ink : C.white,
              transform: [{ skewX: '9deg' }],
              ...(active ? null : { textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }),
            }}
          >
            {def.label}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export function CommandMenu() {
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const screen = useStore((s) => s.screen);
  const wallet = useStore((s) => s.wallet);
  const links = useStore((s) => s.links);
  const tasks = useStore((s) => s.tasks);
  const setScreen = useStore((s) => s.setScreen);
  const toggleMenu = useStore((s) => s.toggleMenu);
  const authed = useStore((s) => s.authed);
  const userEmail = useStore((s) => s.userEmail);
  const openAuth = useStore((s) => s.openAuth);
  const waitingInvites = useSocial((s) => s.incoming.filter((i) => i.status === 'pending').length);

  const todays = tasks.filter((t) => t.date === TODAY_ISO);
  const doneToday = todays.filter((t) => t.done).length;

  const band = useProgress(0, 420);
  const bandStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (band.value - 1) * 430 }, { skewX: '-12deg' }] }));
  const band2 = useProgress(40, 480);
  const band2Style = useAnimatedStyle(() => ({ transform: [{ translateX: (band2.value - 1) * 430 }, { skewX: '-12deg' }] }));

  const purse = [
    { label: 'WALLET', value: yen(wallet) },
    { label: 'BONDS', value: String(links.length) },
    { label: 'TODAY', value: `${doneToday}/${todays.length}` },
  ];

  return (
    <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 85, backgroundColor: C.ink, overflow: 'hidden' }}>
      <Halftone width={500} height={1000} color={C.white} cell={8} dot={1.2} opacity={0.13} />
      <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: -110, width: 310, backgroundColor: C.red }, bandStyle]} />
      <Animated.View style={[{ position: 'absolute', top: 0, left: 196, width: 14, height: Math.max(120, winH - (insets.bottom + 200)), backgroundColor: C.white }, band2Style]} />
      <Text style={{ position: 'absolute', bottom: 150, right: -30, fontFamily: FONT.anton, fontSize: 190, lineHeight: 210, color: C.white, opacity: 0.07, transform: [{ skewX: '-9deg' }] }}>01</Text>

      <View style={{ position: 'absolute', top: insets.top + 20, left: 18 }}>
        <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 4, color: C.white }}>MENU</Text>
        <Text style={{ fontFamily: FONT.anton, fontSize: 15, letterSpacing: 2, color: C.ink, marginTop: 3 }}>{DATE_MMDD} · DAY {DAY_OF_YEAR}/{YEAR_LEN}</Text>
      </View>

      <View style={{ position: 'absolute', top: insets.top + 86, left: 0, right: 0, gap: 4 }}>
        {DEFS.map((def, i) => (
          <MenuItem key={def.id} def={def.id === 'invites' && waitingInvites ? { ...def, label: `INVITES · ${waitingInvites}` } : def} index={i} active={screen === def.id} onPress={() => setScreen(def.id)} />
        ))}
      </View>

      <View style={{ position: 'absolute', bottom: insets.bottom + 126, left: 18, right: 18 }}>
        <View style={{ height: 3, backgroundColor: C.white, marginBottom: 11 }} />
        <View style={{ flexDirection: 'row', gap: 9 }}>
          {purse.map((q) => (
            <View key={q.label} style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.2, color: C.muted }}>{q.label}</Text>
              <Text style={{ fontFamily: FONT.anton, fontSize: 18, color: C.white, transform: [{ skewX: '-7deg' }], marginTop: 1 }}>{q.value}</Text>
            </View>
          ))}
        </View>
      </View>

      <Pressable onPress={() => (authed ? signOut(auth) : openAuth())} style={{ position: 'absolute', bottom: insets.bottom + 44, right: 18, alignItems: 'flex-end' }}>
        <SyncPill />
        {authed && userEmail ? (
          <Text style={{ fontFamily: FONT.mono, fontSize: 7, letterSpacing: 0.5, color: C.muted2, marginBottom: 4, maxWidth: 150 }} numberOfLines={1}>{userEmail}</Text>
        ) : null}
        <View style={{ borderWidth: 2, borderColor: authed ? C.muted3 : C.white, backgroundColor: authed ? 'transparent' : C.red, paddingHorizontal: 16, paddingVertical: 11, transform: [{ skewX: '-10deg' }] }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 15, letterSpacing: 1.5, color: authed ? C.muted : C.white, transform: [{ skewX: '10deg' }] }}>{authed ? 'SIGN OUT' : 'SIGN IN'}</Text>
        </View>
      </Pressable>

      <Pressable onPress={toggleMenu} style={{ position: 'absolute', bottom: insets.bottom + 44, left: 18 }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.red, transform: [{ skewX: '-10deg' }] }} />
        <View style={{ backgroundColor: C.white, paddingHorizontal: 20, paddingVertical: 11, transform: [{ skewX: '-10deg' }] }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 15, letterSpacing: 1.5, color: C.ink, transform: [{ skewX: '10deg' }] }}>✕ CLOSE</Text>
        </View>
      </Pressable>
    </View>
  );
}
