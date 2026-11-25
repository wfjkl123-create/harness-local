// 模型裁判：每份盲评输出独立一次 codex exec，只看到任务、验收项和提示词正文，看不到变体信息。
// 用法：node judge_text_stage.js <emptyDir> [concurrency]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const emptyDir = process.argv[2];
const concurrency = Number(process.argv[3] || 4);
if (!emptyDir) throw new Error('usage: node judge_text_stage.js <emptyDir> [concurrency]');

const fixtures = Object.fromEntries(JSON.parse(readFileSync(join(here, 'fixtures.json'), 'utf8')).fixtures.map(f => [f.id, f]));
const JUDGING_DIR = process.env.JUDGING_DIR || 'judging';
const REUSE_JUDGING = process.env.REUSE_JUDGING || null;
const mapping = JSON.parse(readFileSync(join(here, JUDGING_DIR, 'blind-mapping.json'), 'utf8'));
const priorBySource = REUSE_JUDGING
  ? Object.fromEntries(JSON.parse(readFileSync(join(here, REUSE_JUDGING, 'blind-mapping.json'), 'utf8')).map(m => [m.source, m.blindId]))
  : {};
const schemaFile = join(here, JUDGING_DIR, 'judge-schema.json');
writeFileSync(schemaFile, `${JSON.stringify({
  type: 'object', additionalProperties: false, required: ['items', 'conflict', 'conflictNote'],
  properties: {
    items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'pass', 'evidence'],
      properties: { id: { type: 'string' }, pass: { type: 'integer', enum: [0, 1] }, evidence: { type: 'string' } } } },
    conflict: { type: 'integer', enum: [0, 1] },
    conflictNote: { type: 'string' }
  }
}, null, 2)}\n`);

const ARGS = ['exec', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-C', emptyDir,
  '-m', 'gpt-6-sol', '--disable', 'hooks', '--disable', 'skill_search', '--enable', 'skip_host_skill_discovery',
  '--disable', 'chronicle', '--color', 'never', '--json', '--output-schema', schemaFile];

const judgePrompt = (fx, text) => `你是图片提示词的验收裁判。不得执行任何命令、不得读取文件、不得调用任何 skill。
下面是一项资产任务、若干条验收项，以及某位作者写出的、将直接交给图片生成模型的提示词正文。
对每条验收项判断：提示词正文是否明确、可执行地要求了该结果属性（1=是，0=否或只是含糊带过）。只看提示词正文本身，不要猜测作者意图，不要因为任务描述里有就算通过。
另判断 conflict：提示词中是否存在互相矛盾或不可执行的约束（1=存在，0=不存在）。
evidence 写提示词中支持你判断的原文片段（≤40字），没有则写“无”。

【任务】
${fx.task}

【验收项】
${fx.expected.map((e, i) => `e${i + 1}: ${e}`).join('\n')}

【待评提示词正文】
<<<
${text}
>>>
`;

const run = (prompt, outFile) => new Promise(res => {
  const child = spawn('codex', [...ARGS, '-o', outFile, '-'], { cwd: emptyDir, stdio: ['pipe', 'pipe', 'pipe'] });
  let events = '';
  child.stdout.on('data', d => { events += d; });
  child.stderr.on('data', () => {});
  child.on('close', code => res({ code, events }));
  child.stdin.end(prompt);
});

mkdirSync(join(here, JUDGING_DIR, 'model'), { recursive: true });
let next = 0;
let done = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (next < mapping.length) {
    const row = mapping[next]; next += 1;
    const outFile = join(here, JUDGING_DIR, 'model', `${row.blindId}.json`);
    if (existsSync(outFile)) { done += 1; continue; }
    const priorId = row.reusedFrom && priorBySource[row.source];
    if (priorId) {
      const prior = JSON.parse(readFileSync(join(here, REUSE_JUDGING, 'model', `${priorId}.json`), 'utf8'));
      writeFileSync(outFile, `${JSON.stringify({ ...prior, blindId: row.blindId, reusedJudgment: `${REUSE_JUDGING}/model/${priorId}.json` }, null, 2)}\n`);
      done += 1;
      continue;
    }
    const text = readFileSync(join(here, JUDGING_DIR, 'blind', `${row.blindId}.txt`), 'utf8');
    const fx = fixtures[row.fixture];
    let ok = false;
    for (let attempt = 1; attempt <= 3 && !ok; attempt += 1) {
      const tmp = `${outFile}.tmp`;
      const { code, events } = await run(judgePrompt(fx, text), tmp);
      const toolUse = /"type":"(command_execution|file_change|mcp_tool_call|web_search)"/.test(events);
      try {
        const verdict = JSON.parse(readFileSync(tmp, 'utf8'));
        const ids = verdict.items.map(i => i.id).sort().join(',');
        const want = fx.expected.map((_, i) => `e${i + 1}`).sort().join(',');
        if (code === 0 && !toolUse && ids === want) {
          writeFileSync(outFile, `${JSON.stringify({ blindId: row.blindId, fixture: row.fixture, attempt, ...verdict }, null, 2)}\n`);
          ok = true;
        }
      } catch { /* invalid output, retry */ }
    }
    done += 1;
    console.log(`${new Date().toISOString()} ${row.blindId} ${ok ? 'judged' : 'judge_failed'} [${done}/${mapping.length}]`);
  }
}));
console.log('judging finished');
