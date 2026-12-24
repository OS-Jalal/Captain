import { z } from 'zod';
import { HttpError } from './errors.js';

export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const password = z
  .string()
  .min(8, 'Password must have at least 8 characters')
  .refine((v) => Buffer.byteLength(v) <= 72, 'Password is too long')
  .refine((v) => /\d/.test(v) && /[a-z]/.test(v) && /[A-Z]/.test(v), 'Password needs an uppercase letter, a lowercase letter and a digit');
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,30}$/, 'Username must be 3 to 30 characters: letters, digits, dot or underscore');
export const name = z.string().trim().min(1).max(80);
export const phone = z.string().trim().regex(/^\+?\d{10,14}$/, 'Invalid phone number');
export const title = z.string().trim().min(1).max(160);

/** Validates parts of the request. Handlers read the parsed values from `req.valid`. */
export const validate = (schemas) => (req, _res, next) => {
  req.valid = {};
  for (const [part, schema] of Object.entries(schemas)) {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
      throw new HttpError(400, details[0].message, details);
    }
    req.valid[part] = result.data;
  }
  next();
};
