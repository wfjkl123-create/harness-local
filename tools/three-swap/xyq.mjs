// 用法：node tools/three-swap/xyq.mjs <项目目录> <段> <秒> [--prompt-file <文件>] [--task reference] [--approved "<用户原话>"]
// 只用参考生成：用户 2026-12-22 要求锁死，不再接受 --task edit。
// 小云雀（Seedance_2.5，参考生成，9:16，480p）提交一段。不带 --approved 只检查、列素材，不花积分。
// 作废：xyq.mjs <项目> <段> --void <失败目录> --ledger-check "<核对结论>" [--at <账本记录时间>]
// 提交前强制过 film bindcheck（没绑原片、原片被拒的段缺镜头图）；每段只提交一次，xyq/<段>/submit.json 在就拒绝。
// 提示词默认 prompts/<段>.src.txt，素材写 @@名@@，名字在 work/nodes.txt（<名> <节点> <文件>）或 work/local-refs.txt（<名> <文件>）。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { isAbsolute, join, resolve } from 'node:path';
import { filmBindCheck, filmExternalSubmit, filmExternalVoid } from '../../src/services/film-service.js';

const args = process.argv.slice(2);
const take = name => { const i = args.indexOf(name); return i === -1 ? undefined : args.splice(i, 2)[1]; };
const approved = take('--approved'); const promptFile = take('--prompt-file'); const task = take('--task') ?? 'reference';
const voidDir = take('--void'); const voidNote = take('--ledger-check'); const voidAt = take('--at');
const [project, seg, dur] = args;
if (voidDir) {
  const at = f => readFileSync(join(resolve(project), 'xyq', voidDir, f), 'utf8');
  console.log(await filmExternalVoid(resolve(project), { segment: seg, cliOutput: at('submit.err'), submitRecord: at('submit.json'), ledgerCheck: voidNote, at: voidAt }));
  process.exit(0);
}
const fail = (message, code = 1) => { console.error(message); process.exit(code); };
if (!project || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(seg ?? '') || !(Number(dur) >= 4 && Number(dur) <= 20)) fail('用法：xyq.mjs <项目目录> <段> <4–20 秒> [--prompt-file <文件>] [--approved "<用户原话>"]');
if (task !== 'reference') fail('小云雀锁死参考生成（用户 2026-12-22），--task 只能是 reference；见 docs/rules/working-preferences.md');
const root = resolve(project);

const files = {};
const winPath = f => f.trim().replace(/^\/([a-z])\//, (_, d) => `${d.toUpperCase()}:/`);
const lines = f => existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8').split(/\r?\n/).filter(Boolean) : [];
for (const l of lines('work/nodes.txt')) { const [name, , ...file] = l.split(' '); if (file.length) files[name] = winPath(file.join(' ')); }
for (const l of lines('work/local-refs.txt')) { const i = l.indexOf(' '); if (i > 0) files[l.slice(0, i)] = winPath(l.slice(i + 1)); }

const media = { 图片: [], 视频: [], 音频: [] };
const prompt = readFileSync(promptFile ? resolve(promptFile) : join(root, 'prompts', `${seg}.src.txt`), 'utf8').trim().replace(/@@([^@]+)@@/g, (_, name) => {
  if (!files[name]) fail(`缺素材 ${name}`);
  const file = isAbsolute(files[name]) ? files[name] : join(root, files[name]);
  if (!existsSync(file)) fail(`缺文件 ${file}`);
  const kind = /\.(mp3|wav)$/i.test(file) ? '音频' : /\.(mp4|mov)$/i.test(file) ? '视频' : '图片';
  if (!media[kind].includes(file)) media[kind].push(file);
  return ` @${kind}${media[kind].indexOf(file) + 1} `;
});
console.log(`${seg} ${dur} 秒　图 ${media.图片.length}　视频 ${media.视频.length}　音频 ${media.音频.length}　提示词 ${prompt.length} 字`);
for (const kind in media) media[kind].forEach((f, i) => console.log(`${kind}${i + 1} ${f}`));

const check = await filmBindCheck(root, { segment: seg, images: media.图片, videos: media.视频 });
for (const f of check.findings) console.log(`${f.level} ${f.code}：${f.message}${f.ref ? `（${f.ref}）` : ''}`);
if (!check.pass) fail('检查没过，没有提交。', 2);
const dir = join(root, 'xyq', seg); const record = join(dir, 'submit.json');
if (existsSync(record)) fail(`已有提交记录，拒绝重提：${record}`, 2);
if (!approved?.trim()) { console.log('检查通过，没有提交。取得用户授权后加 --approved "<用户原话>"。'); process.exit(0); }

const exe = process.env.PIPPIT_EXE ?? join(spawnSync('npm root -g', { shell: true, encoding: 'utf8' }).stdout.trim(), '@pippit-dev', 'cli', 'bin', process.platform === 'win32' ? 'pippit-tool-cli.exe' : 'pippit-tool-cli');
if (!existsSync(exe)) fail(`找不到小云雀 CLI：${exe}（可用 PIPPIT_EXE 指定）`);
// 起点之后的生成任务号；查不到返回 null（按没核对处理）。
function newRuns(since) {
  const q = spawnSync(exe, ['list-run-credits', '--team-id', '0', '--limit', '10', '--format', 'json'], { encoding: 'utf8' });
  try { return JSON.parse(q.stdout.slice(q.stdout.indexOf('{'))).items.filter(x => Date.parse(x.createdAt) >= since.getTime() - 5000).map(x => x.runId); } catch { return null; }
}
// 记进 film 账本，和 LibTV 的提交算同一个额度（全权上限、返修额度）；额度用完就不提交。
try { await filmExternalSubmit(root, { tool: 'xyq', segment: seg, statement: approved }); } catch (error) { fail(`没有提交：${error.message}`, 2); }
mkdirSync(dir, { recursive: true });
writeFileSync(record, JSON.stringify({ status: 'SUBMITTING', at: new Date().toISOString() }), { flag: 'wx' });
writeFileSync(join(dir, '提示词.txt'), prompt);
writeFileSync(join(dir, '素材.json'), JSON.stringify({ dur: Number(dur), approved: approved.trim(), ...media }, null, 1));
const started = new Date();
const r = spawnSync(exe, ['generate-video', '--team-id', '0', '--model', 'Seedance_2.5', '--task-type', task, '--resolution', '480p',
  ...(task === 'edit' ? [] : ['--ratio', '9:16', '--duration', dur]), // 编辑的时长、画幅跟随输入片段，传了会被平台退回
  ...media.视频.flatMap(f => ['--video', f]), ...media.图片.flatMap(f => ['--image', f]), ...media.音频.flatMap(f => ['--audio', f]), '--prompt', prompt], { encoding: 'utf8', maxBuffer: 1e8 });
writeFileSync(record, r.stdout?.trim() ? r.stdout : JSON.stringify({ status: 'UNKNOWN', at: new Date().toISOString() }));
writeFileSync(join(dir, 'submit.err'), `${r.stderr ?? ''}${r.error ?? ''}`);
// 上传失败、命令行明说未提交时：流水里这段时间没有新任务就把这次记录作废，不占额度；有新任务则保留，人工核对后用 --void。
const said = `${r.stderr ?? ''}`;
if (!r.stdout?.trim() && said.includes('未提交生成')) {
  const fresh = newRuns(started);
  if (fresh?.length === 0) {
    await filmExternalVoid(root, { segment: seg, cliOutput: said, submitRecord: readFileSync(record, 'utf8'), ledgerCheck: `${started.toISOString()} 之后流水没有新任务` });
    console.log('未建任务，这次不占提交额度。');
  } else console.log(`流水核对没通过（${fresh ? fresh.join('、') : '查不到流水'}），额度暂不退；确认都不是本次的任务后用 --void。`);
}
console.log(`退出码 ${r.status}`, (r.stdout ?? '').slice(-500), (r.stderr ?? '').slice(-600));
process.exit(r.status ?? 1);
