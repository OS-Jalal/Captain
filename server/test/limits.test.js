import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { loadConfig } from '../src/config.js';
import { start } from './helpers.js';

let app;
before(async () => (app = await start({ loginLimit: 3 })));
after(() => app?.stop());

test('repeated failed logins are blocked', async () => {
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await app.call('POST', '/api/auth/login', { body: { username: 'nobody', password: 'x' } })).status);
  assert.deepEqual(statuses, [401, 401, 401, 429, 429]);
});

test('the server refuses to start with a weak secret', () => {
  assert.throws(() => loadConfig({ MONGO_URI: 'x', JWT_SECRET: 'short' }), /32/);
  assert.throws(() => loadConfig({ JWT_SECRET: 'x'.repeat(40) }), /MONGO_URI/);
});
