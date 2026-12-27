import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import {
  ActionCategory,
  DEFAULT_KEYBINDINGS,
  formatKeyBadge,
  normalizeKeyboardKey,
  SCORING_ACTIONS,
  ScoringActionId,
  ScoringKeybindings,
} from '../lib/keybindings';

interface KeybindingsModalProps {
  open: boolean;
  enabled: boolean;
  bindings: ScoringKeybindings;
  onToggleEnabled: (enabled: boolean) => void;
  onChangeBindings: (next: ScoringKeybindings) => void;
  onClose: () => void;
}

const CATEGORIES: ActionCategory[] = ['Runs', 'Wicket & Extras', 'Controls'];

export const KeybindingsModal: React.FC<KeybindingsModalProps> = ({
  open,
  enabled,
  bindings,
  onToggleEnabled,
  onChangeBindings,
  onClose,
}) => {
  const [listeningAction, setListeningAction] = useState<ScoringActionId | null>(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) {
      setListeningAction(null);
      setNotice('');
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!listeningAction) {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
        }
        return;
      }

      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        setListeningAction(null);
        setNotice('');
        return;
      }

      const normalized = normalizeKeyboardKey(e.key);
      if (!normalized) return;

      const next: ScoringKeybindings = { ...bindings };
      const conflictAction = SCORING_ACTIONS.find(
        (item) => item.id !== listeningAction && next[item.id] === normalized
      );

      if (conflictAction) {
        next[conflictAction.id] = '';
        const targetMeta = SCORING_ACTIONS.find((item) => item.id === listeningAction);
        setNotice(
          `Moved ${formatKeyBadge(normalized)} from "${conflictAction.label}" to "${targetMeta?.label ?? listeningAction}".`
        );
      } else {
        const targetMeta = SCORING_ACTIONS.find((item) => item.id === listeningAction);
        setNotice(
          `Assigned ${formatKeyBadge(normalized)} to "${targetMeta?.label ?? listeningAction}".`
        );
      }

      next[listeningAction] = normalized;
      onChangeBindings(next);
      setListeningAction(null);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, listeningAction, bindings, onChangeBindings, onClose]);

  if (!open) return null;

  const handleClear = (actionId: ScoringActionId) => {
    onChangeBindings({ ...bindings, [actionId]: '' });
    if (listeningAction === actionId) setListeningAction(null);
    setNotice('');
  };

  const handleResetDefaults = () => {
    onChangeBindings({ ...DEFAULT_KEYBINDINGS });
    setListeningAction(null);
    setNotice('Restored default keyboard controls.');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/55 backdrop-blur-[2px]"
      onClick={() => {
        setListeningAction(null);
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="keybindings-title"
        className="w-full max-w-lg max-h-[88dvh] rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <h2
                id="keybindings-title"
                className="text-base sm:text-lg font-extrabold text-[var(--ink)]"
              >
                Keyboard controls
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Click any control key and press the key you want to assign. Saved on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard controls"
            className="min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Enable & Reset Bar */}
        <div className="px-4 sm:px-5 py-2.5 bg-[var(--surface-muted)]/60 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => onToggleEnabled(e.target.checked)}
              className="w-4 h-4 rounded accent-[var(--accent)]"
            />
            <span className="text-xs font-bold text-[var(--ink)]">
              Enable keyboard shortcuts
            </span>
          </label>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset defaults</span>
          </button>
        </div>

        {notice && (
          <div className="px-4 sm:px-5 py-2 bg-[var(--accent-soft)] border-b border-[var(--accent)]/25 text-xs font-semibold text-[var(--accent)] shrink-0">
            {notice}
          </div>
        )}

        {/* Controls List */}
        <div className="overflow-y-auto px-4 sm:px-5 py-4 space-y-5 flex-1">
          {CATEGORIES.map((category) => {
            const items = SCORING_ACTIONS.filter((a) => a.category === category);
            return (
              <section key={category}>
                <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-muted)] mb-2">
                  {category}
                </h3>
                <div className="rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] overflow-hidden">
                  {items.map((item) => {
                    const isListening = listeningAction === item.id;
                    const assignedKey = bindings[item.id];
                    return (
                      <div
                        key={item.id}
                        className={`px-3 py-2 flex items-center justify-between gap-2 bg-[var(--surface)] transition-colors ${
                          isListening ? 'bg-[var(--accent-soft)]/50' : ''
                        }`}
                      >
                        <span className="text-xs sm:text-sm font-semibold text-[var(--ink)] truncate">
                          {item.label}
                        </span>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setNotice('');
                              setListeningAction((prev) => (prev === item.id ? null : item.id));
                            }}
                            className={`min-w-[82px] min-h-[34px] px-2.5 rounded-lg border font-mono text-xs font-bold transition-colors ${
                              isListening
                                ? 'border-[var(--accent)] bg-[var(--accent)] text-white animate-pulse'
                                : assignedKey
                                ? 'border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--ink)] hover:border-[var(--accent)]'
                                : 'border-dashed border-[var(--border-subtle)] bg-transparent text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
                            }`}
                          >
                            {isListening
                              ? 'Press key…'
                              : assignedKey
                              ? formatKeyBadge(assignedKey)
                              : 'Unset'}
                          </button>

                          {assignedKey && !isListening && (
                            <button
                              type="button"
                              onClick={() => handleClear(item.id)}
                              title={`Clear key for ${item.label}`}
                              aria-label={`Clear key for ${item.label}`}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--wicket)] hover:bg-[var(--wicket-soft)] transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface)] flex items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-[var(--ink-muted)]">
            {listeningAction
              ? 'Press Esc to cancel binding.'
              : 'Shortcuts pause while typing or when a popup is open.'}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 rounded-xl bg-[var(--accent)] text-white text-xs font-bold shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
