import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { resolveImageGenerationFailure } from '../services/image-generation-resolution-service.js';
export async function runResolveImageGenerationFailure(args, options = {}) {
  return resolveImageGenerationFailure(resolve(option(args, 'project')), await readJson(resolve(option(args, 'input'))), options);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runResolveImageGenerationFailure(process.argv.slice(2)).then(result => process.stdout.write(`${JSON.stringify(result, null, 2)}\n`))
    .catch(error => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
}
