import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { LanguageProfile } from '../languages';

interface LanguageBarProps {
  languages: LanguageProfile[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreateRuneLanguage: (name: string) => void;
  onDeleteLanguage: (id: string) => void;
}

export function LanguageBar({
  languages,
  activeId,
  onSelect,
  onCreateRuneLanguage,
  onDeleteLanguage,
}: LanguageBarProps) {
  const [adding, setAdding] = useState(false);
  const [draftName, setDraftName] = useState('');

  const runeLanguageCount = languages.filter((l) => l.kind === 'runes').length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim();
    if (!cleaned) return;
    onCreateRuneLanguage(cleaned);
    setDraftName('');
    setAdding(false);
  };

  return (
    <div className="w-full border-b border-[#bacce8]/10 bg-[#0a0e19]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-7 py-2 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Languages"
        >
          <span className="text-xs font-medium text-[#7e8ba4] mr-2 whitespace-nowrap shrink-0">
            Script
          </span>

          {languages.map((lang) => {
            const isActive = lang.id === activeId;
            const canDelete = lang.kind === 'runes' && runeLanguageCount > 1;

            return (
              <div
                key={lang.id}
                className={`inline-flex items-center border transition-colors ${
                  isActive
                    ? 'bg-[#172238] border-[#7da8e6]/60 text-[#f0eee9]'
                    : 'bg-[#0e1424] border-[#bacce8]/14 text-[#9aa6bc] hover:text-[#f0eee9] hover:border-[#bacce8]/30'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelect(lang.id)}
                  className="px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lang.name}
                </button>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => onDeleteLanguage(lang.id)}
                    title={`Delete ${lang.name}`}
                    aria-label={`Delete ${lang.name}`}
                    className={`pr-2 pl-0.5 py-1 transition-colors cursor-pointer ${
                      isActive
                        ? 'text-[#9aa6bc] hover:text-[#d46a6a]'
                        : 'text-[#657087] hover:text-[#d46a6a]'
                    }`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {adding ? (
            <form
              onSubmit={handleSubmit}
              className="inline-flex items-center border border-[#7da8e6]/60 bg-[#0e1526]"
            >
              <input
                type="text"
                autoFocus
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setAdding(false);
                    setDraftName('');
                  }
                }}
                placeholder="Language name..."
                maxLength={28}
                className="w-36 px-2.5 py-1 text-xs font-mono bg-transparent text-[#f0eee9] placeholder:text-[#657087] focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draftName.trim()}
                className="px-2.5 py-1 text-xs font-semibold bg-[#7da8e6] text-[#05080f] disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setAdding(false);
                  setDraftName('');
                }}
                aria-label="Cancel new language"
                className="px-1.5 py-1 text-[#9aa6bc] hover:text-[#f0eee9] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="px-2.5 py-1 text-xs font-medium border border-dashed border-[#bacce8]/22 text-[#9aa6bc] hover:text-[#f0eee9] hover:border-[#7da8e6]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              New Language
            </button>
          )}
        </div>

        <span className="text-[11px] font-mono tabular-nums text-[#657087] whitespace-nowrap shrink-0 hidden md:inline">
          {languages.length} scripts saved
        </span>
      </div>
    </div>
  );
}
