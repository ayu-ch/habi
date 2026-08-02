// ─────────────────────────────────────────────────────────────
// EVENT SHEET — create / edit a calendar marker: an EXAM, a
// DEADLINE, or a general EVENT on a given day.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { EVENT_KINDS } from '../data/seed';
import { DAYS_IN_MONTH, MONTH_ABBR } from '../logic/clock';
import { useStore } from '../store/useStore';
import { C, FONT } from '../theme';
import { BottomSheet } from '../components/Sheet';
import { AnimatedPressable, Chip } from '../components/bits';
import { FieldLabel, Stepper, TextField } from '../components/form';
import { Halftone, usePress } from '../components/primitives';

export function EventSheet() {
  const { height } = useWindowDimensions();
  const form = useStore((s) => s.form);
  const setF = useStore((s) => s.setF);
  const closeSheet = useStore((s) => s.closeSheet);
  const saveEvent = useStore((s) => s.saveEvent);
  const deleteEvent = useStore((s) => s.deleteEvent);

  const editing = !!form.id;
  const title = form.title ?? '';
  const valid = title.trim().length > 0;
  const day = form.day ?? 1;
  const kind = form.kind ?? 'EXAM';
  const headerCol = EVENT_KINDS.find((k) => k.id === kind)?.col ?? C.red;

  const press = usePress(-2, -2);

  const header = (
    <View style={{ overflow: 'hidden', backgroundColor: headerCol, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 14 }}>
      <Halftone width={430} height={70} color={C.ink} cell={10} dot={1.5} opacity={0.24} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 24, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>
          {editing ? 'EDIT EVENT' : 'NEW EVENT'}
        </Text>
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1.4, color: C.ink }}>{MONTH_ABBR} {day}</Text>
      </View>
    </View>
  );

  return (
    <BottomSheet onClose={closeSheet} header={header} height={height}>
      <View style={{ gap: 16 }}>
        <View>
          <FieldLabel>KIND</FieldLabel>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {EVENT_KINDS.map((k) => (
              <Chip key={k.id} label={k.label} on={kind === k.id} tone={k.col} onPress={() => setF({ kind: k.id })} fontSize={13} letterSpacing={0.6} style={{ flex: 1 }} />
            ))}
          </View>
        </View>

        <View>
          <FieldLabel>WHAT IS IT</FieldLabel>
          <TextField value={title} onChangeText={(t) => setF({ title: t })} placeholder="Statistics final" />
        </View>

        <View>
          <FieldLabel>DETAIL (OPTIONAL)</FieldLabel>
          <TextField value={form.sub ?? ''} onChangeText={(t) => setF({ sub: t })} placeholder="Lecture hall 3, bring a calculator" muted fontSize={13} weight={300} />
        </View>

        <View>
          <FieldLabel>TIME (OPTIONAL)</FieldLabel>
          <TextField value={form.time ?? ''} onChangeText={(t) => setF({ time: t })} placeholder="09:00" fontSize={15} />
        </View>

        <View>
          <FieldLabel>DAY</FieldLabel>
          <Stepper onDown={() => setF({ day: Math.max(1, day - 1) })} onUp={() => setF({ day: Math.min(DAYS_IN_MONTH, day + 1) })}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 20, color: C.white }}>{MONTH_ABBR} {day}</Text>
          </Stepper>
        </View>

        {!valid ? <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 1, color: C.red }}>▸ GIVE THE EVENT A NAME</Text> : null}

        <View style={{ flexDirection: 'row', gap: 9 }}>
          <AnimatedPressable
            onPress={valid ? saveEvent : undefined}
            onPressIn={valid ? press.onPressIn : undefined}
            onPressOut={valid ? press.onPressOut : undefined}
            style={[{ flex: 1, opacity: valid ? 1 : 0.4 }, press.style]}
          >
            <View>
              <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.white, transform: [{ skewX: '-9deg' }] }} />
              <View style={{ backgroundColor: C.red, borderWidth: 2, borderColor: C.white, paddingVertical: 14, alignItems: 'center', transform: [{ skewX: '-9deg' }] }}>
                <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.2, color: C.white, transform: [{ skewX: '9deg' }] }}>{editing ? 'SAVE CHANGES' : 'ADD EVENT'}</Text>
              </View>
            </View>
          </AnimatedPressable>
          {editing ? (
            <AnimatedPressable onPress={deleteEvent} style={{ paddingVertical: 14, paddingHorizontal: 15, borderWidth: 2, borderColor: C.red, transform: [{ skewX: '-9deg' }] }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 16, color: C.red, transform: [{ skewX: '9deg' }] }}>DELETE</Text>
            </AnimatedPressable>
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
}
