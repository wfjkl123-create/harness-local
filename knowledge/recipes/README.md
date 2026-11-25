# 配方库（v0）

配方 = 一类已做过的视频的可复用默认值：路线、参数、资产范围、Gate 0 问题的建议答案、每次必问的差异项和已知坑。

## 怎么用

- `intake-video --project <p>` 会自动按「品类 × 路线 × 钩子」匹配配方，写出 `brief/recipe-prefill-v1.json`：
  - `proposedAnswers`：配方/偏好已覆盖的 Gate 0 问题，用户可一次确认或修改；
  - `diffQuestions`：配方没覆盖、需求原文也没回答的问题——只问这些。
- 预填只是建议，`authority` 固定为 `advisory_until_user_confirms`。它不改 director interview 的状态，不跳过任何审核门，不授权付费提交，也不能提高 480p 默认分辨率。
- `recipe match --request "<需求>"` 只匹配、不写文件，可用于试查。

## 怎么沉淀

项目有 Gate 5 人审通过的成片后：

```bash
node src/cli.js recipe promote --project projects/<p> --recipe-id <id> --input <项目内的 draft.json 相对路径>
```

命令会核对项目内存在 `quality_review` + `actor: human` + `decision: approved` 的审核记录，并把这些审核 ID 写进 `provenance.gate5ReviewIds`，状态为 `gate5_verified`。没有 Gate 5 通过证据会拒绝。

## 现有卡片

| 文件 | 路线 | 状态 |
|---|---|---|
| `underwear-koc-remake.json` | KOC 换脸复刻 | backfilled_unverified |
| `underwear-depth-remake.json` | 深度视频复刻 | backfilled_unverified |
| `shapewear-original-talking-head.json` | 原创口播 | backfilled_unverified |

三张都是从历史项目回填的，来源项目尚无 Gate 5 通过证据，因此标为未验证。
