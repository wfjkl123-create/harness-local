import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { option } from './args.js';
import { prepareMechanicalAssetPromptPackage } from '../services/mechanical-asset-prompt-service.js';

function optional(args, name) {
  return option(args, name, { required: false });
}

function optionalNumber(args, name) {
  const value = optional(args, name);
  if (value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new TypeError(`--${name} must be a number`);
  return number;
}

/** Compiles and auto-locks the mechanical prompt package; it never touches LibTV or submits generation. */
export async function runPrepareMechanicalPackage(args) {
  const specPath = optional(args, 'text-face-identity-spec');
  const maxDurationSec = optionalNumber(args, 'max-duration-sec');
  const segmentDurationSec = optionalNumber(args, 'segment-duration-sec');
  const faceReplacementScope = optional(args, 'face-scope');
  return prepareMechanicalAssetPromptPackage(resolve(option(args, 'project')), {
    sourceFaceIdentityScrubbed: args.includes('--source-face-scrubbed'),
    ...(specPath === undefined ? {} : { textFaceIdentitySpec: await readFile(resolve(specPath), 'utf8') }),
    ...(maxDurationSec === undefined ? {} : { maxDurationSec }),
    ...(segmentDurationSec === undefined ? {} : { segmentDurationSec }),
    ...(faceReplacementScope === undefined ? {} : { faceReplacementScope })
  }).then(result => ({
    artifact: result.artifact,
    reused: result.reused,
    promptMethod: result.package.promptMethod,
    segments: result.package.segments.map(segment => ({
      id: segment.id,
      clip: segment.clip,
      executionPrompt: segment.executionPrompt,
      generationSettings: segment.generationSettings
    })),
    assistantMaySubmitPaidGeneration: false
  }));
}
