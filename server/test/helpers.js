import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createServer } from '../src/app.js';
import { User } from '../src/models/user.js';

export const PASSWORD = 'Sample123';

/** Starts the real app on a free port with an empty in-memory database. */
export async function start(overrides = {}) {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('captain'));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const config = { jwtSecret: 'x'.repeat(40), jwtExpiresIn: '1h', corsOrigins: ['http://web.test'], trustProxy: 0, apiLimit: 10000, loginLimit: 10000, registerLimit: 10000, ...overrides };
  const { server, io } = createServer(config);
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const url = `http://127.0.0.1:${server.address().port}`;

  const call = async (method, path, { token, body } = {}) => {
    const res = await fetch(url + path, {
      method,
      headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: body && JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const person = (username) => ({ name: username, username, phone: '09120000000', gender: 'male', gradeNumber: 12, major: 'Mathematics', password: PASSWORD });
  return {
    url,
    call,
    person,
    consultant: async (username) => (await call('POST', '/api/auth/register/consultant', { body: person(username) })).body,
    student: async (username, consultantCode) => (await call('POST', '/api/auth/register/student', { body: { ...person(username), consultantCode } })).body,
    admin: async () => {
      await User.create({ role: 'admin', name: 'admin', username: 'admin', password: PASSWORD });
      return (await call('POST', '/api/auth/login', { body: { username: 'admin', password: PASSWORD } })).body;
    },
    stop: async () => {
      await io.close();
      await mongoose.disconnect();
      await mongo.stop();
    },
  };
}
