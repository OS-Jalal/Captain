import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import assert from 'node:assert/strict';
import { createServer } from '../src/app.ts';
import { User } from '../src/models.ts';
import bcrypt from 'bcryptjs';
import { random } from '../src/sessions.ts';
export const password = random().slice(0, 20) + 'Aa1';
export const origin = 'http://localhost';

export async function start(publicUrl = origin, limits = { login: 2, address: 6, lookup: 3 }) {
  const m = await MongoMemoryServer.create();
  await mongoose.connect(m.getUri());
  try {
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  } catch (e) {
    await mongoose.disconnect();
    await m.stop();
    throw e;
  }
  const { server, io } = createServer(publicUrl, 0, limits);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const url = 'http://127.0.0.1:' + address.port;
  async function request(cookie: string, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await fetch(url + '/api' + path, {
      method,
      headers: { cookie, origin: publicUrl, 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body)
    });
    return { status: res.status, body: await res.json() as any, headers: res.headers };
  }
  function client(cookie: string) {
    return async (method: string, path: string, body?: unknown, status = 200) => {
      const r = await request(cookie, method, path, body);
      assert.equal(r.status, status, method + ' ' + path + ' ' + JSON.stringify(r.body).slice(0, 200));
      return r.body;
    };
  }
  async function login(username: string, p = password) {
    const r = await request('', 'POST', '/login', { username, password: p });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const cookie = r.headers.get('set-cookie')!.split(';')[0];
    return { cookie, user: r.body, call: client(cookie) };
  }
  const hash = await bcrypt.hash(password, 12);
  async function person(username: string, role: 'admin' | 'student' | 'consultant', consultant?: string) {
    return User.create({ role, name: username, username, password: hash, status: 'active', consultant });
  }
  return {
    request,
    client,
    person,
    url,
    login,
    stop: async () => {
      await io.close();
      await mongoose.disconnect();
      await m.stop();
    }
  };
}
