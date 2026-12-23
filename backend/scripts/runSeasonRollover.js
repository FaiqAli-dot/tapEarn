#!/usr/bin/env node
/**
 * CLI: run due weekly-league season rollovers (or a specific seasonKey).
 * Usage:
 *   node scripts/runSeasonRollover.js
 *   node scripts/runSeasonRollover.js --season 2026-03-16
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB, { stopMemoryMongo } from '../src/config/db.js';
import {
  runDueSeasonRollovers,
  rolloverSeason
} from '../src/services/seasonRolloverService.js';
import { weeklyLeaguesEnabled } from '../src/services/seasonService.js';

dotenv.config();

async function main() {
  const seasonArgIdx = process.argv.indexOf('--season');
  const seasonKey =
    seasonArgIdx >= 0 ? process.argv[seasonArgIdx + 1] : null;

  await connectDB();

  if (!weeklyLeaguesEnabled()) {
    console.log('FEATURE_WEEKLY_LEAGUES is disabled — nothing to do.');
    await mongoose.connection.close();
    await stopMemoryMongo();
    process.exit(0);
  }

  const result = seasonKey
    ? await rolloverSeason(seasonKey)
    : await runDueSeasonRollovers();

  console.log(JSON.stringify(result, null, 2));

  await mongoose.connection.close();
  await stopMemoryMongo();
  process.exit(0);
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
