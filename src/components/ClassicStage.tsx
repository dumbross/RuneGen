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
      <div className="w-full max-w-[1060px] mx-auto px-6 py-10 flex flex-col items-center gap-8">
        <div className="w-full flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#bacce8]/12">
          <div>
            <h1 className="font-display text-lg font-semibold text-[#f0eee9]">
              Classic 24-Rune Alphabet
            </h1>
            <p className="text-xs text-[#9aa6bc] mt-1">
              Click any glyph to replace it with a distinct form · Press Enter
              to regenerate the entire set.
            </p>
          </div>

          <button
            type="button"
            onClick={regenerate}
            className="px-4 py-2 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Regenerate Set
          </button>
        </div>

        <div className="w-full grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-4 py-4">
          {alphabet.map((rune, index) => (
            <button
              key={`classic-${index}`}
              type="button"
              onClick={() =>
                setAlphabet((prev) => replaceAlphabetRune(prev, index))
              }
              title="Click to replace this rune"
              className="aspect-[4/5] bg-[#0c111d] border border-[#bacce8]/12 hover:bg-[#131c30] hover:border-[#7da8e6]/60 transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#7da8e6]"
            >
              <RuneGlyph
                rune={rune}
                pixelSize={8}
                style={runeStyle}
                color="#f0eee9"
              />
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1080px] mx-auto px-6 py-8 flex flex-col items-center gap-6">
      <div className="w-full flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#bacce8]/12">
        <div>
          <h1 className="font-display text-lg font-semibold text-[#f0eee9]">
            10×10 Rune Pool
          </h1>
          <p className="text-xs text-[#9aa6bc] mt-1">
            Explore one hundred procedural glyphs and click any form to assign
            it directly to your alphabet table.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-[#9aa6bc]">
            <span>Assign to</span>
            <select
              value={selectedChar}
              onChange={(e) => onSelectChar(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono font-semibold bg-[#0e1525] border border-[#bacce8]/22 text-[#f0eee9] focus:outline-none focus:border-[#7da8e6] cursor-pointer"
            >
              {availableChars.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </label>

          {feedback && (
            <span className="text-xs font-mono text-[#bfd8fb]">{feedback}</span>
          )}

          <button
            type="button"
            onClick={regenerate}
            className="px-4 py-2 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Roll 100
          </button>
        </div>
      </div>

      <div className="w-full grid grid-cols-5 sm:grid-cols-10 gap-2.5 py-2">
        {tableRunes.map((rune, index) => (
          <button
            key={`pool-${index}`}
            type="button"
            onClick={() => handleAssignFromPool(rune)}
            title={`Assign to ${selectedChar}`}
            className="aspect-[5/6] bg-[#0c111d] border border-[#bacce8]/12 hover:bg-[#141e34] hover:border-[#7da8e6]/65 transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-2 focus-visible:outline-[#7da8e6]"
          >
            <RuneGlyph
              rune={rune}
              pixelSize={6}
              style={runeStyle}
              color="#eae7df"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
