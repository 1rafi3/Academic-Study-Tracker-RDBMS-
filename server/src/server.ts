import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables reliably regardless of process cwd
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../server/.env') });
dotenv.config();

import app from './app.js';
import { connectDB } from './config/db.js';
import { warnIfWeakProductionSecret } from './utils/localAuth.js';
import { seedDemoDataIfEmpty } from './utils/demoSeed.js';

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  warnIfWeakProductionSecret();

  // Attempt DB connection
  await connectDB();

  // Optional one-time safe demo bootstrap for fresh Cloud MySQL environments
  if (process.env.AUTO_SEED_DEMO === 'true') {
    try {
      const seedRes = await seedDemoDataIfEmpty();
      console.log(seedRes.seeded ? `🌱 [DemoSeed] ${seedRes.reason}` : `ℹ️ [DemoSeed] ${seedRes.reason}`);
    } catch (err) {
      console.warn('⚠️ [DemoSeed] Skipped automatic seed:', err instanceof Error ? err.message : err);
    }
  }

  // Start Express listener
  app.listen(PORT, () => {
    console.log(`🚀 [Server] Academic Study Tracker API running on http://localhost:${PORT}`);
    console.log(`🩺 [Server] Health check: http://localhost:${PORT}/api/health`);
  });
};

startServer();
