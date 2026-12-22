/**
 * Authoritative Server-Side Celestial Physics Loop (Stage 5)
 *
 * Runs decoupled fixed-timestep physics ticks on the server, broadcasts compact
 * delta updates to all connected WebSocket browsers, stays in sync with visitor
 * edits/locks/moves, and periodically flushes evolved state to Cloud SQL.
 */
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { celestialEntities, compositions, worlds } from '../db/schema.ts';
import {
  ASTRONYMIC_WORLD_ID,
  listUniverseState,
  type SharedCompositionDto,
  type SharedLinkDto,
} from '../db/universeStore.ts';
import {
  DEFAULT_SIMULATION_CONFIG,
  computeSectorCoords,
  stepCelestialPhysics,
  type CelestialEntity,
  type PhysicsBody,
  type PhysicsLink,
  type PhysicsTickPayload,
  type SimulationConfig,
} from '../universe/celestialPhysics.ts';

interface ManagedBody extends PhysicsBody {
  lockExpiresAt: number | null;
}

const TICK_INTERVAL_MS = 800; // 1.25 Hz authoritative server tick
const PERSIST_EVERY_TICKS = 5; // Flush evolved physics coordinates to Cloud SQL ~every 4s

export class UniversePhysicsEngine {
  private readonly worldId: string;
  private readonly config: SimulationConfig;
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private tickCount = 0;
  private ticksSincePersist = 0;
  private isPersisting = false;
  private timer: NodeJS.Timeout | null = null;

  private bodies = new Map<string, ManagedBody>();
  private entities = new Map<string, CelestialEntity>();
  private links = new Map<string, PhysicsLink>();
  private dirtyBodyIds = new Set<string>();
  private dirtyEntities = false;

  constructor(
    worldId = ASTRONYMIC_WORLD_ID,
    config: SimulationConfig = DEFAULT_SIMULATION_CONFIG
  ) {
    this.worldId = worldId;
    this.config = config;
  }

  public async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const state = await listUniverseState(this.worldId);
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

        this.initialized = true;
      })().catch((err) => {
        this.initPromise = null;
        throw err;
      });
    }
    return this.initPromise;
  }

  private dtoToBody(comp: SharedCompositionDto): ManagedBody {
    const now = Date.now();
    const lockExp = comp.editLockExpiresAt ?? null;
    const locked = Boolean(comp.editLockVisitorId && lockExp && lockExp > now);
    return {
      id: comp.id,
      kind: comp.kind,
      position: [...comp.position],
      velocity: [...comp.velocity],
      mass: comp.mass,
      energy: comp.energy,
      distortion: comp.distortion,
      locked,
      lockExpiresAt: locked ? lockExp : null,
    };
  }

  public syncComposition(comp: SharedCompositionDto): void {
    if (!this.initialized) return;
    this.bodies.set(comp.id, this.dtoToBody(comp));
    this.dirtyBodyIds.delete(comp.id);
  }

  public removeComposition(id: string): void {
    if (!this.initialized) return;
    this.bodies.delete(id);
    this.dirtyBodyIds.delete(id);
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
   * Overlays freshest in-memory authoritative physics positions/velocities/distortions
   * onto a freshly loaded database snapshot so new visitors join with zero jump.
   */
  public overlayLiveState(state: {
    compositions: SharedCompositionDto[];
    links: SharedLinkDto[];
    celestialEntities: CelestialEntity[];
    simTick: number;
  }): {
    compositions: SharedCompositionDto[];
    links: SharedLinkDto[];
    celestialEntities: CelestialEntity[];
    simTick: number;
  } {
    if (!this.initialized) return state;

    const compositionsOut = state.compositions.map((c) => {
      const live = this.bodies.get(c.id);
      if (!live) return c;
      return {
        ...c,
        position: [...live.position] as [number, number, number],
        velocity: [...live.velocity] as [number, number, number],
        distortion: live.distortion,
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
      compositions: compositionsOut,
      links: state.links,
      celestialEntities: entitiesOut,
      simTick: Math.max(state.simTick, this.tickCount),
    };
  }

  public stepOnce(): PhysicsTickPayload {
    const now = Date.now();
    const bodyList: PhysicsBody[] = [];

    for (const b of this.bodies.values()) {
      // Automatically expire soft edit locks once their TTL elapses
      if (b.locked && b.lockExpiresAt && b.lockExpiresAt <= now) {
        b.locked = false;
        b.lockExpiresAt = null;
      }
      bodyList.push(b);
    }

    const entityList = Array.from(this.entities.values());
    const linkList = Array.from(this.links.values());

    const next = stepCelestialPhysics(
      bodyList,
      entityList,
      linkList,
      this.config
    );
    this.tickCount += 1;
    this.ticksSincePersist += 1;

    const compDeltas: PhysicsTickPayload['compositions'] = [];
    for (const nextBody of next.bodies) {
      const prev = this.bodies.get(nextBody.id);
      if (!prev) continue;

      const moved =
        Math.abs(prev.position[0] - nextBody.position[0]) > 0.002 ||
        Math.abs(prev.position[1] - nextBody.position[1]) > 0.002 ||
        Math.abs(prev.position[2] - nextBody.position[2]) > 0.002 ||
        Math.abs(prev.distortion - nextBody.distortion) > 0.004;

      prev.position = nextBody.position;
      prev.velocity = nextBody.velocity;
      prev.distortion = nextBody.distortion;

      if (moved && !prev.locked) {
        this.dirtyBodyIds.add(prev.id);
        compDeltas.push({
          id: prev.id,
          position: prev.position,
          velocity: prev.velocity,
          distortion: prev.distortion,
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
      tick: this.tickCount,
      dt: this.config.dt,
      compositions: compDeltas,
      entities: entityDeltas,
    };
  }

  private async persistDirtyState(): Promise<void> {
    if (this.isPersisting) return;
    if (this.dirtyBodyIds.size === 0 && !this.dirtyEntities) return;

    this.isPersisting = true;
    const bodyIdsToSave = Array.from(this.dirtyBodyIds);
    this.dirtyBodyIds.clear();
    const saveEntities = this.dirtyEntities;
    this.dirtyEntities = false;

    try {
      const ops: Promise<unknown>[] = [];

      for (const id of bodyIdsToSave) {
        const b = this.bodies.get(id);
        if (!b || b.locked) continue;
        const [sx, sy, sz] = computeSectorCoords(
          b.position,
          this.config.sectorSize
        );
        ops.push(
          db
            .update(compositions)
            .set({
              posX: b.position[0],
              posY: b.position[1],
              posZ: b.position[2],
              velX: b.velocity[0],
              velY: b.velocity[1],
              velZ: b.velocity[2],
              sectorX: sx,
              sectorY: sy,
              sectorZ: sz,
              distortion: b.distortion,
            })
            .where(eq(compositions.id, id))
        );
      }

      if (saveEntities) {
        for (const ent of this.entities.values()) {
          ops.push(
            db
              .update(celestialEntities)
              .set({
                posX: ent.position[0],
                posY: ent.position[1],
                posZ: ent.position[2],
                velX: ent.velocity[0],
                velY: ent.velocity[1],
                velZ: ent.velocity[2],
              })
              .where(eq(celestialEntities.id, ent.id))
          );
        }
      }

      ops.push(
        db
          .update(worlds)
          .set({
            simTick: this.tickCount,
            lastSimulatedAt: new Date(),
          })
          .where(eq(worlds.id, this.worldId))
      );

      await Promise.all(ops);
    } catch (err) {
      console.error('Physics state persistence error:', err);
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
          const delta = this.stepOnce();
          options.broadcast({
            type: 'physics:tick',
            ...delta,
          });
          if (this.ticksSincePersist >= PERSIST_EVERY_TICKS) {
            this.ticksSincePersist = 0;
            void this.persistDirtyState();
          }
        })
        .catch((err) => {
          console.error('Physics tick skipped:', err);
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
