import { Rune } from './rune';
import { DEFAULT_RUNE_STYLE, RuneStyle } from './runeStyle';
import { CharacterPreset, DIGITS, LETTERS } from './components/AlphabetTableBuilder';

export interface RuneDictionaryGlyph {
  key: string;
  grid: string[];
  locked: boolean;
}

export interface RuneDictionaryFile {
  format: 'rune-generator-dictionary';
  version: 1;
  name: string;
  exportedAt: string;
  preset: CharacterPreset;
  style: RuneStyle;
  glyphs: Record<string, RuneDictionaryGlyph | null>;
}

export function slugifyFilename(name: string, ext: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'rune-dictionary'}.${ext}`;
}

export function runeToAsciiGrid(rune: Rune): string[] {
  const key = rune.toKey();
  const rows: string[] = [];
  for (let y = 0; y < Rune.HEIGHT; y++) {
    let line = '';
    for (let x = 0; x < Rune.WIDTH; x++) {
      line += key[y * Rune.WIDTH + x] === '1' ? '#' : '.';
    }
    rows.push(line);
  }
  return rows;
}

function runeFromAsciiGrid(grid: unknown): Rune | null {
  if (!Array.isArray(grid) || grid.length !== Rune.HEIGHT) return null;
  let key = '';
  for (const row of grid) {
    if (typeof row !== 'string' || row.length !== Rune.WIDTH) return null;
    for (const ch of row) {
      if (ch === '#' || ch === '1') key += '1';
      else if (ch === '.' || ch === '0' || ch === ' ') key += '0';
      else return null;
    }
  }
  return Rune.fromKey(key);
}

export function buildDictionaryObject(params: {
  name: string;
  preset: CharacterPreset;
  style: RuneStyle;
  chars: string[];
  assignments: Record<string, Rune | null>;
  lockedChars: Set<string>;
}): RuneDictionaryFile {
  const glyphs: Record<string, RuneDictionaryGlyph | null> = {};

  for (const ch of params.chars) {
    const rune = params.assignments[ch] ?? null;
    if (rune) {
      glyphs[ch] = {
        key: rune.toKey(),
        grid: runeToAsciiGrid(rune),
        locked: params.lockedChars.has(ch),
      };
    } else {
      glyphs[ch] = null;
    }
  }

  return {
    format: 'rune-generator-dictionary',
    version: 1,
    name: params.name.trim() || 'Rune Dictionary',
    exportedAt: new Date().toISOString(),
    preset: params.preset,
    style: { ...params.style },
    glyphs,
  };
}

export function serializeDictionaryJson(dict: RuneDictionaryFile): string {
  return JSON.stringify(dict, null, 2);
}

export function downloadDictionaryJson(
  dict: RuneDictionaryFile,
  filename?: string
): void {
  const json = serializeDictionaryJson(dict);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || slugifyFilename(dict.name, 'json');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ImportedDictionaryResult {
  name: string;
  preset: CharacterPreset;
  style: RuneStyle;
  customChars: string[];
  locked: Set<string>;
  assignments: Record<string, Rune | null>;
  glyphCount: number;
}

export function parseDictionaryJson(raw: string): ImportedDictionaryResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Dictionary file must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const rawGlyphs = obj.glyphs;

  if (!rawGlyphs || typeof rawGlyphs !== 'object' || Array.isArray(rawGlyphs)) {
    throw new Error('Missing "glyphs" map in dictionary file.');
  }

  const assignments: Record<string, Rune | null> = {};
  const locked = new Set<string>();
  const customChars: string[] = [];
  let glyphCount = 0;

  for (const [char, entry] of Object.entries(
    rawGlyphs as Record<string, unknown>
  )) {
    if (char.length !== 1) continue;

    if (!LETTERS.includes(char) && !DIGITS.includes(char)) {
      customChars.push(char);
    }

    if (entry === null) {
      assignments[char] = null;
      continue;
    }

    if (typeof entry === 'string') {
      const rune = Rune.fromKey(entry);
      if (rune) {
        assignments[char] = rune;
        glyphCount++;
      }
      continue;
    }

    if (typeof entry === 'object' && !Array.isArray(entry)) {
      const rec = entry as Record<string, unknown>;
      const rune =
        (typeof rec.key === 'string' ? Rune.fromKey(rec.key) : null) ??
        runeFromAsciiGrid(rec.grid);

      if (rune) {
        assignments[char] = rune;
        glyphCount++;
        if (rec.locked === true) {
          locked.add(char);
        }
      } else {
        assignments[char] = null;
      }
    }
  }

  if (Object.keys(assignments).length === 0) {
    throw new Error('No valid character entries found in dictionary.');
  }

  const hasLetters = Object.keys(assignments).some((c) => LETTERS.includes(c));
  const hasDigits = Object.keys(assignments).some((c) => DIGITS.includes(c));

  let preset: CharacterPreset = 'all';
  if (obj.preset === 'az' || obj.preset === '09' || obj.preset === 'all') {
    preset = obj.preset;
  } else if (hasLetters && !hasDigits) {
    preset = 'az';
  } else if (!hasLetters && hasDigits) {
    preset = '09';
  }

  const style: RuneStyle = { ...DEFAULT_RUNE_STYLE };
  if (obj.style && typeof obj.style === 'object' && !Array.isArray(obj.style)) {
    const s = obj.style as Record<string, unknown>;
    for (const k of Object.keys(DEFAULT_RUNE_STYLE) as (keyof RuneStyle)[]) {
      if (typeof s[k] === 'boolean') {
        style[k] = s[k] as boolean;
      }
    }
  }

  const name =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.trim()
      : 'Imported Dictionary';

  return {
    name,
    preset,
    style,
    customChars,
    locked,
    assignments,
    glyphCount,
  };
}
