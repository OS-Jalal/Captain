import mongoose from 'mongoose';
import { config } from './config.ts';
import { createServer } from './app.ts';
function readConfig() {
  try {
    return config();
  } catch (e) {
    console.error(e instanceof Error ? e.message : 'Invalid configuration');
    process.exit(1);
  }
}
const c = readConfig();
try {
  await mongoose.connect(c.MONGO_URI);
  await Promise.all(Object.values(mongoose.models).map(m => m.init()));
  const { server } = createServer(c.PUBLIC_URL, c.TRUST_PROXY);
  server.once('error', () => {
    console.error('Cannot listen on configured PORT');
    process.exit(1);
  });
  server.listen(c.PORT);
} catch {
  console.error('Cannot initialize MongoDB. Check MONGO_URI, credentials and indexes.');
  process.exit(1);
}
