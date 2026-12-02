/**
 * Fail fast on unsafe production configuration.
 * Call once at process boot (before listen) and from focused unit tests.
 */
export function assertProductionGuardrails(env = process.env) {
  if (env.NODE_ENV !== 'production') {
    return { ok: true, skipped: true };
  }

  if (!env.JWT_SECRET || !String(env.JWT_SECRET).trim()) {
    throw new Error('JWT_SECRET is required in production');
  }

  if (env.ALLOW_DEV_AUTH === 'true') {
    throw new Error(
      'ALLOW_DEV_AUTH must not be enabled when NODE_ENV=production'
    );
  }

  if (env.USE_MEMORY_MONGO === 'true') {
    throw new Error(
      'USE_MEMORY_MONGO cannot be used when NODE_ENV=production'
    );
  }

  if (env.TON_CHAIN_MOCK === 'true') {
    throw new Error(
      'TON_CHAIN_MOCK cannot be used when NODE_ENV=production'
    );
  }

  return { ok: true };
}
