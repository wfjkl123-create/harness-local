import test from 'node:test';
import assert from 'node:assert/strict';
import { currentCapabilityForStory } from '../../src/services/director-route-service.js';
import { DIRECTOR_ROUTE_VERSION } from '../../src/domain/director-capability.js';
const story = { id: 'story', sha256: 'a'.repeat(64) };
const base = { id: 'old', type: 'capability_manifest', storyPlanId: story.id, storyPlanSha256: story.sha256, routeVersion: DIRECTOR_ROUTE_VERSION, status: 'locked' };
const successor = { ...base, id: 'new', supersedesArtifactId: 'old' };
test('selects a locked successor independent of registry order', () => {
 for (const artifacts of [[base, successor], [successor, base]]) assert.equal(currentCapabilityForStory({ artifacts }, story).id, 'new');
});
test('draft or invalidated successor cannot replace a locked route', () => {
 for (const patch of [{ status: 'draft' }, { invalidatedByScopeRevisionId: 'r2' }]) assert.equal(currentCapabilityForStory({ artifacts: [base, { ...successor, ...patch }] }, story).id, 'old');
});
test('a successor for another story fingerprint cannot displace the route', () => {
 assert.equal(currentCapabilityForStory({ artifacts: [base, { ...successor, storyPlanSha256: 'b'.repeat(64) }] }, story).id, 'old');
});
test('rejects ambiguous independent locked routes', () => {
 assert.throws(() => currentCapabilityForStory({ artifacts: [base, { ...base, id: 'unrelated' }] }, story), /multiple current/);
});
