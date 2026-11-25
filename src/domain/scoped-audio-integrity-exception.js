import { createHash } from 'node:crypto';
import { resolveCurrentArtifacts } from './current-artifact.js';

// One explicit user authorization, not a configurable general audio bypass.
export const AUDIO_EXCEPTION_SCOPE = Object.freeze({
  projectId: 'polka-bra-depth-replacement-20261106',
  authorizationPath: 'runs/new-identity-v2/audio-integrity-exception-v4.authorization.json',
  authorizationSha256: '236e70c0973f721d00734a63ba0cbd9843553d0cdf935b87ec02d6ab7f8eccd1',
  proposalPath: 'runs/new-identity-v2/audio-integrity-exception-v4.proposal.json',
  proposalSha256: '30f8395ad369cd715b8d19a7337d0768a20c3b678342b6b8b802dc883b21266f',
  sourceId: 'source-video-001',
  sourceSha256: '830ecfb51b268acb534dd7b88afbc74b8b5d9a54be2989912789aba594354c64',
  storyId: 'story-plan-new-identity-v4',
  storySha256: '7bfad3ce30e118c4478ccceff240b405302a454ef99b68db134c664b08270f6c',
  descriptorHashes: Object.freeze({
    'audio-reference-full-v4-scoped': 'e00746b6741a70e012ed483ce7d080b87f35a2527d94f8a029a87fc6fe49a441',
    'source-audio-original-v4': 'c89597944a2ab4ad60f62ab930186764823e89a8a97acb5d0f8bc76999576df9'
  })
});

export function audioExceptionDescriptorHash(asset) {
  const value = { ...asset };
  for (const key of ['status', 'lockedByReviewId', 'reviewRequest']) delete value[key];
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function assertScopedAudioIntegrityException(state, asset, authorization) {
  const scope = AUDIO_EXCEPTION_SCOPE;
  if (state.projectId !== scope.projectId || state.reviewPolicyVersion !== 3) throw new Error('audio exception project/policy scope mismatch');
  const expected = scope.descriptorHashes[asset.id];
  const current = state.artifacts.filter(a => a.id === asset.id);
  if (!expected || current.length !== 1 || audioExceptionDescriptorHash(current[0]) !== expected
    || audioExceptionDescriptorHash(asset) !== expected || asset.invalidatedByScopeRevisionId) {
    throw new Error('audio exception exact descriptor scope mismatch (ID/revision/bytes/use)');
  }
  const sources = state.artifacts.filter(a => a.id === scope.sourceId);
  const stories = state.artifacts.filter(a => a.id === scope.storyId);
  if (sources.length !== 1 || stories.length !== 1) throw new Error('audio exception requires unique source/story');
  const source = sources[0]; const story = stories[0];
  const currentIds = new Set(resolveCurrentArtifacts(state.artifacts).current.map(a => a.id));
  if (![asset.id, source.id, story.id].every(id => currentIds.has(id))) throw new Error('audio exception requires current audio/source/story scope');
  if (source?.status !== 'locked' || source.sha256 !== scope.sourceSha256 || source.invalidatedByScopeRevisionId
    || story?.status !== 'locked' || story.sha256 !== scope.storySha256 || story.invalidatedByScopeRevisionId) {
    throw new Error('audio exception source/story scope mismatch');
  }
  if (authorization?.projectId !== scope.projectId || authorization.answer !== '授权这个限定例外'
    || authorization.proposalSha256 !== scope.proposalSha256 || authorization.videoSubmissionAuthorized !== false
    || authorization.listeningCompleted !== false) throw new Error('audio exception requires exact limited authorization');
  return { source, story };
}
