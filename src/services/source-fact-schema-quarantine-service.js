import { basename, join, resolve } from 'node:path';
import { readJson, writeJsonAtomic } from '../storage/json-store.js';
import { sha256File } from '../storage/checksum.js';
import { inspectArtifactFile } from './artifact-file-service.js';
import { assertSourceFactAnalysis } from '../domain/source-fact-analysis.js';
import { withProjectLock } from '../storage/project-lock.js';

const RECORD = 'reviews/source-fact-schema-quarantines.json';

function validationError(document, artifact) {
  try {
    assertSourceFactAnalysis(document);
    if (document.id !== artifact.id || basename(artifact.path) !== `${document.id}.json`) {
      throw new Error('source fact document ID, artifact ID and filename must agree');
    }
    return null;
  } catch (error) { return error.message; }
}

async function proveNoncurrentBadCandidate(root, state, artifact, historicalRecord = null) {
  if (!artifact || artifact.type !== 'source_fact_analysis') throw new Error('registered source_fact_analysis is required');
  let highest = state.artifacts.filter(a => a.type === artifact.type
    && !a.invalidatedByScopeRevisionId && a.sourceVideoId === artifact.sourceVideoId)
    .sort((a, b) => b.revision - a.revision)[0];
  // Reading an existing quarantine must survive a later scope invalidation.
  // Re-prove its exact historical canonical bytes; never create a new
  // quarantine or reactivate either artifact through this fallback.
  if (!highest && historicalRecord && artifact.invalidatedByScopeRevisionId) {
    const canonical = state.artifacts.find(a => a.id === historicalRecord.canonicalArtifactId);
    if (canonical?.type === artifact.type
      && canonical.sourceVideoId === artifact.sourceVideoId
      && canonical.invalidatedByScopeRevisionId === artifact.invalidatedByScopeRevisionId
      && canonical.sha256 === historicalRecord.canonicalSha256) highest = canonical;
  }
  if (!highest || highest.id === artifact.id || highest.revision <= artifact.revision) {
    throw new Error('cannot quarantine the highest current source fact analysis');
  }
  if (highest.status !== 'locked') throw new Error('a higher valid canonical source fact analysis is required');
  const currentFile = await inspectArtifactFile(root, highest.path);
  if (currentFile.sha256 !== highest.sha256 || validationError(await readJson(currentFile.path), highest)) {
    throw new Error('a higher valid canonical source fact analysis is required');
  }
  const file = await inspectArtifactFile(root, artifact.path);
  if (file.sha256 !== artifact.sha256) throw new Error('source fact quarantine candidate SHA changed');
  const error = validationError(await readJson(file.path), artifact);
  if (!error) throw new Error('valid source fact documents cannot be quarantined');
  return { artifactId: artifact.id, path: artifact.path, sha256: file.sha256,
    validationError: error, canonicalArtifactId: highest.id, canonicalSha256: highest.sha256 };
}

export async function quarantineSourceFactSchema(root, artifactId) {
  root = resolve(root);
  return withProjectLock(root, async () => {
    const state = await readJson(join(root, 'project-state.json'));
    const proof = await proveNoncurrentBadCandidate(root, state, state.artifacts.find(a => a.id === artifactId));
    const records = await readJson(join(root, RECORD)).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return { version: 1, kind: 'source_fact_schema_quarantines', entries: [] };
    });
    const prior = records.entries.find(e => e.artifactId === artifactId);
    if (prior) {
      if (prior.path !== proof.path || prior.sha256 !== proof.sha256 || prior.validationError !== proof.validationError) {
        throw new Error('existing quarantine proof no longer matches');
      }
      return prior;
    }
    const entry = { ...proof, recordedAt: new Date().toISOString(), actor: 'system' };
    await writeJsonAtomic(join(root, RECORD), { ...records, entries: [...records.entries, entry] });
    return entry;
  });
}

// Re-prove every matching record before skipping a file. A valid historical
// document shared by a bad artifact alias remains readable and is not skipped.
export async function isQuarantinedSourceFactFile(root, recordedPath) {
  const records = await readJson(join(root, RECORD)).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  const entries = records?.entries?.filter(e => e.path === recordedPath) ?? [];
  if (!entries.length) return false;
  const state = await readJson(join(root, 'project-state.json'));
  for (const entry of entries) {
    const proof = await proveNoncurrentBadCandidate(root, state, state.artifacts.find(a => a.id === entry.artifactId), entry);
    if (proof.path !== entry.path || proof.sha256 !== entry.sha256 || proof.validationError !== entry.validationError) {
      throw new Error('source fact quarantine proof mismatch');
    }
  }
  const path = join(root, recordedPath);
  if (await sha256File(path) !== entries[0].sha256) throw new Error('quarantined source fact SHA changed');
  const document = await readJson(path);
  try { assertSourceFactAnalysis(document); } catch { return true; }
  return basename(path) !== `${document.id}.json`;
}
