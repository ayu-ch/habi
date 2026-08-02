// ─────────────────────────────────────────────────────────────
// Low-level visual primitives shared across the app:
//   Skew        – P5 slanted box that keeps its content upright
//   HardShadow  – crisp offset drop-shadow (no blur) for rectangles
//   Enter       – on-mount entrance animation (rise / swipe / fade)
//   Halftone    – tiling dot field, optionally drifting
//   usePress    – press-in "lift" feedback for tactile buttons
// All animation runs on the UI thread via Reanimated.
// ─────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg';
import { EASE } from '../theme';

// ── Skew ─────────────────────────────────────────────────────
export function Skew({
  angle = -9,
  children,
  style,
}: {
  angle?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ transform: [{ skewX: `${angle}deg` }] }, style]}>
      <View style={{ transform: [{ skewX: `${-angle}deg` }] }}>{children}</View>
    </View>
  );
}

// ── HardShadow ───────────────────────────────────────────────
export function HardShadow({
  dx = 4,
  dy = 4,
  color = '#fff',
  skew,
  children,
  style,
}: {
  dx?: number;
  dy?: number;
  color?: string;
  skew?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={style}>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: dx,
          top: dy,
          right: -dx,
          bottom: -dy,
          backgroundColor: color,
          ...(skew != null ? { transform: [{ skewX: `${skew}deg` }] } : null),
        }}
      />
      {children}
    </View>
  );
}

// ── Enter ────────────────────────────────────────────────────
export type EnterType = 'rise' | 'swipe' | 'fade';

export function Enter({
  type = 'rise',
  delay = 0,
  duration = 340,
  children,
  style,
}: {
  type?: EnterType;
  delay?: number;
  duration?: number;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration, easing: EASE }));
  }, [delay, duration, p]);

  const anim = useAnimatedStyle(() => {
    const t = p.value;
    if (type === 'fade') return { opacity: t };
    if (type === 'swipe') {
      return {
        opacity: t,
        transform: [{ translateX: (1 - t) * 60 }, { skewX: `${(1 - t) * -11}deg` }],
      };
    }
    return {
      opacity: t,
      transform: [{ translateY: (1 - t) * 30 }, { skewY: `${(1 - t) * 1.4}deg` }],
    };
  });

  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}

// ── Halftone ─────────────────────────────────────────────────
export function Halftone({
  width,
  height,
  color = '#fff',
  cell = 8,
  dot = 1,
  opacity = 0.055,
  drift = false,
  style,
}: {
  width: number;
  height: number;
  color?: string;
  cell?: number;
  dot?: number;
  opacity?: number;
  drift?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    if (!drift) return;
    // 40s linear loop, matching the source's "drift" keyframe.
    t.value = withRepeat(withTiming(cell * 10, { duration: 40000, easing: Easing.linear }), -1, false);
  }, [drift, cell, t]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateX: t.value }, { translateY: t.value }],
  }));

  // Oversize so the drift translate never exposes an edge.
  const w = width + cell * 12;
  const h = height + cell * 12;

  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: -cell * 12, top: -cell * 12, opacity }, drift ? anim : null, style]}
    >
      <Svg width={w} height={h}>
        <Defs>
          <Pattern id="ht" width={cell} height={cell} patternUnits="userSpaceOnUse">
            <Circle cx={cell / 2} cy={cell / 2} r={dot} fill={color} />
          </Pattern>
        </Defs>
        <Rect width={w} height={h} fill="url(#ht)" />
      </Svg>
    </Animated.View>
  );
}

// ── usePress ─────────────────────────────────────────────────
/** Reanimated press-in "lift" that mirrors the design's hover translate. */
export function usePress(dx = -2, dy = -2) {
  const p = useSharedValue(0);
  const onPressIn = () => {
    p.value = withTiming(1, { duration: 90, easing: EASE });
  };
  const onPressOut = () => {
    p.value = withTiming(0, { duration: 140, easing: EASE });
  };
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: p.value * dx }, { translateY: p.value * dy }],
  }));
  return { onPressIn, onPressOut, style };
}

/** A 0→1 progress value that runs once on mount after `delay`. */
export function useProgress(delay = 0, duration = 340, easing = EASE) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration, easing }));
  }, [delay, duration, easing, p]);
  return p;
}

export const AnimatedView = Animated.View;
