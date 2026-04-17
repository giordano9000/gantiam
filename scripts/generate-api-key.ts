/**
 * generate-api-key.ts
 *
 * CLI script to generate an API key for a tenant.
 *
 * Usage:
 *   npx ts-node scripts/generate-api-key.ts <tenantId> <keyName>
 *
 * Example:
 *   npx ts-node scripts/generate-api-key.ts 9c5f63ab-... "CI/CD Pipeline"
 *
 * The script:
 *   1. Generates a cryptographically random API key
 *   2. Hashes it with SHA-256 before storing
 *   3. Saves the hash + metadata in the api_keys table
 *   4. Prints the raw key (shown only once)
 */

import { PrismaClient } from '@prisma/client';
import * as crypto from 'crypto';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const API_KEY_BYTE_LENGTH = 32; // 256 bits of entropy
const API_KEY_PREFIX_LENGTH = 8; // visible prefix stored alongside the hash

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.error('Usage: npx ts-node scripts/generate-api-key.ts <tenantId> <keyName>');
    console.error('');
    console.error('Arguments:');
    console.error('  tenantId  UUID of the tenant to create the key for');
    console.error('  keyName   A human-readable name for this API key');
    process.exit(1);
  }

  const [tenantId, name] = args;

  const prisma = new PrismaClient();

  try {
    // Verify tenant exists
    const tenant = await prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true, name: true, slug: true },
    });

    if (!tenant) {
      console.error(`Error: Tenant with ID "${tenantId}" not found.`);
      process.exit(1);
    }

    // Generate the raw key
    const rawKeyBytes = crypto.randomBytes(API_KEY_BYTE_LENGTH);
    const rawKey = `sk_${rawKeyBytes.toString('hex')}`;
    const prefix = rawKey.slice(0, API_KEY_PREFIX_LENGTH);

    // Hash the key for storage (never store the raw key)
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    // Store in the database
    const apiKey = await prisma.apiKey.create({
      data: {
        tenantId: tenant.id,
        name,
        keyHash,
        prefix,
        scopes: [], // empty = all scopes; restrict as needed
        isActive: true,
      },
    });

    // Print results
    console.log('');
    console.log('API key generated successfully.');
    console.log('');
    console.log(`  Tenant:   ${tenant.name} (${tenant.slug})`);
    console.log(`  Key Name: ${name}`);
    console.log(`  Key ID:   ${apiKey.id}`);
    console.log(`  Prefix:   ${prefix}`);
    console.log('');
    console.log('  Raw API Key (SAVE THIS - it will not be shown again):');
    console.log('');
    console.log(`    ${rawKey}`);
    console.log('');
  } catch (error) {
    console.error('Failed to generate API key:', error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
