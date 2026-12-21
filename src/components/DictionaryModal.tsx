import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Upload, X } from 'lucide-react';
import { Rune } from '../rune';
import {
  RuneStyle,
  exportStyledAlphabetPng,
  exportStyledAlphabetSvg,
} from '../runeStyle';
import {
  ImportedDictionaryResult,
  buildDictionaryObject,
  downloadDictionaryJson,
  parseDictionaryJson,
  serializeDictionaryJson,
  slugifyFilename,
} from '../dictionary';
import { buildFontFaceCss, exportRuneFontOtf } from '../fontExport';
import { exportWillowAlphabetPng, exportWillowFontOtf } from '../willowScript';
import {
  exportAstronymicAlphabetPng,
  exportAstronymicFontOtf,
} from '../astronymic';
import { LanguageKind } from '../languages';
import { CharacterPreset } from './AlphabetTableBuilder';

type ExportScope = 'view' | 'assigned';

interface DictionaryModalProps {
  languageKind?: LanguageKind;
  dictionaryName: string;
  onDictionaryNameChange: (name: string) => void;
  preset: CharacterPreset;
  activeChars: string[];
  assignments: Record<string, Rune | null>;
  lockedChars: Set<string>;
  runeStyle: RuneStyle;
  onImport: (result: ImportedDictionaryResult) => void;
  onClose: () => void;
}

export function DictionaryModal({
  languageKind = 'runes',
  dictionaryName,
  onDictionaryNameChange,
  preset,
  activeChars,
  assignments,
  lockedChars,
  runeStyle,
  onImport,
  onClose,
}: DictionaryModalProps) {
  const isRunes = languageKind === 'runes';
  const [scope, setScope] = useState<ExportScope>('view');
  const [includeLabels, setIncludeLabels] = useState(true);
  const [transparentBg, setTransparentBg] = useState(false);
  const [mapLowercase, setMapLowercase] = useState(true);
  const [copied, setCopied] = useState<'json' | 'css' | null>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importStatus, setImportStatus] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(null), 1800);
    return () => window.clearTimeout(t);
  }, [copied]);

  const exportChars = useMemo(() => {
    if (scope === 'assigned') {
      return activeChars.filter((ch) => assignments[ch] != null);
    }
    return activeChars;
  }, [scope, activeChars, assignments]);

  const assignedCount = useMemo(
    () => exportChars.filter((ch) => assignments[ch] != null).length,
    [exportChars, assignments]
  );

  const buildCurrentDictionary = () =>
    buildDictionaryObject({
      name: dictionaryName,
      preset,
      style: runeStyle,
      chars: exportChars,
      assignments,
      lockedChars,
    });

  const handleDownloadJson = () => {
    const dict = buildCurrentDictionary();
    downloadDictionaryJson(dict, slugifyFilename(dictionaryName, 'json'));
  };

  const copyText = async (text: string, kind: 'json' | 'css') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(kind);
    }
  };

  const handleCopyJson = () => {
    const json = serializeDictionaryJson(buildCurrentDictionary());
    void copyText(json, 'json');
  };

  const handleDownloadOtf = () => {
    if (languageKind === 'willowscript') {
      exportWillowFontOtf(runeStyle, dictionaryName);
      return;
    }
    if (languageKind === 'astronymic') {
      exportAstronymicFontOtf(runeStyle, dictionaryName);
      return;
    }
    const entries = exportChars.map((char) => ({
      char,
      rune: assignments[char] ?? null,
    }));
    exportRuneFontOtf(entries, runeStyle, {
      familyName: dictionaryName,
      mapLowercase,
      filename: slugifyFilename(dictionaryName, 'otf'),
    });
  };

  const handleCopyFontCss = () => {
    const css = buildFontFaceCss(
      dictionaryName,
      slugifyFilename(dictionaryName, 'otf')
    );
    void copyText(css, 'css');
  };

  const handleDownloadSvg = () => {
    const entries = exportChars.map((char) => ({
      char,
      rune: assignments[char] ?? null,
    }));
    exportStyledAlphabetSvg(entries, runeStyle, {
      title: dictionaryName,
      includeLabels,
      transparent: transparentBg,
      filename: slugifyFilename(dictionaryName, 'svg'),
    });
  };

  const handleDownloadPng = () => {
    if (languageKind === 'willowscript') {
      exportWillowAlphabetPng(runeStyle, {
        title: dictionaryName,
        transparent: transparentBg,
        filename: slugifyFilename(dictionaryName, 'png'),
      });
      return;
    }
    if (languageKind === 'astronymic') {
      exportAstronymicAlphabetPng(runeStyle, {
        title: dictionaryName,
        transparent: transparentBg,
        filename: slugifyFilename(dictionaryName, 'png'),
      });
      return;
    }
    const entries = exportChars.map((char) => ({
      char,
      rune: assignments[char] ?? null,
    }));
    exportStyledAlphabetPng(entries, runeStyle, {
      title: dictionaryName,
      includeLabels,
      transparent: transparentBg,
      filename: slugifyFilename(dictionaryName, 'png'),
    });
  };

  const runImport = (rawText: string) => {
    try {
      const result = parseDictionaryJson(rawText);
      onImport(result);
      setImportStatus({
        kind: 'success',
        message: `Loaded "${result.name}" (${result.glyphCount} glyphs).`,
      });
      setPasteText('');
      setShowPaste(false);
    } catch (err) {
      setImportStatus({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Could not parse dictionary.',
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        runImport(reader.result);
      }
    };
    reader.onerror = () => {
      setImportStatus({ kind: 'error', message: 'Failed to read file.' });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#03050a]/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dictionary-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[560px] bg-[#0b101d] border border-[#bacce8]/24 text-[#f0eee9] flex flex-col max-h-[90vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#bacce8]/14 flex items-center justify-between gap-4">
          <h2
            id="dictionary-modal-title"
            className="font-display text-base font-semibold text-[#f0eee9]"
          >
            Export &amp; Import Dictionary
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-[#9aa6bc] hover:text-[#f0eee9] hover:bg-[#bacce8]/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 flex flex-col gap-5">
          {/* Dictionary Name & Scope */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="dictionary-name-input"
                className="text-xs font-medium text-[#9aa6bc]"
              >
                Dictionary Name
              </label>
              <input
                id="dictionary-name-input"
                type="text"
                value={dictionaryName}
                onChange={(e) => onDictionaryNameChange(e.target.value)}
                placeholder="Rune Dictionary"
                className="w-full px-3 py-2 text-sm font-mono bg-[#101728] border border-[#bacce8]/20 text-[#f0eee9] placeholder:text-[#657087] focus:outline-none focus:border-[#7da8e6]"
              />
            </div>

            {isRunes && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div
                  className="inline-flex p-0.5 bg-[#0f1626] border border-[#bacce8]/16"
                  role="tablist"
                  aria-label="Export character scope"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scope === 'view'}
                    onClick={() => setScope('view')}
                    className={`px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      scope === 'view'
                        ? 'bg-[#1c2842] text-[#f0eee9]'
                        : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                    }`}
                  >
                    Current Set ({activeChars.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={scope === 'assigned'}
                    onClick={() => setScope('assigned')}
                    className={`px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      scope === 'assigned'
                        ? 'bg-[#1c2842] text-[#f0eee9]'
                        : 'text-[#9aa6bc] hover:text-[#f0eee9]'
                    }`}
                  >
                    Assigned Only
                  </button>
                </div>

                <span className="text-xs font-mono tabular-nums text-[#9aa6bc]">
                  {exportChars.length} entries · {assignedCount} assigned
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-[#c7d1e3]">
              {isRunes && (
                <>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={mapLowercase}
                      onChange={(e) => setMapLowercase(e.target.checked)}
                      className="accent-[#7da8e6] w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>Map a–z to A–Z in font</span>
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeLabels}
                      onChange={(e) => setIncludeLabels(e.target.checked)}
                      className="accent-[#7da8e6] w-3.5 h-3.5 cursor-pointer"
                    />
                    <span>Labels (SVG/PNG)</span>
                  </label>
                </>
              )}

              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={transparentBg}
                  onChange={(e) => setTransparentBg(e.target.checked)}
                  className="accent-[#7da8e6] w-3.5 h-3.5 cursor-pointer"
                />
                <span>Transparent bg</span>
              </label>
            </div>
          </div>

          {/* Export Formats */}
          <div className="border-t border-[#bacce8]/14 pt-4 flex flex-col divide-y divide-[#bacce8]/10">
            {/* OpenType Font (.otf) */}
            <div className="py-3 first:pt-0 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#f0eee9]">
                  Installable Font (OTF)
                </div>
                <p className="text-xs text-[#9aa6bc]">
                  Install on Windows/macOS or drop into{' '}
                  <span className="font-mono text-[#bfd8fb]">public/fonts/</span>{' '}
                  for Vite &amp; React.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyFontCss}
                  disabled={isRunes && assignedCount === 0}
                  className="px-3 py-2 text-xs font-medium bg-[#121a2c] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#bacce8]/45 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  {copied === 'css' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#7da8e6]" />
                      Copied CSS
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy CSS
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadOtf}
                  disabled={isRunes && assignedCount === 0}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .otf
                </button>
              </div>
            </div>

            {isRunes && (
              <>
                {/* JSON Dictionary */}
                <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#f0eee9]">
                      JSON Dictionary
                    </div>
                    <p className="text-xs text-[#9aa6bc]">
                      Character map, 5×7 glyph grids, locks, and stroke style.
                      Reloadable anytime.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyJson}
                      disabled={exportChars.length === 0}
                      className="px-3 py-2 text-xs font-medium bg-[#121a2c] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#bacce8]/45 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      {copied === 'json' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#7da8e6]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadJson}
                      disabled={exportChars.length === 0}
                      className="px-3.5 py-2 text-xs font-medium bg-[#121a2c] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#bacce8]/45 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .json
                    </button>
                  </div>
                </div>

                {/* SVG Vector Sheet */}
                <div className="py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#f0eee9]">
                      Vector Sheet (SVG)
                    </div>
                    <p className="text-xs text-[#9aa6bc]">
                      Scalable vector paths grouped by character for Figma,
                      Inkscape, or Illustrator.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadSvg}
                    disabled={exportChars.length === 0}
                    className="px-3.5 py-2 text-xs font-medium bg-[#121a2c] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#bacce8]/45 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .svg
                  </button>
                </div>
              </>
            )}

            {/* PNG Reference Sheet */}
            <div className="py-3 last:pb-0 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#f0eee9]">
                  Reference Sheet (PNG)
                </div>
                <p className="text-xs text-[#9aa6bc]">
                  High-resolution chart of your alphabet ready for sharing or
                  printing.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={isRunes && exportChars.length === 0}
                className="px-3.5 py-2 text-xs font-medium bg-[#121a2c] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#bacce8]/45 disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Download .png
              </button>
            </div>
          </div>

          {/* Import Dictionary */}
          <div className="border-t border-[#bacce8]/14 pt-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-[#f0eee9]">
                  Import Dictionary
                </div>
                <p className="text-xs text-[#9aa6bc]">
                  Load a previously exported JSON dictionary to restore glyphs
                  and style.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => setShowPaste((v) => !v)}
                  className="px-3 py-2 text-xs font-medium bg-transparent border border-[#bacce8]/20 text-[#c9d3e6] hover:text-[#f0eee9] hover:border-[#bacce8]/40 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {showPaste ? 'Hide Paste' : 'Paste JSON'}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 text-xs font-medium bg-[#121a2c] border border-[#bacce8]/22 text-[#f0eee9] hover:border-[#bacce8]/45 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Load .json
                </button>
              </div>
            </div>

            {showPaste && (
              <div className="flex flex-col gap-2">
                <textarea
                  rows={4}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="Paste dictionary JSON here..."
                  className="w-full p-2.5 text-xs font-mono bg-[#101728] border border-[#bacce8]/20 text-[#f0eee9] placeholder:text-[#657087] focus:outline-none focus:border-[#7da8e6]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={!pasteText.trim()}
                    onClick={() => runImport(pasteText)}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-[#7da8e6] text-[#05080f] hover:bg-[#97bdf0] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Import Pasted JSON
                  </button>
                </div>
              </div>
            )}

            {importStatus && (
              <p
                role="status"
                className={`text-xs font-mono ${
                  importStatus.kind === 'error'
                    ? 'text-[#d46a6a]'
                    : 'text-[#bfd8fb]'
                }`}
              >
                {importStatus.message}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
