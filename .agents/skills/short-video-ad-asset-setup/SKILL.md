---
name: short-video-ad-asset-setup
description: "建立或继续短视频广告的可追溯资产项目，管理来源、创意审核、产品事实、分段与最小资产规划。用于实际项目准备，不因纯讨论或解释自动建项目。在 Harness 仓库内由 node src/cli.js intake-video 建项目和恢复，本 skill 只补它没有的资产规划细节，不另建一套项目。"
---

# Short-video ad asset setup

Build a reviewable project that separates observed inputs, approved creative decisions, audited product facts, generated visual assets, and later video or publishing actions.

## Scope

Use this workflow when the task requires creating or continuing a traceable asset project. Pure discussion, explanation, read-only diagnosis, or review of an existing prompt does not initialize a project or create workflow state. If the repository already owns intake and project state, use that canonical entrypoint; do not create a parallel scaffold. Within the approved project scope, continue through the applicable preparation and checks until the requested deliverable or an actual authorization boundary.

## Existing edited storyboard route

When a user supplies edited storyboard images to reconstruct a source video, read [edited-storyboard-remake.md](references/edited-storyboard-remake.md) before selecting assets, segmenting, or handing off prompts. It covers visual authority, shared timing, input limits, and minimum rework; reuse the repository workflow rather than adding a scaffold.

## Start from current evidence

1. Inspect the target repository, project folder, current artifacts, and dirty worktree before writing.
2. If the request refers to recent on-screen work, use Computer History only as observed evidence. Upgrade to the actual files or app-specific tools before making claims.
3. Classify each source video as `inspiration`, `fact_source`, or `generation_reference`. Never silently promote inspiration into a generation input.
4. State the requested review scope: `creative_quality`, `performance`, `platform_risk`, or a combination. Do not inject platform or compliance review into open-ended creative development unless the user asks for it.

When continuing a project in a repository that provides `resume-context`, first run its read-only recovery command from that repository: `node src/cli.js resume-context --project <project-root>` (add `--segment <id>` only when a specific segment is selected). Resume from the snapshot's current direction, current artifacts, unresolved failures, and next action; verify missing or stale evidence at its owning source. Do not create a second scaffold or ask again for decisions already supported by current evidence. A snapshot is not approval, a completed review, or permission to generate. If the user changes scope, follow the repository's scope-revision process rather than carrying old approvals into the new direction. Repositories without this command retain the evidence inspection above.

## Initialize the project

For a new project, run:

```bash
python3 scripts/init_ad_asset_project.py \
  --parent <projects-directory> \
  --project-id <lowercase-project-id> \
  --title <title> \
  --duration <seconds> \
  --aspect-ratio 9:16 \
  --source-role inspiration
```

The initializer refuses to overwrite an existing project. Read [workflow-contract.md](references/workflow-contract.md) before populating or changing artifacts. Read [review-checklists.md](references/review-checklists.md) when conducting a review or asset audit.

## Run the workflow

### 1. Register inputs

- Copy or link source materials into scoped project locations without altering originals.
- Record source role, origin, date, path, MIME type, and SHA-256 where available.
- Treat a UI thumbnail, download dialog, or generated-image indicator as evidence of activity, not proof of a saved or approved asset.

### 2. Prepare and lock the creative brief

- Convert the idea into observable story beats, camera behavior, character actions, product proof, duration, aspect ratio, audio/text treatment, and success definition.
- Translate abstract emotion into visible performance: gaze, breath, lips, shoulders, hands, weight shift, pause, and next action.
- Derive the smallest sufficient asset set from the story. Avoid separate assets for incidental actors, hands, shoes, props, or handoff frames unless continuity actually requires them.
- Present materially different directions only when the choice changes scope, cost, risk, or outcome.
- Save the reviewed artifact, its SHA-256, human decision, actor, timestamp, and correction. A vague “continue” is not a substitute for an explicit Gate decision when the workflow requires one.

### 3. Audit the product reference

- Inspect the image pixels in clean, zero-context mode where possible.
- Record identity count, visible orientation, silhouette, color, construction, text/logo/watermark/UI, occlusion, and any blockers.
- Write a responsibility note that controls only what the image actually shows. Do not infer rear, side, hidden, packaging, or material details.
- Bind the audit to the asset revision and SHA-256. A PASS applies only to that exact file revision.
- Keep the audited product image immutable during character and scene generation. Revise and re-audit if the pixels change.

### 4. Segment for continuity

- Segment by generator limits and causal action boundaries, not by arbitrary equal lengths.
- For every segment record start state, ordered action nodes, end state, asset IDs, duration, camera state, subject state, product/garment state, and continuity strategy.
- Put a handoff inside a stable or naturally occluded state when possible. The next segment must begin from the prior segment's real end state.
- Lock segmentation only after durations add to the target and every adjacent pair has an explicit continuity handoff.

### 5. Plan and generate missing visual assets

- Compare required roles with audited or approved assets and generate only the missing roles.
- Use the product reference as the sole authority for visible product appearance. Keep character identity, scene geometry, lighting, camera height, wardrobe, pose, and product responsibility separated by asset role.
- Before any external or potentially paid image generation, require explicit authorization for the named asset roles. Authorization to generate images does not authorize video generation.
- Use the available image-generation skill or tool for authorized generation. Attach only the references that control the named asset role; never attach an inspiration-only source as a generation reference.
- After generation, save the real output file, register its provenance and hash, then perform visual review before marking it approved or locked.
- If a generated asset fails identity, composition, product fidelity, action readiness, or continuity, keep it as rejected evidence; do not overwrite the approved revision.

### 6. Stop at the authorized boundary

Treat these as separate states: local scaffold, creative approval, product audit, segmentation lock, image generation, asset approval, video generation, upload, publication, and media buying. Never report one as proof of another.

Do not generate video, upload, publish, bind an external platform asset, or launch media buying without separate explicit authorization. Record each authorization in `project-state.json`; do not infer it from earlier approval.

## Validate and hand off

Run:

```bash
python3 scripts/validate_project.py <project-directory>
```

Then report:

- current phase and exact locked revisions;
- what is observed, generated, saved, audited, approved, or still unknown;
- explicit authorization state for image generation, video generation, upload, publication, and media buying;
- remaining missing assets, blockers, and the smallest next decision.

Never claim completion from file existence alone. A successful generator call, a saved file, a passing audit, and human acceptance are distinct facts.
