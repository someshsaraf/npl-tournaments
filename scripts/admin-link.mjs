#!/usr/bin/env node
/**
 * Private staff link — opens the admin without typing the admin code.
 *
 *   node scripts/admin-link.mjs --generate
 *
 * Prints the link (https://<SITE_DOMAIN>/admin/key#<key>) and the
 * ADMIN_LINK_HASH line for the server .env. The key is 256 random bits, so
 * it can't be guessed; only its HMAC (with AUTH_PEPPER) is stored. Anyone
 * holding the link gets full admin access — share it like a password.
 * To revoke it, run --generate again (or delete the line) and restart.
 */
import { existsSync } from 'node:fs';
import { createHmac, randomBytes } from 'node:crypto';

if (existsSync('.env')) process.loadEnvFile('.env');
const pepper = process.env.AUTH_PEPPER?.trim();
if (!pepper || pepper.length < 16) {
  console.error('Set AUTH_PEPPER (16+ chars) in .env or the environment first.');
  process.exit(1);
}
if (process.argv[2] !== '--generate') {
  console.error('Usage: node scripts/admin-link.mjs --generate');
  process.exit(1);
}
const key = randomBytes(32).toString('base64url');
const hash = createHmac('sha256', pepper).update(key).digest('hex');
const domain = (process.env.SITE_DOMAIN || '').trim() || '<your-site>';
console.log(`Staff link (not stored anywhere — keep it in a password manager):\n  https://${domain}/admin/key#${key}\n`);
console.log(`ADMIN_LINK_HASH=${hash}`);
