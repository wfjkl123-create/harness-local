# Harness 迁移包

把整套视频制作环境搬到另一台 Windows 电脑：仓库（代码、规则、知识库）、素材库（产品图、人物、背景）、项目数据、Skill、Codex/Claude 的规则和记忆、LibTV CLI。

## 旧电脑：打包

```powershell
powershell -ExecutionPolicy Bypass -File scripts\migration\pack.ps1
```

- 默认输出到 `D:\harness-迁移包\harness-migration-<时间>\`；`-OutRoot <目录>` 换位置。
- 只搬环境、不搬项目数据：加 `-SkipData`（项目数据约 13 GB）。
- 发现疑似密钥会停下来，不出包。

## 新电脑：安装

把整个 `harness-migration-<时间>` 文件夹拷过去，在里面运行：

```powershell
powershell -ExecutionPolicy Bypass -File install.ps1
```

- 默认装到 `%USERPROFILE%\harness-local`；`-RepoDir <目录>` 换位置。
- 会用 winget 装和旧电脑同版本的 Node、FFmpeg、Python；已经装了就跳过（`-SkipPrereqs` 完全不装）。
- 已有的配置不会被覆盖：同名文件先备份成 `*.bak-时间`，Skill 和记忆只补缺的。
- 最后打印自检结果和需要手动做的事。

## 包里有什么

| 文件 | 内容 |
|---|---|
| `repo-core.zip` | 仓库：src、docs/rules、knowledge、templates、library（产品图、人物、背景）、tests、tools 源码 |
| `repo-data.zip` | projects、outputs、交付打包文件夹 |
| `inbox-dnd.zip` | 旧电脑 VMware 拖拽收件箱里的原片、产品图等（装到仓库的 `_收件箱备份`） |
| `home-config.zip` | `~/.codex`（AGENTS.md、Skill、规则、记忆、去掉密钥的 config.toml）、`~/.agents`、Agent 自动化中台程序、Claude 设置/记忆/Skill 链接、libtv.exe |
| `manifest.json` | 旧电脑的软件版本、每个包的校验值、没有打包的东西 |

## 不在包里的（新电脑重新做）

- 登录：`libtv login`、`codex login`、Claude 桌面版登录和连接器。
- 密钥：config.toml 里标着 `<请填写>` 的、仓库 `.env.example` 列的。
- Mac 专用运行时 `tools/vendor`；`tools/*/.venv` 由安装脚本按 `requirements.lock.txt` 重建。

## “做出来效果一样”指什么

迁过去以后，规则、默认设置（Wan 3.0 Prime、480P、声音开）、提示词 Skill、素材库、LibTV CLI 版本和账号都和旧电脑一致，同样的输入会走同样的流程、交给同样的模型。视频模型本身每次生成都有随机性，同一个节点在哪台电脑上重跑，画面都不会逐帧相同。

