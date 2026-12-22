/**
 * Authoritative Server-Side Celestial Physics & Lifecycle Engine (Stages 5–6)
 *
 * Runs decoupled fixed-timestep physics & lifecycle ticks on the server,
 * executes offline catch-up when waking from idle periods, performs atomic
 * event-horizon consumption rituals with remnant spawning, broadcasts compact
 * delta updates to all connected WebSocket browsers, and periodically flushes
 * evolved state to Cloud SQL inside a single retryable transaction.
 */
import { eq } from 'drizzle-orm';
import { db, isTransientDbError, withDbRetry } from '../db/index.ts';
import { celestialEntities, compositions, worlds } from '../db/schema.ts';
import {
  ASTRONYMIC_WORLD_ID,
  executeConsumptionRitual,
  executeRemnantCoalescence,
  listUniverseState,
  type SharedCompositionDto,
  type SharedLinkDto,
} from '../db/universeStore.ts';
import {
  DEFAULT_SIMULATION_CONFIG,
  computeSectorCoords,
  stepCelestialPhysics,
  type CelestialEntity,
  type ConsumptionTrigger,
  type PhysicsBody,
  type PhysicsLink,
  type PhysicsTickPayload,
  type SimulationConfig,
} from '../universe/celestialPhysics.ts';
import {
  computeOfflineCatchUpSteps,
  normalizeLifecycleState,
  type LifecycleState,
} from '../universe/lifecycle.ts';
import {
  detectCoalesceCandidates,
  type CoalesceCandidate,
} from '../universe/emergentField.ts';

interface ManagedBody extends PhysicsBody {
  title: string;
  text: string;
  cluster: 'navigator' | 'lore' | 'ciphers' | 'personal';
  accent: 'celestial' | 'ice' | 'violet' | 'amber';
  lifecycleState: LifecycleState;
  transformProgress: number;
  createdAt: number;
  updatedAt: number;
  isRemnant: boolean;
  lockExpiresAt: number | null;
}

const TICK_INTERVAL_MS = 800; // 1.25 Hz authoritative server tick
const PERSIST_EVERY_TICKS = 5; // Flush evolved state to Cloud SQL ~every 4s
const MIN_LIVING_BASELINE = 4; // Always keep at least 4 living constellations in the sky

export class UniversePhysicsEngine {
  private readonly worldId: string;
  private readonly config: SimulationConfig;
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private tickCount = 0;
  private ticksSincePersist = 0;
  private isPersisting = false;
  private persistFailureCount = 0;
  private persistBackoffUntil = 0;
  private timer: NodeJS.Timeout | null = null;

  private bodies = new Map<string, ManagedBody>();
  private entities = new Map<string, CelestialEntity>();
  private links = new Map<string, PhysicsLink>();
  private dirtyBodyIds = new Set<string>();
  private dirtyEntities = false;
  private inFlightConsumptions = new Set<string>();
  private inFlightCoalesce = new Set<string>();
  private coalesceProximityTicks = new Map<string, number>();
  private lastCatchUpSteps = 0;

  constructor(
    worldId = ASTRONYMIC_WORLD_ID,
    config: SimulationConfig = DEFAULT_SIMULATION_CONFIG
  ) {
    this.worldId = worldId;
    this.config = config;
  }

  public getLastCatchUpSteps(): number {
    return this.lastCatchUpSteps;
  }

  public async ensureInitialized(preloadedState?: {
    compositions: SharedCompositionDto[];
    links: SharedLinkDto[];
    celestialEntities: CelestialEntity[];
    simTick: number;
    lastSimulatedAt: number;
  }): Promise<void> {
    if (this.initialized) return;
    if (preloadedState && !this.initPromise) {
      this.hydrateFromState(preloadedState);
      return;
    }
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const state = await listUniverseState(this.worldId);
        this.hydrateFromState(state);
      })().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  private hydrateFromState(state: {
    compositions: SharedCompositionDto[];
    links: SharedLinkDto[];
    celestialEntities: CelestialEntity[];
    simTick: number;
    lastSimulatedAt: number;
  }): void {
    this.tickCount = state.simTick;

    this.bodies.clear();
    for (const comp of state.compositions) {
      this.bodies.set(comp.id, this.dtoToBody(comp));
    }

    this.entities.clear();
    for (const ent of state.celestialEntities) {
      this.entities.set(ent.id, {
        ...ent,
        position: [...ent.position],
        velocity: [...ent.velocity],
      });
    }

    this.links.clear();
    for (const lnk of state.links) {
      this.links.set(lnk.id, {
        sourceId: lnk.sourceId,
        targetId: lnk.targetId,
      });
    }

    // Run deterministic offline catch-up so the universe continues evolving while unattended
    const nowMs = Date.now();
    const catchUpSteps = computeOfflineCatchUpSteps(
      state.lastSimulatedAt,
      nowMs
    );
    this.lastCatchUpSteps = catchUpSteps;

    if (catchUpSteps > 0 && this.bodies.size > 0) {
      for (let s = 0; s < catchUpSteps; s++) {
        // Evolve orbits, instability, and dormancy smoothly without silently erasing works while nobody is watching
        this.stepOnceInternal(nowMs, false);
      }
      // Schedule a clean single-transaction flush of the caught-up state
      void this.persistDirtyState();
    }

    this.initialized = true;
  }

  private dtoToBody(comp: SharedCompositionDto): ManagedBody {
    const now = Date.now();
    const lockExp = comp.editLockExpiresAt ?? null;
    const locked = Boolean(comp.editLockVisitorId && lockExp && lockExp > now);
    const prev = this.bodies.get(comp.id);
    const lifecycleState = normalizeLifecycleState(comp.lifecycleState);
    return {
      id: comp.id,
      kind: comp.kind,
      title: comp.title,
      text: comp.text,
      cluster: comp.cluster,
      accent: comp.accent,
      position: [...comp.position],
      velocity: [...comp.velocity],
      mass: comp.mass,
      energy: comp.energy,
      distortion: comp.distortion,
      lifecycleState,
      transformProgress:
        lifecycleState === 'transforming' ? (prev?.transformProgress ?? 0.1) : 0,
      createdAt: comp.createdAt,
      updatedAt: comp.updatedAt,
      isRemnant: Boolean(
        comp.authorNote && comp.authorNote.startsWith('Remnant glyph')
      ),
      locked,
      lockExpiresAt: locked ? lockExp : null,
    };
  }

  public syncComposition(comp: SharedCompositionDto): void {
    if (!this.initialized) return;
    this.bodies.set(comp.id, this.dtoToBody(comp));
    this.dirtyBodyIds.delete(comp.id);
    this.inFlightConsumptions.delete(comp.id);
  }

  public removeComposition(id: string): void {
    if (!this.initialized) return;
    this.bodies.delete(id);
    this.dirtyBodyIds.delete(id);
    this.inFlightConsumptions.delete(id);
    for (const [linkId, lnk] of this.links.entries()) {
      if (lnk.sourceId === id || lnk.targetId === id) {
        this.links.delete(linkId);
      }
    }
  }

  public syncLinkCreated(link: SharedLinkDto): void {
    if (!this.initialized) return;
    this.links.set(link.id, {
      sourceId: link.sourceId,
      targetId: link.targetId,
    });
  }

  public syncLinkDeleted(linkId: string): void {
    if (!this.initialized) return;
    this.links.delete(linkId);
  }

  /**
   * Overlays freshest in-memory authoritative physics positions, velocities,
   * distortions, and lifecycle states onto a freshly loaded database snapshot.
   */
  public overlayLiveState<
    T extends {
      compositions: SharedCompositionDto[];
      links: SharedLinkDto[];
      celestialEntities: CelestialEntity[];
      simTick: number;
    },
  >(state: T): T {
    if (!this.initialized) return state;

    const compositionsOut = state.compositions.map((c) => {
      const live = this.bodies.get(c.id);
      if (!live) return c;
      return {
        ...c,
        position: [...live.position] as [number, number, number],
        velocity: [...live.velocity] as [number, number, number],
        distortion: live.distortion,
        lifecycleState: live.lifecycleState,
      };
    });

    const entitiesOut = state.celestialEntities.map((e) => {
      const live = this.entities.get(e.id);
      if (!live) return e;
      return {
        ...e,
        position: [...live.position] as [number, number, number],
        velocity: [...live.velocity] as [number, number, number],
      };
    });

    return {
      ...state,
      compositions: compositionsOut,
      links: state.links,
      celestialEntities: entitiesOut,
      simTick: Math.max(state.simTick, this.tickCount),
    };
  }

  private stepOnceInternal(
    nowMs: number,
    allowConsumption: boolean
  ): { delta: PhysicsTickPayload; consumptions: ConsumptionTrigger[] } {
    const bodyList: PhysicsBody[] = [];

    for (const b of this.bodies.values()) {
      if (b.locked && b.lockExpiresAt && b.lockExpiresAt <= nowMs) {
        b.locked = false;
        b.lockExpiresAt = null;
      }
      bodyList.push(b);
    }

    const entityList = Array.from(this.entities.values());
    const linkList = Array.from(this.links.values());
    const canConsumeNow =
      allowConsumption && this.bodies.size > MIN_LIVING_BASELINE;

    const next = stepCelestialPhysics(
      bodyList,
      entityList,
      linkList,
      this.config,
      {
        nowMs,
        allowConsumption: canConsumeNow,
      }
    );
    this.tickCount += 1;
    this.ticksSincePersist += 1;

    const compDeltas: PhysicsTickPayload['compositions'] = [];
    for (const nextBody of next.bodies) {
      const prev = this.bodies.get(nextBody.id);
      if (!prev) continue;

      const nextLifecycle = normalizeLifecycleState(nextBody.lifecycleState);
      const nextProg = nextBody.transformProgress ?? 0;

      const changed =
        Math.abs(prev.position[0] - nextBody.position[0]) > 0.002 ||
        Math.abs(prev.position[1] - nextBody.position[1]) > 0.002 ||
        Math.abs(prev.position[2] - nextBody.position[2]) > 0.002 ||
        Math.abs(prev.distortion - nextBody.distortion) > 0.004 ||
        prev.lifecycleState !== nextLifecycle ||
        Math.abs(prev.transformProgress - nextProg) > 0.01;

      prev.position = nextBody.position;
      prev.velocity = nextBody.velocity;
      prev.distortion = nextBody.distortion;
      prev.lifecycleState = nextLifecycle;
      prev.transformProgress = nextProg;

      if (changed && !prev.locked) {
        this.dirtyBodyIds.add(prev.id);
        compDeltas.push({
          id: prev.id,
          position: prev.position,
          velocity: prev.velocity,
          distortion: prev.distortion,
          lifecycleState: prev.lifecycleState,
          transformProgress: prev.transformProgress,
        });
      }
    }

    const entityDeltas: PhysicsTickPayload['entities'] = [];
    for (const nextEnt of next.entities) {
      const prevEnt = this.entities.get(nextEnt.id);
      if (!prevEnt) continue;
      prevEnt.position = nextEnt.position;
      prevEnt.velocity = nextEnt.velocity;
      this.dirtyEntities = true;
      entityDeltas.push({
        id: prevEnt.id,
        position: prevEnt.position,
        velocity: prevEnt.velocity,
      });
    }

    return {
      delta: {
        tick: this.tickCount,
        dt: this.config.dt,
        compositions: compDeltas,
        entities: entityDeltas,
      },
      consumptions: next.consumptions,
    };
  }

  public stepOnce(): PhysicsTickPayload {
    return this.stepOnceInternal(Date.now(), true).delta;
  }

  private async processConsumptions(
    consumptions: ConsumptionTrigger[],
    broadcast: (payload: Record<string, unknown>) => void
  ): Promise<void> {
    const whiteHole = Array.from(this.entities.values()).find(
      (e) => e.kind === 'white_hole'
    );

    for (const trigger of consumptions) {
      if (this.inFlightConsumptions.has(trigger.bodyId)) continue;
      if (this.bodies.size <= MIN_LIVING_BASELINE) break;

      this.inFlightConsumptions.add(trigger.bodyId);
      const bh = this.entities.get(trigger.entityId);

      try {
        const result = await executeConsumptionRitual({
          compositionId: trigger.bodyId,
          entityId: trigger.entityId,
          entityName: trigger.entityName,
          entityPosition: trigger.entityPosition,
          eventHorizonRadius: bh?.eventHorizonRadius ?? 2.8,
          whiteHole: whiteHole
            ? {
                name: whiteHole.name,
                position: [...whiteHole.position],
                eventHorizonRadius: whiteHole.eventHorizonRadius,
              }
            : null,
          worldId: this.worldId,
        });

        if (!result) continue;

        // Remove consumed constellation and its severed bridges from active physics
        this.removeComposition(result.consumedId);
        for (const linkId of result.removedLinkIds) {
          this.links.delete(linkId);
        }

        // Register spawned remnants into live physics immediately
        for (const rem of result.remnants) {
          this.bodies.set(rem.id, this.dtoToBody(rem));
        }

        broadcast({
          type: 'composition:consumed',
          consumedId: result.consumedId,
          title: result.title,
          position: result.position,
          entityId: result.entityId,
          entityName: result.entityName,
          entityPosition: result.entityPosition,
          remnants: result.remnants,
          removedLinkIds: result.removedLinkIds,
        });
      } finally {
        this.inFlightConsumptions.delete(trigger.bodyId);
      }
    }
  }

  private evaluateSpontaneousCoalescence(
    broadcast: (payload: Record<string, unknown>) => void
  ): void {
    if (this.bodies.size < 2) return;

    const candidates = detectCoalesceCandidates(
      Array.from(this.bodies.values()),
      Array.from(this.entities.values()),
      undefined,
      2
    );
    const activeKeys = new Set(candidates.map((c) => c.pairKey));

    for (const key of this.coalesceProximityTicks.keys()) {
      if (!activeKeys.has(key)) {
        this.coalesceProximityTicks.delete(key);
      }
    }

    for (const cand of candidates) {
      if (this.inFlightCoalesce.has(cand.pairKey)) continue;
      if (
        this.inFlightConsumptions.has(cand.glyphIds[0]) ||
        this.inFlightConsumptions.has(cand.glyphIds[1])
      ) {
        continue;
      }
      const nextCount = (this.coalesceProximityTicks.get(cand.pairKey) ?? 0) + 1;
      this.coalesceProximityTicks.set(cand.pairKey, nextCount);

      // Require 4 calm ticks (~3.2s) in proximity so glyphs drift visibly before uniting
      if (nextCount >= 4) {
        this.coalesceProximityTicks.delete(cand.pairKey);
        void this.processCoalescence(cand, broadcast);
      }
    }
  }

  private async processCoalescence(
    candidate: CoalesceCandidate,
    broadcast: (payload: Record<string, unknown>) => void
  ): Promise<void> {
    if (this.inFlightCoalesce.has(candidate.pairKey)) return;
    this.inFlightCoalesce.add(candidate.pairKey);

    try {
      const result = await executeRemnantCoalescence({
        glyphIds: candidate.glyphIds,
        midpoint: candidate.midpoint,
        combinedText: candidate.combinedText,
        title: candidate.title,
        cluster: candidate.cluster,
        accent: candidate.accent,
        sourceLetters: candidate.sourceLetters,
        worldId: this.worldId,
      });

      if (!result) return;

      this.removeComposition(result.mergedIds[0]);
      this.removeComposition(result.mergedIds[1]);
      for (const linkId of result.removedLinkIds) {
        this.links.delete(linkId);
      }
      this.bodies.set(
        result.composition.id,
        this.dtoToBody(result.composition)
      );

      broadcast({
        type: 'composition:coalesced',
        mergedIds: result.mergedIds,
        composition: result.composition,
        midpoint: result.midpoint,
        removedLinkIds: result.removedLinkIds,
      });
    } finally {
      this.inFlightCoalesce.delete(candidate.pairKey);
    }
  }

  private async persistDirtyState(): Promise<void> {
    if (this.isPersisting) return;
    if (Date.now() < this.persistBackoffUntil) return;
    if (this.dirtyBodyIds.size === 0 && !this.dirtyEntities) return;

    this.isPersisting = true;
    const bodyIdsToSave = Array.from(this.dirtyBodyIds);
    this.dirtyBodyIds.clear();
    const saveEntities = this.dirtyEntities;
    this.dirtyEntities = false;

    const bodySnapshots: Array<{
      id: string;
      pos: [number, number, number];
      vel: [number, number, number];
      sector: [number, number, number];
      distortion: number;
      lifecycleState: LifecycleState;
    }> = [];
    for (const id of bodyIdsToSave) {
      const b = this.bodies.get(id);
      if (!b || b.locked || b.lifecycleState === 'consumed') continue;
      bodySnapshots.push({
        id,
        pos: [...b.position],
        vel: [...b.velocity],
        sector: computeSectorCoords(b.position, this.config.sectorSize),
        distortion: b.distortion,
        lifecycleState: b.lifecycleState,
      });
    }

    const entitySnapshots = saveEntities
      ? Array.from(this.entities.values()).map((ent) => ({
          id: ent.id,
          pos: [...ent.position] as [number, number, number],
          vel: [...ent.velocity] as [number, number, number],
        }))
      : [];

    const tickToPersist = this.tickCount;

    try {
      await withDbRetry(
        async () => {
          await db.transaction(async (tx) => {
            for (const b of bodySnapshots) {
              await tx
                .update(compositions)
                .set({
                  posX: b.pos[0],
                  posY: b.pos[1],
                  posZ: b.pos[2],
                  velX: b.vel[0],
                  velY: b.vel[1],
                  velZ: b.vel[2],
                  sectorX: b.sector[0],
                  sectorY: b.sector[1],
                  sectorZ: b.sector[2],
                  distortion: b.distortion,
                  lifecycleState: b.lifecycleState,
                })
                .where(eq(compositions.id, b.id));
            }

            for (const ent of entitySnapshots) {
              await tx
                .update(celestialEntities)
                .set({
                  posX: ent.pos[0],
                  posY: ent.pos[1],
                  posZ: ent.pos[2],
                  velX: ent.vel[0],
                  velY: ent.vel[1],
                  velZ: ent.vel[2],
                })
                .where(eq(celestialEntities.id, ent.id));
            }

            await tx
              .update(worlds)
              .set({
                simTick: tickToPersist,
                lastSimulatedAt: new Date(),
              })
              .where(eq(worlds.id, this.worldId));
          });
        },
        { attempts: 3, baseDelayMs: 350 }
      );
      this.persistFailureCount = 0;
      this.persistBackoffUntil = 0;
    } catch (err) {
      for (const id of bodyIdsToSave) {
        if (this.bodies.has(id)) {
          this.dirtyBodyIds.add(id);
        }
      }
      if (saveEntities) {
        this.dirtyEntities = true;
      }
      this.persistFailureCount += 1;
      const backoffMs = Math.min(
        30_000,
        2_000 * Math.pow(2, Math.min(this.persistFailureCount - 1, 4))
      );
      this.persistBackoffUntil = Date.now() + backoffMs;
      if (!isTransientDbError(err) || this.persistFailureCount >= 3) {
        console.error('Physics state persistence error:', err);
      }
    } finally {
      this.isPersisting = false;
    }
  }

  public start(options: {
    getClientCount: () => number;
    broadcast: (payload: Record<string, unknown>) => void;
  }): void {
    if (this.timer) return;

    this.timer = setInterval(() => {
      if (options.getClientCount() <= 0) return;

      void this.ensureInitialized()
        .then(() => {
          const { delta, consumptions } = this.stepOnceInternal(
            Date.now(),
            true
          );
          options.broadcast({
            type: 'physics:tick',
            ...delta,
          });
          if (consumptions.length > 0) {
            void this.processConsumptions(consumptions, options.broadcast);
          }
          this.evaluateSpontaneousCoalescence(options.broadcast);
          if (this.ticksSincePersist >= PERSIST_EVERY_TICKS) {
            this.ticksSincePersist = 0;
            void this.persistDirtyState();
          }
        })
        .catch((err) => {
          if (!isTransientDbError(err)) {
            console.error('Physics tick skipped:', err);
          }
        });
    }, TICK_INTERVAL_MS);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
