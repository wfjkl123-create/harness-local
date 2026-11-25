import { resolve } from 'node:path';
import { option } from './args.js';
import { getResumeContext } from '../services/resume-context-service.js';

export async function runResumeContext(args) {
  const segmentId = option(args, 'segment', { required: false });
  if (args.includes('--segment') && (!segmentId || segmentId.startsWith('--'))) throw new Error('--segment requires an identifier');
  return getResumeContext(resolve(option(args, 'project')), { segmentId });
}
