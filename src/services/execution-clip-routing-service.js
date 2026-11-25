import { readJson } from '../storage/json-store.js';
import { inspectArtifactFile } from './artifact-file-service.js';
import { assessExecutionClipRouting } from '../domain/execution-clip-routing.js';

export async function loadExecutionClipRouting(root, path, story, storyBinding) {
  const file = await inspectArtifactFile(root,path);
  const plan = await readJson(file.path);
  const schemaFile = await inspectArtifactFile(root,plan.surface?.schemaPath);
  if (schemaFile.sha256 !== plan.surface.schemaSha256) throw new Error('execution clip surface schema SHA changed');
  const schema = await readJson(schemaFile.path);
  const properties = schema.schema?.properties;
  const expectedModel = plan.version === 2 ? 'star-video2.5-draft' : 'star-video2';
  const expectedMax = plan.version === 2 ? 30 : 15;
  if (schema.modelKey !== expectedModel || schema.modelKey !== plan.surface.modelKey || properties?.lens?.maxCount !== 1 || 'multi_shots' in properties
    || !properties.resolution?.enum?.some(v=>(v.value??v)==='480p') || properties.duration?.min !== 4 || properties.duration?.max !== expectedMax) {
    throw new Error(`execution clip surface evidence does not prove ${expectedModel} selected execution-clip profile (480p 4-${expectedMax} seconds); lens metadata does not establish shot count`);
  }
  const assessment = assessExecutionClipRouting(story,plan,storyBinding);
  if (assessment.status === 'BLOCKED') throw new Error('execution clip routing is blocked by retained performance/control checks');
  return {plan,assessment,binding:{path,sha256:file.sha256,schemaPath:plan.surface.schemaPath,schemaSha256:schemaFile.sha256}};
}
