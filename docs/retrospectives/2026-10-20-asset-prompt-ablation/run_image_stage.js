// 第 4 步：按 image-stage-plan.json 逐条调用 Codex 内置 image_gen，每条 1 张，不重试、不换路由。
// 用法：node run_image_stage.js <no...>   （不给编号 = 全部未完成项，串行执行）
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, copyFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const PLAN = process.env.PLAN || 'image-stage-plan.json';
const OUT = process.env.OUT || 'images';
const INPUTS = process.env.INPUTS ? JSON.parse(process.env.INPUTS) : {};
const plan = JSON.parse(readFileSync(join(here, PLAN), 'utf8'));
const want = process.argv.slice(2);
const genRoot = join(homedir(), '.codex', 'generated_images');
const sha = buf => createHash('sha256').update(buf).digest('hex');

const listImages = () => {
  const out = new Map();
  if (!existsSync(genRoot)) return out;
  for (const d of readdirSync(genRoot)) {
    const dir = join(genRoot, d);
    if (!statSync(dir).isDirectory()) continue;
    for (const f of readdirSync(dir)) if (/\.(png|jpe?g|webp)$/i.test(f) && !f.startsWith('._')) out.set(join(dir, f), statSync(join(dir, f)).mtimeMs);
  }
  return out;
};

const instruction = (prompt, inputs = []) => `${inputs.length ? `本条消息附带了 ${inputs.length} 张图片，按顺序分别就是提示词里的 ${inputs.join('、')}。调用 image_gen 时必须把附带的图片作为参考输入一起传入。\n` : ''}调用内置 image_gen 工具生成 1 张图片。下面 <<< >>> 之间是提示词正文，必须逐字作为 image_gen 的 prompt 传入，不得改写、翻译、增删或补充任何内容，不得追加风格词。
只调用一次 image_gen。如果调用失败或被安全审核拦截，不要重试，不要改写提示词，不要改用其他工具或脚本，直接用一句话报告原因。
不要读取或修改任何文件，不要执行其他命令。生成完成后只回复“done”。

<<<
${prompt}
>>>`;

const runOne = item => new Promise(res => {
  const empty = join(here, 'images', 'work');
  const imageArgs = (item.inputs || []).flatMap(name => ['-i', join(here, INPUTS[name])]);
  const args = ['exec', '--ignore-rules', '--skip-git-repo-check', '-s', 'read-only', '-C', empty,
    '-m', 'gpt-6-sol', '--disable', 'hooks', '--color', 'never', '--json', ...imageArgs, '-o', join(here, OUT, 'logs', `${keyOf(item)}.last.txt`), '-'];
  const child = spawn('codex', args, { cwd: empty, stdio: ['pipe', 'pipe', 'pipe'] });
  let events = ''; let stderr = '';
  child.stdout.on('data', d => { events += d; });
  child.stderr.on('data', d => { stderr += d; });
  child.on('close', code => res({ code, events, stderrTail: stderr.slice(-800) }));
  child.stdin.end(instruction(item.prompt, item.inputs || []));
});

const keyOf = item => (typeof item.no === 'number' ? String(item.no).padStart(2, '0') : String(item.no));
const resultsFile = join(here, OUT, 'image-results.json');
const results = existsSync(resultsFile) ? JSON.parse(readFileSync(resultsFile, 'utf8')) : {};
for (const item of plan.items.filter(i => want.length === 0 || want.includes(keyOf(i)) || want.includes(String(i.no)))) {
  const key = keyOf(item);
  for (const name of item.inputs || []) if (!INPUTS[name] || !existsSync(join(here, INPUTS[name]))) throw new Error(`input ${name} not bound for ${key}`);
  if (results[key]) { console.log(`${key} already attempted (${results[key].status}); no retry`); continue; }
  if (sha(Buffer.from(item.prompt)) !== item.promptSha256) throw new Error(`prompt fingerprint mismatch for ${key}`);
  const before = listImages();
  const started = new Date().toISOString();
  const { code, events, stderrTail } = await runOne(item);
  writeFileSync(join(here, OUT, 'logs', `${key}.events.jsonl`), events);
  const after = listImages();
  const fresh = [...after.keys()].filter(p => !before.has(p));
  const itemTypes = {};
  const imageCalls = [];
  for (const line of events.split('\n')) {
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (e.type === 'item.completed' && e.item) {
      itemTypes[e.item.type] = (itemTypes[e.item.type] || 0) + 1;
      if (/image/i.test(e.item.type)) imageCalls.push(e.item);
    }
  }
  const threadId = (events.match(/"thread_id":"([0-9a-f-]+)"/) || [])[1] || null;
  const sessionsRoot = join(homedir(), '.codex', 'sessions');
  let rollout = null;
  if (threadId) {
    const walk = dir => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p); else if (f.includes(threadId) && f.endsWith('.jsonl')) rollout = p; } };
    walk(sessionsRoot);
  }
  const promptsSent = [];
  if (rollout) {
    for (const line of readFileSync(rollout, 'utf8').split('\n')) {
      let e; try { e = JSON.parse(line); } catch { continue; }
      const it = e.payload?.item;
      if (e.payload?.type === 'item_completed' && it?.kind === 'image_gen.generation') promptsSent.push(it.revisedPrompt ?? null);
    }
  }
  const sentNonNull = promptsSent.filter(x => typeof x === 'string');
  const verbatim = sentNonNull.length === 1 ? sentNonNull[0].trim() === item.prompt.trim() : null;
  let status = 'failed';
  let file = null;
  if (fresh.length === 1) {
    file = join(OUT, 'raw', `${key}${fresh[0].match(/\.\w+$/)[0]}`);
    copyFileSync(fresh[0], join(here, file));
    status = 'generated';
  } else if (fresh.length > 1) status = 'multiple_outputs';
  results[key] = { no: item.no, fixture: item.fixture, variant: item.variant, sample: item.sample, promptSha256: item.promptSha256, started, exitCode: code, status,
    file, fileSha256: file ? sha(readFileSync(join(here, file))) : null, sourcePath: fresh, rollout, imageToolCallsInRollout: promptsSent.length, promptVerbatim: verbatim,
    itemTypes, inputBindings: (item.inputs || []).map(name => ({ name, file: INPUTS[name], sha256: sha(readFileSync(join(here, INPUTS[name]))) })),
    lastMessage: existsSync(join(here, OUT, 'logs', `${key}.last.txt`)) ? readFileSync(join(here, OUT, 'logs', `${key}.last.txt`), 'utf8').trim().slice(0, 300) : null,
    stderrTail: status === 'generated' ? undefined : stderrTail };
  writeFileSync(resultsFile, `${JSON.stringify(results, null, 2)}\n`);
  console.log(`${new Date().toISOString()} ${key} ${item.fixture || item.role} ${item.variant || ''} r${item.sample || ''} ${status} rolloutImageCalls=${promptsSent.length} verbatim=${verbatim}`);
}
