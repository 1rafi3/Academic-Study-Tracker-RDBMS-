import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

import { connectDB, disconnectDB } from '../config/db.js';
import { seedDemoDataIfEmpty } from '../utils/demoSeed.js';

const main = async () => {
  const force = process.argv.includes('--force');
  await connectDB();
  try {
    const result = await seedDemoDataIfEmpty({ force });
    console.log(result.seeded ? `✅ ${result.reason}` : `ℹ️ ${result.reason}`);
  } finally {
    await disconnectDB();
  }
};

main().catch((err) => {
  console.error('❌ Demo seed failed:', err);
  process.exit(1);
});
