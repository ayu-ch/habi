// ─────────────────────────────────────────────────────────────
// Persona Life Tracker — app root. Loads fonts, wires the gesture
// root + safe area, and composes the header, the current screen,
// the floating menu and every overlay.
// ─────────────────────────────────────────────────────────────
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { onAuthStateChanged } from 'firebase/auth';

import { Anton_400Regular, useFonts } from '@expo-google-fonts/anton';
import {
  Oswald_300Light,
  Oswald_400Regular,
  Oswald_500Medium,
  Oswald_600SemiBold,
  Oswald_700Bold,
} from '@expo-google-fonts/oswald';
import { SpaceMono_400Regular, SpaceMono_700Bold } from '@expo-google-fonts/space-mono';

import { C } from './src/theme';
import { auth } from './src/firebase';
import { startSync, stopSync } from './src/store/sync';
import { useSocial } from './src/social/useSocial';
import { AuthScreen } from './src/auth/AuthScreen';
import { useStore } from './src/store/useStore';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { Header } from './src/components/Header';
import { SyncBanner } from './src/components/SyncBanner';
import { Enter, Halftone } from './src/components/primitives';
import { HomeScreen } from './src/screens/HomeScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { LinksScreen } from './src/screens/LinksScreen';
import { CalendarScreen } from './src/screens/CalendarScreen';
import { WalletScreen } from './src/screens/WalletScreen';
import { InvitesScreen } from './src/screens/InvitesScreen';
import { TaskSheet } from './src/sheets/TaskSheet';
import { BondSheet } from './src/sheets/BondSheet';
import { MoneySheet } from './src/sheets/MoneySheet';
import { EventSheet } from './src/sheets/EventSheet';
import { GroupSheet } from './src/sheets/GroupSheet';
import { LinkDetailSheet } from './src/sheets/LinkDetailSheet';
import { RankSlam } from './src/overlays/RankSlam';
import { Toast } from './src/overlays/Toast';
import { CommandMenu } from './src/overlays/CommandMenu';
import { MenuTrigger } from './src/overlays/MenuTrigger';
import { TalkOverlay } from './src/overlays/TalkOverlay';
import { useAgent } from './src/agent/useAgent';
import type { EnterType } from './src/components/primitives';
import type { ScreenId } from './src/types';

const ENTER: Record<ScreenId, EnterType> = {
  home: 'rise',
  stats: 'swipe',
  links: 'swipe',
  cal: 'rise',
  money: 'swipe',
  invites: 'rise',
};

function CurrentScreen({ screen }: { screen: ScreenId }) {
  switch (screen) {
    case 'stats':
      return <StatsScreen />;
    case 'links':
      return <LinksScreen />;
    case 'cal':
      return <CalendarScreen />;
    case 'invites':
      return <InvitesScreen />;
    case 'money':
      return <WalletScreen />;
    default:
      return <HomeScreen />;
  }
}

// Phone-width column so the layout reads the same from small phones up
// to tablets (on wide screens it centers instead of stretching).
const MAX_COLUMN = 520;

function Root() {
  const { width, height } = useWindowDimensions();
  const colW = Math.min(width, MAX_COLUMN);
  const screen = useStore((s) => s.screen);
  const sheet = useStore((s) => s.sheet);
  const selId = useStore((s) => s.selId);
  const slam = useStore((s) => s.slam);
  const slamSeq = useStore((s) => s.slamSeq);
  const toast = useStore((s) => s.toast);
  const toastSeq = useStore((s) => s.toastSeq);
  const menuOpen = useStore((s) => s.menuOpen);
  const authOpen = useStore((s) => s.authOpen);
  const showHalftone = useStore((s) => s.settings.showHalftone);
  const talkOpen = useAgent((s) => s.open);

  return (
    <View style={{ flex: 1, backgroundColor: C.ink, alignItems: 'center' }}>
      <View style={{ flex: 1, width: '100%', maxWidth: MAX_COLUMN, overflow: 'hidden' }}>
        {showHalftone ? <Halftone width={colW} height={height} color={C.white} cell={8} dot={1} opacity={0.055} drift /> : null}

        <Header />
        <SyncBanner />

        {/* Each screen owns its own scroll container (ScrollView / FlatList),
            so nothing nests a VirtualizedList inside a ScrollView. */}
        <Enter key={screen} type={ENTER[screen]} style={{ flex: 1 }}>
          <CurrentScreen screen={screen} />
        </Enter>

        {!menuOpen && !talkOpen ? <MenuTrigger /> : null}

        {/* overlays (each manages its own z-index) */}
        {selId != null && sheet == null ? <LinkDetailSheet /> : null}
        {sheet === 'task' ? <TaskSheet /> : null}
        {sheet === 'link' ? <BondSheet /> : null}
        {sheet === 'money' ? <MoneySheet /> : null}
        {sheet === 'event' ? <EventSheet /> : null}
        {sheet === 'group' ? <GroupSheet /> : null}
        {talkOpen ? <TalkOverlay /> : null}
        {menuOpen ? <CommandMenu /> : null}
        {toast ? <Toast key={toastSeq} /> : null}
        {slam ? <RankSlam key={slamSeq} /> : null}
        {authOpen ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 95 }}>
            <AuthScreen />
          </View>
        ) : null}
      </View>

      <StatusBar style="light" />
    </View>
  );
}

function Loading() {
  return (
    <View style={{ flex: 1, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator color={C.red} />
    </View>
  );
}

export default function App() {
  const [loaded] = useFonts({
    Anton_400Regular,
    Oswald_300Light,
    Oswald_400Regular,
    Oswald_500Medium,
    Oswald_600SemiBold,
    Oswald_700Bold,
    SpaceMono_400Regular,
    SpaceMono_700Bold,
  });

  // Wait for the locally-persisted data to load back in before showing the app,
  // so it never flashes empty on launch.
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  useEffect(() => {
    const unsub = useStore.persist.onFinishHydration(() => setHydrated(true));
    if (useStore.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);

  // Optional cloud sync: sign-in is NOT required. When a user is signed in we
  // sync their data with Firestore; otherwise the app runs on local data only.
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      useStore.getState().setAuth(u ? { email: u.email } : null);
      if (u) {
        startSync(u.uid);
        if (u.email) useSocial.getState().start(u.uid, u.email);
      } else {
        stopSync();
        useSocial.getState().stop();
      }
    });
    return unsub;
  }, []);

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.ink }}>
        <SafeAreaProvider>{loaded && hydrated ? <Root /> : <Loading />}</SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
