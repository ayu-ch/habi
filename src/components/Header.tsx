// ─────────────────────────────────────────────────────────────
// The fixed date banner: sweeping red band, halftone corner wedge,
// big day number, slanted date tab, weather strip and a marching
// candy-stripe rule along the bottom. Mirrors the source header.
// ─────────────────────────────────────────────────────────────
import React, { useEffect } from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Pattern, Polygon, Rect } from 'react-native-svg';
import { DATE_MMDD, DAY_OF_YEAR, MONTH_FULL, TODAY, WEEKDAY_TODAY, YEAR, YEAR_LEN } from '../logic/clock';
import { C, EASE, FONT } from '../theme';

const HEADER_H = 126;

/** The 8px diagonal candy-stripe that marches along the full header base. */
function MarchStripe() {
  const { width } = useWindowDimensions();
  const cycle = 24; // one colour period: red(12) + white(6) + black(6)
  const overscan = 96; // covers the skew shear + one loop of travel on both ends
  const rowWidth = width + overscan * 2;
  const cycles = Math.ceil(rowWidth / cycle);

  const t = useSharedValue(0);
  useEffect(() => {
    // Travel exactly one colour period, then loop — seamless because the
    // pattern repeats every `cycle` px.
    t.value = withRepeat(withTiming(-cycle, { duration: 900, easing: Easing.linear }), -1, false);
  }, [t]);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateX: t.value }, { skewX: '-20deg' }] }));

  const segs = [];
  for (let i = 0; i < cycles * 3; i++) {
    const m = i % 3;
    segs.push(
      <View
        key={i}
        style={{ width: m === 0 ? 12 : 6, height: 8, backgroundColor: m === 0 ? C.red : m === 1 ? C.white : C.ink }}
      />,
    );
  }

  return (
    <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 8, overflow: 'hidden' }}>
      <Animated.View style={[{ flexDirection: 'row', position: 'absolute', left: -overscan, top: 0, width: rowWidth }, anim]}>
        {segs}
      </Animated.View>
    </View>
  );
}

export function Header() {
  const insets = useSafeAreaInsets();
  const sweep = useSharedValue(-430);
  useEffect(() => {
    sweep.value = withTiming(0, { duration: 500, easing: EASE });
  }, [sweep]);
  const bandStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: sweep.value }, { skewX: '-13deg' }],
  }));

  return (
    <View style={{ height: HEADER_H + insets.top, backgroundColor: C.ink, overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: insets.top, left: 0, right: 0, height: HEADER_H }}>
        {/* sweeping red band */}
        <Animated.View
          style={[
            { position: 'absolute', top: 4, left: -46, width: 330, height: 130, backgroundColor: C.red },
            bandStyle,
          ]}
        />
        {/* black top strip (keeps the very top clean) */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 6, backgroundColor: C.ink }} />

        {/* halftone corner wedge (top-right) */}
        <View style={{ position: 'absolute', top: 8, right: 0, width: 172, height: 116 }}>
          <Svg width={172} height={116}>
            <Defs>
              <Pattern id="hdrdots" width={9} height={9} patternUnits="userSpaceOnUse">
                <Circle cx={4.5} cy={4.5} r={1.7} fill={C.ink} />
              </Pattern>
            </Defs>
            {/* polygon(38% 0,100% 0,100% 100%,10% 100%) */}
            <Polygon points="65.4,0 172,0 172,116 17.2,116" fill={C.white} />
            <Polygon points="65.4,0 172,0 172,116 17.2,116" fill="url(#hdrdots)" opacity={0.85} />
          </Svg>
          <Text
            style={{
              position: 'absolute',
              top: 2,
              right: 14,
              fontFamily: FONT.anton,
              fontSize: 62,
              lineHeight: 74,
              color: C.ink,
              transform: [{ skewX: '-8deg' }],
              opacity: 0.9,
            }}
          >
            {TODAY}
          </Text>
        </View>

        {/* date tab */}
        <View style={{ position: 'absolute', top: 4, left: 14, transform: [{ rotate: '-2.2deg' }] }}>
          <View style={{ alignSelf: 'flex-start', backgroundColor: C.ink, paddingHorizontal: 11, paddingTop: 4, paddingBottom: 6, transform: [{ skewX: '-9deg' }] }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 15, lineHeight: 18, letterSpacing: 3, color: C.white, transform: [{ skewX: '9deg' }] }}>
              {WEEKDAY_TODAY}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 7, marginTop: 4 }}>
            <Text
              style={{
                fontFamily: FONT.anton,
                fontSize: 46,
                lineHeight: 54,
                color: C.white,
                transform: [{ skewX: '-8deg' }],
                textShadowColor: C.ink,
                textShadowOffset: { width: 3, height: 4 },
                textShadowRadius: 0,
              }}
            >
              {DATE_MMDD}
            </Text>
            <Text style={{ fontFamily: FONT.monoB, fontSize: 10, letterSpacing: 1, color: C.ink, backgroundColor: C.white, paddingHorizontal: 5, paddingVertical: 2, marginBottom: 6 }}>
              {YEAR}
            </Text>
          </View>
        </View>

        {/* weather strip */}
        <View style={{ position: 'absolute', bottom: 16, left: 16, flexDirection: 'row', gap: 7, alignItems: 'center' }}>
          <Text style={{ fontFamily: FONT.monoB, fontSize: 10, letterSpacing: 1.4, color: C.ink }}>{MONTH_FULL} {YEAR}</Text>
          <View style={{ width: 5, height: 5, backgroundColor: C.ink }} />
          <Text style={{ fontFamily: FONT.monoB, fontSize: 10, letterSpacing: 1.4, color: C.ink }}>DAY {DAY_OF_YEAR}/{YEAR_LEN}</Text>
        </View>

        <MarchStripe />
      </View>
    </View>
  );
}

export const HEADER_HEIGHT = HEADER_H;
