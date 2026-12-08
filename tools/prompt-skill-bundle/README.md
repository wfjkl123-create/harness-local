# Harness 写提示词 Skill 完整包

这个包里是 Harness 项目写提示词用的全套 Skill，包括视频主 skill、图片 skill 和 9 个广告、视频专项 skill。视频主 skill 里还完整存档了 2026-10-27 整合的 16 份外部 skill 原文（`references/external-skills/`）。装到别的电脑上以后，写出来的提示词和在 Harness 里写的遵守同一套规则。

## 包里有什么

| 文件夹 | 管什么 |
|---|---|
| `skills/seedance2-prompt-skill/` | **视频提示词**（主体）。入口 SKILL.md 是主写法（含你的偏好与底线、镜头密度、写完自查）；`genres/` 按题材的卡片（带标准范例），`models/` 按模型的卡片，`references/` 是资料库（先看 `references/INDEX.md`）。 |
| `skills/harness-image-prompt/` | **图片和资产提示词**的规则：Harness 的资产提示词合同（P13）和人物、场景、道具、站位图模板。 |
| `skills/gpt-image-2-style-library/` | 图片提示词的**模板与风格库**（第三方开源，MIT 许可），上面那个图片 Skill 会调用它。 |
| `skills/seedance-tvc-director/` 等 9 个 | **已安装的广告和视频专项 skill**：TVC 导演（两个）、广告素材准备、千川素材研究、电商详情页、原片特效、返工简报、分镜排序、机位选择。视频 skill 的触发表（ref 51）遇到对应场景会主动调用它们。 |
| `install.sh` | 一键安装脚本（Mac / Linux）。 |
| `MANIFEST.sha256` | 每个文件的校验码，用来确认文件没缺、没坏。 |
| `skills-zip/` | 每个 Skill 各自的压缩包，用于网页版 Claude 上传。 |

## 怎么安装

**Mac 或 Linux，用 Claude Code 或 Codex：** 解压后在这个文件夹里打开终端，运行：

```bash
bash install.sh
```

它会把包里所有 Skill 复制到 `~/.claude/skills/` 和 `~/.codex/skills/`。已经装过的旧版本会先改名备份，不会被直接覆盖。装完重新打开 Claude Code 或 Codex。

**Windows：** 把 `skills/` 里的所有文件夹复制到 `C:\Users\<你的用户名>\.claude\skills\`（用 Codex 的话复制到 `.codex\skills\`）。

**网页版 Claude（claude.ai）：** 在“设置 → 功能 → Skills”里，逐个上传 `skills-zip/` 里的压缩包。

## 怎么用

直接说“用 seedance2-prompt 写一条视频提示词”或“写一张人物身份图的提示词”就行，不用记 Skill 名字也能自动触发。

## 版本与校验

- 打包时间、来源版本和每个 Skill 的文件数见 `VERSION.txt`。
- 检查文件是否完整：

```bash
shasum -a 256 -c MANIFEST.sha256
```

## 和在 Harness 里使用的区别

- **写提示词的规则完全一样**：视频 Skill 是 Harness 当前正在用的那份原样复制；Harness 里另外几份会用到的知识文件也一起放进来了（视频 Skill 的 `references/harness-knowledge/`、图片 Skill 的 `references/knowledge/`）。
- **Harness 的项目管理功能不在包里**：项目状态、审核门、自动检查工具、LibTV 提交都属于 Harness 程序本身，只靠 Skill 带不走。在别的电脑上，Skill 负责把提示词写好，生成和提交由你自己在平台上操作。
- 个别文件里的链接指向 Harness 项目里的样片或记录，在别的电脑上打不开，这是正常的，不影响写法。
- Harness 里的 Skill 更新以后，在 Harness 里重新运行 `bash tools/prompt-skill-bundle/build.sh` 重新打包，再装一遍，两边就又一致了。
