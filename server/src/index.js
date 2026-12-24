import mongoose from 'mongoose';
import { loadConfig } from './config.js';
import { createServer } from './app.js';

const config = loadConfig();
await mongoose.connect(config.mongoUri);
const { server, io } = createServer(config);
server.listen(config.port, () => console.log(`Captain is running on port ${config.port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    setTimeout(() => process.exit(1), 10_000).unref(); // do not wait forever for open connections
    await io.close();
    await mongoose.disconnect();
    process.exit(0);
  });
}
