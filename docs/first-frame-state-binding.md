# Approved static first-frame state binding

This opt-in route currently supports a `first_frame_state_v1` **create** request
whose output is an independently human-approved `camera_blocking` segment image.
It is intended for SH01's dedicated `singleImage2video` mode, not a raw generated
tail frame. SH02 v6 is an edit/reference-derivation route with an internal pose
proxy and is not supported by this create-only bridge.

The locked segment carries `firstFrameAssetId`, `firstFrameAssetSha256` and
`firstFrameProvenance`, including the compiled image plan, actual execution
manifest and execution history paths/SHA plus request ID. The bridge verifies
the static-state request, exact output, actual executed prompt, all canonical
input identities/scene files, exact human reviews, visual audit descriptors and
current segmentation/Story Plan semantic binding.

The asset manifest retains canonical source files and other approved assets as
review evidence (`required: false`, `excludeFromGeneration: true`). Only the
exact first-frame image remains a model input. The package compiler rejects
additional image, video or reference-audio inputs. Native generated audio can
remain enabled. Contracts inherit the full first-frame state/provenance binding.

Historical manifest verification is allowed only while preserving the old
manifest before an explicit `materialize-asset-manifest --revise`; ordinary
evidence verification and execution compilation require current segmentation.
The asset artifact itself is never edited to attach a newer segmentation.

This does not approve a prompt, change a Gate, enable a LibTV node, or authorize
paid generation. The normal prompt/narration compilation and review, canvas
readback, node fingerprint and explicit per-node paid approval still apply.
