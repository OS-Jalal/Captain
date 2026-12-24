import type { Request, Response } from 'express';
import type { codes, DTO, Role } from '@captain/shared';
import { Audit, User, type Account, Session } from './models.ts';

export class Failure extends Error {
  status: number;
  code: typeof codes[number];
  fields?: unknown;
  constructor(code: Failure['code'], status: number, fields?: unknown) {
    super(code.replaceAll('_', ' ').toLowerCase());
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export function fail(code: Failure['code'] = 'STATE', status = 409, fields?: unknown): never {
  throw new Failure(code, status, fields);
}

export function need<T>(value: T): NonNullable<T> {
  return value ?? fail('NOT_FOUND', 404);
}
export type Context = {
  user: Account,
  session: InstanceType<typeof Session>,
  req: Request,
  res: Response,
  id: string,
  student: string,
  notify: (student: string, consultant?: string) => void,
  drop: (ids: string[]) => void,
  cookie: string,
  secure: boolean;
};
export type Access = Role | 'self' | 'pair' | 'public' | 'chat';
export type Service<K extends keyof DTO> = (ctx: Context, data: DTO[K]) => unknown;
export type Route = <K extends keyof DTO>(method: 'get' | 'post' | 'patch' | 'delete' | 'put', path: string, role: Access, schema: K, handler: Service<K>) => void;
export const audit = (event: string, actor?: string, target?: string) => Audit.create({ event, actor, target });

export async function studentFor(user: Account, id: string) {
  if (user.role === 'student') {
    if (user._id !== id) fail('NOT_FOUND', 404);
    return user;
  }
  return need(await User.findOne({ _id: id, role: 'student', status: 'active', consultant: user._id }));
}
// Acquire in a stable order and release even if a check throws.
const tails = new Map<string, Promise<void>>();

export async function locked<T>(keys: string[], run: () => Promise<T>): Promise<T> {
  const held: string[] = [];
  let release!: () => void;
  const done = new Promise<void>(resolve => { release = resolve; });
  try {
    for (const key of [...new Set(keys)].sort()) {
      const previous = tails.get(key);
      tails.set(key, done);
      held.push(key);
      if (previous) await previous;
    }
    return await run();
  } finally {
    release();
    for (const key of held) if (tails.get(key) === done) tails.delete(key);
  }
}
