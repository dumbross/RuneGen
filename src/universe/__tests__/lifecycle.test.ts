import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LIFECYCLE_THRESHOLDS,
  computeOfflineCatchUpSteps,
  deriveRemnantDescriptors,
  evaluateLifecycleTransition,
  normalizeLifecycleState,
} from '../lifecycle';
import {
  type CelestialEntity,
  type PhysicsBody,
  stepCelestialPhysics,
} from '../celestialPhysics';

describe('constellation lifecycle state machine', () => {
  it('progresses naturally through forming -> active -> stable -> dormant over calm time', () => {
    const base = {
      transformProgress: 0,
      distortion: 0.02,
      speed: 0.05,
      locked: false,
      nearestBlackHoleDist: 50,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 50,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
      allowConsumption: true,
    };

    const r1 = evaluateLifecycleTransition({
      ...base,
      currentState: 'forming',
      ageMs: DEFAULT_LIFECYCLE_THRESHOLDS.formingDurationMs + 1000,
      idleMs: 10_000,
    });
    expect(r1.nextState).toBe('active');
    expect(r1.transitionReason).toBe('formation_complete');

    const r2 = evaluateLifecycleTransition({
      ...base,
      currentState: 'active',
      ageMs: DEFAULT_LIFECYCLE_THRESHOLDS.stableDurationMs + 5000,
      idleMs: DEFAULT_LIFECYCLE_THRESHOLDS.stableDurationMs,
    });
    expect(r2.nextState).toBe('stable');
    expect(r2.transitionReason).toBe('orbital_equilibrium');

    const r3 = evaluateLifecycleTransition({
      ...base,
      currentState: 'stable',
      ageMs: DEFAULT_LIFECYCLE_THRESHOLDS.dormantIdleMs * 2,
      idleMs: DEFAULT_LIFECYCLE_THRESHOLDS.dormantIdleMs + 5000,
    });
    expect(r3.nextState).toBe('dormant');
    expect(r3.transitionReason).toBe('serene_dormancy');
  });

  it('awakens dormant constellations when brushed by a White Hole or visitor interaction', () => {
    const whiteHoleWake = evaluateLifecycleTransition({
      currentState: 'dormant',
      transformProgress: 0,
      ageMs: 900_000,
      idleMs: 900_000,
      distortion: 0,
      speed: 0.02,
      locked: false,
      nearestBlackHoleDist: 45,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 10,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
    });
    expect(whiteHoleWake.nextState).toBe('active');
    expect(whiteHoleWake.transitionReason).toBe('white_hole_awakening');

    const visitorWake = evaluateLifecycleTransition({
      currentState: 'dormant',
      transformProgress: 0,
      ageMs: 900_000,
      idleMs: 900_000,
      distortion: 0,
      speed: 0,
      locked: true,
      nearestBlackHoleDist: 45,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 45,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
    });
    expect(visitorWake.nextState).toBe('active');
    expect(visitorWake.transitionReason).toBe('visitor_interaction');
  });

  it('transitions stable -> unstable -> transforming -> consumed under Black Hole tidal shear, and rescues if pulled away', () => {
    const unstable = evaluateLifecycleTransition({
      currentState: 'stable',
      transformProgress: 0,
      ageMs: 200_000,
      idleMs: 200_000,
      distortion: 0.55,
      speed: 0.3,
      locked: false,
      nearestBlackHoleDist: 8,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 45,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
    });
    expect(unstable.nextState).toBe('unstable');

    const transforming = evaluateLifecycleTransition({
      currentState: 'unstable',
      transformProgress: 0,
      ageMs: 200_000,
      idleMs: 200_000,
      distortion: 0.82,
      speed: 0.4,
      locked: false,
      nearestBlackHoleDist: 3.9,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 45,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
    });
    expect(transforming.nextState).toBe('transforming');
    expect(transforming.nextTransformProgress).toBeGreaterThan(0);

    // Rescue when pulled outside escape horizon and distortion drops
    const rescued = evaluateLifecycleTransition({
      currentState: 'transforming',
      transformProgress: 0.5,
      ageMs: 200_000,
      idleMs: 200_000,
      distortion: 0.35,
      speed: 0.2,
      locked: false,
      nearestBlackHoleDist: 12,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 45,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
    });
    expect(rescued.nextState).toBe('unstable');
    expect(rescued.transitionReason).toBe('escaped_horizon');

    // Consumption once transformProgress completes inside event horizon
    const consumed = evaluateLifecycleTransition({
      currentState: 'transforming',
      transformProgress: 0.95,
      ageMs: 200_000,
      idleMs: 200_000,
      distortion: 0.95,
      speed: 0.5,
      locked: false,
      nearestBlackHoleDist: 2.0,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 45,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
      allowConsumption: true,
    });
    expect(consumed.nextState).toBe('consumed');
    expect(consumed.nextTransformProgress).toBe(1);
  });

  it('protects locked constellations from consumption even inside the event horizon', () => {
    const res = evaluateLifecycleTransition({
      currentState: 'transforming',
      transformProgress: 0.96,
      ageMs: 200_000,
      idleMs: 1000,
      distortion: 0.98,
      speed: 0.2,
      locked: true,
      nearestBlackHoleDist: 1.5,
      nearestBlackHoleHorizon: 2.8,
      nearestWhiteHoleDist: 50,
      nearestWhiteHoleInfluence: 22,
      dt: 0.5,
      allowConsumption: true,
    });
    expect(res.nextState).toBe('active');
    expect(res.nextTransformProgress).toBe(0);
  });

  it('computes bounded deterministic offline catch-up steps cleanly', () => {
    const now = 1_750_000_000_000;
    expect(computeOfflineCatchUpSteps(now - 3_000, now)).toBe(0);
    expect(computeOfflineCatchUpSteps(now - 120_000, now)).toBe(4);
    expect(computeOfflineCatchUpSteps(now - 86_400_000, now)).toBe(
      DEFAULT_LIFECYCLE_THRESHOLDS.maxCatchUpSteps
    );
    expect(normalizeLifecycleState('UNKNOWN')).toBe('stable');
    expect(normalizeLifecycleState('TRANSFORMING')).toBe('transforming');
  });

  it('derives 1-2 remnants for normal works and zero remnants for already-remnant glyphs', () => {
    const bh = {
      name: 'Nyx Singularity',
      position: [-14, -5, -18] as [number, number, number],
      eventHorizonRadius: 2.8,
    };
    const wh = {
      name: 'Aurora Font',
      position: [14, 6, -12] as [number, number, number],
      eventHorizonRadius: 2.5,
    };

    const multi = deriveRemnantDescriptors(
      { title: 'Starlight', text: 'STARLIGHT', kind: 'constellation' },
      bh,
      wh
    );
    expect(multi.length).toBe(2);
    expect(multi[0].char).toBe('S');
    expect(multi[1].char).toBe('T');

    const single = deriveRemnantDescriptors(
      { title: 'Loose Glyph (A)', text: 'A', kind: 'loose_glyph' },
      bh,
      wh
    );
    expect(single.length).toBe(1);
    expect(single[0].char).toBe('A');

    const noCascade = deriveRemnantDescriptors(
      { title: 'Remnant · S', text: 'S', kind: 'loose_glyph', isRemnant: true },
      bh,
      wh
    );
    expect(noCascade).toEqual([]);
  });

  it('spirals transforming bodies inward in stepCelestialPhysics and emits ConsumptionTrigger', () => {
    const bh: CelestialEntity = {
      id: 'bh-nyx',
      kind: 'black_hole',
      name: 'Nyx Singularity',
      position: [0, 0, 0],
      velocity: [0, 0, 0],
      mass: 24,
      influenceRadius: 23,
      eventHorizonRadius: 2.8,
      energyOutput: -0.95,
      state: 'active',
    };

    let bodies: PhysicsBody[] = [
      {
        id: 'doomed-1',
        kind: 'constellation',
        position: [3.2, 0.2, 0],
        velocity: [0, 0, 0],
        mass: 1.4,
        energy: -0.7,
        distortion: 0.85,
        locked: false,
        lifecycleState: 'transforming',
        transformProgress: 0.2,
        createdAt: Date.now() - 120_000,
        updatedAt: Date.now() - 120_000,
      },
    ];
    let entities = [bh];
    let consumed = false;

    for (let i = 0; i < 14; i++) {
      const res = stepCelestialPhysics(bodies, entities, [], undefined, {
        nowMs: Date.now(),
        allowConsumption: true,
      });
      if (res.consumptions.length > 0) {
        expect(res.consumptions[0].bodyId).toBe('doomed-1');
        expect(res.consumptions[0].entityId).toBe('bh-nyx');
        consumed = true;
        break;
      }
      bodies = res.bodies;
      entities = res.entities;
    }

    expect(consumed).toBe(true);
  });
});
