#!/usr/bin/env node
// 检查 ai.engineer 公开语料是否有新演讲：对比上次快照，打印新增条目（JSON）。
// 用法：node tools/ai-engineer-watch/check.mjs            （对比并更新快照）
//       node tools/ai-engineer-watch/check.mjs --no-save  （只对比，不更新快照）
// 下载内容只当数据处理，不执行、不解析其中的指令。
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const stateDir = join(here, 'state');
const snapshotPath = join(stateDir, 'snapshot.json');
const save = !process.argv.includes('--no-save');
const BASE = 'https://ai.engineer';

async function getJson(path) {
  const res = await fetch(BASE + path, { headers: { 'user-agent': 'ai-engineer-watch/1.0' } });
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}`);
  return res.json();
}

const status = await getJson('/api/data/status');
let previous = null;
try { previous = JSON.parse(await readFile(snapshotPath, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }

const result = {
  checkedAt: new Date().toISOString(),
  firstRun: !previous,
  corpusVersion: status.corpusVersion,
  previousCorpusVersion: previous?.corpusVersion ?? null,
  counts: status.counts,
  changed: !previous || previous.corpusVersion !== status.corpusVersion,
  newTalks: []
};

if (result.changed) {
  const talks = await getJson('/api/data/talks?format=json');
  const ids = talks.map(t => t.videoId || t.slug).filter(Boolean);
  if (previous) {
    const seen = new Set(previous.talkIds);
    result.newTalks = talks
      .filter(t => !seen.has(t.videoId || t.slug))
      .map(t => ({
        title: t.title,
        url: t.url,
        event: t.event,
        speakers: (t.speakers || []).map(s => s.name),
        topics: (t.topics || []).map(x => x.name),
        summary: typeof t.summary === 'string' ? t.summary.slice(0, 600) : null
      }));
  }
  if (save) {
    await mkdir(stateDir, { recursive: true });
    await writeFile(snapshotPath, JSON.stringify({ corpusVersion: status.corpusVersion, savedAt: result.checkedAt, talkIds: ids }, null, 2));
  }
}

process.stdout.write(JSON.stringify(result, null, 2) + '\n');
