// ─────────────────────────────────────────────────────────────
// Shared form controls for the editing sheets: field label, the
// dark text input, and the ±stepper.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Pressable, StyleProp, Text, TextInput, TextStyle, View, ViewStyle } from 'react-native';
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
