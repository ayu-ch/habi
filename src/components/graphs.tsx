// ─────────────────────────────────────────────────────────────
// ProgressRing (SVG circular gauge) + Bar (skewed linear meter).
// Both animate their fill on the UI thread.
// ─────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { EASE } from '../theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function ProgressRing({
  size = 64,
  strokeWidth = 6,
  radius = 27,
  pct,
  color,
  children,
}: {
  size?: number;
  strokeWidth?: number;
  radius?: number;
  pct: number;
  color: string;
  children?: React.ReactNode;
}) {
  const circ = 2 * Math.PI * radius; // ≈ 169.6 for r=27
  const sv = useSharedValue(0);
  useEffect(() => {
    sv.value = withTiming(pct, { duration: 600, easing: EASE });
  }, [pct, sv]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDasharray: `${(circ * sv.value) / 100} ${circ}`,
  }));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 64 64" style={{ transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={32} cy={32} r={radius} fill="none" stroke="#fff" strokeOpacity={0.16} strokeWidth={strokeWidth} />
        <AnimatedCircle
          cx={32}
          cy={32}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="butt"
          animatedProps={animatedProps}
        />
      </Svg>
      <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' } as ViewStyle}>
        {children}
      </View>
    </View>
  );
}

export function Bar({
  pct,
  color,
  height = 10,
  skew = -9,
  bg = 'rgba(255,255,255,0.12)',
  border = '#fff',
  borderWidth = 1,
  style,
}: {
  pct: number;
  color: string;
  height?: number;
  skew?: number;
  bg?: string;
  border?: string;
  borderWidth?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const sv = useSharedValue(0);
  useEffect(() => {
    sv.value = withTiming(Math.max(0, Math.min(100, pct)), { duration: 500, easing: EASE });
  }, [pct, sv]);

  // Scale a full-width fill from the left instead of animating `width`:
  // transforms run on the GPU without re-laying-out every frame, and a
  // solid fill looks identical either way.
  const anim = useAnimatedStyle(() => ({ transform: [{ scaleX: sv.value / 100 }] }));

  return (
    <View
      style={[
        {
          height,
          backgroundColor: bg,
          borderWidth,
          borderColor: border,
          overflow: 'hidden',
          transform: [{ skewX: `${skew}deg` }],
        },
        style,
      ]}
    >
      <Animated.View style={[{ width: '100%', height: '100%', backgroundColor: color, transformOrigin: 'left' }, anim]} />
    </View>
  );
}
