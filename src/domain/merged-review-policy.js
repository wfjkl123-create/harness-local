export const MERGED_REVIEW_POLICY_VERSION = 3;

export function usesMergedReview(state) {
  return state?.reviewPolicyVersion === MERGED_REVIEW_POLICY_VERSION;
}

export function isPlanningArtifact(type) {
  return ['creative_brief', 'story_plan'].includes(type);
}

export function isAutomaticAsset(type) {
  return ['project_asset', 'segment_asset', 'spatial_control_model'].includes(type);
}
