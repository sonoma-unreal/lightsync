import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountStore } from '../src/account-store.js';

test('account sessions use opaque tokens and can be revoked', async () => {
  const store = createAccountStore({ databaseUrl: '' });
  await store.initialize();
  const token = await store.createSession({ sub: 'google-subject', email: 'host@example.test', name: 'Ada Lovelace', firstName: 'Ada' });
  assert.ok(token.length >= 40);
  assert.equal(token.includes('google-subject'), false);
  assert.deepEqual(await store.readSession(token), { sub: 'google-subject', email: 'host@example.test', name: 'Ada Lovelace', firstName: 'Ada' });
  await store.revokeSession(token);
  assert.equal(await store.readSession(token), null);
  await store.close();
});

test('saved show data is scoped to its account and deletable', async () => {
  const store = createAccountStore({ databaseUrl: '' });
  const id = await store.createShow('owner-a', 'Late night', { effect: 'ripple' });
  assert.equal((await store.getShow('owner-b', id)), null);
  await store.updateShow('owner-a', id, 'Opening night', { effect: 'comet' });
  assert.deepEqual((await store.getShow('owner-a', id)).config, { effect: 'comet' });
  assert.equal((await store.listShows('owner-b')).length, 0);
  assert.equal(await store.deleteShow('owner-b', id), false);
  assert.equal(await store.deleteShow('owner-a', id), true);
  assert.equal(await store.getShow('owner-a', id), null);
  await store.close();
});

test('verified Managed Auth accounts inherit shows from one matching legacy Google account', async () => {
  const store = createAccountStore({ databaseUrl: '' });
  const legacySession = await store.createSession({ sub: 'legacy-google', email: 'host@example.test', name: 'Ada Host' });
  const showId = await store.createShow('legacy-google', 'Opening night', { effect: 'ripple' });

  const account = await store.syncManagedAccount({
    sub: 'managed-user',
    email: 'HOST@example.test',
    name: 'Ada Host',
    emailVerified: true,
  });

  assert.equal(account.legacyShowsMigrated, true);
  assert.equal(account.legacyMigrationRequired, false);
  assert.equal(await store.readSession(legacySession), null);
  assert.equal((await store.getShow('legacy-google', showId)), null);
  assert.deepEqual((await store.getShow('managed-user', showId)).config, { effect: 'ripple' });
  await store.close();
});

test('ambiguous legacy email matches are not merged into a Managed Auth account', async () => {
  const store = createAccountStore({ databaseUrl: '' });
  await store.createSession({ sub: 'legacy-google-a', email: 'host@example.test', name: 'Host A' });
  await store.createSession({ sub: 'legacy-google-b', email: 'host@example.test', name: 'Host B' });
  const showA = await store.createShow('legacy-google-a', 'Show A', { effect: 'pulse' });
  const showB = await store.createShow('legacy-google-b', 'Show B', { effect: 'beacon' });

  const account = await store.syncManagedAccount({
    sub: 'managed-user',
    email: 'host@example.test',
    name: 'New Host',
    emailVerified: true,
  });

  assert.equal(account.legacyShowsMigrated, false);
  assert.equal(account.legacyMigrationRequired, true);
  assert.equal((await store.listShows('managed-user')).length, 0);
  assert.ok(await store.getShow('legacy-google-a', showA));
  assert.ok(await store.getShow('legacy-google-b', showB));
  await assert.rejects(() => store.syncManagedAccount({
    sub: 'unverified-user',
    email: 'host@example.test',
    emailVerified: false,
  }), /verified Managed Auth user/);
  await store.close();
});
