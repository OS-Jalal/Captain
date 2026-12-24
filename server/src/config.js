export function loadConfig(env = process.env) {
  if (!env.MONGO_URI) throw new Error('MONGO_URI is not set');
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must have at least 32 characters');
  return {
    mongoUri: env.MONGO_URI,
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN || '7d',
    port: Number(env.PORT) || 3000,
    corsOrigins: (env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
    trustProxy: Number(env.TRUST_PROXY) || 0,
    apiLimit: 600,
    loginLimit: 10,
    registerLimit: 20,
  };
}
