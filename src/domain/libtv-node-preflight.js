import { lintPrompt } from './prompt-lint.js';

// Pure pre-submit "platform physical" for a LibTV video node readback (`libtv node <id>` JSON).
// Encodes platform limits we hit by paying for them (2026-11-10..13 retrospective,
// docs/research/retro-2026-11-12-两日视频复盘.md). BLOCK = known to fail before/at submit;
// WARN = known risk worth a human look. It never authorizes or submits anything.

export const PLATFORM_LIMITS = Object.freeze({
  audioExtensions: ['mp3', 'wav'],
  audioDurationSec: [1.7, 30],
  imageAspect: [0.4, 2.5],
  imageMinShortSide: 300,
  maxImages: 9,
  maxVideos: 3,
  maxAudios: 3,
  mixedMaxDurationSec: 15,
  mixedReferenceVideoMaxSec: 15,
  videoEditMaxDurationSec: 30
});

// Output-duration ceiling per model family, from `libtv model <name>` schema (2026-11-17):
// Seedance 2.5 / Flash / 样片模式 4–30 s, Wan 3.0 / Wan 3.0 Prime 2–30 s, Seedance 2.0 VIP / Fast / Mini 4–15 s.
// User 2026-11-17: “更新规则按模型上限”, then capped it: “还是20秒，30秒如果错了，亏损太大”.
// So the per-segment ceiling is min(model schema, 20 s). Unknown models keep the conservative 15 s.
// MAGI-2: `libtv model MAGI-2` schema checked 2026-11-24, duration 4–30 s in every mode; user approved
// applying the same 20 s cap ("改一行代码，按 20 秒走", 星艺亮收腹裤 v3).
export const MODEL_MAX_DURATION_SEC = Object.freeze([
  { pattern: /seedance\s*2\.5|star-video2\.5/i, maxSec: 20 },
  { pattern: /\bwan\s*3\.0|wanx3\.0/i, maxSec: 20 },
  { pattern: /\bmagi-?\s*2\b/i, maxSec: 20 },
  // HappyWan / HappyWan-Prime: `libtv model happywan` schema checked 2026-12-07, duration 2–45 s,
  // mixed2video reference videos 2–45 s each (45 s total); same 20 s user cap (用户 2026-12-07“按20秒切”).
  { pattern: /happy\s*wan/i, maxSec: 20 },
  { pattern: /seedance\s*2\.0|star-?video\s*2(?!\.5)|star-video2(?!\.5)/i, maxSec: 15 }
]);

export function maxOutputDurationFor(model) {
  const name = String(model ?? '');
  return MODEL_MAX_DURATION_SEC.find(({ pattern }) => pattern.test(name))?.maxSec ?? PLATFORM_LIMITS.mixedMaxDurationSec;
}

// Reference-video ceiling in mixed2video. Only models whose schema allows longer references are
// listed; the rest keep 15 s. HappyWan's reference may match the 20 s output it is edited into.
const MIXED_REFERENCE_VIDEO_MAX_SEC = Object.freeze([
  { pattern: /happy\s*wan/i, maxSec: 20 }
]);

export function maxMixedReferenceVideoFor(model) {
  const name = String(model ?? '');
  return MIXED_REFERENCE_VIDEO_MAX_SEC.find(({ pattern }) => pattern.test(name))?.maxSec ?? PLATFORM_LIMITS.mixedReferenceVideoMaxSec;
}

// A hit is negated when its clause (text since the last ，。；！？、 or newline) contains a negation word.
const NEGATION = /(不|没|别|禁止|避免|无|勿|never|\bno\b|\bnot\b|without)/i;
const CLAUSE_BREAK = /[，。；！？、,.;!?\n]/;
// Only the case that actually got blocked: pulling the product bra down to show a second bra beneath it.
// Lifting a T-shirt to show the product bra, or a lace top under a blazer, is fine and not flagged.
const INNER_LAYER_PATTERNS = [/里层/g, /拉到胸下/g, /往下(翻开|拉开)/g, /露出里面那件/g];

export const VOICE_TEMPLATE = '这段原声是成片唯一的声音和唯一的说话来源，逐字照原声，不改词、不重配、不增不减不重复';
const VOICE_ONLY = /唯一的?(?:声音|说话来源|人声)|only (?:speech|voice) source/i;
const VOICE_VERBATIM = /逐字|word for word|verbatim/i;
// five or more English words in a row, e.g. a quoted line of dialogue
const ENGLISH_RUN = /[A-Za-z][A-Za-z'’]*(?:[\s,]+[A-Za-z'’]+){4,}/g;
// product print words and model/technical names are not dialogue
const PRINT_WORDS = /^(?:(?:muah|xoxo|love|kiss|muapu|magi|seedance|wan|prime|depth|video|node|mp3|wav|png|i|v)[\s,]*)+$/i;

function extOf(url) {
  const clean = String(url ?? '').split('?')[0];
  const dot = clean.lastIndexOf('.');
  return dot === -1 ? '' : clean.slice(dot + 1).toLowerCase();
}

function looksDerived(label) {
  return /深度|depth|分镜|keyframe|kf\d|成片|gen|生成|返工|R\d/i.test(String(label ?? ''));
}

function unnegatedHits(prompt, pattern) {
  const hits = [];
  for (const match of prompt.matchAll(pattern)) {
    let start = match.index;
    while (start > 0 && !CLAUSE_BREAK.test(prompt[start - 1])) start -= 1;
    const clause = prompt.slice(start, match.index);
    if (!NEGATION.test(clause)) hits.push(prompt.slice(Math.max(0, match.index - 8), match.index + match[0].length + 8));
  }
  return hits;
}

export function preflightLibTvNode(readback) {
  const data = readback?.data ?? readback;
  if (!data || typeof data !== 'object') throw new TypeError('readback must be the JSON printed by `libtv node <id>`');
  const params = data.params ?? {};
  const settings = params.settings ?? {};
  const images = params.imageList ?? [];
  const videos = params.videoList ?? [];
  const audios = params.audioList ?? [];
  const prompt = String(params.prompt ?? '');
  const findings = [];
  const add = (level, code, message, ref) => findings.push({ level, code, message, ...(ref ? { ref } : {}) });

  // 12 images was accepted at submit on 2026-11-12 (src08 seg02-kf), so this stays a warning.
  if (images.length > PLATFORM_LIMITS.maxImages) add('WARN', 'too_many_images', `${images.length} images bound; documented limit ${PLATFORM_LIMITS.maxImages}`);
  if (videos.length > PLATFORM_LIMITS.maxVideos) add('BLOCK', 'too_many_videos', `${videos.length} videos bound; limit ${PLATFORM_LIMITS.maxVideos}`);
  if (audios.length > PLATFORM_LIMITS.maxAudios) add('BLOCK', 'too_many_audios', `${audios.length} audios bound; limit ${PLATFORM_LIMITS.maxAudios}`);
  if (images.length > 5) add('WARN', 'many_images', `${images.length} images; 1–5 is the most stable range, extra images tend to conflict`);

  for (const audio of audios) {
    const ref = `${audio.nodeId ?? '?'} ${audio.label ?? ''}`.trim();
    const ext = extOf(audio.url);
    if (!PLATFORM_LIMITS.audioExtensions.includes(ext)) {
      add('BLOCK', 'audio_format', `audio is .${ext || '?'}; LibTV accepts mp3/wav only (m4a is misreported as a compliance failure)`, ref);
    }
    const [min, max] = PLATFORM_LIMITS.audioDurationSec;
    if (typeof audio.durationSec === 'number' && (audio.durationSec < min || audio.durationSec > max)) {
      add('BLOCK', 'audio_duration', `audio ${audio.durationSec}s outside ${min}–${max}s`, ref);
    }
  }

  for (const image of images) {
    const ref = `${image.nodeId ?? '?'} ${image.label ?? ''}`.trim();
    if (typeof image.width !== 'number' || typeof image.height !== 'number') { add('WARN', 'image_size_unknown', 'image width/height missing from readback', ref); continue; }
    const aspect = image.width / image.height;
    const [lo, hi] = PLATFORM_LIMITS.imageAspect;
    if (aspect < lo || aspect > hi) add('BLOCK', 'image_aspect', `aspect ${aspect.toFixed(2)} (${image.width}×${image.height}) outside ${lo}–${hi}`, ref);
    if (Math.min(image.width, image.height) < PLATFORM_LIMITS.imageMinShortSide) add('BLOCK', 'image_too_small', `short side ${Math.min(image.width, image.height)}px < ${PLATFORM_LIMITS.imageMinShortSide}px`, ref);
  }

  const mode = String(params.modeType ?? '');
  const duration = Number(settings.duration ?? 0);
  const outputMax = maxOutputDurationFor(params.model);
  if (mode === 'mixed2video' && duration > outputMax) add('BLOCK', 'duration', `mixed2video ${duration}s > ${outputMax}s for ${params.model ?? 'unknown model'}`);
  // User, 2026-11-12 (src08): short references were the real cause of "violations"; keep every reference and output ≥4s.
  if (duration > 0 && duration < 4) add('BLOCK', 'duration_short', `output ${duration}s < 4s minimum`);
  for (const media of [...videos, ...audios]) {
    if (typeof media.durationSec === 'number' && media.durationSec < 4) {
      add('WARN', 'reference_short', `reference is ${media.durationSec}s; references under 4s have been rejected as "violations" — merge it into a longer piece`, `${media.nodeId ?? '?'} ${media.label ?? ''}`.trim());
    }
  }
  for (const video of videos) {
    const ref = `${video.nodeId ?? '?'} ${video.label ?? ''}`.trim();
    const limit = mode === 'videoEdit2video' ? PLATFORM_LIMITS.videoEditMaxDurationSec : maxMixedReferenceVideoFor(params.model);
    if (typeof video.durationSec === 'number' && video.durationSec > limit) add('BLOCK', 'video_duration', `video ${video.durationSec}s > ${limit}s for ${mode || 'this mode'}`, ref);
    if (!looksDerived(video.label)) {
      add('WARN', 'real_person_source', 'looks like raw real-person footage: Seedance compliance often blocks it (needs character-library registration). Have a depth or keyframe route ready', ref);
    }
  }

  for (const pattern of INNER_LAYER_PATTERNS) {
    for (const hit of unnegatedHits(prompt, pattern)) add('WARN', 'inner_layer_exposure', `prompt may describe an exposed inner layer (moderation blocked this 3×): “…${hit}…”`);
  }
  // MAGI-2 re-voices a segment bound to the original voice now and then (2026-11-27 ① S1 v1, ② S1 v3).
  // The one single-variable fix on record: writing the bound voice as the only speech source, word for word
  // (① S1 v1 → v2, nothing else changed, words went from garbled to exact). Quoted English lines in the prompt
  // came with one re-voiced take (② S1 v5) but also with takes that shipped (③ S1/S4), so they only warn.
  if (/\bmagi-?\s*2\b/i.test(String(params.model ?? '')) && audios.length) {
    if (!(VOICE_ONLY.test(prompt) && VOICE_VERBATIM.test(prompt))) {
      add('BLOCK', 'voice_ownership', `bound voice is not written as the only speech source: add “${VOICE_TEMPLATE}” (生产经验第 35 条)`);
    }
    const quoted = (prompt.match(ENGLISH_RUN) ?? []).filter(run => !PRINT_WORDS.test(run.trim()));
    if (quoted.length) add('WARN', 'quoted_dialogue', `prompt quotes spoken English (“${quoted[0].slice(0, 60)}”); with a bound voice the model may read the quote instead — describe actions in Chinese and leave the words to the voice`);
  }
  if (/\btodo\b/i.test(prompt)) add('BLOCK', 'todo_token', 'prompt contains "todo"; the platform intercepts it (use "el día entero" etc.)');
  for (const finding of lintPrompt(prompt, { durationSec: duration })) add(finding.level, finding.code, finding.message);

  // MAGI-2 has only 1080p on LibTV; user 2026-11-29: “magi默认就是1080p”.
  const isMagi = /\bmagi-?\s*2\b/i.test(String(params.model ?? ''));
  const defaultResolution = isMagi ? '1080p' : '480p';
  if (settings.resolution && String(settings.resolution).toLowerCase() !== defaultResolution) add('WARN', 'resolution', `resolution ${settings.resolution}; project default is ${defaultResolution} for ${isMagi ? 'MAGI-2' : 'this model'} unless the user asked`);
  if (settings.enableSound && settings.enableSound !== 'on') add('WARN', 'sound_off', 'sound is off; default is on, and sound must come from generation');

  const blocks = findings.filter(({ level }) => level === 'BLOCK').length;
  return {
    kind: 'libtv_node_preflight',
    nodeKey: readback?.nodeKey ?? null,
    model: params.model ?? null,
    modeType: mode || null,
    counts: { images: images.length, videos: videos.length, audios: audios.length },
    pass: blocks === 0,
    blocks,
    warnings: findings.length - blocks,
    findings,
    note: 'Pre-submit check only. Passing does not authorize a paid submit.'
  };
}

// Acceptance card → upscale gate. A card is markdown with "- [x] …" items.
// Every item must be ticked, and it must include a ticked frame-by-frame check and a ticked listen check.
export const REQUIRED_GATE_ITEMS = Object.freeze([
  { code: 'frame_check', pattern: /逐帧|frame-by-frame|10\s*帧/i, label: '逐帧检查（≥10 帧/秒）' },
  { code: 'audio_listened', pattern: /声音已听|听过声音|listened/i, label: '声音已听过一遍' }
]);

export function evaluateUpscaleGate(markdown) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const items = lines
    .map(line => line.match(/^\s*[-*]\s*\[( |x|X)\]\s*(.+)$/))
    .filter(Boolean)
    .map(([, mark, text]) => ({ checked: mark.toLowerCase() === 'x', text: text.trim() }));
  const findings = [];
  if (items.length === 0) findings.push({ code: 'no_items', message: 'card has no "- [ ]" items' });
  for (const item of items) if (!item.checked) findings.push({ code: 'unchecked', message: `not ticked: ${item.text}` });
  for (const required of REQUIRED_GATE_ITEMS) {
    if (!items.some(item => item.checked && required.pattern.test(item.text))) {
      findings.push({ code: required.code, message: `missing ticked item: ${required.label}` });
    }
  }
  return { kind: 'upscale_gate', pass: findings.length === 0, items: items.length, checked: items.filter(i => i.checked).length, findings };
}
