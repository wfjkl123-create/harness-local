import {resolve} from 'node:path';
import {option} from './args.js';
import {readJson} from '../storage/json-store.js';
import {resolveProjectInput} from './project-input.js';
import {registerExistingSourceAudioDerivative} from '../services/source-derivative-service.js';
export async function runRegisterSourceAudioDerivative(args) {
  const root=resolve(option(args,'project'));
  return registerExistingSourceAudioDerivative(root,await readJson(resolveProjectInput(root,option(args,'input'))));
}
