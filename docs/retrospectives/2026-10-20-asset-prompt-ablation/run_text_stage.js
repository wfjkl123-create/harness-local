// 第 3 步：文本阶段执行。每个 pack 跑 samplesPerCell 次，每次是全新、ephemeral、只读沙箱的 codex exec。
// 审计 JSON 事件：出现任何命令执行、文件改动、MCP/网页工具调用即判 invalid 并重跑（最多 maxAttempts 次）。
// 已有 valid 输出的样本跳过，支持中断后续跑。用法：node run_text_stage.js <emptyDir> [concurrency]
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const emptyDir = process.argv[2];
const concurrency = Number(process.argv[3] || 4);
if (!emptyDir) throw new Error('usage: node run_text_stage.js <emptyDir> [concurrency]');

const MODEL = 'gpt-6-sol';
const ARGS = ['exec', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-C', emptyDir,
  '-m', MODEL, '--disable', 'hooks', '--disable', 'skill_search', '--enable', 'skip_host_skill_discovery',
  '--disable', 'chronicle', '--color', 'never', '--json'];
const FORBIDDEN_ITEMS = new Set(['command_execution', 'file_change', 'mcp_tool_call', 'web_search']);
const maxAttempts = 3;
const sha = text => createHash('sha256').update(text).digest('hex');

const PACK_DIR = process.env.PACK_DIR || 'packs';
const RUNS_DIR = process.env.RUNS_DIR || 'runs';
const REUSE_DIR = process.env.REUSE_DIR || null;
const index = JSON.parse(readFileSync(join(here, PACK_DIR, 'pack-index.json'), 'utf8'));
const jobs = [];
for (const pack of index.packs.filter(p => !p.skipped)) {
  for (let k = 1; k <= index.samplesPerCell; k += 1) jobs.push({ pack, k });
}

const runOnce = (prompt, outFile, eventsFile) => new Promise(resolvePromise => {
  const child = spawn('codex', [...ARGS, '-o', outFile, '-'], { cwd: emptyDir, stdio: ['pipe', 'pipe', 'pipe'] });
  let events = '';
  let stderr = '';
  child.stdout.on('data', d => { events += d; });
  child.stderr.on('data', d => { stderr += d; });
  child.on('close', code => {
    writeFileSync(eventsFile, events);
    resolvePromise({ code, stderrTail: stderr.slice(-500) });
  });
  child.stdin.end(prompt);
});

const audit = eventsText => {
  const itemTypes = {};
  let usage = null;
  for (const line of eventsText.split('\n')) {
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.type === 'item.completed' && e.item) itemTypes[e.item.type] = (itemTypes[e.item.type] || 0) + 1;
    if (e.type === 'turn.completed') usage = e.usage;
  }
  const forbidden = Object.keys(itemTypes).filter(t => FORBIDDEN_ITEMS.has(t));
  return { itemTypes, usage, forbidden };
};

const results = [];
const runJob = async ({ pack, k }) => {
  const dir = join(here, RUNS_DIR, pack.fixture, pack.variant);
  mkdirSync(dir, { recursive: true });
  const recordFile = join(dir, `r${k}.json`);
  if (existsSync(recordFile)) {
    const prior = JSON.parse(readFileSync(recordFile, 'utf8'));
    if (prior.status === 'valid') { results.push(prior); return; }
  }
  const reuseFile = REUSE_DIR && join(here, REUSE_DIR, pack.fixture, pack.variant, `r${k}.json`);
  if (reuseFile && existsSync(reuseFile)) {
    const prior = JSON.parse(readFileSync(reuseFile, 'utf8'));
    if (prior.status === 'valid' && prior.packSha256 === pack.sha256) {
      const record = { ...prior, reusedFrom: `${REUSE_DIR}/${pack.fixture}/${pack.variant}/r${k}.json` };
      writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`);
      results.push(record);
      console.log(`${pack.fixture} ${pack.variant} r${k} reused`);
      return;
    }
  }
  const prompt = readFileSync(join(here, pack.file), 'utf8');
  if (sha(prompt) !== pack.sha256) throw new Error(`pack changed since index: ${pack.file}`);
  const attempts = [];
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const outFile = join(dir, `r${k}.a${attempt}.txt`);
    const eventsFile = join(dir, `r${k}.a${attempt}.events.jsonl`);
    const started = new Date().toISOString();
    const { code, stderrTail } = await runOnce(prompt, outFile, eventsFile);
    const a = audit(readFileSync(eventsFile, 'utf8'));
    const output = existsSync(outFile) ? readFileSync(outFile, 'utf8') : '';
    const status = code !== 0 ? 'exec_error' : a.forbidden.length ? 'invalid_tool_use' : output.trim() ? 'valid' : 'empty_output';
    attempts.push({ attempt, started, exitCode: code, status, itemTypes: a.itemTypes, usage: a.usage, outputSha256: output ? sha(output) : null, stderrTail: status === 'exec_error' ? stderrTail : undefined });
    if (status === 'valid') break;
  }
  const final = attempts.at(-1);
  const record = { fixture: pack.fixture, variant: pack.variant, sample: k, packSha256: pack.sha256, model: MODEL, status: final.status,
    outputFile: final.status === 'valid' ? `${RUNS_DIR}/${pack.fixture}/${pack.variant}/r${k}.a${final.attempt}.txt` : null, attempts };
  writeFileSync(recordFile, `${JSON.stringify(record, null, 2)}\n`);
  results.push(record);
  console.log(`${new Date().toISOString()} ${pack.fixture} ${pack.variant} r${k} ${record.status} (attempts ${attempts.length}) [${results.length}/${jobs.length}]`);
};

let next = 0;
await Promise.all(Array.from({ length: concurrency }, async () => {
  while (next < jobs.length) { const job = jobs[next]; next += 1; await runJob(job); }
}));
const summary = results.reduce((acc, r) => { acc[r.status] = (acc[r.status] || 0) + 1; return acc; }, {});
writeFileSync(join(here, RUNS_DIR, 'text-stage-summary.json'), `${JSON.stringify({ model: MODEL, args: ARGS.filter(a => a !== emptyDir), total: jobs.length, summary, finishedAt: new Date().toISOString() }, null, 2)}\n`);
console.log('summary', summary);
