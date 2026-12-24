import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, nextCode, GRADES, MAJORS } from '../models/user.js';
import { createToken, requireRole, requireUser } from '../lib/auth.js';
import { HttpError, notFound } from '../lib/errors.js';
import * as v from '../lib/validate.js';

const person = {
  name: v.name,
  username: v.username,
  phone: v.phone,
  gender: z.enum(['male', 'female']),
  gradeNumber: z.coerce.number().refine((n) => GRADES.includes(n), 'Grade must be 10, 11 or 12'),
  major: z.enum(MAJORS),
  password: v.password,
};
// compared when the username is unknown, so both cases take the same time
const DUMMY_HASH = bcrypt.hashSync('unused', 12);

const attemptLimiter = (limit, options) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: 'Too many attempts. Try again in 15 minutes' },
    ...options,
  });

export function authRoutes(config) {
  const router = Router();
  const loginLimiter = attemptLimiter(config.loginLimit, { skipSuccessfulRequests: true });
  const registerLimiter = attemptLimiter(config.registerLimit);
  const session = (user) => ({ token: createToken(user, config), user: user.toPublic() });

  const register = async (data) => {
    if (await User.exists({ username: data.username })) throw new HttpError(409, 'Username is already taken');
    return session(await User.create({ ...data, code: await nextCode(data) }));
  };

  router.post('/register/consultant', registerLimiter, v.validate({ body: z.object(person) }), async (req, res) => {
    res.status(201).json(await register({ ...req.valid.body, role: 'consultant' }));
  });

  const studentBody = z.object({
    ...person,
    branch: z.string().trim().max(60).optional(),
    consultantCode: z.string().trim().toUpperCase().min(1).max(20),
  });
  router.post('/register/student', registerLimiter, v.validate({ body: studentBody }), async (req, res) => {
    const { consultantCode, ...data } = req.valid.body;
    const consultant = await User.findOne({ code: consultantCode, role: 'consultant', active: true });
    if (!consultant) throw new HttpError(400, 'No consultant has this code');
    res.status(201).json(await register({ ...data, role: 'student', consultant: consultant._id }));
  });

  const loginBody = z.object({ username: z.string().trim().toLowerCase().min(1).max(30), password: z.string().min(1).max(200) });
  router.post('/login', loginLimiter, v.validate({ body: loginBody }), async (req, res) => {
    const { username, password } = req.valid.body;
    const user = await User.findOne({ username });
    const matches = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
    if (!user || !matches || !user.active) throw new HttpError(401, 'Wrong username or password');
    res.json(session(user));
  });
  return router;
}

export function userRoutes(config) {
  const router = Router();
  router.use(requireUser(config));

  router.get('/profile', (req, res) => res.json(req.user.toPublic()));
  const profileBody = z.strictObject({ name: v.name.optional(), phone: v.phone.optional() });
  router.put('/profile', v.validate({ body: profileBody }), async (req, res) => {
    req.user.set(req.valid.body);
    await req.user.save();
    res.json(req.user.toPublic());
  });

  router.get('/', requireRole('admin'), async (_req, res) => {
    const users = await User.find().sort('role name');
    res.json(users.map((u) => u.toPublic()));
  });
  const activeBody = z.strictObject({ active: z.boolean() });
  router.patch('/:id', requireRole('admin'), v.validate({ params: z.object({ id: v.id }), body: activeBody }), async (req, res) => {
    const { id } = req.valid.params;
    if (id === req.user.id) throw new HttpError(400, 'You cannot disable your own account');
    const user = await User.findByIdAndUpdate(id, req.valid.body, { returnDocument: 'after' });
    if (!user) throw notFound('User');
    if (!user.active) req.app.get('io')?.in(`user:${id}`).disconnectSockets(true);
    res.json(user.toPublic());
  });
  return router;
}

export function passwordRoutes(config) {
  const router = Router();
  const limiter = attemptLimiter(config.loginLimit, { skipSuccessfulRequests: true });
  const body = z.object({ currentPassword: z.string().min(1).max(200), newPassword: v.password });
  router.put('/', limiter, requireUser(config), v.validate({ body }), async (req, res) => {
    const { currentPassword, newPassword } = req.valid.body;
    // 400, not 401: the session itself is still fine
    if (!(await req.user.matchPassword(currentPassword))) throw new HttpError(400, 'Current password is wrong');
    req.user.password = newPassword;
    await req.user.save();
    req.app.get('io')?.in(`user:${req.user.id}`).disconnectSockets(true);
    res.json({ token: createToken(req.user, config), user: req.user.toPublic() });
  });
  return router;
}
