import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AdminPanelUser from '../src/models/AdminPanelUser.js';
import { bootstrapAdminPanelUser } from '../src/services/adminPanelService.js';

const BOOTSTRAP_USERNAME = 'bootstrapadmin';
const BOOTSTRAP_PASSWORD = 'bootstrap-secret-pass-9';

let memoryServer;
let savedUsername;
let savedPassword;

before(async () => {
  process.env.NODE_ENV = 'test';
  savedUsername = process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME;
  savedPassword = process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD;

  memoryServer = await MongoMemoryServer.create();
  await mongoose.connect(memoryServer.getUri('tapearn-admin-bootstrap-test'));
});

after(async () => {
  if (savedUsername === undefined) delete process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME;
  else process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = savedUsername;
  if (savedPassword === undefined) delete process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD;
  else process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = savedPassword;

  await mongoose.disconnect();
  if (memoryServer) await memoryServer.stop();
});

beforeEach(async () => {
  await AdminPanelUser.deleteMany({});
  delete process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME;
  delete process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD;
});

describe('bootstrapAdminPanelUser', () => {
  it('skips creation when bootstrap env vars are unset', async () => {
    const result = await bootstrapAdminPanelUser();

    assert.equal(result.seeded, false);
    assert.equal(result.reason, 'missing_env');
    assert.equal(await AdminPanelUser.countDocuments(), 0);
  });

  it('skips creation when only username is set', async () => {
    process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = BOOTSTRAP_USERNAME;

    const result = await bootstrapAdminPanelUser();

    assert.equal(result.seeded, false);
    assert.equal(result.reason, 'missing_env');
    assert.equal(await AdminPanelUser.countDocuments(), 0);
  });

  it('creates a bcrypt-hashed admin user when env vars are provided', async () => {
    process.env.ADMIN_PANEL_BOOTSTRAP_USERNAME = BOOTSTRAP_USERNAME;
    process.env.ADMIN_PANEL_BOOTSTRAP_PASSWORD = BOOTSTRAP_PASSWORD;

    const result = await bootstrapAdminPanelUser();

    assert.equal(result.seeded, true);
    assert.equal(result.username, BOOTSTRAP_USERNAME);
    assert.ok(result.id);

    const user = await AdminPanelUser.findOne({ username: BOOTSTRAP_USERNAME });
    assert.ok(user);
    assert.notEqual(user.passwordHash, BOOTSTRAP_PASSWORD);
    assert.match(user.passwordHash, /^\$2[aby]\$/);
    assert.equal(await bcrypt.compare(BOOTSTRAP_PASSWORD, user.passwordHash), true);
    assert.equal(await bcrypt.compare('wrong-password', user.passwordHash), false);
  });
});
