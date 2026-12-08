import test from 'node:test';
import assert from 'node:assert/strict';
import { readVerifiedAuth, verifyEmailOtp } from '../public/auth-session.js';

const jwt = 'eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJob3N0In0.c2lnbmF0dXJl';
const verifiedUser = { email: 'host@example.test', emailVerified: true };

function clientWithSession(session, user = verifiedUser) {
  return {
    getSession: async () => ({ data: { session, user } }),
    token: async () => { throw new Error('Do not call the SDK token method'); },
  };
}

test('email verification is followed by session retrieval and extracts its JWT', async () => {
  const calls = [];
  const client = {
    emailOtp: {
      verifyEmail: async (input) => {
        calls.push(['verify', input]);
        return { data: { status: true } };
      },
    },
    getSession: async () => {
      calls.push(['getSession']);
      return { data: { session: { token: jwt }, user: verifiedUser } };
    },
    token: async () => { throw new Error('Do not call the SDK token method'); },
  };

  await verifyEmailOtp(client, verifiedUser.email, '123456');
  const auth = await readVerifiedAuth(client, async () => assert.fail('session JWT should be used'));

  assert.deepEqual(calls, [
    ['verify', { email: verifiedUser.email, otp: '123456' }],
    ['getSession'],
  ]);
  assert.deepEqual(auth, { status: 'authenticated', user: verifiedUser, token: jwt });
});

test('missing session JWT is retrieved directly with browser credentials and no cache', async () => {
  const optionsSeen = [];
  const fetchImpl = async (url, options) => {
    optionsSeen.push({ url, options });
    return new Response(JSON.stringify({ token: jwt }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  const auth = await readVerifiedAuth(clientWithSession({ token: null }), fetchImpl);

  assert.deepEqual(auth, { status: 'authenticated', user: verifiedUser, token: jwt });
  assert.deepEqual(optionsSeen, [{
    url: '/api/auth/token',
    options: {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    },
  }]);
});

test('missing sessions return signed-out without requesting a token', async () => {
  let fetchCalled = false;
  const auth = await readVerifiedAuth(clientWithSession(null, null), async () => {
    fetchCalled = true;
    return new Response('{}');
  });

  assert.deepEqual(auth, { status: 'signed-out' });
  assert.equal(fetchCalled, false);
});

test('unverified sessions do not request or use a JWT', async () => {
  let fetchCalled = false;
  const auth = await readVerifiedAuth(clientWithSession({ token: jwt }, {
    email: verifiedUser.email,
    emailVerified: false,
  }), async () => {
    fetchCalled = true;
    return new Response(JSON.stringify({ token: jwt }));
  });

  assert.deepEqual(auth, { status: 'unverified', user: { email: verifiedUser.email, emailVerified: false } });
  assert.equal(fetchCalled, false);
});

test('expired sessions return signed-out and malformed token responses fail safely', async () => {
  const expired = await readVerifiedAuth(clientWithSession({}), async () => new Response('{}', { status: 401 }));
  assert.deepEqual(expired, { status: 'signed-out' });

  await assert.rejects(
    readVerifiedAuth(clientWithSession({}), async () => new Response(JSON.stringify({ token: 'not-a-jwt' }), { status: 200 })),
    /Could not retrieve a valid sign-in token/,
  );
  await assert.rejects(
    readVerifiedAuth(clientWithSession({}), async () => new Response('{}', { status: 503 })),
    /Could not retrieve your sign-in token/,
  );
});
