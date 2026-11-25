import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { inspectRuleText } from '../scripts/audit-rule-friction.mjs';
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('friction audit finds confirmation loops, arbitrary quotas and stale capability bans',()=>{
 const text='每次对话必须确认模型\n固定三条路径\n当前无可解析别名，PLANNING_ONLY\n任何 FAIL 立即停止未提交任务';
 assert.deepEqual(new Set(inspectRuleText(text,'fixture').map(x=>x.kind)),new Set(['repeated_confirmation','creative_quota','stale_runtime_state','workflow_deadlock']));
 assert.equal(inspectRuleText('沿用本项目已明确配置，仅新增费用范围询问','fixture').length,0);
});
test('active production rules do not restore the known false gates',async()=>{
 const p14=await read('docs/rules/production/P14.md');
 assert.doesNotMatch(p14,/当前 `libtv model search` 无可解析别名|必须先停下询问用户|连接媒体输入时必须设置/);
 const p11=await read('docs/rules/production/P11.md');
 assert.doesNotMatch(p11,/固定使用三条路径|每一次.{0,100}必须先完成/);
 assert.doesNotMatch(await read('docs/rules/production/P12.md'),/任何 FAIL 立即停止未提交任务/);
});
