export type ScoringActionId =
  | 'run_0'
  | 'run_1'
  | 'run_2'
  | 'run_3'
  | 'run_4'
  | 'run_5'
  | 'run_6'
  | 'wicket'
  | 'wide'
  | 'no_ball'
  | 'bye'
  | 'leg_bye'
  | 'undo'
  | 'swap_strike'
  | 'no_boundary_mode'
  | 'penalty'
  | 'retire'
  | 'change_bowler'
  | 'edit_names'
  | 'end_innings'
  | 'open_scorecard';

export type ScoringKeybindings = Record<ScoringActionId, string>;

export type ActionCategory = 'Runs' | 'Wicket & Extras' | 'Controls';

export interface ScoringActionMeta {
  id: ScoringActionId;
  label: string;
  category: ActionCategory;
  defaultKey: string;
}

export const SCORING_ACTIONS: ScoringActionMeta[] = [
  { id: 'run_0', label: 'Dot ball (0)', category: 'Runs', defaultKey: '0' },
  { id: 'run_1', label: '1 run', category: 'Runs', defaultKey: '1' },
  { id: 'run_2', label: '2 runs', category: 'Runs', defaultKey: '2' },
  { id: 'run_3', label: '3 runs', category: 'Runs', defaultKey: '3' },
  { id: 'run_4', label: '4 runs (Four)', category: 'Runs', defaultKey: '4' },
  { id: 'run_5', label: '5 runs', category: 'Runs', defaultKey: '5' },
  { id: 'run_6', label: '6 runs (Six)', category: 'Runs', defaultKey: '6' },

  { id: 'wicket', label: 'Wicket', category: 'Wicket & Extras', defaultKey: 'w' },
  { id: 'wide', label: 'Wide', category: 'Wicket & Extras', defaultKey: 'd' },
  { id: 'no_ball', label: 'No Ball', category: 'Wicket & Extras', defaultKey: 'n' },
  { id: 'bye', label: 'Bye', category: 'Wicket & Extras', defaultKey: 'b' },
  { id: 'leg_bye', label: 'Leg Bye', category: 'Wicket & Extras', defaultKey: 'l' },

  { id: 'undo', label: 'Undo last ball', category: 'Controls', defaultKey: 'u' },
  { id: 'swap_strike', label: 'Swap strike', category: 'Controls', defaultKey: 's' },
  { id: 'no_boundary_mode', label: '4r No Boundary toggle', category: 'Controls', defaultKey: 'r' },
  { id: 'penalty', label: 'Penalty runs', category: 'Controls', defaultKey: 'p' },
  { id: 'retire', label: 'Retire batter', category: 'Controls', defaultKey: 't' },
  { id: 'change_bowler', label: 'Change bowler', category: 'Controls', defaultKey: 'o' },
  { id: 'edit_names', label: 'Edit player names', category: 'Controls', defaultKey: 'e' },
  { id: 'end_innings', label: 'End innings', category: 'Controls', defaultKey: 'x' },
  { id: 'open_scorecard', label: 'Open full scorecard', category: 'Controls', defaultKey: 'c' },
];

export const DEFAULT_KEYBINDINGS: ScoringKeybindings = SCORING_ACTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item.defaultKey;
    return acc;
  },
  {} as ScoringKeybindings
);

const STORAGE_KEY_BINDINGS = 'crease_keybindings_v1';
const STORAGE_KEY_ENABLED = 'crease_keybindings_enabled_v1';

const IGNORED_BINDING_KEYS = new Set([
  'Shift',
  'Control',
  'Alt',
  'Meta',
  'CapsLock',
  'NumLock',
  'ScrollLock',
  'Tab',
  'Dead',
  'Process',
  'Unidentified',
]);

export function normalizeKeyboardKey(raw: string): string {
  if (!raw || IGNORED_BINDING_KEYS.has(raw)) return '';
  if (raw.length === 1) return raw.toLowerCase();
  return raw;
}

export function formatKeyBadge(key: string): string {
  if (!key) return '';
  if (key === ' ') return 'Space';
  if (key === 'Backspace') return 'Bksp';
  if (key === 'Delete') return 'Del';
  if (key === 'Escape') return 'Esc';
  if (key === 'Enter') return 'Enter';
  if (key === 'ArrowUp') return '↑';
  if (key === 'ArrowDown') return '↓';
  if (key === 'ArrowLeft') return '←';
  if (key === 'ArrowRight') return '→';
  if (key.length === 1) return key.toUpperCase();
  return key;
}

export function loadKeybindings(): ScoringKeybindings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BINDINGS);
    if (!raw) return { ...DEFAULT_KEYBINDINGS };
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    const result: ScoringKeybindings = { ...DEFAULT_KEYBINDINGS };
    const seen = new Set<string>();

    for (const action of SCORING_ACTIONS) {
      const value = parsed[action.id];
      if (typeof value === 'string') {
        const norm = value === '' ? '' : normalizeKeyboardKey(value);
        if (norm === '' || !seen.has(norm)) {
          result[action.id] = norm;
          if (norm) seen.add(norm);
        } else {
          result[action.id] = '';
        }
      }
    }
    return result;
  } catch {
    return { ...DEFAULT_KEYBINDINGS };
  }
}

export function saveKeybindings(bindings: ScoringKeybindings): void {
  try {
    localStorage.setItem(STORAGE_KEY_BINDINGS, JSON.stringify(bindings));
  } catch {
    // Ignore storage errors
  }
}

export function loadKeybindingsEnabled(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ENABLED);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

export function saveKeybindingsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY_ENABLED, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}
