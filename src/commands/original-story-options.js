import { resolve } from 'node:path';
import { option } from './args.js';
import { readScopedJson } from '../services/context-evidence-service.js';
import { directorInputFingerprint, directorRouteFingerprint } from '../services/director-interview-service.js';
import { planOriginalStoryOptions } from '../domain/original-story-options.js';

export async function runOriginalStoryOptions(args) {
  const root = resolve(option(args, 'project'));
  const { value: state } = await readScopedJson(root, 'project-state.json');
  const intake = await readScopedJson(root, 'brief/director-intake-v1.json');
  if (!state.routeDecision || !intake.value.requestText || !state.referenceWorkflow) throw new Error('current project intake, route and reference workflow are required');
  if (state.workflowProfile?.id === 'simple_remake') throw new Error('original-story-options excludes remake profiles');
  const routeHash = directorRouteFingerprint(state.routeDecision);
  const inputHash = directorInputFingerprint(state.projectId, intake.value.requestText, state.routeDecision);
  if (intake.value.routeFingerprint !== routeHash
      || state.directionRevision?.routeFingerprint !== routeHash
      || state.directionRevision?.interviewInputFingerprint !== inputHash) {
    throw new Error('current intake and route fingerprints conflict or are missing; resolve direction through the existing intake workflow before selecting original-story options');
  }
  const input = option(args, 'input', { required: false });
  const selection = input ? (await readScopedJson(root, input)).value : {};
  return planOriginalStoryOptions({ routeDecision: state.routeDecision, referenceWorkflow: state.referenceWorkflow }, selection);
}
