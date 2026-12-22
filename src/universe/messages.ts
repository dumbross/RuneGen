import { ConstellationLayoutMode } from '../astronymic';
import {
  analyzeTextEnergyDeterministic,
  type EnergySource,
  type SentimentClass,
} from './sentimentEnergy';
import type { LifecycleState } from './lifecycle';

export type StarAccent = 'celestial' | 'ice' | 'violet' | 'amber';
export type ClusterId = 'navigator' | 'lore' | 'ciphers' | 'personal';
export type CompositionKind = 'constellation' | 'loose_glyph';
export type LinkKind = 'bridge' | 'orbit';

export interface GlyphOverride {
  offset?: [number, number, number];
  scale?: number;
  accent?: StarAccent;
}

export interface UniverseMessage {
  id: string;
  title: string;
  text: string;
  kind?: CompositionKind;
  cluster: ClusterId;
  layoutMode: ConstellationLayoutMode;
  seedOffset: number;
  position: [number, number, number];
  createdAt: number;
  updatedAt?: number;
  isUserCreated: boolean;
  accent: StarAccent;
  discovered: boolean;
  authorNote?: string;
  authorVisitorId?: string | null;
  authorAlias?: string | null;
  glyphOverrides?: Record<number, GlyphOverride>;
  energy?: number;
  energyConfidence?: number;
  valenceMix?: number;
  sentimentClass?: SentimentClass;
  energyRationale?: string;
  energySignals?: string[];
  energySource?: EnergySource;
  velocity?: [number, number, number];
  mass?: number;
  distortion?: number;
  lifecycleState?: LifecycleState;
  transformProgress?: number;
  version?: number;
  editLockVisitorId?: string | null;
  editLockExpiresAt?: number | null;
}

export interface UniverseLink {
  id: string;
  sourceId: string;
  targetId: string;
  kind: LinkKind;
  createdAt: number;
}

export interface ClusterMeta {
  id: ClusterId;
  name: string;
  subtitle: string;
  center: [number, number, number];
  cameraOffset: [number, number, number];
  tint: string;
}

export interface UniverseVisualSettings {
  starIntensity: number; // 0.5 - 1.6
  starSize: number; // 0.6 - 1.5
  lineOpacity: number; // 0.25 - 1.0
  spacing: number; // 0.85 - 1.35
  glowIntensity: number; // 0.2 - 1.5
  atmosphere: number; // 0.0 - 1.0
  accent: StarAccent;
}

export const DEFAULT_VISUAL_SETTINGS: UniverseVisualSettings = {
  starIntensity: 1.05,
  starSize: 1.0,
  lineOpacity: 0.72,
  spacing: 1.0,
  glowIntensity: 0.9,
  atmosphere: 0.65,
  accent: 'celestial',
};

export const STAR_ACCENT_PALETTE: Record<
  StarAccent,
  {
    label: string;
    core: string;
    glow: string;
    line: string;
    swatch: string;
  }
> = {
  celestial: {
    label: 'Celestial',
    core: '#f4f7ff',
    glow: '#7da8e6',
    line: '#94bae8',
    swatch: '#7da8e6',
  },
  ice: {
    label: 'Glacier',
    core: '#f4fbff',
    glow: '#a8d8f0',
    line: '#bde1f5',
    swatch: '#a8d8f0',
  },
  violet: {
    label: 'Twilight',
    core: '#f6f3ff',
    glow: '#9c8bd6',
    line: '#b4a5e3',
    swatch: '#9c8bd6',
  },
  amber: {
    label: 'Starlight',
    core: '#fffaf0',
    glow: '#d9c298',
    line: '#e3d0ac',
    swatch: '#d9c298',
  },
};

export const UNIVERSE_CLUSTERS: ClusterMeta[] = [
  {
    id: 'navigator',
    name: "Navigator's Drift",
    subtitle: 'First charted constellations near the origin meridian',
    center: [-14, 3, -4],
    cameraOffset: [-14, 5, 22],
    tint: '#7da8e6',
  },
  {
    id: 'lore',
    name: 'Outer Archive',
    subtitle: 'Deep-space verses & myth fragments',
    center: [16, 6, -12],
    cameraOffset: [16, 8, 16],
    tint: '#9c8bd6',
  },
  {
    id: 'ciphers',
    name: 'Quiet Belt',
    subtitle: 'Sealed names, loose glyphs, and coded signets',
    center: [2, -10, -8],
    cameraOffset: [2, -8, 18],
    tint: '#a8d8f0',
  },
  {
    id: 'personal',
    name: 'Your Observatory',
    subtitle: 'Constellations and glyphs left among the stars',
    center: [-2, 12, 4],
    cameraOffset: [-2, 13, 28],
    tint: '#d9c298',
  },
];

const MESSAGES_STORAGE_KEY = 'astronymic-universe-messages-v1';
const LINKS_STORAGE_KEY = 'astronymic-universe-links-v1';
const SETTINGS_STORAGE_KEY = 'astronymic-universe-settings-v1';
const LOCAL_MIGRATED_STORAGE_KEY = 'astronymic-local-migrated-v1';

const SEEDED_MESSAGES: UniverseMessage[] = [
  {
    id: 'seed-shark',
    title: 'First Fork',
    text: 'SHARK',
    kind: 'constellation',
    cluster: 'navigator',
    layoutMode: 'branching',
    seedOffset: 0,
    position: [-16, 4.5, -2],
    createdAt: 1735000000000,
    isUserCreated: false,
    accent: 'celestial',
    discovered: false,
    authorNote: 'Classic clockwise branch from A into R, then K.',
  },
  {
    id: 'seed-orion-lyra',
    title: 'Twin Watchers',
    text: 'ORION, LYRA.',
    kind: 'constellation',
    cluster: 'navigator',
    layoutMode: 'branching',
    seedOffset: 2,
    position: [-8.5, -0.5, -7.5],
    createdAt: 1735086400000,
    isUserCreated: false,
    accent: 'ice',
    discovered: false,
    authorNote: 'Paired star names anchored across the meridian.',
  },
  {
    id: 'seed-north-wind',
    title: 'Bearing Zero',
    text: 'NORTH WIND',
    kind: 'constellation',
    cluster: 'navigator',
    layoutMode: 'chain',
    seedOffset: 1,
    position: [-21, -2.5, -9],
    createdAt: 1735172800000,
    isUserCreated: false,
    accent: 'celestial',
    discovered: false,
    authorNote: 'A chain-formed directional marker.',
  },
  {
    id: 'seed-loose-p',
    title: 'Lone Peak (P)',
    text: 'P',
    kind: 'loose_glyph',
    cluster: 'navigator',
    layoutMode: 'linear',
    seedOffset: 0,
    position: [-12.5, 8.2, -5.5],
    createdAt: 1735200000000,
    isUserCreated: false,
    accent: 'ice',
    discovered: false,
    authorNote: 'An unattached Astronymic glyph drifting near the meridian.',
  },
  {
    id: 'seed-starlight',
    title: 'Astral Canticle',
    text: 'STARLIGHT. WE REMAIN.',
    kind: 'constellation',
    cluster: 'lore',
    layoutMode: 'branching',
    seedOffset: 3,
    position: [13.5, 8.5, -9.5],
    createdAt: 1735259200000,
    isUserCreated: false,
    accent: 'violet',
    discovered: false,
    authorNote: 'Two-sentence verse inscribed along the violet rim.',
  },
  {
    id: 'seed-solstice',
    title: 'Long Night',
    text: 'SOLSTICE',
    kind: 'constellation',
    cluster: 'lore',
    layoutMode: 'branching',
    seedOffset: 0,
    position: [22, 3.2, -14.5],
    createdAt: 1735345600000,
    isUserCreated: false,
    accent: 'amber',
    discovered: false,
    authorNote: 'Marks the winter turning.',
  },
  {
    id: 'seed-eclipse',
    title: 'Umbra Signet',
    text: 'ECLIPSE',
    kind: 'constellation',
    cluster: 'ciphers',
    layoutMode: 'branching',
    seedOffset: 4,
    position: [-3, -10.5, -6],
    createdAt: 1735432000000,
    isUserCreated: false,
    accent: 'ice',
    discovered: false,
    authorNote: 'Sealed cipher resting in the Quiet Belt.',
  },
  {
    id: 'seed-loose-h',
    title: 'Trapezoid Drift (H)',
    text: 'H',
    kind: 'loose_glyph',
    cluster: 'ciphers',
    layoutMode: 'linear',
    seedOffset: 0,
    position: [3.5, -7.2, -4.5],
    createdAt: 1735480000000,
    isUserCreated: false,
    accent: 'amber',
    discovered: false,
    authorNote: 'A solitary H trapezoid valid in either vertical orientation.',
  },
  {
    id: 'seed-voyager',
    title: 'Distant Signal',
    text: 'VOYAGER',
    kind: 'constellation',
    cluster: 'ciphers',
    layoutMode: 'branching',
    seedOffset: 1,
    position: [9.5, -11.5, -11],
    createdAt: 1735518400000,
    isUserCreated: false,
    accent: 'violet',
    discovered: false,
    authorNote: 'Drifting at the lower edge of the chart.',
  },
];

const SEEDED_LINKS: UniverseLink[] = [
  {
    id: 'link-seed-meridian',
    sourceId: 'seed-shark',
    targetId: 'seed-orion-lyra',
    kind: 'bridge',
    createdAt: 1735100000000,
  },
  {
    id: 'link-seed-archive',
    sourceId: 'seed-starlight',
    targetId: 'seed-solstice',
    kind: 'bridge',
    createdAt: 1735360000000,
  },
];

export function loadUniverseMessages(): UniverseMessage[] {
  try {
    const raw = window.localStorage.getItem(MESSAGES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .filter(
            (m): m is UniverseMessage =>
              Boolean(m) &&
              typeof m === 'object' &&
              typeof (m as UniverseMessage).id === 'string' &&
              typeof (m as UniverseMessage).text === 'string' &&
              Array.isArray((m as UniverseMessage).position)
          )
          .map((m) => {
            const fallbackReading =
              m.sentimentClass === undefined
                ? analyzeTextEnergyDeterministic(m.text)
                : null;
            return {
              ...m,
              kind:
                m.kind === 'loose_glyph' || m.kind === 'constellation'
                  ? m.kind
                  : m.text.replace(/[^a-zA-Z]/g, '').length === 1
                    ? 'loose_glyph'
                    : 'constellation',
              energy: m.energy ?? fallbackReading?.energy ?? 0,
              energyConfidence:
                m.energyConfidence ?? fallbackReading?.confidence ?? 0.3,
              valenceMix: m.valenceMix ?? fallbackReading?.valenceMix ?? 0,
              sentimentClass:
                m.sentimentClass ?? fallbackReading?.sentimentClass ?? 'neutral',
              energyRationale:
                m.energyRationale ?? fallbackReading?.rationale,
              energySignals: m.energySignals ?? fallbackReading?.signals,
              energySource: m.energySource ?? fallbackReading?.source ?? 'linguistic',
            };
          });
      }
    }
  } catch {
    // Fallback to seeded universe
  }
  return SEEDED_MESSAGES.map((m) => {
    const reading = analyzeTextEnergyDeterministic(m.text);
    return {
      ...m,
      position: [...m.position] as [number, number, number],
      energy: reading.energy,
      energyConfidence: reading.confidence,
      valenceMix: reading.valenceMix,
      sentimentClass: reading.sentimentClass,
      energyRationale: reading.rationale,
      energySignals: reading.signals,
      energySource: reading.source,
    };
  });
}

export function saveUniverseMessages(messages: UniverseMessage[]): void {
  try {
    window.localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(messages));
  } catch {
    // Ignore storage quota errors
  }
}

export function getUnmigratedLocalCreations(): UniverseMessage[] {
  try {
    if (window.localStorage.getItem(LOCAL_MIGRATED_STORAGE_KEY) === '1') {
      return [];
    }
    const raw = window.localStorage.getItem(MESSAGES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (m): m is UniverseMessage =>
        Boolean(m) &&
        typeof m === 'object' &&
        (m as UniverseMessage).isUserCreated === true &&
        typeof (m as UniverseMessage).text === 'string' &&
        Array.isArray((m as UniverseMessage).position)
    );
  } catch {
    return [];
  }
}

export function markLocalCreationsMigrated(): void {
  try {
    window.localStorage.setItem(LOCAL_MIGRATED_STORAGE_KEY, '1');
  } catch {
    // Ignore storage quota errors
  }
}

export function loadUniverseLinks(): UniverseLink[] {
  try {
    const raw = window.localStorage.getItem(LINKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (l): l is UniverseLink =>
            Boolean(l) &&
            typeof l === 'object' &&
            typeof (l as UniverseLink).id === 'string' &&
            typeof (l as UniverseLink).sourceId === 'string' &&
            typeof (l as UniverseLink).targetId === 'string'
        );
      }
    }
  } catch {
    // Fallback to seeded links
  }
  return SEEDED_LINKS.map((l) => ({ ...l }));
}

export function saveUniverseLinks(links: UniverseLink[]): void {
  try {
    window.localStorage.setItem(LINKS_STORAGE_KEY, JSON.stringify(links));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadVisualSettings(): UniverseVisualSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<UniverseVisualSettings>;
      return {
        ...DEFAULT_VISUAL_SETTINGS,
        ...parsed,
      };
    }
  } catch {
    // Ignore errors
  }
  return { ...DEFAULT_VISUAL_SETTINGS };
}

export function saveVisualSettings(settings: UniverseVisualSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore errors
  }
}

/**
 * Replaces the N-th canonical A-Z letter (0-indexed) inside raw text while
 * strictly preserving spaces, punctuation, and sentence breaks.
 */
export function replaceLetterAtCharIndex(
  rawText: string,
  targetCharIndex: number,
  replacementChar: string
): string {
  const cleanRep = replacementChar.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 1);
  if (!cleanRep || targetCharIndex < 0) return rawText;

  let letterCursor = 0;
  let result = '';
  for (let i = 0; i < rawText.length; i++) {
    const ch = rawText[i];
    if (/[a-zA-Z]/.test(ch)) {
      if (letterCursor === targetCharIndex) {
        result += cleanRep;
      } else {
        result += ch;
      }
      letterCursor++;
    } else {
      result += ch;
    }
  }
  return result;
}

/**
 * Automatically chooses an uncluttered 3D coordinate near the selected cluster
 * so every newly created constellation or loose glyph has generous breathing room.
 */
export function computeNextCelestialPosition(
  clusterId: ClusterId,
  existing: UniverseMessage[]
): [number, number, number] {
  const cluster =
    UNIVERSE_CLUSTERS.find((c) => c.id === clusterId) ?? UNIVERSE_CLUSTERS[3];
  const [cx, cy, cz] = cluster.center;

  const minSeparation = 7.5;
  const goldenAngle = 2.399963229728653;

  for (let attempt = 0; attempt < 48; attempt++) {
    const ring = Math.floor(attempt / 6);
    const radius = 3.6 + ring * 4.4 + (attempt % 3) * 1.4;
    const angle = attempt * goldenAngle + existing.length * 0.7;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * (radius * 0.62) + ((attempt % 5) - 2) * 0.9;
    const z = cz + Math.sin(angle * 0.5) * 4.5 - ring * 1.6;

    const tooClose = existing.some((m) => {
      const dx = m.position[0] - x;
      const dy = m.position[1] - y;
      const dz = m.position[2] - z;
      return Math.hypot(dx, dy, dz) < minSeparation;
    });

    if (!tooClose) {
      return [
        Number(x.toFixed(2)),
        Number(y.toFixed(2)),
        Number(z.toFixed(2)),
      ];
    }
  }

  return [cx + (existing.length % 5) * 4, cy + 5, cz - 4];
}
