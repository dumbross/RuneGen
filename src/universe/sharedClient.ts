import { getOptionalIdToken } from '../lib/firebase';
import {
  ClusterId,
  CompositionKind,
  GlyphOverride,
  StarAccent,
  UniverseLink,
  UniverseMessage,
} from './messages';
import { ConstellationLayoutMode } from '../astronymic';
import {
  type CelestialEntity,
  type PhysicsTickPayload,
} from './celestialPhysics';

export interface VisitorIdentity {
  id: string;
  kind: 'anonymous' | 'authenticated';
  firebaseUid: string | null;
  email: string | null;
  displayAlias: string | null;
}

export interface SharedUniverseSnapshot {
  worldId: string;
  onlineCount: number;
  simTick: number;
  compositions: UniverseMessage[];
  links: UniverseLink[];
  celestialEntities: CelestialEntity[];
}

export interface CompositionHistoryEvent {
  id: number;
  eventType: string;
  actorVisitorId: string | null;
  occurredAt: number;
  snapshot: Record<string, unknown>;
}

export interface ArchivedComposition {
  id: string;
  title: string;
  text: string;
  kind: CompositionKind;
  cluster: ClusterId;
  accent: StarAccent;
  authorAlias: string | null;
  energy: number;
  sentimentClass: UniverseMessage['sentimentClass'];
  lifecycleState: UniverseMessage['lifecycleState'];
  archivedAt: number;
  consumedByName: string | null;
}

export interface UniverseArchiveEvent {
  id: number;
  eventType: string;
  compositionId: string | null;
  occurredAt: number;
  title: string;
  detail: string;
}

export interface CompositionConsumedEvent {
  consumedId: string;
  title: string;
  position: [number, number, number];
  entityId: string;
  entityName: string;
  entityPosition: [number, number, number];
  remnants: UniverseMessage[];
  removedLinkIds: string[];
}

export interface CompositionCoalescedEvent {
  mergedIds: [string, string];
  composition: UniverseMessage;
  midpoint: [number, number, number];
  removedLinkIds: string[];
}

export interface CreateCompositionPayload {
  title: string;
  text: string;
  kind?: CompositionKind;
  cluster: ClusterId;
  layoutMode: ConstellationLayoutMode;
  seedOffset: number;
  position: [number, number, number];
  accent: StarAccent;
  authorNote?: string;
  glyphOverrides?: Record<number, GlyphOverride>;
}

export interface UpdateCompositionPayload {
  title?: string;
  text?: string;
  kind?: CompositionKind;
  cluster?: ClusterId;
  layoutMode?: ConstellationLayoutMode;
  seedOffset?: number;
  position?: [number, number, number];
  accent?: StarAccent;
  authorNote?: string | null;
  glyphOverrides?: Record<number, GlyphOverride> | null;
  expectedVersion?: number;
}

export interface SharedApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
  conflict?: boolean;
  latest?: UniverseMessage;
}

// Held strictly in JS memory (never localStorage or sessionStorage)
let inMemoryVisitorToken: string | null = null;

export function getInMemoryVisitorToken(): string | null {
  return inMemoryVisitorToken;
}

export function clearInMemoryVisitorToken(): void {
  inMemoryVisitorToken = null;
}

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const idToken = await getOptionalIdToken();
  if (idToken) {
    headers['Authorization'] = `Bearer ${idToken}`;
  }
  if (inMemoryVisitorToken) {
    headers['X-Visitor-Token'] = inMemoryVisitorToken;
  }
  return headers;
}

async function parseJsonSafe(res: Response): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function initVisitorSession(
  displayAlias?: string
): Promise<SharedApiResult<{ visitor: VisitorIdentity }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/session', {
      method: 'POST',
      headers,
      body: JSON.stringify(displayAlias ? { displayAlias } : {}),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Session error.',
      };
    }
    const visitor = body.visitor as VisitorIdentity;
    if (typeof body.visitorToken === 'string') {
      inMemoryVisitorToken = body.visitorToken;
    } else if (visitor?.kind === 'authenticated') {
      inMemoryVisitorToken = null;
    }
    return { ok: true, status: res.status, data: { visitor } };
  } catch {
    return { ok: false, status: 0, error: 'Unable to reach shared universe.' };
  }
}

export async function claimAnonymousWork(
  anonymousVisitorToken: string
): Promise<SharedApiResult<{ claimedCount: number }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/session/claim', {
      method: 'POST',
      headers,
      body: JSON.stringify({ anonymousVisitorToken }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Claim failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { claimedCount: Number(body.claimedCount ?? 0) },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not claim creations.' };
  }
}

export async function updateAttributionAlias(
  displayAlias: string
): Promise<SharedApiResult<{ visitor: VisitorIdentity }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/session/alias', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ displayAlias }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Update failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { visitor: body.visitor as VisitorIdentity },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not update alias.' };
  }
}

export async function fetchSharedUniverse(): Promise<
  SharedApiResult<SharedUniverseSnapshot>
> {
  try {
    const res = await fetch('/api/universe');
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Load failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: {
        worldId: String(body.worldId ?? 'astronymic'),
        onlineCount: Number(body.onlineCount ?? 1),
        simTick: Number(body.simTick ?? 0),
        compositions: Array.isArray(body.compositions)
          ? (body.compositions as UniverseMessage[])
          : [],
        links: Array.isArray(body.links) ? (body.links as UniverseLink[]) : [],
        celestialEntities: Array.isArray(body.celestialEntities)
          ? (body.celestialEntities as CelestialEntity[])
          : [],
      },
    };
  } catch {
    return { ok: false, status: 0, error: 'Unable to reach shared universe.' };
  }
}

export async function publishSharedComposition(
  payload: CreateCompositionPayload
): Promise<SharedApiResult<{ composition: UniverseMessage }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/compositions', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Publish failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { composition: body.composition as UniverseMessage },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not publish composition.' };
  }
}

export async function importLocalCompositions(
  items: CreateCompositionPayload[]
): Promise<SharedApiResult<{ compositions: UniverseMessage[] }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/compositions/import', {
      method: 'POST',
      headers,
      body: JSON.stringify({ items }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Import failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: {
        compositions: Array.isArray(body.compositions)
          ? (body.compositions as UniverseMessage[])
          : [],
      },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not import creations.' };
  }
}

export async function patchSharedComposition(
  id: string,
  patch: UpdateCompositionPayload
): Promise<SharedApiResult<{ composition: UniverseMessage }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch(`/api/compositions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patch),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        conflict: res.status === 423 || res.status === 409,
        latest: body.composition as UniverseMessage | undefined,
        error: typeof body.error === 'string' ? body.error : 'Update failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { composition: body.composition as UniverseMessage },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not save changes.' };
  }
}

export async function setSharedLock(
  id: string,
  action: 'acquire' | 'release'
): Promise<SharedApiResult<{ composition: UniverseMessage }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch(`/api/compositions/${encodeURIComponent(id)}/lock`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        conflict: res.status === 423 || res.status === 409,
        latest: body.composition as UniverseMessage | undefined,
        error:
          typeof body.error === 'string'
            ? body.error
            : 'Unable to acquire edit lock.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { composition: body.composition as UniverseMessage },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not update edit lock.' };
  }
}

export async function removeSharedComposition(
  id: string
): Promise<SharedApiResult<{ archivedId: string }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch(`/api/compositions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Remove failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { archivedId: String(body.archivedId ?? id) },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not remove composition.' };
  }
}

export async function toggleSharedLink(
  sourceId: string,
  targetId: string
): Promise<
  SharedApiResult<
    | { action: 'created'; link: UniverseLink }
    | { action: 'deleted'; linkId: string }
  >
> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/links/toggle', {
      method: 'POST',
      headers,
      body: JSON.stringify({ sourceId, targetId }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Bridge error.',
      };
    }
    if (body.action === 'created') {
      return {
        ok: true,
        status: res.status,
        data: { action: 'created', link: body.link as UniverseLink },
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { action: 'deleted', linkId: String(body.linkId ?? '') },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not update celestial bridge.' };
  }
}

export async function fetchCompositionHistory(
  id: string
): Promise<SharedApiResult<{ events: CompositionHistoryEvent[] }>> {
  try {
    const res = await fetch(
      `/api/compositions/${encodeURIComponent(id)}/history`
    );
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'History error.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: {
        events: Array.isArray(body.events)
          ? (body.events as CompositionHistoryEvent[])
          : [],
      },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not load history.' };
  }
}

export async function refineCompositionEnergy(
  id: string
): Promise<SharedApiResult<{ composition: UniverseMessage }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch(
      `/api/compositions/${encodeURIComponent(id)}/energy`,
      {
        method: 'POST',
        headers,
      }
    );
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          typeof body.error === 'string'
            ? body.error
            : 'Nuance analysis failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { composition: body.composition as UniverseMessage },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not reach nuance service.' };
  }
}

export async function fetchUniverseArchive(): Promise<
  SharedApiResult<{
    consumed: ArchivedComposition[];
    events: UniverseArchiveEvent[];
  }>
> {
  try {
    const res = await fetch('/api/archive');
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Archive error.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: {
        consumed: Array.isArray(body.consumed)
          ? (body.consumed as ArchivedComposition[])
          : [],
        events: Array.isArray(body.events)
          ? (body.events as UniverseArchiveEvent[])
          : [],
      },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not load archive.' };
  }
}

export async function restoreArchivedComposition(
  id: string
): Promise<SharedApiResult<{ composition: UniverseMessage }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch(`/api/archive/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
      headers,
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error:
          typeof body.error === 'string' ? body.error : 'Restore failed.',
      };
    }
    return {
      ok: true,
      status: res.status,
      data: { composition: body.composition as UniverseMessage },
    };
  } catch {
    return { ok: false, status: 0, error: 'Could not restore constellation.' };
  }
}

export async function reportCompositionAbuse(
  compositionId: string,
  reason: string
): Promise<SharedApiResult<{ ok: boolean }>> {
  try {
    const headers = await buildAuthHeaders();
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers,
      body: JSON.stringify({ compositionId, reason }),
    });
    const body = await parseJsonSafe(res);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: typeof body.error === 'string' ? body.error : 'Report failed.',
      };
    }
    return { ok: true, status: res.status, data: { ok: true } };
  } catch {
    return { ok: false, status: 0, error: 'Could not submit report.' };
  }
}

export interface UniverseSocketHandlers {
  onPresenceCount: (count: number) => void;
  onCompositionCreated: (composition: UniverseMessage) => void;
  onCompositionUpdated: (composition: UniverseMessage) => void;
  onCompositionArchived: (id: string) => void;
  onCompositionConsumed?: (event: CompositionConsumedEvent) => void;
  onCompositionCoalesced?: (event: CompositionCoalescedEvent) => void;
  onLinkCreated: (link: UniverseLink) => void;
  onLinkDeleted: (id: string) => void;
  onPhysicsTick?: (tick: PhysicsTickPayload) => void;
  onReconnect: () => void;
}

export function connectUniverseSocket(
  handlers: UniverseSocketHandlers
): () => void {
  let disposed = false;
  let socket: WebSocket | null = null;
  let retryDelay = 1000;
  let hasConnectedOnce = false;
  let retryTimer: number | null = null;

  const connect = () => {
    if (disposed) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;

    try {
      socket = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      retryDelay = 1000;
      if (hasConnectedOnce) {
        handlers.onReconnect();
      }
      hasConnectedOnce = true;
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        switch (msg.type) {
          case 'presence:count':
            if (typeof msg.count === 'number') {
              handlers.onPresenceCount(msg.count);
            }
            break;
          case 'composition:created':
            if (msg.composition) {
              handlers.onCompositionCreated(msg.composition as UniverseMessage);
            }
            break;
          case 'composition:updated':
            if (msg.composition) {
              handlers.onCompositionUpdated(msg.composition as UniverseMessage);
            }
            break;
          case 'composition:archived':
            if (typeof msg.id === 'string') {
              handlers.onCompositionArchived(msg.id);
            }
            break;
          case 'composition:consumed':
            if (
              handlers.onCompositionConsumed &&
              typeof msg.consumedId === 'string'
            ) {
              handlers.onCompositionConsumed({
                consumedId: msg.consumedId,
                title: String(msg.title ?? 'Untitled'),
                position: Array.isArray(msg.position)
                  ? (msg.position as [number, number, number])
                  : [0, 0, 0],
                entityId: String(msg.entityId ?? ''),
                entityName: String(msg.entityName ?? 'Nyx Singularity'),
                entityPosition: Array.isArray(msg.entityPosition)
                  ? (msg.entityPosition as [number, number, number])
                  : [0, 0, 0],
                remnants: Array.isArray(msg.remnants)
                  ? (msg.remnants as UniverseMessage[])
                  : [],
                removedLinkIds: Array.isArray(msg.removedLinkIds)
                  ? (msg.removedLinkIds as string[])
                  : [],
              });
            }
            break;
          case 'composition:coalesced':
            if (
              handlers.onCompositionCoalesced &&
              Array.isArray(msg.mergedIds) &&
              msg.mergedIds.length === 2 &&
              msg.composition
            ) {
              handlers.onCompositionCoalesced({
                mergedIds: [
                  String(msg.mergedIds[0]),
                  String(msg.mergedIds[1]),
                ],
                composition: msg.composition as UniverseMessage,
                midpoint: Array.isArray(msg.midpoint)
                  ? (msg.midpoint as [number, number, number])
                  : [0, 0, 0],
                removedLinkIds: Array.isArray(msg.removedLinkIds)
                  ? (msg.removedLinkIds as string[])
                  : [],
              });
            }
            break;
          case 'link:created':
            if (msg.link) {
              handlers.onLinkCreated(msg.link as UniverseLink);
            }
            break;
          case 'link:deleted':
            if (typeof msg.id === 'string') {
              handlers.onLinkDeleted(msg.id);
            }
            break;
          case 'physics:tick':
            if (handlers.onPhysicsTick && typeof msg.tick === 'number') {
              handlers.onPhysicsTick({
                tick: msg.tick,
                dt: typeof msg.dt === 'number' ? msg.dt : 0.5,
                compositions: Array.isArray(msg.compositions)
                  ? (msg.compositions as PhysicsTickPayload['compositions'])
                  : [],
                entities: Array.isArray(msg.entities)
                  ? (msg.entities as PhysicsTickPayload['entities'])
                  : [],
              });
            }
            break;
        }
      } catch {
        // Ignore malformed websocket frames
      }
    };

    socket.onclose = () => {
      if (!disposed) {
        scheduleReconnect();
      }
    };

    socket.onerror = () => {
      // onclose will trigger reconnect
    };
  };

  const scheduleReconnect = () => {
    if (disposed || retryTimer !== null) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      connect();
    }, retryDelay);
    retryDelay = Math.min(10000, Math.round(retryDelay * 1.6));
  };

  connect();

  return () => {
    disposed = true;
    if (retryTimer !== null) {
      window.clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (socket) {
      socket.close();
      socket = null;
    }
  };
}
