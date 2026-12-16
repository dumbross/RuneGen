import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Rune, generateDistinctRune } from './rune';
import { DEFAULT_RUNE_STYLE, RuneStyle } from './runeStyle';
import { ImportedDictionaryResult } from './dictionary';
import {
  AlphabetTableBuilder,
  CharacterPreset,
  DIGITS,
  LETTERS,
} from './components/AlphabetTableBuilder';
import { ClassicStage } from './components/ClassicStage';
import { StyleContextMenu, StyleToolbar } from './components/StyleControls';
import { DictionaryModal } from './components/DictionaryModal';

type AppView = 'builder' | 'pool' | 'classic';

const STORAGE_KEY = 'watabou-rune-alphabet-v1';

interface SavedState {
  name?: string;
  preset: CharacterPreset;
  customChars: string[];
  locked: string[];
  assignments: Record<string, string | null>;
  style?: Partial<RuneStyle>;
}

function buildInitialAssignments(): Record<string, Rune | null> {
  const allChars = [...LETTERS, ...DIGITS];
  const existing: Rune[] = [];
  const map: Record<string, Rune | null> = {};

  for (const ch of allChars) {
    const rune = generateDistinctRune(existing);
    existing.push(rune);
    map[ch] = rune;
  }

  return map;
}

function loadInitialState(): {
  name: string;
  preset: CharacterPreset;
  customChars: string[];
  locked: Set<string>;
  assignments: Record<string, Rune | null>;
  style: RuneStyle;
} {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedState>;
      const name =
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name
          : 'Rune Dictionary';
      const preset: CharacterPreset =
        parsed.preset === 'az' ||
        parsed.preset === '09' ||
        parsed.preset === 'all'
          ? parsed.preset
          : 'all';
      const customChars = Array.isArray(parsed.customChars)
        ? parsed.customChars.filter(
            (c): c is string => typeof c === 'string' && c.length === 1
          )
        : [];
      const locked = new Set(
        Array.isArray(parsed.locked)
          ? parsed.locked.filter((c): c is string => typeof c === 'string')
          : []
      );
      const style: RuneStyle = {
        ...DEFAULT_RUNE_STYLE,
        ...(parsed.style && typeof parsed.style === 'object'
          ? parsed.style
          : {}),
      };
      const assignments: Record<string, Rune | null> = {};
      if (parsed.assignments && typeof parsed.assignments === 'object') {
        for (const [char, key] of Object.entries(parsed.assignments)) {
          if (typeof key === 'string') {
            assignments[char] = Rune.fromKey(key);
          } else {
            assignments[char] = null;
          }
        }
        return { name, preset, customChars, locked, assignments, style };
      }
    }
  } catch {
    // Fall back to fresh procedural alphabet
  }

  return {
    name: 'Rune Dictionary',
    preset: 'all',
    customChars: [],
    locked: new Set(),
    assignments: buildInitialAssignments(),
    style: DEFAULT_RUNE_STYLE,
  };
}

export function App() {
  const initial = useMemo(() => loadInitialState(), []);

  const [view, setView] = useState<AppView>('builder');
  const [dictionaryName, setDictionaryName] = useState<string>(initial.name);
  const [preset, setPreset] = useState<CharacterPreset>(initial.preset);
  const [customChars, setCustomChars] = useState<string[]>(initial.customChars);
  const [lockedChars, setLockedChars] = useState<Set<string>>(initial.locked);
  const [assignments, setAssignments] = useState<Record<string, Rune | null>>(
    initial.assignments
  );
  const [runeStyle, setRuneStyle] = useState<RuneStyle>(initial.style);
  const [selectedChar, setSelectedChar] = useState<string>('A');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [showDictionaryModal, setShowDictionaryModal] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  // Persist assignments, dictionary name, style, and preferences to localStorage
  useEffect(() => {
    try {
      const serializedAssignments: Record<string, string | null> = {};
      for (const [char, rune] of Object.entries(assignments)) {
        serializedAssignments[char] = rune ? rune.toKey() : null;
      }
      const payload: SavedState = {
        name: dictionaryName,
        preset,
        customChars,
        locked: Array.from(lockedChars),
        assignments: serializedAssignments,
        style: runeStyle,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private mode errors
    }
  }, [dictionaryName, preset, customChars, lockedChars, assignments, runeStyle]);

  const activePresetChars = useMemo(() => {
    const base =
      preset === 'az'
        ? LETTERS
        : preset === '09'
          ? DIGITS
          : [...LETTERS, ...DIGITS];
    return [...base, ...customChars.filter((c) => !base.includes(c))];
  }, [preset, customChars]);

  const handleToggleStyle = useCallback((key: keyof RuneStyle) => {
    setRuneStyle((prev) => {
      if (key === 'pixel') {
        return { ...prev, pixel: !prev.pixel };
      }
      if (prev.pixel) {
        return { ...prev, pixel: false, [key]: true };
      }
      return { ...prev, [key]: !prev[key] };
    });
  }, []);

  const handleAssignRune = useCallback((char: string, rune: Rune | null) => {
    setAssignments((prev) => ({
      ...prev,
      [char]: rune,
    }));
  }, []);

  const handleToggleLock = useCallback((char: string) => {
    setLockedChars((prev) => {
      const next = new Set(prev);
      if (next.has(char)) {
        next.delete(char);
      } else {
        next.add(char);
      }
      return next;
    });
  }, []);

  const handleAddCustomChar = useCallback((char: string) => {
    if (LETTERS.includes(char) || DIGITS.includes(char)) return;
    setCustomChars((prev) => (prev.includes(char) ? prev : [...prev, char]));
  }, []);

  const handleRemoveCustomChar = useCallback((char: string) => {
    setCustomChars((prev) => prev.filter((c) => c !== char));
    setLockedChars((prev) => {
      const next = new Set(prev);
      next.delete(char);
      return next;
    });
    setAssignments((prev) => {
      const next = { ...prev };
      delete next[char];
      return next;
    });
  }, []);

  const handleAutoFillEmpty = useCallback((chars: string[]) => {
    setAssignments((prev) => {
      const next = { ...prev };
      const existing: Rune[] = Object.values(next).filter(
        (r): r is Rune => r !== null
      );

      for (const ch of chars) {
        if (!next[ch]) {
          const rune = generateDistinctRune(existing);
          existing.push(rune);
          next[ch] = rune;
        }
      }
      return next;
    });
  }, []);

  const handleRandomizeUnlocked = useCallback(
    (chars: string[]) => {
      setAssignments((prev) => {
        const next = { ...prev };
        const existing: Rune[] = [];

        for (const [ch, rune] of Object.entries(next)) {
          if (rune && (lockedChars.has(ch) || !chars.includes(ch))) {
            existing.push(rune);
          }
        }

        for (const ch of chars) {
          if (lockedChars.has(ch)) continue;
          const rune = generateDistinctRune(existing);
          existing.push(rune);
          next[ch] = rune;
        }

        return next;
      });
    },
    [lockedChars]
  );

  const handleClearUnlocked = useCallback(
    (chars: string[]) => {
      setAssignments((prev) => {
        const next = { ...prev };
        for (const ch of chars) {
          if (!lockedChars.has(ch)) {
            next[ch] = null;
          }
        }
        return next;
      });
    },
    [lockedChars]
  );

  const handleRollSingle = useCallback(
    (char: string) => {
      if (lockedChars.has(char)) return;
      setAssignments((prev) => {
        const others = Object.entries(prev)
          .filter(([c, r]) => c !== char && r !== null)
          .map(([, r]) => r as Rune);
        return {
          ...prev,
          [char]: generateDistinctRune(others),
        };
      });
    },
    [lockedChars]
  );

  const handleImportDictionary = useCallback(
    (imported: ImportedDictionaryResult) => {
      setDictionaryName(imported.name);
      setPreset(imported.preset);
      setCustomChars(imported.customChars);
      setLockedChars(imported.locked);
      setAssignments(imported.assignments);
      setRuneStyle(imported.style);
      const firstKey = Object.keys(imported.assignments)[0];
      if (firstKey) {
        setSelectedChar(firstKey);
      }
      setView('builder');
    },
    []
  );

  const handleWorkspaceContextMenu = (e: React.MouseEvent) => {
    if (showDictionaryModal) return;
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')
    ) {
      return;
    }
    e.preventDefault();
    setContextMenu({ x: e.clientX, y: e.clientY });
  };

  return (
    <div
      className="min-h-screen bg-[#cccac2] text-[#222222] flex flex-col"
      onContextMenu={handleWorkspaceContextMenu}
    >
      {/* Three-Zone Top Bar */}
      <header className="w-full border-b border-[#222222]/15 bg-[#cccac2]">
        <div className="max-w-[1380px] mx-auto px-5 sm:px-8 h-14 flex items-center justify-between gap-8">
          <span className="text-base font-bold tracking-tight text-[#222222] whitespace-nowrap shrink-0">
            RuneGenerator
          </span>

          <nav
            className="flex items-center gap-6 text-sm font-medium"
            aria-label="Primary navigation"
          >
            {(
              [
                { id: 'builder', label: 'Alphabet Table' },
                { id: 'pool', label: 'Rune Pool' },
                { id: 'classic', label: 'Classic Alphabet' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                  view === item.id
                    ? 'border-[#222222] text-[#222222]'
                    : 'border-transparent text-[#222222]/60 hover:text-[#222222]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setShowDictionaryModal(true)}
            className="px-4 py-2 text-xs font-medium bg-[#222222] text-[#e8e6df] hover:bg-[#333333] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Export Dictionary
          </button>
        </div>
      </header>

      {/* Live Rune Stroke Style Controls */}
      <StyleToolbar style={runeStyle} onToggleStyle={handleToggleStyle} />

      {/* Main Content */}
      <main className="flex-1 w-full">
        {view === 'builder' ? (
          <AlphabetTableBuilder
            preset={preset}
            onPresetChange={setPreset}
            customChars={customChars}
            onAddCustomChar={handleAddCustomChar}
            onRemoveCustomChar={handleRemoveCustomChar}
            assignments={assignments}
            lockedChars={lockedChars}
            selectedChar={selectedChar}
            onSelectChar={setSelectedChar}
            onAssignRune={handleAssignRune}
            onToggleLock={handleToggleLock}
            onAutoFillEmpty={handleAutoFillEmpty}
            onRandomizeUnlocked={handleRandomizeUnlocked}
            onClearUnlocked={handleClearUnlocked}
            onRollSingle={handleRollSingle}
            runeStyle={runeStyle}
            poolRefreshSignal={refreshSignal}
          />
        ) : (
          <ClassicStage
            mode={view}
            availableChars={activePresetChars}
            selectedChar={selectedChar}
            onSelectChar={setSelectedChar}
            onAssignToChar={handleAssignRune}
            runeStyle={runeStyle}
            refreshSignal={refreshSignal}
          />
        )}
      </main>

      {/* Watabou-style Right-Click Context Menu */}
      {contextMenu && (
        <StyleContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          style={runeStyle}
          onNew={() => setRefreshSignal((n) => n + 1)}
          onToggleStyle={handleToggleStyle}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Export / Import Dictionary Modal */}
      {showDictionaryModal && (
        <DictionaryModal
          dictionaryName={dictionaryName}
          onDictionaryNameChange={setDictionaryName}
          preset={preset}
          activeChars={activePresetChars}
          assignments={assignments}
          lockedChars={lockedChars}
          runeStyle={runeStyle}
          onImport={handleImportDictionary}
          onClose={() => setShowDictionaryModal(false)}
        />
      )}
    </div>
  );
}
