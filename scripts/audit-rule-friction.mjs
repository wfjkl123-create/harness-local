// Advisory audit: findings identify clauses to inspect, never add production gates.
import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
const signals = [
 ['repeated_confirmation', /每(?:次|轮|个对话|次对话).{0,24}(?:确认|询问|教学|查询|model search)|必须先停下询问/],
 ['creative_quota', /(?:最多|至少|必须|固定).{0,16}(?:[0-9一二三四五六七八九十]+\s*(?:秒|人|镜|条路线)|三条路径)/],
 ['stale_runtime_state', /PLANNING_ONLY|当前.{0,28}(?:无可解析|不支持|不可用)|必在\s*100%/],
 ['workflow_deadlock', /任何\s*FAIL.{0,20}停止|必须改变控制路线|只能拆为一镜|同一根因不得仅换提示词/]
];
export function inspectRuleText(text, path) {
 return text.split('\n').flatMap((line,index) => signals.filter(([,pattern])=>pattern.test(line)).map(([kind])=>({path,line:index+1,kind,text:line.trim(),status:'REVIEW_CANDIDATE'})));
}
async function files(dir) {
 const entries=await readdir(dir,{withFileTypes:true});const result=[];
 for(const entry of entries){if(entry.name==='archive'||entry.name.startsWith('._'))continue;const path=join(dir,entry.name);if(entry.isDirectory())result.push(...await files(path));else if(entry.name.endsWith('.md'))result.push(path);}
 return result;
}
export async function auditRuleFriction(root) {
 const paths=['AGENTS.md','CLAUDE.md',...await files(join(root,'docs/rules'))];
 const findings=[];
 for(const path of paths){const full=resolve(root,path);findings.push(...inspectRuleText(await readFile(full,'utf8'),full));}
 return {kind:'rule_friction_audit_v1',advisory:true,findings,limitation:'Pattern matches are review candidates, not proof of defects. Capability limits need model, operation, surface and source evidence; historical archives are excluded.'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)console.log(JSON.stringify(await auditRuleFriction(process.cwd()),null,2));
