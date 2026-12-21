import { useEffect, useRef } from 'react';
import { RuneStyle } from '../runeStyle';
import { LanguageKind } from '../languages';

export type VectorStyleKey =
  | 'script'
  | 'brush'
  | 'slant'
  | 'thin'
  | 'wiggling'
  | 'caps'
  | 'joints';

const STYLE_OPTIONS: { key: VectorStyleKey; label: string }[] = [
  { key: 'script', label: 'Script' },
  { key: 'brush', label: 'Brush' },
  { key: 'slant', label: 'Slant' },
  { key: 'thin', label: 'Thin' },
  { key: 'wiggling', label: 'Wiggling' },
  { key: 'caps', label: 'Caps' },
  { key: 'joints', label: 'Joints' },
];

interface StyleToolbarProps {
  style: RuneStyle;
  onToggleStyle: (key: keyof RuneStyle) => void;
  languageKind?: LanguageKind;
}

export function StyleToolbar({
  style,
  onToggleStyle,
  languageKind = 'runes',
}: StyleToolbarProps) {
  const isRunes = languageKind === 'runes';
  const options = isRunes
    ? STYLE_OPTIONS
    : STYLE_OPTIONS.filter((o) => o.key !== 'script' && o.key !== 'slant');

  return (
    <div className="w-full border-b border-[#bacce8]/10 bg-[#080c16]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-2 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Stroke style options"
        >
          <span className="text-xs font-medium text-[#7e8ba4] mr-2 whitespace-nowrap shrink-0">
            Stroke
          </span>

          {options.map((opt) => {
            const active = !style.pixel && style[opt.key];
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleStyle(opt.key)}
                className={`px-2.5 py-1 text-xs font-mono whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#141e33] border-[#7da8e6]/50 text-[#f0eee9]'
                    : 'bg-transparent border-[#bacce8]/14 text-[#8c98ae] hover:text-[#f0eee9] hover:border-[#bacce8]/30'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 inline-block border ${
                    active
                      ? 'bg-[#7da8e6] border-[#7da8e6]'
                      : 'bg-transparent border-[#657087]'
                  }`}
                />
                {opt.label}
              </button>
            );
          })}

          {isRunes && (
            <>
              <span
                aria-hidden="true"
                className="mx-1 h-4 w-px bg-[#bacce8]/14 hidden sm:inline-block"
              />

              <button
                type="button"
                aria-pressed={style.pixel}
                onClick={() => onToggleStyle('pixel')}
                className={`px-2.5 py-1 text-xs font-mono whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  style.pixel
                    ? 'bg-[#141e33] border-[#7da8e6]/50 text-[#f0eee9]'
                    : 'bg-transparent border-[#bacce8]/14 text-[#8c98ae] hover:text-[#f0eee9] hover:border-[#bacce8]/30'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 inline-block border ${
                    style.pixel
                      ? 'bg-[#7da8e6] border-[#7da8e6]'
                      : 'bg-transparent border-[#657087]'
                  }`}
                />
                Pixel
              </button>
            </>
          )}
        </div>

        <span className="text-[11px] text-[#657087] whitespace-nowrap shrink-0 hidden md:inline">
          Right-click workspace for quick menu
        </span>
      </div>
    </div>
  );
}

interface StyleContextMenuProps {
  x: number;
  y: number;
  style: RuneStyle;
  languageKind?: LanguageKind;
  onNew: () => void;
  onToggleStyle: (key: keyof RuneStyle) => void;
  onClose: () => void;
}

export function StyleContextMenu({
  x,
  y,
  style,
  languageKind = 'runes',
  onNew,
  onToggleStyle,
  onClose,
}: StyleContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const isRunes = languageKind === 'runes';
  const showNew = languageKind !== 'willowscript';
  const options = isRunes
    ? STYLE_OPTIONS
    : STYLE_OPTIONS.filter((o) => o.key !== 'script' && o.key !== 'slant');

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const menuW = 160;
  const menuH = 294;
  const clampedX = Math.max(8, Math.min(x, window.innerWidth - menuW - 8));
  const clampedY = Math.max(8, Math.min(y, window.innerHeight - menuH - 8));

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="Style menu"
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: clampedX, top: clampedY, width: menuW }}
      className="fixed z-50 bg-[#0c1220] border border-[#bacce8]/28 text-[#f0eee9] font-mono text-[13px] select-none shadow-2xl"
    >
      {showNew && (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNew();
              onClose();
            }}
            className="w-full px-3 py-1.5 pl-7 text-left hover:bg-[#19243b] transition-colors cursor-pointer"
          >
            {languageKind === 'astronymic' ? 'New Layout' : 'New'}
          </button>

          <div className="border-t border-[#bacce8]/18" />
        </>
      )}

      <div className="py-1">
        {options.map((opt) => {
          const checked = !style.pixel && style[opt.key];
          return (
            <button
              key={opt.key}
              type="button"
              role="menuitemcheckbox"
              aria-checked={checked}
              onClick={() => onToggleStyle(opt.key)}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2.5 hover:bg-[#19243b] transition-colors cursor-pointer"
            >
              <span className="w-2.5 h-2.5 inline-flex items-center justify-center shrink-0">
                {checked && (
                  <span className="w-2 h-2 bg-[#7da8e6] inline-block" />
                )}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {isRunes && (
        <>
          <div className="border-t border-[#bacce8]/14" />

          <div className="py-1">
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={style.pixel}
              onClick={() => onToggleStyle('pixel')}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2.5 hover:bg-[#19243b] transition-colors cursor-pointer"
            >
              <span className="w-2.5 h-2.5 inline-flex items-center justify-center shrink-0">
                {style.pixel && (
                  <span className="w-2 h-2 bg-[#7da8e6] inline-block" />
                )}
              </span>
              <span>Pixel</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
