import { join, relative, resolve } from 'node:path';
import { option } from './args.js';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { writeTextAtomic } from '../storage/text-store.js';
import { compileSourceModificationExecution } from '../services/source-modification-execution-service.js';

export async function runCompileSourceModification(args) {
  const root = resolve(option(args, 'project'));
  const input = resolve(option(args, 'input'));
  const unit = await readJson(input);
  const compiled = await compileSourceModificationExecution(root, unit);
  const outputDirectory = `prompts/${unit.id}`;
  const executionPromptPath = `${outputDirectory}/execution-prompt.txt`;
  const packagePath = `${outputDirectory}/source-modification-package.json`;
  const persisted = {
    ...compiled,
    compiledFrom: { ...compiled.compiledFrom, executionUnitPath: relative(root, input).split('\\').join('/') },
    executionPromptPath
  };
  delete persisted.executionPrompt;
  await writeTextAtomic(join(root, executionPromptPath), compiled.executionPrompt);
  await writeJsonAtomic(join(root, packagePath), persisted);
  return {
    executionUnitId: unit.id,
    packagePath,
    executionPromptPath,
    executionPromptSha256: compiled.executionPromptSha256,
    runtimeInputs: { image: compiled.imageInputs.length, video: 1, audio: 0 },
    generateAudio: true,
    paidGenerationSubmitted: false
  };
}
