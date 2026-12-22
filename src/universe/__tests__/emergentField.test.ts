import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EMERGENT_CONFIG,
  analyzeEmergentField,
  detectCoalesceCandidates,
  getPolarityDisplayLabel,
  type FieldCompositionInput,
  type FieldEntityInput,
} from '../emergentField';

const SAMPLE_ENTITIES: FieldEntityInput[] = [
  {
    id: 'wh-aurora',
    kind: 'white_hole',
    name: 'Aurora Font',
    position: [-14, 2, -6],
    influenceRadius: 24,
    eventHorizonRadius: 2.2,
  },
  {
    id: 'bh-nyx',
    kind: 'black_hole',
    name: 'Nyx Singularity',
    position: [14, -2, -6],
    influenceRadius: 24,
    eventHorizonRadius: 2.4,
  },
];

describe('Collective Emergent Art Field Engine (Stage 7)', () => {
  it('detects activity-density regions for 3+ nearby works and ignores isolated works', () => {
    const compositions: FieldCompositionInput[] = [
      {
        id: 'c1',
        kind: 'constellation',
        position: [10, 4, 0],
        energy: 0.52,
        valenceMix: 0.08,
      },
      {
        id: 'c2',
        kind: 'constellation',
        position: [14, 5, 1],
        energy: 0.44,
        valenceMix: 0.05,
      },
      {
        id: 'c3',
        kind: 'constellation',
        position: [12, 2, -2],
        energy: 0.38,
        valenceMix: 0.1,
      },
      // Isolated pair far away — should not form a region (< 3 members)
      {
        id: 'iso-1',
        kind: 'constellation',
        position: [-40, -20, -30],
        energy: -0.5,
      },
      {
        id: 'iso-2',
        kind: 'constellation',
        position: [-38, -20, -30],
        energy: -0.4,
      },
    ];

    const snapshot = analyzeEmergentField(compositions, SAMPLE_ENTITIES, []);
    expect(snapshot.regions).toHaveLength(1);

    const region = snapshot.regions[0];
    expect(region.memberIds).toEqual(['c1', 'c2', 'c3']);
    expect(region.dominantPolarity).toBe('buoyant');
    expect(getPolarityDisplayLabel(region.dominantPolarity)).toBe(
      'Buoyant Field'
    );
    expect(region.centroid).toEqual([12, 3.67, -0.33]);
    expect(region.radius).toBeGreaterThan(4.5);
    expect(region.tintHex).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('computes binary White Hole / Black Hole corridor geometry and rising tension when closer', () => {
    const farSnapshot = analyzeEmergentField([], SAMPLE_ENTITIES, []);
    expect(farSnapshot.binaryCorridors).toHaveLength(1);
    const farCorridor = farSnapshot.binaryCorridors[0];
    expect(farCorridor.midpoint).toEqual([0, 0, -6]);
    expect(farCorridor.separation).toBeCloseTo(Math.hypot(28, -4, 0), 1);

    const axisLen = Math.hypot(
      farCorridor.shearAxis[0],
      farCorridor.shearAxis[1],
      farCorridor.shearAxis[2]
    );
    expect(axisLen).toBeCloseTo(1, 1);

    const closeEntities: FieldEntityInput[] = [
      { ...SAMPLE_ENTITIES[0], position: [-6, 0, -6] },
      { ...SAMPLE_ENTITIES[1], position: [6, 0, -6] },
    ];
    const closeSnapshot = analyzeEmergentField([], closeEntities, []);
    expect(closeSnapshot.binaryCorridors[0].tension).toBeGreaterThan(
      farCorridor.tension
    );
  });

  it('forms harmonic proximity filaments only for unlinked resonant pairs, capped and directed high->low energy', () => {
    const compositions: FieldCompositionInput[] = [];
    for (let i = 0; i < 10; i++) {
      compositions.push({
        id: `n-${i}`,
        kind: 'constellation',
        position: [i * 2.1, (i % 2) * 1.4, 0],
        energy: 0.7 - i * 0.05,
      });
    }

    const links = [{ sourceId: 'n-0', targetId: 'n-1' }];
    const snapshot = analyzeEmergentField(compositions, [], links);

    expect(snapshot.harmonicFilaments.length).toBeLessThanOrEqual(
      DEFAULT_EMERGENT_CONFIG.maxHarmonicFilaments
    );
    expect(snapshot.harmonicFilaments.length).toBeGreaterThan(0);

    // Explicitly linked pair must be excluded from harmonic filaments
    const hasLinkedPair = snapshot.harmonicFilaments.some(
      (f) =>
        (f.sourceId === 'n-0' && f.targetId === 'n-1') ||
        (f.sourceId === 'n-1' && f.targetId === 'n-0')
    );
    expect(hasLinkedPair).toBe(false);

    // Energy flow always runs from higher to lower energy
    const energyById = new Map(compositions.map((c) => [c.id, c.energy ?? 0]));
    for (const f of snapshot.harmonicFilaments) {
      const eS = energyById.get(f.sourceId) ?? 0;
      const eT = energyById.get(f.targetId) ?? 0;
      if (eS > eT) expect(f.flowDir).toBe(1);
      if (eS < eT) expect(f.flowDir).toBe(-1);
    }
  });

  it('detects calm nearby loose glyphs for spontaneous coalescing while enforcing safety exclusions', () => {
    const bodies: FieldCompositionInput[] = [
      // Valid calm pair in open space
      {
        id: 'g-a',
        kind: 'loose_glyph',
        text: 'K',
        cluster: 'personal',
        accent: 'ice',
        position: [12, 10, 6],
        velocity: [0.05, 0, 0],
      },
      {
        id: 'g-b',
        kind: 'loose_glyph',
        text: 'A',
        cluster: 'personal',
        accent: 'celestial',
        position: [14.2, 10.3, 6],
        velocity: [-0.04, 0, 0],
      },
      // Locked pair — must be skipped
      {
        id: 'g-locked-1',
        kind: 'loose_glyph',
        text: 'L',
        position: [-20, 10, 0],
        locked: true,
      },
      {
        id: 'g-locked-2',
        kind: 'loose_glyph',
        text: 'M',
        position: [-19, 10, 0],
      },
      // Full constellations — must be skipped
      {
        id: 'const-1',
        kind: 'constellation',
        text: 'STAR',
        position: [0, 18, 0],
      },
      {
        id: 'const-2',
        kind: 'constellation',
        text: 'LIGHT',
        position: [1, 18, 0],
      },
      // Loose glyphs inside Black Hole immediate event horizon — must be skipped
      {
        id: 'g-bh-1',
        kind: 'loose_glyph',
        text: 'N',
        position: [14.5, -2, -6],
      },
      {
        id: 'g-bh-2',
        kind: 'loose_glyph',
        text: 'X',
        position: [15.0, -2, -6],
      },
    ];

    const candidates = detectCoalesceCandidates(bodies, SAMPLE_ENTITIES, DEFAULT_EMERGENT_CONFIG, 4);
    expect(candidates).toHaveLength(1);
    expect(candidates[0].glyphIds).toEqual(['g-a', 'g-b']);
    expect(candidates[0].combinedText).toBe('KA');
    expect(candidates[0].title).toBe('Emergent · KA');
    expect(candidates[0].midpoint).toEqual([13.1, 10.15, 6]);
  });
});
