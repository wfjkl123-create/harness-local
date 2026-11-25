# Independent Creative Audit Gate

## Mandatory boundary

After a segment's prompt and visual assets are complete, but before any Lavish paid-generation review, create a fresh independent agent with no inherited conversation context.

The independent agent receives only:

- the exact source-video time range;
- the approved audience, character, product, and replication constraints;
- the current shot narration and Seedance prompt;
- the compiled input order;
- every referenced character, scene, product, blocking, camera-blocking, and storyboard asset.

It must not edit the creative package or defend the producing agent's decisions.

## Required audit

The agent must independently reconstruct the source beat, then check:

1. the main dramatic action before, during, and after the contact or turn;
2. facial reactions, gaze, body response, prop transfer, dialogue causality, and endpoint;
3. whether most prompt detail serves the main action instead of secondary description;
4. whether every visual asset matches the prompt, source plot, audience age, spatial layout, and neighboring assets;
5. whether the compiled `@Image` order exactly matches the prompt role map;
6. whether any scene, blocking, camera, storyboard, product-state, or character asset conflicts with another.

Each finding must include severity, evidence, generation impact, and an executable correction. Any factual mismatch in the main action or any conflict among key assets is an automatic `FAIL`.

## Gate result

- `PASS`: persist the independent report, then create the no-cost preflight and Lavish paid-generation review.
- `FAIL`: preserve the report, invalidate the current preflight/review surface, rework the prompt and affected assets, then run a new fresh independent agent. Never self-approve the repair.

The canonical report for the first use of this gate is:

`projects/xingzhiliang-remake-001/reviews/segment-001-independent-clean-audit.md`
