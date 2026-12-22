import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import { createServer as createViteServer } from 'vite';
import {
  ASTRONYMIC_WORLD_ID,
  ConflictError,
  archiveComposition,
  claimAnonymousVisitorCreations,
  createAnonymousVisitor,
  createComposition,
  listCompositionHistory,
  listUniverseArchive,
  listUniverseState,
  reanalyzeCompositionEnergy,
  recordAbuseReport,
  restoreConsumedComposition,
  setCompositionLock,
  toggleCompositionLink,
  updateComposition,
  updateVisitorAlias,
  type CreateCompositionInput,
} from './src/db/universeStore.ts';
import {
  issueVisitorToken,
  rateLimitWrites,
  requireAuthenticated,
  requireVisitor,
  resolveVisitor,
  verifyVisitorToken,
  type VisitorRequest,
} from './src/middleware/auth.ts';
import { UniversePhysicsEngine } from './src/server/physicsEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env['NODE_ENV'] === 'production';
const PORT = Number(process.env['PORT'] || 3000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  const httpServer = http.createServer(app);

  // Real-time WebSocket hub on the same port (3000)
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
  const clients = new Set<WebSocket>();

  const broadcast = (payload: Record<string, unknown>) => {
    const serialized = JSON.stringify(payload);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  };

  const broadcastPresence = () => {
    broadcast({ type: 'presence:count', count: clients.size });
  };

  const physicsEngine = new UniversePhysicsEngine(ASTRONYMIC_WORLD_ID);

  wss.on('connection', (ws) => {
    clients.add(ws);
    broadcastPresence();

    ws.on('close', () => {
      clients.delete(ws);
      broadcastPresence();
    });

    ws.on('error', () => {
      clients.delete(ws);
    });
  });

  // Start authoritative fixed-timestep celestial physics tick loop (1.25 Hz while visitors are connected)
  physicsEngine.start({
    getClientCount: () => clients.size,
    broadcast,
  });

  // === REST API Routes (Mounted BEFORE Vite middlewares) ===

  // 1. Visitor Session (Anonymous or Authenticated Google User)
  app.post('/api/session', resolveVisitor, async (req: VisitorRequest, res) => {
    try {
      if (req.visitor) {
        const visitorToken =
          req.visitor.kind === 'anonymous'
            ? issueVisitorToken(req.visitor.id)
            : undefined;
        res.json({ visitor: req.visitor, visitorToken });
        return;
      }

      const alias =
        typeof req.body?.displayAlias === 'string'
          ? req.body.displayAlias
          : undefined;
      const created = await createAnonymousVisitor(alias);
      const visitorToken = issueVisitorToken(created.id);
      res.status(201).json({ visitor: created, visitorToken });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Session error';
      res.status(500).json({ error: msg });
    }
  });

  // 2. Claim anonymous session creations after signing in with Google
  app.post(
    '/api/session/claim',
    resolveVisitor,
    requireAuthenticated,
    async (req: VisitorRequest, res) => {
      try {
        const anonToken =
          typeof req.body?.anonymousVisitorToken === 'string'
            ? req.body.anonymousVisitorToken
            : '';
        const anonId = verifyVisitorToken(anonToken);
        if (!anonId) {
          res.json({ claimedCount: 0 });
          return;
        }
        const claimedCount = await claimAnonymousVisitorCreations(
          anonId,
          req.visitor!
        );
        res.json({ claimedCount });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Claim failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 3. Optional subtle attribution alias update
  app.patch(
    '/api/session/alias',
    resolveVisitor,
    requireVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const alias =
          typeof req.body?.displayAlias === 'string'
            ? req.body.displayAlias
            : '';
        const updated = await updateVisitorAlias(req.visitor!.id, alias);
        if (!updated) {
          res.status(400).json({ error: 'Please provide a valid alias.' });
          return;
        }
        res.json({ visitor: updated });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Update failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 4. Fetch shared universe snapshot (open to all visitors without login)
  app.get('/api/universe', async (_req, res) => {
    try {
      const rawState = await listUniverseState(ASTRONYMIC_WORLD_ID);
      await physicsEngine.ensureInitialized(rawState);
      const state = physicsEngine.overlayLiveState(rawState);
      res.json({
        worldId: ASTRONYMIC_WORLD_ID,
        onlineCount: clients.size,
        simTick: state.simTick,
        compositions: state.compositions,
        links: state.links,
        celestialEntities: state.celestialEntities,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Load failed';
      res.status(500).json({ error: msg });
    }
  });

  // 5. Publish a new composition or loose glyph
  app.post(
    '/api/compositions',
    resolveVisitor,
    requireVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const created = await createComposition(
          req.body as CreateCompositionInput,
          req.visitor!,
          ASTRONYMIC_WORLD_ID
        );
        physicsEngine.syncComposition(created);
        broadcast({ type: 'composition:created', composition: created });
        res.status(201).json({ composition: created });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Create failed';
        const status = msg.includes('at least one letter') ? 400 : 500;
        res.status(status).json({ error: msg });
      }
    }
  );

  // 6. Batch cast existing local creations into the shared universe
  app.post(
    '/api/compositions/import',
    resolveVisitor,
    requireVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const items = Array.isArray(req.body?.items)
          ? (req.body.items as CreateCompositionInput[]).slice(0, 20)
          : [];
        const createdList = [];
        for (const item of items) {
          const created = await createComposition(
            item,
            req.visitor!,
            ASTRONYMIC_WORLD_ID
          );
          physicsEngine.syncComposition(created);
          broadcast({ type: 'composition:created', composition: created });
          createdList.push(created);
        }
        res.status(201).json({ compositions: createdList });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Import failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 7. Update composition (text, layout, glyph overrides, 3D position)
  app.patch(
    '/api/compositions/:id',
    resolveVisitor,
    requireVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const updated = await updateComposition(
          String(req.params.id),
          req.body ?? {},
          req.visitor!,
          ASTRONYMIC_WORLD_ID
        );
        physicsEngine.syncComposition(updated);
        broadcast({ type: 'composition:updated', composition: updated });
        res.json({ composition: updated });
      } catch (err) {
        if (err instanceof ConflictError) {
          res.status(err.statusCode).json({
            error: err.message,
            composition: err.latest,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Update failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 8. Soft edit lock acquire / release
  app.post(
    '/api/compositions/:id/lock',
    resolveVisitor,
    requireVisitor,
    async (req: VisitorRequest, res) => {
      try {
        const action = req.body?.action === 'release' ? 'release' : 'acquire';
        const updated = await setCompositionLock(
          String(req.params.id),
          action,
          req.visitor!,
          ASTRONYMIC_WORLD_ID
        );
        physicsEngine.syncComposition(updated);
        broadcast({ type: 'composition:updated', composition: updated });
        res.json({ composition: updated });
      } catch (err) {
        if (err instanceof ConflictError) {
          res.status(err.statusCode).json({
            error: err.message,
            composition: err.latest,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Lock failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 9. Remove (soft-archive with immutable historical snapshot)
  app.delete(
    '/api/compositions/:id',
    resolveVisitor,
    requireVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const { archivedId } = await archiveComposition(
          String(req.params.id),
          req.visitor!,
          ASTRONYMIC_WORLD_ID
        );
        physicsEngine.removeComposition(archivedId);
        broadcast({ type: 'composition:archived', id: archivedId });
        res.json({ archivedId });
      } catch (err) {
        if (err instanceof ConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Remove failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 10. Composition History Log (read-only)
  app.get('/api/compositions/:id/history', async (req, res) => {
    try {
      const events = await listCompositionHistory(
        String(req.params.id),
        ASTRONYMIC_WORLD_ID
      );
      res.json({ events });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'History error';
      res.status(500).json({ error: msg });
    }
  });

  // 10b. On-demand Gemini Nuance Energy Re-reading (server-side @google/genai)
  app.post(
    '/api/compositions/:id/energy',
    resolveVisitor,
    requireVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const updated = await reanalyzeCompositionEnergy(
          String(req.params.id),
          req.visitor!,
          ASTRONYMIC_WORLD_ID
        );
        physicsEngine.syncComposition(updated);
        broadcast({ type: 'composition:updated', composition: updated });
        res.json({ composition: updated });
      } catch (err) {
        if (err instanceof ConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        const msg =
          err instanceof Error ? err.message : 'Nuance analysis failed.';
        const status = msg.includes('GEMINI_API_KEY') ? 503 : 502;
        res.status(status).json({ error: msg });
      }
    }
  );

  // 11. Toggle celestial bridge between two compositions
  app.post(
    '/api/links/toggle',
    resolveVisitor,
    requireVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const sourceId = String(req.body?.sourceId ?? '');
        const targetId = String(req.body?.targetId ?? '');
        if (!sourceId || !targetId) {
          res.status(400).json({ error: 'sourceId and targetId are required.' });
          return;
        }
        const result = await toggleCompositionLink(
          sourceId,
          targetId,
          req.visitor!,
          ASTRONYMIC_WORLD_ID
        );
        if (result.action === 'created') {
          physicsEngine.syncLinkCreated(result.link);
          broadcast({ type: 'link:created', link: result.link });
        } else {
          physicsEngine.syncLinkDeleted(result.linkId);
          broadcast({ type: 'link:deleted', id: result.linkId });
        }
        res.json(result);
      } catch (err) {
        if (err instanceof ConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Bridge error';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 12. Genuine Abuse Report safety valve
  app.post(
    '/api/reports',
    resolveVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const compositionId = String(req.body?.compositionId ?? '');
        const reason = String(req.body?.reason ?? '');
        if (!compositionId || !reason.trim()) {
          res
            .status(400)
            .json({ error: 'compositionId and reason are required.' });
          return;
        }
        await recordAbuseReport(
          compositionId,
          reason,
          req.visitor,
          ASTRONYMIC_WORLD_ID
        );
        res.status(201).json({ ok: true });
      } catch (err) {
        if (err instanceof ConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Report failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // 13. Universe Archive & Event Memory Ledger (Stage 6)
  app.get('/api/archive', async (_req, res) => {
    try {
      const archive = await listUniverseArchive(ASTRONYMIC_WORLD_ID);
      res.json(archive);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Archive load failed';
      res.status(500).json({ error: msg });
    }
  });

  // 14. Restore a consumed/archived constellation into active space in 'forming' state
  app.post(
    '/api/archive/:id/restore',
    resolveVisitor,
    rateLimitWrites,
    async (req: VisitorRequest, res) => {
      try {
        const restored = await restoreConsumedComposition(
          String(req.params.id),
          req.visitor,
          ASTRONYMIC_WORLD_ID
        );
        physicsEngine.syncComposition(restored);
        broadcast({ type: 'composition:created', composition: restored });
        res.json({ composition: restored });
      } catch (err) {
        if (err instanceof ConflictError) {
          res.status(err.statusCode).json({ error: err.message });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Restore failed';
        res.status(500).json({ error: msg });
      }
    }
  );

  // === Mount Vite Middleware (Dev) or Static Dist (Prod) ===
  if (isProduction) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`RuneGenerator shared universe server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
