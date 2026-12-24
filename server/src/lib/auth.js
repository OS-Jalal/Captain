import jwt from 'jsonwebtoken';
import { User } from '../models/user.js';
import { HttpError } from './errors.js';

const ALGORITHM = 'HS256';

export const createToken = (user, config) =>
  jwt.sign({ sub: user.id, v: user.tokenVersion }, config.jwtSecret, { expiresIn: config.jwtExpiresIn, algorithm: ALGORITHM });

/** Returns the active user behind a token, or null. A password change makes older tokens invalid. */
export async function userFromToken(token, config) {
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: [ALGORITHM] });
  } catch {
    return null;
  }
  const user = await User.findById(payload.sub);
  return user?.active && user.tokenVersion === payload.v ? user : null;
}

export const requireUser = (config) => async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  const user = scheme === 'Bearer' && token ? await userFromToken(token, config) : null;
  if (!user) throw new HttpError(401, 'Please sign in');
  req.user = user;
  next();
};

export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have access to this');
  next();
};

/** Finds a student that the requester may see: themself, or one of their own students. */
export async function findStudentFor(requester, studentId) {
  const student = await User.findOne({ _id: studentId, role: 'student' });
  const allowed =
    student &&
    ((requester.role === 'student' && student.id === requester.id) ||
      (requester.role === 'consultant' && student.consultant.equals(requester._id)));
  // the same answer for "missing" and "not yours", so ids cannot be probed
  if (!allowed) throw new HttpError(404, 'Student not found');
  return student;
}
