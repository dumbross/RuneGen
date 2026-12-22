import { useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  ASTRONYMIC_CONSONANTS,
  ASTRONYMIC_GLYPHS,
  ASTRONYMIC_VOWELS,
  drawSingleAstronymicGlyphCanvas,
} from '../astronymic';
import { RuneStyle } from '../runeStyle';

interface StarGlyphCanvasProps {
  char: string;
  style: RuneStyle;
  width?: number;
  height?: number;
}

function StarGlyphCanvas({
  char,
  style,
  width = 104,
  height = 46,
}: StarGlyphCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const glyph = ASTRONYMIC_GLYPHS[char];
    if (!canvas || !glyph) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    drawSingleAstronymicGlyphCanvas(ctx, glyph, width, height, style, '#dce8ff');
  }, [char, style, width, height]);

  return (
    <canvas
      ref={canvasRef}
      className="block shrink-0"
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

interface AstronymicAlphabetDrawerProps {
  runeStyle: RuneStyle;
  canInsert: boolean;
  onInsertChar: (ch: string) => void;
  onPlaceLooseGlyph?: (ch: string) => void;
  onClose: () => void;
}

export function AstronymicAlphabetDrawer({
  runeStyle,
  canInsert,
  onInsertChar,
  onPlaceLooseGlyph,
  onClose,
}: AstronymicAlphabetDrawerProps) {
  const [selected, setSelected] = useState('A');
  const selectedDef = ASTRONYMIC_GLYPHS[selected];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleTileClick = (ch: string) => {
    setSelected(ch);
    if (canInsert) {
      onInsertChar(ch);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-[#03050a]/72 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="astro-alphabet-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[920px] max-h-[86vh] bg-[#0a0f1c] border border-[#bacce8]/22 text-[#f0eee9] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#bacce8]/12 flex items-center justify-between gap-4">
          <div>
            <h2
              id="astro-alphabet-title"
              className="font-display text-base font-semibold tracking-tight text-[#f0eee9]"
            >
              Astronymic Alphabet Key
            </h2>
            <p className="text-xs text-[#9aa6bc] mt-0.5">
              Branches read clockwise · Up/down orientation defines pairs (B/C,
              P/Q, E/I, O/U, Z/G) · I and J share one downward star.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alphabet reference"
            className="p-2 text-[#9aa6bc] hover:text-[#f0eee9] hover:bg-[#bacce8]/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[#9aa6bc]">
            <span>
              Selected: <strong className="text-[#f0eee9]">{selected}</strong> (
              {selectedDef?.category}
              {selectedDef?.note ? ` · ${selectedDef.note}` : ''})
            </span>

            <div className="flex items-center gap-3">
              <span>
                {canInsert
                  ? 'Click any letter to append to your active message'
                  : 'Select a letter to inspect or cast it solo into space'}
              </span>
              {!canInsert && onPlaceLooseGlyph && (
                <button
                  type="button"
                  onClick={() => {
                    onPlaceLooseGlyph(selected);
                    onClose();
                  }}
                  className="px-3 py-1.5 font-sans font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Place &ldquo;{selected}&rdquo; in Universe
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[215px_minmax(0,1fr)] gap-5 items-start">
            {/* Boxed Vowels Column */}
            <div className="p-3 bg-[#0e1424] border border-[#7da8e6]/35 flex flex-col gap-2">
              <div className="text-xs font-mono text-[#bfd8fb] pb-1.5 border-b border-[#bacce8]/12">
                Vowels
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-1 gap-1.5">
                {ASTRONYMIC_VOWELS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => handleTileClick(ch)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1 border transition-colors cursor-pointer ${
                      selected === ch
                        ? 'bg-[#17223a] border-[#7da8e6]/70'
                        : 'bg-transparent border-transparent hover:bg-[#141c2e] hover:border-[#bacce8]/20'
                    }`}
                  >
                    <span className="text-sm font-mono font-semibold text-[#f0eee9]">
                      {ch}
                    </span>
                    <StarGlyphCanvas
                      char={ch}
                      style={runeStyle}
                      width={114}
                      height={40}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Consonants Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
              {ASTRONYMIC_CONSONANTS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => handleTileClick(ch)}
                  className={`flex flex-col items-center justify-between py-2 px-2 border transition-colors cursor-pointer ${
                    selected === ch
                      ? 'bg-[#17223a] border-[#7da8e6]/70'
                      : 'bg-[#0e1424] border-[#bacce8]/12 hover:bg-[#141c2e] hover:border-[#bacce8]/30'
                  }`}
                >
                  <div className="h-[50px] flex items-center justify-center">
                    <StarGlyphCanvas
                      char={ch}
                      style={runeStyle}
                      width={112}
                      height={48}
                    />
                  </div>
                  <span className="mt-0.5 text-xs font-mono font-semibold text-[#f0eee9]">
                    {ch}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
