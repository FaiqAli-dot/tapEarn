#!/usr/bin/env node
/**
 * Pre-deploy check for sparse unique index on User.walletAddress.
 *
 * Run against production/staging Mongo BEFORE deploying Phase 0:
 *   MONGODB_URI=... node backend/scripts/checkDuplicateWalletAddresses.js
 *
 * Exit codes:
 *   0 — no duplicate non-empty walletAddress values (safe to create index)
 *   1 — duplicates found (fix or merge before enabling the index)
 *   2 — configuration / connection error
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required');
    process.exit(2);
  }

  await mongoose.connect(uri);
  const col = mongoose.connection.collection('users');

  const duplicates = await col
    .aggregate([
      {
        $match: {
          walletAddress: { $type: 'string', $ne: '' }
        }
      },
      {
        $group: {
          _id: '$walletAddress',
          count: { $sum: 1 },
          telegramIds: { $push: '$telegramId' }
        }
      },
      { $match: { count: { $gt: 1 } } },
      { $sort: { count: -1 } }
    ])
    .toArray();

  if (duplicates.length === 0) {
    console.log('OK: no duplicate walletAddress values. Sparse unique index is safe.');
    await mongoose.disconnect();
    process.exit(0);
  }

  console.error(`FOUND ${duplicates.length} duplicate walletAddress value(s):`);
  for (const row of duplicates) {
    console.error(
      `  ${row._id} → ${row.count} users: ${(row.telegramIds || []).join(', ')}`
    );
  }
  console.error(
    'Resolve duplicates before deploying User.walletAddress sparse unique index.'
  );
  await mongoose.disconnect();
  process.exit(1);
}

main().catch(async (error) => {
  console.error(error);
  try {
    await mongoose.disconnect();
  } catch {
    /* ignore */
  }
  process.exit(2);
});
