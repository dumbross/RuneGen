/**
 * Deterministic Authoritative Celestial Physics Engine (Stage 5)
 *
 * Pure, isomorphic simulation layer (zero Three.js, zero React, zero DB).
 * Governs softened pairwise attraction/repulsion, celestial bridge springs,
 * White Hole outward buoyancy/swirl, Black Hole gravitational wells & accretion
 * distortion, and mutual entity-to-entity orbital choreography.
 */

import {
  DEFAULT_LIFECYCLE_THRESHOLDS,
  evaluateLifecycleTransition,
  normalizeLifecycleState,
  type LifecycleState,
  type LifecycleThresholds,
} from './lifecycle.ts';

export type CelestialEntityKind = 'white_hole' | 'black_hole';

export interface CelestialEntity {
  id: string;
  kind: CelestialEntityKind;
  name: string;
  position: [number, number, number];
  velocity: [number, number, number];
  mass: number;
  influenceRadius: number;
  eventHorizonRadius: number;
  energyOutput: number;
  state: string;
}

export interface PhysicsBody {
  id: string;
  kind: 'constellation' | 'loose_glyph';
  position: [number, number, number];
  velocity: [number, number, number];
  mass: number;
  energy: number;
  distortion: number;
  locked: boolean;
  lifecycleState?: LifecycleState;
  transformProgress?: number;
  createdAt?: number;
  updatedAt?: number;
  isRemnant?: boolean;
}

export interface PhysicsLink {
  sourceId: string;
  targetId: string;
}

export interface SimulationConfig {
  version: number;
  dt: number; // Fixed simulation step in seconds
  sectorSize: number;
  softening: number;
  damping: number;
  entityDamping: number;
  maxBodySpeed: number;
  maxEntitySpeed: number;
  boundaryRadius: number;
  entityBoundaryRadius: number;
  pairAttractionStrength: number;
  pairRepulsionDistance: number;
  pairRepulsionStrength: number;
  pairMaxDistance: number;
  bridgeRestLength: number;
  bridgeStiffness: number;
  whiteHoleImpulse: number;
  whiteHoleSwirl: number;
  blackHoleGravity: number;
  blackHoleSwirl: number;
  entityMutualGravity: number;
  entityMinSeparation: number;
  entityOrbitalDrift: number;
}

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  version: 1,
  dt: 0.5,
  sectorSize: 20,
  softening: 2.6,
  damping: 0.935,
  entityDamping: 0.985,
  maxBodySpeed: 1.15,
  maxEntitySpeed: 0.34,
  boundaryRadius: 36,
  entityBoundaryRadius: 26,
  pairAttractionStrength: 0.52,
  pairRepulsionDistance: 5.8,
  pairRepulsionStrength: 2.4,
  pairMaxDistance: 20,
  bridgeRestLength: 8.5,
  bridgeStiffness: 0.048,
  whiteHoleImpulse: 7.4,
  whiteHoleSwirl: 2.8,
  blackHoleGravity: 14.5,
  blackHoleSwirl: 4.2,
  entityMutualGravity: 1.6,
  entityMinSeparation: 20,
  entityOrbitalDrift: 0.018,
};

export interface PhysicsCompositionDelta {
  id: string;
  position: [number, number, number];
  velocity: [number, number, number];
  distortion: number;
  lifecycleState?: LifecycleState;
  transformProgress?: number;
}

export interface PhysicsEntityDelta {
  id: string;
  position: [number, number, number];
  velocity: [number, number, number];
}

export interface PhysicsTickPayload {
  tick: number;
  dt: number;
  compositions: PhysicsCompositionDelta[];
  entities: PhysicsEntityDelta[];
}

export interface LifecycleTransitionEvent {
  bodyId: string;
  from: LifecycleState;
  to: LifecycleState;
  reason: string;
}

export interface ConsumptionTrigger {
  bodyId: string;
  entityId: string;
  entityName: string;
  entityPosition: [number, number, number];
  position: [number, number, number];
}

export interface PhysicsStepOptions {
  nowMs?: number;
  allowConsumption?: boolean;
  lifecycleThresholds?: LifecycleThresholds;
}

export interface PhysicsStepResult {
  bodies: PhysicsBody[];
  entities: CelestialEntity[];
  lifecycleEvents: LifecycleTransitionEvent[];
  consumptions: ConsumptionTrigger[];
}

export const DEFAULT_CELESTIAL_ENTITIES: CelestialEntity[] = [
  {
    id: 'entity-white-aurora',
    kind: 'white_hole',
    name: 'Aurora Font',
    position: [18.5, 9.5, -13.5],
    velocity: [-0.07, 0.02, 0.04],
    mass: 18,
    influenceRadius: 21,
    eventHorizonRadius: 2.2,
    energyOutput: 0.92,
    state: 'active',
  },
  {
    id: 'entity-black-nyx',
    kind: 'black_hole',
    name: 'Nyx Singularity',
    position: [-15.5, -9.5, -11.5],
    velocity: [0.06, -0.02, -0.04],
    mass: 26,
    influenceRadius: 23,
    eventHorizonRadius: 2.8,
    energyOutput: -0.95,
    state: 'active',
  },
];

function round3(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 1000) / 1000;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function sectorKey(sx: number, sy: number, sz: number): string {
  return `${sx}:${sy}:${sz}`;
}

export function computeSectorCoords(
  pos: [number, number, number],
  sectorSize = DEFAULT_SIMULATION_CONFIG.sectorSize
): [number, number, number] {
  return [
    Math.floor(pos[0] / sectorSize),
    Math.floor(pos[1] / sectorSize),
    Math.floor(pos[2] / sectorSize),
  ];
}

/**
 * Computes one deterministic fixed-timestep advance of the celestial universe.
 * Does not mutate input arrays or objects.
 */
export function stepCelestialPhysics(
  inputBodies: readonly PhysicsBody[],
  inputEntities: readonly CelestialEntity[],
  links: readonly PhysicsLink[],
  config: SimulationConfig = DEFAULT_SIMULATION_CONFIG,
  options: PhysicsStepOptions = {}
): PhysicsStepResult {
  const dt = clamp(config.dt, 0.05, 1.5);
  const epsSq = config.softening * config.softening;
  const nowMs = options.nowMs ?? Date.now();
  const allowConsumption = options.allowConsumption ?? true;
  const thresholds = options.lifecycleThresholds ?? DEFAULT_LIFECYCLE_THRESHOLDS;

  const bodies: PhysicsBody[] = inputBodies.map((b) => ({
    ...b,
    position: [b.position[0], b.position[1], b.position[2]],
    velocity: [b.velocity[0], b.velocity[1], b.velocity[2]],
    lifecycleState: normalizeLifecycleState(b.lifecycleState),
    transformProgress: clamp(b.transformProgress ?? 0, 0, 1),
    createdAt: b.createdAt ?? nowMs - 120_000,
    updatedAt: b.updatedAt ?? nowMs - 60_000,
  }));

  const entities: CelestialEntity[] = inputEntities.map((e) => ({
    ...e,
    position: [e.position[0], e.position[1], e.position[2]],
    velocity: [e.velocity[0], e.velocity[1], e.velocity[2]],
  }));

  // Index bodies by ID and by 3D spatial sector for O(N) local neighborhood queries
  const bodyById = new Map<string, number>();
  const sectors = new Map<string, number[]>();
  const forces = new Float64Array(bodies.length * 3);
  const targetDistortions = new Float64Array(bodies.length);
  const nearestBlackDist = new Float64Array(bodies.length).fill(Infinity);
  const nearestBlackHorizon = new Float64Array(bodies.length);
  const nearestBlackIdx = new Int32Array(bodies.length).fill(-1);
  const nearestWhiteDist = new Float64Array(bodies.length).fill(Infinity);
  const nearestWhiteInfluence = new Float64Array(bodies.length);
  const lifecycleEvents: LifecycleTransitionEvent[] = [];
  const consumptions: ConsumptionTrigger[] = [];

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    bodyById.set(b.id, i);
    const [sx, sy, sz] = computeSectorCoords(b.position, config.sectorSize);
    const key = sectorKey(sx, sy, sz);
    const bucket = sectors.get(key);
    if (bucket) bucket.push(i);
    else sectors.set(key, [i]);
  }

  // 1. Pairwise sector-bucketed attraction (energy-modulated) & core anti-overlap repulsion
  const maxPairDistSq = config.pairMaxDistance * config.pairMaxDistance;
  const repDist = config.pairRepulsionDistance;

  for (let i = 0; i < bodies.length; i++) {
    const bi = bodies[i];
    if (bi.locked) continue;

    const [sx, sy, sz] = computeSectorCoords(bi.position, config.sectorSize);

    for (let dxS = -1; dxS <= 1; dxS++) {
      for (let dyS = -1; dyS <= 1; dyS++) {
        for (let dzS = -1; dzS <= 1; dzS++) {
          const bucket = sectors.get(sectorKey(sx + dxS, sy + dyS, sz + dzS));
          if (!bucket) continue;

          for (let k = 0; k < bucket.length; k++) {
            const j = bucket[k];
            if (j <= i) continue;

            const bj = bodies[j];
            const dx = bj.position[0] - bi.position[0];
            const dy = bj.position[1] - bi.position[1];
            const dz = bj.position[2] - bi.position[2];
            const distSq = dx * dx + dy * dy + dz * dz;
            if (distSq > maxPairDistSq) continue;

            const dist = Math.sqrt(distSq + 1e-6);
            // Stable fallback axis if two bodies ever share identical coordinates
            const nx = dist > 1e-3 ? dx / dist : 1;
            const ny = dist > 1e-3 ? dy / dist : 0;
            const nz = dist > 1e-3 ? dz / dist : 0;

            const bothLooseGlyphs =
              bi.kind === 'loose_glyph' && bj.kind === 'loose_glyph';
            const effectiveRepDist = bothLooseGlyphs ? 1.15 : repDist;

            let scalarForce = 0;

            if (dist < effectiveRepDist) {
              // Soft core repulsion preserves reading legibility
              const overlap = (effectiveRepDist - dist) / effectiveRepDist;
              const strength = bothLooseGlyphs
                ? config.pairRepulsionStrength * 0.28
                : config.pairRepulsionStrength;
              scalarForce -= strength * overlap * overlap;
            } else if (bothLooseGlyphs) {
              // Loose & remnant glyphs gently draw together so they can coalesce organically
              const inv = 1 / (distSq + epsSq);
              scalarForce += config.pairAttractionStrength * 0.65 * inv;
            } else {
              // Energy-modulated harmonic attraction vs subtle polarity separation
              const product = bi.energy * bj.energy;
              const gravityBias =
                bi.energy < -0.25 && bj.energy < -0.25
                  ? 1.35
                  : product > 0.08
                    ? 0.95
                    : product < -0.15
                      ? -0.35
                      : 0.28;
              const inv = 1 / (distSq + epsSq);
              scalarForce +=
                config.pairAttractionStrength *
                gravityBias *
                Math.sqrt(bi.mass * bj.mass) *
                inv;
            }

            const fx = nx * scalarForce;
            const fy = ny * scalarForce;
            const fz = nz * scalarForce;

            if (!bi.locked) {
              forces[i * 3] += fx;
              forces[i * 3 + 1] += fy;
              forces[i * 3 + 2] += fz;
            }
            if (!bj.locked) {
              forces[j * 3] -= fx;
              forces[j * 3 + 1] -= fy;
              forces[j * 3 + 2] -= fz;
            }
          }
        }
      }
    }
  }

  // 2. Celestial Bridge Spring Tethers (linked compositions move as gentle companions)
  for (let l = 0; l < links.length; l++) {
    const lnk = links[l];
    const i = bodyById.get(lnk.sourceId);
    const j = bodyById.get(lnk.targetId);
    if (i === undefined || j === undefined) continue;

    const bi = bodies[i];
    const bj = bodies[j];
    const dx = bj.position[0] - bi.position[0];
    const dy = bj.position[1] - bi.position[1];
    const dz = bj.position[2] - bi.position[2];
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz + 1e-6);
    if (dist < 1e-3) continue;

    const stretch = clamp(dist - config.bridgeRestLength, -12, 18);
    const fMag = stretch * config.bridgeStiffness;
    const fx = (dx / dist) * fMag;
    const fy = (dy / dist) * fMag;
    const fz = (dz / dist) * fMag;

    if (!bi.locked) {
      forces[i * 3] += fx;
      forces[i * 3 + 1] += fy;
      forces[i * 3 + 2] += fz;
    }
    if (!bj.locked) {
      forces[j * 3] -= fx;
      forces[j * 3 + 1] -= fy;
      forces[j * 3 + 2] -= fz;
    }
  }

  // 3. White Hole & Black Hole Field Forces on Constellations & Loose Glyphs
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.locked) continue;

    let maxAccretionDistortion = 0;
    let whiteRelief = 0;

    for (let eIdx = 0; eIdx < entities.length; eIdx++) {
      const ent = entities[eIdx];
      const dx = ent.position[0] - b.position[0];
      const dy = ent.position[1] - b.position[1];
      const dz = ent.position[2] - b.position[2];
      const distSq = dx * dx + dy * dy + dz * dz;
      const dist = Math.sqrt(distSq + 1e-6);

      if (dist > ent.influenceRadius) continue;

      const invDist = 1 / Math.max(dist, 0.25);
      const rx = dx * invDist; // unit vector pointing from body -> entity
      const ry = dy * invDist;
      const rz = dz * invDist;

      // Tangent swirl axis around celestial Y-tilted pole [0.15, 0.96, 0.22]
      let tx = ry * 0.22 - rz * 0.96;
      let ty = rz * 0.15 - rx * 0.22;
      let tz = rx * 0.96 - ry * 0.15;
      const tLen = Math.hypot(tx, ty, tz);
      if (tLen > 1e-4) {
        tx /= tLen;
        ty /= tLen;
        tz /= tLen;
      } else {
        tx = 1;
        ty = 0;
        tz = 0;
      }

      const normProx = clamp(1 - dist / ent.influenceRadius, 0, 1);

      if (ent.kind === 'white_hole') {
        if (dist < nearestWhiteDist[i]) {
          nearestWhiteDist[i] = dist;
          nearestWhiteInfluence[i] = ent.influenceRadius;
        }
        // Outward generative buoyancy + radiant orbital swirl (extra responsive for loose glyphs)
        const glyphBoost = b.kind === 'loose_glyph' ? 1.45 : 1.0;
        const energyAffinity = 1 + clamp(b.energy * 0.25, -0.2, 0.3);
        const radialPush =
          (config.whiteHoleImpulse * normProx * glyphBoost * energyAffinity) /
          (distSq * 0.35 + epsSq);
        const swirlPush =
          (config.whiteHoleSwirl * normProx * glyphBoost) /
          (dist * 0.65 + config.softening);

        // Push AWAY from white hole (-rx, -ry, -rz) + counter-clockwise orbital ring swirl
        forces[i * 3] += -rx * radialPush + tx * swirlPush;
        forces[i * 3 + 1] += -ry * radialPush + ty * swirlPush + 0.04 * normProx;
        forces[i * 3 + 2] += -rz * radialPush + tz * swirlPush;

        whiteRelief = Math.max(whiteRelief, normProx * 0.65);
      } else {
        if (dist < nearestBlackDist[i]) {
          nearestBlackDist[i] = dist;
          nearestBlackHorizon[i] = ent.eventHorizonRadius;
          nearestBlackIdx[i] = eIdx;
        }
        // Black hole: softened inward gravity + frame-dragging spiral swirl + tidal accretion distortion
        const negativeResonance = 1 + clamp(-b.energy * 0.32, -0.18, 0.38);
        const pull =
          (config.blackHoleGravity * normProx * negativeResonance) /
          (distSq * 0.42 + epsSq);
        const swirl =
          (config.blackHoleSwirl * normProx) / (dist * 0.55 + config.softening);

        // Accretion distortion smoothly intensifies inside influence zone toward event horizon
        const horizonSpan = Math.max(
          1,
          ent.influenceRadius - ent.eventHorizonRadius
        );
        const horizonProx = clamp(
          1 - (dist - ent.eventHorizonRadius) / horizonSpan,
          0,
          1
        );
        const localDistortion = clamp(
          horizonProx * horizonProx * 1.05,
          0,
          1
        );
        maxAccretionDistortion = Math.max(
          maxAccretionDistortion,
          localDistortion
        );

        const isTransforming = b.lifecycleState === 'transforming';
        const safeFloor = ent.eventHorizonRadius * 1.55;
        if (isTransforming) {
          // Stage 6 event-horizon collapse spiral: draw steadily inward toward singularity core
          const collapsePull = Math.max(pull * 1.5, 1.45);
          const collapseSwirl = swirl * (1.25 + (b.transformProgress ?? 0) * 0.8);
          forces[i * 3] += rx * collapsePull - tx * collapseSwirl;
          forces[i * 3 + 1] += ry * collapsePull - ty * collapseSwirl;
          forces[i * 3 + 2] += rz * collapsePull - tz * collapseSwirl;
        } else if (dist < safeFloor) {
          // Non-transforming brush against the photon sphere: tangential shear deflection
          const pushOut = ((safeFloor - dist) / safeFloor) * 3.4;
          forces[i * 3] += -rx * pushOut - tx * swirl * 1.45;
          forces[i * 3 + 1] += -ry * pushOut - ty * swirl * 1.45;
          forces[i * 3 + 2] += -rz * pushOut - tz * swirl * 1.45;
        } else {
          forces[i * 3] += rx * pull - tx * swirl;
          forces[i * 3 + 1] += ry * pull - ty * swirl;
          forces[i * 3 + 2] += rz * pull - tz * swirl;
        }
      }
    }

    targetDistortions[i] = clamp(maxAccretionDistortion - whiteRelief * 0.35, 0, 1);
  }

  // 4. Integrate Composition & Loose Glyph Velocities, Positions, Containment, Distortion & Lifecycles
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const prevState = normalizeLifecycleState(b.lifecycleState);

    if (b.locked) {
      b.velocity = [0, 0, 0];
      const evalLocked = evaluateLifecycleTransition(
        {
          currentState: prevState,
          transformProgress: b.transformProgress ?? 0,
          ageMs: Math.max(0, nowMs - (b.createdAt ?? nowMs)),
          idleMs: 0,
          distortion: b.distortion,
          speed: 0,
          locked: true,
          nearestBlackHoleDist: nearestBlackDist[i],
          nearestBlackHoleHorizon: nearestBlackHorizon[i],
          nearestWhiteHoleDist: nearestWhiteDist[i],
          nearestWhiteHoleInfluence: nearestWhiteInfluence[i],
          dt,
          allowConsumption: false,
        },
        thresholds
      );
      b.lifecycleState = evalLocked.nextState;
      b.transformProgress = round3(evalLocked.nextTransformProgress);
      if (evalLocked.nextState !== prevState && evalLocked.transitionReason) {
        lifecycleEvents.push({
          bodyId: b.id,
          from: prevState,
          to: evalLocked.nextState,
          reason: evalLocked.transitionReason,
        });
      }
      continue;
    }

    const invMass = 1 / Math.max(0.35, b.mass);

    // Gentle soft containment boundary so constellations stay within the navigable sky
    const radFromCenter = Math.hypot(
      b.position[0],
      b.position[1] * 1.25,
      b.position[2] + 6
    );
    let cx = 0;
    let cy = 0;
    let cz = 0;
    if (radFromCenter > config.boundaryRadius) {
      const excess = radFromCenter - config.boundaryRadius;
      const pullBack = excess * 0.065;
      cx = (-b.position[0] / radFromCenter) * pullBack;
      cy = (-b.position[1] / radFromCenter) * pullBack;
      cz = (-(b.position[2] + 6) / radFromCenter) * pullBack;
    }

    let vx = (b.velocity[0] + (forces[i * 3] * invMass + cx) * dt) * config.damping;
    let vy = (b.velocity[1] + (forces[i * 3 + 1] * invMass + cy) * dt) * config.damping;
    let vz = (b.velocity[2] + (forces[i * 3 + 2] * invMass + cz) * dt) * config.damping;

    const speed = Math.hypot(vx, vy, vz);
    if (speed > config.maxBodySpeed) {
      const scale = config.maxBodySpeed / speed;
      vx *= scale;
      vy *= scale;
      vz *= scale;
    }

    b.velocity = [round3(vx), round3(vy), round3(vz)];
    b.position = [
      round3(b.position[0] + vx * dt),
      round3(b.position[1] + vy * dt),
      round3(b.position[2] + vz * dt),
    ];

    // Smoothly approach target accretion distortion
    const nextDist =
      b.distortion + (targetDistortions[i] - b.distortion) * clamp(dt * 0.9, 0.12, 0.65);
    b.distortion = round3(clamp(nextDist, 0, 1));

    // Evaluate Stage 6 Lifecycle State Machine
    const evalRes = evaluateLifecycleTransition(
      {
        currentState: prevState,
        transformProgress: b.transformProgress ?? 0,
        ageMs: Math.max(0, nowMs - (b.createdAt ?? nowMs)),
        idleMs: Math.max(0, nowMs - (b.updatedAt ?? b.createdAt ?? nowMs)),
        distortion: b.distortion,
        speed: Math.hypot(b.velocity[0], b.velocity[1], b.velocity[2]),
        locked: false,
        nearestBlackHoleDist: nearestBlackDist[i],
        nearestBlackHoleHorizon: nearestBlackHorizon[i],
        nearestWhiteHoleDist: nearestWhiteDist[i],
        nearestWhiteHoleInfluence: nearestWhiteInfluence[i],
        dt,
        allowConsumption,
      },
      thresholds
    );

    b.lifecycleState = evalRes.nextState;
    b.transformProgress = round3(evalRes.nextTransformProgress);

    if (evalRes.nextState !== prevState && evalRes.transitionReason) {
      lifecycleEvents.push({
        bodyId: b.id,
        from: prevState,
        to: evalRes.nextState,
        reason: evalRes.transitionReason,
      });
    }

    if (evalRes.nextState === 'consumed' && prevState !== 'consumed') {
      const bh =
        nearestBlackIdx[i] >= 0
          ? entities[nearestBlackIdx[i]]
          : entities.find((e) => e.kind === 'black_hole');
      if (bh) {
        consumptions.push({
          bodyId: b.id,
          entityId: bh.id,
          entityName: bh.name,
          entityPosition: [...bh.position],
          position: [...b.position],
        });
      }
    }
  }

  // 5. Entity-to-Entity Mutual Choreography (White Hole & Black Hole slow binary dance)
  const entForces = new Float64Array(entities.length * 3);
  for (let i = 0; i < entities.length; i++) {
    const ei = entities[i];
    for (let j = i + 1; j < entities.length; j++) {
      const ej = entities[j];
      const dx = ej.position[0] - ei.position[0];
      const dy = ej.position[1] - ei.position[1];
      const dz = ej.position[2] - ei.position[2];
      const distSq = dx * dx + dy * dy + dz * dz;
      const dist = Math.sqrt(distSq + 1e-6);
      const nx = dist > 1e-3 ? dx / dist : 1;
      const ny = dist > 1e-3 ? dy / dist : 0;
      const nz = dist > 1e-3 ? dz / dist : 0;

      // Mutual attraction at distance, firm separation floor when close -> binary shear zones
      let f = 0;
      if (dist < config.entityMinSeparation) {
        const overlap =
          (config.entityMinSeparation - dist) / config.entityMinSeparation;
        f = -2.2 * overlap;
      } else {
        f = (config.entityMutualGravity * Math.sqrt(ei.mass * ej.mass)) / (distSq + 36);
      }

      // Subtle perpendicular binary swirl
      const tx = -nz * config.entityOrbitalDrift;
      const tz = nx * config.entityOrbitalDrift;

      entForces[i * 3] += nx * f + tx;
      entForces[i * 3 + 1] += ny * f;
      entForces[i * 3 + 2] += nz * f + tz;

      entForces[j * 3] -= nx * f + tx;
      entForces[j * 3 + 1] -= ny * f;
      entForces[j * 3 + 2] -= nz * f + tz;
    }

    // Soft orbital containment around universe center (0, 0, -10)
    const ox = ei.position[0];
    const oy = ei.position[1];
    const oz = ei.position[2] + 10;
    const rad = Math.hypot(ox, oy, oz);
    if (rad > config.entityBoundaryRadius) {
      const pull = (rad - config.entityBoundaryRadius) * 0.04;
      entForces[i * 3] += (-ox / rad) * pull;
      entForces[i * 3 + 1] += (-oy / rad) * pull;
      entForces[i * 3 + 2] += (-oz / rad) * pull;
    }
    // Gentle vertical leveling so entities remain framed in the scenic celestial plane
    entForces[i * 3 + 1] += -oy * 0.008;
  }

  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    const invMass = 1 / Math.max(5, e.mass * 0.25);
    let vx =
      (e.velocity[0] + entForces[i * 3] * invMass * dt) * config.entityDamping;
    let vy =
      (e.velocity[1] + entForces[i * 3 + 1] * invMass * dt) *
      config.entityDamping;
    let vz =
      (e.velocity[2] + entForces[i * 3 + 2] * invMass * dt) *
      config.entityDamping;

    const spd = Math.hypot(vx, vy, vz);
    if (spd > config.maxEntitySpeed) {
      const s = config.maxEntitySpeed / spd;
      vx *= s;
      vy *= s;
      vz *= s;
    }

    e.velocity = [round3(vx), round3(vy), round3(vz)];
    e.position = [
      round3(e.position[0] + vx * dt),
      round3(e.position[1] + vy * dt),
      round3(e.position[2] + vz * dt),
    ];
  }

  return { bodies, entities, lifecycleEvents, consumptions };
}
