import { ConstellationLayoutMode } from '../astronymic';

export type StarAccent = 'celestial' | 'ice' | 'violet' | 'amber';
export type ClusterId = 'navigator' | 'lore' | 'ciphers' | 'personal';

export interface UniverseMessage {
  id: string;
  title: string;
  text: string;
  cluster: ClusterId;
  layoutMode: ConstellationLayoutMode;
  seedOffset: number;
  position: [number, number, number];
  createdAt: number;
  isUserCreated: boolean;
  accent: StarAccent;
  discovered: boolean;
  authorNote?: string;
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
    subtitle: 'Sealed names and coded campaign signets',
    center: [2, -10, -8],
    cameraOffset: [2, -8, 18],
    tint: '#a8d8f0',
  },
  {
    id: 'personal',
    name: 'Your Observatory',
    subtitle: 'Constellations written and left among the stars',
    center: [-2, 12, 4],
    cameraOffset: [-2, 13, 28],
    tint: '#d9c298',
  },
];

const MESSAGES_STORAGE_KEY = 'astronymic-universe-messages-v1';
const SETTINGS_STORAGE_KEY = 'astronymic-universe-settings-v1';

const SEEDED_MESSAGES: UniverseMessage[] = [
  {
    id: 'seed-shark',
    title: 'First Fork',
    text: 'SHARK',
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
    text: 'ORION LYRA',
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
    id: 'seed-starlight',
    title: 'Astral Canticle',
    text: 'STARLIGHT',
    cluster: 'lore',
    layoutMode: 'branching',
    seedOffset: 3,
    position: [13.5, 8.5, -9.5],
    createdAt: 1735259200000,
    isUserCreated: false,
    accent: 'violet',
    discovered: false,
    authorNote: 'Inscribed along the violet rim of the Outer Archive.',
  },
  {
    id: 'seed-solstice',
    title: 'Long Night',
    text: 'SOLSTICE',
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
    id: 'seed-voyager',
    title: 'Distant Signal',
    text: 'VOYAGER',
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

export function loadUniverseMessages(): UniverseMessage[] {
  try {
    const raw = window.localStorage.getItem(MESSAGES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (m): m is UniverseMessage =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof (m as UniverseMessage).id === 'string' &&
            typeof (m as UniverseMessage).text === 'string' &&
            Array.isArray((m as UniverseMessage).position)
        );
      }
    }
  } catch {
    // Fallback to seeded universe
  }
  return SEEDED_MESSAGES.map((m) => ({ ...m, position: [...m.position] as [number, number, number] }));
}

export function saveUniverseMessages(messages: UniverseMessage[]): void {
  try {
    window.localStorage.setItem(MESSAGES_STORAGE_KEY, JSON.stringify(messages));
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
 * Automatically chooses an uncluttered 3D coordinate near the selected cluster
 * so every newly created constellation has generous breathing room in space.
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
