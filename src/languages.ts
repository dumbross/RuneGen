import { Rune, generateDistinctRune } from './rune';
import { DEFAULT_RUNE_STYLE, RuneStyle } from './runeStyle';
import {
  CharacterPreset,
  DIGITS,
  LETTERS,
} from './components/AlphabetTableBuilder';

export type LanguageKind = 'runes' | 'willowscript' | 'astronymic';

export interface RuneLanguage {
  id: string;
  kind: 'runes';
  name: string;
  preset: CharacterPreset;
  customChars: string[];
  locked: string[];
  assignments: Record<string, Rune | null>;
  style: RuneStyle;
}

export interface WillowLanguage {
  id: string;
  kind: 'willowscript';
  name: string;
  style: RuneStyle;
}

export interface AstronymicLanguage {
  id: string;
  kind: 'astronymic';
  name: string;
  style: RuneStyle;
}

export type LanguageProfile =
  | RuneLanguage
  | WillowLanguage
  | AstronymicLanguage;

interface SerializedRuneLanguage {
  id: string;
  kind: 'runes';
  name: string;
  preset: CharacterPreset;
  customChars: string[];
  locked: string[];
  assignments: Record<string, string | null>;
  style: Partial<RuneStyle>;
}

interface SerializedWillowLanguage {
  id: string;
  kind: 'willowscript';
  name: string;
  style: Partial<RuneStyle>;
}

interface SerializedAstronymicLanguage {
  id: string;
  kind: 'astronymic';
  name: string;
  style: Partial<RuneStyle>;
}

interface StoredLanguagesPayload {
  version: 2;
  activeId: string;
  languages: (
    | SerializedRuneLanguage
    | SerializedWillowLanguage
    | SerializedAstronymicLanguage
  )[];
}

const LEGACY_STORAGE_KEY = 'watabou-rune-alphabet-v1';
const STORAGE_KEY_V2 = 'watabou-rune-languages-v2';

export const DEFAULT_WILLOW_STYLE: RuneStyle = {
  script: true,
  brush: false,
  slant: false,
  thin: true,
  wiggling: true,
  caps: true,
  joints: true,
  pixel: false,
};

export const DEFAULT_ASTRONYMIC_STYLE: RuneStyle = {
  script: true,
  brush: false,
  slant: false,
  thin: true,
  wiggling: true,
  caps: true,
  joints: true,
  pixel: false,
};

export function buildFreshRuneAssignments(): Record<string, Rune | null> {
  const allChars = [...LETTERS, ...DIGITS];
  const existing: Rune[] = [];
  const map: Record<string, Rune | null> = {};

  for (const ch of allChars) {
    const rune = generateDistinctRune(existing);
    existing.push(rune);
    map[ch] = rune;
  }

  return map;
}

export function createNewRuneLanguage(name: string): RuneLanguage {
  return {
    id: `rune-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    kind: 'runes',
    name: name.trim() || 'Custom Runes',
    preset: 'all',
    customChars: [],
    locked: [],
    assignments: buildFreshRuneAssignments(),
    style: { ...DEFAULT_RUNE_STYLE },
  };
}

export function createDefaultWillowLanguage(): WillowLanguage {
  return {
    id: 'willowscript',
    kind: 'willowscript',
    name: 'WillowScript',
    style: { ...DEFAULT_WILLOW_STYLE },
  };
}

export function createDefaultAstronymicLanguage(): AstronymicLanguage {
  return {
    id: 'astronymic',
    kind: 'astronymic',
    name: 'Astronymic',
    style: { ...DEFAULT_ASTRONYMIC_STYLE },
  };
}

function hydrateStyle(
  raw: Partial<RuneStyle> | undefined,
  fallback: RuneStyle
): RuneStyle {
  if (!raw || typeof raw !== 'object') return { ...fallback };
  const merged: RuneStyle = { ...fallback };
  for (const k of Object.keys(fallback) as (keyof RuneStyle)[]) {
    if (typeof raw[k] === 'boolean') {
      merged[k] = raw[k] as boolean;
    }
  }
  return merged;
}

export function loadLanguagesState(): {
  activeId: string;
  languages: LanguageProfile[];
} {
  try {
    const rawV2 = window.localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<StoredLanguagesPayload>;
      if (Array.isArray(parsed.languages) && parsed.languages.length > 0) {
        const languages: LanguageProfile[] = [];
        for (const item of parsed.languages) {
          if (item.kind === 'willowscript') {
            languages.push({
              id: item.id || 'willowscript',
              kind: 'willowscript',
              name: item.name || 'WillowScript',
              style: hydrateStyle(item.style, DEFAULT_WILLOW_STYLE),
            });
          } else if (item.kind === 'astronymic') {
            languages.push({
              id: item.id || 'astronymic',
              kind: 'astronymic',
              name: item.name || 'Astronymic',
              style: hydrateStyle(item.style, DEFAULT_ASTRONYMIC_STYLE),
            });
          } else if (item.kind === 'runes') {
            const assignments: Record<string, Rune | null> = {};
            if (item.assignments && typeof item.assignments === 'object') {
              for (const [ch, key] of Object.entries(item.assignments)) {
                assignments[ch] = typeof key === 'string' ? Rune.fromKey(key) : null;
              }
            }
            languages.push({
              id: item.id || `rune-${languages.length}`,
              kind: 'runes',
              name: item.name || 'Rune Dictionary',
              preset:
                item.preset === 'az' ||
                item.preset === '09' ||
                item.preset === 'all'
                  ? item.preset
                  : 'all',
              customChars: Array.isArray(item.customChars)
                ? item.customChars.filter(
                    (c): c is string => typeof c === 'string' && c.length === 1
                  )
                : [],
              locked: Array.isArray(item.locked)
                ? item.locked.filter((c): c is string => typeof c === 'string')
                : [],
              assignments,
              style: hydrateStyle(item.style, DEFAULT_RUNE_STYLE),
            });
          }
        }

        // Ensure built-in WillowScript and Astronymic are always present
        if (!languages.some((l) => l.kind === 'willowscript')) {
          languages.push(createDefaultWillowLanguage());
        }
        if (!languages.some((l) => l.kind === 'astronymic')) {
          const willowIdx = languages.findIndex((l) => l.kind === 'willowscript');
          if (willowIdx >= 0) {
            languages.splice(willowIdx + 1, 0, createDefaultAstronymicLanguage());
          } else {
            languages.push(createDefaultAstronymicLanguage());
          }
        }
        // Ensure at least one Rune language is present
        if (!languages.some((l) => l.kind === 'runes')) {
          languages.unshift(createNewRuneLanguage('Elder Runes'));
        }

        const activeId =
          typeof parsed.activeId === 'string' &&
          languages.some((l) => l.id === parsed.activeId)
            ? parsed.activeId
            : languages[0].id;

        return { activeId, languages };
      }
    }

    // Migrate v1 saved Rune Dictionary seamlessly if present
    const rawV1 = window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (rawV1) {
      const legacy = JSON.parse(rawV1) as {
        name?: string;
        preset?: CharacterPreset;
        customChars?: string[];
        locked?: string[];
        assignments?: Record<string, string | null>;
        style?: Partial<RuneStyle>;
      };
      const assignments: Record<string, Rune | null> = {};
      if (legacy.assignments && typeof legacy.assignments === 'object') {
        for (const [ch, key] of Object.entries(legacy.assignments)) {
          assignments[ch] = typeof key === 'string' ? Rune.fromKey(key) : null;
        }
      }
      const migrated: RuneLanguage = {
        id: 'elder-runes',
        kind: 'runes',
        name:
          typeof legacy.name === 'string' && legacy.name.trim()
            ? legacy.name.trim()
            : 'Elder Runes',
        preset:
          legacy.preset === 'az' ||
          legacy.preset === '09' ||
          legacy.preset === 'all'
            ? legacy.preset
            : 'all',
        customChars: Array.isArray(legacy.customChars) ? legacy.customChars : [],
        locked: Array.isArray(legacy.locked) ? legacy.locked : [],
        assignments:
          Object.keys(assignments).length > 0
            ? assignments
            : buildFreshRuneAssignments(),
        style: hydrateStyle(legacy.style, DEFAULT_RUNE_STYLE),
      };
      const willow = createDefaultWillowLanguage();
      const astronymic = createDefaultAstronymicLanguage();
      return {
        activeId: migrated.id,
        languages: [migrated, willow, astronymic],
      };
    }
  } catch {
    // Fallback to clean defaults
  }

  const defaultRunes: RuneLanguage = {
    id: 'elder-runes',
    kind: 'runes',
    name: 'Elder Runes',
    preset: 'all',
    customChars: [],
    locked: [],
    assignments: buildFreshRuneAssignments(),
    style: { ...DEFAULT_RUNE_STYLE },
  };
  const willow = createDefaultWillowLanguage();
  const astronymic = createDefaultAstronymicLanguage();
  return {
    activeId: defaultRunes.id,
    languages: [defaultRunes, willow, astronymic],
  };
}

export function saveLanguagesState(
  activeId: string,
  languages: LanguageProfile[]
): void {
  try {
    const serialized: (
      | SerializedRuneLanguage
      | SerializedWillowLanguage
      | SerializedAstronymicLanguage
    )[] = languages.map((lang) => {
      if (lang.kind === 'willowscript') {
        return {
          id: lang.id,
          kind: 'willowscript',
          name: lang.name,
          style: lang.style,
        };
      }
      if (lang.kind === 'astronymic') {
        return {
          id: lang.id,
          kind: 'astronymic',
          name: lang.name,
          style: lang.style,
        };
      }
      const assignments: Record<string, string | null> = {};
      for (const [ch, rune] of Object.entries(lang.assignments)) {
        assignments[ch] = rune ? rune.toKey() : null;
      }
      return {
        id: lang.id,
        kind: 'runes',
        name: lang.name,
        preset: lang.preset,
        customChars: lang.customChars,
        locked: lang.locked,
        assignments,
        style: lang.style,
      };
    });

    const payload: StoredLanguagesPayload = {
      version: 2,
      activeId,
      languages: serialized,
    };
    window.localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private mode errors
  }
}
