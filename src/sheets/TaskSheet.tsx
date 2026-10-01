// ─────────────────────────────────────────────────────────────
// TASK SHEET — create / edit a planned action. Feeds a stat, may
// attach a bond and move money; supports delete + undo. New tasks are
// auto-filled by Jev as you type (see src/jev/useJevAutofill.ts).
// ─────────────────────────────────────────────────────────────
import React, { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { SLOT_NAMES } from '../data/seed';
import { shortDate, TODAY_ISO } from '../logic/clock';
import { useStore } from '../store/useStore';
import { C, FONT, osw, TINTS } from '../theme';
import { BottomSheet } from '../components/Sheet';
import { AnimatedPressable, Chip } from '../components/bits';
import { DateStepper, FieldLabel, Stepper, TextField } from '../components/form';
import { Halftone, usePress } from '../components/primitives';
import { JevStatus, useJevAutofill } from '../jev/useJevAutofill';
import { reportError } from '../lib/report';
import { useSocial } from '../social/useSocial';

const YEN_QUICK = [
  { label: 'CLEAR', v: '' },
  { label: '500', v: '500' },
  { label: '2,000', v: '2000' },
  { label: '5,000', v: '5000' },
];

function SaveButton({ label, enabled, onPress, style }: { label: string; enabled: boolean; onPress: () => void; style?: any }) {
  const press = usePress(-2, -2);
  return (
    <AnimatedPressable
      onPress={enabled ? onPress : undefined}
      onPressIn={enabled ? press.onPressIn : undefined}
      onPressOut={enabled ? press.onPressOut : undefined}
      style={[{ flex: 1, opacity: enabled ? 1 : 0.4 }, press.style, style]}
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

export function TaskSheet() {
  const { height } = useWindowDimensions();
  const form = useStore((s) => s.form);
  const stats = useStore((s) => s.stats);
  const links = useStore((s) => s.links);
  const groups = useStore((s) => s.groups);
  const tasks = useStore((s) => s.tasks);
  const setF = useStore((s) => s.setF);
  const closeSheet = useStore((s) => s.closeSheet);
  const saveTask = useStore((s) => s.saveTask);
  const deleteTask = useStore((s) => s.deleteTask);
  const undoTask = useStore((s) => s.undoTask);

  const editing = !!form.id;
  const [touched, setTouched] = useState({ stat: false, amt: false, people: false });
  const touch = (k: keyof typeof touched) => {
    if (!touched[k]) setTouched((t) => ({ ...t, [k]: true }));
  };
  const jev = useJevAutofill(!editing, touched);
  const [sendInvites, setSendInvites] = useState(true);
  const invite = useSocial((s) => s.invite);
  const socialReady = useSocial((s) => !!s.profile);
  const editingTask = editing ? tasks.find((t) => t.id === form.id) : undefined;
  const canUndo = !!(editingTask && editingTask.done);
  const title = form.title ?? '';
  const valid = title.trim().length > 0;
  const amt = form.amt ?? 2;
  const date = form.date ?? TODAY_ISO;
  const dir = form.yenDir ?? -1;
  const dirCol = dir > 0 ? C.green : C.red;
  const statName = stats.find((s) => s.id === form.stat)?.name ?? '';
  const linkIds = form.linkIds ?? [];
  // Attached people with linked app accounts: a new task can be sent to them as an invite.
  const invitees = links.filter((l) => l.uid && linkIds.includes(l.id));
  const save = () => {
    // Shaped to pass firestore.rules (lengths, HH:MM time, whole-number effort).
    const time = (form.time ?? '').trim();
    const invite_ = {
      title: title.trim().slice(0, 120),
      note: (form.sub ?? '').trim().slice(0, 300),
      date,
      slot: form.slot ?? 0,
      time: /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : '',
      stat: form.stat ?? 'kno',
      amt: Math.min(5, Math.max(1, Math.round(amt))),
    };
    const targets = !editing && sendInvites && socialReady ? invitees : [];
    saveTask();
    for (const l of targets) {
      invite(l.uid!, invite_).catch((e) => {
        reportError(e, 'send invite');
        useStore.getState().flash('!', `INVITE TO ${(l.accountName || l.name).toUpperCase()} NOT SENT`);
      });
    }
  };

  const toggleBond = (id: number) => {
    touch('people');
    setF({ linkIds: linkIds.includes(id) ? linkIds.filter((x) => x !== id) : [...linkIds, id] });
  };
  const applyGroup = (memberIds: number[]) => {
    touch('people');
    const merged = new Set(linkIds);
    memberIds.forEach((m) => merged.add(m));
    setF({ linkIds: [...merged] });
  };
  const groupFull = (memberIds: number[]) => memberIds.length > 0 && memberIds.every((m) => linkIds.includes(m));
  const firstOf = (id: number) => links.find((l) => l.id === id)?.name.split(' ')[0] ?? '';
  const bondNote =
    linkIds.length === 0
      ? 'Attach people and finishing this feeds their bonds too.'
      : linkIds.length === 1
        ? `Completing this also moves ${firstOf(linkIds[0])} +14 toward their next rank.`
        : `Completing this moves ${linkIds.length} bonds +14 each.`;

  const header = (
    <View style={{ overflow: 'hidden', backgroundColor: C.red, paddingHorizontal: 16, paddingTop: 13, paddingBottom: 14 }}>
      <Halftone width={430} height={70} color={C.ink} cell={10} dot={1.5} opacity={0.24} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 24, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>
          {editing ? 'EDIT TASK' : 'NEW TASK'}
        </Text>
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1.4, color: C.ink }}>{shortDate(date)}</Text>
      </View>
    </View>
  );

  return (
    <BottomSheet onClose={closeSheet} header={header} height={height}>
      <View style={{ gap: 16 }}>
        <View>
          <FieldLabel>WHAT ARE YOU DOING</FieldLabel>
          <TextField value={title} onChangeText={(t) => setF({ title: t })} placeholder="Study for the stats final" />
          {!editing ? <JevBadge status={jev} /> : null}
        </View>
        <View>
          <FieldLabel>DETAIL (OPTIONAL)</FieldLabel>
          <TextField value={form.sub ?? ''} onChangeText={(t) => setF({ sub: t })} placeholder="Library, 90 minutes, no phone" muted fontSize={13} weight={300} />
        </View>

        <View>
          <FieldLabel>TIME SLOT</FieldLabel>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {SLOT_NAMES.map((n, i) => (
              <Chip key={n} label={n} on={form.slot === i} onPress={() => setF({ slot: i })} style={{ flex: 1 }} fontSize={13} />
            ))}
          </View>
        </View>

        <View>
          <FieldLabel>TIME (OPTIONAL)</FieldLabel>
          <TextField value={form.time ?? ''} onChangeText={(t) => setF({ time: t })} placeholder="17:30" muted fontSize={13} weight={300} />
        </View>

        <View>
          <FieldLabel>WHICH STAT DOES IT FEED</FieldLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {stats.map((st, i) => (
              <Chip key={st.id} label={st.name} on={form.stat === st.id} tone={TINTS[i % TINTS.length]} onPress={() => { touch('stat'); setF({ stat: st.id }); }} fontSize={12} letterSpacing={0.6} paddingVertical={9} paddingHorizontal={3} style={{ width: '31.5%' }} />
            ))}
          </View>
        </View>

        <View>
          <FieldLabel>HOW MUCH IS IT WORTH</FieldLabel>
          <Stepper onDown={() => { touch('amt'); setF({ amt: Math.max(1, amt - 1) }); }} onUp={() => { touch('amt'); setF({ amt: Math.min(5, amt + 1) }); }}>
            <Text>
              <Text style={{ fontFamily: FONT.anton, fontSize: 22, color: C.white }}>+{amt}</Text>
              <Text style={{ fontFamily: FONT.mono, fontSize: 9, color: C.muted }}>  {statName}</Text>
            </Text>
          </Stepper>
          <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2, marginTop: 5 }}>
            1 = a token effort · 5 = a whole afternoon that actually cost you something.
          </Text>
        </View>

        <View>
          <FieldLabel>WHO IS IT WITH (OPTIONAL)</FieldLabel>
          {groups.length > 0 ? (
            <>
              <Text style={{ fontFamily: FONT.mono, fontSize: 7, letterSpacing: 1.4, color: C.muted2, marginBottom: 5 }}>GROUPS — TAP TO ADD EVERYONE</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 9 }}>
                {groups.map((g) => (
                  <Chip key={g.id} label={`${g.name} (${g.memberIds.length})`} on={groupFull(g.memberIds)} tone={C.wine} onPress={() => applyGroup(g.memberIds)} font={osw(600)} fontSize={12} letterSpacing={0.4} paddingVertical={7} paddingHorizontal={10} />
                ))}
              </View>
            </>
          ) : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Chip label="NOBODY" on={linkIds.length === 0} tone={C.muted3} onPress={() => { touch('people'); setF({ linkIds: [] }); }} font={osw(600)} fontSize={12} letterSpacing={0.4} paddingVertical={7} paddingHorizontal={10} />
            {links.map((l, i) => (
              <Chip key={l.id} label={l.name.split(' ')[0]} on={linkIds.includes(l.id)} tone={TINTS[i % TINTS.length]} onPress={() => toggleBond(l.id)} font={osw(600)} fontSize={12} letterSpacing={0.4} paddingVertical={7} paddingHorizontal={10} />
            ))}
          </View>
          <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2, marginTop: 5 }}>{bondNote}</Text>
        </View>

        {invitees.length && !editing && socialReady ? (
          <Pressable onPress={() => setSendInvites((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: sendInvites }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: sendInvites ? C.white : C.muted3, backgroundColor: C.card, paddingHorizontal: 11, paddingVertical: 10 }}>
            <View style={{ width: 20, height: 20, borderWidth: 2, borderColor: sendInvites ? C.white : C.muted3, backgroundColor: sendInvites ? C.red : 'transparent', alignItems: 'center', justifyContent: 'center', transform: [{ skewX: '-9deg' }] }}>
              {sendInvites ? <Text style={{ fontFamily: FONT.anton, fontSize: 12, lineHeight: 15, color: C.white }}>✓</Text> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 14, color: C.white }}>SEND AS INVITE TO {invitees.map((l) => (l.accountName || l.name).split(' ')[0].toUpperCase()).join(', ')}</Text>
              <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2, marginTop: 2 }}>When they accept, it's added to their day too.</Text>
            </View>
          </Pressable>
        ) : null}

        <View>
          <FieldLabel>MONEY (OPTIONAL)</FieldLabel>
          <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
            <Chip label="SPENT" on={dir < 0} tone={C.red} onPress={() => setF({ yenDir: -1 })} fontSize={13} letterSpacing={0.8} paddingVertical={9} style={{ flex: 1 }} />
            <Chip label="EARNED" on={dir > 0} tone={C.green} fgOverride={dir > 0 ? C.ink : undefined} onPress={() => setF({ yenDir: 1 })} fontSize={13} letterSpacing={0.8} paddingVertical={9} style={{ flex: 1 }} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 20, color: dirCol }}>¥</Text>
            <TextField
              value={form.yen ?? ''}
              onChangeText={(t) => setF({ yen: t.replace(/[^0-9]/g, '') })}
              placeholder="0"
              keyboardType="number-pad"
              fontSize={18}
              style={{ flex: 1, fontFamily: FONT.anton }}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
            {YEN_QUICK.map((c) => (
              <QuickChip key={c.label} label={c.label} onPress={() => setF({ yen: c.v })} />
            ))}
          </View>
          <Text style={{ fontFamily: osw(300), fontSize: 11, color: C.muted2, marginTop: 5 }}>
            {dir < 0 ? 'Comes out of your wallet' : 'Goes into your wallet'} when you complete the task.
          </Text>
        </View>

        <View>
          <FieldLabel>DAY</FieldLabel>
          <DateStepper date={date} onChange={(d) => setF({ date: d })} />
        </View>

        {!valid ? (
          <Text style={{ fontFamily: FONT.mono, fontSize: 10, letterSpacing: 1, color: C.red }}>▸ GIVE IT A NAME BEFORE YOU SAVE IT</Text>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 9 }}>
          <SaveButton label={editing ? 'SAVE CHANGES' : invitees.length && sendInvites && socialReady ? 'ADD + INVITE' : 'ADD TASK'} enabled={valid} onPress={save} />
          {editing ? (
            <AnimatedPressable onPress={deleteTask} style={{ paddingVertical: 14, paddingHorizontal: 15, borderWidth: 2, borderColor: C.red, transform: [{ skewX: '-9deg' }] }}>
              <Text style={{ fontFamily: FONT.anton, fontSize: 16, color: C.red, transform: [{ skewX: '9deg' }] }}>DELETE</Text>
            </AnimatedPressable>
          ) : null}
        </View>

        {canUndo ? (
          <AnimatedPressable onPress={() => undoTask(editingTask)} style={{ paddingVertical: 11, borderWidth: 2, borderColor: C.muted, borderStyle: 'dashed', alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1.4, color: C.muted }}>↩ MARK AS NOT DONE (REFUNDS POINTS & MONEY)</Text>
          </AnimatedPressable>
        ) : null}
      </View>
    </BottomSheet>
  );
}

function QuickChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <AnimatedPressable onPress={onPress} style={{ paddingHorizontal: 9, paddingVertical: 5, borderWidth: 1, borderColor: C.muted3 }}>
      <Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.muted }}>{label}</Text>
    </AnimatedPressable>
  );
}

/** Shows what Jev did: thinking, the latency + confidence, or nothing. */
function JevBadge({ status }: { status: JevStatus }) {
  if (status.state === 'idle' || status.state === 'error') return null;
  const text =
    status.state === 'thinking'
      ? '▸ JEV · THINKING…'
      : status.applied
        ? `▸ JEV · ${status.ms} MS · ${Math.round(status.confidence * 100)}% SURE`
        : `▸ JEV · ${status.ms} MS · NOT SURE — PICK THE STAT`;
  return (
    <View style={{ alignSelf: 'flex-start', marginTop: 6, borderWidth: 1, borderColor: status.state === 'done' && status.applied ? C.white : C.muted3, paddingHorizontal: 7, paddingVertical: 3, transform: [{ skewX: '-9deg' }] }}>
      <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1, color: status.state === 'done' && status.applied ? C.white : C.muted, transform: [{ skewX: '9deg' }] }}>{text}</Text>
    </View>
  );
}
