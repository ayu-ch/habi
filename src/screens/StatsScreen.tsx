// ─────────────────────────────────────────────────────────────
// SOCIAL STATS — six ability scores with ring gauges, tier labels,
// progress meters, plus the "weakest link" callout.
// ─────────────────────────────────────────────────────────────
import React, { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { TIERS } from '../data/seed';
import { statNeed } from '../logic/progression';
import { useStore } from '../store/useStore';
import { C, FONT, osw, SCREEN_PAD, TINTS } from '../theme';
import { AngledCard } from '../components/AngledCard';
import { Bar, ProgressRing } from '../components/graphs';

export function StatsScreen() {
  const stats = useStore((s) => s.stats);

  const rows = useMemo(
    () =>
      stats.map((st, i) => {
        const need = statNeed(st.level);
        const pct = Math.min(100, Math.round((st.pts / need) * 100));
        return {
          ...st,
          color: TINTS[i % TINTS.length],
          pct,
          ptsStr: `${st.pts}/${need}`,
          tier: TIERS[Math.min(TIERS.length - 1, st.level - 1)],
          unlock:
            need - st.pts <= 12
              ? 'One good session from the next rank.'
              : `${need - st.pts} pts to Rank ${st.level + 1} · the cost climbs each time.`,
        };
      }),
    [stats],
  );

  const weakest = useMemo(
    () => [...rows].sort((a, b) => a.level - b.level || a.pts - b.pts)[0],
    [rows],
  );

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={SCREEN_PAD} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 9, marginBottom: 18 }}>
        <Text
          style={{
            fontFamily: FONT.anton,
            fontSize: 38,
            lineHeight: 41,
            letterSpacing: 0.5,
            color: C.white,
            transform: [{ skewX: '-8deg' }],
            textShadowColor: C.red,
            textShadowOffset: { width: 4, height: 4 },
            textShadowRadius: 0,
          }}
        >
          SOCIAL{'\n'}STATS
        </Text>
        <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 1.2, color: C.muted, paddingBottom: 5 }}>SELF · 07.25.26</Text>
      </View>

      <View style={{ gap: 12 }}>
        {rows.map((s) => (
          <AngledCard
            key={s.id}
            shape="leftLow"
            r={4}
            fill={C.card}
            stroke={C.white}
            strokeWidth={2}
            shadow={{ dx: 5, dy: 5, color: 'rgba(228,19,43,0.85)' }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 14, paddingVertical: 12 }}
          >
            <ProgressRing pct={s.pct} color={s.color}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 22, color: C.white, transform: [{ skewX: '-7deg' }] }}>{s.level}</Text>
            </ProgressRing>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7 }}>
                <Text style={{ fontFamily: FONT.anton, fontSize: 17, letterSpacing: 0.6, color: C.white }}>{s.name}</Text>
                <Text style={{ fontFamily: FONT.mono, fontSize: 9, color: C.muted }}>{s.ptsStr}</Text>
              </View>
              <Text style={{ fontFamily: osw(500), fontSize: 12, color: C.red, letterSpacing: 0.4 }}>{s.tier}</Text>
              <Bar pct={s.pct} color={s.color} height={10} style={{ marginTop: 7 }} />
              <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted, marginTop: 6, lineHeight: 14 }}>{s.unlock}</Text>
            </View>
          </AngledCard>
        ))}
      </View>

      <AngledCard shape="rightBias" r={6} fill={C.white} style={{ marginTop: 18, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16, overflow: 'hidden', transform: [{ rotate: '-1.4deg' }] }}>
        <Text style={{ position: 'absolute', top: -20, right: -6, fontFamily: FONT.anton, fontSize: 74, color: C.red, opacity: 0.16 }}>!</Text>
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 2, color: C.red }}>WEAKEST LINK</Text>
        <Text style={{ fontFamily: FONT.anton, fontSize: 22, color: C.ink, marginTop: 2, transform: [{ skewX: '-7deg' }] }}>{weakest.name}</Text>
        <Text style={{ fontFamily: osw(400), fontSize: 12, color: C.ink, opacity: 0.7, marginTop: 2, lineHeight: 16 }}>
          {weakest.tier} · {weakest.unlock}
        </Text>
      </AngledCard>
    </ScrollView>
  );
}
