import { option } from './args.js';
import { planRecipeA, boardRecipeA } from '../services/recipe-a-service.js';

const optional = (args, name) => option(args, name, { required: false });

// node src/cli.js recipe-a plan  --project <dir> --source <mp4> --id src08 [--frames 5] [--max-seconds 15]
// node src/cli.js recipe-a board --project <dir> --id src08 [--segment 2]
export async function runRecipeA(args) {
  const [sub, ...rest] = args;
  if (sub === 'plan') {
    const frames = optional(rest, 'frames');
    const maxSeconds = optional(rest, 'max-seconds');
    return planRecipeA({
      projectRoot: option(rest, 'project'), source: option(rest, 'source'), id: option(rest, 'id'),
      ...(frames ? { framesPerSegment: Number(frames) } : {}), ...(maxSeconds ? { maxSeconds: Number(maxSeconds) } : {})
    });
  }
  if (sub === 'board') {
    const report = await boardRecipeA({ projectRoot: option(rest, 'project'), id: option(rest, 'id'), segment: optional(rest, 'segment') });
    if (!report.ready) process.exitCode = 2;
    return report;
  }
  throw new Error('usage: recipe-a plan|board --project <dir> --id <id> ...');
}
