import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { option } from './args.js';
import { libraryAdd, libraryList } from '../services/library-service.js';

export const LIBRARY_USAGE = `跨项目素材库（人物/场景/产品/音色），开新片先查库再做：
  library add  --kind character|scene|product|voice --name <名字> --file <文件> [--file ...] --note "<是什么、谁采用的>" [--project <来源项目>] [--tag <标签> ...]
  library list [--kind <种类>] [--q <关键词>]`;

function all(args, name) {
  return args.flatMap((arg, i) => (arg === `--${name}` && args[i + 1] && !args[i + 1].startsWith('--') ? [args[i + 1]] : []));
}

export async function runLibrary(args, { libraryRoot } = {}) {
  const [action, ...rest] = args;
  const root = libraryRoot ?? fileURLToPath(new URL('../../library', import.meta.url));
  if (action === 'add') {
    return libraryAdd(root, {
      kind: option(rest, 'kind'), name: option(rest, 'name'), files: all(rest, 'file').map(f => resolve(f)),
      project: option(rest, 'project', { required: false }), note: option(rest, 'note'), tags: all(rest, 'tag')
    });
  }
  if (action === 'list') return libraryList(root, { kind: option(rest, 'kind', { required: false }), query: option(rest, 'q', { required: false }) });
  return { usage: LIBRARY_USAGE };
}
