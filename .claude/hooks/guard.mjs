#!/usr/bin/env node
// PreToolUse hook：把只靠文字约束、或 settings.json 通配容易绕过的硬规则做成机器检查。
// 只管撤不回的事：付费提交（ask）、读或打印密钥（deny）、删项目里的证据（ask）、
// 手改项目状态/批准/账本和 hook 配置（deny）、改规则治理测试与迁移登记（ask）。
// 能写成别的样子绕过的（变量拼命令、写进脚本再跑）这里拦不全；代码里的授权指纹门才是最后一道。
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
const FILE_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

/** Drop quotes, backticks and carets so `"generate-libtv-video"` or `--li''ve` read as written (Windows path backslashes are kept). */
export function normalizeCommand(command) {
  return String(command ?? '').replace(/["'`^]/g, '').replace(/\s+/g, ' ');
}

const normPath = path => String(path ?? '').split('\\').join('/').toLowerCase();
const PROJECT_DIR = /(^|[/\s=(,])(projects|harness-projects-live)\//i;

const PAID_SUBCOMMAND = /\b(generate-libtv-video|generate-video|batch-run|external-audit|independent-external-audit|run-third-party-prompt-audit)\b/;
const RUNS_CODE = /\b(node|harness|npx|npm|bun|deno)\b/;
const LIBTV_RUN = /\blibtv(\.cmd|\.exe)?\b[^;&|]*\bnode\b[^;&|]*--run\b/;

const SECRET_FILE = /(^|[\s=/\\(:,[{<>])\.env(?!\.(example|sample|template)\b)[*?]*(\.[\w*?-]+)*(?=$|[\s;|&)>,\]}])/;
const SECRET_STORE = /\bcredentials\.json\b|\.codex[/\\]auth\.json|[/\\]\.ssh[/\\]|[/\\]\.aws[/\\]/i;
const ENV_DUMP = new RegExp([
  String.raw`(^|[;&|(]\s*)(env|printenv|set|export -p|declare -x|declare -p)\s*($|[;&|)>])`,
  String.raw`\bprintenv\b`,
  String.raw`process\.env\b(?!\s*\.\s*[A-Za-z_])(?!\s*\[)`,
  String.raw`\b(Get-ChildItem|gci|dir|ls|Get-Item|gi)\s+env:`,
  String.raw`\[(System\.)?Environment\]::GetEnvironmentVariables`,
  String.raw`os\.environ\b(?!\s*(\.get\b|\[))`
].join('|'), 'i');

const DELETE_VERB = /(^|[;&|(]\s*|\s)(rm|rmdir|rd|del|erase|unlink|shred|Remove-Item|ri|git clean)\s|\b(rmSync|unlinkSync|rmdirSync|fs\.rm|fs\.unlink|shutil\.rmtree|os\.remove)\b/i;

const STATE_FILE = /(^|\/)project-state\.json$|\/reviews\/|(^|\/)film\/(ledger\.json|log\.jsonl)$|(^|\/)runs\/[^/]+\.json$/;
const STATE_WRITE_SHELL = /(project-state\.json|[/\\]reviews[/\\]|film[/\\]ledger\.json|film[/\\]log\.jsonl)/i;
const WRITE_VERB = /((^|[^0-9&=>-])>{1,2}\s*[^&\s>]|\bsed\s+-i\b|\|\s*tee\b|\bSet-Content\b|\bAdd-Content\b|\bOut-File\b|\bwriteFile|\bappendFile|(^|[;&|]\s*)(cp|mv)\s|\bCopy-Item\b|\bMove-Item\b)/i;

const HOOK_CONFIG = /(^|\/)\.claude\/(settings(\.local)?\.json|hooks\/)/;
const GOVERNANCE = /(^|\/)(tests\/rule-governance\.test\.js|tests\/rule-consistency\.test\.js|docs\/rules\/migration\.json)$/;

const deny = reason => ({ decision: 'deny', reason });
const ask = reason => ({ decision: 'ask', reason });

/** Pure decision for one tool call; null means "no opinion" (normal permissions apply). */
export function decide({ tool_name: tool, tool_input: input = {} } = {}) {
  if (SHELL_TOOLS.has(tool)) {
    const raw = String(input.command ?? '');
    const cmd = normalizeCommand(raw);
    if (SECRET_FILE.test(cmd) || SECRET_STORE.test(cmd)) return deny('命令会读到密钥文件（.env、credentials.json、auth.json、~/.ssh、~/.aws）。密钥不进对话；要用请让程序自己读取。');
    if (ENV_DUMP.test(cmd)) return deny('命令会打印整份环境变量（可能含密钥）。只读需要的那一个变量名，或让程序自己读取。');
    if ((RUNS_CODE.test(cmd) && PAID_SUBCOMMAND.test(cmd) && /--live\b/.test(cmd)) || LIBTV_RUN.test(cmd)) {
      return ask('付费或调用外部模型的提交（--live / libtv node --run）。需要用户本人确认：完整生成包已在对话里展示、这一次授权只提交一次。');
    }
    if (DELETE_VERB.test(cmd) && (PROJECT_DIR.test(normPath(cmd)) || /project-state|[/\\]reviews[/\\]|[/\\]runs[/\\]|[/\\]film[/\\]/i.test(cmd))) {
      return ask('要删除项目目录里的文件。失败产物和运行记录要保留作证据；确认这不是证据再删。');
    }
    if (STATE_WRITE_SHELL.test(cmd) && WRITE_VERB.test(cmd)) return deny('不能直接写项目状态、批准记录或 film 账本，要经 Harness CLI（register-artifact、film approve 等）。');
    if (/\.claude[/\\](settings(\.local)?\.json|hooks[/\\])/i.test(cmd) && (WRITE_VERB.test(cmd) || DELETE_VERB.test(cmd))) return deny('不能用命令改 .claude 下的设置或 hook：这些是拦截机制本身，改动请用户自己做。');
    return null;
  }
  if (FILE_TOOLS.has(tool)) {
    const path = normPath(input.file_path ?? input.notebook_path);
    if (!path) return null;
    if (HOOK_CONFIG.test(path)) return deny('不能改 .claude 下的设置或 hook：这些是拦截机制本身，改动请用户自己做。');
    if ((/(^|\/)\.env(\.[\w-]+)*$/.test(path) && !/\.env\.(example|sample|template)$/.test(path)) || SECRET_STORE.test(path)) return deny('不能读写密钥文件。');
    if (STATE_FILE.test(path) && (PROJECT_DIR.test(path) || /project-state\.json$/.test(path))) return deny('不能手改项目状态、批准记录、运行记录或 film 账本，要经 Harness CLI 写入。');
    if (GOVERNANCE.test(path)) return ask('这是规则治理测试或迁移登记。改动会放过规则删改，需要用户确认这次改动已获授权。');
    return null;
  }
  return null;
}

function main() {
  let input = {};
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }
  const verdict = decide(input);
  if (!verdict) process.exit(0);
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: verdict.decision, permissionDecisionReason: verdict.reason }
  }));
  process.exit(0);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main();
