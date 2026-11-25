import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const sourcePath = join(root, 'planning', 'source-fact-input-full-replacement-v6.json');
const outputPath = join(root, 'planning', 'source-fact-input-full-replacement-v7.json');
const input = JSON.parse(await readFile(sourcePath, 'utf8'));
const sf012 = input.timeline.find(row => row.rowId === 'SF012');
if (!sf012) throw new Error('SF012 is required');

sf012.samplingReason = '主讲人举起并旋转浅色内衣，脸、手、浅色手持内衣和黑色开襟内可辨认的黑色穿着内衣同时存在。';
sf012.observedFacts = [
  {
    statement: '女性原脸、黑色外层衣物、双手和浅色手持内衣在全部样本中可见；黑色外层开口内持续可辨认黑色穿着内衣的网纱、杯体或下围结构。',
    modality: 'visual',
    evidenceTimesSec: [23.4, 23.65, 23.9, 24.15, 24.4, 24.65]
  },
  {
    statement: '手持内衣展示杯体、肩带和中间连接结构。',
    modality: 'visual',
    evidenceTimesSec: [23.65, 23.9, 24.15, 24.4]
  }
];
sf012.interpretation = [
  '脸、黑色穿着内衣和浅色手持内衣均为替换目标；手指、黑色外衣、字幕和背景不替换。'
];
sf012.uncertainties = [
  '仅沿黑色穿着内衣的实际可辨认轮廓替换；黑色外衣、手指和字幕的相邻像素仍必须保护。'
];

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(input, null, 2)}\n`, 'utf8');
console.log(`wrote ${outputPath}`);
