import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { config } from '../src/config.ts';
import { password } from './helpers.ts';
test('startup and one-shot provisioning', async t => {
  assert.throws(() => config({}), /MONGO_URI/);
  assert.throws(() => config({ MONGO_URI: 'invalid', PUBLIC_URL: 'javascript:void(0)' }), /PUBLIC_URL/);
  const m = await MongoMemoryServer.create();
  t.after(async () => {
    await m.stop();
  });
  const env = { ...process.env, MONGO_URI: m.getUri('captain'), ADMIN_USERNAME: 'admin', ADMIN_PASSWORD: password };
  const run = (script: string) => new Promise<{ status: number | null, stderr: string, stdout: string; }>((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/' + script + '.ts'], { env: { ...env, NODE_TEST_CONTEXT: undefined }, timeout: 15000 });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => stdout += data);
    child.stderr.on('data', data => stderr += data);
    child.on('error', reject);
    child.on('close', status => resolve({ status, stdout, stderr }));
  });
  const seed = await run('seed');
  assert.equal(seed.status, 0, seed.stderr);
  assert.equal(seed.stdout.trim().split('\n').length, 2);
  const retry = await run('seed');
  assert.equal(retry.status, 1);
  assert.match(retry.stderr, /non-empty/);
  assert.equal((await run('create-admin')).status, 0);
  assert.equal((await run('create-admin')).status, 1);
});
