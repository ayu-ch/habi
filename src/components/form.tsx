// ─────────────────────────────────────────────────────────────
// Shared form controls for the editing sheets: field label, the
// dark text input, and the ±stepper.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Pressable, StyleProp, Text, TextInput, TextStyle, View, ViewStyle } from 'react-native';
import { addDays, addMonths, shortDate, TODAY_ISO, weekdayName } from '../logic/clock';
import { C, FONT, osw } from '../theme';

export function FieldLabel({ children, style }: { children: string; style?: StyleProp<TextStyle> }) {
  return (
    <Text style={[{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.8, color: C.muted, marginBottom: 6 }, style]}>
      {children}
    </Text>
  );
}

export function TextField({
  value,
  onChangeText,
  placeholder,
  keyboardType,
  muted = false,
  fontSize = 16,
  weight = 500,
  style,
}: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'numeric' | 'number-pad';
  muted?: boolean;
  fontSize?: number;
  weight?: 300 | 400 | 500;
  style?: StyleProp<TextStyle>;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={C.muted2}
      keyboardType={keyboardType}
      selectionColor={C.red}
      style={[
        {
          backgroundColor: C.card,
          borderWidth: 2,
          borderColor: muted ? C.muted3 : C.white,
          color: muted ? C.muted : C.white,
          fontFamily: osw(weight),
          fontSize,
          paddingHorizontal: 11,
          paddingVertical: 10,
        },
        style,
      ]}
    />
  );
}

/** ±stepper: a minus button, a bordered center display, and a plus. */
export function Stepper({
  onDown,
  onUp,
  children,
}: {
  onDown: () => void;
  onUp: () => void;
  children: React.ReactNode;
}) {
  const btn = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} style={{ width: 44, height: 44, borderWidth: 2, borderColor: C.white, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: FONT.anton, fontSize: 20, color: C.white }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      {btn('−', onDown)}
      <View style={{ flex: 1, borderWidth: 2, borderColor: C.white, backgroundColor: C.card, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' } as ViewStyle}>
        {children}
      </View>
      {btn('+', onUp)}
    </View>
  );
}

/** Date picker for the sheets: ±1 day stepper plus week / month jumps. */
export function DateStepper({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const jumps = [
    { label: '−1W', to: () => addDays(date, -7) },
    { label: 'TODAY', to: () => TODAY_ISO },
    { label: '+1W', to: () => addDays(date, 7) },
    { label: '+1M', to: () => addMonths(date, 1) },
  ];
  return (
    <View>
      <Stepper onDown={() => onChange(addDays(date, -1))} onUp={() => onChange(addDays(date, 1))}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 20, color: C.white }}>{shortDate(date)}</Text>
        <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.2, color: C.muted }}>{weekdayName(date)}</Text>
      </Stepper>
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
        {jumps.map((j) => (
          <Pressable key={j.label} onPress={() => onChange(j.to())} accessibilityRole="button" accessibilityLabel={j.label} style={{ paddingHorizontal: 9, paddingVertical: 5, borderWidth: 1, borderColor: C.muted3 }}>
            <Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.muted }}>{j.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
