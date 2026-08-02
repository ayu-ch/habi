// ─────────────────────────────────────────────────────────────
// Central error reporting. Today it logs; wiring a real crash service
// (Sentry, Bugsnag) is a one-line change here — everything already
// calls reportError().
//
// To add Sentry later:
//   1. npx expo install @sentry/react-native
//   2. Sentry.init({ dsn: process.env.EXPO_PUBLIC_SENTRY_DSN })  (in App)
//   3. replace the body below with Sentry.captureException(error, { extra: { context } })
// ─────────────────────────────────────────────────────────────
export function reportError(error: unknown, context?: string) {
  if (context) console.error(`[error] ${context}:`, error);
  else console.error('[error]', error);
}
