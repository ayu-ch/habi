// ─────────────────────────────────────────────────────────────
// CALENDAR — a month grid (‹ › to move between months) with event dots
// + exam hatching, a selected-day detail card, and add/edit for tasks
// and events (exam / deadline / event). The month shown is the month of
// the selected date.
// ─────────────────────────────────────────────────────────────
import React, { useMemo, useState } from 'react';
import { Alert, LayoutChangeEvent, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';
import { SLOT_NAMES, yen } from '../data/seed';
import { addMonths, daysInMonth, firstWeekday, isoOf, monthName, parseISO, shortDate, TODAY, TODAY_ISO, weekdayName } from '../logic/clock';
import { useStore } from '../store/useStore';
import { C, FONT, osw, SCREEN_PAD } from '../theme';
import { AngledCard } from '../components/AngledCard';

const DOWS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const KIND_COL: Record<string, string> = { EXAM: C.red, DUE: '#A80C1D', EVENT: C.ink, TASK: C.ink, FREE: C.muted2 };

function ExamHatch() {
  return (
    <Svg width="100%" height="100%" style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs>
        <Pattern id="exam" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <Rect x={0} y={0} width={3} height={8} fill="rgba(228,19,43,0.45)" />
        </Pattern>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#exam)" />
    </Svg>
  );
}

export function CalendarScreen() {
  const tasks = useStore((s) => s.tasks);
  const events = useStore((s) => s.events);
  const journal = useStore((s) => s.journal);
  const links = useStore((s) => s.links);
  const removeJournal = useStore((s) => s.removeJournal);
  const calDate = useStore((s) => s.calDate);
  const setCalDate = useStore((s) => s.setCalDate);

  // The month on screen is the selected date's month.
  const sel = parseISO(calDate);
  const viewYear = sel.getFullYear();
  const viewMonth0 = sel.getMonth();
  const monthDays = daysInMonth(viewYear, viewMonth0);
  const isCurrentMonth = calDate.slice(0, 7) === TODAY_ISO.slice(0, 7);
  /** Move a month back/forward: land on today in the current month, else on the 1st. */
  const goMonth = (n: number) => {
    const first = addMonths(isoOf(viewYear, viewMonth0, 1), n);
    setCalDate(first.slice(0, 7) === TODAY_ISO.slice(0, 7) ? TODAY_ISO : first);
  };
  const prevLabel = monthName(parseISO(addMonths(isoOf(viewYear, viewMonth0, 1), -1)).getMonth()).slice(0, 3);
  const nextLabel = monthName(parseISO(addMonths(isoOf(viewYear, viewMonth0, 1), 1)).getMonth()).slice(0, 3);
  const openTask = useStore((s) => s.openTask);
  const openEvent = useStore((s) => s.openEvent);
  const removeTask = useStore((s) => s.removeTask);
  const removeEvent = useStore((s) => s.removeEvent);
  const statOf = useStore((s) => s.statOf);

  const [gridW, setGridW] = useState(0);
  const onGrid = (e: LayoutChangeEvent) => setGridW(e.nativeEvent.layout.width);
  const cell = gridW > 0 ? (gridW - 6 * 4) / 7 : 0;

  const cells = useMemo(() => {
    const out: { d: number | null; iso: string; past: boolean; exam: boolean; isToday: boolean; isSel: boolean; hasEvent: boolean; dot: string }[] = [];
    for (let b = 0; b < firstWeekday(viewYear, viewMonth0); b++) out.push({ d: null, iso: '', past: false, exam: false, isToday: false, isSel: false, hasEvent: false, dot: 'transparent' });
    for (let d = 1; d <= monthDays; d++) {
      const iso = isoOf(viewYear, viewMonth0, d);
      const dayEvents = events.filter((e) => e.date === iso);
      const mine = tasks.filter((t) => t.date === iso);
      const exam = dayEvents.some((e) => e.kind === 'EXAM');
      const due = dayEvents.some((e) => e.kind === 'DUE');
      out.push({
        d,
        iso,
        past: iso < TODAY_ISO, // ISO dates sort as strings
        exam,
        isToday: iso === TODAY_ISO,
        isSel: iso === calDate,
        hasEvent: dayEvents.length + mine.length > 0,
        dot: exam ? C.red : due ? '#A80C1D' : C.white,
      });
    }
    return out;
  }, [tasks, events, calDate, viewYear, viewMonth0, monthDays]);

  const selEvents = useMemo(() => {
    const evs = events
      .filter((e) => e.date === calDate)
      .map((e) => ({ id: e.id, time: e.time, title: e.title, note: e.note, kind: e.kind, col: KIND_COL[e.kind] || C.muted2, event: e, task: null }));
    const dayTasks = tasks
      .filter((t) => t.date === calDate)
      .map((t) => ({
        id: t.id,
        time: t.time ?? SLOT_NAMES[t.slot].slice(0, 3),
        title: t.title,
        note: (t.done ? '✓ done · ' : '') + '+' + t.amt + ' ' + (statOf(t.stat)?.name ?? '') + (t.yen ? ' · ' + yen(t.yen) : ''),
        kind: 'TASK',
        col: C.ink,
        event: null,
        task: t,
      }));
    const all = [...evs, ...dayTasks];
    if (!all.length) return [{ id: 'none', time: '—', title: 'Nothing scheduled', note: 'An open day — add a task or an event.', kind: 'FREE', col: C.muted2, event: null, task: null }];
    return all;
  }, [tasks, events, calDate, statOf]);

  const dayJournal = useMemo(
    () =>
      journal
        .filter((j) => j.date === calDate)
        .map((j) => ({ ...j, who: j.linkIds.map((id) => links.find((l) => l.id === id)?.name).filter(Boolean).join(', ') })),
    [journal, links, calDate],
  );

  const selDayStr = shortDate(calDate);
  const selWeekday = weekdayName(calDate);

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={SCREEN_PAD} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 16 }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 38, lineHeight: 41, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.red, textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 0 }}>
          {monthName(viewMonth0)}{'\n'}{viewYear}
        </Text>
        <View style={{ alignItems: 'flex-end', gap: 8 }}>
          {isCurrentMonth ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1.4, color: C.muted }}>DAYS LEFT</Text>
              <Text style={{ fontFamily: FONT.anton, fontSize: 30, lineHeight: 36, color: C.red, transform: [{ skewX: '-8deg' }] }}>{monthDays - TODAY}</Text>
            </View>
          ) : (
            <Pressable onPress={() => setCalDate(TODAY_ISO)} accessibilityRole="button" accessibilityLabel="Back to today" style={{ borderWidth: 2, borderColor: C.white, backgroundColor: C.red, paddingHorizontal: 10, paddingVertical: 5, transform: [{ skewX: '-9deg' }] }}>
              <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1, color: C.white, transform: [{ skewX: '9deg' }] }}>TODAY</Text>
            </Pressable>
          )}
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[{ label: `‹ ${prevLabel}`, n: -1 }, { label: `${nextLabel} ›`, n: 1 }].map((b) => (
              <Pressable key={b.n} onPress={() => goMonth(b.n)} accessibilityRole="button" accessibilityLabel={b.n < 0 ? 'Previous month' : 'Next month'} style={{ borderWidth: 2, borderColor: C.muted3, paddingHorizontal: 9, paddingVertical: 5, transform: [{ skewX: '-9deg' }] }}>
                <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1, color: C.muted, transform: [{ skewX: '9deg' }] }}>{b.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      <AngledCard shape="leftLow" r={5} fill={C.card} stroke={C.white} strokeWidth={2} style={{ paddingHorizontal: 11, paddingVertical: 12 }}>
        <View style={{ flexDirection: 'row', marginBottom: 7 }}>
          {DOWS.map((w, i) => (
            <View key={i} style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 0.5, color: i === 0 || i === 6 ? C.red : C.muted }}>{w}</Text>
            </View>
          ))}
        </View>
        <View onLayout={onGrid} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {cells.map((c, idx) => {
            if (c.d == null) return <View key={idx} style={{ width: cell, height: cell }} />;
            const bg = c.isSel ? C.red : c.isToday ? 'rgba(255,255,255,0.14)' : 'transparent';
            const borderColor = c.isSel ? C.white : c.isToday ? C.white : 'rgba(255,255,255,0.22)';
            const borderWidth = c.isSel || c.isToday ? 2 : 1;
            const col = c.isSel ? C.white : c.past ? C.muted2 : C.white;
            return (
              <Pressable
                key={idx}
                onPress={() => setCalDate(c.iso)}
                style={{ width: cell, height: cell, borderWidth, borderColor, borderStyle: c.isToday && !c.isSel ? 'dashed' : 'solid', backgroundColor: bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
              >
                {c.exam ? <ExamHatch /> : null}
                <Text style={{ fontFamily: FONT.anton, fontSize: 13, color: col, transform: [{ skewX: '-7deg' }] }}>{c.d}</Text>
                {c.hasEvent ? <View style={{ position: 'absolute', bottom: 2, width: 9, height: 3, backgroundColor: c.dot, transform: [{ skewX: '-14deg' }] }} /> : null}
              </Pressable>
            );
          })}
        </View>
      </AngledCard>

      {/* selected day detail */}
      <View style={{ marginTop: 16, backgroundColor: C.white, overflow: 'hidden', transform: [{ rotate: '-1deg' }] }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 15, paddingTop: 11, paddingBottom: 10, backgroundColor: C.red }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 26, color: C.white, transform: [{ skewX: '-8deg' }] }}>{selDayStr}</Text>
          <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 1.4, color: C.ink }}>{selWeekday}</Text>
          <Text style={{ flex: 1, textAlign: 'right', fontFamily: FONT.mono, fontSize: 7, letterSpacing: 1, color: 'rgba(11,10,10,0.6)' }}>TAP TO EDIT · HOLD TO DELETE</Text>
        </View>
        <View>
          {selEvents.map((e) => {
            const Row = (
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingHorizontal: 15, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(11,10,10,0.14)' }}>
                <Text style={{ fontFamily: FONT.monoB, fontSize: 10, color: C.red, paddingTop: 2, width: 42 }}>{e.time}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT.anton, fontSize: 15, lineHeight: 19, color: C.ink }}>{e.title}</Text>
                  {e.note ? <Text style={{ fontFamily: osw(400), fontSize: 11, color: C.ink, opacity: 0.62, marginTop: 1 }}>{e.note}</Text> : null}
                </View>
                <View style={{ backgroundColor: e.col, paddingHorizontal: 6, paddingVertical: 2, transform: [{ skewX: '-11deg' }] }}>
                  <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 0.6, color: C.white }}>{e.kind}</Text>
                </View>
              </View>
            );
            const { task, event } = e;
            if (!task && !event) return <View key={e.id}>{Row}</View>;
            // Tap to edit (the sheet has DELETE); long-press to delete straight away.
            const confirmDelete = () =>
              Alert.alert(`Delete "${e.title}"?`, task?.done ? 'It was done — its points and money are refunded.' : undefined, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: () => (task ? removeTask(task.id) : removeEvent(event!.id)) },
              ]);
            return (
              <Pressable
                key={e.id}
                onPress={() => (task ? openTask(task) : openEvent(event!))}
                onLongPress={confirmDelete}
                accessibilityRole="button"
                accessibilityHint="Tap to edit, long-press to delete"
              >
                {Row}
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Pressable onPress={() => openTask(null, calDate)} style={{ flex: 1, paddingVertical: 11, backgroundColor: C.ink, alignItems: 'center', borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.15)' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1.4, color: C.white }}>+ TASK</Text>
          </Pressable>
          <Pressable onPress={() => openEvent(null, calDate)} style={{ flex: 1, paddingVertical: 11, backgroundColor: C.ink, alignItems: 'center' }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 14, letterSpacing: 1.4, color: C.white }}>+ EXAM / EVENT</Text>
          </Pressable>
        </View>
      </View>

      {dayJournal.length ? (
        <AngledCard shape="leftLow" r={5} fill={C.card} stroke={C.white} strokeWidth={2} shadow={{ dx: 5, dy: 5, color: 'rgba(228,19,43,0.85)' }} style={{ marginTop: 18, paddingHorizontal: 14, paddingTop: 14, paddingBottom: 13, gap: 10 }}>
          <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.8, color: C.red }}>JOURNAL · {selDayStr} · HOLD TO REMOVE</Text>
          {dayJournal.map((j) => (
            <Pressable key={j.id} onLongPress={() => removeJournal(j.id)} accessibilityHint="Long-press to remove">
              <Text style={{ fontFamily: osw(300), fontSize: 14, lineHeight: 20, color: C.white }}>{j.text}</Text>
              {j.who ? <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1, color: C.muted, marginTop: 4 }}>WITH {j.who.toUpperCase()}</Text> : null}
            </Pressable>
          ))}
        </AngledCard>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
        {[{ col: C.red, label: 'EXAM' }, { col: '#A80C1D', label: 'DEADLINE' }, { col: C.white, label: 'TASK / EVENT' }].map((g) => (
          <View key={g.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 11, height: 4, backgroundColor: g.col, transform: [{ skewX: '-14deg' }] }} />
            <Text style={{ fontFamily: FONT.mono, fontSize: 8, letterSpacing: 1, color: C.muted }}>{g.label}</Text>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
