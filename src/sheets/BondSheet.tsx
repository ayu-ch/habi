// ─────────────────────────────────────────────────────────────
// BOND SHEET — create / edit a social link: name, role, arcana and
// a starting rank.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { ARCANA } from '../data/seed';
import { need } from '../logic/progression';
import { useStore } from '../store/useStore';
import { C, FONT, osw } from '../theme';
import { BottomSheet } from '../components/Sheet';
import { AnimatedPressable, Chip } from '../components/bits';
import { FieldLabel, Stepper, TextField } from '../components/form';
import { Halftone, usePress } from '../components/primitives';

function SaveButton({ label, enabled, onPress }: { label: string; enabled: boolean; onPress: () => void }) {
  const press = usePress(-2, -2);
  return (
    <AnimatedPressable
      onPress={enabled ? onPress : undefined}
      onPressIn={enabled ? press.onPressIn : undefined}
      onPressOut={enabled ? press.onPressOut : undefined}
      style={[{ flex: 1, opacity: enabled ? 1 : 0.4 }, press.style]}
    >
      <View>
        <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.white, transform: [{ skewX: '-9deg' }] }} />
        <View style={{ backgroundColor: C.red, borderWidth: 2, borderColor: C.white, paddingVertical: 14, alignItems: 'center', transform: [{ skewX: '-9deg' }] }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.2, color: C.white, transform: [{ skewX: '9deg' }] }}>{label}</Text>
        </View>
      </View>
    </AnimatedPressable>
  );
}

export function BondSheet() {
  const { height } = useWindowDimensions();
  const form = useStore((s) => s.form);
  const curve = useStore((s) => s.settings.curveSteepness);
  const setF = useStore((s) => s.setF);
  const closeSheet = useStore((s) => s.closeSheet);
  const saveLink = useStore((s) => s.saveLink);
  const deleteLink = useStore((s) => s.deleteLink);

  const editing = !!form.id;
  const name = form.name ?? '';
  const valid = name.trim().length > 0;
  const rank = form.rank ?? 1;

  const header = (
    <View style={{ overflow: 'hidden', backgroundColor: C.wine, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 14 }}>
      <Halftone width={430} height={70} color={C.ink} cell={10} dot={1.5} opacity={0.24} />
      <Text style={{ fontFamily: FONT.anton, fontSize: 24, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>
        {editing ? 'EDIT BOND' : 'NEW BOND'}
      </Text>
    </View>
  );

  return (
    <BottomSheet onClose={closeSheet} header={header} height={height}>
      <View style={{ gap: 16 }}>
        <View>
          <FieldLabel>NAME</FieldLabel>
          <TextField value={name} onChangeText={(t) => setF({ name: t })} placeholder="Who is it" />
        </View>
        <View>
          <FieldLabel>WHAT THEY ARE TO YOU</FieldLabel>
          <TextField value={form.role ?? ''} onChangeText={(t) => setF({ role: t })} placeholder="Climbing partner, Tuesdays" muted fontSize={13} weight={300} />
        </View>
        <View>
          <FieldLabel>ARCANA</FieldLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
            {ARCANA.map((a) => (
              <Chip key={a} label={a} on={form.arcana === a} tone={C.wine} onPress={() => setF({ arcana: a })} font={FONT.monoB} fontSize={9} letterSpacing={0.8} skew={0} borderWidth={1} paddingVertical={6} paddingHorizontal={9} />
            ))}
          </View>
        </View>
        <View>
          <FieldLabel>STARTING RANK</FieldLabel>
          <Stepper onDown={() => setF({ rank: Math.max(1, rank - 1) })} onUp={() => setF({ rank: rank + 1 })}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 20, color: C.white }}>RANK {rank}</Text>
          </Stepper>
          <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2, marginTop: 5 }}>
            Rank {rank} → {rank + 1} will cost {need(rank, curve)} pts.
          </Text>
        </View>

        {!valid ? <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 1, color: C.red }}>▸ A BOND NEEDS A NAME</Text> : null}

        <View style={{ flexDirection: 'row', gap: 9 }}>
          <SaveButton label={editing ? 'SAVE CHANGES' : 'FORGE BOND'} enabled={valid} onPress={saveLink} />
          {editing ? (
            <AnimatedPressable onPress={deleteLink} style={{ paddingVertical: 14, paddingHorizontal: 15, borderWidth: 2, borderColor: C.red, transform: [{ skewX: '-9deg' }] }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 16, color: C.red, transform: [{ skewX: '9deg' }] }}>REMOVE</Text>
            </AnimatedPressable>
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
}
