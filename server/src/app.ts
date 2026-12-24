import { fileURLToPath } from 'node:url';
import express, { type ErrorRequestHandler, type RequestHandler } from 'express';
import { createServer as http } from 'node:http';
import { randomUUID } from 'node:crypto';
import helmet from 'helmet';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { id, schemas, type DTO } from '@captain/shared';
import { sessions, verifyLogin, authenticate, cookieHash } from './sessions.ts';
import { accounts } from './accounts.ts';
import { tasks } from './tasks.ts';
import { study } from './study.ts';
import { exams, expire } from './exams.ts';
import { chat } from './chat.ts';
import { curriculum } from './curriculum.ts';
import { reports } from './reports.ts';
import { sockets } from './sockets.ts';
import { User, trusted } from './models.ts';
import { locked, fail, Failure, studentFor, type Route, type Context } from './core.ts';
export const routes = [accounts, sessions, tasks, study, exams, chat, curriculum, reports];

function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success && result.error.issues.some(i => i.message === 'PASSWORD_USERNAME')) fail('PASSWORD_USERNAME', 400);
  if (!result.success) fail('INVALID', 400, result.error.issues.map(i => ({ field: i.path.join('.'), code: i.code })));
  return result.data;
}

function limiter(limit: number, login = false, account = false) {
  return rateLimit({
    windowMs: 900000,
    limit,
    skipSuccessfulRequests: login,
    legacyHeaders: false,
    standardHeaders: 'draft-7',
    ...account && {
      keyGenerator: (req: express.Request) => ipKeyGenerator(req.ip ?? '') + '|' + (typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase().slice(0, 30) : '')
    },
    handler: () => fail('LIMIT', 429)
  });
}

export function createServer(origin: string, proxy = 0, limits = { login: 10, address: 500, lookup: 60 }) {
  const app = express(), server = http(app);
  const secure = origin.startsWith('https:'), cookie = (secure ? '__Host-' : '') + 'captain';
  const { io, drop, refresh } = sockets(server, cookie, origin);
  app.set('trust proxy', proxy);
  app.set('json replacer', (key: string, value: unknown) => key === '__v' || key === 'saveOrder' ? undefined : value);
  // Stamp before parsing or authentication can reorder overlapping autosaves.
  let arrival = 0;
  app.use(helmet({
    strictTransportSecurity: secure ? undefined : false,
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        formAction: ["'self'"],
        connectSrc: ["'self'", origin.replace(/^http/, 'ws')],
        imgSrc: ["'self'", 'data:']
      }
    }
  }));
  app.use((req, res, next) => {
    const rid = randomUUID(), start = performance.now();
    res.locals.arrival = arrival = Math.max(Date.now() * 1000, arrival + 1);
    res.set('X-Request-Id', rid);
    if (/^\/api(?:\/|$)/i.test(req.path)) res.set('Cache-Control', 'no-store');
    res.on('finish', () => console.info(JSON.stringify({
      rid, status: res.statusCode, method: req.method,
      route: req.route?.path ?? null, durationMs: performance.now() - start
    })));
    const site = req.get('sec-fetch-site');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && (req.get('origin') !== origin || site && site !== 'same-origin')) fail('ORIGIN', 403);
    next();
  });
  app.get('/api/health', (_req, res) => {
    const ok = User.db.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
  });
  const registration = limiter(50);
  const route: Route = (method, path, role, key, handler) => {
    const read = method === 'get' || method === 'delete';
    const middleware: RequestHandler[] = [
      (req, _res, next) => {
        if ((Number(req.headers['content-length']) > 0 || req.headers['transfer-encoding']) && !req.is('application/json')) fail('INVALID', 400);
        next();
      },
      express.json({ limit: key === 'exam' ? '12mb' : '64kb', inflate: false })
    ];
    if (key === 'exam') middleware.unshift(async (req, _res, next) => {
      const auth = await authenticate(cookieHash(req.headers.cookie, cookie));
      if (!auth) fail('UNAUTHENTICATED', 401);
      if (auth.user.role !== 'consultant' || auth.user.status !== 'active') fail('NOT_FOUND', 404);
      next();
    });
    if (key === 'login') middleware.push(limiter(limits.login, true, true), limiter(limits.address, true));
    if (path === '/lookup') middleware.push(limiter(limits.lookup));
    if (path.startsWith('/register')) middleware.push(registration);
    app[method]('/api' + path, ...middleware, async (req, res) => {
      if (key === 'login') {
        const d = parse(schemas.login, req.body);
        res.locals.verified = await verifyLogin(d.username, d.password);
      }
      let change: { student: string, consultant?: string } | undefined;
      const auth = role === 'public' ? null : await authenticate(cookieHash(req.headers.cookie, cookie), true);
      if (role !== 'public') {
        if (!auth) fail('UNAUTHENTICATED', 401);
        const u = auth.user;
        if (u.forced && !(method === 'get' && path === '/me' || path === '/password' || path === '/logout')) fail('PASSWORD_CHANGE', 403);
        if (role !== 'self' && (u.status !== 'active' || (role === 'pair' || role === 'chat' ? u.role === 'admin' : u.role !== role))) fail('NOT_FOUND', 404);
      }
      const params = req.params;
      const target = params.id ? parse(id, params.id) : '';
      const student = params.student ? parse(id, params.student) : '';
      if (student && auth) await studentFor(auth.user, student);
      parse(schemas.empty, read ? req.body ?? {} : req.query);
      const data = parse(schemas[key] as unknown as z.ZodType<DTO[typeof key]>, read ? req.query : req.body ?? {});
      if (auth && ['/tests', '/today', '/overview', '/progress'].some(v => path.includes(v))) {
        await expire(student || (path === '/today' ? auth.user._id : undefined));
      }
      const ctx = {
        ...auth,
        req,
        res,
        id: target,
        student,
        cookie,
        secure,
        drop,
        notify: (student, consultant) => { change = { student, consultant }; }
      } as Context;
      const result = student && method !== 'get' && role === 'consultant'
        ? await locked(['assignment:' + student], async () => {
          await studentFor(ctx.user, student);
          return handler(ctx, data);
        })
        : await handler(ctx, data);
      if (auth?.user.role === 'student') {
        const cutoff = new Date(Date.now() - 300000);
        if (!auth.user.lastActivity || auth.user.lastActivity <= cutoff) {
          await User.updateOne({ _id: auth.user._id, $or: [
            { lastActivity: null }, { lastActivity: trusted({ $lte: cutoff }) }
          ] }, { lastActivity: new Date() });
        }
      }
      if (change) await refresh(change);
      res.json(result ?? { ok: true });
    });
  };
  routes.forEach(register => register(route));
  app.use('/api', () => fail('NOT_FOUND', 404));
  app.use(express.static(fileURLToPath(new URL('../../web/dist/', import.meta.url))));
  const errors: ErrorRequestHandler = (e, req, res, _next) => {
    const error = e instanceof Failure ? e : e.code === 11000 ? new Failure(e.keyPattern?.username ? 'USERNAME_TAKEN' : 'CONFLICT', 409) :
      e.type === 'entity.too.large' ? new Failure('TOO_LARGE', 413) : e.status >= 400 && e.status < 500 ? new Failure('INVALID', 400) :
        e.name === 'VersionError' ? new Failure('STATE', 409) : new Failure('INTERNAL', 500);
    if (error.code === 'INTERNAL') console.error(JSON.stringify({ rid: res.getHeader('X-Request-Id'), method: req.method, route: req.route?.path ?? null, error: e instanceof Error ? e.stack : String(e) }));
    const { code, message, fields } = error;
    res.status(error.status).json({ code, message, fields });
  };
  app.use(errors);
  const sweep = setInterval(() => expire().catch(() => console.error('Expiry check failed')), 30000);
  sweep.unref();
  server.on('close', () => clearInterval(sweep));
  return { server, io };
}
