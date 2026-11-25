import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {option} from './args.js';
import {readJson} from '../storage/json-store.js';
import {resolveImagePropException} from '../services/image-prop-exception-service.js';
export async function runResolveImagePropException(args,options={}){return resolveImagePropException(resolve(option(args,'project')),await readJson(resolve(option(args,'input'))),options);}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){runResolveImagePropException(process.argv.slice(2)).then(r=>process.stdout.write(`${JSON.stringify(r,null,2)}\n`)).catch(e=>{process.stderr.write(`${e.message}\n`);process.exitCode=1;});}
