import { createClient, createClientFromEnv } from '@aws-amplifygen3/backend-client-js';

/**
 * Server-side Amplify Gen 3 client.
 * Reads AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY from the environment.
 */
export function getServerBackendClient() {
  return createClientFromEnv();
}

/**
 * Browser-side Amplify Gen 3 client (returns null when backend env vars are not configured,
 * allowing Stowaway's zero-login local scanner to run without a cloud backend).
 */
export function getBrowserBackendClient() {
  const url = process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_URL;
  const key = process.env.NEXT_PUBLIC_AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

export function isBackendConfiguredOnServer(): boolean {
  return Boolean(process.env.AMPLIFY_BACKEND_URL && process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY);
}
