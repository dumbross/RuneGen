import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Shuffle } from 'lucide-react';
import { RuneStyle } from '../runeStyle';
import {
  ASTRONYMIC_CONSONANTS,
  ASTRONYMIC_GLYPHS,
  ASTRONYMIC_VOWELS,
  ConstellationDiagram,
  ConstellationLayoutMode,
  buildConstellation,
  drawConstellationCanvas,
  drawSingleAstronymicGlyphCanvas,
  exportAstronymicHandoutPng,
  exportAstronymicHandoutSvg,
} from '../astronymic';

interface ConstellationCardCanvasProps {
  diagram: ConstellationDiagram;
  style: RuneStyle;
  showCaption: boolean;
  showOrder: boolean;
  singleWord: boolean;
  onRerollWord: () => void;
}

function ConstellationCardCanvas({
  diagram,
  style,
  showCaption,
  showOrder,
  singleWord,
  onRerollWord,
}: ConstellationCardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [boxWidth, setBoxWidth] = useState(singleWord ? 560 : 340);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const next = Math.max(220, Math.floor(el.clientWidth));
      setBoxWidth(next);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const canvasHeight = singleWord ? 290 : 210;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(boxWidth * dpr));
    canvas.height = Math.max(1, Math.round(canvasHeight * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, boxWidth, canvasHeight);

    drawConstellationCanvas(
      ctx,
      diagram,
      14,
      10,
      boxWidth - 28,
      canvasHeight - 20,
      style,
      {
        showOrder,
        highlightStart: showOrder,
      }
    );
  }, [diagram, style, boxWidth, canvasHeight, showOrder]);

  return (
    <div
      ref={containerRef}
      onClick={onRerollWord}
      title="Click to re-arrange constellation"
      className="bg-[#dad8d0] border border-[#222222]/15 hover:border-[#222222]/40 transition-colors cursor-pointer flex flex-col"
    >
      {showCaption && (
        <div className="px-3 pt-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-mono font-semibold tracking-wider text-[#222222]/85 uppercase">
            {diagram.word}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#222222]/45">
            {diagram.edges.length} {diagram.edges.length === 1 ? 'letter' : 'letters'}
          </span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        className="block w-full"
        style={{ height: canvasHeight }}
        aria-label={`Astronymic constellation for ${diagram.word}`}
      />
    </div>
  );
}

interface GlyphTileCanvasProps {
  char: string;
  style: RuneStyle;
  width?: number;
  height?: number;
}

function GlyphTileCanvas({
  char,
  style,
  width = 112,
  height = 54,
}: GlyphTileCanvasProps) {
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

    drawSingleAstronymicGlyphCanvas(ctx, glyph, width, height, style);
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

interface AstronymicViewProps {
  runeStyle: RuneStyle;
  refreshSignal: number;
}

const DEFAULT_SAMPLE = 'SHARK\nORION LYRA';

const LAYOUT_MODES: { id: ConstellationLayoutMode; label: string }[] = [
  { id: 'branching', label: 'Branching' },
  { id: 'chain', label: 'Chain' },
  { id: 'linear', label: 'Linear' },
];

export function AstronymicView({
  runeStyle,
  refreshSignal,
}: AstronymicViewProps) {
  const [text, setText] = useState(DEFAULT_SAMPLE);
  const [mode, setMode] = useState<ConstellationLayoutMode>('branching');
  const [seedOffset, setSeedOffset] = useState(0);
  const [wordSeeds, setWordSeeds] = useState<Record<number, number>>({});
  const [showCaptions, setShowCaptions] = useState(true);
  const [showOrder, setShowOrder] = useState(false);
  const [transparentExport, setTransparentExport] = useState(false);
  const [selectedGlyph, setSelectedGlyph] = useState<string>('A');

  useEffect(() => {
    if (refreshSignal > 0) {
      setSeedOffset((n) => n + 1);
      setWordSeeds({});
    }
  }, [refreshSignal]);

  const words = useMemo(() => {
    return text
      .split(/\s+/)
      .map((w) => w.replace(/[^a-zA-Z]/g, '').trim())
      .filter(Boolean);
  }, [text]);

  const diagrams = useMemo(() => {
    return words.map((word, idx) =>
      buildConstellation(word, mode, seedOffset + (wordSeeds[idx] ?? 0))
    );
  }, [words, mode, seedOffset, wordSeeds]);

  const handleInsertChar = (ch: string) => {
    setSelectedGlyph(ch);
    setText((prev) => prev + ch);
  };

  const handleRerollAll = () => {
    setSeedOffset((n) => n + 1);
    setWordSeeds({});
  };

  const handleRerollWord = (idx: number) => {
    setWordSeeds((prev) => ({
      ...prev,
      [idx]: (prev[idx] ?? 0) + 1,
    }));
  };

  const selectedDef = ASTRONYMIC_GLYPHS[selectedGlyph];

  return (
    <div className="w-full max-w-[1380px] mx-auto px-5 sm:px-8 py-6 flex flex-col gap-8">
      {/* Section 1: Constellation Composer */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-3 border-b border-[#222222]/15">
          <div>
            <h1 className="text-base font-semibold text-[#222222]">
              Astronymic Constellation Composer
            </h1>
            <p className="text-xs text-[#222222]/65">
              Each word forms a connected star diagram. Branches always read
              clockwise, and top-to-bottom orientation defines letter pairs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Layout Mode Tabs */}
            <div
              className="inline-flex p-0.5 bg-[#bfbdb5] border border-[#222222]/15"
              role="tablist"
              aria-label="Constellation layout mode"
            >
              {LAYOUT_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={mode === m.id}
                  onClick={() => setMode(m.id)}
                  className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                    mode === m.id
                      ? 'bg-[#222222] text-[#e8e6df]'
                      : 'text-[#222222]/75 hover:text-[#222222]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={mode === 'linear' || diagrams.length === 0}
              onClick={handleRerollAll}
              className="px-3 py-1.5 text-xs font-medium bg-[#d7d5ce] border border-[#222222]/25 text-[#222222] hover:bg-[#e2e0d9] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Re-arrange
            </button>

            <label className="inline-flex items-center gap-2 text-xs text-[#222222]/80 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showCaptions}
                onChange={(e) => setShowCaptions(e.target.checked)}
                className="accent-[#222222] w-3.5 h-3.5 cursor-pointer"
              />
              <span>Captions</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-[#222222]/80 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showOrder}
                onChange={(e) => setShowOrder(e.target.checked)}
                className="accent-[#222222] w-3.5 h-3.5 cursor-pointer"
              />
              <span>Reading order</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-[#222222]/80 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={transparentExport}
                onChange={(e) => setTransparentExport(e.target.checked)}
                className="accent-[#222222] w-3.5 h-3.5 cursor-pointer"
              />
              <span>Transparent bg</span>
            </label>

            <button
              type="button"
              disabled={diagrams.length === 0}
              onClick={() =>
                exportAstronymicHandoutSvg(diagrams, runeStyle, {
                  showCaptions,
                  showOrder,
                  highlightStart: showOrder,
                  transparent: transparentExport,
                })
              }
              className="px-3 py-1.5 text-xs font-medium bg-[#d7d5ce] border border-[#222222]/25 text-[#222222] hover:bg-[#e2e0d9] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Handout SVG
            </button>

            <button
              type="button"
              disabled={diagrams.length === 0}
              onClick={() =>
                exportAstronymicHandoutPng(diagrams, runeStyle, {
                  showCaptions,
                  showOrder,
                  highlightStart: showOrder,
                  transparent: transparentExport,
                })
              }
              className="px-3 py-1.5 text-xs font-medium bg-[#222222] text-[#e8e6df] hover:bg-[#333333] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Handout PNG
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)] gap-5 items-stretch">
          {/* Input box */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="astronymic-words-input"
              className="text-xs font-medium text-[#222222]/75"
            >
              Words, Names, or Headers
            </label>
            <textarea
              id="astronymic-words-input"
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type words to chart as Astronymic constellations..."
              className="w-full flex-1 min-h-[140px] p-3 text-sm font-mono bg-[#dcdad2] border border-[#222222]/20 text-[#222222] placeholder:text-[#222222]/40 focus:outline-none focus:border-[#222222] resize-y"
            />
            <div className="flex items-center justify-between text-[11px] text-[#222222]/55">
              <span>Click a constellation card to re-roll its shape</span>
              <button
                type="button"
                onClick={() => setText('')}
                className="underline hover:text-[#222222] cursor-pointer"
              >
                Clear text
              </button>
            </div>
          </div>

          {/* Live Constellation Preview Grid */}
          <div className="min-h-[240px] p-5 bg-[#d6d4cc] border border-[#222222]/15 flex flex-col justify-center">
            {diagrams.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[#222222]/50">
                Type words on the left to chart Astronymic constellations.
              </div>
            ) : (
              <div
                className={`grid gap-4 ${
                  diagrams.length === 1
                    ? 'grid-cols-1'
                    : 'grid-cols-1 md:grid-cols-2'
                }`}
              >
                {diagrams.map((diagram, idx) => (
                  <ConstellationCardCanvas
                    key={`astro-${idx}-${diagram.word}`}
                    diagram={diagram}
                    style={runeStyle}
                    showCaption={showCaptions}
                    showOrder={showOrder}
                    singleWord={diagrams.length === 1}
                    onRerollWord={() => handleRerollWord(idx)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Astronymic Alphabet Reference (Vowels Box + Consonants) */}
      <section className="flex flex-col gap-4 pt-2 border-t border-[#222222]/15">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#222222]">
              Astronymic Alphabet Reference
            </h2>
            <p className="text-xs text-[#222222]/60">
              Clockwise at branches · Up/Down orientation distinguishes B/C, P/Q,
              E/I, O/U, and Z/G · I and J share one downward star · No vertical
              lines.
            </p>
          </div>
          <span className="text-xs font-mono text-[#222222]/60">
            Selected: {selectedGlyph} ({selectedDef?.category}
            {selectedDef?.note ? ` · ${selectedDef.note}` : ''})
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[235px_minmax(0,1fr)] gap-5 items-start">
          {/* Boxed Vowels Column (matching reference sheet) */}
          <div className="p-3 bg-[#d5d3cb] border-2 border-[#222222] flex flex-col gap-2">
            <div className="text-xs font-mono font-semibold text-[#222222]/70 pb-1 border-b border-[#222222]/15">
              Vowels
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-1 gap-1.5">
              {ASTRONYMIC_VOWELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => handleInsertChar(ch)}
                  title={`Append ${ch}`}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1 border transition-colors cursor-pointer ${
                    selectedGlyph === ch
                      ? 'bg-[#e3e1da] border-[#222222]'
                      : 'bg-transparent border-transparent hover:bg-[#e0ded6] hover:border-[#222222]/25'
                  }`}
                >
                  <span className="text-sm font-mono font-semibold text-[#222222]">
                    {ch}
                  </span>
                  <GlyphTileCanvas
                    char={ch}
                    style={runeStyle}
                    width={126}
                    height={44}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Consonants Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5">
            {ASTRONYMIC_CONSONANTS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => handleInsertChar(ch)}
                title={`Append ${ch}`}
                className={`flex flex-col items-center justify-between py-2 px-2 border transition-colors cursor-pointer ${
                  selectedGlyph === ch
                    ? 'bg-[#e3e1da] border-2 border-[#222222]'
                    : 'bg-[#d5d3cb] border-[#222222]/15 hover:bg-[#dddcd4] hover:border-[#222222]/40'
                }`}
              >
                <div className="h-[58px] flex items-center justify-center">
                  <GlyphTileCanvas
                    char={ch}
                    style={runeStyle}
                    width={124}
                    height={56}
                  />
                </div>
                <span className="mt-0.5 text-sm font-mono font-semibold text-[#222222]">
                  {ch}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
