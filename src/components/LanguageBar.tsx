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
    <div className="w-full border-b border-[#222222]/15 bg-[#c3c1b9]">
      <div className="max-w-[1380px] mx-auto px-5 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Languages"
        >
          <span className="text-xs font-medium text-[#222222]/60 mr-2 whitespace-nowrap shrink-0">
            Language
          </span>

          {languages.map((lang) => {
            const isActive = lang.id === activeId;
            const canDelete =
              lang.kind === 'runes' && runeLanguageCount > 1;

            return (
              <div
                key={lang.id}
                className={`inline-flex items-center border transition-colors ${
                  isActive
                    ? 'bg-[#222222] border-[#222222] text-[#e8e6df]'
                    : 'bg-[#d5d3cb] border-[#222222]/20 text-[#222222]/85 hover:bg-[#dfddd6] hover:border-[#222222]/45'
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
                    className={`pr-2 pl-0.5 py-1 transition-opacity cursor-pointer ${
                      isActive
                        ? 'text-[#e8e6df]/65 hover:text-[#e8e6df]'
                        : 'text-[#222222]/45 hover:text-[#7c3a2d]'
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
              className="inline-flex items-center border border-[#222222] bg-[#dcdad2]"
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
                className="w-36 px-2.5 py-1 text-xs font-mono bg-transparent text-[#222222] placeholder:text-[#222222]/45 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draftName.trim()}
                className="px-2.5 py-1 text-xs font-medium bg-[#222222] text-[#e8e6df] disabled:opacity-40 cursor-pointer whitespace-nowrap"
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
                className="px-1.5 py-1 text-[#222222]/60 hover:text-[#222222] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="px-2.5 py-1 text-xs font-medium border border-dashed border-[#222222]/30 text-[#222222]/75 hover:text-[#222222] hover:border-[#222222]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              New Language
            </button>
          )}
        </div>

        <span className="text-[11px] font-mono text-[#222222]/55 whitespace-nowrap shrink-0 hidden md:inline">
          {languages.length} languages saved
        </span>
      </div>
    </div>
  );
}
