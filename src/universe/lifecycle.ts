/**
 * Constellation Lifecycle State Machine (Stage 6)
 *
 * Pure, isomorphic module (zero Three.js, zero React, zero DB).
 * Lifecycles emerge strictly from physical history and environmental forces:
 *
 *   [forming] ──► [active] ◄──► [stable] ──► [dormant]
 *                    │              │            │
 *                    ▼              ▼            │
 *                [unstable] ◄───────┴────────────┘
 *                    │
 *                    ▼
 *              [transforming] ──► [consumed] (preserved in universe_events archive)
 */

export type LifecycleState =
  | 'forming'
  | 'active'
  | 'stable'
  | 'dormant'
  | 'unstable'
  | 'transforming'
  | 'consumed';

export const LIFECYCLE_STATES: readonly LifecycleState[] = [
  'forming',
  'active',
  'stable',
  'dormant',
  'unstable',
  'transforming',
  'consumed',
] as const;

export interface LifecycleMeta {
  state: LifecycleState;
  label: string;
  description: string;
  swatchHex: string;
  starBrightness: number;
  lineOpacityMul: number;
  pulseSpeed: number;
}

export const LIFECYCLE_META: Record<LifecycleState, LifecycleMeta> = {
  forming: {
    state: 'forming',
    label: 'Forming',
    description: 'Freshly ignited starlight settling into the celestial field.',
    swatchHex: '#a8d1ff',
    starBrightness: 1.18,
    lineOpacityMul: 1.05,
    pulseSpeed: 1.45,
  },
  active: {
    state: 'active',
    label: 'Active',
    description: 'Drifting through open currents in clear luminous balance.',
    swatchHex: '#7da8e6',
    starBrightness: 1.05,
    lineOpacityMul: 1.0,
    pulseSpeed: 1.0,
  },
  stable: {
    state: 'stable',
    label: 'Stable',
    description: 'Held in calm orbital equilibrium across deep space.',
    swatchHex: '#9bb4d8',
    starBrightness: 0.96,
    lineOpacityMul: 0.94,
    pulseSpeed: 0.72,
  },
  dormant: {
    state: 'dormant',
    label: 'Dormant',
    description:
      'Resting as a hushed landmark until touched by a visitor or passing singularity.',
    swatchHex: '#6c7c99',
    starBrightness: 0.7,
    lineOpacityMul: 0.64,
    pulseSpeed: 0.36,
  },
  unstable: {
    state: 'unstable',
    label: 'Unstable',
    description:
      'Caught in strong tidal shear; starlight bridges are stretching under gravity.',
    swatchHex: '#c4a6f2',
    starBrightness: 1.14,
    lineOpacityMul: 1.12,
    pulseSpeed: 2.1,
  },
  transforming: {
    state: 'transforming',
    label: 'Transforming',
    description:
      'Spiraling across an event horizon; move away to rescue or witness its release.',
    swatchHex: '#e3b5ff',
    starBrightness: 1.38,
    lineOpacityMul: 1.24,
    pulseSpeed: 3.4,
  },
  consumed: {
    state: 'consumed',
    label: 'Consumed',
    description:
      'Absorbed by a singularity and preserved permanently in the Universe Archive.',
    swatchHex: '#8d78b8',
    starBrightness: 0.4,
    lineOpacityMul: 0.3,
    pulseSpeed: 0.2,
  },
};

export function normalizeLifecycleState(raw?: string | null): LifecycleState {
  if (!raw) return 'stable';
  const lower = raw.toLowerCase();
  if ((LIFECYCLE_STATES as readonly string[]).includes(lower)) {
    return lower as LifecycleState;
  }
  return 'stable';
}

export function getLifecycleMeta(state?: string | null): LifecycleMeta {
  return LIFECYCLE_META[normalizeLifecycleState(state)];
}

export interface LifecycleThresholds {
  formingDurationMs: number;
  stableDurationMs: number;
  dormantIdleMs: number;
  unstableDistortion: number;
  recoverDistortion: number;
  transformDistortion: number;
  transformHorizonFactor: number;
  escapeHorizonFactor: number;
  /** Progress per simulated second while transforming (1.0 -> consumed) */
  transformRatePerSec: number;
  /** Minimum idle gap before offline catch-up runs */
  catchUpMinGapMs: number;
  /** Real milliseconds represented by 1 offline catch-up step */
  catchUpStepIntervalMs: number;
  /** Hard upper bound on offline catch-up steps per wake */
  maxCatchUpSteps: number;
}

export const DEFAULT_LIFECYCLE_THRESHOLDS: LifecycleThresholds = {
  formingDurationMs: 18_000,
  stableDurationMs: 90_000,
  dormantIdleMs: 10 * 60_000,
  unstableDistortion: 0.42,
  recoverDistortion: 0.24,
  transformDistortion: 0.72,
  transformHorizonFactor: 1.75,
  escapeHorizonFactor: 2.35,
  transformRatePerSec: 0.24, // ~4.2 simulated seconds (~8 ticks @ dt=0.5) to complete collapse
  catchUpMinGapMs: 10_000,
  catchUpStepIntervalMs: 30_000,
  maxCatchUpSteps: 60,
};

export interface LifecycleEvalInput {
  currentState: LifecycleState;
  transformProgress: number;
  ageMs: number;
  idleMs: number;
  distortion: number;
  speed: number;
  locked: boolean;
  nearestBlackHoleDist: number;
  nearestBlackHoleHorizon: number;
  nearestWhiteHoleDist: number;
  nearestWhiteHoleInfluence: number;
  dt: number;
  allowConsumption?: boolean;
}

export interface LifecycleEvalResult {
  nextState: LifecycleState;
  nextTransformProgress: number;
  transitionReason: string | null;
}

/**
 * Pure state-machine transition evaluator driven by time, motion, and
 * proximity to singularities. Never punishes compositions for low popularity.
 */
export function evaluateLifecycleTransition(
  input: LifecycleEvalInput,
  thresholds: LifecycleThresholds = DEFAULT_LIFECYCLE_THRESHOLDS
): LifecycleEvalResult {
  const {
    currentState,
    transformProgress,
    ageMs,
    idleMs,
    distortion,
    speed,
    locked,
    nearestBlackHoleDist,
    nearestBlackHoleHorizon,
    nearestWhiteHoleDist,
    nearestWhiteHoleInfluence,
    dt,
    allowConsumption = true,
  } = input;

  if (currentState === 'consumed') {
    return {
      nextState: 'consumed',
      nextTransformProgress: 1,
      transitionReason: null,
    };
  }

  // Locked constellations (currently being moved/edited by a visitor) cannot collapse or go dormant
  if (locked) {
    if (currentState === 'dormant' || currentState === 'transforming') {
      return {
        nextState: 'active',
        nextTransformProgress: 0,
        transitionReason: 'visitor_interaction',
      };
    }
    return {
      nextState: currentState,
      nextTransformProgress: Math.max(0, transformProgress - dt * 0.25),
      transitionReason: null,
    };
  }

  const inTransformHorizon =
    nearestBlackHoleHorizon > 0 &&
    nearestBlackHoleDist <=
      nearestBlackHoleHorizon * thresholds.transformHorizonFactor;
  const escapedHorizon =
    nearestBlackHoleHorizon <= 0 ||
    nearestBlackHoleDist >
      nearestBlackHoleHorizon * thresholds.escapeHorizonFactor;
  const nearWhiteHole =
    nearestWhiteHoleInfluence > 0 &&
    nearestWhiteHoleDist <= nearestWhiteHoleInfluence * 0.85;

  // 1. Active transformation across an event horizon
  if (currentState === 'transforming') {
    if (escapedHorizon && distortion < thresholds.transformDistortion * 0.85) {
      return {
        nextState: 'unstable',
        nextTransformProgress: Math.max(0, transformProgress - dt * 0.3),
        transitionReason: 'escaped_horizon',
      };
    }
    const nextProg = Math.min(
      1,
      transformProgress + dt * thresholds.transformRatePerSec
    );
    if (nextProg >= 1 && allowConsumption) {
      return {
        nextState: 'consumed',
        nextTransformProgress: 1,
        transitionReason: 'event_horizon_consumption',
      };
    }
    return {
      nextState: 'transforming',
      nextTransformProgress: Math.min(allowConsumption ? 1 : 0.92, nextProg),
      transitionReason: null,
    };
  }

  // 2. Enter transforming when deep inside a Black Hole's tidal horizon
  if (
    inTransformHorizon &&
    distortion >= thresholds.transformDistortion &&
    allowConsumption
  ) {
    return {
      nextState: 'transforming',
      nextTransformProgress: Math.max(0.08, transformProgress),
      transitionReason: 'entered_event_horizon',
    };
  }

  // 3. Enter unstable under heavy Black Hole accretion distortion
  if (distortion >= thresholds.unstableDistortion) {
    return {
      nextState: 'unstable',
      nextTransformProgress: Math.max(0, transformProgress - dt * 0.2),
      transitionReason:
        currentState !== 'unstable' ? 'tidal_instability' : null,
    };
  }

  // 4. Recover from unstable once tidal stress subsides
  if (currentState === 'unstable') {
    if (distortion < thresholds.recoverDistortion) {
      return {
        nextState: 'active',
        nextTransformProgress: 0,
        transitionReason: 'tidal_recovery',
      };
    }
    return {
      nextState: 'unstable',
      nextTransformProgress: Math.max(0, transformProgress - dt * 0.15),
      transitionReason: null,
    };
  }

  // 5. Forming -> Active once birth glow settles
  if (currentState === 'forming') {
    if (ageMs >= thresholds.formingDurationMs) {
      return {
        nextState: 'active',
        nextTransformProgress: 0,
        transitionReason: 'formation_complete',
      };
    }
    return {
      nextState: 'forming',
      nextTransformProgress: 0,
      transitionReason: null,
    };
  }

  // 6. Dormant awakens gently if brushed by a White Hole or nudged into drift
  if (currentState === 'dormant') {
    if (nearWhiteHole || speed > 0.22 || idleMs < thresholds.dormantIdleMs * 0.5) {
      return {
        nextState: 'active',
        nextTransformProgress: 0,
        transitionReason: nearWhiteHole
          ? 'white_hole_awakening'
          : 'orbital_awakening',
      };
    }
    return {
      nextState: 'dormant',
      nextTransformProgress: 0,
      transitionReason: null,
    };
  }

  // 7. Active -> Stable -> Dormant natural calm maturation
  if (currentState === 'active') {
    if (
      ageMs >= thresholds.stableDurationMs &&
      idleMs >= thresholds.stableDurationMs * 0.5 &&
      distortion < 0.28 &&
      speed < 0.35
    ) {
      return {
        nextState: 'stable',
        nextTransformProgress: 0,
        transitionReason: 'orbital_equilibrium',
      };
    }
    return {
      nextState: 'active',
      nextTransformProgress: 0,
      transitionReason: null,
    };
  }

  // currentState === 'stable'
  if (
    idleMs >= thresholds.dormantIdleMs &&
    distortion < 0.15 &&
    speed < 0.12 &&
    !nearWhiteHole
  ) {
    return {
      nextState: 'dormant',
      nextTransformProgress: 0,
      transitionReason: 'serene_dormancy',
    };
  }

  if (nearWhiteHole && speed > 0.35) {
    return {
      nextState: 'active',
      nextTransformProgress: 0,
      transitionReason: 'white_hole_energized',
    };
  }

  return {
    nextState: 'stable',
    nextTransformProgress: 0,
    transitionReason: null,
  };
}

/**
 * Computes how many deterministic offline catch-up steps should run when the
 * universe wakes after an unattended idle interval.
 */
export function computeOfflineCatchUpSteps(
  lastSimulatedAtMs: number,
  nowMs: number,
  thresholds: LifecycleThresholds = DEFAULT_LIFECYCLE_THRESHOLDS
): number {
  if (!Number.isFinite(lastSimulatedAtMs) || !Number.isFinite(nowMs)) return 0;
  const elapsed = nowMs - lastSimulatedAtMs;
  if (elapsed < thresholds.catchUpMinGapMs) return 0;
  const rawSteps = Math.floor(elapsed / thresholds.catchUpStepIntervalMs);
  return Math.max(1, Math.min(thresholds.maxCatchUpSteps, rawSteps));
}

export interface RemnantDescriptor {
  char: string;
  title: string;
  position: [number, number, number];
  velocity: [number, number, number];
  accent: 'celestial' | 'ice' | 'violet' | 'amber';
  authorNote: string;
}

/**
 * Derives 1–2 transformed remnant loose glyphs released when a constellation
 * is consumed by a Black Hole. Already-remnant glyphs dissolve peacefully into
 * pure starlight without cascading infinitely.
 */
export function deriveRemnantDescriptors(
  source: {
    title: string;
    text: string;
    kind: 'constellation' | 'loose_glyph';
    isRemnant?: boolean;
  },
  blackHole: {
    name: string;
    position: [number, number, number];
    eventHorizonRadius: number;
  },
  whiteHole?: {
    name: string;
    position: [number, number, number];
    eventHorizonRadius: number;
  } | null
): RemnantDescriptor[] {
  if (source.isRemnant) {
    return [];
  }

  const letters = source.text.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (letters.length === 0) return [];

  // Choose up to 2 distinct representative glyphs for multi-letter constellations, 1 for single glyphs
  const picked: string[] = [letters[0]];
  if (source.kind !== 'loose_glyph' && letters.length > 2) {
    const last = letters[letters.length - 1];
    const mid = letters[Math.floor(letters.length / 2)];
    if (last !== picked[0]) picked.push(last);
    else if (mid !== picked[0]) picked.push(mid);
  }

  const accents: Array<'celestial' | 'ice' | 'violet' | 'amber'> = [
    'violet',
    'ice',
  ];

  return picked.map((ch, idx) => {
    // First remnant emerges along the Black Hole's polar jet; second (if any) re-emerges near the White Hole
    const useWhiteHole = idx === 1 && Boolean(whiteHole);
    const origin = useWhiteHole ? whiteHole! : blackHole;
    const offsetRadius = origin.eventHorizonRadius * 2.35 + 1.2;
    const polarSign = idx % 2 === 0 ? 1 : -1;
    const angle = (ch.charCodeAt(0) * 1.13 + idx * 2.1) % (Math.PI * 2);

    const dx = Math.cos(angle) * offsetRadius * 0.65;
    const dy = polarSign * offsetRadius * 0.85;
    const dz = Math.sin(angle) * offsetRadius * 0.65;

    return {
      char: ch,
      title: `Remnant · ${ch}`,
      position: [
        Number((origin.position[0] + dx).toFixed(2)),
        Number((origin.position[1] + dy).toFixed(2)),
        Number((origin.position[2] + dz).toFixed(2)),
      ],
      velocity: [
        Number((Math.cos(angle) * 0.24).toFixed(3)),
        Number((polarSign * 0.28).toFixed(3)),
        Number((Math.sin(angle) * 0.24).toFixed(3)),
      ],
      accent: useWhiteHole ? 'amber' : accents[idx % accents.length],
      authorNote: useWhiteHole
        ? `Remnant glyph re-emitted at ${origin.name} from "${source.title}".`
        : `Remnant glyph released from "${source.title}" at ${blackHole.name}'s horizon.`,
    };
  });
}
