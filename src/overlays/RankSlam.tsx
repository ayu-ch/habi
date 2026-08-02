// ─────────────────────────────────────────────────────────────
// RANK-UP SLAM — the full-screen celebration when a bond deepens.
// Sequenced band sweeps + a scaling headline + a popping rank tag.
// Tap anywhere to dismiss.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { useStore } from '../store/useStore';
import { C, FONT, osw } from '../theme';
import { Halftone, useProgress } from '../components/primitives';

export function RankSlam() {
  const slam = useStore((s) => s.slam);
  const closeSlam = useStore((s) => s.closeSlam);

  const band = useProgress(0, 420);
  const bandR = useProgress(70, 500);
  const arcana = useProgress(40, 300);
  const head = useProgress(80, 400);
  const rank = useProgress(300, 340);
  const line = useProgress(440, 360);
  const hint = useProgress(800, 400);

  const bandStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (band.value - 1) * 700 }, { rotate: '-9deg' }] }));
  const bandRStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - bandR.value) * 700 }, { rotate: '-9deg' }] }));
  const arcanaStyle = useAnimatedStyle(() => ({ opacity: arcana.value }));
  const headStyle = useAnimatedStyle(() => {
    const p = head.value;
    const scale = p < 0.55 ? interpolate(p, [0, 0.55], [1.6, 0.93]) : interpolate(p, [0.55, 1], [0.93, 1]);
    return { opacity: Math.min(1, p / 0.4), transform: [{ scale }] };
  });
  const rankStyle = useAnimatedStyle(() => {
    const p = rank.value;
    const scale = p < 0.65 ? interpolate(p, [0, 0.65], [0.7, 1.08]) : interpolate(p, [0.65, 1], [1.08, 1]);
    return { opacity: Math.min(1, p / 0.5), transform: [{ translateY: (1 - Math.min(1, p / 0.65)) * 14 }, { scale }] };
  });
  const lineStyle = useAnimatedStyle(() => ({ opacity: line.value, transform: [{ translateY: (1 - line.value) * 30 }] }));
  const hintStyle = useAnimatedStyle(() => ({ opacity: hint.value }));

  if (!slam) return null;

  return (
    <Pressable onPress={closeSlam} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 90, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <Halftone width={600} height={1000} color={C.white} cell={9} dot={1.3} opacity={0.14} />
      <Animated.View style={[{ position: 'absolute', top: 214, left: -80, width: 600, height: 150, backgroundColor: C.red }, bandStyle]} />
      <Animated.View style={[{ position: 'absolute', top: 376, left: -80, width: 600, height: 12, backgroundColor: C.white }, bandRStyle]} />

      <View style={{ paddingHorizontal: 26, alignItems: 'center' }}>
        <Animated.Text style={[{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 6, color: C.white }, arcanaStyle]}>{slam.arcana}</Animated.Text>
        <Animated.View style={[{ marginTop: 10 }, headStyle]}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 44, lineHeight: 52, letterSpacing: 0.5, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.ink, textShadowOffset: { width: 5, height: 5 }, textShadowRadius: 0, textAlign: 'center' }}>
            {slam.head}
          </Text>
        </Animated.View>
        <Animated.View style={[{ marginTop: 16 }, rankStyle]}>
          <View style={{ backgroundColor: C.white, paddingHorizontal: 20, paddingTop: 5, paddingBottom: 8, transform: [{ skewX: '-10deg' }] }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 34, lineHeight: 42, color: C.ink, transform: [{ skewX: '10deg' }] }}>RANK {slam.rank}</Text>
          </View>
        </Animated.View>
        <Animated.Text style={[{ fontFamily: osw(300), fontSize: 14, color: C.white, marginTop: 22, lineHeight: 21, maxWidth: 290, textAlign: 'center' }, lineStyle]}>
          {slam.line}
        </Animated.Text>
        <Animated.Text style={[{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 2, color: 'rgba(255,255,255,0.5)', marginTop: 30 }, hintStyle]}>
          TAP TO CONTINUE
        </Animated.Text>
      </View>
    </Pressable>
  );
}
