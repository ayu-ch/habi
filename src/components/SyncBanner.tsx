// ─────────────────────────────────────────────────────────────
// A thin banner shown only when signed in AND something needs the
// user's attention: offline (changes are safe locally) or a sync
// error (will retry). "syncing"/"synced" are shown quietly in the
// menu instead, to avoid flicker on every edit.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useStore } from '../store/useStore';
import { C, FONT } from '../theme';

export function SyncBanner() {
  const authed = useStore((s) => s.authed);
  const status = useStore((s) => s.syncStatus);

  if (!authed || (status !== 'offline' && status !== 'error')) return null;

  const offline = status === 'offline';
  return (
    <Animated.View
      entering={FadeInUp.duration(200)}
      exiting={FadeOutUp.duration(200)}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 7,
        paddingVertical: 4,
        backgroundColor: offline ? '#241B1C' : C.red,
      }}
    >
      <View style={{ width: 6, height: 6, backgroundColor: offline ? C.muted : C.white, transform: [{ rotate: '45deg' }] }} />
      <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.2, color: offline ? C.muted : C.white }}>
        {offline ? 'OFFLINE · SAVED ON THIS DEVICE' : 'SYNC FAILED · WILL RETRY'}
      </Text>
    </Animated.View>
  );
}

/** Compact colored dot + label for the command menu. */
export function SyncPill() {
  const authed = useStore((s) => s.authed);
  const status = useStore((s) => s.syncStatus);
  if (!authed) return null;

  const map: Record<string, { c: string; t: string }> = {
    syncing: { c: '#E4A712', t: 'SYNCING…' },
    synced: { c: C.green, t: 'SYNCED' },
    offline: { c: C.muted, t: 'OFFLINE' },
    error: { c: C.red, t: 'SYNC ERROR' },
    idle: { c: C.muted, t: '' },
  };
  const s = map[status] ?? map.idle;
  if (!s.t) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 }}>
      <View style={{ width: 6, height: 6, backgroundColor: s.c }} />
      <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1, color: s.c }}>{s.t}</Text>
    </View>
  );
}
