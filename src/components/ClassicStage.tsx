import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Rune,
  generateAlphabet,
  generateTable,
  replaceAlphabetRune,
} from '../rune';
import { RuneStyle } from '../runeStyle';
import { RuneGlyph } from './RuneGlyph';

interface ClassicStageProps {
  mode: 'pool' | 'classic';
  availableChars: string[];
  selectedChar: string;
  onSelectChar: (char: string) => void;
  onAssignToChar: (char: string, rune: Rune) => void;
  runeStyle: RuneStyle;
  refreshSignal: number;
}

export function ClassicStage({
  mode,
  availableChars,
  selectedChar,
  onSelectChar,
  onAssignToChar,
  runeStyle,
  refreshSignal,
}: ClassicStageProps) {
  const [alphabet, setAlphabet] = useState<Rune[]>(() => generateAlphabet(24));
  const [tableRunes, setTableRunes] = useState<Rune[]>(() =>
    generateTable(10, 10)
  );
  const [feedback, setFeedback] = useState<string | null>(null);

  const regenerate = useCallback(() => {
    if (mode === 'classic') {
      setAlphabet(generateAlphabet(24));
    } else {
      setTableRunes(generateTable(10, 10));
    }
  }, [mode]);

  useEffect(() => {
    if (refreshSignal > 0) {
      regenerate();
    }
  }, [refreshSignal, regenerate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        regenerate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [regenerate]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 1600);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const handleAssignFromPool = (rune: Rune) => {
    onAssignToChar(selectedChar, rune.clone());
    setFeedback(`Assigned to ${selectedChar}`);

    const idx = availableChars.indexOf(selectedChar);
    if (idx !== -1 && idx + 1 < availableChars.length) {
      onSelectChar(availableChars[idx + 1]);
    }
  };

  if (mode === 'classic') {
    return (
      <div className="w-full max-w-[960px] mx-auto px-6 py-10 flex flex-col items-center gap-8">
        <div className="w-full flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#222222]/15">
          <div>
            <h1 className="text-base font-semibold text-[#222222]">
              Classic 24-Rune Alphabet
            </h1>
            <p className="text-xs text-[#222222]/60">
              Click any individual rune to replace it · Press Enter to
              regenerate all
            </p>
          </div>

          <button
            type="button"
            onClick={regenerate}
            className="px-3.5 py-2 text-xs font-medium bg-[#222222] text-[#e8e6df] hover:bg-[#333333] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Regenerate
          </button>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-8 gap-x-8 gap-y-8 py-6">
          {alphabet.map((rune, index) => (
            <button
              key={`classic-${index}`}
              type="button"
              onClick={() =>
                setAlphabet((prev) => replaceAlphabetRune(prev, index))
              }
              title="Click to replace this rune"
              className="p-2 hover:bg-[#222222]/8 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#222222]"
            >
              <RuneGlyph rune={rune} pixelSize={8} style={runeStyle} />
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[980px] mx-auto px-6 py-8 flex flex-col items-center gap-6">
      <div className="w-full flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#222222]/15">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-base font-semibold text-[#222222]">
            10×10 Rune Pool
          </h1>
          <span className="text-xs text-[#222222]/60">
            Click any rune to assign it directly to your Alphabet Table
          </span>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-[#222222]/80">
            <span>Assign to</span>
            <select
              value={selectedChar}
              onChange={(e) => onSelectChar(e.target.value)}
              className="px-2 py-1.5 text-xs font-mono font-semibold bg-[#d7d5ce] border border-[#222222]/25 text-[#222222] focus:outline-none focus:border-[#222222] cursor-pointer"
            >
              {availableChars.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </label>

          {feedback && (
            <span className="text-xs font-mono text-[#222222]/75">
              {feedback}
            </span>
          )}

          <button
            type="button"
            onClick={regenerate}
            className="px-3.5 py-2 text-xs font-medium bg-[#222222] text-[#e8e6df] hover:bg-[#333333] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Roll 100
          </button>
        </div>
      </div>

      <div className="grid grid-cols-5 sm:grid-cols-10 gap-3 py-2">
        {tableRunes.map((rune, index) => (
          <button
            key={`pool-${index}`}
            type="button"
            onClick={() => handleAssignFromPool(rune)}
            title={`Assign to ${selectedChar}`}
            className="p-3 bg-[#d5d3cb] border border-[#222222]/12 hover:bg-[#e3e1da] hover:border-[#222222] transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#222222]"
          >
            <RuneGlyph rune={rune} pixelSize={6} style={runeStyle} />
          </button>
        ))}
      </div>
    </div>
  );
}
