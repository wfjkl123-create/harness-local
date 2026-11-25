import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';

const APP_DIRS = [
  '/Applications',
  '/System/Applications',
  '/System/Applications/Utilities'
];

const ALIASES = new Map([
  ['飞书', ['Lark']],
  ['访达', ['Finder']],
  ['浏览器', ['ego lite', 'Google Chrome', 'Safari']],
  ['谷歌浏览器', ['Google Chrome']],
  ['备忘录', ['Notes']],
  ['终端', ['Terminal', 'WezTerm']],
  ['微信', ['WeChat']],
  ['立布', ['LibTV']],
  ['抖音', ['DoubaoWork']],
  ['鹰图', ['Eagle']]
]);

export async function listInstalledApps() {
  const names = new Set(['Finder']);
  await Promise.all(APP_DIRS.map(async directory => {
    try {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (entry.name.endsWith('.app')) names.add(basename(entry.name, '.app'));
      }
    } catch {
      // An unavailable application directory is not fatal.
    }
  }));
  return [...names].sort((a, b) => a.localeCompare(b));
}

function compact(value) {
  return value.toLocaleLowerCase().replace(/[\s._-]+/g, '');
}

export function shortlistApps(request, installedApps, limit = 24) {
  const query = compact(request);
  const preferred = [];
  for (const [alias, appNames] of ALIASES) {
    if (query.includes(compact(alias))) preferred.push(...appNames);
  }
  for (const app of installedApps) {
    const normalized = compact(app);
    if (normalized && (query.includes(normalized) || normalized.includes(query))) preferred.push(app);
  }
  const common = ['Finder', 'ego lite', 'Google Chrome', 'Safari', 'Lark', 'Codex', 'ChatGPT', 'Eagle', 'Preview', 'TextEdit'];
  const available = new Set(installedApps);
  return [...new Set([...preferred, ...common.filter(name => available.has(name))])]
    .filter(name => available.has(name))
    .slice(0, limit);
}

export function shortlistWindows(request, openWindows, frontmostApplication = null, limit = 12) {
  const query = compact(request);
  const unique = [...new Map(openWindows
    .filter(row => row && typeof row.application === 'string' && typeof row.title === 'string')
    .map(row => [`${row.application}\u0000${row.title}`, row])).values()];
  const scored = unique.map((row, index) => {
    const app = compact(row.application);
    const title = compact(row.title);
    let score = 0;
    if (app && query.includes(app)) score += 6;
    if (title && query.includes(title)) score += 8;
    for (const token of `${row.application} ${row.title}`.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u)) {
      if (token.length >= 2 && query.includes(compact(token))) score += 1;
    }
    if (row.application === frontmostApplication) score += 0.25;
    return { row, score, index };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, limit).map(item => item.row);
}

export function extractUrls(request) {
  const matches = request.match(/https?:\/\/[^\s<>"'）】]+/giu) ?? [];
  return [...new Set(matches.map(value => value.replace(/[.,;!?。；！？，]+$/u, '')))].slice(0, 12);
}

export function extractPaths(request) {
  const values = [];
  const quoted = /["'“”‘’`]((?:\/|~\/)[^"'“”‘’`]+)["'“”‘’`]/gu;
  for (const match of request.matchAll(quoted)) values.push(match[1]);
  const plain = /(?:^|\s)((?:\/|~\/)[^\s，。；！？]+)/gu;
  for (const match of request.matchAll(plain)) values.push(match[1]);
  return [...new Set(values)].slice(0, 12);
}

export function indexedCriteria(prefix, values, description) {
  return Object.fromEntries([
    ['none', `No supplied ${description} is explicitly requested.`],
    ...values.map((value, index) => [`${prefix}${index + 1}`, `${description}: ${typeof value === 'string' ? value : JSON.stringify(value)}`])
  ]);
}

export function resolveIndexedChoice(choice, prefix, values) {
  if (choice === 'none') return null;
  const match = new RegExp(`^${prefix}(\\d+)$`).exec(choice);
  if (!match) return null;
  return values[Number(match[1]) - 1] ?? null;
}

export function applicationPaths(name) {
  return APP_DIRS.map(directory => join(directory, `${name}.app`));
}
