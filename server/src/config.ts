import { z } from 'zod';

export function config(env = process.env) {
  const result = z.object({
    MONGO_URI: z.string().regex(/^mongodb(\+srv)?:\/\/[^\s/]+/),
    PUBLIC_URL: z.url({ protocol: /^https?$/ }).refine(v => URL.canParse(v) && new URL(v).origin === v),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0)
  }).safeParse(env);
  if (!result.success) throw Error('Missing or invalid configuration for ' + result.error.issues.map(i => i.path.join('.')).join(', '));
  return result.data;
}
