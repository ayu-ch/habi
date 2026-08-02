// ─────────────────────────────────────────────────────────────
// Reusable P5 "bits": slanted tags, the primary action button and
// the section heading (skewed label + rule + optional right meta).
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Pressable, StyleProp, Text, TextStyle, View, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { chipColors } from '../logic/ui';
import { C, FONT } from '../theme';
import { usePress } from './primitives';

export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A selectable slanted chip used throughout the editing sheets. */
export function Chip({
  label,
  on,
  tone,
  onPress,
  font = FONT.anton,
  fontSize = 13,
  letterSpacing = 1,
  skew = -9,
  fgOverride,
  paddingVertical = 9,
  paddingHorizontal = 4,
  borderWidth = 2,
  style,
}: {
  label: string;
  on: boolean;
  tone?: string;
  onPress: () => void;
  font?: string;
  fontSize?: number;
  letterSpacing?: number;
  skew?: number;
  fgOverride?: string;
  paddingVertical?: number;
  paddingHorizontal?: number;
  borderWidth?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { bg, fg, bd } = chipColors(on, tone);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={label}
      style={[{ backgroundColor: bg, borderWidth, borderColor: bd, paddingVertical, paddingHorizontal, alignItems: 'center', justifyContent: 'center', transform: [{ skewX: `${skew}deg` }] }, style]}
    >
      <Text style={{ fontFamily: font, fontSize, letterSpacing, color: fgOverride ?? fg, transform: [{ skewX: `${-skew}deg` }] }}>{label}</Text>
    </Pressable>
  );
}

/** A small slanted solid label (tags, badges). Keeps text upright. */
export function SkewTag({
  label,
  bg = C.white,
  fg = C.ink,
  border,
  font = FONT.monoB,
  fontSize = 8,
  letterSpacing = 0.8,
  skew = -9,
  style,
  textStyle,
}: {
  label: string;
  bg?: string;
  fg?: string;
  border?: string;
  font?: string;
  fontSize?: number;
  letterSpacing?: number;
  skew?: number;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  return (
    <View
      style={[
        {
          backgroundColor: bg,
          paddingHorizontal: 6,
          paddingVertical: 2,
          transform: [{ skewX: `${skew}deg` }],
          ...(border ? { borderWidth: 1, borderColor: border } : null),
        },
        style,
      ]}
    >
      <Text style={[{ fontFamily: font, fontSize, letterSpacing, color: fg, transform: [{ skewX: `${-skew}deg` }] }, textStyle]}>
        {label}
      </Text>
    </View>
  );
}

/** The full-width red action button with hard shadow + press lift. */
export function PrimaryButton({
  label,
  onPress,
  style,
}: {
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const press = usePress(-3, -3);
  return (
    <Animated.View style={[press.style, style]}>
      <View>
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.white, transform: [{ skewX: '-9deg' }] }}
        />
        <AnimatedPressable
          onPress={onPress}
          onPressIn={press.onPressIn}
          onPressOut={press.onPressOut}
          accessibilityRole="button"
          accessibilityLabel={label}
          style={{ backgroundColor: C.red, borderWidth: 2, borderColor: C.white, paddingVertical: 13, paddingHorizontal: 8, transform: [{ skewX: '-9deg' }], alignItems: 'center' }}
        >
          <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.5, color: C.white, transform: [{ skewX: '9deg' }] }}>
            {label}
          </Text>
        </AnimatedPressable>
      </View>
    </Animated.View>
  );
}

/** Section heading: slanted label chip + accent rule + optional meta. */
export function SectionHeading({
  label,
  labelBg = C.white,
  labelFg = C.ink,
  ruleColor = C.red,
  rotate = -1.4,
  right,
  style,
}: {
  label: string;
  labelBg?: string;
  labelFg?: string;
  ruleColor?: string;
  rotate?: number;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center' }, style]}>
      <View style={{ backgroundColor: labelBg, paddingHorizontal: 11, paddingTop: 2, paddingBottom: 4, transform: [{ skewX: '-9deg' }, { rotate: `${rotate}deg` }] }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 22, letterSpacing: 0.5, color: labelFg, transform: [{ skewX: '9deg' }] }}>
          {label}
        </Text>
      </View>
      <View style={{ flex: 1, height: 3, backgroundColor: ruleColor, marginLeft: 6 }} />
      {right ? <View style={{ marginLeft: 7 }}>{right}</View> : null}
    </View>
  );
}
