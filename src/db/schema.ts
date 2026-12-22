import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const worlds = pgTable('worlds', {
  id: text('id').primaryKey(), // e.g., 'astronymic', 'rune_pool', 'willow_grove', 'classic_type'
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  simTick: integer('sim_tick').notNull().default(0),
  simConfig: jsonb('sim_config').$type<Record<string, unknown>>(),
  lastSimulatedAt: timestamp('last_simulated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const visitors = pgTable('visitors', {
  id: text('id').primaryKey(), // UUID
  kind: text('kind').notNull().default('anonymous'), // 'anonymous' | 'authenticated'
  firebaseUid: text('firebase_uid').unique(),
  email: text('email'),
  displayAlias: text('display_alias'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  lastSeenAt: timestamp('last_seen_at').defaultNow().notNull(),
});

export const compositions = pgTable(
  'compositions',
  {
    id: text('id').primaryKey(),
    worldId: text('world_id')
      .references(() => worlds.id, { onDelete: 'cascade' })
      .notNull()
      .default('astronymic'),
    kind: text('kind').notNull().default('constellation'), // 'constellation' | 'loose_glyph'
    title: text('title').notNull(),
    rawText: text('raw_text').notNull(),
    cluster: text('cluster').notNull().default('personal'),
    layoutMode: text('layout_mode').notNull().default('branching'),
    seedOffset: integer('seed_offset').notNull().default(0),
    posX: doublePrecision('pos_x').notNull().default(0),
    posY: doublePrecision('pos_y').notNull().default(0),
    posZ: doublePrecision('pos_z').notNull().default(0),
    velX: doublePrecision('vel_x').notNull().default(0),
    velY: doublePrecision('vel_y').notNull().default(0),
    velZ: doublePrecision('vel_z').notNull().default(0),
    sectorX: integer('sector_x').notNull().default(0),
    sectorY: integer('sector_y').notNull().default(0),
    sectorZ: integer('sector_z').notNull().default(0),
    accent: text('accent').notNull().default('celestial'),
    authorNote: text('author_note'),
    glyphOverrides: jsonb('glyph_overrides').$type<
      Record<
        number,
        {
          offset?: [number, number, number];
          scale?: number;
          accent?: string;
        }
      >
    >(),
    mass: doublePrecision('mass').notNull().default(1),
    energy: doublePrecision('energy').notNull().default(0),
    energyConfidence: doublePrecision('energy_confidence').notNull().default(0),
    valenceMix: doublePrecision('valence_mix').notNull().default(0),
    sentimentClass: text('sentiment_class').notNull().default('neutral'),
    energyMeta: jsonb('energy_meta').$type<{
      rationale: string;
      signals: string[];
      source: 'linguistic' | 'gemini';
    }>(),
    distortion: doublePrecision('distortion').notNull().default(0),
    lifecycleState: text('lifecycle_state').notNull().default('stable'),
    authorVisitorId: text('author_visitor_id').references(() => visitors.id, {
      onDelete: 'set null',
    }),
    authorAlias: text('author_alias'),
    isSeeded: boolean('is_seeded').notNull().default(false),
    editLockVisitorId: text('edit_lock_visitor_id'),
    editLockExpiresAt: timestamp('edit_lock_expires_at'),
    version: integer('version').notNull().default(1),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_compositions_world_active').on(table.worldId, table.isArchived),
    index('idx_compositions_sector').on(
      table.worldId,
      table.sectorX,
      table.sectorY,
      table.sectorZ
    ),
  ]
);

export const compositionLinks = pgTable(
  'composition_links',
  {
    id: text('id').primaryKey(),
    worldId: text('world_id')
      .references(() => worlds.id, { onDelete: 'cascade' })
      .notNull()
      .default('astronymic'),
    sourceId: text('source_id')
      .references(() => compositions.id, { onDelete: 'cascade' })
      .notNull(),
    targetId: text('target_id')
      .references(() => compositions.id, { onDelete: 'cascade' })
      .notNull(),
    kind: text('kind').notNull().default('bridge'),
    createdByVisitorId: text('created_by_visitor_id').references(
      () => visitors.id,
      { onDelete: 'set null' }
    ),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_links_world').on(table.worldId)]
);

export const celestialEntities = pgTable('celestial_entities', {
  id: text('id').primaryKey(),
  worldId: text('world_id')
    .references(() => worlds.id, { onDelete: 'cascade' })
    .notNull()
    .default('astronymic'),
  kind: text('kind').notNull(), // 'white_hole' | 'black_hole'
  name: text('name').notNull(),
  posX: doublePrecision('pos_x').notNull().default(0),
  posY: doublePrecision('pos_y').notNull().default(0),
  posZ: doublePrecision('pos_z').notNull().default(0),
  velX: doublePrecision('vel_x').notNull().default(0),
  velY: doublePrecision('vel_y').notNull().default(0),
  velZ: doublePrecision('vel_z').notNull().default(0),
  mass: doublePrecision('mass').notNull().default(10),
  influenceRadius: doublePrecision('influence_radius').notNull().default(18),
  eventHorizonRadius: doublePrecision('event_horizon_radius')
    .notNull()
    .default(2.5),
  energyOutput: doublePrecision('energy_output').notNull().default(0),
  state: text('state').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const universeEvents = pgTable(
  'universe_events',
  {
    id: serial('id').primaryKey(),
    worldId: text('world_id')
      .references(() => worlds.id, { onDelete: 'cascade' })
      .notNull()
      .default('astronymic'),
    eventType: text('event_type').notNull(), // 'created' | 'updated' | 'moved' | 'archived' | 'restored' | 'linked' | 'unlinked' | 'consumed'
    compositionId: text('composition_id'),
    actorVisitorId: text('actor_visitor_id'),
    snapshot: jsonb('snapshot').$type<Record<string, unknown>>().notNull(),
    occurredAt: timestamp('occurred_at').defaultNow().notNull(),
  },
  (table) => [index('idx_events_world_time').on(table.worldId, table.occurredAt)]
);

export const abuseReports = pgTable('abuse_reports', {
  id: serial('id').primaryKey(),
  worldId: text('world_id').notNull().default('astronymic'),
  compositionId: text('composition_id').notNull(),
  reporterVisitorId: text('reporter_visitor_id'),
  reason: text('reason').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
