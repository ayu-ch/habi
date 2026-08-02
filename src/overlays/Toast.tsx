// ─────────────────────────────────────────────────────────────
// TOAST — the transient reward flash. Enters, holds, then leaves,
// timed to match the store's 1.9s auto-clear.
// ─────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useStore } from '../store/useStore';
import { C, EASE, FONT } from '../theme';

export function Toast() {
  const toast = useStore((s) => s.toast);
  const p = useSharedValue(0);

  useEffect(() => {
    // in (≈340ms) → hold → out (≈340ms), total ~1.9s.
    p.value = withSequence(
      withTiming(1, { duration: 340, easing: EASE }),
      withDelay(1220, withTiming(2, { duration: 340, easing: EASE })),
    );
  }, [p, toast?.big, toast?.small]);

  const anim = useAnimatedStyle(() => {
    // phase 0→1 = enter, 1→2 = exit
    const enter = Math.min(1, p.value);
    const exit = Math.max(0, p.value - 1);
    const opacity = enter * (1 - exit);
    const ty = (1 - enter) * 16 - exit * 12;
    const skew = -8 + enter * 4; // -8 → -4
    return { opacity, transform: [{ translateY: ty }, { skewX: `${skew}deg` }] };
  });

  if (!toast) return null;

  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 116, zIndex: 80, alignItems: 'center' }}>
      <Animated.View style={[{ backgroundColor: C.white, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 9 }, anim]}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 5, top: 5, right: -5, bottom: -5, backgroundColor: C.red, zIndex: -1 }} />
        <Text style={{ fontFamily: FONT.anton, fontSize: 17, color: C.red, transform: [{ skewX: '4deg' }] }}>{toast.big}</Text>
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1.4, color: C.ink, transform: [{ skewX: '4deg' }] }}>{toast.small}</Text>
      </Animated.View>
    </View>
  );
}
