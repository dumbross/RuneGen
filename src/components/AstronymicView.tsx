import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  Eye,
  EyeOff,
  Flag,
  Link2,
  LogIn,
  LogOut,
  Move,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlink,
  Upload,
  User,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  ASTRONYMIC_CONSONANTS,
  ASTRONYMIC_VOWELS,
  ConstellationLayoutMode,
  exportAstronymicHandoutPng,
  exportAstronymicHandoutSvg,
} from '../astronymic';
import { auth, logOut, signInWithGoogle } from '../lib/firebase';
import { RuneStyle } from '../runeStyle';
import {
  CameraFlightTarget,
  CameraNavReadout,
  ComposePhase,
  UniverseCanvas,
  UniverseMode,
  UniversePhysicsBridge,
} from '../universe/UniverseCanvas';
import {
  DEFAULT_CELESTIAL_ENTITIES,
  type CelestialEntity,
} from '../universe/celestialPhysics';
import {
  buildMessageGeometry3D,
  splitAstronymicWords,
  tokenizeAstronymicText,
} from '../universe/astronymicGeometry3d';
import {
  ClusterId,
  DEFAULT_VISUAL_SETTINGS,
  GlyphOverride,
  STAR_ACCENT_PALETTE,
  StarAccent,
  UNIVERSE_CLUSTERS,
  UniverseLink,
  UniverseMessage,
  UniverseVisualSettings,
  computeNextCelestialPosition,
  getUnmigratedLocalCreations,
  loadUniverseLinks,
  loadUniverseMessages,
  loadVisualSettings,
  markLocalCreationsMigrated,
  replaceLetterAtCharIndex,
  saveUniverseLinks,
  saveUniverseMessages,
  saveVisualSettings,
} from '../universe/messages';
import {
  EnergyReading,
  analyzeTextEnergyDeterministic,
  getEnergyVisualProfile,
  getSentimentDisplayLabel,
  normalizeEnergyReading,
} from '../universe/sentimentEnergy';
import {
  type LifecycleState,
  getLifecycleMeta,
  normalizeLifecycleState,
} from '../universe/lifecycle';
import {
  type EmergentRegion,
  analyzeEmergentField,
  getPolarityDisplayLabel,
} from '../universe/emergentField';
import { AstronymicAlphabetDrawer } from '../universe/AstronymicAlphabetDrawer';
import {
  ArchivedComposition,
  CompositionHistoryEvent,
  UniverseArchiveEvent,
  VisitorIdentity,
  claimAnonymousWork,
  clearInMemoryVisitorToken,
  connectUniverseSocket,
  fetchCompositionHistory,
  fetchSharedUniverse,
  fetchUniverseArchive,
  getInMemoryVisitorToken,
  importLocalCompositions,
  initVisitorSession,
  patchSharedComposition,
  publishSharedComposition,
  refineCompositionEnergy,
  removeSharedComposition,
  reportCompositionAbuse,
  restoreArchivedComposition,
  setSharedLock,
  toggleSharedLink,
  updateAttributionAlias,
} from '../universe/sharedClient';

interface AstronymicViewProps {
  runeStyle: RuneStyle;
  refreshSignal: number;
}

const OVERVIEW_CAMERA: [number, number, number] = [0, 6, 42];
const OVERVIEW_TARGET: [number, number, number] = [0, 0, -6];

const LAYOUT_MODES: { id: ConstellationLayoutMode; label: string }[] = [
  { id: 'branching', label: 'Branching' },
  { id: 'chain', label: 'Chain' },
  { id: 'linear', label: 'Linear' },
];

const ACCENT_OPTIONS: StarAccent[] = ['celestial', 'ice', 'violet', 'amber'];
const ALL_LETTERS = [...ASTRONYMIC_VOWELS, ...ASTRONYMIC_CONSONANTS].sort();

function formatDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

function toMessageEnergyFields(reading: EnergyReading) {
  return {
    energy: reading.energy,
    energyConfidence: reading.confidence,
    valenceMix: reading.valenceMix,
    sentimentClass: reading.sentimentClass,
    energyRationale: reading.rationale,
    energySignals: reading.signals,
    energySource: reading.source,
  };
}

export function AstronymicView({
  runeStyle,
  refreshSignal,
}: AstronymicViewProps) {
  const [messages, setMessages] = useState<UniverseMessage[]>(() =>
    loadUniverseMessages()
  );
  const [links, setLinks] = useState<UniverseLink[]>(() => loadUniverseLinks());
  const [celestialEntities, setCelestialEntities] = useState<CelestialEntity[]>(
    () => DEFAULT_CELESTIAL_ENTITIES
  );
  const [visualSettings, setVisualSettings] = useState<UniverseVisualSettings>(
    () => loadVisualSettings()
  );

  const [mode, setMode] = useState<UniverseMode>('explore');
  const [composePhase, setComposePhase] = useState<ComposePhase>('typing');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
    null
  );
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [selectedLiveDistortion, setSelectedLiveDistortion] = useState(0);
  const [selectedLiveLifecycle, setSelectedLiveLifecycle] =
    useState<LifecycleState>('active');
  const [selectedTransformProgress, setSelectedTransformProgress] = useState(0);
  const [selectedGlyphIndex, setSelectedGlyphIndex] = useState<number | null>(
    null
  );
  const [activeCluster, setActiveCluster] = useState<ClusterId | null>(null);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [showReadingOrder, setShowReadingOrder] = useState(false);

  // Spatial manipulation & celestial bridge states
  const [isMovingSelected, setIsMovingSelected] = useState(false);
  const [isLinkingMode, setIsLinkingMode] = useState(false);

  // Composition state
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [composeText, setComposeText] = useState('');
  const [composeTitle, setComposeTitle] = useState('');
  const [composeCluster, setComposeCluster] = useState<ClusterId>('personal');
  const [composeLayoutMode, setComposeLayoutMode] =
    useState<ConstellationLayoutMode>('branching');
  const [composeSeedOffset, setComposeSeedOffset] = useState(0);

  // Contextual overlays & dock state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFilter, setSearchFilter] = useState<
    'all' | 'mine' | 'glyphs' | 'archive'
  >('all');
  const [archiveConsumed, setArchiveConsumed] = useState<ArchivedComposition[]>(
    []
  );
  const [archiveEvents, setArchiveEvents] = useState<UniverseArchiveEvent[]>(
    []
  );
  const [isLoadingArchive, setIsLoadingArchive] = useState(false);
  const [restoringArchiveId, setRestoringArchiveId] = useState<string | null>(
    null
  );
  const [showAlphabet, setShowAlphabet] = useState(false);
  const [showAppearance, setShowAppearance] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Shared universe identity, real-time sync, and subtle drawers
  const [isSharedSynced, setIsSharedSynced] = useState(false);
  const [visitor, setVisitor] = useState<VisitorIdentity | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const [showIdentity, setShowIdentity] = useState(false);
  const [aliasInput, setAliasInput] = useState('');
  const [isSavingAlias, setIsSavingAlias] = useState(false);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [unmigratedLocal, setUnmigratedLocal] = useState<UniverseMessage[]>(() =>
    getUnmigratedLocalCreations()
  );
  const [isMigratingLocal, setIsMigratingLocal] = useState(false);

  // Level 2 Energy Reading, History & Report contextual panels
  const [showEnergyPanel, setShowEnergyPanel] = useState(false);
  const [isRefiningEnergy, setIsRefiningEnergy] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyEvents, setHistoryEvents] = useState<CompositionHistoryEvent[]>(
    []
  );
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  // Quiet inline error/event notice (shown only when needed)
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const [flightTarget, setFlightTarget] = useState<CameraFlightTarget | null>(
    null
  );
  const [navReadout, setNavReadout] = useState<CameraNavReadout>({
    ra: '00h 00m',
    dec: '+7.1°',
    dist: '48.4 ly',
  });

  const composeInputRef = useRef<HTMLTextAreaElement | null>(null);
  const physicsBridgeRef = useRef<UniversePhysicsBridge | null>(null);
  const visitorRef = useRef<VisitorIdentity | null>(null);
  const selectedMessageIdRef = useRef<string | null>(null);
  const draggingMessageIdRef = useRef<string | null>(null);
  const dragGraceTimerRef = useRef<number | null>(null);
  const positionPatchTimersRef = useRef<Record<string, number>>({});
  const pendingPositionsRef = useRef<Record<string, [number, number, number]>>(
    {}
  );
  const glyphPatchTimersRef = useRef<Record<string, number>>({});
  const isSharedSyncedRef = useRef(false);
  const showSearchRef = useRef(false);
  const searchFilterRef = useRef<'all' | 'mine' | 'glyphs' | 'archive'>('all');

  useEffect(() => {
    visitorRef.current = visitor;
  }, [visitor]);

  useEffect(() => {
    selectedMessageIdRef.current = selectedMessageId;
  }, [selectedMessageId]);

  useEffect(() => {
    isSharedSyncedRef.current = isSharedSynced;
  }, [isSharedSynced]);

  useEffect(() => {
    showSearchRef.current = showSearch;
  }, [showSearch]);

  useEffect(() => {
    searchFilterRef.current = searchFilter;
  }, [searchFilter]);

  const loadArchive = useCallback(async () => {
    setIsLoadingArchive(true);
    const res = await fetchUniverseArchive();
    setIsLoadingArchive(false);
    if (res.ok && res.data) {
      setArchiveConsumed(res.data.consumed);
      setArchiveEvents(res.data.events);
    }
  }, []);

  useEffect(() => {
    if (showSearch && searchFilter === 'archive') {
      void loadArchive();
    }
  }, [showSearch, searchFilter, loadArchive]);

  const showNotice = useCallback((text: string) => {
    setNotice(text);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 4500);
  }, []);

  const applySharedSnapshot = useCallback(
    (
      comps: UniverseMessage[],
      nextLinks: UniverseLink[],
      count: number,
      nextEntities?: CelestialEntity[]
    ) => {
      setMessages((prev) => {
        const discoveredSet = new Set(
          prev.filter((m) => m.discovered).map((m) => m.id)
        );
        return comps.map((c) => ({
          ...c,
          discovered: c.discovered || discoveredSet.has(c.id),
        }));
      });
      setLinks(nextLinks);
      if (nextEntities && nextEntities.length > 0) {
        setCelestialEntities(nextEntities);
      }
      setOnlineCount(Math.max(1, count));
      setIsSharedSynced(true);
    },
    []
  );

  const ensureVisitor = useCallback(async (): Promise<VisitorIdentity | null> => {
    if (visitorRef.current) return visitorRef.current;
    const res = await initVisitorSession();
    if (res.ok && res.data?.visitor) {
      setVisitor(res.data.visitor);
      setAliasInput(res.data.visitor.displayAlias ?? '');
      return res.data.visitor;
    }
    return null;
  }, []);

  // Load live shared universe, initialize visitor session, watch optional Google Sign-In, and connect WebSocket
  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      const [universeRes, sessionRes] = await Promise.all([
        fetchSharedUniverse(),
        initVisitorSession(),
      ]);
      if (!active) return;

      if (universeRes.ok && universeRes.data) {
        applySharedSnapshot(
          universeRes.data.compositions,
          universeRes.data.links,
          universeRes.data.onlineCount,
          universeRes.data.celestialEntities
        );
      }
      if (sessionRes.ok && sessionRes.data?.visitor) {
        setVisitor(sessionRes.data.visitor);
        setAliasInput(sessionRes.data.visitor.displayAlias ?? '');
      }
    };

    void loadInitial();

    let prevFirebaseUid: string | null = auth.currentUser?.uid ?? null;
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      const nextUid = user?.uid ?? null;
      if (nextUid === prevFirebaseUid) return;

      const prevAnonToken = getInMemoryVisitorToken();
      prevFirebaseUid = nextUid;

      if (!nextUid) {
        clearInMemoryVisitorToken();
      }

      const sessionRes = await initVisitorSession();
      if (!active) return;
      if (sessionRes.ok && sessionRes.data?.visitor) {
        setVisitor(sessionRes.data.visitor);
        setAliasInput(sessionRes.data.visitor.displayAlias ?? '');

        if (nextUid && prevAnonToken) {
          const claimRes = await claimAnonymousWork(prevAnonToken);
          if (active && claimRes.ok && (claimRes.data?.claimedCount ?? 0) > 0) {
            showNotice(
              `Linked ${claimRes.data!.claimedCount} earlier ${
                claimRes.data!.claimedCount === 1 ? 'creation' : 'creations'
              } to your account.`
            );
            const refreshed = await fetchSharedUniverse();
            if (active && refreshed.ok && refreshed.data) {
              applySharedSnapshot(
                refreshed.data.compositions,
                refreshed.data.links,
                refreshed.data.onlineCount,
                refreshed.data.celestialEntities
              );
            }
          }
        }
      }
    });

    const closeSocket = connectUniverseSocket({
      onPresenceCount: (count) => {
        if (active) setOnlineCount(Math.max(1, count));
      },
      onCompositionCreated: (comp) => {
        if (!active) return;
        setMessages((prev) => {
          const idx = prev.findIndex((m) => m.id === comp.id);
          if (idx >= 0) {
            return prev.map((m) =>
              m.id === comp.id ? { ...comp, discovered: m.discovered } : m
            );
          }
          return [comp, ...prev];
        });
      },
      onCompositionUpdated: (comp) => {
        if (!active) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== comp.id) return m;
            if (draggingMessageIdRef.current === comp.id) {
              return {
                ...comp,
                position: m.position,
                discovered: m.discovered,
              };
            }
            return { ...comp, discovered: m.discovered };
          })
        );
      },
      onCompositionArchived: (id) => {
        if (!active) return;
        setMessages((prev) => prev.filter((m) => m.id !== id));
        setLinks((prev) =>
          prev.filter((l) => l.sourceId !== id && l.targetId !== id)
        );
        if (selectedMessageIdRef.current === id) {
          setMode('explore');
          setSelectedMessageId(null);
          setSelectedGlyphIndex(null);
          setIsMovingSelected(false);
          setIsLinkingMode(false);
          showNotice('This constellation was removed by its creator.');
        }
      },
      onCompositionConsumed: (ev) => {
        if (!active) return;
        physicsBridgeRef.current?.triggerConsumptionBurst(
          ev.position,
          ev.entityPosition
        );
        setMessages((prev) => {
          const remaining = prev.filter((m) => m.id !== ev.consumedId);
          const existingIds = new Set(remaining.map((m) => m.id));
          const freshRemnants = ev.remnants.filter(
            (r) => !existingIds.has(r.id)
          );
          return freshRemnants.length > 0
            ? [...freshRemnants, ...remaining]
            : remaining;
        });
        const removedLinks = new Set(ev.removedLinkIds);
        setLinks((prev) =>
          prev.filter(
            (l) =>
              !removedLinks.has(l.id) &&
              l.sourceId !== ev.consumedId &&
              l.targetId !== ev.consumedId
          )
        );
        if (selectedMessageIdRef.current === ev.consumedId) {
          setMode('explore');
          setSelectedMessageId(null);
          setSelectedGlyphIndex(null);
          setIsMovingSelected(false);
          setIsLinkingMode(false);
        }
        const remNote =
          ev.remnants.length > 0
            ? ` ${ev.remnants.length} remnant ${ev.remnants.length === 1 ? 'glyph' : 'glyphs'} emerged.`
            : '';
        showNotice(
          `"${ev.title}" crossed ${ev.entityName}'s horizon — preserved in the Archive.${remNote}`
        );
        if (showSearchRef.current && searchFilterRef.current === 'archive') {
          void loadArchive();
        }
      },
      onCompositionCoalesced: (ev) => {
        if (!active) return;
        physicsBridgeRef.current?.triggerCoalesceBurst(ev.midpoint);
        const mergedSet = new Set(ev.mergedIds);
        setMessages((prev) => {
          const remaining = prev.filter((m) => !mergedSet.has(m.id));
          if (remaining.some((m) => m.id === ev.composition.id)) {
            return remaining.map((m) =>
              m.id === ev.composition.id
                ? { ...ev.composition, discovered: m.discovered }
                : m
            );
          }
          return [ev.composition, ...remaining];
        });
        const removedLinks = new Set(ev.removedLinkIds);
        setLinks((prev) =>
          prev.filter(
            (l) =>
              !removedLinks.has(l.id) &&
              !mergedSet.has(l.sourceId) &&
              !mergedSet.has(l.targetId)
          )
        );
        if (
          selectedMessageIdRef.current &&
          mergedSet.has(selectedMessageIdRef.current)
        ) {
          setSelectedMessageId(ev.composition.id);
          setSelectedGlyphIndex(null);
          setIsMovingSelected(false);
          setIsLinkingMode(false);
        }
        showNotice(
          `"${ev.composition.title}" coalesced spontaneously from drifting glyphs.`
        );
        if (showSearchRef.current && searchFilterRef.current === 'archive') {
          void loadArchive();
        }
      },
      onLinkCreated: (link) => {
        if (!active) return;
        setLinks((prev) =>
          prev.some((l) => l.id === link.id) ? prev : [...prev, link]
        );
      },
      onLinkDeleted: (linkId) => {
        if (!active) return;
        setLinks((prev) => prev.filter((l) => l.id !== linkId));
      },
      onPhysicsTick: (tick) => {
        if (!active) return;
        physicsBridgeRef.current?.applyPhysicsTick(tick);
        const selId = selectedMessageIdRef.current;
        if (selId) {
          const delta = tick.compositions.find((c) => c.id === selId);
          if (delta) {
            const nextPct = Math.round(delta.distortion * 100) / 100;
            setSelectedLiveDistortion((prev) =>
              Math.abs(prev - nextPct) >= 0.01 ? nextPct : prev
            );
            if (delta.lifecycleState) {
              const nextState = normalizeLifecycleState(delta.lifecycleState);
              setSelectedLiveLifecycle((prev) =>
                prev !== nextState ? nextState : prev
              );
            }
            if (typeof delta.transformProgress === 'number') {
              const nextTp = Math.round(delta.transformProgress * 100) / 100;
              setSelectedTransformProgress((prev) =>
                Math.abs(prev - nextTp) >= 0.02 ? nextTp : prev
              );
            }
          }
        }
      },
      onReconnect: () => {
        if (!active) return;
        void fetchSharedUniverse().then((res) => {
          if (active && res.ok && res.data) {
            applySharedSnapshot(
              res.data.compositions,
              res.data.links,
              res.data.onlineCount,
              res.data.celestialEntities
            );
          }
        });
      },
    });

    return () => {
      active = false;
      unsubAuth();
      closeSocket();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      if (dragGraceTimerRef.current !== null) {
        window.clearTimeout(dragGraceTimerRef.current);
      }
      Object.values(positionPatchTimersRef.current).forEach((t) =>
        window.clearTimeout(t)
      );
      Object.values(glyphPatchTimersRef.current).forEach((t) =>
        window.clearTimeout(t)
      );
    };
  }, [applySharedSnapshot, showNotice, loadArchive]);

  // Only persist local fallback storage when disconnected from shared universe
  useEffect(() => {
    if (!isSharedSynced) {
      saveUniverseMessages(messages);
    }
  }, [messages, isSharedSynced]);

  useEffect(() => {
    if (!isSharedSynced) {
      saveUniverseLinks(links);
    }
  }, [links, isSharedSynced]);

  useEffect(() => {
    saveVisualSettings(visualSettings);
  }, [visualSettings]);

  // Press 'H' outside text fields to toggle unobstructed gallery contemplation
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'h'
      ) {
        return;
      }
      if (mode === 'compose') return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      setDockCollapsed((prev) => !prev);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  const flyCamera = useCallback(
    (position: [number, number, number], target: [number, number, number]) => {
      setFlightTarget({ position, target, nonce: Date.now() + Math.random() });
    },
    []
  );

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMessageId) ?? null,
    [messages, selectedMessageId]
  );

  const selectedEntity = useMemo(
    () => celestialEntities.find((e) => e.id === selectedEntityId) ?? null,
    [celestialEntities, selectedEntityId]
  );

  useEffect(() => {
    if (!selectedMessageId) {
      setSelectedLiveDistortion(0);
      setSelectedLiveLifecycle('active');
      setSelectedTransformProgress(0);
      return;
    }
    const msg = messages.find((m) => m.id === selectedMessageId);
    const live =
      physicsBridgeRef.current?.getLiveCompositionDistortion(
        selectedMessageId
      ) ??
      msg?.distortion ??
      0;
    setSelectedLiveDistortion(Math.round(live * 100) / 100);

    const liveState =
      physicsBridgeRef.current?.getLiveCompositionLifecycle(
        selectedMessageId
      ) ?? normalizeLifecycleState(msg?.lifecycleState);
    setSelectedLiveLifecycle(liveState);

    const liveTp =
      physicsBridgeRef.current?.getLiveCompositionTransformProgress(
        selectedMessageId
      ) ??
      msg?.transformProgress ??
      0;
    setSelectedTransformProgress(Math.round(liveTp * 100) / 100);
  }, [selectedMessageId, messages]);

  const selectedGeometry = useMemo(() => {
    if (!selectedMessage) return null;
    return buildMessageGeometry3D(
      selectedMessage.text,
      selectedMessage.layoutMode,
      selectedMessage.seedOffset,
      visualSettings.spacing,
      selectedMessage.glyphOverrides
    );
  }, [selectedMessage, visualSettings.spacing]);

  const selectedGlyph = useMemo(() => {
    if (!selectedGeometry || selectedGlyphIndex === null) return null;
    return (
      selectedGeometry.glyphs.find((g) => g.charIndex === selectedGlyphIndex) ??
      null
    );
  }, [selectedGeometry, selectedGlyphIndex]);

  const selectedLinks = useMemo(() => {
    if (!selectedMessageId) return [];
    return links.filter(
      (l) => l.sourceId === selectedMessageId || l.targetId === selectedMessageId
    );
  }, [links, selectedMessageId]);

  // Re-arrange active constellation on right-click "New Layout"
  useEffect(() => {
    if (refreshSignal === 0) return;
    if (mode === 'compose') {
      setComposeSeedOffset((n) => n + 1);
    } else if (mode === 'inspect' && selectedMessageId) {
      const target = messages.find((m) => m.id === selectedMessageId);
      if (!target) return;
      const nextSeed = target.seedOffset + 1;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === selectedMessageId ? { ...m, seedOffset: nextSeed } : m
        )
      );
      if (isSharedSyncedRef.current) {
        void ensureVisitor().then(() =>
          patchSharedComposition(selectedMessageId, { seedOffset: nextSeed }).then(
            (res) => {
              if (!res.ok) {
                if (res.latest) {
                  setMessages((prev) =>
                    prev.map((m) =>
                      m.id === selectedMessageId
                        ? { ...res.latest!, discovered: m.discovered }
                        : m
                    )
                  );
                }
                if (res.error) showNotice(res.error);
              }
            }
          )
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  // Focus text input when entering compose typing mode
  useEffect(() => {
    if (mode === 'compose' && composePhase === 'typing') {
      const t = window.setTimeout(() => {
        composeInputRef.current?.focus();
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [mode, composePhase]);

  const flushPendingPositionAndReleaseLock = useCallback(
    (messageId: string | null) => {
      if (!messageId || !isSharedSyncedRef.current) return;
      const timer = positionPatchTimersRef.current[messageId];
      if (timer !== undefined) {
        window.clearTimeout(timer);
        delete positionPatchTimersRef.current[messageId];
      }
      const pendingPos = pendingPositionsRef.current[messageId];
      delete pendingPositionsRef.current[messageId];

      void ensureVisitor().then(async () => {
        if (pendingPos) {
          const res = await patchSharedComposition(messageId, {
            position: pendingPos,
          });
          if (!res.ok && res.latest) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === messageId
                  ? { ...res.latest!, discovered: m.discovered }
                  : m
              )
            );
            if (res.error) showNotice(res.error);
          }
        }
        await setSharedLock(messageId, 'release');
      });
    },
    [ensureVisitor, showNotice]
  );

  const handleReturnToUniverse = useCallback(() => {
    if (isMovingSelected && selectedMessageId) {
      flushPendingPositionAndReleaseLock(selectedMessageId);
    }
    setMode('explore');
    setComposePhase('typing');
    setSelectedMessageId(null);
    setSelectedEntityId(null);
    setSelectedGlyphIndex(null);
    setEditingMessageId(null);
    setActiveCluster(null);
    setIsMovingSelected(false);
    setIsLinkingMode(false);
    setShowReadingOrder(false);
    setShowEnergyPanel(false);
    setShowHistory(false);
    setShowReportForm(false);
    setDockCollapsed(false);
    flyCamera(OVERVIEW_CAMERA, OVERVIEW_TARGET);
  }, [
    flyCamera,
    isMovingSelected,
    selectedMessageId,
    flushPendingPositionAndReleaseLock,
  ]);

  const frameConstellation = useCallback(
    (msg: UniverseMessage) => {
      const geom = buildMessageGeometry3D(
        msg.text,
        msg.layoutMode,
        msg.seedOffset,
        visualSettings.spacing,
        msg.glyphOverrides
      );
      const dist = Math.max(7.2, geom.radius * 2.25);
      const [x, y, z] =
        physicsBridgeRef.current?.getLiveCompositionPosition(msg.id) ??
        msg.position;
      flyCamera([x, y + 0.35, z + dist], [x, y, z]);
    },
    [visualSettings.spacing, flyCamera]
  );

  const handleSelectEntity = useCallback(
    (entityId: string) => {
      const ent = celestialEntities.find((e) => e.id === entityId);
      if (!ent) return;
      if (isMovingSelected && selectedMessageId) {
        flushPendingPositionAndReleaseLock(selectedMessageId);
      }
      setSelectedMessageId(null);
      setSelectedGlyphIndex(null);
      setSelectedEntityId(entityId);
      setIsMovingSelected(false);
      setIsLinkingMode(false);
      setShowReadingOrder(false);
      setShowEnergyPanel(false);
      setShowHistory(false);
      setShowReportForm(false);
      setShowSearch(false);
      setShowIdentity(false);
      setMode('inspect');
      setDockCollapsed(false);

      const [x, y, z] =
        physicsBridgeRef.current?.getLiveEntityPosition(entityId) ??
        ent.position;
      flyCamera([x, y + 2.4, z + 15.5], [x, y, z]);
    },
    [
      celestialEntities,
      isMovingSelected,
      selectedMessageId,
      flushPendingPositionAndReleaseLock,
      flyCamera,
    ]
  );

  const handleFocusRegion = useCallback(
    (region: EmergentRegion) => {
      if (isMovingSelected && selectedMessageId) {
        flushPendingPositionAndReleaseLock(selectedMessageId);
      }
      setMode('explore');
      setSelectedMessageId(null);
      setSelectedEntityId(null);
      setSelectedGlyphIndex(null);
      setIsMovingSelected(false);
      setIsLinkingMode(false);
      setShowSearch(false);
      setShowIdentity(false);
      const [cx, cy, cz] = region.centroid;
      const viewDist = Math.max(18, region.radius * 1.95);
      flyCamera([cx, cy + 4.5, cz + viewDist], [cx, cy, cz]);
    },
    [
      isMovingSelected,
      selectedMessageId,
      flushPendingPositionAndReleaseLock,
      flyCamera,
    ]
  );

  const toggleBridgeBetween = useCallback(
    (idA: string, idB: string) => {
      if (idA === idB) return;

      if (isSharedSyncedRef.current) {
        void ensureVisitor().then(async () => {
          const res = await toggleSharedLink(idA, idB);
          if (!res.ok) {
            if (res.error) showNotice(res.error);
            return;
          }
          if (res.data?.action === 'created') {
            const newLink = res.data.link;
            setLinks((prev) =>
              prev.some((l) => l.id === newLink.id) ? prev : [...prev, newLink]
            );
          } else if (res.data?.action === 'deleted') {
            const removedId = res.data.linkId;
            setLinks((prev) => prev.filter((l) => l.id !== removedId));
          }
        });
        return;
      }

      setLinks((prev) => {
        const exists = prev.find(
          (l) =>
            (l.sourceId === idA && l.targetId === idB) ||
            (l.sourceId === idB && l.targetId === idA)
        );
        if (exists) {
          return prev.filter((l) => l.id !== exists.id);
        }
        const created: UniverseLink = {
          id: `link-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          sourceId: idA,
          targetId: idB,
          kind: 'bridge',
          createdAt: Date.now(),
        };
        return [...prev, created];
      });
    },
    [ensureVisitor, showNotice]
  );

  const handleSelectMessage = useCallback(
    (id: string) => {
      const targetMsg = messages.find((m) => m.id === id);
      if (!targetMsg) return;

      // If linking mode is active, toggle a celestial bridge instead of switching focus
      if (isLinkingMode && selectedMessageId && selectedMessageId !== id) {
        toggleBridgeBetween(selectedMessageId, id);
        setIsLinkingMode(false);
        return;
      }

      if (isMovingSelected && selectedMessageId && selectedMessageId !== id) {
        flushPendingPositionAndReleaseLock(selectedMessageId);
      }

      setSelectedMessageId(id);
      setSelectedEntityId(null);
      setSelectedGlyphIndex(null);
      setIsMovingSelected(false);
      setIsLinkingMode(false);
      setShowEnergyPanel(false);
      setShowHistory(false);
      setShowReportForm(false);
      setMode('inspect');
      setShowSearch(false);
      setShowIdentity(false);
      setDockCollapsed(false);

      frameConstellation(targetMsg);
    },
    [
      messages,
      isLinkingMode,
      isMovingSelected,
      selectedMessageId,
      toggleBridgeBetween,
      flushPendingPositionAndReleaseLock,
      frameConstellation,
    ]
  );

  const handleSelectGlyph = useCallback(
    (messageId: string, charIndex: number) => {
      const msg = messages.find((m) => m.id === messageId);
      if (!msg) return;

      const geom = buildMessageGeometry3D(
        msg.text,
        msg.layoutMode,
        msg.seedOffset,
        visualSettings.spacing,
        msg.glyphOverrides
      );
      const gl = geom.glyphs.find((g) => g.charIndex === charIndex);
      if (!gl) return;

      setSelectedMessageId(messageId);
      setSelectedEntityId(null);
      setSelectedGlyphIndex(charIndex);
      setIsMovingSelected(false);
      setIsLinkingMode(false);
      setMode('inspect');
      setDockCollapsed(false);

      const livePos =
        physicsBridgeRef.current?.getLiveCompositionPosition(messageId) ??
        msg.position;
      const gx = livePos[0] + gl.center[0];
      const gy = livePos[1] + gl.center[1];
      const gz = livePos[2] + gl.center[2];
      const dist = Math.max(3.6, gl.radius * 4.4);
      flyCamera([gx, gy + 0.15, gz + dist], [gx, gy, gz]);
    },
    [messages, visualSettings.spacing, flyCamera]
  );

  const handleBackToConstellation = useCallback(() => {
    setSelectedGlyphIndex(null);
    if (selectedMessage) {
      frameConstellation(selectedMessage);
    }
  }, [selectedMessage, frameConstellation]);

  const handleMoveMessage = useCallback(
    (messageId: string, nextPos: [number, number, number]) => {
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, position: nextPos } : m))
      );

      if (!isSharedSyncedRef.current) return;

      draggingMessageIdRef.current = messageId;
      pendingPositionsRef.current[messageId] = nextPos;

      if (dragGraceTimerRef.current !== null) {
        window.clearTimeout(dragGraceTimerRef.current);
      }
      dragGraceTimerRef.current = window.setTimeout(() => {
        draggingMessageIdRef.current = null;
        dragGraceTimerRef.current = null;
      }, 600);

      if (positionPatchTimersRef.current[messageId] !== undefined) {
        window.clearTimeout(positionPatchTimersRef.current[messageId]);
      }

      positionPatchTimersRef.current[messageId] = window.setTimeout(() => {
        delete positionPatchTimersRef.current[messageId];
        const posToCommit = pendingPositionsRef.current[messageId];
        delete pendingPositionsRef.current[messageId];
        if (!posToCommit) return;

        void ensureVisitor().then(async () => {
          const res = await patchSharedComposition(messageId, {
            position: posToCommit,
          });
          if (!res.ok) {
            if (res.latest) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === messageId
                    ? { ...res.latest!, discovered: m.discovered }
                    : m
                )
              );
            }
            if (res.error) showNotice(res.error);
          }
        });
      }, 260);
    },
    [ensureVisitor, showNotice]
  );

  const handleToggleMoveMode = async () => {
    if (!selectedMessage) return;
    if (isMovingSelected) {
      flushPendingPositionAndReleaseLock(selectedMessage.id);
      setIsMovingSelected(false);
      return;
    }

    setIsLinkingMode(false);
    if (isSharedSyncedRef.current) {
      await ensureVisitor();
      const lockRes = await setSharedLock(selectedMessage.id, 'acquire');
      if (!lockRes.ok) {
        if (lockRes.latest) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === selectedMessage.id
                ? { ...lockRes.latest!, discovered: m.discovered }
                : m
            )
          );
        }
        showNotice(
          lockRes.error ??
            'Another visitor is currently adjusting this constellation.'
        );
        return;
      }
      if (lockRes.data?.composition) {
        const updated = lockRes.data.composition;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === updated.id ? { ...updated, discovered: m.discovered } : m
          )
        );
      }
    }
    setIsMovingSelected(true);
  };

  const handleNudgePosition = (dx: number, dy: number, dz: number) => {
    if (!selectedMessage) return;
    const base =
      physicsBridgeRef.current?.getLiveCompositionPosition(
        selectedMessage.id
      ) ?? selectedMessage.position;
    const nextPos: [number, number, number] = [
      Number((base[0] + dx).toFixed(2)),
      Number((base[1] + dy).toFixed(2)),
      Number((base[2] + dz).toFixed(2)),
    ];
    handleMoveMessage(selectedMessage.id, nextPos);
  };

  const handleUpdateGlyphOverride = (
    charIndex: number,
    updater: (prev: GlyphOverride) => GlyphOverride | null
  ) => {
    if (!selectedMessage) return;
    const targetId = selectedMessage.id;
    const currentMap = { ...(selectedMessage.glyphOverrides ?? {}) };
    const nextVal = updater(currentMap[charIndex] ?? {});
    if (!nextVal) {
      delete currentMap[charIndex];
    } else {
      currentMap[charIndex] = nextVal;
    }
    const nextOverrides =
      Object.keys(currentMap).length > 0 ? currentMap : undefined;

    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetId ? { ...m, glyphOverrides: nextOverrides } : m
      )
    );

    if (!isSharedSyncedRef.current) return;

    if (glyphPatchTimersRef.current[targetId] !== undefined) {
      window.clearTimeout(glyphPatchTimersRef.current[targetId]);
    }
    glyphPatchTimersRef.current[targetId] = window.setTimeout(() => {
      delete glyphPatchTimersRef.current[targetId];
      void ensureVisitor().then(async () => {
        const res = await patchSharedComposition(targetId, {
          glyphOverrides: nextOverrides ?? null,
        });
        if (!res.ok) {
          if (res.latest) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetId
                  ? { ...res.latest!, discovered: m.discovered }
                  : m
              )
            );
          }
          if (res.error) showNotice(res.error);
        }
      });
    }, 300);
  };

  const handleSwapGlyphLetter = (charIndex: number, nextLetter: string) => {
    if (!selectedMessage) return;
    const targetId = selectedMessage.id;
    const nextText = replaceLetterAtCharIndex(
      selectedMessage.text,
      charIndex,
      nextLetter
    );
    const nextEnergy = toMessageEnergyFields(
      analyzeTextEnergyDeterministic(nextText)
    );
    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetId ? { ...m, text: nextText, ...nextEnergy } : m
      )
    );

    if (isSharedSyncedRef.current) {
      void ensureVisitor().then(async () => {
        const res = await patchSharedComposition(targetId, { text: nextText });
        if (res.ok && res.data?.composition) {
          const updated = res.data.composition;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === targetId ? { ...updated, discovered: m.discovered } : m
            )
          );
        } else if (!res.ok) {
          if (res.latest) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetId
                  ? { ...res.latest!, discovered: m.discovered }
                  : m
              )
            );
          }
          if (res.error) showNotice(res.error);
        }
      });
    }
  };

  const handlePlaceLooseGlyph = useCallback(
    async (char: string) => {
      const clean = char.replace(/[^a-zA-Z]/g, '').toUpperCase().slice(0, 1);
      if (!clean) return;
      const targetCluster = activeCluster ?? 'personal';
      const position = computeNextCelestialPosition(targetCluster, messages);

      if (isSharedSyncedRef.current) {
        await ensureVisitor();
        const res = await publishSharedComposition({
          title: `Loose Glyph (${clean})`,
          text: clean,
          kind: 'loose_glyph',
          cluster: targetCluster,
          layoutMode: 'linear',
          seedOffset: 0,
          position,
          accent: visualSettings.accent,
          authorNote: 'Standalone Astronymic glyph placed directly into space.',
        });
        if (!res.ok || !res.data?.composition) {
          showNotice(res.error ?? 'Could not place glyph into shared universe.');
          return;
        }
        const created = { ...res.data.composition, discovered: true };
        setMessages((prev) =>
          prev.some((m) => m.id === created.id) ? prev : [created, ...prev]
        );
        setRevealedIds((prev) => {
          const next = new Set(prev);
          next.add(created.id);
          return next;
        });
        setSelectedMessageId(created.id);
        setSelectedEntityId(null);
        setSelectedGlyphIndex(0);
        setIsMovingSelected(false);
        setIsLinkingMode(false);
        setMode('inspect');
        setDockCollapsed(false);
        const [x, y, z] = created.position;
        flyCamera([x, y + 0.15, z + 5.2], [x, y, z]);
        return;
      }

      const created: UniverseMessage = {
        id: `glyph-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: `Loose Glyph (${clean})`,
        text: clean,
        kind: 'loose_glyph',
        cluster: targetCluster,
        layoutMode: 'linear',
        seedOffset: 0,
        position,
        createdAt: Date.now(),
        isUserCreated: true,
        accent: visualSettings.accent,
        discovered: true,
        authorNote: 'Standalone Astronymic glyph placed directly into space.',
        ...toMessageEnergyFields(analyzeTextEnergyDeterministic(clean)),
      };

      setMessages((prev) => [created, ...prev]);
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.add(created.id);
        return next;
      });
      setSelectedMessageId(created.id);
      setSelectedEntityId(null);
      setSelectedGlyphIndex(0);
      setIsMovingSelected(false);
      setIsLinkingMode(false);
      setMode('inspect');
      setDockCollapsed(false);

      const [x, y, z] = created.position;
      flyCamera([x, y + 0.15, z + 5.2], [x, y, z]);
    },
    [
      activeCluster,
      messages,
      visualSettings.accent,
      flyCamera,
      ensureVisitor,
      showNotice,
    ]
  );

  const handleStartCompose = useCallback(() => {
    setEditingMessageId(null);
    setComposeText('');
    setComposeTitle('');
    setComposeCluster(activeCluster ?? 'personal');
    setComposeLayoutMode('branching');
    setComposeSeedOffset(0);
    setComposePhase('typing');
    setSelectedMessageId(null);
    setSelectedEntityId(null);
    setSelectedGlyphIndex(null);
    setIsMovingSelected(false);
    setIsLinkingMode(false);
    setShowSearch(false);
    setDockCollapsed(false);
    setMode('compose');
  }, [activeCluster]);

  const handleEditMessage = useCallback((msg: UniverseMessage) => {
    setEditingMessageId(msg.id);
    setComposeText(msg.text);
    setComposeTitle(msg.title);
    setComposeCluster(msg.cluster);
    setComposeLayoutMode(msg.layoutMode);
    setComposeSeedOffset(msg.seedOffset);
    setVisualSettings((prev) => ({ ...prev, accent: msg.accent }));
    setSelectedEntityId(null);
    setSelectedGlyphIndex(null);
    setIsMovingSelected(false);
    setIsLinkingMode(false);
    setComposePhase('typing');
    setMode('compose');
    setDockCollapsed(false);
  }, []);

  const handleSaveComposition = async () => {
    const cleanedWords = splitAstronymicWords(composeText);
    if (cleanedWords.length === 0) return;

    // Preserve visitor spaces, punctuation, and sentence breaks cleanly
    const preservedText = composeText.trim().replace(/[ \t]+/g, ' ');
    const letterCount = cleanedWords.join('').length;
    const nextKind = letterCount === 1 ? 'loose_glyph' : 'constellation';
    const finalTitle =
      composeTitle.trim() ||
      (nextKind === 'loose_glyph'
        ? `Loose Glyph (${cleanedWords[0]})`
        : cleanedWords[0].charAt(0) + cleanedWords[0].slice(1).toLowerCase());

    if (editingMessageId) {
      const existingTarget = messages.find((m) => m.id === editingMessageId);
      if (!existingTarget) {
        handleReturnToUniverse();
        return;
      }

      if (isSharedSyncedRef.current) {
        await ensureVisitor();
        const res = await patchSharedComposition(editingMessageId, {
          title: finalTitle,
          text: preservedText,
          kind: nextKind,
          cluster: composeCluster,
          layoutMode: composeLayoutMode,
          seedOffset: composeSeedOffset,
          accent: visualSettings.accent,
          expectedVersion: existingTarget.version,
        });
        if (!res.ok || !res.data?.composition) {
          if (res.latest) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === editingMessageId
                  ? { ...res.latest!, discovered: m.discovered }
                  : m
              )
            );
          }
          showNotice(res.error ?? 'Could not save changes.');
          return;
        }
        const saved = { ...res.data.composition, discovered: true };
        setMessages((prev) =>
          prev.map((m) => (m.id === saved.id ? saved : m))
        );
        setEditingMessageId(null);
        setComposePhase('typing');
        setSelectedMessageId(saved.id);
        setSelectedGlyphIndex(null);
        setMode('inspect');
        frameConstellation(saved);
        return;
      }

      const updatedMsg: UniverseMessage = {
        ...existingTarget,
        title: finalTitle,
        text: preservedText,
        kind: nextKind,
        cluster: composeCluster,
        layoutMode: composeLayoutMode,
        seedOffset: composeSeedOffset,
        accent: visualSettings.accent,
        ...toMessageEnergyFields(analyzeTextEnergyDeterministic(preservedText)),
      };
      setMessages((prev) =>
        prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m))
      );
      setEditingMessageId(null);
      setComposePhase('typing');
      setSelectedMessageId(updatedMsg.id);
      setSelectedGlyphIndex(null);
      setMode('inspect');
      frameConstellation(updatedMsg);
      return;
    }

    const position = computeNextCelestialPosition(composeCluster, messages);

    if (isSharedSyncedRef.current) {
      await ensureVisitor();
      const res = await publishSharedComposition({
        title: finalTitle,
        text: preservedText,
        kind: nextKind,
        cluster: composeCluster,
        layoutMode: composeLayoutMode,
        seedOffset: composeSeedOffset,
        position,
        accent: visualSettings.accent,
      });
      if (!res.ok || !res.data?.composition) {
        showNotice(res.error ?? 'Could not publish constellation.');
        return;
      }
      const created = { ...res.data.composition, discovered: true };
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [created, ...prev]
      );
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.add(created.id);
        return next;
      });
      setComposePhase('typing');
      setSelectedMessageId(created.id);
      setSelectedGlyphIndex(null);
      setMode('inspect');
      frameConstellation(created);
      return;
    }

    const created: UniverseMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: finalTitle,
      text: preservedText,
      kind: nextKind,
      cluster: composeCluster,
      layoutMode: composeLayoutMode,
      seedOffset: composeSeedOffset,
      position,
      createdAt: Date.now(),
      isUserCreated: true,
      accent: visualSettings.accent,
      discovered: true,
      ...toMessageEnergyFields(analyzeTextEnergyDeterministic(preservedText)),
    };

    setMessages((prev) => [created, ...prev]);
    setRevealedIds((prev) => {
      const next = new Set(prev);
      next.add(created.id);
      return next;
    });
    setComposePhase('typing');
    setSelectedMessageId(created.id);
    setSelectedGlyphIndex(null);
    setMode('inspect');
    frameConstellation(created);
  };

  const handleDeleteMessage = async (id: string) => {
    if (isSharedSyncedRef.current) {
      await ensureVisitor();
      const res = await removeSharedComposition(id);
      if (!res.ok) {
        showNotice(res.error ?? 'Could not remove constellation.');
        return;
      }
    }
    setMessages((prev) => prev.filter((m) => m.id !== id));
    setLinks((prev) =>
      prev.filter((l) => l.sourceId !== id && l.targetId !== id)
    );
    if (selectedMessageId === id) {
      handleReturnToUniverse();
    }
  };

  const handleRearrangeSelected = async () => {
    if (!selectedMessage) return;
    const targetId = selectedMessage.id;
    const nextSeed = selectedMessage.seedOffset + 1;
    setMessages((prev) =>
      prev.map((m) => (m.id === targetId ? { ...m, seedOffset: nextSeed } : m))
    );
    if (isSharedSyncedRef.current) {
      await ensureVisitor();
      const res = await patchSharedComposition(targetId, {
        seedOffset: nextSeed,
      });
      if (!res.ok) {
        if (res.latest) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === targetId
                ? { ...res.latest!, discovered: m.discovered }
                : m
            )
          );
        }
        if (res.error) showNotice(res.error);
      }
    }
  };

  const handleSaveAlias = async () => {
    const clean = aliasInput.trim();
    if (!clean) return;
    setIsSavingAlias(true);
    await ensureVisitor();
    const res = await updateAttributionAlias(clean);
    setIsSavingAlias(false);
    if (res.ok && res.data?.visitor) {
      setVisitor(res.data.visitor);
      setAliasInput(res.data.visitor.displayAlias ?? clean);
      showNotice('Attribution name updated.');
    } else if (res.error) {
      showNotice(res.error);
    }
  };

  const handleGoogleSignIn = async () => {
    setIsAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch {
      showNotice('Sign-in popup was closed or blocked.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setIsAuthBusy(true);
    try {
      await logOut();
      showNotice('Signed out. You remain free to explore and write anonymously.');
    } catch {
      showNotice('Could not sign out.');
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleMigrateLocalCreations = async () => {
    if (unmigratedLocal.length === 0) return;
    setIsMigratingLocal(true);
    await ensureVisitor();
    const payload = unmigratedLocal.map((m) => ({
      title: m.title,
      text: m.text,
      kind: m.kind,
      cluster: m.cluster,
      layoutMode: m.layoutMode,
      seedOffset: m.seedOffset,
      position: m.position,
      accent: m.accent,
      authorNote: m.authorNote,
      glyphOverrides: m.glyphOverrides,
    }));
    const res = await importLocalCompositions(payload);
    setIsMigratingLocal(false);
    if (res.ok && res.data) {
      markLocalCreationsMigrated();
      setUnmigratedLocal([]);
      showNotice(
        `Cast ${res.data.compositions.length} local ${
          res.data.compositions.length === 1 ? 'creation' : 'creations'
        } into the shared universe.`
      );
    } else {
      showNotice(res.error ?? 'Could not migrate local creations.');
    }
  };

  const handleToggleHistory = async () => {
    if (!selectedMessage) return;
    if (showHistory) {
      setShowHistory(false);
      return;
    }
    setShowEnergyPanel(false);
    setShowReportForm(false);
    setShowHistory(true);
    setIsLoadingHistory(true);
    const res = await fetchCompositionHistory(selectedMessage.id);
    setIsLoadingHistory(false);
    if (res.ok && res.data) {
      setHistoryEvents(res.data.events);
    } else {
      setHistoryEvents([]);
    }
  };

  const handleRefineEnergy = async () => {
    if (!selectedMessage || isRefiningEnergy) return;
    setIsRefiningEnergy(true);
    await ensureVisitor();
    const res = await refineCompositionEnergy(selectedMessage.id);
    setIsRefiningEnergy(false);
    if (res.ok && res.data?.composition) {
      const updated = res.data.composition;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === updated.id ? { ...updated, discovered: m.discovered } : m
        )
      );
      showNotice('Text energy reading refined with contextual nuance.');
    } else {
      showNotice(res.error ?? 'Could not refine text energy reading right now.');
    }
  };

  const handleSubmitReport = async () => {
    if (!selectedMessage || !reportReason.trim()) return;
    setIsSubmittingReport(true);
    const res = await reportCompositionAbuse(selectedMessage.id, reportReason);
    setIsSubmittingReport(false);
    if (res.ok) {
      setReportReason('');
      setShowReportForm(false);
      showNotice('Report recorded for safety review.');
    } else {
      showNotice(res.error ?? 'Could not submit report.');
    }
  };

  const handleRestoreArchived = async (id: string) => {
    if (restoringArchiveId) return;
    setRestoringArchiveId(id);
    await ensureVisitor();
    const res = await restoreArchivedComposition(id);
    setRestoringArchiveId(null);
    if (!res.ok || !res.data?.composition) {
      showNotice(res.error ?? 'Could not restore archived constellation.');
      return;
    }
    const restored = { ...res.data.composition, discovered: true };
    setMessages((prev) =>
      prev.some((m) => m.id === restored.id)
        ? prev.map((m) => (m.id === restored.id ? restored : m))
        : [restored, ...prev]
    );
    setArchiveConsumed((prev) => prev.filter((item) => item.id !== id));
    setShowSearch(false);
    setSelectedMessageId(restored.id);
    setSelectedEntityId(null);
    setSelectedGlyphIndex(null);
    setMode('inspect');
    setDockCollapsed(false);
    frameConstellation(restored);
    showNotice(`"${restored.title}" restored to open space — forming anew.`);
  };

  const handleToggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, discovered: true } : m))
    );
  };

  const handleExploreNext = () => {
    if (messages.length === 0) return;
    const curIdx = selectedMessageId
      ? messages.findIndex((m) => m.id === selectedMessageId)
      : -1;
    const next = messages[(curIdx + 1) % messages.length];
    handleSelectMessage(next.id);
  };

  const handleExportActive = (format: 'svg' | 'png') => {
    const sourceText =
      mode === 'compose' ? composeText : selectedMessage?.text ?? '';
    const sourceLayout =
      mode === 'compose'
        ? composeLayoutMode
        : selectedMessage?.layoutMode ?? 'branching';
    const sourceSeed =
      mode === 'compose' ? composeSeedOffset : selectedMessage?.seedOffset ?? 0;

    const geom = buildMessageGeometry3D(
      sourceText,
      sourceLayout,
      sourceSeed,
      visualSettings.spacing
    );
    if (geom.diagrams.length === 0) return;

    const revealed =
      mode === 'compose' ||
      (selectedMessage ? revealedIds.has(selectedMessage.id) : false);

    const opts = {
      showCaptions: revealed,
      showOrder: showReadingOrder,
      highlightStart: showReadingOrder,
      transparent: false,
      filename: `${(selectedMessage?.title || 'astronymic-constellation')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')}.${format}`,
    };

    if (format === 'svg') {
      exportAstronymicHandoutSvg(geom.diagrams, runeStyle, opts);
    } else {
      exportAstronymicHandoutPng(geom.diagrams, runeStyle, opts);
    }
  };

  const isOwnedByCurrentVisitor = useCallback(
    (m: UniverseMessage): boolean => {
      if (isSharedSynced && visitor) {
        return m.authorVisitorId === visitor.id;
      }
      return m.isUserCreated;
    },
    [isSharedSynced, visitor]
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (searchFilter === 'mine' && !isOwnedByCurrentVisitor(m)) return false;
      if (searchFilter === 'glyphs' && m.kind !== 'loose_glyph') return false;
      if (!q) return true;
      const clusterName =
        UNIVERSE_CLUSTERS.find((c) => c.id === m.cluster)?.name.toLowerCase() ??
        '';
      const canMatchText = isOwnedByCurrentVisitor(m) || revealedIds.has(m.id);
      return (
        m.title.toLowerCase().includes(q) ||
        clusterName.includes(q) ||
        (m.authorAlias && m.authorAlias.toLowerCase().includes(q)) ||
        (canMatchText && m.text.toLowerCase().includes(q))
      );
    });
  }, [
    messages,
    searchQuery,
    searchFilter,
    revealedIds,
    isOwnedByCurrentVisitor,
  ]);

  const composeTokens = useMemo(
    () => tokenizeAstronymicText(composeText),
    [composeText]
  );
  const composeWords = useMemo(
    () =>
      composeTokens
        .filter((t) => t.kind === 'word')
        .map((t) => (t.kind === 'word' ? t.letters : '')),
    [composeTokens]
  );
  const composeSentenceCount = useMemo(() => {
    const s = new Set(
      composeTokens
        .filter((t) => t.kind === 'word')
        .map((t) => t.sentenceIndex)
    );
    return s.size;
  }, [composeTokens]);

  const liveComposeEnergy = useMemo(
    () => analyzeTextEnergyDeterministic(composeText),
    [composeText]
  );
  const liveComposeVisual = useMemo(
    () => getEnergyVisualProfile(liveComposeEnergy),
    [liveComposeEnergy]
  );

  const selectedEnergyReading = useMemo<EnergyReading | null>(() => {
    if (!selectedMessage) return null;
    if (
      typeof selectedMessage.energy === 'number' &&
      selectedMessage.sentimentClass
    ) {
      return normalizeEnergyReading(
        {
          energy: selectedMessage.energy,
          confidence: selectedMessage.energyConfidence,
          valenceMix: selectedMessage.valenceMix,
          sentimentClass: selectedMessage.sentimentClass,
          rationale: selectedMessage.energyRationale,
          signals: selectedMessage.energySignals,
          source: selectedMessage.energySource,
        },
        selectedMessage.text
      );
    }
    return analyzeTextEnergyDeterministic(selectedMessage.text);
  }, [selectedMessage]);

  const selectedEnergyVisual = useMemo(
    () =>
      selectedEnergyReading
        ? getEnergyVisualProfile(selectedEnergyReading)
        : null,
    [selectedEnergyReading]
  );

  const selectedRevealed = selectedMessage
    ? revealedIds.has(selectedMessage.id)
    : false;
  const selectedClusterMeta = selectedMessage
    ? UNIVERSE_CLUSTERS.find((c) => c.id === selectedMessage.cluster)
    : null;

  const activeGlyphOverride =
    selectedMessage && selectedGlyphIndex !== null
      ? selectedMessage.glyphOverrides?.[selectedGlyphIndex]
      : undefined;

  const canRemoveSelected = selectedMessage
    ? isOwnedByCurrentVisitor(selectedMessage)
    : false;

  const isLockedByOther = Boolean(
    selectedMessage?.editLockVisitorId &&
      selectedMessage.editLockVisitorId !== visitor?.id &&
      (selectedMessage.editLockExpiresAt ?? 0) > Date.now()
  );

  const selectedEntityInfluenceCount = useMemo(() => {
    if (!selectedEntity) return 0;
    const entPos =
      physicsBridgeRef.current?.getLiveEntityPosition(selectedEntity.id) ??
      selectedEntity.position;
    const rSq = selectedEntity.influenceRadius * selectedEntity.influenceRadius;
    let count = 0;
    for (const m of messages) {
      const mp =
        physicsBridgeRef.current?.getLiveCompositionPosition(m.id) ??
        m.position;
      const dx = mp[0] - entPos[0];
      const dy = mp[1] - entPos[1];
      const dz = mp[2] - entPos[2];
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        count += 1;
      }
    }
    return count;
  }, [selectedEntity, messages]);

  const emergentField = useMemo(
    () => analyzeEmergentField(messages, celestialEntities, links),
    [messages, celestialEntities, links]
  );

  return (
    <div className="relative w-full h-[calc(100vh-56px)] min-h-[540px] bg-[#04060b] overflow-hidden">
      {/* 3D Interactive Universe Canvas */}
      <UniverseCanvas
        messages={messages}
        links={links}
        celestialEntities={celestialEntities}
        mode={mode}
        composePhase={composePhase}
        selectedMessageId={selectedMessageId}
        selectedEntityId={selectedEntityId}
        selectedGlyphIndex={selectedGlyphIndex}
        activeCluster={activeCluster}
        isMovingSelected={isMovingSelected}
        isLinkingMode={isLinkingMode}
        composeText={composeText}
        composeLayoutMode={composeLayoutMode}
        composeSeedOffset={composeSeedOffset}
        showReadingOrder={showReadingOrder}
        visualSettings={visualSettings}
        runeStyle={runeStyle}
        flightTarget={flightTarget}
        physicsBridgeRef={physicsBridgeRef}
        onSelectMessage={handleSelectMessage}
        onSelectEntity={handleSelectEntity}
        onSelectGlyph={handleSelectGlyph}
        onMoveMessage={handleMoveMessage}
        onNavReadout={setNavReadout}
      />

      {/* Top-Left Contextual Spatial Hierarchy (Level 1 -> Level 2 -> Level 3) */}
      <div className="pointer-events-none absolute top-4 left-4 sm:left-6 z-20 flex flex-col gap-2 max-w-[calc(100vw-160px)]">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {mode !== 'explore' ? (
            <div className="flex flex-wrap items-center gap-1.5 bg-[#0a0f1c]/90 border border-[#bacce8]/20 px-2.5 py-1.5 text-xs">
              <button
                type="button"
                onClick={handleReturnToUniverse}
                className="text-[#c9d3e6] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#7da8e6]" />
                <span>Universe</span>
              </button>

              {mode === 'inspect' && selectedEntity && !selectedMessage && (
                <>
                  <span className="text-[#657087]" aria-hidden="true">
                    /
                  </span>
                  <span className="text-[#f0eee9] font-medium whitespace-nowrap">
                    {selectedEntity.name}
                  </span>
                </>
              )}

              {mode === 'inspect' && selectedMessage && (
                <>
                  <span className="text-[#657087]" aria-hidden="true">
                    /
                  </span>
                  <button
                    type="button"
                    onClick={handleBackToConstellation}
                    className={`transition-colors cursor-pointer whitespace-nowrap ${
                      selectedGlyphIndex === null
                        ? 'text-[#f0eee9] font-medium'
                        : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                    }`}
                  >
                    {selectedMessage.title}
                  </button>
                </>
              )}

              {mode === 'inspect' && selectedGlyph && (
                <>
                  <span className="text-[#657087]" aria-hidden="true">
                    /
                  </span>
                  <span className="font-mono text-[#bfd8fb] whitespace-nowrap">
                    Glyph #{selectedGlyph.orderInWord} · {selectedGlyph.char}
                  </span>
                </>
              )}

              {mode === 'compose' && (
                <>
                  <span className="text-[#657087]" aria-hidden="true">
                    /
                  </span>
                  <span className="text-[#bfd8fb] whitespace-nowrap">
                    {editingMessageId ? 'Refining Composition' : 'Live Composition'}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1 bg-[#0a0f1c]/88 border border-[#bacce8]/16 p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveCluster(null);
                  flyCamera(OVERVIEW_CAMERA, OVERVIEW_TARGET);
                }}
                className={`px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeCluster === null
                    ? 'bg-[#1a253d] text-[#f0eee9]'
                    : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                }`}
              >
                All Space
              </button>
              {UNIVERSE_CLUSTERS.map((cl) => (
                <button
                  key={cl.id}
                  type="button"
                  onClick={() => setActiveCluster(cl.id)}
                  className={`px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap hidden sm:inline-block ${
                    activeCluster === cl.id
                      ? 'bg-[#1a253d] text-[#f0eee9]'
                      : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                  }`}
                >
                  {cl.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {mode === 'explore' && activeCluster && (
          <div className="text-xs text-[#9aa6bc] pl-0.5 hidden sm:block">
            {UNIVERSE_CLUSTERS.find((c) => c.id === activeCluster)?.subtitle}
          </div>
        )}

        {mode === 'inspect' && isLinkingMode && selectedMessage && (
          <div className="pointer-events-auto text-xs font-mono text-[#bfd8fb] bg-[#0a0f1c]/90 border border-[#7da8e6]/45 px-2.5 py-1 inline-flex items-center gap-2 w-fit">
            <span>
              Click any other constellation or glyph to connect with{' '}
              <strong className="text-[#f0eee9]">{selectedMessage.title}</strong>
            </span>
            <button
              type="button"
              onClick={() => setIsLinkingMode(false)}
              className="text-[#9aa6bc] hover:text-[#f0eee9] cursor-pointer"
              aria-label="Cancel connecting"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Top-Right Compact Utility Actions */}
      <div className="pointer-events-auto absolute top-4 right-4 sm:right-6 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setShowSearch((v) => !v);
            setShowAppearance(false);
            setShowIdentity(false);
          }}
          aria-pressed={showSearch}
          className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
            showSearch
              ? 'bg-[#1a253d] border-[#7da8e6]/60 text-[#f0eee9]'
              : 'bg-[#0a0f1c]/88 border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] hover:border-[#bacce8]/35'
          }`}
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Constellations</span>
        </button>

        <button
          type="button"
          onClick={() => setShowAlphabet(true)}
          className="px-3 py-1.5 text-xs font-medium bg-[#0a0f1c]/88 border border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] hover:border-[#bacce8]/35 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Alphabet</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowAppearance((v) => !v);
            setShowSearch(false);
            setShowIdentity(false);
            setDockCollapsed(false);
          }}
          aria-pressed={showAppearance}
          className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
            showAppearance
              ? 'bg-[#1a253d] border-[#7da8e6]/60 text-[#f0eee9]'
              : 'bg-[#0a0f1c]/88 border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] hover:border-[#bacce8]/35'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Optics</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setShowIdentity((v) => !v);
            setShowSearch(false);
            setShowAppearance(false);
          }}
          aria-pressed={showIdentity}
          title="Visitor attribution & optional Google sign-in"
          className={`relative px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
            showIdentity
              ? 'bg-[#1a253d] border-[#7da8e6]/60 text-[#f0eee9]'
              : 'bg-[#0a0f1c]/88 border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] hover:border-[#bacce8]/35'
          }`}
        >
          <User className="w-3.5 h-3.5" />
          <span className="hidden md:inline max-w-[110px] truncate">
            {visitor?.displayAlias ?? 'Visitor'}
          </span>
          {unmigratedLocal.length > 0 && (
            <span
              className="w-1.5 h-1.5 bg-[#d9c298]"
              aria-label="Local creations ready to cast"
            />
          )}
        </button>
      </div>

      {/* Quiet Inline Event / Conflict Notice */}
      {notice && (
        <div
          role="status"
          className="pointer-events-auto absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-[min(460px,calc(100vw-2rem))] bg-[#0a0f1c]/95 border border-[#7da8e6]/40 px-3.5 py-2 text-xs text-[#e5ebf6] flex items-center gap-3"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-[#8e9bb2] hover:text-[#f0eee9] cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Subtle Visitor Identity, Attribution & Local Migration Popover */}
      {showIdentity && (
        <div className="pointer-events-auto absolute top-14 right-4 sm:right-6 z-30 w-[min(330px,calc(100vw-2rem))] bg-[#0a0f1c]/95 border border-[#bacce8]/22 p-4 flex flex-col gap-3.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-display text-sm font-medium text-[#f0eee9]">
                {visitor?.kind === 'authenticated'
                  ? 'Signed-in Visitor'
                  : 'Anonymous Visitor'}
              </div>
              <p className="text-[11px] text-[#8d99b0] mt-0.5 leading-relaxed">
                {visitor?.kind === 'authenticated'
                  ? visitor.email ?? 'Your creations remain linked across sessions.'
                  : 'Explore and write freely without an account. Sign in optionally to keep your constellations across devices.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowIdentity(false)}
              aria-label="Close visitor panel"
              className="p-1 text-[#9aa6bc] hover:text-[#f0eee9] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-col gap-1.5 pt-2.5 border-t border-[#bacce8]/12">
            <label
              htmlFor="visitor-alias-input"
              className="font-mono text-[11px] text-[#9aa6bc]"
            >
              Subtle Attribution Name
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="visitor-alias-input"
                type="text"
                maxLength={28}
                value={aliasInput}
                onChange={(e) => setAliasInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveAlias();
                }}
                placeholder="e.g. Wanderer, Lyra..."
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#0f1628] border border-[#bacce8]/22 text-[#f0eee9] placeholder:text-[#657087] focus:outline-none focus:border-[#7da8e6]"
              />
              <button
                type="button"
                disabled={isSavingAlias || !aliasInput.trim()}
                onClick={() => void handleSaveAlias()}
                className="px-2.5 py-1.5 text-xs font-medium bg-[#141d31] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#7da8e6]/60 disabled:opacity-40 cursor-pointer"
              >
                Save
              </button>
            </div>
          </div>

          <div className="pt-2.5 border-t border-[#bacce8]/12 flex items-center justify-between gap-2">
            {visitor?.kind === 'authenticated' ? (
              <button
                type="button"
                disabled={isAuthBusy}
                onClick={() => void handleSignOut()}
                className="w-full px-3 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/22 text-[#c9d3e6] hover:text-[#f0eee9] hover:border-[#bacce8]/40 disabled:opacity-40 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                disabled={isAuthBusy}
                onClick={() => void handleGoogleSignIn()}
                className="w-full px-3 py-1.5 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] disabled:opacity-40 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in with Google
              </button>
            )}
          </div>

          {unmigratedLocal.length > 0 && isSharedSynced && (
            <div className="pt-2.5 border-t border-[#bacce8]/12 flex flex-col gap-2">
              <p className="text-[11px] text-[#c9d3e6]">
                Found {unmigratedLocal.length} earlier local{' '}
                {unmigratedLocal.length === 1 ? 'creation' : 'creations'} saved
                in this browser.
              </p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isMigratingLocal}
                  onClick={() => void handleMigrateLocalCreations()}
                  className="flex-1 px-2.5 py-1.5 text-xs font-medium bg-[#1a253d] border border-[#7da8e6]/50 text-[#f0eee9] hover:bg-[#223050] disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5 text-[#7da8e6]" />
                  {isMigratingLocal
                    ? 'Casting...'
                    : 'Cast to Shared Universe'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    markLocalCreationsMigrated();
                    setUnmigratedLocal([]);
                  }}
                  className="px-2 py-1.5 text-[11px] text-[#8d99b0] hover:text-[#f0eee9] cursor-pointer"
                >
                  Skip
                </button>
              </div>
            </div>
          )}

          {isSharedSynced && onlineCount > 1 && (
            <div className="pt-2 border-t border-[#bacce8]/10 text-[11px] font-mono text-[#8d99b0]">
              {onlineCount} visitors currently exploring this space
            </div>
          )}
        </div>
      )}

      {/* Contextual Search & Saved Constellations Drawer */}
      {showSearch && (
        <div className="pointer-events-auto absolute top-14 right-4 sm:right-6 z-30 w-[min(360px,calc(100vw-2rem))] max-h-[65vh] bg-[#0a0f1c]/95 border border-[#bacce8]/22 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#bacce8]/12 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[#9aa6bc] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search constellations, glyphs, clusters..."
              className="flex-1 bg-transparent text-xs text-[#f0eee9] placeholder:text-[#657087] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowSearch(false)}
              aria-label="Close constellations list"
              className="p-1 text-[#9aa6bc] hover:text-[#f0eee9] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-3 py-2 border-b border-[#bacce8]/10 flex items-center justify-between text-xs">
            <div className="inline-flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setSearchFilter('all')}
                className={`px-2 py-0.5 cursor-pointer transition-colors ${
                  searchFilter === 'all'
                    ? 'text-[#f0eee9] bg-[#1a253d]'
                    : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                }`}
              >
                All ({messages.length})
              </button>
              <button
                type="button"
                onClick={() => setSearchFilter('mine')}
                className={`px-2 py-0.5 cursor-pointer transition-colors ${
                  searchFilter === 'mine'
                    ? 'text-[#f0eee9] bg-[#1a253d]'
                    : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                }`}
              >
                Yours (
                {messages.filter((m) => isOwnedByCurrentVisitor(m)).length})
              </button>
              <button
                type="button"
                onClick={() => setSearchFilter('glyphs')}
                className={`px-2 py-0.5 cursor-pointer transition-colors ${
                  searchFilter === 'glyphs'
                    ? 'text-[#f0eee9] bg-[#1a253d]'
                    : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                }`}
              >
                Glyphs ({messages.filter((m) => m.kind === 'loose_glyph').length})
              </button>
              {isSharedSynced && (
                <button
                  type="button"
                  onClick={() => setSearchFilter('archive')}
                  className={`px-2 py-0.5 cursor-pointer transition-colors ${
                    searchFilter === 'archive'
                      ? 'text-[#f0eee9] bg-[#1a253d]'
                      : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                  }`}
                >
                  Archive
                  {archiveConsumed.length > 0
                    ? ` (${archiveConsumed.length})`
                    : ''}
                </button>
              )}
            </div>
          </div>

          {searchFilter !== 'archive' &&
            celestialEntities.length > 0 &&
            !searchQuery.trim() && (
              <div className="border-b border-[#bacce8]/14 bg-[#070b15]">
                <div className="px-3.5 pt-2 pb-1 text-[10px] font-mono uppercase tracking-wider text-[#78859d]">
                  Celestial Phenomena
                </div>
                <div className="divide-y divide-[#bacce8]/8">
                  {celestialEntities.map((ent) => {
                    const isWhite = ent.kind === 'white_hole';
                    return (
                      <button
                        key={ent.id}
                        type="button"
                        onClick={() => handleSelectEntity(ent.id)}
                        className={`w-full px-3.5 py-2 text-left hover:bg-[#141d31] transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          selectedEntityId === ent.id ? 'bg-[#141d31]' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-display text-xs font-medium text-[#f0eee9] truncate">
                            {ent.name}
                          </div>
                          <div className="text-[11px] text-[#9aa6bc] mt-0.5 truncate">
                            {isWhite
                              ? 'White Hole · Radiant Outflow'
                              : 'Black Hole · Gravitational Well'}
                          </div>
                        </div>
                        <span
                          className="w-2 h-2 shrink-0"
                          style={{
                            backgroundColor: isWhite ? '#f5e2ba' : '#a88cf0',
                          }}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          {searchFilter !== 'archive' &&
            emergentField.regions.length > 0 &&
            !searchQuery.trim() && (
              <div className="border-b border-[#bacce8]/14 bg-[#070b15]">
                <div className="px-3.5 pt-2 pb-1 text-[10px] font-mono uppercase tracking-wider text-[#78859d]">
                  Emergent Formations
                </div>
                <div className="divide-y divide-[#bacce8]/8">
                  {emergentField.regions.map((region) => (
                    <button
                      key={region.id}
                      type="button"
                      onClick={() => handleFocusRegion(region)}
                      className="w-full px-3.5 py-2 text-left hover:bg-[#141d31] transition-colors cursor-pointer flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-display text-xs font-medium text-[#f0eee9] truncate">
                          {region.name}
                        </div>
                        <div className="text-[11px] text-[#9aa6bc] mt-0.5 truncate">
                          {region.memberIds.length} works ·{' '}
                          {getPolarityDisplayLabel(region.dominantPolarity)}
                        </div>
                      </div>
                      <span
                        className="w-2 h-2 shrink-0"
                        style={{ backgroundColor: region.tintHex }}
                        aria-hidden="true"
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

          {searchFilter === 'archive' ? (
            <div className="overflow-y-auto flex-1">
              <div className="px-3.5 py-2 border-b border-[#bacce8]/10 flex items-center justify-between text-[11px]">
                <span className="font-mono uppercase tracking-wider text-[#78859d]">
                  Transformed &amp; Archived Works
                </span>
                <button
                  type="button"
                  disabled={isLoadingArchive}
                  onClick={() => void loadArchive()}
                  className="font-mono text-[#9aa6bc] hover:text-[#f0eee9] disabled:opacity-40 cursor-pointer"
                >
                  {isLoadingArchive ? 'Loading...' : 'Refresh'}
                </button>
              </div>

              {isLoadingArchive && archiveConsumed.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#657087]">
                  Reading universe memory...
                </div>
              ) : (
                <>
                  {(() => {
                    const q = searchQuery.trim().toLowerCase();
                    const visibleConsumed = archiveConsumed.filter((item) => {
                      if (!q) return true;
                      return (
                        item.title.toLowerCase().includes(q) ||
                        (item.authorAlias &&
                          item.authorAlias.toLowerCase().includes(q)) ||
                        (item.consumedByName &&
                          item.consumedByName.toLowerCase().includes(q))
                      );
                    });

                    if (visibleConsumed.length === 0) {
                      return (
                        <div className="px-4 py-5 text-center text-xs text-[#657087]">
                          {q
                            ? 'No archived works match your search.'
                            : 'No constellations have crossed an event horizon yet. Every transformed work is preserved here for recovery.'}
                        </div>
                      );
                    }

                    return (
                      <div className="divide-y divide-[#bacce8]/10">
                        {visibleConsumed.map((item) => {
                          const cl = UNIVERSE_CLUSTERS.find(
                            (c) => c.id === item.cluster
                          );
                          return (
                            <div
                              key={item.id}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0">
                                <div className="font-display text-xs font-medium text-[#f0eee9] truncate">
                                  {item.title}
                                </div>
                                <div className="text-[11px] text-[#9aa6bc] mt-0.5 truncate">
                                  <span>
                                    {item.consumedByName
                                      ? `Crossed ${item.consumedByName}`
                                      : cl?.name ?? 'Archived'}
                                  </span>
                                  <span aria-hidden="true"> · </span>
                                  <span className="font-mono tabular-nums">
                                    {formatDate(item.archivedAt)}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={restoringArchiveId === item.id}
                                onClick={() => void handleRestoreArchived(item.id)}
                                className="px-2.5 py-1 text-[11px] font-medium bg-[#141d31] border border-[#bacce8]/22 text-[#d5dfef] hover:text-[#f0eee9] hover:border-[#7da8e6]/60 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                              >
                                {restoringArchiveId === item.id
                                  ? 'Restoring...'
                                  : 'Restore'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}

                  {archiveEvents.length > 0 && (
                    <div className="border-t border-[#bacce8]/14 bg-[#070b15]">
                      <div className="px-3.5 pt-2.5 pb-1.5 text-[10px] font-mono uppercase tracking-wider text-[#78859d]">
                        Universe Memory Ledger
                      </div>
                      <div className="divide-y divide-[#bacce8]/8">
                        {archiveEvents.slice(0, 12).map((ev) => (
                          <div
                            key={ev.id}
                            className="px-3.5 py-2 flex items-start justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0">
                              <div className="text-[#e3ebf8] truncate">
                                {ev.title}
                              </div>
                              <div className="text-[10px] text-[#8d99b0] truncate">
                                {ev.detail}
                              </div>
                            </div>
                            <span className="font-mono text-[10px] text-[#78859d] tabular-nums shrink-0">
                              {formatDate(ev.occurredAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="overflow-y-auto divide-y divide-[#bacce8]/10">
              {filteredMessages.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-[#657087]">
                  No matching celestial objects found.
                </div>
              ) : (
                filteredMessages.map((msg) => {
                  const cl = UNIVERSE_CLUSTERS.find(
                    (c) => c.id === msg.cluster
                  );
                  const isRevealed =
                    isOwnedByCurrentVisitor(msg) || revealedIds.has(msg.id);
                  const lcState = normalizeLifecycleState(msg.lifecycleState);
                  const lcNote =
                    lcState === 'transforming'
                      ? ' · Horizon'
                      : lcState === 'unstable'
                        ? ' · Unstable'
                        : lcState === 'dormant'
                          ? ' · Dormant'
                          : '';
                  return (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => handleSelectMessage(msg.id)}
                      className={`w-full px-3.5 py-2.5 text-left hover:bg-[#141d31] transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        selectedMessageId === msg.id ? 'bg-[#141d31]' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-display text-xs font-medium text-[#f0eee9] truncate">
                          {msg.title}
                        </div>
                        <div className="text-[11px] text-[#9aa6bc] flex items-center gap-1.5 mt-0.5 truncate">
                          <span>{cl?.name ?? 'Space'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {isRevealed
                              ? msg.text
                              : msg.kind === 'loose_glyph'
                                ? '1 loose glyph'
                                : `${splitAstronymicWords(msg.text).join('').length} stars`}
                            {lcNote}
                          </span>
                        </div>
                      </div>
                      <span
                        className="w-2 h-2 shrink-0"
                        style={{
                          backgroundColor:
                            STAR_ACCENT_PALETTE[msg.accent].swatch,
                        }}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating Editorial Human-Language Input (Compose Mode, Multi-Sentence Ready) */}
      {mode === 'compose' && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-[118px] sm:bottom-[108px] z-20 flex flex-col items-center px-4 transition-opacity duration-500 ${
            composePhase === 'casting' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="pointer-events-auto w-full max-w-[660px] flex flex-col items-center gap-2">
            <label htmlFor="astro-live-input" className="sr-only">
              Write a word, phrase, or multi-sentence message to form stars
            </label>
            <textarea
              ref={composeInputRef}
              id="astro-live-input"
              rows={composeText.includes('\n') ? 2 : 1}
              value={composeText}
              onChange={(e) => setComposeText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && composeWords.length > 0) {
                  e.preventDefault();
                  setComposePhase('casting');
                }
              }}
              placeholder="Write a glyph, word, or sentence into the dark..."
              autoComplete="off"
              spellCheck={false}
              className="w-full resize-none text-center font-display text-xl sm:text-2xl font-medium tracking-wide bg-transparent border-b border-[#bacce8]/25 focus:border-[#7da8e6] text-[#f0eee9] placeholder:text-[#657087] py-2 px-3 focus:outline-none transition-colors"
            />
            <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-[#9aa6bc]">
              <span>
                {composeWords.length === 0
                  ? 'Spaces, punctuation & Shift+Enter shape constellation cadence'
                  : `${composeWords.length} ${composeWords.length === 1 ? 'word' : 'words'} · ${composeWords.join('').length} glyphs${composeSentenceCount > 1 ? ` · ${composeSentenceCount} sentences` : ''}`}
              </span>
              {composeWords.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1.5 text-[#c9d3e6]">
                    <span
                      className="w-2 h-2 shrink-0"
                      style={{ backgroundColor: liveComposeVisual.energyTintHex }}
                      aria-hidden="true"
                    />
                    <span>
                      {getSentimentDisplayLabel(liveComposeEnergy.sentimentClass)}
                    </span>
                    <span className="text-[#8d99b0] tabular-nums">
                      ({Math.round(liveComposeEnergy.confidence * 100)}% certainty)
                    </span>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Enter to cast · Shift+Enter for new line</span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quiet Spacecraft-Inspired Coordinate Readout (Bottom-Left) */}
      <div className="pointer-events-auto hidden md:flex items-center gap-3 absolute bottom-5 left-6 z-20 text-[11px] font-mono tabular-nums text-[#8e9bb2]">
        <span className="inline-flex items-center gap-1.5">
          <Compass className="w-3.5 h-3.5 text-[#7da8e6]/80" />
          <span>RA {navReadout.ra}</span>
        </span>
        <span aria-hidden="true">·</span>
        <span>DEC {navReadout.dec}</span>
        <span aria-hidden="true">·</span>
        <span>{navReadout.dist}</span>
        {mode === 'explore' && (
          <button
            type="button"
            onClick={() => {
              setActiveCluster(null);
              flyCamera(OVERVIEW_CAMERA, OVERVIEW_TARGET);
            }}
            title="Reset camera to universe overview"
            className="ml-1 p-1 text-[#8e9bb2] hover:text-[#f0eee9] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Unified Collapsible Bottom Control Dock */}
      <div className="pointer-events-none fixed sm:absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(940px,calc(100vw-1.5rem))] flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto px-3 py-1 text-[11px] font-mono bg-[#0a0f1c]/88 border border-[#bacce8]/16 text-[#9aa6bc] hover:text-[#f0eee9] transition-colors cursor-pointer inline-flex items-center gap-1"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" />
              Hide Controls
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full bg-[#0a0f1c]/94 border border-[#bacce8]/20 flex flex-col">
            {/* Optional Optics Drawer */}
            {showAppearance && (
              <div className="px-4 py-3 border-b border-[#bacce8]/14 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 items-center text-[11px]">
                <label className="flex flex-col gap-1 text-[#9aa6bc]">
                  <span className="flex justify-between font-mono">
                    <span>Starlight</span>
                    <span className="tabular-nums text-[#f0eee9]">
                      {Math.round(visualSettings.starIntensity * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.55}
                    max={1.55}
                    step={0.05}
                    value={visualSettings.starIntensity}
                    onChange={(e) =>
                      setVisualSettings((s) => ({
                        ...s,
                        starIntensity: Number(e.target.value),
                      }))
                    }
                    className="accent-[#7da8e6] cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[#9aa6bc]">
                  <span className="flex justify-between font-mono">
                    <span>Star Size</span>
                    <span className="tabular-nums text-[#f0eee9]">
                      {visualSettings.starSize.toFixed(1)}×
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.65}
                    max={1.45}
                    step={0.05}
                    value={visualSettings.starSize}
                    onChange={(e) =>
                      setVisualSettings((s) => ({
                        ...s,
                        starSize: Number(e.target.value),
                      }))
                    }
                    className="accent-[#7da8e6] cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[#9aa6bc]">
                  <span className="flex justify-between font-mono">
                    <span>Lines</span>
                    <span className="tabular-nums text-[#f0eee9]">
                      {Math.round(visualSettings.lineOpacity * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.25}
                    max={1.0}
                    step={0.05}
                    value={visualSettings.lineOpacity}
                    onChange={(e) =>
                      setVisualSettings((s) => ({
                        ...s,
                        lineOpacity: Number(e.target.value),
                      }))
                    }
                    className="accent-[#7da8e6] cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[#9aa6bc]">
                  <span className="flex justify-between font-mono">
                    <span>Spacing</span>
                    <span className="tabular-nums text-[#f0eee9]">
                      {visualSettings.spacing.toFixed(2)}×
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.85}
                    max={1.35}
                    step={0.05}
                    value={visualSettings.spacing}
                    onChange={(e) =>
                      setVisualSettings((s) => ({
                        ...s,
                        spacing: Number(e.target.value),
                      }))
                    }
                    className="accent-[#7da8e6] cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[#9aa6bc]">
                  <span className="flex justify-between font-mono">
                    <span>Halo Glow</span>
                    <span className="tabular-nums text-[#f0eee9]">
                      {Math.round(visualSettings.glowIntensity * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0.2}
                    max={1.45}
                    step={0.05}
                    value={visualSettings.glowIntensity}
                    onChange={(e) =>
                      setVisualSettings((s) => ({
                        ...s,
                        glowIntensity: Number(e.target.value),
                      }))
                    }
                    className="accent-[#7da8e6] cursor-pointer"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[#9aa6bc]">
                  <span className="flex justify-between font-mono">
                    <span>Nebula</span>
                    <span className="tabular-nums text-[#f0eee9]">
                      {Math.round(visualSettings.atmosphere * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={visualSettings.atmosphere}
                    onChange={(e) =>
                      setVisualSettings((s) => ({
                        ...s,
                        atmosphere: Number(e.target.value),
                      }))
                    }
                    className="accent-[#7da8e6] cursor-pointer"
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between font-mono text-[#9aa6bc]">
                    <span>Tint</span>
                    <button
                      type="button"
                      onClick={() => setVisualSettings(DEFAULT_VISUAL_SETTINGS)}
                      className="text-[10px] underline hover:text-[#f0eee9] cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {ACCENT_OPTIONS.map((acc) => (
                      <button
                        key={acc}
                        type="button"
                        onClick={() =>
                          setVisualSettings((s) => ({ ...s, accent: acc }))
                        }
                        title={STAR_ACCENT_PALETTE[acc].label}
                        aria-label={`Accent ${STAR_ACCENT_PALETTE[acc].label}`}
                        className={`w-5 h-5 border transition-transform cursor-pointer ${
                          visualSettings.accent === acc
                            ? 'border-[#f0eee9] scale-105'
                            : 'border-[#bacce8]/25 opacity-70 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: STAR_ACCENT_PALETTE[acc].swatch,
                        }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* LEVEL 1: Explore Mode */}
            {mode === 'explore' && (
              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs text-[#9aa6bc] min-w-0">
                  <span className="font-display font-medium text-[#f0eee9] whitespace-nowrap">
                    Astronymic Universe
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline">
                    ·
                  </span>
                  <span className="truncate hidden sm:inline">
                    Drag to orbit · Scroll to zoom · Click any constellation or
                    loose glyph
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExploreNext}
                    className="px-3 py-1.5 text-xs font-medium bg-[#131b2d] border border-[#bacce8]/20 text-[#d5dfef] hover:text-[#f0eee9] hover:border-[#bacce8]/40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Visit
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAlphabet(true)}
                    className="px-3 py-1.5 text-xs font-medium bg-[#131b2d] border border-[#bacce8]/20 text-[#d5dfef] hover:text-[#f0eee9] hover:border-[#bacce8]/40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#7da8e6]" />
                    Drop Glyph
                  </button>
                  <button
                    type="button"
                    onClick={handleStartCompose}
                    className="px-4 py-1.5 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Write Message
                  </button>
                </div>
              </div>
            )}

            {/* LEVEL 3: Individual Glyph Inspector */}
            {mode === 'inspect' && selectedMessage && selectedGlyph && (
              <div className="px-4 py-3 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
                    <span className="font-display text-sm font-semibold text-[#f0eee9]">
                      Glyph #{selectedGlyph.orderInWord} · {selectedGlyph.char}
                    </span>
                    <span className="text-xs font-mono text-[#9aa6bc]">
                      {selectedGlyph.glyphDef.category}
                    </span>
                    <span className="text-xs text-[#657087]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-xs font-mono text-[#9aa6bc]">
                      {selectedGlyph.glyphDef.shape}
                    </span>
                    {selectedGlyph.glyphDef.note && (
                      <>
                        <span
                          className="text-xs text-[#657087]"
                          aria-hidden="true"
                        >
                          ·
                        </span>
                        <span className="text-xs text-[#9aa6bc]">
                          {selectedGlyph.glyphDef.note}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {activeGlyphOverride && (
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateGlyphOverride(
                            selectedGlyph.charIndex,
                            () => null
                          )
                        }
                        className="px-2.5 py-1 text-xs font-mono text-[#9aa6bc] hover:text-[#f0eee9] border border-[#bacce8]/18 cursor-pointer"
                      >
                        Reset Glyph
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleBackToConstellation}
                      className="px-3 py-1.5 text-xs font-medium bg-[#141d31] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#7da8e6]/60 cursor-pointer whitespace-nowrap"
                    >
                      Back to Constellation
                    </button>
                  </div>
                </div>

                {/* Level 3 Editable Glyph Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#bacce8]/12 text-[11px]">
                  <label className="flex flex-col gap-1 text-[#9aa6bc]">
                    <span className="font-mono">Swap Canonical Letter</span>
                    <select
                      value={selectedGlyph.char}
                      onChange={(e) =>
                        handleSwapGlyphLetter(
                          selectedGlyph.charIndex,
                          e.target.value
                        )
                      }
                      className="px-2 py-1 text-xs font-mono bg-[#0f1628] border border-[#bacce8]/22 text-[#f0eee9] focus:outline-none focus:border-[#7da8e6] cursor-pointer"
                    >
                      {ALL_LETTERS.map((ch) => (
                        <option key={ch} value={ch}>
                          {ch}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1 text-[#9aa6bc]">
                    <span className="flex justify-between font-mono">
                      <span>Emphasis Scale</span>
                      <span className="tabular-nums text-[#f0eee9]">
                        {(activeGlyphOverride?.scale ?? 1).toFixed(2)}×
                      </span>
                    </span>
                    <input
                      type="range"
                      min={0.75}
                      max={1.45}
                      step={0.05}
                      value={activeGlyphOverride?.scale ?? 1}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        handleUpdateGlyphOverride(
                          selectedGlyph.charIndex,
                          (prev) => ({ ...prev, scale: val })
                        );
                      }}
                      className="accent-[#7da8e6] cursor-pointer"
                    />
                  </label>

                  <div className="flex flex-col gap-1 text-[#9aa6bc]">
                    <span className="font-mono">Local Offset (X · Y · Z)</span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['X', 'Y', 'Z'] as const).map((axis, idx) => {
                        const cur = activeGlyphOverride?.offset?.[idx] ?? 0;
                        return (
                          <input
                            key={axis}
                            type="range"
                            min={-1.0}
                            max={1.0}
                            step={0.1}
                            title={`Offset ${axis}: ${cur.toFixed(1)}`}
                            value={cur}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              handleUpdateGlyphOverride(
                                selectedGlyph.charIndex,
                                (prev) => {
                                  const nextOff: [number, number, number] = [
                                    prev.offset?.[0] ?? 0,
                                    prev.offset?.[1] ?? 0,
                                    prev.offset?.[2] ?? 0,
                                  ];
                                  nextOff[idx] = v;
                                  return { ...prev, offset: nextOff };
                                }
                              );
                            }}
                            className="accent-[#7da8e6] cursor-pointer w-full"
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1 text-[#9aa6bc]">
                    <span className="font-mono">Glyph Starlight Tint</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateGlyphOverride(
                            selectedGlyph.charIndex,
                            (prev) => {
                              const { accent: _unused, ...rest } = prev;
                              void _unused;
                              return Object.keys(rest).length > 0 ? rest : null;
                            }
                          )
                        }
                        className={`px-2 py-0.5 text-[10px] font-mono border cursor-pointer ${
                          !activeGlyphOverride?.accent
                            ? 'border-[#f0eee9] text-[#f0eee9] bg-[#1a253d]'
                            : 'border-[#bacce8]/20 text-[#9aa6bc] hover:text-[#f0eee9]'
                        }`}
                      >
                        Inherit
                      </button>
                      {ACCENT_OPTIONS.map((acc) => (
                        <button
                          key={acc}
                          type="button"
                          onClick={() =>
                            handleUpdateGlyphOverride(
                              selectedGlyph.charIndex,
                              (prev) => ({ ...prev, accent: acc })
                            )
                          }
                          title={STAR_ACCENT_PALETTE[acc].label}
                          className={`w-5 h-5 border cursor-pointer ${
                            activeGlyphOverride?.accent === acc
                              ? 'border-[#f0eee9]'
                              : 'border-[#bacce8]/25 opacity-70 hover:opacity-100'
                          }`}
                          style={{
                            backgroundColor: STAR_ACCENT_PALETTE[acc].swatch,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* CELESTIAL PHENOMENON INSPECTOR (White Hole / Black Hole) */}
            {mode === 'inspect' && selectedEntity && !selectedMessage && (
              <div className="px-4 py-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                    <span
                      className="w-2 h-2 shrink-0 self-center"
                      style={{
                        backgroundColor:
                          selectedEntity.kind === 'white_hole'
                            ? '#f5e2ba'
                            : '#a88cf0',
                      }}
                      aria-hidden="true"
                    />
                    <h2 className="font-display text-base font-semibold text-[#f0eee9]">
                      {selectedEntity.name}
                    </h2>
                    <span className="text-xs font-mono text-[#9aa6bc]">
                      {selectedEntity.kind === 'white_hole'
                        ? 'White Hole'
                        : 'Black Hole'}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-xs text-[#657087]"
                    >
                      ·
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#9aa6bc]">
                      Field {selectedEntity.influenceRadius.toFixed(0)} ly
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-xs text-[#657087]"
                    >
                      ·
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#9aa6bc]">
                      Horizon {selectedEntity.eventHorizonRadius.toFixed(1)} ly
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-xs text-[#657087]"
                    >
                      ·
                    </span>
                    <span className="text-xs font-mono tabular-nums text-[#c9d3e6]">
                      {selectedEntityInfluenceCount}{' '}
                      {selectedEntityInfluenceCount === 1
                        ? 'constellation'
                        : 'constellations'}{' '}
                      in field
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#9aa6bc] max-w-[660px]">
                    {selectedEntity.kind === 'white_hole'
                      ? 'Radiant outflow singularity. Gently buoys nearby constellations outward along helical currents and eases gravitational distortion.'
                      : 'Gravitational well and accretion horizon. Draws nearby constellations into orbital drift and bends their starlight bridges under tidal shear.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleReturnToUniverse}
                    className="px-3 py-1.5 text-xs font-medium bg-[#141d31] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#7da8e6]/60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Return to Universe
                  </button>
                </div>
              </div>
            )}

            {/* LEVEL 2: Constellation Inspector */}
            {mode === 'inspect' && selectedMessage && !selectedGlyph && (
              <div className="px-4 py-3 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                      <h2 className="font-display text-base font-semibold text-[#f0eee9]">
                        {selectedMessage.title}
                      </h2>
                      <span className="text-xs text-[#9aa6bc]">
                        {selectedClusterMeta?.name ?? 'Deep Space'}
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-xs text-[#657087]"
                      >
                        ·
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#9aa6bc]">
                        {selectedMessage.kind === 'loose_glyph'
                          ? 'Loose Glyph'
                          : `${selectedGeometry?.glyphs.length ?? 0} glyphs`}
                      </span>
                      <span
                        aria-hidden="true"
                        className="text-xs text-[#657087]"
                      >
                        ·
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[#9aa6bc]">
                        {formatDate(selectedMessage.createdAt)}
                      </span>
                      {selectedMessage.authorAlias && (
                        <>
                          <span
                            aria-hidden="true"
                            className="text-xs text-[#657087]"
                          >
                            ·
                          </span>
                          <span className="text-xs text-[#8d99b0]">
                            by {selectedMessage.authorAlias}
                          </span>
                        </>
                      )}
                      <span
                        aria-hidden="true"
                        className="text-xs text-[#657087]"
                      >
                        ·
                      </span>
                      <span
                        className="inline-flex items-center gap-1.5 text-xs font-mono text-[#c9d3e6]"
                        title={getLifecycleMeta(selectedLiveLifecycle).description}
                      >
                        <span
                          className="w-1.5 h-1.5 shrink-0"
                          style={{
                            backgroundColor: getLifecycleMeta(
                              selectedLiveLifecycle
                            ).swatchHex,
                          }}
                          aria-hidden="true"
                        />
                        <span>
                          {getLifecycleMeta(selectedLiveLifecycle).label}
                        </span>
                      </span>
                      {selectedLiveDistortion > 0.08 && (
                        <>
                          <span
                            aria-hidden="true"
                            className="text-xs text-[#657087]"
                          >
                            ·
                          </span>
                          <span className="text-xs font-mono tabular-nums text-[#c9b4f2]">
                            Tidal {Math.round(selectedLiveDistortion * 100)}%
                          </span>
                        </>
                      )}
                    </div>

                    {selectedLiveLifecycle === 'transforming' && (
                      <p className="mt-1 text-[11px] font-mono text-[#d8b8ff]">
                        Crossing an event horizon (
                        {Math.round(selectedTransformProgress * 100)}%) · move
                        away to rescue, or witness its transformation.
                      </p>
                    )}

                    {selectedLiveLifecycle === 'dormant' && (
                      <p className="mt-1 text-[11px] font-mono text-[#8d99b0]">
                        Resting in quiet equilibrium · edit or move to awaken.
                      </p>
                    )}

                    {isLockedByOther && (
                      <p className="mt-1 text-[11px] font-mono text-[#d9c298]">
                        Another visitor is currently adjusting this constellation.
                      </p>
                    )}

                    {selectedRevealed ? (
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="font-display text-sm tracking-widest text-[#bfd8fb] uppercase whitespace-pre-line">
                          {selectedMessage.text}
                        </span>
                        {selectedMessage.authorNote && (
                          <span className="text-xs text-[#9aa6bc]">
                            {selectedMessage.authorNote}
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-[#8d99b0]">
                        Message concealed · Click any star glyph to inspect at
                        Level 3, or reveal the script.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleReveal(selectedMessage.id)}
                      className={`px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                        selectedRevealed
                          ? 'bg-[#141d31] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#bacce8]/40'
                          : 'bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0]'
                      }`}
                    >
                      {selectedRevealed ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Reveal
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleMoveMode()}
                      aria-pressed={isMovingSelected}
                      title="Drag constellation in 3D space"
                      className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                        isMovingSelected
                          ? 'bg-[#1a253d] border-[#7da8e6]/65 text-[#bfd8fb]'
                          : 'bg-transparent border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9]'
                      }`}
                    >
                      <Move className="w-3.5 h-3.5" />
                      Move
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (isMovingSelected && selectedMessage) {
                          flushPendingPositionAndReleaseLock(selectedMessage.id);
                          setIsMovingSelected(false);
                        }
                        setIsLinkingMode((v) => !v);
                      }}
                      aria-pressed={isLinkingMode}
                      title="Connect or disconnect a luminous bridge to another constellation"
                      className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                        isLinkingMode
                          ? 'bg-[#1a253d] border-[#7da8e6]/65 text-[#bfd8fb]'
                          : 'bg-transparent border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9]'
                      }`}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      Connect
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowReadingOrder((v) => !v)}
                      aria-pressed={showReadingOrder}
                      className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        showReadingOrder
                          ? 'bg-[#1a253d] border-[#7da8e6]/60 text-[#bfd8fb]'
                          : 'bg-transparent border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9]'
                      }`}
                    >
                      Order
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRearrangeSelected()}
                      title="Re-arrange constellation layout"
                      className="px-2.5 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      Re-arrange
                    </button>

                    <button
                      type="button"
                      onClick={() => handleEditMessage(selectedMessage)}
                      className="px-2.5 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportActive('svg')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      SVG
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportActive('png')}
                      className="px-2.5 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PNG
                    </button>

                    {selectedEnergyReading && selectedEnergyVisual && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowEnergyPanel((v) => !v);
                          setShowHistory(false);
                          setShowReportForm(false);
                        }}
                        aria-pressed={showEnergyPanel}
                        title="Inspect text energy reading"
                        className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                          showEnergyPanel
                            ? 'bg-[#1a253d] border-[#7da8e6]/60 text-[#f0eee9]'
                            : 'bg-transparent border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9]'
                        }`}
                      >
                        <span
                          className="w-2 h-2 shrink-0"
                          style={{
                            backgroundColor: selectedEnergyVisual.energyTintHex,
                          }}
                          aria-hidden="true"
                        />
                        <span>{selectedEnergyVisual.label}</span>
                      </button>
                    )}

                    {isSharedSynced && (
                      <button
                        type="button"
                        onClick={() => void handleToggleHistory()}
                        aria-pressed={showHistory}
                        title="View composition history"
                        className={`p-1.5 border transition-colors cursor-pointer ${
                          showHistory
                            ? 'bg-[#1a253d] border-[#7da8e6]/60 text-[#bfd8fb]'
                            : 'text-[#9aa6bc] hover:text-[#f0eee9] border-[#bacce8]/15'
                        }`}
                      >
                        <Clock className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {isSharedSynced && !canRemoveSelected && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowReportForm((v) => !v);
                          setShowEnergyPanel(false);
                          setShowHistory(false);
                        }}
                        aria-pressed={showReportForm}
                        title="Report genuine abuse or illegal content"
                        className={`p-1.5 border transition-colors cursor-pointer ${
                          showReportForm
                            ? 'bg-[#1a253d] border-[#d46a6a]/60 text-[#e8a2a2]'
                            : 'text-[#9aa6bc] hover:text-[#e8a2a2] border-[#bacce8]/15'
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {canRemoveSelected && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteMessage(selectedMessage.id)}
                        title="Remove from universe"
                        className="p-1.5 text-[#9aa6bc] hover:text-[#d46a6a] border border-[#bacce8]/15 hover:border-[#d46a6a]/45 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Precision 3D Spatial Controls when Move Mode is active */}
                {isMovingSelected && (
                  <div className="pt-2 border-t border-[#bacce8]/12 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#9aa6bc]">
                    <span className="tabular-nums">
                      Position: X {selectedMessage.position[0].toFixed(1)} · Y{' '}
                      {selectedMessage.position[1].toFixed(1)} · Z{' '}
                      {selectedMessage.position[2].toFixed(1)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleNudgePosition(-1.5, 0, 0)}
                        className="px-2 py-0.5 border border-[#bacce8]/20 text-[#f0eee9] hover:border-[#7da8e6] cursor-pointer"
                      >
                        X−
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudgePosition(1.5, 0, 0)}
                        className="px-2 py-0.5 border border-[#bacce8]/20 text-[#f0eee9] hover:border-[#7da8e6] cursor-pointer"
                      >
                        X+
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudgePosition(0, -1.5, 0)}
                        className="px-2 py-0.5 border border-[#bacce8]/20 text-[#f0eee9] hover:border-[#7da8e6] cursor-pointer"
                      >
                        Y−
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudgePosition(0, 1.5, 0)}
                        className="px-2 py-0.5 border border-[#bacce8]/20 text-[#f0eee9] hover:border-[#7da8e6] cursor-pointer"
                      >
                        Y+
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudgePosition(0, 0, -1.5)}
                        className="px-2 py-0.5 border border-[#bacce8]/20 text-[#f0eee9] hover:border-[#7da8e6] cursor-pointer"
                      >
                        Z−
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNudgePosition(0, 0, 1.5)}
                        className="px-2 py-0.5 border border-[#bacce8]/20 text-[#f0eee9] hover:border-[#7da8e6] cursor-pointer"
                      >
                        Z+
                      </button>
                    </div>
                  </div>
                )}

                {/* Connected Celestial Bridges Bar */}
                {selectedLinks.length > 0 && (
                  <div className="pt-2 border-t border-[#bacce8]/12 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#9aa6bc]">
                    <span>Bridges:</span>
                    {selectedLinks.map((lnk) => {
                      const otherId =
                        lnk.sourceId === selectedMessage.id
                          ? lnk.targetId
                          : lnk.sourceId;
                      const other = messages.find((m) => m.id === otherId);
                      if (!other) return null;
                      return (
                        <span
                          key={lnk.id}
                          className="inline-flex items-center gap-1.5 text-[#c9d3e6]"
                        >
                          <button
                            type="button"
                            onClick={() => handleSelectMessage(other.id)}
                            className="underline decoration-[#7da8e6]/40 hover:text-[#bfd8fb] cursor-pointer"
                          >
                            {other.title}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              toggleBridgeBetween(selectedMessage.id, other.id)
                            }
                            title={`Sever bridge to ${other.title}`}
                            className="text-[#657087] hover:text-[#d46a6a] cursor-pointer"
                          >
                            <Unlink className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Transparent Text Energy Reading Strip (on-demand) */}
                {showEnergyPanel &&
                  selectedEnergyReading &&
                  selectedEnergyVisual && (
                    <div className="pt-2.5 border-t border-[#bacce8]/12 flex flex-col gap-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#f0eee9]">
                            <Activity className="w-3.5 h-3.5 text-[#7da8e6]" />
                            <span>
                              Text Energy · {selectedEnergyVisual.label}
                            </span>
                          </span>
                          <span
                            aria-hidden="true"
                            className="text-[#657087] text-[11px]"
                          >
                            ·
                          </span>
                          <span className="text-[11px] text-[#8d99b0]">
                            Interprets the written text only, never the author.
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] font-mono">
                          <span className="text-[#8d99b0]">
                            {selectedEnergyReading.source === 'gemini'
                              ? 'Contextual nuance'
                              : 'Linguistic reading'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowEnergyPanel(false)}
                            className="text-[#657087] hover:text-[#f0eee9] cursor-pointer"
                          >
                            Close
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                          <span className="font-mono text-[10px] text-[#8d99b0] whitespace-nowrap">
                            Gravitational
                          </span>
                          <div
                            className="relative flex-1 h-1.5 bg-[#121a2d] border border-[#bacce8]/15"
                            aria-label={`Energy ${selectedEnergyReading.energy.toFixed(2)} on a scale from -1 to +1`}
                          >
                            <div
                              className="absolute top-0 bottom-0 left-1/2 w-px bg-[#bacce8]/25"
                              aria-hidden="true"
                            />
                            <div
                              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 border border-[#05080f]"
                              style={{
                                left: `${((selectedEnergyReading.energy + 1) / 2) * 100}%`,
                                backgroundColor:
                                  selectedEnergyVisual.energyTintHex,
                              }}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-[#8d99b0] whitespace-nowrap">
                            Buoyant
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-[#c9d3e6]">
                          <span>
                            Energy{' '}
                            {selectedEnergyReading.energy >= 0 ? '+' : ''}
                            {selectedEnergyReading.energy.toFixed(2)}
                          </span>
                          <span>
                            Certainty{' '}
                            {Math.round(selectedEnergyReading.confidence * 100)}%
                          </span>
                          {selectedEnergyReading.valenceMix > 0.15 && (
                            <span>
                              Dual tension{' '}
                              {Math.round(
                                selectedEnergyReading.valenceMix * 100
                              )}
                              %
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[#9aa6bc] min-w-0">
                          <span className="text-[#d5dfef]">
                            {selectedEnergyReading.rationale}
                          </span>
                          {selectedEnergyReading.signals.length > 0 && (
                            <span className="font-mono text-[10px] text-[#8d99b0]">
                              ({selectedEnergyReading.signals.join(' · ')})
                            </span>
                          )}
                        </div>

                        {isSharedSynced &&
                          selectedMessage.kind !== 'loose_glyph' && (
                            <button
                              type="button"
                              disabled={isRefiningEnergy}
                              onClick={() => void handleRefineEnergy()}
                              className="px-2.5 py-1 text-[11px] font-medium bg-[#141d31] border border-[#bacce8]/22 text-[#d5dfef] hover:text-[#f0eee9] hover:border-[#7da8e6]/60 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {isRefiningEnergy
                                ? 'Reading...'
                                : selectedEnergyReading.source === 'gemini'
                                  ? 'Re-read Nuance'
                                  : 'Deepen Reading'}
                            </button>
                          )}
                      </div>
                    </div>
                  )}

                {/* Historical Event Ledger Strip (on-demand) */}
                {showHistory && (
                  <div className="pt-2 border-t border-[#bacce8]/12 flex flex-col gap-1.5 text-[11px] font-mono text-[#9aa6bc] max-h-28 overflow-y-auto">
                    <div className="flex items-center justify-between text-[#c9d3e6]">
                      <span>Composition Ledger</span>
                      <button
                        type="button"
                        onClick={() => setShowHistory(false)}
                        className="text-[#657087] hover:text-[#f0eee9] cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    {isLoadingHistory ? (
                      <span className="text-[#657087]">Loading events...</span>
                    ) : historyEvents.length === 0 ? (
                      <span className="text-[#657087]">
                        Origin constellation · no recorded edits yet.
                      </span>
                    ) : (
                      historyEvents.slice(0, 8).map((ev) => (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 text-[#8d99b0]"
                        >
                          <span className="capitalize text-[#c9d3e6]">
                            {ev.eventType}
                          </span>
                          <span className="tabular-nums">
                            {new Date(ev.occurredAt).toLocaleString()}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {/* Abuse Safety Report Strip (on-demand) */}
                {showReportForm && (
                  <div className="pt-2 border-t border-[#bacce8]/12 flex flex-wrap items-center gap-2 text-xs">
                    <input
                      type="text"
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      placeholder="Report abuse or illegal material (brief note)..."
                      maxLength={240}
                      className="flex-1 min-w-[200px] px-2.5 py-1 text-xs bg-[#0f1628] border border-[#bacce8]/22 text-[#f0eee9] placeholder:text-[#657087] focus:outline-none focus:border-[#d46a6a]"
                    />
                    <button
                      type="button"
                      disabled={isSubmittingReport || !reportReason.trim()}
                      onClick={() => void handleSubmitReport()}
                      className="px-2.5 py-1 text-xs font-medium bg-[#2a1720] border border-[#d46a6a]/45 text-[#f0d0d0] hover:bg-[#381d29] disabled:opacity-40 cursor-pointer"
                    >
                      Submit Report
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowReportForm(false)}
                      className="px-2 py-1 text-xs text-[#8d99b0] hover:text-[#f0eee9] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* COMPOSE MODE: Typing */}
            {mode === 'compose' && composePhase === 'typing' && (
              <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div
                    className="inline-flex p-0.5 bg-[#0e1526] border border-[#bacce8]/16"
                    role="tablist"
                    aria-label="Constellation layout mode"
                  >
                    {LAYOUT_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        role="tab"
                        aria-selected={composeLayoutMode === m.id}
                        onClick={() => setComposeLayoutMode(m.id)}
                        className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                          composeLayoutMode === m.id
                            ? 'bg-[#1d2b47] text-[#f0eee9]'
                            : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    disabled={
                      composeLayoutMode === 'linear' || composeWords.length === 0
                    }
                    onClick={() => setComposeSeedOffset((n) => n + 1)}
                    className="px-2.5 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    Re-arrange
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowReadingOrder((v) => !v)}
                    aria-pressed={showReadingOrder}
                    className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      showReadingOrder
                        ? 'bg-[#1a253d] border-[#7da8e6]/60 text-[#bfd8fb]'
                        : 'bg-transparent border-[#bacce8]/18 text-[#c9d3e6] hover:text-[#f0eee9]'
                    }`}
                  >
                    Reading Order
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleReturnToUniverse}
                    className="px-3 py-1.5 text-xs font-medium text-[#9aa6bc] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={composeWords.length === 0}
                    onClick={() => setComposePhase('casting')}
                    className="px-4 py-1.5 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Finish &amp; Place
                  </button>
                </div>
              </div>
            )}

            {/* COMPOSE MODE: Casting & Placement */}
            {mode === 'compose' && composePhase === 'casting' && (
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                  <input
                    type="text"
                    autoFocus
                    value={composeTitle}
                    onChange={(e) => setComposeTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSaveComposition();
                    }}
                    placeholder="Name this composition..."
                    maxLength={40}
                    className="flex-1 min-w-[180px] px-3 py-1.5 text-xs font-display bg-[#0f1628] border border-[#bacce8]/25 text-[#f0eee9] placeholder:text-[#657087] focus:outline-none focus:border-[#7da8e6]"
                  />

                  <select
                    value={composeCluster}
                    onChange={(e) =>
                      setComposeCluster(e.target.value as ClusterId)
                    }
                    aria-label="Destination cluster"
                    className="px-2.5 py-1.5 text-xs bg-[#0f1628] border border-[#bacce8]/22 text-[#f0eee9] focus:outline-none focus:border-[#7da8e6] cursor-pointer"
                  >
                    {UNIVERSE_CLUSTERS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    {ACCENT_OPTIONS.map((acc) => (
                      <button
                        key={acc}
                        type="button"
                        onClick={() =>
                          setVisualSettings((s) => ({ ...s, accent: acc }))
                        }
                        title={STAR_ACCENT_PALETTE[acc].label}
                        className={`w-5 h-5 border cursor-pointer ${
                          visualSettings.accent === acc
                            ? 'border-[#f0eee9]'
                            : 'border-[#bacce8]/20 opacity-65 hover:opacity-100'
                        }`}
                        style={{
                          backgroundColor: STAR_ACCENT_PALETTE[acc].swatch,
                        }}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setComposePhase('typing')}
                    className="px-3 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/20 text-[#c9d3e6] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Keep Writing
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportActive('png')}
                    className="px-3 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/20 text-[#c9d3e6] hover:text-[#f0eee9] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PNG
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveComposition}
                    className="px-4 py-1.5 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {editingMessageId ? 'Save Changes' : 'Place in Universe'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Astronymic Alphabet Reference Modal (supports both live insert & loose glyph placement) */}
      {showAlphabet && (
        <AstronymicAlphabetDrawer
          runeStyle={runeStyle}
          canInsert={mode === 'compose' && composePhase === 'typing'}
          onInsertChar={(ch) => setComposeText((prev) => prev + ch)}
          onPlaceLooseGlyph={handlePlaceLooseGlyph}
          onClose={() => setShowAlphabet(false)}
        />
      )}
    </div>
  );
}
