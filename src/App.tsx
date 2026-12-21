import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { Rune, generateDistinctRune } from './rune';
import { RuneStyle } from './runeStyle';
import { ImportedDictionaryResult } from './dictionary';
import {
  LanguageProfile,
  RuneLanguage,
  createNewRuneLanguage,
  loadLanguagesState,
  saveLanguagesState,
} from './languages';
import {
  AlphabetTableBuilder,
  CharacterPreset,
  DIGITS,
  LETTERS,
} from './components/AlphabetTableBuilder';
import { ClassicStage } from './components/ClassicStage';
import { StyleContextMenu, StyleToolbar } from './components/StyleControls';
import { DictionaryModal } from './components/DictionaryModal';
import { LanguageBar } from './components/LanguageBar';
import { WillowScriptView } from './components/WillowScriptView';
import { AstronymicView } from './components/AstronymicView';

type RuneToolView = 'builder' | 'pool' | 'classic';

export function App() {
  const initial = useMemo(() => loadLanguagesState(), []);

  const [languages, setLanguages] = useState<LanguageProfile[]>(
    initial.languages
  );
  const [activeLangId, setActiveLangId] = useState<string>(initial.activeId);
  const [lastRuneLangId, setLastRuneLangId] = useState<string>(
    () =>
      initial.languages.find((l) => l.kind === 'runes')?.id ??
      initial.languages[0].id
  );
  const [view, setView] = useState<RuneToolView>('builder');
  const [selectedChar, setSelectedChar] = useState<string>('A');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [showDictionaryModal, setShowDictionaryModal] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    saveLanguagesState(activeLangId, languages);
  }, [activeLangId, languages]);

  const activeLanguage = useMemo(
    () => languages.find((l) => l.id === activeLangId) ?? languages[0],
    [languages, activeLangId]
  );

  useEffect(() => {
    if (activeLanguage.kind === 'runes') {
      setLastRuneLangId(activeLanguage.id);
    }
  }, [activeLanguage]);

  const isWillow = activeLanguage.kind === 'willowscript';
  const isAstronymic = activeLanguage.kind === 'astronymic';
  const activeRuneLang: RuneLanguage | null =
    activeLanguage.kind === 'runes' ? activeLanguage : null;

  const updateActiveLanguage = useCallback(
    (updater: (lang: LanguageProfile) => LanguageProfile) => {
      setLanguages((prev) =>
        prev.map((lang) => (lang.id === activeLangId ? updater(lang) : lang))
      );
    },
    [activeLangId]
  );

  const updateActiveRuneLanguage = useCallback(
    (updater: (lang: RuneLanguage) => RuneLanguage) => {
      updateActiveLanguage((lang) =>
        lang.kind === 'runes' ? updater(lang) : lang
      );
    },
    [updateActiveLanguage]
  );

  const navigateToAstronymic = useCallback(() => {
    const astro = languages.find((l) => l.kind === 'astronymic');
    if (astro) setActiveLangId(astro.id);
  }, [languages]);

  const navigateToWillow = useCallback(() => {
    const willow = languages.find((l) => l.kind === 'willowscript');
    if (willow) setActiveLangId(willow.id);
  }, [languages]);

  const navigateToRuneView = useCallback(
    (targetView: RuneToolView) => {
      const targetRune =
        languages.find((l) => l.id === lastRuneLangId && l.kind === 'runes') ??
        languages.find((l) => l.kind === 'runes');
      if (targetRune) {
        setActiveLangId(targetRune.id);
      }
      setView(targetView);
    },
    [languages, lastRuneLangId]
  );

  const handleCreateRuneLanguage = useCallback((name: string) => {
    const created = createNewRuneLanguage(name);
    setLanguages((prev) => [...prev, created]);
    setActiveLangId(created.id);
    setView('builder');
  }, []);

  const handleDeleteLanguage = useCallback(
    (id: string) => {
      setLanguages((prev) => {
        const next = prev.filter((l) => l.id !== id);
        if (next.length === 0) return prev;
        if (activeLangId === id) {
          const fallbackRune = next.find((l) => l.kind === 'runes') ?? next[0];
          setActiveLangId(fallbackRune.id);
        }
        return next;
      });
    },
    [activeLangId]
  );

  const handleToggleStyle = useCallback(
    (key: keyof RuneStyle) => {
      updateActiveLanguage((lang) => {
        const prev = lang.style;
        let nextStyle: RuneStyle;
        if (key === 'pixel') {
          nextStyle = { ...prev, pixel: !prev.pixel };
        } else if (prev.pixel) {
          nextStyle = { ...prev, pixel: false, [key]: true };
        } else {
          nextStyle = { ...prev, [key]: !prev[key] };
        }
        return { ...lang, style: nextStyle };
      });
    },
    [updateActiveLanguage]
  );

  const handleDictionaryNameChange = useCallback(
    (name: string) => {
      updateActiveLanguage((lang) => ({ ...lang, name }));
    },
    [updateActiveLanguage]
  );

  const handlePresetChange = useCallback(
    (preset: CharacterPreset) => {
      updateActiveRuneLanguage((lang) => ({ ...lang, preset }));
    },
    [updateActiveRuneLanguage]
  );

  const handleAssignRune = useCallback(
    (char: string, rune: Rune | null) => {
      updateActiveRuneLanguage((lang) => ({
        ...lang,
        assignments: {
          ...lang.assignments,
          [char]: rune,
        },
      }));
    },
    [updateActiveRuneLanguage]
  );

  const handleToggleLock = useCallback(
    (char: string) => {
      updateActiveRuneLanguage((lang) => {
        const set = new Set(lang.locked);
        if (set.has(char)) set.delete(char);
        else set.add(char);
        return { ...lang, locked: Array.from(set) };
      });
    },
    [updateActiveRuneLanguage]
  );

  const handleAddCustomChar = useCallback(
    (char: string) => {
      if (LETTERS.includes(char) || DIGITS.includes(char)) return;
      updateActiveRuneLanguage((lang) => ({
        ...lang,
        customChars: lang.customChars.includes(char)
          ? lang.customChars
          : [...lang.customChars, char],
      }));
    },
    [updateActiveRuneLanguage]
  );

  const handleRemoveCustomChar = useCallback(
    (char: string) => {
      updateActiveRuneLanguage((lang) => {
        const nextAssignments = { ...lang.assignments };
        delete nextAssignments[char];
        return {
          ...lang,
          customChars: lang.customChars.filter((c) => c !== char),
          locked: lang.locked.filter((c) => c !== char),
          assignments: nextAssignments,
        };
      });
    },
    [updateActiveRuneLanguage]
  );

  const handleAutoFillEmpty = useCallback(
    (chars: string[]) => {
      updateActiveRuneLanguage((lang) => {
        const next = { ...lang.assignments };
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
        return { ...lang, assignments: next };
      });
    },
    [updateActiveRuneLanguage]
  );

  const handleRandomizeUnlocked = useCallback(
    (chars: string[]) => {
      updateActiveRuneLanguage((lang) => {
        const lockedSet = new Set(lang.locked);
        const next = { ...lang.assignments };
        const existing: Rune[] = [];

        for (const [ch, rune] of Object.entries(next)) {
          if (rune && (lockedSet.has(ch) || !chars.includes(ch))) {
            existing.push(rune);
          }
        }

        for (const ch of chars) {
          if (lockedSet.has(ch)) continue;
          const rune = generateDistinctRune(existing);
          existing.push(rune);
          next[ch] = rune;
        }
        return { ...lang, assignments: next };
      });
    },
    [updateActiveRuneLanguage]
  );

  const handleClearUnlocked = useCallback(
    (chars: string[]) => {
      updateActiveRuneLanguage((lang) => {
        const lockedSet = new Set(lang.locked);
        const next = { ...lang.assignments };
        for (const ch of chars) {
          if (!lockedSet.has(ch)) {
            next[ch] = null;
          }
        }
        return { ...lang, assignments: next };
      });
    },
    [updateActiveRuneLanguage]
  );

  const handleRollSingle = useCallback(
    (char: string) => {
      updateActiveRuneLanguage((lang) => {
        if (lang.locked.includes(char)) return lang;
        const others = Object.entries(lang.assignments)
          .filter(([c, r]) => c !== char && r !== null)
          .map(([, r]) => r as Rune);
        return {
          ...lang,
          assignments: {
            ...lang.assignments,
            [char]: generateDistinctRune(others),
          },
        };
      });
    },
    [updateActiveRuneLanguage]
  );

  const handleImportDictionary = useCallback(
    (imported: ImportedDictionaryResult) => {
      if (activeLanguage.kind === 'runes') {
        updateActiveRuneLanguage((lang) => ({
          ...lang,
          name: imported.name,
          preset: imported.preset,
          customChars: imported.customChars,
          locked: Array.from(imported.locked),
          assignments: imported.assignments,
          style: imported.style,
        }));
      } else {
        const created: RuneLanguage = {
          id: `rune-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          kind: 'runes',
          name: imported.name,
          preset: imported.preset,
          customChars: imported.customChars,
          locked: Array.from(imported.locked),
          assignments: imported.assignments,
          style: imported.style,
        };
        setLanguages((prev) => [...prev, created]);
        setActiveLangId(created.id);
      }

      const firstKey = Object.keys(imported.assignments)[0];
      if (firstKey) setSelectedChar(firstKey);
      setView('builder');
    },
    [activeLanguage.kind, updateActiveRuneLanguage]
  );

  const activePresetChars = useMemo(() => {
    if (!activeRuneLang) return [...LETTERS, ...DIGITS];
    const base =
      activeRuneLang.preset === 'az'
        ? LETTERS
        : activeRuneLang.preset === '09'
          ? DIGITS
          : [...LETTERS, ...DIGITS];
    return [
      ...base,
      ...activeRuneLang.customChars.filter((c) => !base.includes(c)),
    ];
  }, [activeRuneLang]);

  const lockedSet = useMemo(
    () => new Set(activeRuneLang?.locked ?? []),
    [activeRuneLang]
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
      className="min-h-screen bg-[#060911] text-[#f0eee9] flex flex-col"
      onContextMenu={handleWorkspaceContextMenu}
    >
      {/* Clean Three-Zone Top Bar */}
      <header className="w-full border-b border-[#bacce8]/12 bg-[#070a12] relative z-30">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-7 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={navigateToAstronymic}
            className="font-display text-[15px] font-semibold tracking-tight text-[#f0eee9] hover:text-[#bfd8fb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            RuneGenerator
          </button>

          <nav
            className="flex items-center gap-5 sm:gap-7 text-xs sm:text-[13px] font-medium overflow-x-auto no-scrollbar"
            aria-label="Primary navigation"
          >
            <button
              type="button"
              onClick={navigateToAstronymic}
              className={`py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                isAstronymic
                  ? 'border-[#7da8e6] text-[#f0eee9]'
                  : 'border-transparent text-[#8c98ae] hover:text-[#f0eee9]'
              }`}
            >
              Astronymic
            </button>

            <button
              type="button"
              onClick={() => navigateToRuneView('builder')}
              className={`py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                activeRuneLang && view === 'builder'
                  ? 'border-[#7da8e6] text-[#f0eee9]'
                  : 'border-transparent text-[#8c98ae] hover:text-[#f0eee9]'
              }`}
            >
              Alphabet Table
            </button>

            <button
              type="button"
              onClick={() => navigateToRuneView('pool')}
              className={`py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                activeRuneLang && view === 'pool'
                  ? 'border-[#7da8e6] text-[#f0eee9]'
                  : 'border-transparent text-[#8c98ae] hover:text-[#f0eee9]'
              }`}
            >
              Rune Pool
            </button>

            <button
              type="button"
              onClick={() => navigateToRuneView('classic')}
              className={`py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                activeRuneLang && view === 'classic'
                  ? 'border-[#7da8e6] text-[#f0eee9]'
                  : 'border-transparent text-[#8c98ae] hover:text-[#f0eee9]'
              }`}
            >
              Classic
            </button>

            <button
              type="button"
              onClick={navigateToWillow}
              className={`py-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                isWillow
                  ? 'border-[#7da8e6] text-[#f0eee9]'
                  : 'border-transparent text-[#8c98ae] hover:text-[#f0eee9]'
              }`}
            >
              WillowScript
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setShowDictionaryModal(true)}
            className="px-3.5 py-2 text-xs font-medium bg-[#121a2b] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#7da8e6]/60 hover:bg-[#182238] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#7da8e6]" />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* Contextual Language & Style Toolbars (Recede completely during Astronymic Universe immersion) */}
      {!isAstronymic && (
        <>
          <LanguageBar
            languages={languages}
            activeId={activeLanguage.id}
            onSelect={setActiveLangId}
            onCreateRuneLanguage={handleCreateRuneLanguage}
            onDeleteLanguage={handleDeleteLanguage}
          />
          <StyleToolbar
            style={activeLanguage.style}
            onToggleStyle={handleToggleStyle}
            languageKind={activeLanguage.kind}
          />
        </>
      )}

      {/* Main Experience Stage */}
      <main className="flex-1 w-full">
        {isAstronymic ? (
          <AstronymicView
            runeStyle={activeLanguage.style}
            refreshSignal={refreshSignal}
          />
        ) : isWillow ? (
          <WillowScriptView runeStyle={activeLanguage.style} />
        ) : activeRuneLang && view === 'builder' ? (
          <AlphabetTableBuilder
            preset={activeRuneLang.preset}
            onPresetChange={handlePresetChange}
            customChars={activeRuneLang.customChars}
            onAddCustomChar={handleAddCustomChar}
            onRemoveCustomChar={handleRemoveCustomChar}
            assignments={activeRuneLang.assignments}
            lockedChars={lockedSet}
            selectedChar={selectedChar}
            onSelectChar={setSelectedChar}
            onAssignRune={handleAssignRune}
            onToggleLock={handleToggleLock}
            onAutoFillEmpty={handleAutoFillEmpty}
            onRandomizeUnlocked={handleRandomizeUnlocked}
            onClearUnlocked={handleClearUnlocked}
            onRollSingle={handleRollSingle}
            runeStyle={activeRuneLang.style}
            poolRefreshSignal={refreshSignal}
          />
        ) : activeRuneLang ? (
          <ClassicStage
            mode={view === 'pool' ? 'pool' : 'classic'}
            availableChars={activePresetChars}
            selectedChar={selectedChar}
            onSelectChar={setSelectedChar}
            onAssignToChar={handleAssignRune}
            runeStyle={activeRuneLang.style}
            refreshSignal={refreshSignal}
          />
        ) : null}
      </main>

      {/* Right-Click Quick Style Menu */}
      {contextMenu && (
        <StyleContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          style={activeLanguage.style}
          languageKind={activeLanguage.kind}
          onNew={() => setRefreshSignal((n) => n + 1)}
          onToggleStyle={handleToggleStyle}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Export / Import Dictionary & Font Modal */}
      {showDictionaryModal && (
        <DictionaryModal
          languageKind={activeLanguage.kind}
          dictionaryName={activeLanguage.name}
          onDictionaryNameChange={handleDictionaryNameChange}
          preset={activeRuneLang?.preset ?? 'all'}
          activeChars={activePresetChars}
          assignments={activeRuneLang?.assignments ?? {}}
          lockedChars={lockedSet}
          runeStyle={activeLanguage.style}
          onImport={handleImportDictionary}
          onClose={() => setShowDictionaryModal(false)}
        />
      )}
    </div>
  );
}
