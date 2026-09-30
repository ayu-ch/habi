// ─────────────────────────────────────────────────────────────
// LINK DETAIL — a bond's dossier: progress to next rank, the reward
// it unlocks, its history "beats", and actions (spend time / message
// / edit).
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';
import { need } from '../logic/progression';
import { seenLabel } from '../logic/seen';
import { useStore } from '../store/useStore';
import { C, FONT, osw, TINTS } from '../theme';
import { AngledCard } from '../components/AngledCard';
import { BottomSheet } from '../components/Sheet';
import { AnimatedPressable } from '../components/bits';
import { Bar } from '../components/graphs';
import { Halftone, usePress } from '../components/primitives';

function ActionButton({
  label,
  bg,
  fg,
  border,
  flex,
  onPress,
}: {
  label: string;
  bg: string;
  fg: string;
  border: string;
  flex?: boolean;
  onPress: () => void;
}) {
  const press = usePress(-2, -2);
  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[flex ? { flex: 1 } : null, press.style]}
    >
      <View>
        {bg === C.red ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.white, transform: [{ skewX: '-9deg' }] }} />
        ) : null}
        <View style={{ backgroundColor: bg, borderWidth: 2, borderColor: border, paddingVertical: 14, paddingHorizontal: 14, alignItems: 'center', transform: [{ skewX: label === 'EDIT' ? '0deg' : '-9deg' }] }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1, color: fg, transform: [{ skewX: label === 'EDIT' ? '0deg' : '9deg' }] }}>{label}</Text>
        </View>
      </View>
    </AnimatedPressable>
  );
}

export function LinkDetailSheet() {
  const { height } = useWindowDimensions();
  const selId = useStore((s) => s.selId);
  const links = useStore((s) => s.links);
  const curve = useStore((s) => s.settings.curveSteepness);
  const closeLink = useStore((s) => s.closeLink);
  const hang = useStore((s) => s.hang);
  const openLink = useStore((s) => s.openLink);
  const removeNote = useStore((s) => s.removeNote);

  const idx = links.findIndex((l) => l.id === selId);
  if (idx < 0) return null;
  const l = links[idx];
  const tint = TINTS[idx % TINTS.length];
  const tintMeta = 'rgba(255,255,255,0.82)';
  const n = need(l.rank, curve);
  const pct = Math.min(100, Math.round((l.pts / n) * 100));
  const curveNote = `RANK ${l.rank + 1} NEEDS ${n} PTS  ·  RANK ${l.rank + 2} WILL NEED ${need(l.rank + 1, curve)}`;

  const header = (
    <View style={{ overflow: 'hidden', backgroundColor: tint, paddingHorizontal: 18, paddingTop: 16, paddingBottom: 15 }}>
      <Halftone width={430} height={150} color={C.ink} cell={10} dot={1.5} opacity={0.22} />
      <View style={{ position: 'absolute', top: -40, right: -50, width: 170, height: 170, backgroundColor: 'rgba(255,255,255,0.14)', transform: [{ rotate: '26deg' }] }} />
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-end' }}>
        <View style={{ width: 80, height: 100, borderWidth: 2, borderColor: C.white, backgroundColor: 'rgba(11,10,10,0.35)', justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 5, overflow: 'hidden' }}>
          <Svg width={100} height={120} style={{ position: 'absolute', left: 0, top: 0 }}>
            <Defs>
              <Pattern id="pdiag" width={9} height={9} patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
                <Rect x={0} y={0} width={4} height={9} fill="#fff" opacity={0.2} />
              </Pattern>
            </Defs>
            <Rect width={100} height={120} fill="url(#pdiag)" />
          </Svg>
          <Text style={{ fontFamily: FONT.mono, fontSize: 7, color: tintMeta }}>PORTRAIT</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 2, color: tintMeta }}>LAST SEEN · {seenLabel(l).toUpperCase()}</Text>
          <Text style={{ fontFamily: FONT.anton, fontSize: 26, lineHeight: 32, color: C.white, marginTop: 3, textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>{l.name}</Text>
          <Text style={{ fontFamily: osw(400), fontSize: 12, color: tintMeta, marginTop: 3, lineHeight: 15 }}>{l.role}</Text>
          <View style={{ alignSelf: 'flex-start', marginTop: 8, backgroundColor: C.ink, paddingHorizontal: 11, paddingTop: 3, paddingBottom: 5, transform: [{ skewX: '-10deg' }] }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1, color: C.white, transform: [{ skewX: '10deg' }] }}>RANK {l.rank}</Text>
          </View>
        </View>
      </View>
    </View>
  );

  return (
    <BottomSheet onClose={closeLink} header={header} height={height}>
      <View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.6, color: C.muted }}>PROGRESS → RANK {l.rank + 1}</Text>
          <Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.white }}>{l.pts}/{n}</Text>
        </View>
        <Bar pct={pct} color={tint} height={16} borderWidth={2} style={{ marginTop: 7 }} />
        <Text style={{ fontFamily: FONT.mono, fontSize: 9, color: C.muted, marginTop: 7, lineHeight: 13 }}>{curveNote}</Text>

        <AngledCard shape="leftLow" r={4} fill={C.white} style={{ marginTop: 17, paddingHorizontal: 15, paddingTop: 13, paddingBottom: 15 }}>
          <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.8, color: C.red }}>NEXT RANK UNLOCKS</Text>
          <Text style={{ fontFamily: osw(500), fontSize: 14, marginTop: 4, lineHeight: 19, color: C.ink }}>{l.reward}</Text>
        </AngledCard>

        {l.notes?.length ? (
          <View style={{ marginTop: 16 }}>
            <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.8, color: C.muted, marginBottom: 6 }}>THINGS TO REMEMBER · HOLD TO REMOVE</Text>
            <View style={{ gap: 5 }}>
              {l.notes.map((note, k) => (
                <Pressable key={k} onLongPress={() => removeNote(l.id, k)} accessibilityHint="Long-press to remove">
                  <AngledCard shape="leftLow" r={3} fill={C.card} stroke={tint} strokeWidth={2} style={{ flexDirection: 'row', gap: 9, alignItems: 'flex-start', paddingHorizontal: 11, paddingTop: 9, paddingBottom: 8 }}>
                    <View style={{ width: 7, height: 7, marginTop: 6, backgroundColor: tint, transform: [{ rotate: '45deg' }] }} />
                    <Text style={{ flex: 1, fontFamily: osw(400), fontSize: 13, lineHeight: 18, color: C.white }}>{note}</Text>
                  </AngledCard>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View style={{ marginTop: 16, gap: 10 }}>
          {l.beats.map((b, k) => (
            <View key={k} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <View style={{ width: 8, height: 8, marginTop: 5, backgroundColor: k === 0 ? tint : C.muted, transform: [{ rotate: '45deg' }] }} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT.mono, fontSize: 8, color: C.muted, letterSpacing: 1.2 }}>{b.when}</Text>
                <Text style={{ fontFamily: osw(300), fontSize: 13, color: C.white, lineHeight: 18 }}>{b.text}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: 9, marginTop: 22 }}>
          <ActionButton label="SPEND TIME" bg={C.red} fg={C.white} border={C.white} flex onPress={() => hang(l, 26, 'TIME SPENT')} />
          <ActionButton label="MESSAGE" bg={C.white} fg={C.ink} border={C.white} onPress={() => hang(l, 8, 'MESSAGED')} />
          <ActionButton label="EDIT" bg="transparent" fg={C.muted} border={C.muted3} onPress={() => openLink(l)} />
        </View>
      </View>
    </BottomSheet>
  );
}
