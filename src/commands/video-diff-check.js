#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { runVideoSourceDiffCheck } from '../services/video-source-diff-service.js';
import { VIDEO_DIFF_MODES } from '../domain/video-source-diff.js';

const usage = `usage: npm run video:diff-check -- --source <原片> --output <成片> --out <新文件夹> --mode <${Object.keys(VIDEO_DIFF_MODES).join('|')}> [--context 12]
  只在本地对比，不联网、不生成；结果仅供参考，是否接受由用户决定。`;

export async function runVideoDiffCheckCommand(argv) {
  const { values } = parseArgs({ args: argv, options: {
    source: { type: 'string' }, output: { type: 'string' }, out: { type: 'string' },
    mode: { type: 'string' }, context: { type: 'string' }, help: { type: 'boolean' }
  } });
  if (values.help || !values.source || !values.output || !values.out || !values.mode) {
    process.stderr.write(`${usage}\n`);
    return 2;
  }
  const missing = [['--source', values.source], ['--output', values.output]].filter(([, p]) => !existsSync(p));
  if (missing.length) {
    process.stderr.write([
      ...missing.map(([flag, p]) => `找不到视频：${flag} ${p}（实际查找位置：${resolve(p)}）`),
      '请把命令里的视频名换成你电脑上真实视频的路径。最省事的办法：在终端里把视频文件直接拖进去，路径会自动填上。',
      '例：npm run video:diff-check -- --source "/路径/原片.mp4" --output "/路径/成片.mp4" --out "/路径/新文件夹" --mode swap'
    ].join('\n') + '\n');
    return 2;
  }
  const context = values.context === undefined ? 12 : Number(values.context);
  if (!Number.isInteger(context) || context < 0) throw new TypeError('--context must be a non-negative integer');
  const { outDir, report } = await runVideoSourceDiffCheck({ sourcePath: values.source, outputPath: values.output, outDir: values.out, mode: values.mode, context });
  const m = report.metrics;
  const lines = [
    `对比完成（${report.modeLabel}，${report.framesCompared} 帧）—— 仅供参考，由你判断`,
    `  改动面积 ${m.changedArea === null ? '-' : `${(m.changedArea * 100).toFixed(1)}%`}，结构相关中位数 ${m.structureMedian}，动作节奏相关 ${m.motionCorrelation}`,
    ...(report.findings.length ? report.findings.map(f => `  - ${f.message}`) : ['  自动指标没有标出问题（仍需人眼看裁切图）']),
    ...report.segments.map(s => `  差异片段：${s.file}（${s.startSec}s–${s.endSec}s，${s.layout}）`),
    `  人眼检查：${outDir}/crops.png、${outDir}/sheet.png、${outDir}/compare.mp4`,
    `  阈值状态：${report.thresholdCalibration}`
  ];
  process.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runVideoDiffCheckCommand(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
