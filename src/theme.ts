// ─────────────────────────────────────────────────────────────
// Design tokens — Persona-5 inspired palette, fonts and motion.
// Mirrors the color/typography system from the source design canvas.
// ─────────────────────────────────────────────────────────────
import { Easing } from 'react-native-reanimated';

/** Core palette. */
export const C = {
  ink: '#0B0A0A', // app background / "black"
  outer: '#171314', // device shell background
  card: '#16110F', // raised card fill
  red: '#E4132B', // primary accent
  white: '#FFFFFF',
  muted: '#9C9298', // secondary text
  muted2: '#6E6669', // tertiary text
  muted3: '#4A4245', // borders / disabled
  green: '#4ADE80', // positive money
  orange: '#C2410C',
  wine: '#8E1F3D',
} as const;

/** Accent tints, cycled across stats / links (matches TINTS in source). */
export const TINTS = ['#E4132B', '#A80C1D', '#D2145A', '#7A0413', '#C2410C', '#8E1F3D'] as const;

/** Font families as registered by @expo-google-fonts. */
export const FONT = {
  anton: 'Anton_400Regular',
  mono: 'SpaceMono_400Regular',
  monoB: 'SpaceMono_700Bold',
} as const;

/** Oswald weight → registered family name. */
export const OSWALD: Record<number, string> = {
  300: 'Oswald_300Light',
  400: 'Oswald_400Regular',
  500: 'Oswald_500Medium',
  600: 'Oswald_600SemiBold',
  700: 'Oswald_700Bold',
};

/** Helper for Oswald text at a given weight. */
export const osw = (weight: 300 | 400 | 500 | 600 | 700 = 400) => OSWALD[weight];

/** The signature P5 easing: cubic-bezier(.2,.95,.15,1). */
export const EASE = Easing.bezier(0.2, 0.95, 0.15, 1);
export const EASE_OUT = Easing.out(Easing.cubic);

/** Font names to preload (imported by the font hooks in App). */
export const DEVICE = { width: 402, height: 874 } as const;

/** Standard scroll content padding shared by every screen. */
export const SCREEN_PAD = { paddingHorizontal: 15, paddingTop: 18, paddingBottom: 150 } as const;
