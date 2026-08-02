// ─────────────────────────────────────────────────────────────
// SOCIAL LINKS — the roster of bonds, each a slanted "card" with a
// striped portrait panel, arcana, rank pips and a progress %.
// ─────────────────────────────────────────────────────────────
import React, { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';
import { need } from '../logic/progression';
import { isStale } from '../logic/ui';
import { useStore } from '../store/useStore';
import { C, EASE, FONT, osw, SCREEN_PAD, TINTS } from '../theme';
import { AngledCard } from '../components/AngledCard';
import { AnimatedPressable, PrimaryButton } from '../components/bits';
import type { Link } from '../types';

function Portrait({ tint, metaColor }: { tint: string; metaColor: string }) {
  return (
    <View style={{ width: 68, backgroundColor: tint, alignSelf: 'stretch', justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 5, overflow: 'hidden' }}>
      <Svg width={80} height={220} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <Pattern id="diag" width={9} height={9} patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <Rect x={0} y={0} width={4} height={9} fill="#fff" opacity={0.14} />
          </Pattern>
        </Defs>
        <Rect width={80} height={220} fill="url(#diag)" />
      </Svg>
      <Text style={{ fontFamily: FONT.mono, fontSize: 7, letterSpacing: 0.4, color: metaColor }}>PORTRAIT</Text>
    </View>
  );
}

const LinkCard = React.memo(function LinkCard({ l, disp, onOpen }: { l: Link; disp: ReturnType<typeof buildDisp>; onOpen: () => void }) {
  const rot = useSharedValue(disp.rot);
  const lift = useSharedValue(0);
  const pIn = () => {
    rot.value = withTiming(0, { duration: 180, easing: EASE });
    lift.value = withTiming(1, { duration: 180, easing: EASE });
  };
  const pOut = () => {
    rot.value = withTiming(disp.rot, { duration: 200, easing: EASE });
    lift.value = withTiming(0, { duration: 200, easing: EASE });
  };
  const anim = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }, { translateX: lift.value * -3 }, { translateY: lift.value * -3 }],
  }));

  return (
    <Animated.View style={anim}>
      <AnimatedPressable onPress={onOpen} onPressIn={pIn} onPressOut={pOut} accessibilityRole="button" accessibilityLabel={`${l.name}, rank ${l.rank}`}>
        <AngledCard shape="leftLow" r={5} fill={C.card} stroke={C.white} strokeWidth={2} shadow={{ dx: 5, dy: 5, color: 'rgba(228,19,43,0.85)' }} style={{ flexDirection: 'row' }}>
          <Portrait tint={disp.tint} metaColor={disp.tintMeta} />
          <View style={{ flex: 1, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, minWidth: 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 12, height: 12, backgroundColor: disp.tint, borderWidth: 1, borderColor: C.white, transform: [{ rotate: '45deg' }] }} />
              <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.6, color: C.muted }}>{l.arcana}</Text>
            </View>
            <Text style={{ fontFamily: FONT.anton, fontSize: 17, letterSpacing: 0.4, marginTop: 4, color: C.white }}>{l.name}</Text>
            <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted, lineHeight: 15 }}>{l.role}</Text>
            <View style={{ flexDirection: 'row', gap: 3, marginTop: 8, alignItems: 'center' }}>
              {disp.pips.map((bg, k) => (
                <View key={k} style={{ width: 6, height: 11, backgroundColor: bg, borderWidth: 1, borderColor: C.white, transform: [{ skewX: '-14deg' }] }} />
              ))}
              <Text style={{ fontFamily: FONT.anton, fontSize: 13, marginLeft: 6, color: C.white }}>R{l.rank}</Text>
            </View>
          </View>
          <View style={{ width: 54, alignItems: 'center', justifyContent: 'center', gap: 3, backgroundColor: 'rgba(255,255,255,0.05)' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 16, color: disp.statusCol, transform: [{ skewX: '-7deg' }] }}>{disp.pctStr}</Text>
            <Text style={{ fontFamily: FONT.mono, fontSize: 7, color: C.muted, textAlign: 'center', lineHeight: 9 }}>{l.seen}</Text>
          </View>
        </AngledCard>
      </AnimatedPressable>
    </Animated.View>
  );
});

function buildDisp(l: Link, i: number, curve: number) {
  const n = need(l.rank, curve);
  const pct = Math.min(100, Math.round((l.pts / n) * 100));
  const tint = TINTS[i % TINTS.length];
  const stale = isStale(l.seen);
  const pipCount = Math.min(8, l.rank + 2);
  return {
    tint,
    tintMeta: 'rgba(255,255,255,0.82)',
    pct,
    pctStr: pct + '%',
    rot: i % 2 ? 0.6 : -0.8,
    statusCol: stale ? C.red : C.white,
    pips: Array.from({ length: pipCount }, (_, k) => (k < l.rank ? tint : 'transparent')),
  };
}

export function LinksScreen() {
  const links = useStore((s) => s.links);
  const groups = useStore((s) => s.groups);
  const curve = useStore((s) => s.settings.curveSteepness);
  const select = useStore((s) => s.select);
  const openLink = useStore((s) => s.openLink);
  const openGroup = useStore((s) => s.openGroup);

  const disps = useMemo(() => links.map((l, i) => buildDisp(l, i, curve)), [links, curve]);
  const firstNames = (ids: number[]) =>
    ids.map((id) => links.find((l) => l.id === id)?.name.split(' ')[0]).filter(Boolean).join(', ');

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={SCREEN_PAD} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 9, marginBottom: 7 }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 38, lineHeight: 41, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.red, textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 0 }}>
          SOCIAL{'\n'}LINKS
        </Text>
        <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 1.2, color: C.muted, paddingBottom: 5 }}>{links.length} BONDS</Text>
      </View>
      <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted, marginBottom: 16, lineHeight: 17 }}>
        No ceiling. Every rank costs more time than the one before it.
      </Text>

      <View style={{ gap: 12 }}>
        {links.map((l, i) => (
          <LinkCard key={l.id} l={l} disp={disps[i]} onOpen={() => select(l.id)} />
        ))}
        {links.length === 0 ? (
          <View style={{ borderWidth: 2, borderColor: C.muted3, borderStyle: 'dashed', paddingVertical: 26, paddingHorizontal: 16, alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 17, color: C.muted2 }}>NO BONDS YET</Text>
            <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted3, marginTop: 4 }}>Add the people who actually take up your year.</Text>
          </View>
        ) : null}
      </View>

      <PrimaryButton label="+ NEW BOND" onPress={() => openLink(null)} style={{ marginTop: 14 }} />

      {/* Groups */}
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 28, marginBottom: 13 }}>
        <View style={{ backgroundColor: C.wine, paddingHorizontal: 11, paddingTop: 2, paddingBottom: 4, transform: [{ skewX: '-9deg' }, { rotate: '-1.2deg' }] }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 22, letterSpacing: 0.5, color: C.white, transform: [{ skewX: '9deg' }] }}>GROUPS</Text>
        </View>
        <View style={{ flex: 1, height: 3, backgroundColor: C.white, marginLeft: 6 }} />
        <Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.muted, marginLeft: 7 }}>{groups.length}</Text>
      </View>

      <View style={{ gap: 10 }}>
        {groups.map((g) => (
          <AnimatedPressable key={g.id} onPress={() => openGroup(g)}>
            <AngledCard shape="leftLow" r={4} fill={C.card} stroke={C.white} strokeWidth={2} style={{ paddingHorizontal: 13, paddingVertical: 11 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, fontFamily: FONT.anton, fontSize: 17, letterSpacing: 0.4, color: C.white }}>{g.name}</Text>
                <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1, color: '#D2145A' }}>{g.memberIds.length} PEOPLE</Text>
              </View>
              <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted, marginTop: 2, lineHeight: 16 }} numberOfLines={2}>
                {g.memberIds.length ? firstNames(g.memberIds) : 'No one added yet — tap to pick people.'}
              </Text>
            </AngledCard>
          </AnimatedPressable>
        ))}
        {groups.length === 0 ? (
          <View style={{ borderWidth: 2, borderColor: C.muted3, borderStyle: 'dashed', paddingVertical: 20, paddingHorizontal: 16, alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 16, color: C.muted2 }}>NO GROUPS YET</Text>
            <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted3, marginTop: 4, textAlign: 'center' }}>Bundle people you see together, then attach the whole group to a task.</Text>
          </View>
        ) : null}
      </View>

      <PrimaryButton label="+ NEW GROUP" onPress={() => openGroup(null)} style={{ marginTop: 14 }} />
    </ScrollView>
  );
}
