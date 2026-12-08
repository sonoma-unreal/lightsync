import { createAuthClient } from '@neon/auth';

export function createLightSyncAuthClient(authUrl) {
  return createAuthClient(authUrl);
}
