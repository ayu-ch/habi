// ─────────────────────────────────────────────────────────────
// BOND SHEET — create / edit a social link: name, role and a
// starting rank.
// ─────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { need } from '../logic/progression';
import { reportError } from '../lib/report';
import { findByEmail } from '../social/api';
import { useSocial } from '../social/useSocial';
import { useStore } from '../store/useStore';
import { C, FONT, osw } from '../theme';
import { BottomSheet } from '../components/Sheet';
import { AnimatedPressable } from '../components/bits';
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
        <AccountLink />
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

/**
 * Link this bond to the person's app account (by email), so tasks with
 * them can be sent as hangout invites. Only finds people whose profile
 * is public; they only ever see your name.
 */
function AccountLink() {
  const accountUid = useStore((s) => s.form.accountUid ?? null);
  const accountName = useStore((s) => s.form.accountName ?? '');
  const setF = useStore((s) => s.setF);
  const authed = useStore((s) => s.authed);
  const myUid = useSocial((s) => s.uid);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const link = async () => {
    const e = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return setMsg('That doesn’t look like an email.');
    setBusy(true);
    setMsg(null);
    try {
      const found = await findByEmail(e);
      if (!found) setMsg('No public profile with that email. They need the app, signed in, with their profile set to PUBLIC.');
      else if (found.uid === myUid) setMsg('That’s you.');
      else {
        setF({ accountUid: found.uid, accountName: found.name });
        setEmail('');
      }
    } catch (err) {
      reportError(err, 'find friend');
      setMsg('Couldn’t search — check your connection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <FieldLabel>THEIR APP ACCOUNT (FOR INVITES)</FieldLabel>
      {accountUid ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: C.white, backgroundColor: C.card, paddingHorizontal: 11, paddingVertical: 9 }}>
          <Text style={{ flex: 1, fontFamily: FONT.monoB, fontSize: 10, letterSpacing: 1, color: C.green }}>▸ LINKED · {accountName.toUpperCase()}</Text>
          <Pressable onPress={() => setF({ accountUid: null, accountName: '' })} accessibilityRole="button" accessibilityLabel="Unlink account">
            <Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.muted }}>UNLINK</Text>
          </Pressable>
        </View>
      ) : !authed ? (
        <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2 }}>Sign in to link this bond to their account.</Text>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextField value={email} onChangeText={setEmail} placeholder="their@email.com" muted fontSize={13} weight={300} style={{ flex: 1 }} />
          <Pressable onPress={link} disabled={busy || !email.trim()} accessibilityRole="button" accessibilityLabel="Link account" style={{ opacity: busy || !email.trim() ? 0.4 : 1 }}>
            <View style={{ backgroundColor: C.wine, borderWidth: 2, borderColor: C.white, paddingHorizontal: 12, paddingVertical: 10, transform: [{ skewX: '-9deg' }] }}>
              {busy ? <ActivityIndicator color={C.white} size="small" /> : <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1, color: C.white, transform: [{ skewX: '9deg' }] }}>LINK</Text>}
            </View>
          </Pressable>
        </View>
      )}
      {msg ? <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.red, marginTop: 5, lineHeight: 15 }}>{msg}</Text> : null}
    </View>
  );
}

