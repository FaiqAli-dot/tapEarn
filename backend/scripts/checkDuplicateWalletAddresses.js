#!/usr/bin/env node
/**
 * Pre-deploy check for the partial unique index on User.walletAddress.
 *
 * Index filter (must match User.js):
 *   { walletAddress: { $type: 'string', $gt: '' } }
 *
 * Run against production/staging Mongo BEFORE deploying:
 *   MONGODB_URI=... node backend/scripts/checkDuplicateWalletAddresses.js
 *   # or: npm run check-duplicate-wallets --prefix backend
 *
 * Exit codes:
 *   0 — no duplicate non-empty walletAddress values (safe to create index)
 *   1 — duplicates found among indexed values (fix before enabling the index)
 *   2 — configuration / connection error
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

/** Same filter as User.walletAddress_partial_unique. */
export const WALLET_ADDRESS_INDEX_FILTER = {
  walletAddress: { $type: 'string', $gt: '' }
};

export async function findDuplicateWalletAddresses(collection) {
  return collection
    .aggregate([
      { $match: WALLET_ADDRESS_INDEX_FILTER },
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
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI is required');
    process.exit(2);
  }

  await mongoose.connect(uri);
  const col = mongoose.connection.collection('users');

  const missingOrEmpty = await col.countDocuments({
    $or: [
      { walletAddress: { $exists: false } },
      { walletAddress: null },
      { walletAddress: '' }
    ]
  });
  console.log(
    `Info: ${missingOrEmpty} user(s) with missing/null/empty walletAddress (not covered by partial unique index).`
  );

  const duplicates = await findDuplicateWalletAddresses(col);

  if (duplicates.length === 0) {
    console.log(
      'OK: no duplicate non-empty walletAddress values. Partial unique index is safe.'
    );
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
    'Resolve duplicates before deploying User.walletAddress_partial_unique index.'
  );
  await mongoose.disconnect();
  process.exit(1);
}

const isMain =
  process.argv[1] &&
  (process.argv[1].endsWith('checkDuplicateWalletAddresses.js') ||
    process.argv[1].includes('checkDuplicateWalletAddresses'));

if (isMain) {
  main().catch(async (error) => {
    console.error(error);
    try {
      await mongoose.disconnect();
    } catch {
      /* ignore */
    }
    process.exit(2);
  });
}
