// ─────────────────────────────────────────────────────────────
// MENU TRIGGER — the floating current-screen tag + MENU button, and
// the TALK button (bottom-left) that opens the talk agent.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAgent } from '../agent/useAgent';
import { useStore } from '../store/useStore';
import { C, FONT } from '../theme';
import { AnimatedPressable } from '../components/bits';
import { usePress } from '../components/primitives';
import type { ScreenId } from '../types';

const NAMES: Record<ScreenId, string> = {
  home: 'HOME',
  stats: 'SOCIAL STATS',
  links: 'SOCIAL LINKS',
  cal: 'CALENDAR',
  money: 'WALLET',
  invites: 'INVITES',
};

export function MenuTrigger() {
  const insets = useSafeAreaInsets();
  const screen = useStore((s) => s.screen);
  const toggleMenu = useStore((s) => s.toggleMenu);
  const showTalk = useAgent((s) => s.show);
  const press = usePress(-3, -3);
  const talkPress = usePress(-3, -3);

  return (
    <>
      <AnimatedPressable onPress={showTalk} onPressIn={talkPress.onPressIn} onPressOut={talkPress.onPressOut} accessibilityRole="button" accessibilityLabel="Talk to the agent" style={[{ position: 'absolute', bottom: insets.bottom + 24, left: 16, zIndex: 60 }, talkPress.style]}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 5, top: 5, right: -5, bottom: -5, backgroundColor: C.red, transform: [{ skewX: '-10deg' }] }} />
        <View style={{ width: 72, height: 62, borderWidth: 2, borderColor: C.white, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', transform: [{ skewX: '-10deg' }] }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.5, color: C.white, transform: [{ skewX: '10deg' }] }}>TALK</Text>
        </View>
      </AnimatedPressable>
      <View style={{ position: 'absolute', bottom: insets.bottom + 24, right: 16, zIndex: 60, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ backgroundColor: C.white, paddingHorizontal: 6, paddingVertical: 3, transform: [{ skewX: '-10deg' }] }}>
          <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.4, color: C.ink, transform: [{ skewX: '10deg' }] }}>{NAMES[screen]}</Text>
        </View>
        <AnimatedPressable onPress={toggleMenu} onPressIn={press.onPressIn} onPressOut={press.onPressOut} accessibilityRole="button" accessibilityLabel="Open menu" style={press.style}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 5, top: 5, right: -5, bottom: -5, backgroundColor: C.white, transform: [{ skewX: '-10deg' }] }} />
          <View style={{ width: 72, height: 62, borderWidth: 2, borderColor: C.white, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', transform: [{ skewX: '-10deg' }] }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.5, color: C.white, transform: [{ skewX: '10deg' }] }}>MENU</Text>
          </View>
        </AnimatedPressable>
      </View>
    </>
  );
}
