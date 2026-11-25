// Local listening aid for the review card (no external model): turns the local
// transcription + prosody measurements of a checked film into concrete spans a
// person should listen to, and times for a lip strip a picture reviewer can read.
// Pure: no I/O.  Measurements are proxies — they narrow what the user listens to,
// they never pass emotion or voice on their own (生产经验第 26 条、第 25 条第 6 点).

export const LISTEN_THRESHOLDS = Object.freeze({
  calibration: 'uncalibrated: starting values, adjust after real projects',
  cutoffSeconds: 0.25,     // a line ending this close before a seam or the film end may be cut off
  acrossSeconds: 0.3,      // a line must start this much before a seam to count as crossing it (whisper starts words early; 2026-11-22 收腹裤实测 0.27s 误报)
  monotoneSemitones: 4,    // pitch range (p90-p10) below this = flat delivery candidate (念稿感)
  fastCharsPerSec: 7,      // Chinese: faster than this = rushed delivery candidate
  fastWordsPerSec: 5.5,    // English, Spanish …: words per second (TikTok talkers run 4–5; 2026-11-23 复刻#7 原声 4–5.2 全被误标)
  lipSpeakingSamples: 6,
  lipSilentMinGap: 0.5,
  lipSilentSamples: 3
});

const round2 = v => Math.round(v * 100) / 100;

/**
 * lines: prosody_pull.py "lines" ([{start,end,text,chars_per_sec,pitch_range_semitones,gap_to_next}]).
 * comparison: its "comparison" ({char_diff:{多,少,改}}) when expected lines were given.
 * seamTimes: segment boundaries in film seconds; duration: film length.
 */
export function audioFindings({ lines = [], comparison = null, seamTimes = [], duration }, t = LISTEN_THRESHOLDS) {
  const ends = [...seamTimes, duration].filter(Number.isFinite);
  const cutoffs = [];
  for (const l of lines) {
    const across = seamTimes.find(s => l.start < s - t.acrossSeconds && l.end > s + 0.05);
    if (across !== undefined) { cutoffs.push({ start: l.start, end: l.end, text: l.text, why: `这句跨过了 ${across}s 的段落接缝，可能被切开` }); continue; }
    const edge = ends.find(e => l.end <= e + 0.05 && e - l.end <= t.cutoffSeconds);
    if (edge !== undefined) cutoffs.push({ start: l.start, end: l.end, text: l.text, why: `这句在 ${edge}s 段尾前 ${round2(edge - l.end)}s 才说完，可能没说完就被切断` });
  }
  const monotone = lines.filter(l => l.pitch_range_semitones === null || l.pitch_range_semitones < t.monotoneSemitones)
    .map(l => ({ start: l.start, end: l.end, text: l.text, why: l.pitch_range_semitones === null ? '音高没测出（可能被音乐盖住）' : `语调起伏只有 ${l.pitch_range_semitones} 半音，可能像念稿` }));
  const fast = lines.filter(l => l.chars_per_sec > (l.unit === '词' ? t.fastWordsPerSec : t.fastCharsPerSec))
    .map(l => ({ start: l.start, end: l.end, text: l.text, why: `每秒 ${l.chars_per_sec} ${l.unit ?? '字'}，偏快，可能像赶稿` }));
  const diff = comparison?.char_diff ?? null;
  const wordsChanged = diff ? diff['多'] + diff['少'] + diff['改'] : null;

  // voice: the first line of every segment, so the user can compare voices across segments
  const bounds = [0, ...seamTimes, duration];
  const voiceSamples = [];
  for (let k = 0; k + 1 < bounds.length; k += 1) {
    const first = lines.find(l => l.start >= bounds[k] - 0.05 && l.start < bounds[k + 1]);
    if (first) voiceSamples.push({ start: first.start, end: first.end, text: first.text, why: `第 ${k + 1} 段第一句：和其他段比，是不是同一个人的声音` });
  }

  // lip strip: mid-points of some lines (mouth should move) and of long pauses (mouth should rest)
  const step = Math.max(1, Math.floor(lines.length / t.lipSpeakingSamples));
  const speaking = lines.filter((_, i) => i % step === 0).slice(0, t.lipSpeakingSamples).map(l => round2((l.start + l.end) / 2));
  const silent = lines.filter(l => (l.gap_to_next ?? 0) >= t.lipSilentMinGap).slice(0, t.lipSilentSamples).map(l => round2(l.end + l.gap_to_next / 2));

  return { cutoffs, monotone, fast, diff, wordsChanged, voiceSamples, lipTimes: { speaking, silent } };
}

/** Hints for the four audio rows of the review card. */
export function audioHints(f, lipFile) {
  const list = arr => arr.map(x => `${x.start}–${x.end}s「${x.text}」${x.why}`).join('；');
  return {
    lines: [
      f.diff ? `逐字比对：多 ${f.diff['多']} 字、少 ${f.diff['少']} 字、改 ${f.diff['改']} 字（本地转写有同音错字，差异处要听）` : '没给台词定稿，只做了转写，见 audio/prosody.md',
      f.cutoffs.length ? `可能被切断：${list(f.cutoffs)}` : '没有发现被接缝或段尾切断的句子'
    ].join('；'),
    emotion: f.monotone.length || f.fast.length ? `重点听：${list([...f.monotone, ...f.fast])}` : '每句语调起伏都在正常范围（只是测量，仍要听）',
    lipsync: lipFile ? `看 ${lipFile}：说话时嘴在动、停顿时嘴闭着（时间见 audio/listen.md）` : '',
    voice: f.voiceSamples.length ? `对比听：${list(f.voiceSamples)}` : ''
  };
}

/** Spans worth sending to the user, merged and in time order. */
export function listenSpans(f) {
  const all = [...f.cutoffs, ...f.monotone, ...f.fast, ...f.voiceSamples].map(x => ({ start: x.start, end: x.end, why: x.why, text: x.text }));
  all.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const s of all) {
    const last = merged.at(-1);
    if (last && s.start <= last.end + 0.1) { last.end = Math.max(last.end, s.end); if (!last.why.includes(s.why)) last.why += `；${s.why}`; }
    else merged.push({ ...s });
  }
  return merged;
}

export function listenMarkdown({ lines, findings, spans, lipStrip }) {
  const out = ['# 本地听写结果（不接外部模型）', '',
    '本地转写和语调测量，只是帮人缩小要听的范围：情绪和音色仍要用户听；转写有同音错字（品牌词、专业词尤其多）。', ''];
  out.push('## 要发给用户听的片段', '');
  if (spans.length) spans.forEach(s => out.push(`- ${s.start}–${s.end}s「${s.text}」：${s.why}`));
  else out.push('- 没有标出的片段；仍建议用户完整听一遍。');
  if (findings.diff) out.push('', `## 逐字比对`, '', `多 ${findings.diff['多']} 字、少 ${findings.diff['少']} 字、改 ${findings.diff['改']} 字。详情见 prosody.md。`);
  if (lipStrip) {
    out.push('', '## 口型连拍', '', `${lipStrip.file}：从左到右，前 ${lipStrip.speaking.length} 格是说话中（嘴应该在动），后 ${lipStrip.silent.length} 格是停顿中（嘴应该闭着）。`,
      `每格时间（秒）：${[...lipStrip.speaking, ...lipStrip.silent].join(' ')}`);
  }
  out.push('', '## 逐句', '', '| 起止秒 | 转写 | 字/秒 | 语调起伏（半音） |', '|---|---|---|---|');
  lines.forEach(l => out.push(`| ${l.start}–${l.end} | ${l.text} | ${l.chars_per_sec} | ${l.pitch_range_semitones ?? '未测出'} |`));
  return `${out.join('\n')}\n`;
}
