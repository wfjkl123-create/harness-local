#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildVideoVersionsReel } from '../services/video-versions-reel-service.js';

const usage = `usage: npm run video:versions-reel -- --source <原片> --version <版本1> [--version <版本2> ...] [--label <名称> ...] --out <合集.mp4> [--no-source] [--audio-from source|none|<n>]
  把同一原片的多个版本（重跑或不同改法）并排放在同一时间轴上；只读已有文件，不生成。`;

export async function runVideoVersionsReelCommand(argv) {
  const { values } = parseArgs({ args: argv, options: {
    source: { type: 'string' }, version: { type: 'string', multiple: true }, label: { type: 'string', multiple: true },
    out: { type: 'string' }, 'no-source': { type: 'boolean' }, 'audio-from': { type: 'string' }, help: { type: 'boolean' }
  } });
  if (values.help || !values.source || !values.version?.length || !values.out) {
    process.stderr.write(`${usage}\n`);
    return 2;
  }
  const missing = [values.source, ...values.version].filter(p => !existsSync(p));
  if (missing.length) {
    process.stderr.write([
      ...missing.map(p => `找不到视频：${p}（实际查找位置：${resolve(p)}）`),
      '请把命令里的视频名换成你电脑上真实视频的路径。最省事的办法：在终端里把视频文件直接拖进去，路径会自动填上。'
    ].join('\n') + '\n');
    return 2;
  }
  const { reel, legendPath, legend } = await buildVideoVersionsReel({
    sourcePath: values.source, versions: values.version, labels: values.label ?? [], outPath: values.out,
    withSource: !values['no-source'], audioFrom: values['audio-from'] ?? 'source'
  });
  const lines = [`多版本对照已生成：${reel}（${legend.layout}，${legend.audio}）`,
    ...legend.panels.map(p => `  ${p.panel}. ${p.label}：${p.frames} 帧${p.frameDelta ? `（比原片${p.frameDelta > 0 ? '多' : '少'} ${Math.abs(p.frameDelta)} 帧）` : ''}`),
    ...legend.notes.map(n => `  注意：${n}`), `  说明文件：${legendPath}`];
  process.stdout.write(`${lines.join('\n')}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runVideoVersionsReelCommand(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
