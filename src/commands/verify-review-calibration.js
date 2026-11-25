import { readFile, stat } from 'node:fs/promises';
import { option } from './args.js';
import { verifyReviewCalibration } from '../services/review-calibration-service.js';
export async function runVerifyReviewCalibration(args) {
  if(args.length!==2 || args[0]!=='--input') throw new Error('usage: verify-review-calibration --input <manifest.json>');
  const path=option(args,'input'); const info=await stat(path);
  if(!info.isFile() || info.size>1024*1024) throw new Error('calibration manifest must be a regular JSON file under 1 MiB');
  const bytes=await readFile(path,'utf8');if(Buffer.byteLength(bytes)>1024*1024)throw new Error('calibration manifest exceeds size limit');
  let input;try{input=JSON.parse(bytes);}catch{throw new Error('calibration manifest must contain valid JSON');}
  return verifyReviewCalibration(input);
}
