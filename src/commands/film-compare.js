import { option } from './args.js';
import { runFilmCompare } from '../services/film-compare-service.js';

export const FILM_COMPARE_USAGE = 'film-compare --segment <第1段.mp4> [--segment <第2段.mp4> ...] --out <新文件夹> [--source <原片.mp4> --source-start <秒> --source-end <秒>] [--keep-source-voice]';

function all(args, name) {
  const values = [];
  args.forEach((arg, i) => {
    if (arg !== `--${name}`) return;
    const value = args[i + 1];
    if (!value || value.startsWith('--')) throw new Error(`--${name} needs a value`);
    values.push(value);
  });
  return values;
}

function seconds(args, name) {
  const raw = option(args, name, { required: false });
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error(`--${name} must be a number of seconds`);
  return value;
}

// Local only: joins the generated segments, compares them with the source range
// shot by shot and checks seams, sound and frozen holds.  Advisory evidence only.
export async function runFilmCompareCommand(args) {
  const segments = all(args, 'segment');
  if (!segments.length) throw new Error(`usage: ${FILM_COMPARE_USAGE}`);
  const source = option(args, 'source', { required: false });
  const sourceStart = seconds(args, 'source-start') ?? 0;
  const sourceEnd = seconds(args, 'source-end');
  if (sourceEnd !== undefined && sourceEnd <= sourceStart) throw new Error('--source-end must be after --source-start');
  if (!source && (sourceEnd !== undefined || sourceStart)) throw new Error('--source-start/--source-end need --source');
  const { outDir, report } = await runFilmCompare({
    segments, source, sourceStart, sourceEnd, outDir: option(args, 'out'), keepSourceVoice: args.includes('--keep-source-voice')
  });
  return {
    outDir,
    signal: report.signal,
    findings: report.findings.map(f => f.message),
    files: report.files,
    read: `${outDir}/report.md`,
    note: report.note
  };
}
