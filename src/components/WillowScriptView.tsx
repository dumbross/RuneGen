import { useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { RuneStyle } from '../runeStyle';
import {
  WILLOW_CONSONANTS,
  WILLOW_DIGITS,
  WILLOW_GLYPHS,
  WILLOW_VOWELS,
  drawWillowWordToContext,
  exportWillowMessagePng,
  exportWillowMessageSvg,
  measureWillowWordHeight,
} from '../willowScript';

interface WillowWordCanvasProps {
  word: string;
  unitSize: number;
  style: RuneStyle;
  showCaption?: boolean;
  inkColor?: string;
}

function WillowWordCanvas({
  word,
  unitSize,
  style,
  showCaption = false,
  inkColor = '#ebe5d8',
}: WillowWordCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const width = Math.round(unitSize * 2.1);
  const height = Math.max(
    Math.round(unitSize * 1.4),
    Math.ceil(measureWillowWordHeight(word, unitSize) + 12)
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    drawWillowWordToContext(ctx, word, width / 2, 6, unitSize, style, inkColor);
  }, [word, unitSize, style, width, height, inkColor]);

  return (
    <div className="flex flex-col items-center gap-2 shrink-0">
      {showCaption && (
        <span className="text-[11px] font-mono font-medium tracking-wider text-[#b5beae] uppercase">
          {word}
        </span>
      )}
      <canvas
        ref={canvasRef}
        className="block"
        style={{ width, height }}
        aria-label={`WillowScript for ${word}`}
      />
    </div>
  );
}

interface WillowScriptViewProps {
  runeStyle: RuneStyle;
}

const DEFAULT_SAMPLE = 'DIAMOND ROWEN EMBER\nKAVYA JAIAH VIVIAN VIKKI';

export function WillowScriptView({ runeStyle }: WillowScriptViewProps) {
  const [message, setMessage] = useState(DEFAULT_SAMPLE);
  const [showCaptions, setShowCaptions] = useState(true);
  const [transparentExport, setTransparentExport] = useState(false);
  const [selectedGlyph, setSelectedGlyph] = useState<string>('A');

  const wordRows = useMemo(() => {
    return message
      .split(/\r?\n/)
      .map((line) => line.trim().split(/\s+/).filter(Boolean))
      .filter((words) => words.length > 0);
  }, [message]);

  const handleInsertChar = (ch: string) => {
    setSelectedGlyph(ch);
    setMessage((prev) => prev + ch);
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-7 py-7 flex flex-col gap-9">
      {/* Section 1: Vertical Vine Message Composer */}
      <section className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#c5d0bc]/14">
          <div>
            <h1 className="font-display text-lg font-semibold text-[#f0eee9]">
              WillowScript Composer
            </h1>
            <p className="text-xs text-[#9aa6bc] mt-1">
              Words weave vertically top-to-bottom along a continuous botanical
              stem. Separate words with spaces and rows with Enter.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-[#c7d1e3] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showCaptions}
                onChange={(e) => setShowCaptions(e.target.checked)}
                className="accent-[#7da8e6] w-3.5 h-3.5 cursor-pointer"
              />
              <span>Show captions</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs text-[#c7d1e3] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={transparentExport}
                onChange={(e) => setTransparentExport(e.target.checked)}
                className="accent-[#7da8e6] w-3.5 h-3.5 cursor-pointer"
              />
              <span>Transparent bg</span>
            </label>

            <button
              type="button"
              disabled={wordRows.length === 0}
              onClick={() =>
                exportWillowMessageSvg(message, runeStyle, {
                  showCaptions,
                  transparent: transparentExport,
                })
              }
              className="px-3 py-1.5 text-xs font-medium bg-[#111722] border border-[#c5d0bc]/22 text-[#f0eee9] hover:border-[#c5d0bc]/50 disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Message SVG
            </button>

            <button
              type="button"
              disabled={wordRows.length === 0}
              onClick={() =>
                exportWillowMessagePng(message, runeStyle, {
                  showCaptions,
                  transparent: transparentExport,
                })
              }
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Message PNG
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[330px_minmax(0,1fr)] gap-6 items-stretch">
          {/* Input box */}
          <div className="flex flex-col gap-2">
            <label
              htmlFor="willow-message-input"
              className="text-xs font-medium text-[#9aa6bc]"
            >
              Message or Names
            </label>
            <textarea
              id="willow-message-input"
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type words to weave into vertical WillowScript..."
              className="w-full flex-1 min-h-[150px] p-3.5 text-sm font-mono bg-[#0b1017] border border-[#c5d0bc]/18 text-[#f0eee9] placeholder:text-[#657087] focus:outline-none focus:border-[#9fb399] resize-y"
            />
            <div className="flex items-center justify-between text-[11px] text-[#7e8ba4]">
              <span>Click any glyph below to append</span>
              <button
                type="button"
                onClick={() => setMessage('')}
                className="underline hover:text-[#f0eee9] cursor-pointer"
              >
                Clear text
              </button>
            </div>
          </div>

          {/* Live Vertical Vine Preview Canvas */}
          <div className="min-h-[240px] p-6 bg-[#0a0f15] border border-[#c5d0bc]/15 flex flex-col gap-8 overflow-x-auto">
            {wordRows.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[#657087]">
                Type words on the left to render connected vertical WillowScript
                vines.
              </div>
            ) : (
              wordRows.map((words, rowIndex) => (
                <div
                  key={`row-${rowIndex}`}
                  className="flex flex-wrap items-start gap-x-9 gap-y-6"
                >
                  {words.map((word, wordIndex) => (
                    <WillowWordCanvas
                      key={`w-${rowIndex}-${wordIndex}-${word}`}
                      word={word}
                      unitSize={34}
                      style={runeStyle}
                      showCaption={showCaptions}
                      inkColor="#ebe5d8"
                    />
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Section 2: WillowScript Alphabet Reference */}
      <section className="flex flex-col gap-5 pt-4 border-t border-[#c5d0bc]/14">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#f0eee9]">
              WillowScript Alphabet Reference
            </h2>
            <p className="text-xs text-[#9aa6bc] mt-0.5">
              Vowels A, E, I, O sit beside the stem as dots or open rings; U and
              all consonants weave directly along the central line.
            </p>
          </div>
          <span className="text-xs font-mono text-[#9aa6bc]">
            Selected: <strong className="text-[#f0eee9]">{selectedGlyph}</strong>{' '}
            ({WILLOW_GLYPHS[selectedGlyph]?.category})
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[206px_minmax(0,1fr)] gap-6 items-start">
          {/* Boxed Vowels Column */}
          <div className="p-3 bg-[#0b1017] border border-[#9fb399]/38 flex flex-col gap-2">
            <div className="text-xs font-mono font-medium text-[#b5beae] pb-1.5 border-b border-[#c5d0bc]/14">
              Vowels
            </div>
            <div className="grid grid-cols-5 lg:grid-cols-1 gap-1.5">
              {WILLOW_VOWELS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => handleInsertChar(ch)}
                  title={`Append ${ch}`}
                  className={`flex items-center justify-between px-3 py-1.5 border transition-colors cursor-pointer ${
                    selectedGlyph === ch
                      ? 'bg-[#141e21] border-[#9fb399]/75'
                      : 'bg-transparent border-transparent hover:bg-[#11191d] hover:border-[#c5d0bc]/25'
                  }`}
                >
                  <span className="text-sm font-mono font-semibold text-[#f0eee9]">
                    {ch}
                  </span>
                  <WillowWordCanvas
                    word={ch}
                    unitSize={28}
                    style={runeStyle}
                    inkColor="#ebe5d8"
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Consonants + Numerals */}
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-7 gap-2.5">
              {WILLOW_CONSONANTS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => handleInsertChar(ch)}
                  title={`Append ${ch}`}
                  className={`flex flex-col items-center justify-between py-2.5 px-2 border transition-colors cursor-pointer ${
                    selectedGlyph === ch
                      ? 'bg-[#141e21] border-[#9fb399]/75'
                      : 'bg-[#0b1017] border-[#c5d0bc]/14 hover:bg-[#121922] hover:border-[#c5d0bc]/35'
                  }`}
                >
                  <div className="h-[58px] flex items-center justify-center">
                    <WillowWordCanvas
                      word={ch}
                      unitSize={30}
                      style={runeStyle}
                      inkColor="#ebe5d8"
                    />
                  </div>
                  <span className="mt-1 text-sm font-mono font-semibold text-[#d9dfd2]">
                    {ch}
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-mono text-[#9aa6bc]">
                Numerals (0–9)
              </span>
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
                {WILLOW_DIGITS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => handleInsertChar(ch)}
                    title={`Append ${ch}`}
                    className={`flex flex-col items-center justify-between py-2 px-1.5 border transition-colors cursor-pointer ${
                      selectedGlyph === ch
                        ? 'bg-[#141e21] border-[#9fb399]/75'
                        : 'bg-[#0b1017] border-[#c5d0bc]/14 hover:bg-[#121922] hover:border-[#c5d0bc]/35'
                    }`}
                  >
                    <div className="h-[46px] flex items-center justify-center">
                      <WillowWordCanvas
                        word={ch}
                        unitSize={24}
                        style={runeStyle}
                        inkColor="#ebe5d8"
                      />
                    </div>
                    <span className="mt-1 text-xs font-mono font-semibold text-[#d9dfd2]">
                      {ch}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
