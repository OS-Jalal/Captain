import { User } from './models.ts';
import { Server } from 'socket.io';
import type { Server as Http } from 'node:http';
import { authenticate, cookieHash } from './sessions.ts';
import { locked } from './core.ts';

export function sockets(server: Http, cookie: string, origin: string) {
  const io = new Server(server, {
    serveClient: false,
    transports: ['websocket'],
    allowRequest: (req, done) => {
      const site = req.headers['sec-fetch-site'];
      done(null, req.headers.origin === origin && (!site || site === 'same-origin'));
    }
  });
  io.use(async (s, next) => {
    try {
      const hash = cookieHash(s.request.headers.cookie, cookie);
      const auth = await authenticate(hash);
      if (!auth || auth.user.forced || auth.user.status !== 'active') return next(Error('Unauthorized'));
      s.data = { hash, id: auth.session._id, user: auth.user._id };
      next();
    } catch {
      next(Error('Unauthorized'));
    }
  });
  const connections = () => io.of('/').sockets.values();
  function drop(ids: string[]) {
    for (const s of connections()) if (ids.includes(s.data.id)) s.disconnect(true);
  }
  async function refresh(change?: { student: string, consultant?: string }) {
    for (const s of connections()) {
      if (change && s.data.user !== change.student && s.data.user !== change.consultant) continue;
      const check = async () => {
        const auth = await authenticate(s.data.hash);
        if (!auth || auth.user.forced || auth.user.status !== 'active') {
          s.disconnect(true);
          return;
        }
        if (!change) return;
        if (s.data.user === change.consultant &&
            !await User.exists({ _id: change.student, consultant: change.consultant })) return;
        if (s.connected) s.emit('refresh');
      };
      // Only delivery must be atomic with revocation and reassignment.
      if (change) {
        const keys = ['credentials:' + s.data.user, 'socket:' + s.data.id];
        if (s.data.user === change.consultant) keys.push('assignment:' + change.student);
        await locked(keys, check);
      } else {
        await check();
      }
    }
  }
  const timer = setInterval(() => refresh().catch(() => io.disconnectSockets(true)), 10000);
  timer.unref();
  server.on('close', () => clearInterval(timer));
  return { io, drop, refresh };
}
