// Security-rules tests for ../firestore.rules, run against the local
// Firestore emulator (nothing real is touched):  npm test
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, describe, it } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';

let env;
const ALICE = { uid: 'alice', email: 'Alice@Example.com' };
const BOB = { uid: 'bob', email: 'bob@example.com' };
const EVE = { uid: 'eve', email: 'eve@example.com' };

const db = (u) => env.authenticatedContext(u.uid, { email: u.email }).firestore();
const profile = (u, extra = {}) => ({ name: u.uid.toUpperCase(), emailLower: u.email.toLowerCase(), discoverable: true, updatedAt: serverTimestamp(), ...extra });
const task = (extra = {}) => ({ title: 'Gym', note: '', date: '2026-10-02', slot: 2, time: '18:00', stat: 'ath', amt: 2, ...extra });
const invite = (extra = {}) => ({
  fromUid: ALICE.uid, fromName: 'ALICE', toUid: BOB.uid, status: 'pending', task: task(),
  createdAt: serverTimestamp(), updatedAt: serverTimestamp(), ...extra,
});

/** Seed data bypassing the rules. */
async function seed(fn) {
  await env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
}
const seedProfiles = (...users) =>
  seed((s) => Promise.all(users.map((u) => setDoc(doc(s, 'profiles', u.uid), { name: u.uid.toUpperCase(), emailLower: u.email.toLowerCase(), discoverable: u.hidden ? false : true, updatedAt: new Date() }))));
const seedInvite = (id, data = {}) => seed((s) => setDoc(doc(s, 'invites', id), { ...invite(), createdAt: new Date(), updatedAt: new Date(), ...data }));

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-habi',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 },
  });
});
after(() => env.cleanup());
beforeEach(() => env.clearFirestore());

describe('users/{uid} — private app data', () => {
  it('owner can read and write their own data', async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), 'users', 'alice'), { tasks: [] }));
    await assertSucceeds(getDoc(doc(db(ALICE), 'users', 'alice')));
  });
  it("nobody else can read or write it", async () => {
    await seed((s) => setDoc(doc(s, 'users', 'alice'), { notes: 'private' }));
    await assertFails(getDoc(doc(db(BOB), 'users', 'alice')));
    await assertFails(setDoc(doc(db(BOB), 'users', 'alice'), { hacked: true }));
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'users', 'alice')));
  });
});

describe('profiles', () => {
  it('you can create your own profile with your own email', async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), 'profiles', 'alice'), profile(ALICE)));
  });
  it("can't claim someone else's email", async () => {
    await assertFails(setDoc(doc(db(EVE), 'profiles', 'eve'), profile(EVE, { emailLower: 'bob@example.com' })));
  });
  it("can't write someone else's profile", async () => {
    await assertFails(setDoc(doc(db(EVE), 'profiles', 'bob'), profile(BOB)));
  });
  it("can't add extra fields or an empty / overlong name", async () => {
    await assertFails(setDoc(doc(db(ALICE), 'profiles', 'alice'), profile(ALICE, { admin: true })));
    await assertFails(setDoc(doc(db(ALICE), 'profiles', 'alice'), profile(ALICE, { name: '' })));
    await assertFails(setDoc(doc(db(ALICE), 'profiles', 'alice'), profile(ALICE, { name: 'x'.repeat(41) })));
  });
  it('findable profiles can be read and found by email', async () => {
    await seedProfiles(BOB);
    await assertSucceeds(getDoc(doc(db(ALICE), 'profiles', 'bob')));
    await assertSucceeds(getDocs(query(collection(db(ALICE), 'profiles'), where('emailLower', '==', 'bob@example.com'), where('discoverable', '==', true))));
  });
  it('hidden profiles are invisible to others, but not to their owner', async () => {
    await seedProfiles({ ...BOB, hidden: true });
    await assertFails(getDoc(doc(db(ALICE), 'profiles', 'bob')));
    await assertSucceeds(getDoc(doc(db(BOB), 'profiles', 'bob')));
  });
  it("can't list profiles without the findable filter", async () => {
    await seedProfiles(BOB);
    await assertFails(getDocs(query(collection(db(ALICE), 'profiles'), where('emailLower', '==', 'bob@example.com'))));
    await assertFails(getDocs(collection(db(ALICE), 'profiles')));
  });
});

describe('invites — sending', () => {
  beforeEach(() => seedProfiles(ALICE, BOB, EVE));

  it('you can invite someone with a profile', async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), 'invites', 'i1'), invite()));
  });
  it("can't fake the sender's name", async () => {
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ fromName: 'BOB' })));
  });
  it("can't send as someone else", async () => {
    await assertFails(setDoc(doc(db(EVE), 'invites', 'i1'), invite()));
  });
  it("can't invite yourself or someone without a profile", async () => {
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ toUid: 'alice' })));
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ toUid: 'nobody' })));
  });
  it('rejects bad tasks, extra fields and non-pending status', async () => {
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ task: task({ amt: 9 }) })));
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ task: task({ date: 'tomorrow' }) })));
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ task: task({ secret: 'x' }) })));
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ status: 'accepted' })));
    await assertFails(setDoc(doc(db(ALICE), 'invites', 'i1'), invite({ extra: 1 })));
  });
});

describe('invites — reading', () => {
  beforeEach(async () => {
    await seedProfiles(ALICE, BOB, EVE);
    await seedInvite('i1');
  });
  it('sender and recipient can read it; nobody else', async () => {
    await assertSucceeds(getDoc(doc(db(ALICE), 'invites', 'i1')));
    await assertSucceeds(getDoc(doc(db(BOB), 'invites', 'i1')));
    await assertFails(getDoc(doc(db(EVE), 'invites', 'i1')));
  });
  it('you can list your incoming and sent invites, not everyone’s', async () => {
    await assertSucceeds(getDocs(query(collection(db(BOB), 'invites'), where('toUid', '==', 'bob'))));
    await assertSucceeds(getDocs(query(collection(db(ALICE), 'invites'), where('fromUid', '==', 'alice'))));
    await assertFails(getDocs(collection(db(EVE), 'invites')));
    await assertFails(getDocs(query(collection(db(EVE), 'invites'), where('toUid', '==', 'bob'))));
  });
});

describe('invites — responding', () => {
  const touch = (status) => ({ status, updatedAt: serverTimestamp() });
  beforeEach(async () => {
    await seedProfiles(ALICE, BOB, EVE);
    await seedInvite('i1');
  });

  it('the recipient can accept or decline', async () => {
    await assertSucceeds(updateDoc(doc(db(BOB), 'invites', 'i1'), touch('accepted')));
    await seedInvite('i2');
    await assertSucceeds(updateDoc(doc(db(BOB), 'invites', 'i2'), touch('declined')));
  });
  it("the recipient can't change the task while responding", async () => {
    await assertFails(updateDoc(doc(db(BOB), 'invites', 'i1'), { ...touch('accepted'), task: task({ title: 'Changed' }) }));
  });
  it("the sender can cancel, but can't accept for them", async () => {
    await assertFails(updateDoc(doc(db(ALICE), 'invites', 'i1'), touch('accepted')));
    await assertSucceeds(updateDoc(doc(db(ALICE), 'invites', 'i1'), touch('cancelled')));
  });
  it("the recipient can't cancel; strangers can't do anything", async () => {
    await assertFails(updateDoc(doc(db(BOB), 'invites', 'i1'), touch('cancelled')));
    await assertFails(updateDoc(doc(db(EVE), 'invites', 'i1'), touch('accepted')));
    await assertFails(deleteDoc(doc(db(EVE), 'invites', 'i1')));
  });
  it('once answered, an invite is final', async () => {
    await seedInvite('done', { status: 'accepted' });
    await assertFails(updateDoc(doc(db(BOB), 'invites', 'done'), touch('declined')));
    await assertFails(updateDoc(doc(db(ALICE), 'invites', 'done'), touch('cancelled')));
  });
  it('only the sender can delete', async () => {
    await assertFails(deleteDoc(doc(db(BOB), 'invites', 'i1')));
    await assertSucceeds(deleteDoc(doc(db(ALICE), 'invites', 'i1')));
  });
});
