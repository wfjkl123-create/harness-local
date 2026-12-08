// Word-for-word check of a generated segment's speech against the source's speech.
//
// Why: MAGI-2 sometimes re-voices a segment that was bound to the original voice — it
// changes words, adds or drops a clause, or starts talking early (2026-11-27: ① S1 v1,
// ② S1 v3).  The assistant cannot hear, and checking pictures alone let ① S1 v1 through.
// Both sides are transcribed by the same local model, so small mishearings show up on
// both or as one-word swaps; a re-voiced stretch shows up as a run of changed words.
// The result never accepts anything: "pass" only means no stretch needs the user's ear.

const WORD = /[a-z0-9À-ɏ一-鿿']+/g;

/** Lowercase word tokens with times, from a whisper-style transcript ({segments:[{words:[{start,end,word}]}]}). */
export function transcriptWords(transcript) {
  const out = [];
  for (const seg of transcript?.segments ?? []) {
    const words = seg.words?.length ? seg.words : [{ start: seg.start, end: seg.end, word: seg.text ?? '' }];
    for (const w of words) {
      const tokens = String(w.word ?? '').toLowerCase().replace(/[’`]/g, "'").match(WORD) ?? [];
      for (const t of tokens) {
        const token = t.replace(/^'+|'+$/g, '');
        if (token) out.push({ token, start: Number(w.start), end: Number(w.end) });
      }
    }
  }
  return out;
}

/** Minimal edit alignment of two token lists: ops are same / sub / del (source only) / ins (output only). */
export function alignWords(source, output) {
  const n = source.length; const m = output.length;
  const cost = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = 0; i <= n; i++) cost[i][0] = i;
  for (let j = 0; j <= m; j++) cost[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const same = source[i - 1].token === output[j - 1].token ? 0 : 1;
      cost[i][j] = Math.min(cost[i - 1][j - 1] + same, cost[i - 1][j] + 1, cost[i][j - 1] + 1);
    }
  }
  const ops = [];
  let i = n; let j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (source[i - 1].token === output[j - 1].token ? 0 : 1)) {
      ops.push({ op: source[i - 1].token === output[j - 1].token ? 'same' : 'sub', src: source[i - 1], out: output[j - 1] }); i--; j--;
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) {
      ops.push({ op: 'del', src: source[i - 1] }); i--;
    } else {
      ops.push({ op: 'ins', out: output[j - 1] }); j--;
    }
  }
  return ops.reverse();
}

// Thresholds from the 2026-11-27 audio: re-voiced takes had runs of 5+ changed words and
// 25%+ word error; good takes had scattered one-word mishearings (jelly bras/balls, curvy/curly).
export const WORD_LIMITS = Object.freeze({ passWer: 0.12, failWer: 0.35, run: 4, passOnset: 0.5, failOnset: 1.0, context: 1 });

/**
 * Compare the source's words with the output's.  sourceOffset is the source time that
 * output time 0 stands for (the segment's start in the source).
 */
export function compareWords(sourceTranscript, outputTranscript, { sourceOffset = 0, limits = WORD_LIMITS } = {}) {
  const src = transcriptWords(sourceTranscript).map(w => ({ ...w, start: w.start - sourceOffset, end: w.end - sourceOffset }));
  const out = transcriptWords(outputTranscript);
  const ops = alignWords(src, out);
  const errors = ops.filter(o => o.op !== 'same').length;
  const wer = src.length ? errors / src.length : (out.length ? 1 : 0);
  const onsetShift = src.length && out.length ? round(out[0].start - src[0].start) : null;
  // stretches of consecutive changed words (one matching word in between does not break a stretch)
  const spans = [];
  let cur = null; let gap = 0;
  for (const o of ops) {
    if (o.op === 'same') {
      if (cur) { gap++; if (gap > limits.context) { spans.push(cur); cur = null; } }
      continue;
    }
    gap = 0;
    if (!cur) cur = { changed: 0, source: [], output: [], from: null, to: null };
    cur.changed++;
    if (o.src) cur.source.push(o.src.token);
    if (o.out) cur.output.push(o.out.token);
    const t0 = o.out?.start ?? o.src?.start; const t1 = o.out?.end ?? o.src?.end;
    cur.from = cur.from === null ? t0 : Math.min(cur.from, t0);
    cur.to = cur.to === null ? t1 : Math.max(cur.to, t1);
  }
  if (cur) spans.push(cur);
  const shaped = spans.map(s => ({ from: round(Math.max(0, s.from)), to: round(s.to), changed: s.changed, source: s.source.join(' '), output: s.output.join(' ') }));
  const longRuns = shaped.filter(s => s.changed >= limits.run);
  const onsetBad = onsetShift !== null && Math.abs(onsetShift) > limits.passOnset;
  let decision = 'pass';
  if (wer > limits.failWer || (onsetShift !== null && Math.abs(onsetShift) > limits.failOnset)) decision = 'fail';
  else if (wer > limits.passWer || longRuns.length || onsetBad) decision = 'listen';
  const reasons = [];
  if (wer > limits.passWer) reasons.push(`词错率 ${(wer * 100).toFixed(0)}%`);
  for (const s of longRuns) reasons.push(`${s.from}–${s.to} 秒连续 ${s.changed} 个词不同：原片“${s.source}”/成片“${s.output}”`);
  if (onsetBad) reasons.push(`开口时间差 ${onsetShift > 0 ? '+' : ''}${onsetShift} 秒`);
  return { decision, wer: round(wer, 3), sourceWords: src.length, outputWords: out.length, errors, onsetShift, spans: shaped, reasons };
}

export const WORDS_LABEL = Object.freeze({ pass: '台词逐词对上', listen: '有对不上的片段，要用户听', fail: '台词被改（重配音），不能采用' });

export function wordsMarkdown(segment, result, { output, source, sourceStart, sourceEnd }) {
  const lines = [`# ${segment} 台词比对：${WORDS_LABEL[result.decision]}`, '',
    `- 成片：${output}`, `- 原片：${source}（${sourceStart}–${sourceEnd ?? '结尾'} 秒）`,
    `- 原片 ${result.sourceWords} 词，成片 ${result.outputWords} 词，不同 ${result.errors} 处，词错率 ${(result.wer * 100).toFixed(1)}%`,
    `- 开口时间差：${result.onsetShift === null ? '无法计算' : `${result.onsetShift} 秒（成片减原片）`}`,
    '- 说明：两边用同一个本地模型转写，单个词的差异多半是听错；连续多个词不同才像改词。是否改词仍以用户听为准。', ''];
  if (result.reasons.length) lines.push('## 原因', '', ...result.reasons.map(r => `- ${r}`), '');
  if (result.spans.length) {
    lines.push('## 不同的片段（成片秒数）', '', '| 秒 | 不同词数 | 原片 | 成片 |', '|---|---|---|---|');
    for (const s of result.spans) lines.push(`| ${s.from}–${s.to} | ${s.changed} | ${s.source || '（无）'} | ${s.output || '（无）'} |`);
    lines.push('');
  }
  return `${lines.join('\n')}\n`;
}

function round(x, d = 2) { return Math.round(x * 10 ** d) / 10 ** d; }
