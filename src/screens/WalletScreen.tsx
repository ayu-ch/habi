// ─────────────────────────────────────────────────────────────
// WALLET — balance headline, in/out/net summary and the ledger.
// The ledger grows unbounded over time, so it's a virtualized FlatList
// with the balance/summary as its header.
// ─────────────────────────────────────────────────────────────
import React, { useCallback, useMemo } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { CATS, yen } from '../data/seed';
import { MONTH_ABBR, MONTH_FULL } from '../logic/clock';
import { useStore } from '../store/useStore';
import { C, FONT, SCREEN_PAD } from '../theme';
import { AngledCard } from '../components/AngledCard';
import { PrimaryButton, SectionHeading } from '../components/bits';
import { Halftone } from '../components/primitives';
import type { Ledger } from '../types';

function LedgerRow({ e, onDelete }: { e: Ledger; onDelete: () => void }) {
  const cat = CATS.find((c) => c.id === e.cat) || CATS[1];
  const col = e.amount > 0 ? C.green : cat.col;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11, backgroundColor: C.card, borderLeftWidth: 4, borderLeftColor: col, paddingHorizontal: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 15, color: C.white, letterSpacing: 0.3 }}>{e.label}</Text>
        <View style={{ flexDirection: 'row', gap: 7, marginTop: 2, alignItems: 'center' }}>
          <View style={{ backgroundColor: col, paddingHorizontal: 5, paddingVertical: 1 }}>
            <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 0.8, color: C.ink }}>{e.cat}</Text>
          </View>
          <Text style={{ fontFamily: FONT.mono, fontSize: 8, color: C.muted2 }}>{MONTH_ABBR} {e.day}</Text>
        </View>
      </View>
      <Text style={{ fontFamily: FONT.anton, fontSize: 17, color: col, transform: [{ skewX: '-7deg' }] }}>{yen(e.amount)}</Text>
      <Pressable onPress={onDelete} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Delete ${e.label}`} style={{ paddingHorizontal: 4, paddingVertical: 2 }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 15, color: C.muted3 }}>✕</Text>
      </Pressable>
    </View>
  );
}
const LedgerRowMemo = React.memo(LedgerRow);

export function WalletScreen() {
  const wallet = useStore((s) => s.wallet);
  const ledger = useStore((s) => s.ledger);
  const openMoney = useStore((s) => s.openMoney);
  const deleteLedger = useStore((s) => s.deleteLedger);

  const monthIn = useMemo(() => ledger.filter((e) => e.amount > 0).reduce((a, e) => a + e.amount, 0), [ledger]);
  const monthOut = useMemo(() => ledger.filter((e) => e.amount < 0).reduce((a, e) => a + e.amount, 0), [ledger]);
  const balBg = wallet < 0 ? '#7A0413' : C.orange;

  const header = (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 9, marginBottom: 16 }}>
        <Text style={{ fontFamily: FONT.anton, fontSize: 38, lineHeight: 41, color: C.white, transform: [{ skewX: '-8deg' }], textShadowColor: C.red, textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 0 }}>
          WALLET
        </Text>
        <Text style={{ fontFamily: FONT.mono, fontSize: 9, letterSpacing: 1.2, color: C.muted, paddingBottom: 5 }}>{MONTH_FULL} LEDGER</Text>
      </View>

      <AngledCard shape="leftBias" r={7} fill={balBg} style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 18, overflow: 'hidden' }}>
        <Halftone width={370} height={140} color={C.ink} cell={10} dot={1.4} opacity={0.24} />
        <Text style={{ fontFamily: FONT.monoB, fontSize: 9, letterSpacing: 2, color: C.ink }}>CURRENT BALANCE</Text>
        <Text style={{ fontFamily: FONT.anton, fontSize: 46, lineHeight: 56, color: C.white, transform: [{ skewX: '-8deg' }], marginTop: 2, textShadowColor: C.ink, textShadowOffset: { width: 3, height: 3 }, textShadowRadius: 0 }}>
          {yen(wallet)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 10 }}>
          {[
            { k: 'IN', v: yen(monthIn) },
            { k: 'OUT', v: yen(monthOut) },
            { k: 'NET', v: yen(monthIn + monthOut) },
          ].map((x) => (
            <View key={x.k}>
              <Text style={{ fontFamily: FONT.monoB, fontSize: 8, letterSpacing: 1.2, color: C.ink }}>{x.k}</Text>
              <Text style={{ fontFamily: FONT.anton, fontSize: 17, color: C.white }}>{x.v}</Text>
            </View>
          ))}
        </View>
      </AngledCard>

      <PrimaryButton label="+ RECORD MONEY" onPress={openMoney} style={{ marginTop: 14 }} />

      <SectionHeading label="LEDGER" labelBg={C.white} labelFg={C.ink} ruleColor={C.red} rotate={-1.2} style={{ marginTop: 24, marginBottom: 12 }} />
    </View>
  );

  const renderItem = useCallback(
    ({ item }: { item: Ledger }) => <LedgerRowMemo e={item} onDelete={() => deleteLedger(item)} />,
    [deleteLedger],
  );

  return (
    <FlatList
      style={{ flex: 1 }}
      contentContainerStyle={SCREEN_PAD}
      data={ledger}
      keyExtractor={(e) => e.id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ItemSeparatorComponent={() => <View style={{ height: 9 }} />}
      ListEmptyComponent={
        <View style={{ borderWidth: 2, borderColor: C.muted3, borderStyle: 'dashed', paddingVertical: 22, paddingHorizontal: 16, alignItems: 'center' }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 16, color: C.muted2 }}>NO ENTRIES THIS MONTH</Text>
        </View>
      }
      showsVerticalScrollIndicator={false}
      initialNumToRender={12}
      windowSize={11}
      removeClippedSubviews
    />
  );
}
