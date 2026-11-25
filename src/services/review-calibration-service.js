import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';

const statuses = new Set(['accepted', 'rejected', 'mixed', 'unverified']);
export async function verifyReviewCalibration(manifest) {
  if (manifest?.schemaVersion !== 1 || manifest.kind !== 'historical_review_calibration' || !Array.isArray(manifest.cases) || !manifest.cases.length || manifest.cases.length > 64) throw new Error('invalid calibration manifest');
  const ids = new Set();
  for (const c of manifest.cases) {
    if (typeof c.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(c.id) || ids.has(c.id)) throw new Error('calibration case ids must be unique safe identifiers');
    ids.add(c.id);
    if (!statuses.has(c.decisionStatus) || typeof c.claimScope !== 'string' || !c.claimScope.trim() || !Array.isArray(c.sources) || !c.sources.length || c.sources.length > 16) throw new Error('calibration case requires bounded sources, explicit status and claim scope');
    for (const source of c.sources) if (!isAbsolute(source.path ?? '') || !/^[a-f0-9]{64}$/.test(source.sha256 ?? '') || typeof source.role !== 'string' || !source.role.trim()) throw new Error('calibration source requires absolute path, SHA256 and role');
    if (!Array.isArray(c.timeWindows) || c.timeWindows.some(w => !Number.isFinite(w.startSec) || !Number.isFinite(w.endSec) || w.startSec < 0 || w.endSec <= w.startSec || !c.sources.some(s => s.path === w.sourcePath))) throw new Error('time windows must bind a listed source and valid explicit interval');
    if (typeof c.observableLesson !== 'string' || !c.observableLesson.trim() || !Array.isArray(c.limitations) || !c.limitations.length || c.limitations.some(s => typeof s !== 'string' || !s.trim())) throw new Error('calibration lesson and limitations are required');
  }
  const results=[];
  const cache=new Map();
  for(const c of manifest.cases) {
    const sources=[];
    for(const s of c.sources) {
      let observed=cache.get(s.path);
      if (!observed) {
        try {
          const actual=await realpath(s.path),before=await stat(actual);
          if (!before.isFile()) throw new Error('not_regular');
          const hash=createHash('sha256');for await(const chunk of createReadStream(actual)) hash.update(chunk);
          const after=await stat(actual);
          observed=before.size===after.size && before.mtimeMs===after.mtimeMs && before.ino===after.ino
            ? {realPath:actual,sha256:hash.digest('hex'),bytes:after.size}
            : {error:'changed_during_read'};
        } catch { observed={error:'source_unavailable'}; }
        cache.set(s.path,observed);
      }
      sources.push({path:s.path,role:s.role,expectedSha256:s.sha256,...observed,status:observed.error ? observed.error : observed.sha256===s.sha256?'intact':'changed'});
    }
    results.push({id:c.id,declaredDecisionStatus:c.decisionStatus,claimScope:c.claimScope,evidenceIntact:sources.every(s=>s.status==='intact'),sources});
  }
  return {schemaVersion:1,kind:'review_calibration_evidence_check',readOnly:true,allEvidenceIntact:results.every(c=>c.evidenceIntact),cases:results,
    boundaries:{semanticClaimsVerified:false,visualQualityVerified:false,userAcceptanceGranted:false,paidSubmissionAuthorized:false},
    requiredUse:'Read the original feedback and exact media window before applying a lesson. Declared status is not independently inferred by this checksum check. Do not transfer project-specific tolerance or approval to another project.'};
}
