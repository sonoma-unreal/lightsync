import { createRemoteJWKSet, errors, jwtVerify } from 'jose';

function authUrl(value, label) {
  const url = new URL(value);
  const localTestUrl = process.env.NODE_ENV === 'test' && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((!localTestUrl && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
    throw new Error(`${label} must be an HTTPS URL without credentials, query, or fragment`);
  }
  return url;
}

export function createManagedTokenVerifier(baseUrl, jwksUrl) {
  if (!baseUrl || !jwksUrl) return null;
  const authBase = authUrl(baseUrl, 'NEON_AUTH_BASE_URL');
  const jwks = createRemoteJWKSet(authUrl(jwksUrl, 'NEON_AUTH_JWKS_URL'));
  const issuer = authBase.origin;

  return async (token) => {
    if (typeof token !== 'string' || token.length > 8192) return null;
    try {
      const { payload } = await jwtVerify(token, jwks, {
        algorithms: ['EdDSA'],
        issuer,
        audience: issuer,
      });
      return payload;
    } catch (error) {
      if (error instanceof errors.JOSEError) return null;
      throw error;
    }
  };
}
