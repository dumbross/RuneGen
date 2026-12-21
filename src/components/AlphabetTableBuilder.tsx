import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  Plus,
  RefreshCw,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { Rune, generateCandidatePool } from '../rune';
import { RuneStyle } from '../runeStyle';
import { EditableRuneGrid, RuneGlyph } from './RuneGlyph';

export type CharacterPreset = 'az' | '09' | 'all';

export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
export const DIGITS = '0123456789'.split('');

interface AlphabetTableBuilderProps {
  preset: CharacterPreset;
  onPresetChange: (preset: CharacterPreset) => void;
  customChars: string[];
  onAddCustomChar: (char: string) => void;
  onRemoveCustomChar: (char: string) => void;
  assignments: Record<string, Rune | null>;
  lockedChars: Set<string>;
  selectedChar: string;
  onSelectChar: (char: string) => void;
  onAssignRune: (char: string, rune: Rune | null) => void;
  onToggleLock: (char: string) => void;
  onAutoFillEmpty: (chars: string[]) => void;
  onRandomizeUnlocked: (chars: string[]) => void;
  onClearUnlocked: (chars: string[]) => void;
  onRollSingle: (char: string) => void;
  runeStyle: RuneStyle;
  poolRefreshSignal: number;
}

const POOL_SIZE = 30;

export function AlphabetTableBuilder({
  preset,
  onPresetChange,
  customChars,
  onAddCustomChar,
  onRemoveCustomChar,
  assignments,
  lockedChars,
  selectedChar,
  onSelectChar,
  onAssignRune,
  onToggleLock,
  onAutoFillEmpty,
  onRandomizeUnlocked,
  onClearUnlocked,
  onRollSingle,
  runeStyle,
  poolRefreshSignal,
}: AlphabetTableBuilderProps) {
  const [symmetricOnly, setSymmetricOnly] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [pool, setPool] = useState<Rune[]>(() =>
    generateCandidatePool(POOL_SIZE, { symmetricOnly: false })
  );
  const [customInput, setCustomInput] = useState('');
  const [previewText, setPreviewText] = useState('RUNE ALPHABET 01');

  const visibleChars = useMemo(() => {
    const base =
      preset === 'az'
        ? LETTERS
        : preset === '09'
          ? DIGITS
          : [...LETTERS, ...DIGITS];
    return [...base, ...customChars.filter((c) => !base.includes(c))];
  }, [preset, customChars]);

  useEffect(() => {
    if (!visibleChars.includes(selectedChar) && visibleChars.length > 0) {
      onSelectChar(visibleChars[0]);
    }
  }, [visibleChars, selectedChar, onSelectChar]);

  const rollPool = useCallback(
    (symOnly = symmetricOnly) => {
      setPool(generateCandidatePool(POOL_SIZE, { symmetricOnly: symOnly }));
    },
    [symmetricOnly]
  );

  useEffect(() => {
    if (poolRefreshSignal > 0) {
      rollPool();
    }
  }, [poolRefreshSignal, rollPool]);

  const handleToggleSymmetric = (next: boolean) => {
    setSymmetricOnly(next);
    rollPool(next);
  };

  const assignedKeyToChar = useMemo(() => {
    const map = new Map<string, string>();
    for (const [char, rune] of Object.entries(assignments)) {
      if (rune) {
        map.set(rune.toKey(), char);
      }
    }
    return map;
  }, [assignments]);

  const selectedRune = assignments[selectedChar] ?? null;
  const isSelectedLocked = lockedChars.has(selectedChar);

  const assignedCount = useMemo(
    () => visibleChars.filter((ch) => assignments[ch] != null).length,
    [visibleChars, assignments]
  );

  const lockedCount = useMemo(
    () => visibleChars.filter((ch) => lockedChars.has(ch)).length,
    [visibleChars, lockedChars]
  );

  const handlePickFromPool = useCallback(
    (rune: Rune) => {
      if (isSelectedLocked) return;
      onAssignRune(selectedChar, rune.clone());

      if (autoAdvance) {
        const currentIndex = visibleChars.indexOf(selectedChar);
        if (currentIndex !== -1) {
          for (let offset = 1; offset < visibleChars.length; offset++) {
            const nextChar =
              visibleChars[(currentIndex + offset) % visibleChars.length];
            if (!lockedChars.has(nextChar)) {
              onSelectChar(nextChar);
              break;
            }
          }
        }
      }
    },
    [
      isSelectedLocked,
      onAssignRune,
      selectedChar,
      autoAdvance,
      visibleChars,
      lockedChars,
      onSelectChar,
    ]
  );

  const handleTogglePixel = useCallback(
    (x: number, y: number) => {
      if (isSelectedLocked) return;
      const base =
        selectedRune ??
        new Rune(
          Array.from({ length: Rune.HEIGHT }, () =>
            Array.from({ length: Rune.WIDTH }, () => false)
          )
        );
      onAssignRune(selectedChar, base.togglePixel(x, y));
    },
    [isSelectedLocked, selectedRune, onAssignRune, selectedChar]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        rollPool();
        return;
      }

      if (e.key === 'Backspace' || e.key === 'Delete') {
        if (!lockedChars.has(selectedChar)) {
          e.preventDefault();
          onAssignRune(selectedChar, null);
        }
        return;
      }

      const idx = visibleChars.indexOf(selectedChar);
      if (e.key === 'ArrowRight' && idx !== -1) {
        e.preventDefault();
        onSelectChar(visibleChars[(idx + 1) % visibleChars.length]);
        return;
      }
      if (e.key === 'ArrowLeft' && idx !== -1) {
        e.preventDefault();
        onSelectChar(
          visibleChars[(idx - 1 + visibleChars.length) % visibleChars.length]
        );
        return;
      }

      if (e.key.length === 1) {
        const upper = e.key.toUpperCase();
        if (visibleChars.includes(upper)) {
          e.preventDefault();
          onSelectChar(upper);
        } else if (visibleChars.includes(e.key)) {
          e.preventDefault();
          onSelectChar(e.key);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    visibleChars,
    selectedChar,
    lockedChars,
    onSelectChar,
    onAssignRune,
    rollPool,
  ]);

  const handleAddCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customInput.trim().slice(0, 1).toUpperCase();
    if (!cleaned) return;
    onAddCustomChar(cleaned);
    onSelectChar(cleaned);
    setCustomInput('');
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-7 py-7 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_396px] gap-8 items-start">
      {/* Main Workspace: Character Alphabet Table + Live Preview */}
      <section className="flex flex-col gap-6 min-w-0">
        {/* Table Controls Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#bacce8]/12">
          <div className="flex flex-wrap items-center gap-4">
            <div
              className="inline-flex items-center p-0.5 bg-[#0c1220] border border-[#bacce8]/16"
              role="tablist"
              aria-label="Character set"
            >
              {(
                [
                  { id: 'all', label: 'A–Z & 0–9' },
                  { id: 'az', label: 'A–Z' },
                  { id: '09', label: '0–9' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={preset === tab.id}
                  onClick={() => onPresetChange(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    preset === tab.id
                      ? 'bg-[#1a253d] text-[#f0eee9]'
                      : 'text-[#8c98ae] hover:text-[#f0eee9]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs text-[#8c98ae] font-mono tabular-nums">
              <span>
                {assignedCount}/{visibleChars.length} assigned
              </span>
              {lockedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#d46a6a]">{lockedCount} locked</span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={handleAddCustomSubmit}
              className="inline-flex items-center border border-[#bacce8]/18 bg-[#0d1322]"
            >
              <input
                type="text"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value.slice(0, 1))}
                placeholder="+"
                aria-label="Add custom character"
                maxLength={1}
                className="w-8 px-2 py-1.5 text-xs font-mono text-center bg-transparent text-[#f0eee9] placeholder:text-[#657087] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!customInput.trim()}
                title="Add custom character to table"
                className="px-2.5 py-1.5 text-xs font-medium border-l border-[#bacce8]/14 text-[#d5dfef] hover:bg-[#162036] disabled:opacity-35 cursor-pointer disabled:cursor-default whitespace-nowrap shrink-0 inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>

            <button
              type="button"
              onClick={() => onAutoFillEmpty(visibleChars)}
              className="px-3 py-1.5 text-xs font-medium bg-[#0e1525] border border-[#bacce8]/18 text-[#e0e6f2] hover:border-[#7da8e6]/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#7da8e6]" />
              Fill Empty
            </button>

            <button
              type="button"
              onClick={() => onRandomizeUnlocked(visibleChars)}
              className="px-3 py-1.5 text-xs font-medium bg-[#0e1525] border border-[#bacce8]/18 text-[#e0e6f2] hover:border-[#7da8e6]/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Randomize
            </button>

            <button
              type="button"
              onClick={() => onClearUnlocked(visibleChars)}
              className="px-3 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/14 text-[#9aa6bc] hover:text-[#d46a6a] hover:border-[#d46a6a]/45 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        {/* Character-to-Rune Grid */}
        <div
          className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-9 gap-2.5"
          role="grid"
          aria-label="Character alphabet table"
        >
          {visibleChars.map((char) => {
            const rune = assignments[char] ?? null;
            const isSelected = char === selectedChar;
            const isLocked = lockedChars.has(char);
            const isCustom = customChars.includes(char);

            return (
              <div key={char} className="relative group">
                <button
                  type="button"
                  onClick={() => onSelectChar(char)}
                  aria-pressed={isSelected}
                  aria-label={`Character ${char}, ${rune ? 'assigned' : 'unassigned'}${isLocked ? ', locked' : ''}`}
                  className={`w-full flex flex-col items-center justify-between pt-3.5 pb-2.5 px-2 transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7da8e6] ${
                    isSelected
                      ? 'bg-[#141e34] border border-[#7da8e6]'
                      : 'bg-[#0c111d] border border-[#bacce8]/12 hover:bg-[#111829] hover:border-[#bacce8]/30'
                  }`}
                >
                  <div className="h-[52px] flex items-center justify-center">
                    {rune ? (
                      <RuneGlyph
                        rune={rune}
                        pixelSize={6}
                        style={runeStyle}
                        color={isSelected ? '#f8f9fc' : '#e6e4de'}
                      />
                    ) : (
                      <span className="w-[34px] h-[46px] border border-dashed border-[#bacce8]/18 flex items-center justify-center text-xs font-mono text-[#657087]">
                        —
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 flex items-center justify-center gap-1">
                    <span
                      className={`text-sm font-mono font-semibold tabular-nums leading-none ${
                        isSelected ? 'text-[#bfd8fb]' : 'text-[#c9d3e6]'
                      }`}
                    >
                      {char}
                    </span>
                    {isLocked && (
                      <Lock
                        className="w-3 h-3 text-[#d46a6a]"
                        aria-label="Locked"
                      />
                    )}
                  </div>
                </button>

                {isCustom && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveCustomChar(char);
                    }}
                    title={`Remove ${char}`}
                    aria-label={`Remove custom character ${char}`}
                    className="absolute top-1 right-1 p-0.5 text-[#657087] hover:text-[#d46a6a] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Live Text Preview Strip */}
        <div className="pt-5 border-t border-[#bacce8]/12 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label
              htmlFor="rune-preview-input"
              className="font-display text-sm font-medium text-[#f0eee9]"
            >
              Live Specimen
            </label>
            <input
              id="rune-preview-input"
              type="text"
              value={previewText}
              onChange={(e) => setPreviewText(e.target.value)}
              placeholder="Type A–Z or 0–9 to test your runes..."
              className="flex-1 min-w-[220px] max-w-md px-3 py-1.5 text-sm font-mono bg-[#0c111d] border border-[#bacce8]/18 text-[#f0eee9] placeholder:text-[#657087] focus:outline-none focus:border-[#7da8e6]"
            />
          </div>

          <div className="min-h-[88px] p-5 bg-[#0b101b] border border-[#bacce8]/12 flex flex-wrap items-center gap-x-3.5 gap-y-4">
            {previewText.length === 0 ? (
              <span className="text-xs text-[#657087]">
                Type characters above to preview them rendered in your assigned
                alphabet.
              </span>
            ) : (
              previewText.split('').map((rawChar, i) => {
                if (rawChar === ' ') {
                  return <span key={`sp-${i}`} className="w-5 h-[42px]" />;
                }
                const upper = rawChar.toUpperCase();
                const assigned =
                  assignments[upper] ?? assignments[rawChar] ?? null;

                if (assigned) {
                  return (
                    <button
                      key={`ch-${i}`}
                      type="button"
                      onClick={() => {
                        if (visibleChars.includes(upper)) onSelectChar(upper);
                        else if (visibleChars.includes(rawChar))
                          onSelectChar(rawChar);
                      }}
                      title={`Character ${upper}`}
                      className="cursor-pointer hover:opacity-75 transition-opacity"
                    >
                      <RuneGlyph
                        rune={assigned}
                        pixelSize={6}
                        style={runeStyle}
                        color="#f0eee9"
                      />
                    </button>
                  );
                }

                return (
                  <button
                    key={`un-${i}`}
                    type="button"
                    onClick={() => {
                      if (visibleChars.includes(upper)) onSelectChar(upper);
                    }}
                    title={`"${upper}" has no rune assigned`}
                    className="w-[30px] h-[42px] border border-dashed border-[#bacce8]/20 flex items-center justify-center font-mono text-sm text-[#657087] hover:border-[#7da8e6] cursor-pointer"
                  >
                    {upper}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Right Column: Selected Character Inspector & Candidate Rune Pool */}
      <aside className="flex flex-col gap-6 lg:border-l lg:border-[#bacce8]/12 lg:pl-7">
        {/* Selected Slot Inspector */}
        <div className="flex flex-col gap-4 pb-6 border-b border-[#bacce8]/12">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-baseline gap-2.5">
              <h2 className="font-display text-sm font-medium text-[#9aa6bc]">
                Assign to
              </h2>
              <span className="text-2xl font-mono font-semibold text-[#f0eee9] leading-none">
                {selectedChar}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onToggleLock(selectedChar)}
                className={`px-2.5 py-1.5 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  isSelectedLocked
                    ? 'bg-[#2e161b] border-[#d46a6a]/70 text-[#f3b6b6]'
                    : 'bg-[#0e1525] border-[#bacce8]/18 text-[#d5dfef] hover:border-[#bacce8]/40'
                }`}
              >
                {isSelectedLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Locked
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    Lock
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isSelectedLocked || !selectedRune}
                onClick={() => onAssignRune(selectedChar, null)}
                className="px-2.5 py-1.5 text-xs font-medium bg-transparent border border-[#bacce8]/16 text-[#9aa6bc] hover:text-[#d46a6a] hover:border-[#d46a6a]/45 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="flex flex-col items-center gap-2">
              <div className="w-[98px] h-[114px] bg-[#0c111d] border border-[#bacce8]/16 flex items-center justify-center">
                {selectedRune ? (
                  <RuneGlyph
                    rune={selectedRune}
                    pixelSize={11}
                    style={runeStyle}
                    color="#f4f2ec"
                  />
                ) : (
                  <span className="text-sm font-mono text-[#657087]">—</span>
                )}
              </div>
              <EditableRuneGrid
                rune={selectedRune}
                disabled={isSelectedLocked}
                onTogglePixel={handleTogglePixel}
              />
              <span className="text-[11px] text-[#7e8ba4]">
                {isSelectedLocked ? 'Unlock to edit' : 'Edit skeleton'}
              </span>
            </div>

            <div className="flex-1 flex flex-col gap-2">
              <button
                type="button"
                disabled={isSelectedLocked}
                onClick={() => onRollSingle(selectedChar)}
                className="w-full px-3 py-2 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap inline-flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Roll New for {selectedChar}
              </button>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={isSelectedLocked || !selectedRune}
                  onClick={() =>
                    selectedRune &&
                    onAssignRune(selectedChar, selectedRune.mirrorX())
                  }
                  title="Flip horizontally"
                  className="px-2 py-2 text-xs font-medium bg-[#0e1525] border border-[#bacce8]/16 text-[#d5dfef] hover:border-[#7da8e6]/50 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed flex flex-col items-center gap-1"
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  <span>Flip H</span>
                </button>

                <button
                  type="button"
                  disabled={isSelectedLocked || !selectedRune}
                  onClick={() =>
                    selectedRune &&
                    onAssignRune(selectedChar, selectedRune.mirrorY())
                  }
                  title="Flip vertically"
                  className="px-2 py-2 text-xs font-medium bg-[#0e1525] border border-[#bacce8]/16 text-[#d5dfef] hover:border-[#7da8e6]/50 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed flex flex-col items-center gap-1"
                >
                  <FlipVertical2 className="w-3.5 h-3.5" />
                  <span>Flip V</span>
                </button>

                <button
                  type="button"
                  disabled={isSelectedLocked || !selectedRune}
                  onClick={() =>
                    selectedRune &&
                    onAssignRune(selectedChar, selectedRune.rotate180())
                  }
                  title="Rotate 180 degrees"
                  className="px-2 py-2 text-xs font-medium bg-[#0e1525] border border-[#bacce8]/16 text-[#d5dfef] hover:border-[#7da8e6]/50 disabled:opacity-30 transition-colors cursor-pointer disabled:cursor-not-allowed flex flex-col items-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>180°</span>
                </button>
              </div>

              <label className="mt-1 flex items-center gap-2 text-xs text-[#9aa6bc] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoAdvance}
                  onChange={(e) => setAutoAdvance(e.target.checked)}
                  className="accent-[#7da8e6] w-3.5 h-3.5 cursor-pointer"
                />
                <span>Advance to next after pick</span>
              </label>
            </div>
          </div>
        </div>

        {/* Candidate Rune Picker Pool */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-medium text-[#f0eee9]">
                Candidate Glyphs
              </h3>
              <p className="text-xs text-[#7e8ba4]">
                Click any glyph to assign to {selectedChar}
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="inline-flex p-0.5 bg-[#0c1220] border border-[#bacce8]/16">
                <button
                  type="button"
                  onClick={() => handleToggleSymmetric(false)}
                  className={`px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    !symmetricOnly
                      ? 'bg-[#1a253d] text-[#f0eee9]'
                      : 'text-[#8c98ae] hover:text-[#f0eee9]'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleSymmetric(true)}
                  className={`px-2 py-1 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    symmetricOnly
                      ? 'bg-[#1a253d] text-[#f0eee9]'
                      : 'text-[#8c98ae] hover:text-[#f0eee9]'
                  }`}
                >
                  Sym
                </button>
              </div>

              <button
                type="button"
                onClick={() => rollPool()}
                title="Generate new candidate runes (Enter or Space)"
                className="px-2.5 py-1.5 text-xs font-medium bg-[#0e1525] border border-[#bacce8]/18 text-[#e0e6f2] hover:border-[#7da8e6]/50 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Roll
              </button>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
            {pool.map((rune, index) => {
              const assignedTo = assignedKeyToChar.get(rune.toKey());
              return (
                <button
                  key={`${rune.toKey()}-${index}`}
                  type="button"
                  disabled={isSelectedLocked}
                  onClick={() => handlePickFromPool(rune)}
                  title={
                    isSelectedLocked
                      ? `${selectedChar} is locked`
                      : assignedTo
                        ? `Already assigned to ${assignedTo} — click to assign to ${selectedChar}`
                        : `Assign to ${selectedChar}`
                  }
                  className={`relative h-[54px] flex items-center justify-center border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7da8e6] ${
                    isSelectedLocked
                      ? 'bg-[#0a0f1a] border-[#bacce8]/08 opacity-45 cursor-not-allowed'
                      : 'bg-[#0c111d] border-[#bacce8]/14 hover:bg-[#141e34] hover:border-[#7da8e6]/60 cursor-pointer'
                  }`}
                >
                  <RuneGlyph
                    rune={rune}
                    pixelSize={5}
                    style={runeStyle}
                    color="#e6e4de"
                  />
                  {assignedTo && (
                    <span className="absolute top-0.5 right-1 text-[10px] font-mono font-semibold text-[#7da8e6] leading-none">
                      {assignedTo}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] text-[#657087]">
            Type a letter or number key to jump slots · Press Space or Enter to
            roll new glyphs.
          </p>
        </div>
      </aside>
    </div>
  );
}
