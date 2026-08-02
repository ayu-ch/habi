// ─────────────────────────────────────────────────────────────
// AUTH — email/password sign in + sign up. Shown until a user is
// authenticated; on success App swaps in the tracker.
// ─────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
} from 'firebase/auth';
import { auth } from '../firebase';
import { reportError } from '../lib/report';
import { firebaseReady } from '../firebaseConfig';
import { useStore } from '../store/useStore';
import { C, FONT, osw } from '../theme';
import { PrimaryButton } from '../components/bits';
import { Halftone } from '../components/primitives';

const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'That email address looks off.',
  'auth/missing-password': 'Enter a password.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/email-already-in-use': 'That email already has an account — sign in instead.',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/wrong-password': 'Email or password is incorrect.',
  'auth/user-not-found': 'No account with that email — create one.',
  'auth/network-request-failed': 'Network error. Check your connection.',
  'auth/too-many-requests': 'Too many attempts. Wait a moment and retry.',
};

export function AuthScreen() {
  const insets = useSafeAreaInsets();
  const closeAuth = useStore((s) => s.closeAuth);
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const submit = async () => {
    setNotice(null);
    if (!firebaseReady) {
      setError('Cloud sync is not configured yet — set your Firebase keys in .env.');
      return;
    }
    if (!emailValid) return setError('Enter a valid email address.');
    if (password.length < 6) return setError('Password must be at least 6 characters.');

    setBusy(true);
    setError(null);
    try {
      if (mode === 'up') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        // Fire-and-forget verification email; don't block sign-in on it.
        sendEmailVerification(cred.user).catch((e) => reportError(e, 'sendEmailVerification'));
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      // onAuthStateChanged in App takes over from here.
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      setError(MESSAGES[code] ?? (e as Error).message ?? 'Something went wrong.');
      setBusy(false);
    }
  };

  const forgot = async () => {
    setError(null);
    setNotice(null);
    if (!firebaseReady) return setError('Cloud sync is not configured yet — set your Firebase keys in .env.');
    if (!emailValid) return setError('Enter your email above, then tap "Forgot password".');
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice(`Password reset link sent to ${email.trim()}.`);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      setError(MESSAGES[code] ?? 'Could not send reset email.');
    }
  };

  const inputStyle = {
    backgroundColor: C.card,
    borderWidth: 2,
    borderColor: C.white,
    color: C.white,
    fontFamily: osw(500),
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  } as const;

  return (
    <View style={{ flex: 1, backgroundColor: C.ink }}>
      <Halftone width={520} height={1000} color={C.white} cell={8} dot={1} opacity={0.05} drift />
      <Pressable onPress={closeAuth} hitSlop={10} style={{ position: 'absolute', top: insets.top + 12, right: 18, zIndex: 5, borderWidth: 2, borderColor: C.muted3, paddingHorizontal: 12, paddingVertical: 7, transform: [{ skewX: '-10deg' }] }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 13, letterSpacing: 1, color: C.muted, transform: [{ skewX: '10deg' }] }}>✕ CLOSE</Text>
      </Pressable>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 26, paddingTop: insets.top + 40, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          {/* wordmark */}
          <View style={{ marginBottom: 30 }}>
            <View style={{ alignSelf: 'flex-start', backgroundColor: C.red, paddingHorizontal: 12, paddingTop: 3, paddingBottom: 6, transform: [{ skewX: '-9deg' }, { rotate: '-1.5deg' }] }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 15, letterSpacing: 3, color: C.white, transform: [{ skewX: '9deg' }] }}>PERSONA</Text>
            </View>
            <Text style={{ fontFamily: FONT.anton, fontSize: 46, lineHeight: 50, color: C.white, transform: [{ skewX: '-8deg' }], marginTop: 6, textShadowColor: C.red, textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 0 }}>
              LIFE{'\n'}TRACKER
            </Text>
            <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 2, color: C.muted, marginTop: 8 }}>
              {mode === 'in' ? 'SIGN IN TO CONTINUE' : 'CREATE YOUR ACCOUNT'}
            </Text>
          </View>

          <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.8, color: C.muted, marginBottom: 6 }}>EMAIL</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={C.muted2}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            selectionColor={C.red}
            style={inputStyle}
          />

          <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.8, color: C.muted, marginTop: 14, marginBottom: 6 }}>PASSWORD</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={C.muted2}
            autoCapitalize="none"
            secureTextEntry
            selectionColor={C.red}
            style={inputStyle}
          />

          {mode === 'in' ? (
            <Pressable onPress={forgot} hitSlop={8} style={{ alignSelf: 'flex-end', marginTop: 10 }}>
              <Text style={{ fontFamily: osw(500), fontSize: 12, color: C.muted }}>Forgot password?</Text>
            </Pressable>
          ) : null}

          {error ? (
            <Text style={{ fontFamily: FONT.mono, fontSize: 11, letterSpacing: 0.5, color: C.red, marginTop: 14, lineHeight: 15 }}>▸ {error}</Text>
          ) : null}
          {notice ? (
            <Text style={{ fontFamily: FONT.mono, fontSize: 11, letterSpacing: 0.5, color: C.green, marginTop: 14, lineHeight: 15 }}>✓ {notice}</Text>
          ) : null}

          <View style={{ marginTop: 22 }}>
            {busy ? (
              <View style={{ paddingVertical: 15, alignItems: 'center', backgroundColor: C.red, borderWidth: 2, borderColor: C.white, transform: [{ skewX: '-9deg' }] }}>
                <ActivityIndicator color={C.white} />
              </View>
            ) : (
              <PrimaryButton label={mode === 'in' ? 'SIGN IN' : 'CREATE ACCOUNT'} onPress={submit} />
            )}
          </View>

          <Pressable onPress={() => { setMode(mode === 'in' ? 'up' : 'in'); setError(null); }} style={{ marginTop: 20, alignItems: 'center' }} hitSlop={8}>
            <Text style={{ fontFamily: osw(400), fontSize: 13, color: C.muted }}>
              {mode === 'in' ? "No account yet?  " : 'Already have one?  '}
              <Text style={{ color: C.red, fontFamily: osw(600) }}>{mode === 'in' ? 'Create one' : 'Sign in'}</Text>
            </Text>
          </Pressable>

          <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2, textAlign: 'center', marginTop: 22, lineHeight: 16 }}>
            An account is optional — your data is always saved on this device.{'\n'}Sign in to back it up and sync across devices.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
