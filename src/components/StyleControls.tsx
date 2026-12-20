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
    <div className="w-full border-b border-[#222222]/15 bg-[#c7c5bd]">
      <div className="max-w-[1380px] mx-auto px-5 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Stroke style options"
        >
          <span className="text-xs font-medium text-[#222222]/60 mr-2 whitespace-nowrap shrink-0">
            Style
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
                    ? 'bg-[#dad8d0] border-[#222222]/45 text-[#222222]'
                    : 'bg-transparent border-[#222222]/15 text-[#222222]/65 hover:text-[#222222] hover:border-[#222222]/35'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 inline-block border ${
                    active
                      ? 'bg-[#222222] border-[#222222]'
                      : 'bg-transparent border-[#222222]/40'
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
                className="mx-1 h-4 w-px bg-[#222222]/15 hidden sm:inline-block"
              />

              <button
                type="button"
                aria-pressed={style.pixel}
                onClick={() => onToggleStyle('pixel')}
                className={`px-2.5 py-1 text-xs font-mono whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                  style.pixel
                    ? 'bg-[#dad8d0] border-[#222222]/45 text-[#222222]'
                    : 'bg-transparent border-[#222222]/15 text-[#222222]/65 hover:text-[#222222] hover:border-[#222222]/35'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 inline-block border ${
                    style.pixel
                      ? 'bg-[#222222] border-[#222222]'
                      : 'bg-transparent border-[#222222]/40'
                  }`}
                />
                Pixel
              </button>
            </>
          )}
        </div>

        <span className="text-[11px] text-[#222222]/50 whitespace-nowrap shrink-0 hidden md:inline">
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

  // Clamp position inside viewport
  const menuW = 152;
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
      className="fixed z-50 bg-[#d5d2c7] border-2 border-[#2b2b29] text-[#222222] font-mono text-[13px] select-none"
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
            className="w-full px-3 py-1.5 pl-7 text-left hover:bg-[#222222]/10 transition-colors cursor-pointer"
          >
            {languageKind === 'astronymic' ? 'New Layout' : 'New'}
          </button>

          <div className="border-t-2 border-[#2b2b29]" />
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
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2.5 hover:bg-[#222222]/10 transition-colors cursor-pointer"
            >
              <span className="w-2.5 h-2.5 inline-flex items-center justify-center shrink-0">
                {checked && (
                  <span className="w-2 h-2 bg-[#2b2b29] inline-block" />
                )}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {isRunes && (
        <>
          <div className="border-t border-[#2b2b29]/40" />

          <div className="py-1">
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={style.pixel}
              onClick={() => onToggleStyle('pixel')}
              className="w-full px-2.5 py-1.5 text-left flex items-center gap-2.5 hover:bg-[#222222]/10 transition-colors cursor-pointer"
            >
              <span className="w-2.5 h-2.5 inline-flex items-center justify-center shrink-0">
                {style.pixel && (
                  <span className="w-2 h-2 bg-[#2b2b29] inline-block" />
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
