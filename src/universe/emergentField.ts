/**
 * Collective Emergent Art Field Analyzer (Stage 7)
 *
 * Pure, isomorphic module (zero Three.js, zero React, zero DB).
 * Derives macro-scale emergent formations from collective placement,
 * continuous text energy, explicit bridges, and celestial singularities:
 *   - Activity-density regions (spatial neighborhoods of 3+ works)
 *   - Binary White Hole / Black Hole interaction corridors
 *   - Harmonic proximity filaments between resonant unlinked constellations
 *   - Spontaneous coalescing candidates for drifting loose/remnant glyphs
 *
 * Strictly non-gamified: no scores, rankings, likes, or popularity metrics.
 */

import type { ClusterId, StarAccent } from './messages';

export type FieldPolarity = 'buoyant' | 'gravitational' | 'dual' | 'serene';

export interface FieldCompositionInput {
  id: string;
  title?: string;
  text?: string;
  kind?: 'constellation' | 'loose_glyph';
  cluster?: ClusterId;
  accent?: StarAccent;
  position: [number, number, number];
  velocity?: [number, number, number];
  energy?: number;
  valenceMix?: number;
  distortion?: number;
  locked?: boolean;
  lifecycleState?: string;
  isRemnant?: boolean;
}

export interface FieldEntityInput {
  id: string;
  kind: 'white_hole' | 'black_hole';
  name: string;
  position: [number, number, number];
  influenceRadius: number;
  eventHorizonRadius: number;
}

export interface FieldLinkInput {
  sourceId: string;
  targetId: string;
}

export interface EmergentRegion {
  id: string;
  name: string;
  centroid: [number, number, number];
  radius: number;
  memberIds: string[];
  density: number;
  meanEnergy: number;
  dominantPolarity: FieldPolarity;
  tintHex: string;
  secondaryHex: string;
}

export interface BinaryCorridor {
  id: string;
  whiteHoleId: string;
  blackHoleId: string;
  whiteHolePos: [number, number, number];
  blackHolePos: [number, number, number];
  midpoint: [number, number, number];
  separation: number;
  /** 0 (far apart) -> 1 (tight binary exchange corridor) */
  tension: number;
  shearAxis: [number, number, number];
}

export interface HarmonicFilament {
  id: string;
  sourceId: string;
  targetId: string;
  /** 0..1 proximity & resonance strength */
  strength: number;
  polarity: 'harmonic' | 'counterpoint';
  /** +1 flows source -> target, -1 flows target -> source */
  flowDir: 1 | -1;
  tintHex: string;
}

export interface EmergentFieldSnapshot {
  regions: EmergentRegion[];
  binaryCorridors: BinaryCorridor[];
  harmonicFilaments: HarmonicFilament[];
}

export interface CoalesceCandidate {
  pairKey: string;
  glyphIds: [string, string];
  midpoint: [number, number, number];
  combinedText: string;
  title: string;
  cluster: ClusterId;
  accent: StarAccent;
  sourceLetters: [string, string];
}

export interface EmergentFieldConfig {
  /** Maximum distance between two works to share an activity-density region */
  regionLinkRadius: number;
  /** Minimum works required to qualify as a macro region */
  minRegionMembers: number;
  /** Maximum distance for subtle harmonic proximity filaments */
  filamentMaxDistance: number;
  /** Hard cap on simultaneous harmonic filaments to keep space uncluttered */
  maxHarmonicFilaments: number;
  /** Maximum distance between two loose glyphs to spontaneously coalesce */
  coalesceRadius: number;
  /** Maximum relative speed between two glyphs for calm coalescence */
  coalesceMaxRelSpeed: number;
}

export const DEFAULT_EMERGENT_CONFIG: EmergentFieldConfig = {
  regionLinkRadius: 15.5,
  minRegionMembers: 3,
  filamentMaxDistance: 13.5,
  maxHarmonicFilaments: 8,
  coalesceRadius: 4.6,
  coalesceMaxRelSpeed: 0.95,
};

function dist3(
  a: [number, number, number],
  b: [number, number, number]
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function classifyRegionPolarity(
  meanEnergy: number,
  meanMix: number,
  energySpread: number
): { polarity: FieldPolarity; tintHex: string; secondaryHex: string } {
  if (meanMix > 0.32 || energySpread > 0.42) {
    return {
      polarity: 'dual',
      tintHex: '#8ebcf2',
      secondaryHex: '#b894eb',
    };
  }
  if (meanEnergy >= 0.18) {
    return {
      polarity: 'buoyant',
      tintHex: '#ebd1a0',
      secondaryHex: '#8ec4f5',
    };
  }
  if (meanEnergy <= -0.18) {
    return {
      polarity: 'gravitational',
      tintHex: '#a58ae8',
      secondaryHex: '#6c87cc',
    };
  }
  return {
    polarity: 'serene',
    tintHex: '#7da8e6',
    secondaryHex: '#a8c2e8',
  };
}

function deriveRegionName(
  polarity: FieldPolarity,
  centroid: [number, number, number]
): string {
  const hemisphere =
    centroid[0] >= 3
      ? 'Eastern'
      : centroid[0] <= -3
        ? 'Western'
        : centroid[1] >= 2
          ? 'Zenith'
          : 'Deep';

  switch (polarity) {
    case 'buoyant':
      return `${hemisphere} Radiant Shoal`;
    case 'gravitational':
      return `${hemisphere} Gravity Basin`;
    case 'dual':
      return `${hemisphere} Bifocal Drift`;
    case 'serene':
    default:
      return `${hemisphere} Quiet Expanse`;
  }
}

export function getPolarityDisplayLabel(polarity: FieldPolarity): string {
  switch (polarity) {
    case 'buoyant':
      return 'Buoyant Field';
    case 'gravitational':
      return 'Gravitational Field';
    case 'dual':
      return 'Dual Current';
    case 'serene':
    default:
      return 'Serene Equilibrium';
  }
}

/**
 * Analyzes live compositions, singularities, and explicit bridges to surface
 * macro-scale emergent formations without any scoring or gamification.
 */
export function analyzeEmergentField(
  compositions: readonly FieldCompositionInput[],
  entities: readonly FieldEntityInput[],
  links: readonly FieldLinkInput[],
  config: EmergentFieldConfig = DEFAULT_EMERGENT_CONFIG
): EmergentFieldSnapshot {
  // 1. Binary White Hole / Black Hole interaction corridors
  const whiteHoles = entities.filter((e) => e.kind === 'white_hole');
  const blackHoles = entities.filter((e) => e.kind === 'black_hole');
  const binaryCorridors: BinaryCorridor[] = [];

  for (const wh of whiteHoles) {
    for (const bh of blackHoles) {
      const dx = bh.position[0] - wh.position[0];
      const dy = bh.position[1] - wh.position[1];
      const dz = bh.position[2] - wh.position[2];
      const separation = Math.max(0.01, Math.hypot(dx, dy, dz));
      const combinedInfluence = Math.max(
        10,
        wh.influenceRadius + bh.influenceRadius
      );
      // Tension rises smoothly as singularities approach within their combined influence span
      const rawTension = 1 - (separation - 8) / (combinedInfluence * 1.15);
      const tension = Math.max(0.12, Math.min(1, rawTension));

      binaryCorridors.push({
        id: `corridor:${wh.id}:${bh.id}`,
        whiteHoleId: wh.id,
        blackHoleId: bh.id,
        whiteHolePos: [...wh.position],
        blackHolePos: [...bh.position],
        midpoint: [
          round2((wh.position[0] + bh.position[0]) * 0.5),
          round2((wh.position[1] + bh.position[1]) * 0.5),
          round2((wh.position[2] + bh.position[2]) * 0.5),
        ],
        separation: round2(separation),
        tension: round2(tension),
        shearAxis: [
          round2(dx / separation),
          round2(dy / separation),
          round2(dz / separation),
        ],
      });
    }
  }

  // 2. Activity-density regions via deterministic single-linkage neighborhood clustering
  const n = compositions.length;
  const visited = new Uint8Array(n);
  const regions: EmergentRegion[] = [];
  const radSq = config.regionLinkRadius * config.regionLinkRadius;

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const queue: number[] = [i];
    visited[i] = 1;
    const component: number[] = [];

    while (queue.length > 0) {
      const cur = queue.pop()!;
      component.push(cur);
      const pA = compositions[cur].position;
      for (let j = 0; j < n; j++) {
        if (visited[j]) continue;
        const pB = compositions[j].position;
        const dSq =
          (pA[0] - pB[0]) ** 2 + (pA[1] - pB[1]) ** 2 + (pA[2] - pB[2]) ** 2;
        if (dSq <= radSq) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }

    if (component.length < config.minRegionMembers) continue;

    let cx = 0;
    let cy = 0;
    let cz = 0;
    let energySum = 0;
    let mixSum = 0;
    let minE = 1;
    let maxE = -1;
    const memberIds: string[] = [];

    for (const idx of component) {
      const c = compositions[idx];
      cx += c.position[0];
      cy += c.position[1];
      cz += c.position[2];
      const e = Number.isFinite(c.energy) ? (c.energy as number) : 0;
      const m = Number.isFinite(c.valenceMix) ? (c.valenceMix as number) : 0;
      energySum += e;
      mixSum += m;
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
      memberIds.push(c.id);
    }

    const count = component.length;
    const centroid: [number, number, number] = [
      round2(cx / count),
      round2(cy / count),
      round2(cz / count),
    ];

    let maxDist = 4.5;
    for (const idx of component) {
      const d = dist3(compositions[idx].position, centroid);
      if (d > maxDist) maxDist = d;
    }

    const radius = round2(Math.min(24, maxDist + 3.8));
    const meanEnergy = round2(energySum / count);
    const meanMix = mixSum / count;
    const spread = Math.max(0, maxE - minE);
    const { polarity, tintHex, secondaryHex } = classifyRegionPolarity(
      meanEnergy,
      meanMix,
      spread
    );
    const sortedIds = [...memberIds].sort();
    const density = round2(Math.min(1, count / 7));

    regions.push({
      id: `region:${sortedIds[0]}:${count}`,
      name: deriveRegionName(polarity, centroid),
      centroid,
      radius,
      memberIds: sortedIds,
      density,
      meanEnergy,
      dominantPolarity: polarity,
      tintHex,
      secondaryHex,
    });
  }

  // Deterministic ordering by member count descending then ID
  regions.sort(
    (a, b) => b.memberIds.length - a.memberIds.length || a.id.localeCompare(b.id)
  );

  // 3. Harmonic proximity filaments between nearby unlinked compositions
  const linkedPairs = new Set<string>();
  for (const lnk of links) {
    const key =
      lnk.sourceId < lnk.targetId
        ? `${lnk.sourceId}|${lnk.targetId}`
        : `${lnk.targetId}|${lnk.sourceId}`;
    linkedPairs.add(key);
  }

  const candidateFilaments: HarmonicFilament[] = [];
  for (let i = 0; i < n; i++) {
    const a = compositions[i];
    const eA = Number.isFinite(a.energy) ? (a.energy as number) : 0;
    for (let j = i + 1; j < n; j++) {
      const b = compositions[j];
      const pairKey = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
      if (linkedPairs.has(pairKey)) continue;

      const d = dist3(a.position, b.position);
      if (d > config.filamentMaxDistance || d < 1.2) continue;

      const eB = Number.isFinite(b.energy) ? (b.energy as number) : 0;
      const prox = 1 - d / config.filamentMaxDistance;
      const energyDiff = Math.abs(eA - eB);
      const sameSign = eA * eB > 0.04;
      const oppositeStrong = eA * eB < -0.09 && energyDiff > 0.55;

      // Only connect genuinely resonant or stark counterpoint pairs
      if (!sameSign && !oppositeStrong && prox < 0.45) continue;

      const strength = round2(
        Math.min(1, prox * (sameSign ? 0.95 : oppositeStrong ? 0.88 : 0.65))
      );
      if (strength < 0.16) continue;

      const polarity: 'harmonic' | 'counterpoint' = oppositeStrong
        ? 'counterpoint'
        : 'harmonic';
      const flowDir: 1 | -1 = eA >= eB ? 1 : -1;
      const avgE = (eA + eB) * 0.5;
      const tintHex =
        polarity === 'counterpoint'
          ? '#c7a4f5'
          : avgE > 0.15
            ? '#ecd2a2'
            : avgE < -0.15
              ? '#a58ae8'
              : '#8eb8f0';

      candidateFilaments.push({
        id: `fil:${pairKey}`,
        sourceId: a.id,
        targetId: b.id,
        strength,
        polarity,
        flowDir,
        tintHex,
      });
    }
  }

  candidateFilaments.sort(
    (a, b) => b.strength - a.strength || a.id.localeCompare(b.id)
  );
  const harmonicFilaments = candidateFilaments.slice(
    0,
    config.maxHarmonicFilaments
  );

  return {
    regions,
    binaryCorridors,
    harmonicFilaments,
  };
}

/**
 * Pure detector identifying calm pairs of drifting loose glyphs (or remnant
 * glyphs) close enough to spontaneously coalesce into an emergent constellation.
 */
export function detectCoalesceCandidates(
  bodies: readonly FieldCompositionInput[],
  entities: readonly FieldEntityInput[],
  config: EmergentFieldConfig = DEFAULT_EMERGENT_CONFIG,
  maxCandidates = 1
): CoalesceCandidate[] {
  const blackHoles = entities.filter((e) => e.kind === 'black_hole');
  const eligible = bodies.filter((b) => {
    if (b.kind !== 'loose_glyph') return false;
    if (b.locked) return false;
    if (b.lifecycleState === 'transforming' || b.lifecycleState === 'consumed') {
      return false;
    }
    const clean = (b.text ?? '').replace(/[^a-zA-Z]/g, '').toUpperCase();
    if (clean.length === 0) return false;

    // Never coalesce inside a Black Hole's immediate event horizon
    for (const bh of blackHoles) {
      if (dist3(b.position, bh.position) <= bh.eventHorizonRadius * 2.1) {
        return false;
      }
    }
    return true;
  });

  if (eligible.length < 2) return [];

  const candidates: Array<CoalesceCandidate & { dist: number }> = [];
  const used = new Set<string>();

  for (let i = 0; i < eligible.length; i++) {
    const a = eligible[i];
    for (let j = i + 1; j < eligible.length; j++) {
      const b = eligible[j];
      const d = dist3(a.position, b.position);
      if (d > config.coalesceRadius) continue;

      const va = a.velocity ?? [0, 0, 0];
      const vb = b.velocity ?? [0, 0, 0];
      const relSpeed = Math.hypot(
        va[0] - vb[0],
        va[1] - vb[1],
        va[2] - vb[2]
      );
      if (relSpeed > config.coalesceMaxRelSpeed) continue;

      const [first, second] = a.id < b.id ? [a, b] : [b, a];
      const l1 = (first.text ?? 'A').replace(/[^a-zA-Z]/g, '').toUpperCase()[0] || 'A';
      const l2 = (second.text ?? 'E').replace(/[^a-zA-Z]/g, '').toUpperCase()[0] || 'E';
      const combinedText = `${l1}${l2}`;
      const midpoint: [number, number, number] = [
        round2((first.position[0] + second.position[0]) * 0.5),
        round2((first.position[1] + second.position[1]) * 0.5),
        round2((first.position[2] + second.position[2]) * 0.5),
      ];

      candidates.push({
        pairKey: `${first.id}|${second.id}`,
        glyphIds: [first.id, second.id],
        midpoint,
        combinedText,
        title: `Emergent · ${combinedText}`,
        cluster: first.cluster ?? second.cluster ?? 'personal',
        accent: first.accent ?? second.accent ?? 'ice',
        sourceLetters: [l1, l2],
        dist: d,
      });
    }
  }

  candidates.sort((a, b) => a.dist - b.dist || a.pairKey.localeCompare(b.pairKey));

  const out: CoalesceCandidate[] = [];
  for (const c of candidates) {
    if (out.length >= maxCandidates) break;
    if (used.has(c.glyphIds[0]) || used.has(c.glyphIds[1])) continue;
    used.add(c.glyphIds[0]);
    used.add(c.glyphIds[1]);
    const { dist: _d, ...clean } = c;
    void _d;
    out.push(clean);
  }

  return out;
}
