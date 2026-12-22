import crypto from 'node:crypto';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import { db } from './index.ts';
import {
  abuseReports,
  celestialEntities,
  compositionLinks,
  compositions,
  universeEvents,
  visitors,
  worlds,
} from './schema.ts';
import {
  analyzeTextEnergyDeterministic,
  normalizeEnergyReading,
  type EnergySource,
  type SentimentClass,
} from '../universe/sentimentEnergy.ts';
import {
  DEFAULT_CELESTIAL_ENTITIES,
  DEFAULT_SIMULATION_CONFIG,
  type CelestialEntity,
} from '../universe/celestialPhysics.ts';
import {
  analyzeCompositionEnergy,
  enrichCompositionEnergyWithGemini,
} from '../server/sentimentService.ts';

export const ASTRONYMIC_WORLD_ID = 'astronymic';
const SECTOR_SIZE = 20;
const SOFT_LOCK_MS = 15_000;

export interface VisitorIdentity {
  id: string;
  kind: 'anonymous' | 'authenticated';
  firebaseUid: string | null;
  email: string | null;
  displayAlias: string | null;
}

export interface SharedCompositionDto {
  id: string;
  title: string;
  text: string;
  kind: 'constellation' | 'loose_glyph';
  cluster: 'navigator' | 'lore' | 'ciphers' | 'personal';
  layoutMode: 'branching' | 'chain' | 'linear';
  seedOffset: number;
  position: [number, number, number];
  createdAt: number;
  updatedAt: number;
  isUserCreated: boolean;
  isOwnedByMe?: boolean;
  accent: 'celestial' | 'ice' | 'violet' | 'amber';
  discovered: boolean;
  authorNote?: string;
  authorVisitorId: string | null;
  authorAlias: string | null;
  glyphOverrides?: Record<
    number,
    {
      offset?: [number, number, number];
      scale?: number;
      accent?: 'celestial' | 'ice' | 'violet' | 'amber';
    }
  >;
  energy: number;
  energyConfidence: number;
  valenceMix: number;
  sentimentClass: SentimentClass;
  energyRationale: string;
  energySignals: string[];
  energySource: EnergySource;
  velocity: [number, number, number];
  mass: number;
  distortion: number;
  lifecycleState: string;
  version: number;
  editLockVisitorId: string | null;
  editLockExpiresAt: number | null;
}

export interface SharedLinkDto {
  id: string;
  sourceId: string;
  targetId: string;
  kind: 'bridge' | 'orbit';
  createdAt: number;
}

export interface CompositionHistoryEventDto {
  id: number;
  eventType: string;
  actorVisitorId: string | null;
  occurredAt: number;
  snapshot: Record<string, unknown>;
}

const VALID_CLUSTERS = new Set(['navigator', 'lore', 'ciphers', 'personal']);
const VALID_LAYOUTS = new Set(['branching', 'chain', 'linear']);
const VALID_ACCENTS = new Set(['celestial', 'ice', 'violet', 'amber']);
const VALID_KINDS = new Set(['constellation', 'loose_glyph']);

function computeSector(pos: [number, number, number]): [number, number, number] {
  return [
    Math.floor(pos[0] / SECTOR_SIZE),
    Math.floor(pos[1] / SECTOR_SIZE),
    Math.floor(pos[2] / SECTOR_SIZE),
  ];
}

function clampCoord(n: unknown, fallback = 0): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Number(Math.max(-200, Math.min(200, n)).toFixed(2));
}

function sanitizeGlyphOverrides(
  raw: unknown
): SharedCompositionDto['glyphOverrides'] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 120);
  const out: NonNullable<SharedCompositionDto['glyphOverrides']> = {};
  for (const [k, val] of entries) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx < 0 || idx > 500) continue;
    if (!val || typeof val !== 'object') continue;
    const obj = val as Record<string, unknown>;
    const clean: {
      offset?: [number, number, number];
      scale?: number;
      accent?: 'celestial' | 'ice' | 'violet' | 'amber';
    } = {};

    if (Array.isArray(obj.offset) && obj.offset.length === 3) {
      clean.offset = [
        Math.max(-2, Math.min(2, Number(obj.offset[0]) || 0)),
        Math.max(-2, Math.min(2, Number(obj.offset[1]) || 0)),
        Math.max(-2, Math.min(2, Number(obj.offset[2]) || 0)),
      ];
    }
    if (typeof obj.scale === 'number' && Number.isFinite(obj.scale)) {
      clean.scale = Math.max(0.6, Math.min(1.6, obj.scale));
    }
    if (typeof obj.accent === 'string' && VALID_ACCENTS.has(obj.accent)) {
      clean.accent = obj.accent as 'celestial' | 'ice' | 'violet' | 'amber';
    }
    if (Object.keys(clean).length > 0) {
      out[idx] = clean;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function rowToCompositionDto(
  row: typeof compositions.$inferSelect
): SharedCompositionDto {
  const now = Date.now();
  const lockExp = row.editLockExpiresAt ? row.editLockExpiresAt.getTime() : null;
  const activeLock = lockExp && lockExp > now ? row.editLockVisitorId : null;

  const reading = row.energyMeta
    ? normalizeEnergyReading(
        {
          energy: row.energy,
          confidence: row.energyConfidence,
          valenceMix: row.valenceMix,
          sentimentClass: row.sentimentClass as SentimentClass,
          rationale: row.energyMeta.rationale,
          signals: row.energyMeta.signals,
          source: row.energyMeta.source,
        },
        row.rawText
      )
    : analyzeTextEnergyDeterministic(row.rawText);

  return {
    id: row.id,
    title: row.title,
    text: row.rawText,
    kind: VALID_KINDS.has(row.kind)
      ? (row.kind as 'constellation' | 'loose_glyph')
      : 'constellation',
    cluster: VALID_CLUSTERS.has(row.cluster)
      ? (row.cluster as 'navigator' | 'lore' | 'ciphers' | 'personal')
      : 'personal',
    layoutMode: VALID_LAYOUTS.has(row.layoutMode)
      ? (row.layoutMode as 'branching' | 'chain' | 'linear')
      : 'branching',
    seedOffset: row.seedOffset,
    position: [row.posX, row.posY, row.posZ],
    createdAt: row.createdAt.getTime(),
    updatedAt: row.updatedAt.getTime(),
    isUserCreated: !row.isSeeded,
    accent: VALID_ACCENTS.has(row.accent)
      ? (row.accent as 'celestial' | 'ice' | 'violet' | 'amber')
      : 'celestial',
    discovered: false,
    authorNote: row.authorNote ?? undefined,
    authorVisitorId: row.authorVisitorId ?? null,
    authorAlias: row.authorAlias ?? null,
    glyphOverrides: sanitizeGlyphOverrides(row.glyphOverrides),
    energy: reading.energy,
    energyConfidence: reading.confidence,
    valenceMix: reading.valenceMix,
    sentimentClass: reading.sentimentClass,
    energyRationale: reading.rationale,
    energySignals: reading.signals,
    energySource: reading.source,
    velocity: [row.velX, row.velY, row.velZ],
    mass: row.mass,
    distortion: row.distortion,
    lifecycleState: row.lifecycleState,
    version: row.version,
    editLockVisitorId: activeLock,
    editLockExpiresAt: activeLock ? lockExp : null,
  };
}

function rowToCelestialEntity(
  row: typeof celestialEntities.$inferSelect
): CelestialEntity {
  return {
    id: row.id,
    kind: row.kind === 'white_hole' ? 'white_hole' : 'black_hole',
    name: row.name,
    position: [row.posX, row.posY, row.posZ],
    velocity: [row.velX, row.velY, row.velZ],
    mass: row.mass,
    influenceRadius: row.influenceRadius,
    eventHorizonRadius: row.eventHorizonRadius,
    energyOutput: row.energyOutput,
    state: row.state,
  };
}

const INITIAL_SEED_COMPOSITIONS = [
  {
    id: 'seed-shark',
    title: 'First Fork',
    rawText: 'SHARK',
    kind: 'constellation',
    cluster: 'navigator',
    layoutMode: 'branching',
    seedOffset: 0,
    pos: [-16, 4.5, -2] as [number, number, number],
    accent: 'celestial',
    authorNote: 'Classic clockwise branch from A into R, then K.',
    authorAlias: 'Origin Meridian',
  },
  {
    id: 'seed-orion-lyra',
    title: 'Twin Watchers',
    rawText: 'ORION, LYRA.',
    kind: 'constellation',
    cluster: 'navigator',
    layoutMode: 'branching',
    seedOffset: 2,
    pos: [-8.5, -0.5, -7.5] as [number, number, number],
    accent: 'ice',
    authorNote: 'Paired star names anchored across the meridian.',
    authorAlias: 'Origin Meridian',
  },
  {
    id: 'seed-north-wind',
    title: 'Bearing Zero',
    rawText: 'NORTH WIND',
    kind: 'constellation',
    cluster: 'navigator',
    layoutMode: 'chain',
    seedOffset: 1,
    pos: [-21, -2.5, -9] as [number, number, number],
    accent: 'celestial',
    authorNote: 'A chain-formed directional marker.',
    authorAlias: 'Origin Meridian',
  },
  {
    id: 'seed-loose-p',
    title: 'Lone Peak (P)',
    rawText: 'P',
    kind: 'loose_glyph',
    cluster: 'navigator',
    layoutMode: 'linear',
    seedOffset: 0,
    pos: [-12.5, 8.2, -5.5] as [number, number, number],
    accent: 'ice',
    authorNote: 'An unattached Astronymic glyph drifting near the meridian.',
    authorAlias: 'Origin Meridian',
  },
  {
    id: 'seed-starlight',
    title: 'Astral Canticle',
    rawText: 'STARLIGHT. WE REMAIN.',
    kind: 'constellation',
    cluster: 'lore',
    layoutMode: 'branching',
    seedOffset: 3,
    pos: [13.5, 8.5, -9.5] as [number, number, number],
    accent: 'violet',
    authorNote: 'Two-sentence verse inscribed along the violet rim.',
    authorAlias: 'Outer Archive',
  },
  {
    id: 'seed-solstice',
    title: 'Long Night',
    rawText: 'SOLSTICE',
    kind: 'constellation',
    cluster: 'lore',
    layoutMode: 'branching',
    seedOffset: 0,
    pos: [22, 3.2, -14.5] as [number, number, number],
    accent: 'amber',
    authorNote: 'Marks the winter turning.',
    authorAlias: 'Outer Archive',
  },
  {
    id: 'seed-eclipse',
    title: 'Umbra Signet',
    rawText: 'ECLIPSE',
    kind: 'constellation',
    cluster: 'ciphers',
    layoutMode: 'branching',
    seedOffset: 4,
    pos: [-3, -10.5, -6] as [number, number, number],
    accent: 'ice',
    authorNote: 'Sealed cipher resting in the Quiet Belt.',
    authorAlias: 'Quiet Belt',
  },
  {
    id: 'seed-loose-h',
    title: 'Trapezoid Drift (H)',
    rawText: 'H',
    kind: 'loose_glyph',
    cluster: 'ciphers',
    layoutMode: 'linear',
    seedOffset: 0,
    pos: [3.5, -7.2, -4.5] as [number, number, number],
    accent: 'amber',
    authorNote: 'A solitary H trapezoid valid in either vertical orientation.',
    authorAlias: 'Quiet Belt',
  },
  {
    id: 'seed-voyager',
    title: 'Distant Signal',
    rawText: 'VOYAGER',
    kind: 'constellation',
    cluster: 'ciphers',
    layoutMode: 'branching',
    seedOffset: 1,
    pos: [9.5, -11.5, -11] as [number, number, number],
    accent: 'violet',
    authorNote: 'Drifting at the lower edge of the chart.',
    authorAlias: 'Quiet Belt',
  },
];

const INITIAL_SEED_LINKS = [
  {
    id: 'link-seed-meridian',
    sourceId: 'seed-shark',
    targetId: 'seed-orion-lyra',
  },
  {
    id: 'link-seed-archive',
    sourceId: 'seed-starlight',
    targetId: 'seed-solstice',
  },
];

let worldSeedPromise: Promise<void> | null = null;

export async function ensureAstronymicWorldReady(): Promise<void> {
  if (!worldSeedPromise) {
    worldSeedPromise = (async () => {
      try {
        await db
          .insert(worlds)
          .values({
            id: ASTRONYMIC_WORLD_ID,
            slug: ASTRONYMIC_WORLD_ID,
            name: 'Astronymic — The Celestial Universe',
            simTick: 0,
            simConfig: { version: 1 },
          })
          .onConflictDoNothing();

        const existing = await db
          .select({ id: compositions.id })
          .from(compositions)
          .where(eq(compositions.worldId, ASTRONYMIC_WORLD_ID))
          .limit(1);

        if (existing.length === 0) {
          for (const item of INITIAL_SEED_COMPOSITIONS) {
            const [sx, sy, sz] = computeSector(item.pos);
            const reading = analyzeTextEnergyDeterministic(item.rawText);
            await db
              .insert(compositions)
              .values({
                id: item.id,
                worldId: ASTRONYMIC_WORLD_ID,
                kind: item.kind,
                title: item.title,
                rawText: item.rawText,
                cluster: item.cluster,
                layoutMode: item.layoutMode,
                seedOffset: item.seedOffset,
                posX: item.pos[0],
                posY: item.pos[1],
                posZ: item.pos[2],
                sectorX: sx,
                sectorY: sy,
                sectorZ: sz,
                accent: item.accent,
                authorNote: item.authorNote,
                authorAlias: item.authorAlias,
                energy: reading.energy,
                energyConfidence: reading.confidence,
                valenceMix: reading.valenceMix,
                sentimentClass: reading.sentimentClass,
                energyMeta: {
                  rationale: reading.rationale,
                  signals: reading.signals,
                  source: reading.source,
                },
                isSeeded: true,
                lifecycleState: 'stable',
                version: 1,
              })
              .onConflictDoNothing();
          }

          for (const lnk of INITIAL_SEED_LINKS) {
            await db
              .insert(compositionLinks)
              .values({
                id: lnk.id,
                worldId: ASTRONYMIC_WORLD_ID,
                sourceId: lnk.sourceId,
                targetId: lnk.targetId,
                kind: 'bridge',
              })
              .onConflictDoNothing();
          }
        } else {
          // Backfill Stage 4 energy readings on any existing rows created prior to Stage 4
          const unanalyzed = await db
            .select({ id: compositions.id, rawText: compositions.rawText })
            .from(compositions)
            .where(
              and(
                eq(compositions.worldId, ASTRONYMIC_WORLD_ID),
                isNull(compositions.energyMeta)
              )
            )
            .limit(200);

          for (const row of unanalyzed) {
            const reading = analyzeTextEnergyDeterministic(row.rawText);
            await db
              .update(compositions)
              .set({
                energy: reading.energy,
                energyConfidence: reading.confidence,
                valenceMix: reading.valenceMix,
                sentimentClass: reading.sentimentClass,
                energyMeta: {
                  rationale: reading.rationale,
                  signals: reading.signals,
                  source: reading.source,
                },
              })
              .where(eq(compositions.id, row.id));
          }
        }

        // Seed persistent White Hole & Black Hole phenomena if none exist yet (Stage 5)
        const existingEntities = await db
          .select({ id: celestialEntities.id })
          .from(celestialEntities)
          .where(eq(celestialEntities.worldId, ASTRONYMIC_WORLD_ID))
          .limit(1);

        if (existingEntities.length === 0) {
          for (const ent of DEFAULT_CELESTIAL_ENTITIES) {
            await db
              .insert(celestialEntities)
              .values({
                id: ent.id,
                worldId: ASTRONYMIC_WORLD_ID,
                kind: ent.kind,
                name: ent.name,
                posX: ent.position[0],
                posY: ent.position[1],
                posZ: ent.position[2],
                velX: ent.velocity[0],
                velY: ent.velocity[1],
                velZ: ent.velocity[2],
                mass: ent.mass,
                influenceRadius: ent.influenceRadius,
                eventHorizonRadius: ent.eventHorizonRadius,
                energyOutput: ent.energyOutput,
                state: ent.state,
              })
              .onConflictDoNothing();
          }

          await db
            .update(worlds)
            .set({
              simConfig: DEFAULT_SIMULATION_CONFIG as unknown as Record<
                string,
                unknown
              >,
            })
            .where(eq(worlds.id, ASTRONYMIC_WORLD_ID));
        }
      } catch (error) {
        worldSeedPromise = null;
        console.error('Failed to initialize Astronymic world:', error);
        throw new Error('Failed to initialize shared universe.', {
          cause: error,
        });
      }
    })();
  }
  return worldSeedPromise;
}

export async function createAnonymousVisitor(
  displayAlias?: string
): Promise<VisitorIdentity> {
  try {
    const id = crypto.randomUUID();
    const alias =
      displayAlias && displayAlias.trim()
        ? displayAlias.trim().slice(0, 28)
        : `Wanderer ${id.slice(0, 4).toUpperCase()}`;

    const rows = await db
      .insert(visitors)
      .values({
        id,
        kind: 'anonymous',
        displayAlias: alias,
      })
      .returning();

    const row = rows[0];
    return {
      id: row.id,
      kind: 'anonymous',
      firebaseUid: row.firebaseUid,
      email: row.email,
      displayAlias: row.displayAlias,
    };
  } catch (error) {
    console.error('Database createAnonymousVisitor failed:', error);
    throw new Error('Could not start visitor session.', { cause: error });
  }
}

export async function touchVisitor(id: string): Promise<VisitorIdentity | null> {
  try {
    const rows = await db
      .update(visitors)
      .set({ lastSeenAt: new Date() })
      .where(eq(visitors.id, id))
      .returning();
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      kind: row.kind === 'authenticated' ? 'authenticated' : 'anonymous',
      firebaseUid: row.firebaseUid,
      email: row.email,
      displayAlias: row.displayAlias,
    };
  } catch (error) {
    console.error('Database touchVisitor failed:', error);
    throw new Error('Could not verify visitor session.', { cause: error });
  }
}

export async function getOrCreateAuthenticatedVisitor(
  firebaseUid: string,
  email: string,
  displayAlias: string
): Promise<VisitorIdentity> {
  try {
    const rows = await db
      .insert(visitors)
      .values({
        id: `usr-${crypto.randomUUID()}`,
        kind: 'authenticated',
        firebaseUid,
        email,
        displayAlias,
        lastSeenAt: new Date(),
      })
      .onConflictDoUpdate({
        target: visitors.firebaseUid,
        set: {
          email,
          lastSeenAt: new Date(),
        },
      })
      .returning();

    const row = rows[0];
    return {
      id: row.id,
      kind: 'authenticated',
      firebaseUid: row.firebaseUid,
      email: row.email,
      displayAlias: row.displayAlias ?? displayAlias,
    };
  } catch (error) {
    console.error('Database getOrCreateAuthenticatedVisitor failed:', error);
    throw new Error('Could not synchronize account.', { cause: error });
  }
}

export async function updateVisitorAlias(
  visitorId: string,
  alias: string
): Promise<VisitorIdentity | null> {
  try {
    const clean = alias.trim().slice(0, 28);
    if (!clean) return null;
    const rows = await db
      .update(visitors)
      .set({ displayAlias: clean, lastSeenAt: new Date() })
      .where(eq(visitors.id, visitorId))
      .returning();
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      kind: row.kind === 'authenticated' ? 'authenticated' : 'anonymous',
      firebaseUid: row.firebaseUid,
      email: row.email,
      displayAlias: row.displayAlias,
    };
  } catch (error) {
    console.error('Database updateVisitorAlias failed:', error);
    throw new Error('Could not update attribution alias.', { cause: error });
  }
}

export async function claimAnonymousVisitorCreations(
  anonVisitorId: string,
  authVisitor: VisitorIdentity
): Promise<number> {
  try {
    if (anonVisitorId === authVisitor.id) return 0;
    const moved = await db
      .update(compositions)
      .set({
        authorVisitorId: authVisitor.id,
        authorAlias: authVisitor.displayAlias,
      })
      .where(eq(compositions.authorVisitorId, anonVisitorId))
      .returning({ id: compositions.id });

    await db
      .update(compositionLinks)
      .set({ createdByVisitorId: authVisitor.id })
      .where(eq(compositionLinks.createdByVisitorId, anonVisitorId));

    return moved.length;
  } catch (error) {
    console.error('Database claimAnonymousVisitorCreations failed:', error);
    throw new Error('Could not claim previous creations.', { cause: error });
  }
}

export async function listUniverseState(worldId = ASTRONYMIC_WORLD_ID): Promise<{
  compositions: SharedCompositionDto[];
  links: SharedLinkDto[];
  celestialEntities: CelestialEntity[];
  simTick: number;
}> {
  try {
    await ensureAstronymicWorldReady();

    const [worldRows, compRows, linkRows, entityRows] = await Promise.all([
      db
        .select({ simTick: worlds.simTick })
        .from(worlds)
        .where(eq(worlds.id, worldId))
        .limit(1),
      db
        .select()
        .from(compositions)
        .where(
          and(
            eq(compositions.worldId, worldId),
            eq(compositions.isArchived, false)
          )
        )
        .orderBy(desc(compositions.createdAt))
        .limit(500),
      db
        .select()
        .from(compositionLinks)
        .where(eq(compositionLinks.worldId, worldId))
        .limit(1000),
      db
        .select()
        .from(celestialEntities)
        .where(eq(celestialEntities.worldId, worldId))
        .limit(32),
    ]);

    const activeIds = new Set(compRows.map((r) => r.id));

    return {
      compositions: compRows.map(rowToCompositionDto),
      links: linkRows
        .filter((l) => activeIds.has(l.sourceId) && activeIds.has(l.targetId))
        .map((l) => ({
          id: l.id,
          sourceId: l.sourceId,
          targetId: l.targetId,
          kind: l.kind === 'orbit' ? 'orbit' : 'bridge',
          createdAt: l.createdAt.getTime(),
        })),
      celestialEntities: entityRows.map(rowToCelestialEntity),
      simTick: worldRows[0]?.simTick ?? 0,
    };
  } catch (error) {
    console.error('Database listUniverseState failed:', error);
    throw new Error('Failed to load shared universe.', { cause: error });
  }
}

export interface CreateCompositionInput {
  id?: string;
  title: string;
  text: string;
  kind?: string;
  cluster?: string;
  layoutMode?: string;
  seedOffset?: number;
  position: [number, number, number];
  accent?: string;
  authorNote?: string;
  glyphOverrides?: unknown;
}

export async function createComposition(
  input: CreateCompositionInput,
  actor: VisitorIdentity,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<SharedCompositionDto> {
  try {
    await ensureAstronymicWorldReady();

    const rawText = String(input.text ?? '').trim().slice(0, 500);
    const letterCount = rawText.replace(/[^a-zA-Z]/g, '').length;
    if (letterCount === 0) {
      throw new Error('Composition must contain at least one letter (A-Z).');
    }

    const title = String(input.title ?? '').trim().slice(0, 60) || 'Untitled';
    const kind =
      input.kind && VALID_KINDS.has(input.kind)
        ? input.kind
        : letterCount === 1
          ? 'loose_glyph'
          : 'constellation';
    const cluster =
      input.cluster && VALID_CLUSTERS.has(input.cluster)
        ? input.cluster
        : 'personal';
    const layoutMode =
      input.layoutMode && VALID_LAYOUTS.has(input.layoutMode)
        ? input.layoutMode
        : 'branching';
    const accent =
      input.accent && VALID_ACCENTS.has(input.accent)
        ? input.accent
        : 'celestial';
    const seedOffset = Number.isInteger(input.seedOffset)
      ? Math.max(0, Math.min(9999, Number(input.seedOffset)))
      : 0;
    const pos: [number, number, number] = [
      clampCoord(input.position?.[0], 0),
      clampCoord(input.position?.[1], 0),
      clampCoord(input.position?.[2], 0),
    ];
    const [sx, sy, sz] = computeSector(pos);
    const glyphOverrides = sanitizeGlyphOverrides(input.glyphOverrides);
    const authorNote =
      typeof input.authorNote === 'string' && input.authorNote.trim()
        ? input.authorNote.trim().slice(0, 180)
        : null;

    const id = `cmp-${crypto.randomUUID().slice(0, 12)}`;
    const reading = await analyzeCompositionEnergy(rawText);
    const computedMass =
      kind === 'loose_glyph'
        ? 0.55
        : Number(Math.min(3.5, 0.85 + letterCount * 0.08).toFixed(2));

    const rows = await db
      .insert(compositions)
      .values({
        id,
        worldId,
        kind,
        title,
        rawText,
        cluster,
        layoutMode,
        seedOffset,
        posX: pos[0],
        posY: pos[1],
        posZ: pos[2],
        sectorX: sx,
        sectorY: sy,
        sectorZ: sz,
        accent,
        authorNote,
        glyphOverrides: glyphOverrides ?? null,
        mass: computedMass,
        energy: reading.energy,
        energyConfidence: reading.confidence,
        valenceMix: reading.valenceMix,
        sentimentClass: reading.sentimentClass,
        energyMeta: {
          rationale: reading.rationale,
          signals: reading.signals,
          source: reading.source,
        },
        authorVisitorId: actor.id,
        authorAlias: actor.displayAlias ?? null,
        isSeeded: false,
        lifecycleState: 'forming',
        version: 1,
      })
      .returning();

    const dto = rowToCompositionDto(rows[0]);

    await db.insert(universeEvents).values({
      worldId,
      eventType: 'created',
      compositionId: dto.id,
      actorVisitorId: actor.id,
      snapshot: dto as unknown as Record<string, unknown>,
    });

    return dto;
  } catch (error) {
    if (error instanceof Error && error.message.includes('at least one letter')) {
      throw error;
    }
    console.error('Database createComposition failed:', error);
    throw new Error('Failed to publish composition to universe.', {
      cause: error,
    });
  }
}

export interface UpdateCompositionInput {
  title?: string;
  text?: string;
  kind?: string;
  cluster?: string;
  layoutMode?: string;
  seedOffset?: number;
  position?: [number, number, number];
  accent?: string;
  authorNote?: string | null;
  glyphOverrides?: unknown;
  expectedVersion?: number;
}

export class ConflictError extends Error {
  public readonly statusCode: number;
  public readonly latest?: SharedCompositionDto;
  constructor(message: string, statusCode = 409, latest?: SharedCompositionDto) {
    super(message);
    this.statusCode = statusCode;
    this.latest = latest;
  }
}

export async function updateComposition(
  id: string,
  patch: UpdateCompositionInput,
  actor: VisitorIdentity,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<SharedCompositionDto> {
  try {
    const existingRows = await db
      .select()
      .from(compositions)
      .where(
        and(
          eq(compositions.id, id),
          eq(compositions.worldId, worldId),
          eq(compositions.isArchived, false)
        )
      )
      .limit(1);

    const current = existingRows[0];
    if (!current) {
      throw new ConflictError('Composition not found.', 404);
    }

    const now = new Date();
    if (
      current.editLockVisitorId &&
      current.editLockVisitorId !== actor.id &&
      current.editLockExpiresAt &&
      current.editLockExpiresAt.getTime() > now.getTime()
    ) {
      throw new ConflictError(
        'Another visitor is currently adjusting this constellation.',
        423,
        rowToCompositionDto(current)
      );
    }

    const updates: Partial<typeof compositions.$inferInsert> = {
      updatedAt: now,
      version: current.version + 1,
    };

    let eventType: 'updated' | 'moved' = 'updated';

    if (typeof patch.title === 'string' && patch.title.trim()) {
      updates.title = patch.title.trim().slice(0, 60);
    }
    if (typeof patch.text === 'string') {
      const clean = patch.text.trim().slice(0, 500);
      const letterCount = clean.replace(/[^a-zA-Z]/g, '').length;
      if (letterCount > 0) {
        updates.rawText = clean;
        updates.kind = letterCount === 1 ? 'loose_glyph' : 'constellation';
        if (clean !== current.rawText) {
          const reading = await analyzeCompositionEnergy(clean);
          updates.energy = reading.energy;
          updates.energyConfidence = reading.confidence;
          updates.valenceMix = reading.valenceMix;
          updates.sentimentClass = reading.sentimentClass;
          updates.energyMeta = {
            rationale: reading.rationale,
            signals: reading.signals,
            source: reading.source,
          };
        }
      }
    }
    if (patch.kind && VALID_KINDS.has(patch.kind)) {
      updates.kind = patch.kind;
    }
    if (patch.cluster && VALID_CLUSTERS.has(patch.cluster)) {
      updates.cluster = patch.cluster;
    }
    if (patch.layoutMode && VALID_LAYOUTS.has(patch.layoutMode)) {
      updates.layoutMode = patch.layoutMode;
    }
    if (typeof patch.seedOffset === 'number' && Number.isInteger(patch.seedOffset)) {
      updates.seedOffset = Math.max(0, Math.min(9999, patch.seedOffset));
    }
    if (patch.accent && VALID_ACCENTS.has(patch.accent)) {
      updates.accent = patch.accent;
    }
    if (patch.authorNote !== undefined) {
      updates.authorNote =
        typeof patch.authorNote === 'string' && patch.authorNote.trim()
          ? patch.authorNote.trim().slice(0, 180)
          : null;
    }
    if (patch.glyphOverrides !== undefined) {
      updates.glyphOverrides =
        patch.glyphOverrides === null
          ? null
          : (sanitizeGlyphOverrides(patch.glyphOverrides) ?? null);
    }
    if (Array.isArray(patch.position) && patch.position.length === 3) {
      const nextPos: [number, number, number] = [
        clampCoord(patch.position[0], current.posX),
        clampCoord(patch.position[1], current.posY),
        clampCoord(patch.position[2], current.posZ),
      ];
      const [sx, sy, sz] = computeSector(nextPos);
      updates.posX = nextPos[0];
      updates.posY = nextPos[1];
      updates.posZ = nextPos[2];
      updates.velX = 0;
      updates.velY = 0;
      updates.velZ = 0;
      updates.sectorX = sx;
      updates.sectorY = sy;
      updates.sectorZ = sz;
      if (
        patch.title === undefined &&
        patch.text === undefined &&
        patch.glyphOverrides === undefined
      ) {
        eventType = 'moved';
      }
    }

    const updatedRows = await db
      .update(compositions)
      .set(updates)
      .where(
        and(eq(compositions.id, id), eq(compositions.worldId, worldId))
      )
      .returning();

    const dto = rowToCompositionDto(updatedRows[0]);

    await db.insert(universeEvents).values({
      worldId,
      eventType,
      compositionId: dto.id,
      actorVisitorId: actor.id,
      snapshot: dto as unknown as Record<string, unknown>,
    });

    return dto;
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    console.error('Database updateComposition failed:', error);
    throw new Error('Failed to update composition.', { cause: error });
  }
}

export async function setCompositionLock(
  id: string,
  action: 'acquire' | 'release',
  actor: VisitorIdentity,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<SharedCompositionDto> {
  try {
    const rows = await db
      .select()
      .from(compositions)
      .where(
        and(
          eq(compositions.id, id),
          eq(compositions.worldId, worldId),
          eq(compositions.isArchived, false)
        )
      )
      .limit(1);

    const current = rows[0];
    if (!current) {
      throw new ConflictError('Composition not found.', 404);
    }

    const now = Date.now();
    if (action === 'acquire') {
      if (
        current.editLockVisitorId &&
        current.editLockVisitorId !== actor.id &&
        current.editLockExpiresAt &&
        current.editLockExpiresAt.getTime() > now
      ) {
        throw new ConflictError(
          'Another visitor is currently adjusting this constellation.',
          423,
          rowToCompositionDto(current)
        );
      }

      const updated = await db
        .update(compositions)
        .set({
          editLockVisitorId: actor.id,
          editLockExpiresAt: new Date(now + SOFT_LOCK_MS),
        })
        .where(eq(compositions.id, id))
        .returning();
      return rowToCompositionDto(updated[0]);
    } else {
      if (current.editLockVisitorId === actor.id) {
        const updated = await db
          .update(compositions)
          .set({
            editLockVisitorId: null,
            editLockExpiresAt: null,
          })
          .where(eq(compositions.id, id))
          .returning();
        return rowToCompositionDto(updated[0]);
      }
      return rowToCompositionDto(current);
    }
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    console.error('Database setCompositionLock failed:', error);
    throw new Error('Failed to update edit lock.', { cause: error });
  }
}

export async function archiveComposition(
  id: string,
  actor: VisitorIdentity,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<{ archivedId: string }> {
  try {
    const rows = await db
      .select()
      .from(compositions)
      .where(
        and(
          eq(compositions.id, id),
          eq(compositions.worldId, worldId),
          eq(compositions.isArchived, false)
        )
      )
      .limit(1);

    const current = rows[0];
    if (!current) {
      throw new ConflictError('Composition not found.', 404);
    }

    if (current.isSeeded) {
      throw new ConflictError(
        'Origin constellations cannot be removed, though you may edit or bridge them.',
        403
      );
    }

    if (current.authorVisitorId && current.authorVisitorId !== actor.id) {
      throw new ConflictError(
        'Only the creator of this constellation may remove it.',
        403
      );
    }

    const dto = rowToCompositionDto(current);

    await db
      .update(compositions)
      .set({ isArchived: true, updatedAt: new Date() })
      .where(eq(compositions.id, id));

    await db
      .delete(compositionLinks)
      .where(
        or(
          eq(compositionLinks.sourceId, id),
          eq(compositionLinks.targetId, id)
        )
      );

    await db.insert(universeEvents).values({
      worldId,
      eventType: 'archived',
      compositionId: id,
      actorVisitorId: actor.id,
      snapshot: dto as unknown as Record<string, unknown>,
    });

    return { archivedId: id };
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    console.error('Database archiveComposition failed:', error);
    throw new Error('Failed to remove composition.', { cause: error });
  }
}

export async function toggleCompositionLink(
  sourceId: string,
  targetId: string,
  actor: VisitorIdentity,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<
  | { action: 'created'; link: SharedLinkDto }
  | { action: 'deleted'; linkId: string }
> {
  try {
    if (sourceId === targetId) {
      throw new ConflictError('Cannot bridge a constellation to itself.', 400);
    }

    const existing = await db
      .select()
      .from(compositionLinks)
      .where(
        and(
          eq(compositionLinks.worldId, worldId),
          or(
            and(
              eq(compositionLinks.sourceId, sourceId),
              eq(compositionLinks.targetId, targetId)
            ),
            and(
              eq(compositionLinks.sourceId, targetId),
              eq(compositionLinks.targetId, sourceId)
            )
          )
        )
      )
      .limit(1);

    if (existing.length > 0) {
      const removed = existing[0];
      await db
        .delete(compositionLinks)
        .where(eq(compositionLinks.id, removed.id));

      await db.insert(universeEvents).values({
        worldId,
        eventType: 'unlinked',
        compositionId: sourceId,
        actorVisitorId: actor.id,
        snapshot: { linkId: removed.id, sourceId, targetId },
      });

      return { action: 'deleted', linkId: removed.id };
    }

    const id = `lnk-${crypto.randomUUID().slice(0, 12)}`;
    const inserted = await db
      .insert(compositionLinks)
      .values({
        id,
        worldId,
        sourceId,
        targetId,
        kind: 'bridge',
        createdByVisitorId: actor.id,
      })
      .returning();

    const row = inserted[0];
    const dto: SharedLinkDto = {
      id: row.id,
      sourceId: row.sourceId,
      targetId: row.targetId,
      kind: 'bridge',
      createdAt: row.createdAt.getTime(),
    };

    await db.insert(universeEvents).values({
      worldId,
      eventType: 'linked',
      compositionId: sourceId,
      actorVisitorId: actor.id,
      snapshot: dto as unknown as Record<string, unknown>,
    });

    return { action: 'created', link: dto };
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    console.error('Database toggleCompositionLink failed:', error);
    throw new Error('Failed to update celestial bridge.', { cause: error });
  }
}

export async function listCompositionHistory(
  compositionId: string,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<CompositionHistoryEventDto[]> {
  try {
    const rows = await db
      .select()
      .from(universeEvents)
      .where(
        and(
          eq(universeEvents.worldId, worldId),
          eq(universeEvents.compositionId, compositionId)
        )
      )
      .orderBy(desc(universeEvents.occurredAt))
      .limit(25);

    return rows.map((r) => ({
      id: r.id,
      eventType: r.eventType,
      actorVisitorId: r.actorVisitorId,
      occurredAt: r.occurredAt.getTime(),
      snapshot: r.snapshot,
    }));
  } catch (error) {
    console.error('Database listCompositionHistory failed:', error);
    throw new Error('Failed to load composition history.', { cause: error });
  }
}

export async function reanalyzeCompositionEnergy(
  id: string,
  actor: VisitorIdentity,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<SharedCompositionDto> {
  const rows = await db
    .select()
    .from(compositions)
    .where(
      and(
        eq(compositions.id, id),
        eq(compositions.worldId, worldId),
        eq(compositions.isArchived, false)
      )
    )
    .limit(1);

  const current = rows[0];
  if (!current) {
    throw new ConflictError('Composition not found.', 404);
  }

  const reading = await enrichCompositionEnergyWithGemini(current.rawText);

  try {
    const updatedRows = await db
      .update(compositions)
      .set({
        energy: reading.energy,
        energyConfidence: reading.confidence,
        valenceMix: reading.valenceMix,
        sentimentClass: reading.sentimentClass,
        energyMeta: {
          rationale: reading.rationale,
          signals: reading.signals,
          source: reading.source,
        },
        version: current.version + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(compositions.id, id), eq(compositions.worldId, worldId)))
      .returning();

    const dto = rowToCompositionDto(updatedRows[0]);

    await db.insert(universeEvents).values({
      worldId,
      eventType: 'energy_refined',
      compositionId: dto.id,
      actorVisitorId: actor.id,
      snapshot: {
        energy: dto.energy,
        confidence: dto.energyConfidence,
        valenceMix: dto.valenceMix,
        sentimentClass: dto.sentimentClass,
        source: dto.energySource,
      },
    });

    return dto;
  } catch (error) {
    console.error('Database reanalyzeCompositionEnergy failed:', error);
    throw new Error('Failed to store updated energy reading.', {
      cause: error,
    });
  }
}

export async function recordAbuseReport(
  compositionId: string,
  reason: string,
  actor: VisitorIdentity | undefined,
  worldId = ASTRONYMIC_WORLD_ID
): Promise<void> {
  try {
    const cleanReason = reason.trim().slice(0, 300);
    if (!cleanReason) {
      throw new ConflictError('Please provide a brief reason.', 400);
    }
    await db.insert(abuseReports).values({
      worldId,
      compositionId,
      reporterVisitorId: actor?.id ?? null,
      reason: cleanReason,
    });
  } catch (error) {
    if (error instanceof ConflictError) throw error;
    console.error('Database recordAbuseReport failed:', error);
    throw new Error('Failed to submit report.', { cause: error });
  }
}
