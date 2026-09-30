// ─────────────────────────────────────────────────────────────
// Verifies a Firebase Auth ID token (the signed-in user of the app),
// following Firebase's rules for third-party JWT libraries:
// https://firebase.google.com/docs/auth/admin/verify-id-tokens
// ─────────────────────────────────────────────────────────────
import { importX509, jwtVerify, type JWTPayload } from 'jose';

const KEYS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

// Google rotates these keys; cache per isolate until Cache-Control says to refresh.
let cached: { keys: Record<string, CryptoKey>; expires: number } | null = null;

async function publicKeys(): Promise<Record<string, CryptoKey>> {
  if (cached && Date.now() < cached.expires) return cached.keys;
  const res = await fetch(KEYS_URL);
  if (!res.ok) throw new Error(`Could not fetch Firebase keys (${res.status})`);
  const pems = (await res.json()) as Record<string, string>;
  const keys: Record<string, CryptoKey> = {};
  for (const [kid, pem] of Object.entries(pems)) keys[kid] = await importX509(pem, 'RS256');
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') ?? '')?.[1] ?? 3600);
  cached = { keys, expires: Date.now() + maxAge * 1000 };
  return keys;
}

export interface FirebaseUser {
  uid: string;
  email?: string;
}

/** Returns the user, or null if the token is missing or invalid. */
export async function verifyIdToken(token: string, projectId: string): Promise<FirebaseUser | null> {
  try {
    const keys = await publicKeys();
    const { payload } = await jwtVerify(
      token,
      (header) => {
        const key = header.kid ? keys[header.kid] : undefined;
        if (!key) throw new Error('Unknown key id');
        return key;
      },
      { algorithms: ['RS256'], issuer: `https://securetoken.google.com/${projectId}`, audience: projectId },
    );
    // jose checks exp/iss/aud; Firebase also requires these.
    const now = Date.now() / 1000 + 60; // small clock-skew allowance
    const p = payload as JWTPayload & { auth_time?: number; email?: string };
    if (!p.sub || (p.iat ?? Infinity) > now || (p.auth_time ?? Infinity) > now) return null;
    return { uid: p.sub, email: p.email };
  } catch {
    return null;
  }
}
