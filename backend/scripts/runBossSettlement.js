/**
 * CLI: settle due cooperative boss events (idempotent).
 * Usage: node scripts/runBossSettlement.js [bossEventId]
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB, { stopMemoryMongo } from '../src/config/db.js';
import {
  settleBossEvent,
  settleDueBossEvents
} from '../src/services/bossSettlementService.js';

dotenv.config();

async function main() {
  await connectDB();
  const bossId = process.argv[2] || null;
  const result = bossId
    ? await settleBossEvent(bossId)
    : await settleDueBossEvents();
  console.log(JSON.stringify(result, null, 2));
  await mongoose.connection.close();
  await stopMemoryMongo();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await mongoose.connection.close();
    await stopMemoryMongo();
  } catch {
    // ignore
  }
  process.exit(1);
});
