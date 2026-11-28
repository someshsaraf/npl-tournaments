import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeName, type PlayerGender, type RegistrationKey } from '../src/data/registration.js';

/**
 * Men/Women for registered players, read from the organisers' CSV at
 * seed/{sport}-registrations.csv (the admin CSV export plus a "Category" —
 * or "Gender" — column: Men / Women; anything else, e.g. "Kid", is skipped).
 * Keyed by normalizeName. Empty when there's no file. Read once at startup:
 * update the CSV and redeploy/restart to change it.
 */
export function gendersFromCsv(sport: RegistrationKey): Map<string, PlayerGender> {
  const out = new Map<string, PlayerGender>();
  for (const [key, p] of playerInfoFromCsv(sport, true)) {
    if (p.group === 'women' || p.group === 'men') out.set(key, p.group === 'women' ? 'f' : 'm');
  }
  if (out.size) console.log(`${sport}: Men/Women for ${out.size} player(s) from the seed CSV`);
  return out;
}

export interface CsvPlayerInfo {
  group: 'kids' | 'women' | 'men' | null;
  level: 'A' | 'B' | '';
}

/**
 * Category (Men / Women / Kid) and Level (A / B) per player from
 * seed/{sport}-registrations.csv, keyed by normalizeName. Only those two
 * columns are used — who entered singles / doubles comes from the stored
 * registrations. Read fresh on each call, so a replaced CSV shows up
 * without a restart.
 */
export function playerInfoFromCsv(sport: RegistrationKey, quiet = false): Map<string, CsvPlayerInfo> {
  const out = new Map<string, CsvPlayerInfo>();
  const file = resolve(process.env.SEED_DIR || 'seed', `${sport}-registrations.csv`);
  if (!existsSync(file)) return out;
  const rows = parseCsv(readFileSync(file, 'utf8'));
  const header = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const nameCol = col('name');
  const groupCol = col('category', 'gender');
  const levelCol = col('level');
  if (nameCol < 0 || (groupCol < 0 && levelCol < 0)) {
    if (!quiet) console.warn(`${file}: needs a "Name" column and a "Category" or "Level" column — ignored.`);
    return out;
  }
  for (const r of rows) {
    const name = (r[nameCol] ?? '').trim();
    if (!name) continue;
    const g = groupCol >= 0 ? (r[groupCol] ?? '').trim().toLowerCase() : '';
    const group = /^(kid|kids|child|junior)$/.test(g)
      ? 'kids'
      : /^(women|woman|female|f)$/.test(g)
        ? 'women'
        : /^(men|man|male|m)$/.test(g)
          ? 'men'
          : null;
    const lv = levelCol >= 0 ? (r[levelCol] ?? '').trim().toUpperCase() : '';
    out.set(normalizeName(name), { group, level: lv === 'A' || lv === 'B' ? lv : '' });
  }
  return out;
}

/** Minimal CSV reader: commas, double-quoted cells with "" escapes, CRLF or LF. */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim())) out.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) out.push(row);
  return out;
}
