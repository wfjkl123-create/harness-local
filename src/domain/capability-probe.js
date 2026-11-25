// Capability probe gate: before batch paid generation on a platform/model/route,
// one probe on the hardest segment must have been recorded and passed.

export const REQUIRED_PROBE_CHECKS = Object.freeze(['identity', 'sourceAudio', 'moderation', 'accessories']);
const RESULTS = new Set(['pass', 'fail']);
const KEY = /^[A-Za-z0-9][A-Za-z0-9._:+-]{0,119}$/;

export function validateProbe(probe) {
  const errors = [];
  for (const field of ['id', 'platform', 'model', 'route']) if (!KEY.test(probe?.[field] ?? '')) errors.push(`${field} must be a short key`);
  if (typeof probe?.segment !== 'string' || !probe.segment.trim()) errors.push('segment (which hardest segment was probed) is required');
  if (typeof probe?.whyHardest !== 'string' || !probe.whyHardest.trim()) errors.push('whyHardest is required');
  if (typeof probe?.output !== 'string' || !probe.output.trim()) errors.push('output (project-relative generated file) is required');
  for (const check of REQUIRED_PROBE_CHECKS) {
    const value = probe?.checks?.[check];
    if (!RESULTS.has(value?.result)) errors.push(`checks.${check}.result must be pass or fail`);
    if (typeof value?.evidence !== 'string' || !value.evidence.trim()) errors.push(`checks.${check}.evidence is required`);
  }
  return errors;
}

export function probeVerdict(probe) {
  return REQUIRED_PROBE_CHECKS.every(c => probe.checks[c].result === 'pass') ? 'pass' : 'fail';
}

export function probeCoverage(probes, { platform, model, route }) {
  const matching = (probes ?? []).filter(p => p.platform === platform && p.model === model && p.route === route);
  const passing = matching.filter(p => p.verdict === 'pass');
  if (passing.length) return { ok: true, probeId: passing.at(-1).id };
  return {
    ok: false,
    reason: matching.length
      ? `该路线的探针未通过（${matching.map(p => p.id).join(', ')}），先改一个变量再探针`
      : `没有 ${platform}/${model}/${route} 的探针记录：先在最难的一段做一次能力探针`,
    failedChecks: matching.flatMap(p => Object.entries(p.checks).filter(([, v]) => v.result === 'fail').map(([k]) => `${p.id}:${k}`))
  };
}
