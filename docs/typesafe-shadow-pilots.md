# TypeSafe shadow pilots

The TypeSafe integration is deliberately observation-only. It supplies narrow semantic judgments over text and structured state; it never performs publication, Gate transitions, skill execution, paid generation, or external writes.

## Commands

Preview a request without spending API tokens:

```sh
node src/cli.js typesafe-shadow --mode material --input examples/typesafe-shadow/material.json
node src/cli.js typesafe-shadow --mode material --input examples/typesafe-shadow/material-duplicate.json
node src/cli.js typesafe-shadow --mode harness-preflight --input examples/typesafe-shadow/harness-preflight.json
node src/cli.js typesafe-shadow --mode harness-preflight --input examples/typesafe-shadow/harness-preflight-fail.json
node src/cli.js typesafe-shadow --mode skill-route --input examples/typesafe-shadow/skill-route.json
node src/cli.js typesafe-shadow --mode skill-route --input examples/typesafe-shadow/skill-route-none.json
```

Run a live shadow judgment and persist a local report:

```sh
node --env-file=.env.local src/cli.js typesafe-shadow \
  --mode material \
  --input examples/typesafe-shadow/material.json \
  --live \
  --max-input-tokens 60000 \
  --max-cost-usd 0.01 \
  --output outputs/typesafe-shadow/material.json
```

`--live` is the explicit paid shadow-call opt-in. The command makes exactly one attempt, applies a 15-second timeout, never automatically retries, and fails before the request when its conservative input estimate exceeds either budget. `TYPESAFE_API_KEY` is loaded from the process environment first, then `.env.local` or `.env`. Reports contain the immutable request envelope and fingerprint, returned model, validated complete answers, token usage, estimated input-token cost, and limitations. Credentials are never included. Output must stay under `--root`; normal writes use exclusive creation and cannot replace an existing path, while `--force` uses a same-directory temporary file and atomic replacement.

## External data boundary

A live run sends the supplied `state` and `questions` to the TypeSafe API. Ordinary accounts should not be treated as zero-data-retention accounts; TypeSafe documents ZDR as an enterprise option. Use synthetic or redacted inputs during calibration. Before sending real unpublished scripts, customer information, account data, private media descriptions, or proprietary research, remove unnecessary identifying details and confirm that the applicable data-processing terms are acceptable. The local output report intentionally preserves the request envelope for reproducibility, so its destination must also be treated as sensitive project data. Live CLI stdout is redacted to a summary and never includes the request envelope; the full request is persisted only when an explicit `--output` is supplied.

## Pilot boundaries

- Material scoring does not verify dates, links, metrics, playback, or conversion data. Important claims must explicitly reference textual evidence observations and source locators supplied by deterministic collectors and readback checks.
- Harness preflight checks semantic coverage only. It does not inspect pixels, decode media, read LibTV nodes, approve a Gate, or authorize generation.
- Skill routing suggests at most one skill and includes an explicit `none` option. It does not load or run the skill.
- Thresholds are intentionally not connected to actions until labeled historical examples establish acceptable error rates for Chinese-language project data.
- Pin a versioned model only after thresholds have been calibrated; `jev-latest` is appropriate for the initial shadow study.
