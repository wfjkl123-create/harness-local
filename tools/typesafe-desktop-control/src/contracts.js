export const ACTIONS = Object.freeze({
  observe: 'Read the active application and window without changing computer state.',
  list_windows: 'List open application windows without changing computer state.',
  open_app: 'Launch or focus one installed application explicitly requested by the user.',
  focus_window: 'Focus one supplied open window explicitly identified by the user.',
  open_url: 'Open one explicit HTTP or HTTPS URL without submitting forms or signing in.',
  open_path: 'Open one existing safe document, media file, or directory explicitly named by the user.',
  reveal_path: 'Reveal one existing path in Finder without opening its contents.',
  delegate_visual: 'The request needs visual screen interaction such as clicking, dragging, reading rendered content, or filling a non-sensitive field. Hand off to the visual computer controller; do not pretend this router executed it.',
  blocked_high_risk: 'The request involves sending, publishing, deleting, paying, installing, changing permissions/settings, logging in, entering credentials, or another externally consequential action. Do not execute it automatically.',
  none: 'No supported low-risk desktop action clearly matches the request.'
});

export const AUTONOMOUS_ACTIONS = new Set([
  'observe',
  'list_windows',
  'open_app',
  'focus_window',
  'open_url',
  'open_path',
  'reveal_path'
]);

export const BLOCKED_FILE_EXTENSIONS = new Set([
  '.app', '.command', '.dmg', '.exe', '.jar', '.js', '.mjs', '.pkg', '.py', '.scpt', '.sh', '.workflow'
]);

export const SENSITIVE_PATH_PARTS = [
  '/.ssh/',
  '/.gnupg/',
  '/library/keychains/',
  '/library/application support/1password/',
  '/library/application support/bitwarden/'
];

export const DEFAULT_MODEL = 'jev-latest';
export const DEFAULT_CONFIDENCE_THRESHOLD = 0.82;
export const TYPESAFE_INPUT_USD_PER_MILLION = 0.042;

export function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }
  return value;
}

export function assertText(value, label, max = 16_000) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new Error(`${label} must be non-empty text within ${max} characters`);
  }
  return value.trim();
}

export function assertProbability(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${label} must be a probability`);
  }
  return value;
}
