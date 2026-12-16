import { useEffect, useRef } from 'react';
import { Rune } from '../rune';
import { DEFAULT_RUNE_STYLE, RuneStyle, drawStyledRune } from '../runeStyle';

interface RuneGlyphProps {
  rune: Rune;
  pixelSize?: number;
  style?: RuneStyle;
  className?: string;
}

export function RuneGlyph({
  rune,
  pixelSize = 6,
  style = DEFAULT_RUNE_STYLE,
  className = '',
}: RuneGlyphProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const displayW = Math.round(Rune.WIDTH * pixelSize * 1.16);
  const displayH = Math.round(Rune.HEIGHT * pixelSize * 1.12);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (style.pixel) {
      canvas.width = Rune.WIDTH;
      canvas.height = Rune.HEIGHT;
      ctx.clearRect(0, 0, Rune.WIDTH, Rune.HEIGHT);
      drawStyledRune(ctx, rune, 0, 0, Rune.WIDTH, Rune.HEIGHT, style);
    } else {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(displayW * dpr));
      canvas.height = Math.max(1, Math.round(displayH * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, displayW, displayH);
      drawStyledRune(ctx, rune, 0, 0, displayW, displayH, style);
    }
  }, [rune, displayW, displayH, style]);

  return (
    <canvas
      ref={canvasRef}
      className={`${style.pixel ? 'pixelated' : ''} block shrink-0 ${className}`}
      style={{
        width: style.pixel ? Rune.WIDTH * pixelSize : displayW,
        height: style.pixel ? Rune.HEIGHT * pixelSize : displayH,
      }}
    />
  );
}

interface EditableRuneGridProps {
  rune: Rune | null;
  disabled?: boolean;
  onTogglePixel: (x: number, y: number) => void;
}

export function EditableRuneGrid({
  rune,
  disabled = false,
  onTogglePixel,
}: EditableRuneGridProps) {
  const pixels = rune
    ? rune.getPixels()
    : Array.from({ length: Rune.HEIGHT }, () =>
        Array.from({ length: Rune.WIDTH }, () => 0 as const)
      );

  return (
    <div
      className="inline-grid grid-cols-5 gap-1 p-2 bg-[#d9d7cf] border border-[#222222]/20"
      role="group"
      aria-label="5 by 7 rune skeleton editor"
    >
      {pixels.map((row, y) =>
        row.map((kind, x) => {
          const isFilled = kind !== 0;
          const isTip = kind === 1;
          return (
            <button
              key={`${x}-${y}`}
              type="button"
              disabled={disabled}
              onClick={() => onTogglePixel(x, y)}
              aria-label={`Grid column ${x + 1} row ${y + 1}, ${isFilled ? 'filled' : 'empty'}`}
              className={`w-4 h-4 transition-opacity duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#222222] ${
                disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:opacity-80'
              }`}
              style={{
                backgroundColor: isFilled
                  ? isTip
                    ? 'rgba(34, 34, 34, 0.65)'
                    : '#222222'
                  : 'rgba(34, 34, 34, 0.08)',
              }}
            />
          );
        })
      )}
    </div>
  );
}
