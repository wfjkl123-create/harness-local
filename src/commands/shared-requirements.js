import { resolveSharedExecutionRequirements } from '../services/shared-execution-requirements-service.js';
export async function runSharedRequirements() {
  return { ...resolveSharedExecutionRequirements(), readOnly: true, appliesAsDefaultsOnly: true, currentNodeOverridesMustBeResolved: true, scope: 'Harness_video_projects',
    source: 'src/services/shared-execution-requirements-service.js',
    ruleIsNotSubmissionAuthorization: true, productionReadbackRequired: true };
}
