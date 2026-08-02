// ─────────────────────────────────────────────────────────────
// GROUP SHEET — create / edit a named group by selecting bonds.
// Groups are a shortcut for attaching several people to a task.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Text, useWindowDimensions, View } from 'react-native';
import { useStore } from '../store/useStore';
import { C, FONT, osw, TINTS } from '../theme';
import { BottomSheet } from '../components/Sheet';
import { AnimatedPressable, Chip } from '../components/bits';
import { FieldLabel, TextField } from '../components/form';
import { Halftone, usePress } from '../components/primitives';

export function GroupSheet() {
  const { height } = useWindowDimensions();
  const form = useStore((s) => s.form);
  const links = useStore((s) => s.links);
  const setF = useStore((s) => s.setF);
  const closeSheet = useStore((s) => s.closeSheet);
  const saveGroup = useStore((s) => s.saveGroup);
  const deleteGroup = useStore((s) => s.deleteGroup);

  const editing = !!form.id;
  const name = form.name ?? '';
  const valid = name.trim().length > 0;
  const memberIds = form.memberIds ?? [];
  const toggle = (id: number) => setF({ memberIds: memberIds.includes(id) ? memberIds.filter((x) => x !== id) : [...memberIds, id] });

  const press = usePress(-2, -2);

  const header = (
    <View style={{ overflow: 'hidden', backgroundColor: '#7A0413', paddingHorizontal: 16, paddingTop: 13, paddingBottom: 14 }}>
      <Halftone width={430} height={70} color={C.ink} cell={10} dot={1.5} opacity={0.24} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 24, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>
          {editing ? 'EDIT GROUP' : 'NEW GROUP'}
        </Text>
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1.4, color: C.ink }}>{memberIds.length} PEOPLE</Text>
      </View>
    </View>
  );

  return (
    <BottomSheet onClose={closeSheet} header={header} height={height}>
      <View style={{ gap: 16 }}>
        <View>
          <FieldLabel>GROUP NAME</FieldLabel>
          <TextField value={name} onChangeText={(t) => setF({ name: t })} placeholder="The band, study crew, flatmates…" />
        </View>

        <View>
          <FieldLabel>WHO IS IN IT</FieldLabel>
          {links.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {links.map((l, i) => (
                <Chip key={l.id} label={l.name.split(' ')[0]} on={memberIds.includes(l.id)} tone={TINTS[i % TINTS.length]} onPress={() => toggle(l.id)} font={osw(600)} fontSize={12} letterSpacing={0.4} paddingVertical={7} paddingHorizontal={10} />
              ))}
            </View>
          ) : (
            <Text style={{ fontFamily: osw(300), fontSize: 12, color: C.muted2 }}>
              Add some bonds first — then you can group them here.
            </Text>
          )}
        </View>

        {!valid ? <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 1, color: C.red }}>▸ GIVE THE GROUP A NAME</Text> : null}

        <View style={{ flexDirection: 'row', gap: 9 }}>
          <AnimatedPressable
            onPress={valid ? saveGroup : undefined}
            onPressIn={valid ? press.onPressIn : undefined}
            onPressOut={valid ? press.onPressOut : undefined}
            style={[{ flex: 1, opacity: valid ? 1 : 0.4 }, press.style]}
          >
            <View>
              <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.white, transform: [{ skewX: '-9deg' }] }} />
              <View style={{ backgroundColor: C.red, borderWidth: 2, borderColor: C.white, paddingVertical: 14, alignItems: 'center', transform: [{ skewX: '-9deg' }] }}>
                <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.2, color: C.white, transform: [{ skewX: '9deg' }] }}>{editing ? 'SAVE CHANGES' : 'CREATE GROUP'}</Text>
              </View>
            </View>
          </AnimatedPressable>
          {editing ? (
            <AnimatedPressable onPress={deleteGroup} style={{ paddingVertical: 14, paddingHorizontal: 15, borderWidth: 2, borderColor: C.red, transform: [{ skewX: '-9deg' }] }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 16, color: C.red, transform: [{ skewX: '9deg' }] }}>DELETE</Text>
            </AnimatedPressable>
          ) : null}
        </View>
      </View>
    </BottomSheet>
  );
}
