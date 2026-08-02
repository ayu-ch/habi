// ─────────────────────────────────────────────────────────────
// MONEY SHEET — record an ad-hoc wallet entry (earned / spent).
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { CATS } from '../data/seed';
import { useStore } from '../store/useStore';
import { C, FONT } from '../theme';
import { BottomSheet } from '../components/Sheet';
import { AnimatedPressable, Chip } from '../components/bits';
import { FieldLabel, TextField } from '../components/form';
import { Halftone, usePress } from '../components/primitives';

const DIRS = [
  { label: 'SPENT', v: -1, tone: C.red },
  { label: 'EARNED', v: 1, tone: C.green },
];

export function MoneySheet() {
  const { height } = useWindowDimensions();
  const form = useStore((s) => s.form);
  const setF = useStore((s) => s.setF);
  const closeSheet = useStore((s) => s.closeSheet);
  const saveMoney = useStore((s) => s.saveMoney);

  const dir = form.dir ?? -1;
  const amount = form.amount ?? '';
  const label = form.label ?? '';
  const valid = !!(amount.replace(/[^0-9]/g, '') && label.trim());
  const dirCol = dir > 0 ? C.green : C.red;

  const press = usePress(-2, -2);

  const header = (
    <View style={{ overflow: 'hidden', backgroundColor: C.orange, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 14 }}>
      <Halftone width={430} height={70} color={C.ink} cell={10} dot={1.5} opacity={0.24} />
      <Text style={{ fontFamily: FONT.anton, fontSize: 24, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>
        RECORD MONEY
      </Text>
    </View>
  );

  return (
    <BottomSheet onClose={closeSheet} header={header} height={height}>
      <View style={{ gap: 16 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {DIRS.map((c) => {
            const on = dir === c.v;
            const fg = on ? (c.v > 0 ? C.ink : C.white) : C.muted;
            return (
              <Chip key={c.label} label={c.label} on={on} tone={c.tone} fgOverride={fg} onPress={() => setF({ dir: c.v })} fontSize={15} letterSpacing={1.2} paddingVertical={11} style={{ flex: 1 }} />
            );
          })}
        </View>

        <View>
          <FieldLabel>AMOUNT</FieldLabel>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 24, color: dirCol }}>¥</Text>
            <TextField value={amount} onChangeText={(t) => setF({ amount: t.replace(/[^0-9]/g, '') })} placeholder="0" keyboardType="number-pad" fontSize={22} style={{ flex: 1, fontFamily: FONT.anton }} />
          </View>
        </View>

        <View>
          <FieldLabel>WHAT FOR</FieldLabel>
          <TextField value={label} onChangeText={(t) => setF({ label: t })} placeholder="Closing shift, Kissa Hinode" fontSize={15} />
        </View>

        <View>
          <FieldLabel>CATEGORY</FieldLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {CATS.map((c) => (
              <Chip key={c.id} label={c.id} on={form.cat === c.id} tone={c.col} onPress={() => setF({ cat: c.id })} font={FONT.monoB} fontSize={10} letterSpacing={1} paddingVertical={7} paddingHorizontal={11} />
            ))}
          </View>
        </View>

        {!valid ? <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 1, color: C.red }}>▸ ENTER AN AMOUNT AND A LABEL</Text> : null}

        <AnimatedPressable
          onPress={valid ? saveMoney : undefined}
          onPressIn={valid ? press.onPressIn : undefined}
          onPressOut={valid ? press.onPressOut : undefined}
          style={[{ opacity: valid ? 1 : 0.4 }, press.style]}
        >
          <View>
            <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.white, transform: [{ skewX: '-9deg' }] }} />
            <View style={{ backgroundColor: C.red, borderWidth: 2, borderColor: C.white, paddingVertical: 14, alignItems: 'center', transform: [{ skewX: '-9deg' }] }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.2, color: C.white, transform: [{ skewX: '9deg' }] }}>SAVE ENTRY</Text>
            </View>
          </View>
        </AnimatedPressable>
      </View>
    </BottomSheet>
  );
}
