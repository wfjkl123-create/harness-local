// 小云雀（Seedance_2.5，参考生成，9:16，480p）提交。只用参考生成：用户 2026-12-22 要求锁死，不再接受 --task edit。
// 只检查、列素材和指纹，不花积分：node tools/three-swap/xyq.mjs <项目目录> <段> <秒> [--prompt-file <文件>]
// 整条片批准一次：每一段的提交包都给用户看过后，xyq.mjs <项目> --approve-film "<用户原话>" S1:12 S2:8 …
//   之后每段 xyq.mjs <项目> <段> <秒> --film；自查不合格返修一次加 --rework "<哪里不合格>"。
//   12-24 之后开的简单复刻全权（film autopilot）直接用 --film，不用再 --approve-film。
// 单独批准一段：xyq.mjs <项目> <段> <秒> --approved "<用户原话>"
// 作废：xyq.mjs <项目> <段> --void <失败目录> --ledger-check "<核对结论>" [--at <账本记录时间>]
// 提交前强制过 film bindcheck（走哪条路、逐镜配图、查残留）。上传失败且确认没建任务的自动重传，最多 3 次；
// 结果不明的不重提，xyq/<段>/submit.json 在就拒绝。
// 提示词默认 prompts/<段>.src.txt，素材写 @@名@@，名字在 work/nodes.txt（<名> <节点> <文件>）或 work/local-refs.txt（<名> <文件>）。
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { isAbsolute, join, resolve } from 'node:path';
import { filmBindCheck, filmExternalApprove, filmExternalVoid } from '../../src/services/film-service.js';
import { submitXyq, xyqFingerprint } from '../../src/services/xyq-submit-service.js';

const args = process.argv.slice(2);
const take = name => { const i = args.indexOf(name); return i === -1 ? undefined : args.splice(i, 2)[1]; };
const flag = name => { const i = args.indexOf(name); if (i === -1) return false; args.splice(i, 1); return true; };
const approved = take('--approved'); const approveFilm = take('--approve-film'); const rework = take('--rework'); const filmWide = flag('--film');
const promptFile = take('--prompt-file'); const task = take('--task') ?? 'reference';
const voidDir = take('--void'); const voidNote = take('--ledger-check'); const voidAt = take('--at');
const [project, ...rest] = args;
const fail = (message, code = 1) => { console.error(message); process.exit(code); };
if (!project) fail('用法见文件头：xyq.mjs <项目目录> <段> <秒> [--approved "<原话>" | --film]');
const root = resolve(project);
if (voidDir) {
  const at = f => readFileSync(join(root, 'xyq', voidDir, f), 'utf8');
  console.log(await filmExternalVoid(root, { segment: rest[0], cliOutput: at('submit.err'), submitRecord: at('submit.json'), ledgerCheck: voidNote, at: voidAt }));
  process.exit(0);
}
if (task !== 'reference') fail('小云雀锁死参考生成（用户 2026-12-22），--task 只能是 reference；见 docs/rules/working-preferences.md');

const files = {};
const winPath = f => f.trim().replace(/^\/([a-z])\//, (_, d) => `${d.toUpperCase()}:/`);
const lines = f => existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8').split(/\r?\n/).filter(Boolean) : [];
for (const l of lines('work/nodes.txt')) { const [name, , ...file] = l.split(' '); if (file.length) files[name] = winPath(file.join(' ')); }
for (const l of lines('work/local-refs.txt')) { const i = l.indexOf(' '); if (i > 0) files[l.slice(0, i)] = winPath(l.slice(i + 1)); }

/** Build one segment's package, print it with its fingerprint, run every check. */
async function pack(seg, dur) {
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(seg ?? '') || !(Number(dur) >= 4 && Number(dur) <= 20)) fail(`段名或秒数不对：${seg} ${dur}（4–20 秒）`);
  const media = { 图片: [], 视频: [], 音频: [] };
  const prompt = readFileSync(promptFile ? resolve(promptFile) : join(root, 'prompts', `${seg}.src.txt`), 'utf8').trim().replace(/@@([^@]+)@@/g, (_, name) => {
    if (!files[name]) fail(`缺素材 ${name}`);
    const file = isAbsolute(files[name]) ? files[name] : join(root, files[name]);
    if (!existsSync(file)) fail(`缺文件 ${file}`);
    const kind = /\.(mp3|wav)$/i.test(file) ? '音频' : /\.(mp4|mov)$/i.test(file) ? '视频' : '图片';
    if (!media[kind].includes(file)) media[kind].push(file);
    return ` @${kind}${media[kind].indexOf(file) + 1} `;
  });
  const fingerprint = await xyqFingerprint({ prompt, media, dur });
  console.log(`${seg} ${dur} 秒　图 ${media.图片.length}　视频 ${media.视频.length}　音频 ${media.音频.length}　提示词 ${prompt.length} 字　指纹 ${fingerprint.slice(0, 12)}`);
  for (const kind in media) media[kind].forEach((f, i) => console.log(`${kind}${i + 1} ${f}`));
  const check = await filmBindCheck(root, { segment: seg, images: media.图片, videos: media.视频, audios: media.音频 });
  for (const f of check.findings) console.log(`${f.level} ${f.code}：${f.message}${f.ref ? `（${f.ref}）` : ''}`);
  return { seg, dur, media, prompt, fingerprint, pass: check.pass };
}

if (approveFilm !== undefined) {
  const packs = [];
  for (const item of rest) packs.push(await pack(...item.split(':')));
  const bad = packs.filter(p => !p.pass).map(p => p.seg);
  if (!packs.length || bad.length) fail(`没有记授权：${bad.length ? `${bad.join('、')} 检查没过` : '要列出每一段，写成 S1:12'}`, 2);
  console.log(await filmExternalApprove(root, { items: Object.fromEntries(packs.map(p => [p.seg, p.fingerprint])), statement: approveFilm }));
  process.exit(0);
}

const [seg, dur] = rest;
const p = await pack(seg, dur);
if (!p.pass) fail('检查没过，没有提交。', 2);
if (existsSync(join(root, 'xyq', seg, 'submit.json'))) fail(`已有提交记录，拒绝重提：${join(root, 'xyq', seg, 'submit.json')}（返修先把旧目录改名留底）`, 2);
if (!approved?.trim() && !filmWide) { console.log('检查通过，没有提交。'); process.exit(0); }

const exe = process.env.PIPPIT_EXE ?? join(spawnSync('npm root -g', { shell: true, encoding: 'utf8' }).stdout.trim(), '@pippit-dev', 'cli', 'bin', process.platform === 'win32' ? 'pippit-tool-cli.exe' : 'pippit-tool-cli');
if (!existsSync(exe)) fail(`找不到小云雀 CLI：${exe}（可用 PIPPIT_EXE 指定）`);
const cli = {
  generate({ prompt, media, dur }) {
    const r = spawnSync(exe, ['generate-video', '--team-id', '0', '--model', 'Seedance_2.5', '--task-type', 'reference', '--resolution', '480p', '--ratio', '9:16', '--duration', String(dur),
      ...media.视频.flatMap(f => ['--video', f]), ...media.图片.flatMap(f => ['--image', f]), ...media.音频.flatMap(f => ['--audio', f]), '--prompt', prompt], { encoding: 'utf8', maxBuffer: 1e8 });
    return { status: r.status, stdout: r.stdout, stderr: `${r.stderr ?? ''}${r.error ?? ''}` };
  },
  credits() {
    const q = spawnSync(exe, ['list-run-credits', '--team-id', '0', '--limit', '30', '--format', 'json'], { encoding: 'utf8' });
    try { return JSON.parse(q.stdout.slice(q.stdout.indexOf('{'))).items; } catch { return null; }
  }
};
try {
  const r = await submitXyq(root, { segment: seg, prompt: p.prompt, media: p.media, dur, approval: filmWide ? { filmWide: true, reason: rework } : { statement: approved } }, { cli, say: text => console.log(text) });
  console.log(`${{ submitted: '已提交', unknown: '结果不明', upload_failed: '没提交' }[r.state]}　退出码 ${r.code}　${r.note ?? ''}`, (r.out ?? '').slice(-500), (r.err ?? '').slice(-600));
  process.exit(r.state === 'submitted' ? r.code ?? 0 : 1);
} catch (error) { fail(`没有提交：${error.message}`, 2); }
