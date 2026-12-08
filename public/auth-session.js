const authJwtPattern = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

function isAuthJwt(value) {
  return typeof value === 'string' && value.length <= 8192 && authJwtPattern.test(value);
}

export async function verifyEmailOtp(client, email, otp) {
  const result = await client.emailOtp.verifyEmail({ email, otp });
  if (result.error) throw result.error;
}

export async function readVerifiedAuth(client, fetchImpl = globalThis.fetch) {
  const result = await client.getSession();
  if (result.error) throw result.error;

  const session = result.data?.session;
  const user = result.data?.user || session?.user;
  if (!session || !user) return { status: 'signed-out' };
  if (user.emailVerified !== true) return { status: 'unverified', user };

  let token = session.token;
  if (!isAuthJwt(token)) {
    const response = await fetchImpl('/api/auth/token', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (response.status === 401 || response.status === 403) return { status: 'signed-out' };
    if (!response.ok) throw new Error('Could not retrieve your sign-in token.');

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new Error('Could not retrieve a valid sign-in token.');
    }
    token = payload?.token;
  }

  if (!isAuthJwt(token)) throw new Error('Could not retrieve a valid sign-in token.');
  return { status: 'authenticated', user, token };
}
