import { proposeSegments, validateSegmentPlan } from '../services/segment-service.js';
import { persistSegmentation } from '../services/segmentation-workflow-service.js';
import { option } from './args.js';
import { readJson } from '../storage/json-store.js';
import { resolveProjectInput } from './project-input.js';

function parseBeats(value) {
  if (value.trim().startsWith('[')) return JSON.parse(value);
  return value.split(',').map(Number);
}

export async function runSegments(args) {
  const project = option(args, 'project', { required: false });
  const input = option(args, 'input', { required: false });
  if (input && !project) throw new Error('--input requires --project');
  if (project && !input) throw new Error('coarse segmentation is nonCanonical guidance only; --project requires --input with a rich segment plan');
  if (input && (option(args, 'duration', { required: false }) || option(args, 'beats', { required: false }))) {
    throw new Error('--input cannot be combined with --duration or --beats');
  }
  const requestedInput = input
    ? await readJson(resolveProjectInput(project, input))
    : null;
  // Noncanonical IDs are not authorized here; persistence proves the exact
  // current locked Story Plan before accepting this bound exception.
  const boundStoryIds = requestedInput?.storyPlanBinding && requestedInput.segments?.some(
    (segment, index) => segment.id !== `segment-${String(index + 1).padStart(3, '0')}`
  );
  const segments = requestedInput
    ? (boundStoryIds ? requestedInput.segments : validateSegmentPlan(requestedInput))
    : proposeSegments({
        totalDuration: Number(option(args, 'duration')),
        beats: parseBeats(option(args, 'beats'))
      });
  if (!project) return segments;
  return persistSegmentation(project, {
    id: option(args, 'artifact'), path: option(args, 'output'), segments: Array.isArray(segments) ? segments : segments.segments,
    revision: Number(option(args, 'revision', { required: false }) ?? 1),
    ...(requestedInput?.storyPlanBinding ? { storyPlanBinding: requestedInput.storyPlanBinding } : {})
  });
}
