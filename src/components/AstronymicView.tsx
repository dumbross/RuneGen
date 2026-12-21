import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Eye,
  EyeOff,
  Pencil,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ConstellationLayoutMode,
  exportAstronymicHandoutPng,
  exportAstronymicHandoutSvg,
} from '../astronymic';
import { RuneStyle } from '../runeStyle';
import {
  CameraFlightTarget,
  CameraNavReadout,
  ComposePhase,
  UniverseCanvas,
  UniverseMode,
} from '../universe/UniverseCanvas';
import {
  buildMessageGeometry3D,
  splitAstronymicWords,
} from '../universe/astronymicGeometry3d';
import {
  ClusterId,
  DEFAULT_VISUAL_SETTINGS,
  STAR_ACCENT_PALETTE,
  StarAccent,
  UNIVERSE_CLUSTERS,
  UniverseMessage,
  UniverseVisualSettings,
  computeNextCelestialPosition,
  loadUniverseMessages,
  loadVisualSettings,
  saveUniverseMessages,
  saveVisualSettings,
} from '../universe/messages';
import { AstronymicAlphabetDrawer } from '../universe/AstronymicAlphabetDrawer';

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

export function AstronymicView({
  runeStyle,
  refreshSignal,
}: AstronymicViewProps) {
  const [messages, setMessages] = useState<UniverseMessage[]>(() =>
    loadUniverseMessages()
  );
  const [visualSettings, setVisualSettings] = useState<UniverseVisualSettings>(
    () => loadVisualSettings()
  );

  const [mode, setMode] = useState<UniverseMode>('explore');
  const [composePhase, setComposePhase] = useState<ComposePhase>('typing');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(
    null
  );
  const [activeCluster, setActiveCluster] = useState<ClusterId | null>(null);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [showReadingOrder, setShowReadingOrder] = useState(false);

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
  const [searchFilter, setSearchFilter] = useState<'all' | 'mine'>('all');
  const [showAlphabet, setShowAlphabet] = useState(false);
  const [showAppearance, setShowAppearance] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const [flightTarget, setFlightTarget] = useState<CameraFlightTarget | null>(
    null
  );
  const [navReadout, setNavReadout] = useState<CameraNavReadout>({
    ra: '00h 00m',
    dec: '+7.1°',
    dist: '48.4 ly',
  });

  const composeInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    saveUniverseMessages(messages);
  }, [messages]);

  useEffect(() => {
    saveVisualSettings(visualSettings);
  }, [visualSettings]);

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

  // Re-arrange active constellation on right-click "New Layout"
  useEffect(() => {
    if (refreshSignal === 0) return;
    if (mode === 'compose') {
      setComposeSeedOffset((n) => n + 1);
    } else if (mode === 'inspect' && selectedMessageId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === selectedMessageId ? { ...m, seedOffset: m.seedOffset + 1 } : m
        )
      );
    }
  }, [refreshSignal, mode, selectedMessageId]);

  // Focus text input when entering compose typing mode
  useEffect(() => {
    if (mode === 'compose' && composePhase === 'typing') {
      const t = window.setTimeout(() => {
        composeInputRef.current?.focus();
      }, 120);
      return () => window.clearTimeout(t);
    }
  }, [mode, composePhase]);

  const handleReturnToUniverse = useCallback(() => {
    setMode('explore');
    setComposePhase('typing');
    setSelectedMessageId(null);
    setEditingMessageId(null);
    setActiveCluster(null);
    setShowReadingOrder(false);
    setDockCollapsed(false);
    flyCamera(OVERVIEW_CAMERA, OVERVIEW_TARGET);
  }, [flyCamera]);

  const handleSelectMessage = useCallback(
    (id: string) => {
      const targetMsg = messages.find((m) => m.id === id);
      if (!targetMsg) return;

      setSelectedMessageId(id);
      setMode('inspect');
      setShowSearch(false);
      setDockCollapsed(false);

      // Compute comfortable framing distance based on constellation radius
      const geom = buildMessageGeometry3D(
        targetMsg.text,
        targetMsg.layoutMode,
        targetMsg.seedOffset,
        visualSettings.spacing
      );
      const dist = Math.max(8.5, geom.radius * 2.25);
      const [x, y, z] = targetMsg.position;
      flyCamera([x, y + 0.35, z + dist], [x, y, z]);
    },
    [messages, visualSettings.spacing, flyCamera]
  );

  const handleStartCompose = useCallback(() => {
    setEditingMessageId(null);
    setComposeText('');
    setComposeTitle('');
    setComposeCluster('personal');
    setComposeLayoutMode('branching');
    setComposeSeedOffset(0);
    setComposePhase('typing');
    setSelectedMessageId(null);
    setShowSearch(false);
    setDockCollapsed(false);
    setMode('compose');
  }, []);

  const handleEditMessage = useCallback((msg: UniverseMessage) => {
    setEditingMessageId(msg.id);
    setComposeText(msg.text);
    setComposeTitle(msg.title);
    setComposeCluster(msg.cluster);
    setComposeLayoutMode(msg.layoutMode);
    setComposeSeedOffset(msg.seedOffset);
    setVisualSettings((prev) => ({ ...prev, accent: msg.accent }));
    setComposePhase('typing');
    setMode('compose');
    setDockCollapsed(false);
  }, []);

  const handleSaveComposition = () => {
    const cleanedWords = splitAstronymicWords(composeText);
    if (cleanedWords.length === 0) return;

    const normalizedText = cleanedWords.join(' ');
    const finalTitle =
      composeTitle.trim() ||
      (cleanedWords[0].charAt(0) + cleanedWords[0].slice(1).toLowerCase());

    if (editingMessageId) {
      let updatedMsg: UniverseMessage | null = null;
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== editingMessageId) return m;
          updatedMsg = {
            ...m,
            title: finalTitle,
            text: normalizedText,
            cluster: composeCluster,
            layoutMode: composeLayoutMode,
            seedOffset: composeSeedOffset,
            accent: visualSettings.accent,
          };
          return updatedMsg;
        })
      );

      setEditingMessageId(null);
      setComposePhase('typing');
      if (updatedMsg) {
        const msgRef = updatedMsg as UniverseMessage;
        setSelectedMessageId(msgRef.id);
        setMode('inspect');
        const geom = buildMessageGeometry3D(
          msgRef.text,
          msgRef.layoutMode,
          msgRef.seedOffset,
          visualSettings.spacing
        );
        const dist = Math.max(8.5, geom.radius * 2.25);
        const [x, y, z] = msgRef.position;
        flyCamera([x, y + 0.35, z + dist], [x, y, z]);
      } else {
        handleReturnToUniverse();
      }
      return;
    }

    const position = computeNextCelestialPosition(composeCluster, messages);
    const created: UniverseMessage = {
      id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: finalTitle,
      text: normalizedText,
      cluster: composeCluster,
      layoutMode: composeLayoutMode,
      seedOffset: composeSeedOffset,
      position,
      createdAt: Date.now(),
      isUserCreated: true,
      accent: visualSettings.accent,
      discovered: true,
    };

    setMessages((prev) => [created, ...prev]);
    setRevealedIds((prev) => {
      const next = new Set(prev);
      next.add(created.id);
      return next;
    });
    setComposePhase('typing');
    setSelectedMessageId(created.id);
    setMode('inspect');

    const geom = buildMessageGeometry3D(
      created.text,
      created.layoutMode,
      created.seedOffset,
      visualSettings.spacing
    );
    const dist = Math.max(9.0, geom.radius * 2.35);
    const [x, y, z] = created.position;
    flyCamera([x, y + 0.35, z + dist], [x, y, z]);
  };

  const handleDeleteMessage = (id: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== id));
    if (selectedMessageId === id) {
      handleReturnToUniverse();
    }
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

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (searchFilter === 'mine' && !m.isUserCreated) return false;
      if (!q) return true;
      const clusterName =
        UNIVERSE_CLUSTERS.find((c) => c.id === m.cluster)?.name.toLowerCase() ??
        '';
      const canMatchText = m.isUserCreated || revealedIds.has(m.id);
      return (
        m.title.toLowerCase().includes(q) ||
        clusterName.includes(q) ||
        (canMatchText && m.text.toLowerCase().includes(q))
      );
    });
  }, [messages, searchQuery, searchFilter, revealedIds]);

  const composeWords = useMemo(
    () => splitAstronymicWords(composeText),
    [composeText]
  );

  const selectedRevealed = selectedMessage
    ? revealedIds.has(selectedMessage.id)
    : false;
  const selectedClusterMeta = selectedMessage
    ? UNIVERSE_CLUSTERS.find((c) => c.id === selectedMessage.cluster)
    : null;

  return (
    <div className="relative w-full h-[calc(100vh-56px)] min-h-[540px] bg-[#04060b] overflow-hidden">
      {/* 3D Interactive Universe Canvas */}
      <UniverseCanvas
        messages={messages}
        mode={mode}
        composePhase={composePhase}
        selectedMessageId={selectedMessageId}
        activeCluster={activeCluster}
        composeText={composeText}
        composeLayoutMode={composeLayoutMode}
        composeSeedOffset={composeSeedOffset}
        showReadingOrder={showReadingOrder}
        visualSettings={visualSettings}
        runeStyle={runeStyle}
        flightTarget={flightTarget}
        onSelectMessage={handleSelectMessage}
        onNavReadout={setNavReadout}
      />

      {/* Top-Left Contextual Navigation & Cluster Regions */}
      <div className="pointer-events-none absolute top-4 left-4 sm:left-6 z-20 flex flex-col gap-2 max-w-[calc(100vw-160px)]">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {mode !== 'explore' ? (
            <button
              type="button"
              onClick={handleReturnToUniverse}
              className="px-3 py-1.5 text-xs font-medium bg-[#0a0f1c]/90 border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#7da8e6]/60 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#7da8e6]" />
              Return to Universe
            </button>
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
      </div>

      {/* Top-Right Compact Utility Actions */}
      <div className="pointer-events-auto absolute top-4 right-4 sm:right-6 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setShowSearch((v) => !v);
            setShowAppearance(false);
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
      </div>

      {/* Contextual Search & Saved Constellations Drawer (Top-Right Popover) */}
      {showSearch && (
        <div className="pointer-events-auto absolute top-14 right-4 sm:right-6 z-30 w-[min(360px,calc(100vw-2rem))] max-h-[65vh] bg-[#0a0f1c]/95 border border-[#bacce8]/22 flex flex-col overflow-hidden">
          <div className="p-3 border-b border-[#bacce8]/12 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-[#9aa6bc] shrink-0" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search constellations or clusters..."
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
            <div className="inline-flex gap-1">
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
                Created ({messages.filter((m) => m.isUserCreated).length})
              </button>
            </div>
            <span className="font-mono text-[11px] text-[#657087]">
              Select to approach
            </span>
          </div>

          <div className="overflow-y-auto divide-y divide-[#bacce8]/10">
            {filteredMessages.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-[#657087]">
                No matching constellations found.
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const cl = UNIVERSE_CLUSTERS.find((c) => c.id === msg.cluster);
                const isRevealed = msg.isUserCreated || revealedIds.has(msg.id);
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
                            : `${splitAstronymicWords(msg.text).join('').length} stars`}
                        </span>
                      </div>
                    </div>
                    <span
                      className="w-2 h-2 shrink-0"
                      style={{
                        backgroundColor: STAR_ACCENT_PALETTE[msg.accent].swatch,
                      }}
                      aria-hidden="true"
                    />
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Layer 1: Floating Editorial Human-Language Input (Compose Mode) */}
      {mode === 'compose' && (
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-[118px] sm:bottom-[108px] z-20 flex flex-col items-center px-4 transition-opacity duration-500 ${
            composePhase === 'casting' ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="pointer-events-auto w-full max-w-[640px] flex flex-col items-center gap-2">
            <label htmlFor="astro-live-input" className="sr-only">
              Write a message to form stars
            </label>
            <input
              ref={composeInputRef}
              id="astro-live-input"
              type="text"
              value={composeText}
              onChange={(e) => setComposeText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && composeWords.length > 0) {
                  e.preventDefault();
                  setComposePhase('casting');
                }
              }}
              placeholder="Write a word or message into the dark..."
              autoComplete="off"
              spellCheck={false}
              className="w-full text-center font-display text-xl sm:text-2xl font-medium tracking-wide bg-transparent border-b border-[#bacce8]/25 focus:border-[#7da8e6] text-[#f0eee9] placeholder:text-[#657087] py-2 px-3 focus:outline-none transition-colors"
            />
            <div className="flex items-center gap-2 text-[11px] font-mono text-[#9aa6bc]">
              <span>
                {composeWords.length === 0
                  ? 'Each letter materializes into its Astronymic star glyph'
                  : `${composeWords.length} ${composeWords.length === 1 ? 'word' : 'words'} · ${composeWords.join('').length} stars`}
              </span>
              {composeWords.length > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Press Enter when ready to place in universe</span>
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

      {/* Unified Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div className="pointer-events-none fixed sm:absolute bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(920px,calc(100vw-1.5rem))] flex flex-col items-center gap-1.5">
        {/* Collapse / Expand toggle */}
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
            {/* Optional Optics / Visual Atmosphere Controls Drawer */}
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

            {/* Main Mode-Specific Dock Content */}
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
                    Drag to orbit · Scroll to zoom · Click any constellation to
                    approach
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExploreNext}
                    className="px-3 py-1.5 text-xs font-medium bg-[#131b2d] border border-[#bacce8]/20 text-[#d5dfef] hover:text-[#f0eee9] hover:border-[#bacce8]/40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Visit Constellation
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

            {mode === 'inspect' && selectedMessage && (
              <div className="px-4 py-3 flex flex-col gap-3">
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
                        {formatDate(selectedMessage.createdAt)}
                      </span>
                    </div>

                    {selectedRevealed ? (
                      <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                        <span className="font-display text-sm tracking-widest text-[#bfd8fb] uppercase">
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
                        Written message concealed · Decipher the stars or reveal
                        the script below.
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
                          Hide Message
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Reveal Message
                        </>
                      )}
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
                      onClick={() =>
                        setMessages((prev) =>
                          prev.map((m) =>
                            m.id === selectedMessage.id
                              ? { ...m, seedOffset: m.seedOffset + 1 }
                              : m
                          )
                        )
                      }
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

                    {selectedMessage.isUserCreated && (
                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(selectedMessage.id)}
                        title="Remove constellation from universe"
                        className="p-1.5 text-[#9aa6bc] hover:text-[#d46a6a] border border-[#bacce8]/15 hover:border-[#d46a6a]/45 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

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
                    placeholder="Name this constellation..."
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

      {/* Astronymic Alphabet Reference Modal */}
      {showAlphabet && (
        <AstronymicAlphabetDrawer
          runeStyle={runeStyle}
          canInsert={mode === 'compose' && composePhase === 'typing'}
          onInsertChar={(ch) => setComposeText((prev) => prev + ch)}
          onClose={() => setShowAlphabet(false)}
        />
      )}
    </div>
  );
}
