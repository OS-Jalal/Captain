import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { requireUser, userFromToken } from './lib/auth.js';
import { errorHandler, HttpError } from './lib/errors.js';
import { authRoutes, passwordRoutes, userRoutes } from './routes/account.js';
import { chatRoutes } from './routes/chat.js';
import { curriculumRoutes } from './routes/curriculum.js';
import { consultantRoutes, dailyStudyRoutes, progressRoutes, scheduleRoutes, testRoutes } from './routes/study.js';

const WEB = fileURLToPath(new URL('../../web/dist', import.meta.url));

export function createServer(config) {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/health', (_req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
  });
  app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: config.apiLimit, standardHeaders: 'draft-8', legacyHeaders: false, message: { message: 'Too many requests. Try again later' } }));
  app.use('/api/auth', authRoutes(config));
  app.use('/api/users', userRoutes(config));
  app.use('/api/password', passwordRoutes(config));
  app.use('/api', requireUser(config));
  app.use('/api/chats', chatRoutes());
  app.use('/api/consultants', consultantRoutes());
  app.use('/api/schedules', scheduleRoutes());
  app.use('/api/tests', testRoutes());
  app.use('/api/daily-study', dailyStudyRoutes());
  app.use('/api/progress', progressRoutes());
  app.use('/api', curriculumRoutes());
  app.use('/api', () => {
    throw new HttpError(404, 'Not found');
  });
  // the web app uses hash routes, so plain static files are enough
  if (existsSync(WEB)) app.use(express.static(WEB));
  app.use(errorHandler);

  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: config.corsOrigins } });
  app.set('io', io);
  io.use(async (socket, next) => {
    try {
      const user = await userFromToken(socket.handshake.auth?.token, config);
      if (!user) return next(new Error('Please sign in'));
      // sockets only listen; messages are sent through the REST API, which checks access
      socket.join(`user:${user.id}`);
      next();
    } catch {
      next(new Error('Internal server error'));
    }
  });
  return { app, server, io };
}
