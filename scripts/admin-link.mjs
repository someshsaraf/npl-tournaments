#!/usr/bin/env node
/**
 * Private staff link — opens the admin without typing the admin code.
 *
 *   node scripts/admin-link.mjs --generate        4 random words + a number
 *   node scripts/admin-link.mjs "your own phrase"  a phrase you choose (4+ words)
 *   add --umpire to either: the umpire match-desk link instead
 *     (/umpire/key#…, UMPIRE_LINK_HASH) — start + score matches only
 *
 * Prints the link (https://<SITE_DOMAIN>/admin/key#maple-tiger-river-cloud-42)
 * and the ADMIN_LINK_HASH line for the server .env. A generated phrase is
 * one of ~390 billion; with the server's 8-tries-per-15-minutes lockout it
 * can't be guessed. Only its HMAC (with AUTH_PEPPER) is stored. Anyone with
 * the link gets full admin access — share it like a password. To revoke it,
 * generate again (or delete the line) and restart.
 */
import { existsSync } from 'node:fs';
import { createHmac, randomInt } from 'node:crypto';

// 256 short, common, easy-to-spell words.
const WORDS = `
acorn amber anchor apple arrow aspen autumn badge bamboo banana basil beach
beacon berry birch biscuit blossom bluebell bonfire breeze brick bridge brook
bubble buffalo butter cabin cactus camel candle canoe canyon carrot castle cedar
cello cherry chess cider cinnamon citrus clover cobalt coconut comet compass
copper coral cotton cougar crane crayon cricket crystal cupcake daisy dawn delta
desert dolphin dragon drum eagle easel ebony echo eclipse elder elm ember
falcon feather fern fiddle fig finch firefly flame flint forest fossil fox
galaxy garden garnet gecko ginger glacier globe goose granite grape gravel
guitar hammock harbor harp hawk hazel heron hickory hill honey horizon hummus
iceberg igloo indigo island ivory ivy jade jaguar jasmine jelly jet jungle
kayak kettle kiwi koala lagoon lantern lark lava lemon lilac lily lime lotus
lunar magnet mango maple marble meadow melon meteor mint mirror mocha monsoon
moose moss mountain mustard nectar nest nickel nutmeg oak oasis ocean olive
onyx orbit orchid otter owl paddle palm panda papaya parrot peach pearl pebble
pecan pepper pine planet plum pony poppy prairie puffin pumpkin quartz quill
rabbit radar raven reef ribbon river robin rocket rose ruby saffron sage
salmon sapphire satin seal sequoia shadow shell sierra silver sketch sparrow
spruce squash starfish stone storm summit sunset swan tango teapot thistle
thunder tiger timber toffee topaz tulip tundra turtle valley vanilla velvet
violet volcano walnut walrus willow window winter wizard yarrow zebra zephyr
zinnia cloud dune anvil apricot beetle bison cocoa condor dahlia elk flamingo
gazelle hedgehog lychee marigold muffin nebula pansy pelican quokka
`.trim().split(/\s+/).filter((w) => /^[a-z]+$/.test(w));

/** Same rule as the server: lower-case, spaces/underscores → "-". */
const normalize = (s) => s.trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-');

if (existsSync('.env')) process.loadEnvFile('.env');
const pepper = process.env.AUTH_PEPPER?.trim();
if (!pepper || pepper.length < 16) {
  console.error('Set AUTH_PEPPER (16+ chars) in .env or the environment first.');
  process.exit(1);
}
const argv = process.argv.slice(2);
const umpire = argv.includes('--umpire');
const arg = argv.find((a) => a !== '--umpire');
if (!arg) {
  console.error('Usage: node scripts/admin-link.mjs [--umpire] --generate   |   [--umpire] "your own phrase"');
  process.exit(1);
}
let key;
if (arg === '--generate') {
  const picked = Array.from({ length: 4 }, () => WORDS[randomInt(WORDS.length)]);
  key = `${picked.join('-')}-${randomInt(10, 100)}`;
} else {
  key = normalize(arg);
  if (key.split('-').filter(Boolean).length < 4 || key.length < 16) {
    console.error('Use at least 4 words (16+ letters), or --generate. Avoid names, dates or anything about you.');
    process.exit(1);
  }
  if (!/^[a-z0-9-]+$/.test(key)) {
    console.error('Use only letters, numbers and spaces/dashes.');
    process.exit(1);
  }
}
const hash = createHmac('sha256', pepper).update(key).digest('hex');
const domain = (process.env.SITE_DOMAIN || '').trim() || '<your-site>';
if (umpire) {
  console.log(`Umpire link (not stored anywhere — keep it safe):\n  https://${domain}/umpire/key#${key}\n`);
  console.log(`UMPIRE_LINK_HASH=${hash}`);
} else {
  console.log(`Staff link (not stored anywhere — keep it in a password manager):\n  https://${domain}/admin/key#${key}\n`);
  console.log(`ADMIN_LINK_HASH=${hash}`);
}
