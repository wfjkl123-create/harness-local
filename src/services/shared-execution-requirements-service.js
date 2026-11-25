// One runtime source for cross-project defaults. Audio reference/delivery choices
// do not authorize disabling the generation node. Overrides cite an existing
// explicit user request; this module does not create a new approval gate.
const DEFAULTS = Object.freeze({ generatedAudio: true, resolution: '480p' });
const RESOLUTIONS = new Set(['480p', '720p', '1080p', '2k', '4k']);

function nonempty(value) { return typeof value === 'string' && value.trim().length > 0; }
function sound(value) {
  if (value === true || value === 'on') return true;
  if (value === false || value === 'off') return false;
  throw new TypeError('generated audio setting must be boolean or on/off');
}
function resolution(value) {
  if (typeof value !== 'string' || !RESOLUTIONS.has(value.toLowerCase())) throw new TypeError('unsupported shared execution resolution');
  return value.toLowerCase();
}

export function resolveSharedExecutionRequirements({ projectId = null, scopeId = null, executionRequirementOverrides = {} } = {}) {
  if (!executionRequirementOverrides || typeof executionRequirementOverrides !== 'object' || Array.isArray(executionRequirementOverrides)) throw new TypeError('executionRequirementOverrides must be an object');
  const resolved = { ...DEFAULTS };
  const overrides = {};
  for (const [requirement, evidence] of Object.entries(executionRequirementOverrides)) {
    if (!Object.hasOwn(DEFAULTS, requirement)) throw new Error(`unknown shared execution requirement: ${requirement}`);
    const matchesScope = nonempty(scopeId) && (evidence?.scopeId === scopeId || (evidence?.scopeType === 'project' && evidence?.scopeId === '*'));
    if (!nonempty(projectId) || evidence?.projectId !== projectId || !matchesScope || evidence?.requirement !== requirement
      || !nonempty(evidence?.sourceReference) || !nonempty(evidence?.requestText)) {
      throw new Error(`${requirement} override requires an explicit user request, source reference and matching current projectId and scopeId`);
    }
    resolved[requirement] = requirement === 'generatedAudio' ? sound(evidence.value) : resolution(evidence.value);
    overrides[requirement] = structuredClone(evidence);
  }
  return { kind: 'shared_execution_requirements_v1', version: 1, projectId, scopeId, ...resolved, executionRequirementOverrides: overrides };
}
export const getSharedExecutionRequirements = resolveSharedExecutionRequirements;

export function assertSharedExecutionSettings(settings = {}, context = {}) {
  const required = resolveSharedExecutionRequirements(context);
  const audio = ['generatedAudio', 'generateAudio', 'enableSound'].filter(key => settings[key] !== undefined).map(key => sound(settings[key]));
  if (audio.some(value => value !== audio[0])) throw new Error('generated audio settings conflict');
  if (context.requireExplicit && (audio.length === 0 || settings.resolution === undefined)) throw new Error('actual execution readback must include enableSound and resolution');
  const generatedAudio = audio[0] ?? required.generatedAudio;
  const resolvedResolution = settings.resolution === undefined ? required.resolution : resolution(settings.resolution);
  if (generatedAudio !== required.generatedAudio) throw new Error(`shared execution requires generated audio=${required.generatedAudio}; changing it requires a current scope-specific explicit user override`);
  if (resolvedResolution !== required.resolution) throw new Error(`shared execution requires ${required.resolution} (default 480p); another resolution requires a current scope-specific explicit user override`);
  return { ...required, generatedAudio, resolution: resolvedResolution };
}
