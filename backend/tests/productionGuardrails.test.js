import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { assertProductionGuardrails } from '../src/config/productionGuardrails.js';

describe('assertProductionGuardrails', () => {
  it('is a no-op outside production', () => {
    const result = assertProductionGuardrails({
      NODE_ENV: 'development',
      ALLOW_DEV_AUTH: 'true',
      USE_MEMORY_MONGO: 'true',
      TON_CHAIN_MOCK: 'true'
    });
    assert.equal(result.ok, true);
    assert.equal(result.skipped, true);
  });

  it('requires JWT_SECRET in production', () => {
    assert.throws(
      () =>
        assertProductionGuardrails({
          NODE_ENV: 'production'
        }),
      /JWT_SECRET is required/
    );
  });

  it('rejects ALLOW_DEV_AUTH in production', () => {
    assert.throws(
      () =>
        assertProductionGuardrails({
          NODE_ENV: 'production',
          JWT_SECRET: 'prod-secret',
          ALLOW_DEV_AUTH: 'true'
        }),
      /ALLOW_DEV_AUTH/
    );
  });

  it('rejects USE_MEMORY_MONGO in production', () => {
    assert.throws(
      () =>
        assertProductionGuardrails({
          NODE_ENV: 'production',
          JWT_SECRET: 'prod-secret',
          USE_MEMORY_MONGO: 'true'
        }),
      /USE_MEMORY_MONGO/
    );
  });

  it('rejects TON_CHAIN_MOCK in production', () => {
    assert.throws(
      () =>
        assertProductionGuardrails({
          NODE_ENV: 'production',
          JWT_SECRET: 'prod-secret',
          TON_CHAIN_MOCK: 'true'
        }),
      /TON_CHAIN_MOCK/
    );
  });

  it('passes with a safe production env', () => {
    const result = assertProductionGuardrails({
      NODE_ENV: 'production',
      JWT_SECRET: 'prod-secret-long-enough'
    });
    assert.equal(result.ok, true);
  });
});

describe('runtime guards (ALLOW_DEV_AUTH / chain mock)', () => {
  it('isDevAuthEnabled ignores ALLOW_DEV_AUTH in production', async () => {
    const prevNode = process.env.NODE_ENV;
    const prevDev = process.env.ALLOW_DEV_AUTH;
    process.env.NODE_ENV = 'production';
    process.env.ALLOW_DEV_AUTH = 'true';
    try {
      const { isDevAuthEnabled } = await import('../src/middleware/auth.js');
      assert.equal(isDevAuthEnabled(), false);
    } finally {
      process.env.NODE_ENV = prevNode;
      if (prevDev === undefined) delete process.env.ALLOW_DEV_AUTH;
      else process.env.ALLOW_DEV_AUTH = prevDev;
    }
  });

  it('TON chain mock helpers throw in production', async () => {
    const prevNode = process.env.NODE_ENV;
    const prevMock = process.env.TON_CHAIN_MOCK;
    process.env.NODE_ENV = 'production';
    process.env.TON_CHAIN_MOCK = 'true';
    try {
      const { verifyInboundTonPayment } = await import(
        '../src/services/tonChainService.js'
      );
      await assert.rejects(
        () =>
          verifyInboundTonPayment({
            txHash: 'mock-abc',
            minValueNanoton: '1',
            expectedSender: 'EQA'
          }),
        /TON_CHAIN_MOCK/
      );
    } finally {
      process.env.NODE_ENV = prevNode;
      if (prevMock === undefined) delete process.env.TON_CHAIN_MOCK;
      else process.env.TON_CHAIN_MOCK = prevMock;
    }
  });
});
