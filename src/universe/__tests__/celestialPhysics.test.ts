import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CELESTIAL_ENTITIES,
  DEFAULT_SIMULATION_CONFIG,
  type CelestialEntity,
  type PhysicsBody,
  computeSectorCoords,
  stepCelestialPhysics,
} from '../celestialPhysics';

function makeBody(overrides: Partial<PhysicsBody> = {}): PhysicsBody {
  return {
    id: 'body-1',
    kind: 'constellation',
    position: [0, 0, 0],
    velocity: [0, 0, 0],
    mass: 1.5,
    energy: 0,
    distortion: 0,
    locked: false,
    ...overrides,
  };
}

function makeEntity(overrides: Partial<CelestialEntity> = {}): CelestialEntity {
  return {
    id: 'ent-1',
    kind: 'white_hole',
    name: 'Test Singularity',
    position: [0, 0, 0],
    velocity: [0, 0, 0],
    mass: 20,
    influenceRadius: 22,
    eventHorizonRadius: 2.5,
    energyOutput: 0.9,
    state: 'active',
    ...overrides,
  };
}

function distance3(
  a: [number, number, number],
  b: [number, number, number]
): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

describe('celestialPhysics deterministic simulation engine', () => {
  it('computes 3D spatial sector coordinates cleanly', () => {
    expect(computeSectorCoords([0, 19.9, -0.1], 20)).toEqual([0, 0, -1]);
    expect(computeSectorCoords([21, -25, 42], 20)).toEqual([1, -2, 2]);
  });

  it('never produces NaN or Infinity when bodies share exact coordinates', () => {
    const bodies = [
      makeBody({ id: 'a', position: [5, 5, 5] }),
      makeBody({ id: 'b', position: [5, 5, 5] }),
    ];
    const entities = [
      makeEntity({ id: 'w', kind: 'white_hole', position: [5, 5, 5] }),
      makeEntity({ id: 'bh', kind: 'black_hole', position: [5, 5, 5] }),
    ];

    const res = stepCelestialPhysics(bodies, entities, [
      { sourceId: 'a', targetId: 'b' },
    ]);

    for (const b of res.bodies) {
      expect(b.position.every(Number.isFinite)).toBe(true);
      expect(b.velocity.every(Number.isFinite)).toBe(true);
      expect(Number.isFinite(b.distortion)).toBe(true);
    }
    for (const e of res.entities) {
      expect(e.position.every(Number.isFinite)).toBe(true);
      expect(e.velocity.every(Number.isFinite)).toBe(true);
    }
  });

  it('pushes constellations radially outward from a White Hole with swirl and relieves distortion', () => {
    const whiteHole = makeEntity({
      id: 'wh',
      kind: 'white_hole',
      position: [0, 0, 0],
      velocity: [0, 0, 0],
    });
    const body = makeBody({
      id: 'c1',
      kind: 'loose_glyph',
      position: [8, 0, 0],
      velocity: [0, 0, 0],
      distortion: 0.6,
    });

    const initialDist = distance3(body.position, whiteHole.position);
    let curBodies = [body];
    let curEntities = [whiteHole];
    for (let i = 0; i < 6; i++) {
      const next = stepCelestialPhysics(curBodies, curEntities, []);
      curBodies = next.bodies;
      curEntities = next.entities;
    }

    const finalDist = distance3(curBodies[0].position, curEntities[0].position);
    expect(finalDist).toBeGreaterThan(initialDist);
    // Helical swirl should impart motion off the pure X axis
    expect(
      Math.hypot(curBodies[0].position[1], curBodies[0].position[2])
    ).toBeGreaterThan(0.05);
    // White hole field relieves prior distortion
    expect(curBodies[0].distortion).toBeLessThan(0.3);
  });

  it('draws constellations inward toward a Black Hole, raises distortion, and preserves Stage 5 photon-sphere floor', () => {
    const blackHole = makeEntity({
      id: 'bh',
      kind: 'black_hole',
      position: [0, 0, 0],
      velocity: [0, 0, 0],
      eventHorizonRadius: 2.8,
      influenceRadius: 23,
    });
    const outerBody = makeBody({
      id: 'outer',
      position: [12, 0, 0],
      energy: -0.6,
    });
    const innerBody = makeBody({
      id: 'inner',
      position: [2.4, 0, 0], // inside safeFloor = 2.8 * 1.55 = 4.34
      energy: -0.5,
    });

    const step1 = stepCelestialPhysics([outerBody, innerBody], [blackHole], []);
    const outerNext = step1.bodies.find((b) => b.id === 'outer')!;
    const innerNext = step1.bodies.find((b) => b.id === 'inner')!;

    // Outer body pulled inward toward Black Hole + acquires accretion distortion
    expect(outerNext.position[0]).toBeLessThan(outerBody.position[0]);
    expect(outerNext.distortion).toBeGreaterThan(0);

    // Inner body inside Stage 5 protective photon-sphere gets deflected outward (no destructive collapse yet)
    expect(innerNext.position[0]).toBeGreaterThan(innerBody.position[0]);
    expect(innerNext.distortion).toBeGreaterThan(outerNext.distortion);
  });

  it('keeps locked constellations completely frozen regardless of nearby singularities', () => {
    const blackHole = makeEntity({
      id: 'bh',
      kind: 'black_hole',
      position: [0, 0, 0],
    });
    const lockedBody = makeBody({
      id: 'locked-1',
      position: [6, 1, -2],
      velocity: [0.4, -0.2, 0.1],
      locked: true,
    });

    const res = stepCelestialPhysics([lockedBody], [blackHole], []);
    expect(res.bodies[0].position).toEqual([6, 1, -2]);
    expect(res.bodies[0].velocity).toEqual([0, 0, 0]);
  });

  it('pulls stretched bridged constellations back toward bridgeRestLength', () => {
    const bodyA = makeBody({ id: 'a', position: [-10, 0, 0], energy: 0 });
    const bodyB = makeBody({ id: 'b', position: [10, 0, 0], energy: 0 });
    const initialSpan = distance3(bodyA.position, bodyB.position);

    const res = stepCelestialPhysics(
      [bodyA, bodyB],
      [],
      [{ sourceId: 'a', targetId: 'b' }]
    );

    const nextSpan = distance3(res.bodies[0].position, res.bodies[1].position);
    expect(nextSpan).toBeLessThan(initialSpan);
  });

  it('evolves Aurora Font and Nyx Singularity smoothly within entityBoundaryRadius without mutating inputs', () => {
    const snapshot = structuredClone(DEFAULT_CELESTIAL_ENTITIES);
    let entities = DEFAULT_CELESTIAL_ENTITIES;
    let bodies = [
      makeBody({ id: 'm1', position: [-6, -4, -10], energy: -0.4 }),
      makeBody({ id: 'm2', position: [10, 6, -12], energy: 0.6 }),
    ];

    for (let i = 0; i < 40; i++) {
      const next = stepCelestialPhysics(bodies, entities, []);
      bodies = next.bodies;
      entities = next.entities;
    }

    // Input defaults were never mutated
    expect(DEFAULT_CELESTIAL_ENTITIES).toEqual(snapshot);

    // Both entities moved and stayed bounded & finite
    for (let i = 0; i < entities.length; i++) {
      expect(entities[i].position.every(Number.isFinite)).toBe(true);
      expect(
        distance3(entities[i].position, snapshot[i].position)
      ).toBeGreaterThan(0.2);
      const radFromCenter = distance3(entities[i].position, [0, 0, -10]);
      expect(radFromCenter).toBeLessThan(
        DEFAULT_SIMULATION_CONFIG.entityBoundaryRadius + 10
      );
    }
  });
});
