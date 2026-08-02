// ─────────────────────────────────────────────────────────────
// Top-level error boundary — turns a render crash into a recoverable,
// on-brand screen instead of a white screen of death. Error boundaries
// must be class components in React.
// ─────────────────────────────────────────────────────────────
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { reportError } from '../lib/report';
import { C, FONT, osw } from '../theme';

interface Props {
  children: React.ReactNode;
}
interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, message: error instanceof Error ? error.message : String(error) };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    reportError(error, `render boundary${info.componentStack ? ` @${info.componentStack.trim().split('\n')[0]}` : ''}`);
  }

  reset = () => this.setState({ hasError: false, message: '' });

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <View style={{ flex: 1, backgroundColor: C.ink, alignItems: 'center', justifyContent: 'center', padding: 30 }}>
        <View style={{ alignSelf: 'center', backgroundColor: C.red, paddingHorizontal: 12, paddingTop: 3, paddingBottom: 6, transform: [{ skewX: '-9deg' }, { rotate: '-1.5deg' }] }}>
          <Text style={{ fontFamily: FONT.anton, fontSize: 15, letterSpacing: 3, color: C.white, transform: [{ skewX: '9deg' }] }}>SOMETHING BROKE</Text>
        </View>
        <Text style={{ fontFamily: FONT.anton, fontSize: 40, lineHeight: 46, color: C.white, transform: [{ skewX: '-8deg' }], marginTop: 10, textShadowColor: C.red, textShadowOffset: { width: 4, height: 4 }, textShadowRadius: 0, textAlign: 'center' }}>
          HANG ON
        </Text>
        <Text style={{ fontFamily: osw(300), fontSize: 13, color: C.muted, textAlign: 'center', marginTop: 14, lineHeight: 18, maxWidth: 300 }}>
          Your data is safe on this device. Try again — if it keeps happening, restart the app.
        </Text>
        {__DEV__ ? (
          <Text style={{ fontFamily: FONT.mono, fontSize: 10, color: C.muted2, textAlign: 'center', marginTop: 12, maxWidth: 320 }}>{this.state.message}</Text>
        ) : null}
        <Pressable onPress={this.reset} style={{ marginTop: 26 }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, right: -4, bottom: -4, backgroundColor: C.white, transform: [{ skewX: '-9deg' }] }} />
          <View style={{ backgroundColor: C.red, borderWidth: 2, borderColor: C.white, paddingVertical: 13, paddingHorizontal: 34, transform: [{ skewX: '-9deg' }] }}>
            <Text style={{ fontFamily: FONT.anton, fontSize: 16, letterSpacing: 1.5, color: C.white, transform: [{ skewX: '9deg' }] }}>TRY AGAIN</Text>
          </View>
        </Pressable>
      </View>
    );
  }
}
