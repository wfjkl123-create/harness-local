# 新同事上手：在自己电脑上装一套一样的 Harness

目标：两个人用同一套规则、同一套 Skill、同一套代码做复刻和原创视频；账号和积分各用各的。

**一句话原则**：共用的东西只在这个 Git 仓库里有一份，大家 `git pull` 同步；账号、密钥、项目文件不进仓库。

| 东西 | 在哪 | 怎么同步 |
|---|---|---|
| 规则、经验、代码、模板、knowledge | 本仓库 | `git pull` / 提交推送 |
| Skill（seedance2-prompt、cinematography 等） | 本仓库 `.agents/skills/` | 第 5 步挂一次，之后跟着 `git pull` |
| 原片三换批处理脚本 | 本仓库 `tools/three-swap/`（用法见其 README） | 同上 |
| 用户协作偏好（汇报、审包、返修、审图） | `docs/rules/working-preferences.md` | 同上 |
| 账号登录（LibTV、Higgsfield、GitHub） | 各自电脑 | 各自登录，**不拷贝别人的** |
| 共享素材（产品卡、模特人物板、批次共享资产） | 共享网盘目录 | 第 6 步 |
| 自己的视频项目 `projects/` | 各自电脑 | 不同步 |

## 1. 装软件（Windows）

在 PowerShell 里：

```powershell
winget install Git.Git OpenJS.NodeJS.LTS Gyan.FFmpeg astral-sh.uv
```

再装 Claude 桌面应用（Code 页）；用 Codex 的话也装上。

## 2. 拿仓库

管理员先在 GitHub 把你加为仓库协作者，然后：

```powershell
git clone https://github.com/wfjkl123-create/harness-local.git C:\Users\$env:USERNAME\harness-local
```

在 Claude 桌面应用里把这个文件夹作为工作目录打开。

## 3. 装视频平台 CLI 并登录自己的账号

- LibTV：按 `.agents/skills/libtv-cli/scripts/install.md` 安装，然后 `libtv login web`。
- Higgsfield：在 Git Bash 里 `curl -fsSL https://raw.githubusercontent.com/higgsfield-ai/cli/main/install.sh | sh`，然后 `higgsfield auth login`。

积分要共用的话，用平台的团队/子账号功能；不要把别人的登录文件、`.env` 拷过来。

## 4. 转写环境（拆原片台词要用）

```powershell
uv venv --python 3.12 tools\asr-whisper\.venv
```

```powershell
uv pip install --python tools\asr-whisper\.venv\Scripts\python.exe -r tools\asr-whisper\requirements.lock.txt
```

第一次转写会下载约 500 MB 模型。细节见 `tools/asr-whisper/README.md`。虚拟环境不能从别的电脑拷过来，必须本机重建。

## 5. 挂上 Skill

```powershell
powershell -ExecutionPolicy Bypass -File tools\setup\link-skills.ps1
```

它把 `.agents/skills/` 里每个 Skill 用目录联接挂到 `~/.claude/skills` 和 `~/.codex/skills`。已有同名文件夹会先移到 `_archive`，不删除。以后改 Skill 就改仓库里那份，提交推送，对方 `git pull` 即同步。

第三方 Skill（higgsfield-*、arkcli-* 等）按各自官方说明另装，不在仓库里。

## 6. 共享素材

产品卡、模特人物板、`projects/_共享资产-*` 这类要两边一样的素材，放在团队共享网盘的同一个目录，各自电脑同步到本地后，复制或链接进自己的 `projects/` 下用。项目本身各做各的。

## 7. 检查

```powershell
powershell -ExecutionPolicy Bypass -File tools\setup\check-env.ps1
```

```powershell
npm run verify
```

两项都过，再走一条最简单的复刻：建项目、准备好 LibTV 画布，**先不提交生成**，能走通就说明环境一致。

## 以后怎么保持一致

- 每天开工前 `git pull`。
- 老文档里 `/Volumes/…`、`/Users/wangfan/…` 的路径打不开是正常的，对照表见 [复盘记录说明](retrospectives/README.md)。
- 用户（你们主管）的新纠正、新经验，写进 `docs/rules/production-lessons.md` 或 `docs/rules/lessons/` 里对应的那一页（改那句话，不在末尾追加）、`docs/rules/quick-intake.md` 默认设置或 `docs/rules/working-preferences.md`，提交推送；不要只写进自己的 Claude 记忆，那里别人看不到。
- 改 Skill、规则、代码都走 Git；同时改同一个文件时先拉再改。
- 付费授权、审核门这些底线见根目录 `CLAUDE.md`，两边一样。
