import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { registerArtifact } from '../src/services/intake-service.js';
import { autoLockArtifact } from '../src/services/review-service.js';

const root = resolve(process.argv[2] || '.');
const mode = process.argv[3];
const projectId = 'mom-bra-first34-koc-remake-001';
const segmentId = 'segment-004';
const contractId = 'segment-004-full-replacement-contract-v1';
const sourceAuthorityId = 'source-001-first34-full-replacement-scope-v3';
const sourceFactsId = 'source-facts-v7-281581985b98';
const identityId = 'identity-reference-face-closeup-001';
const productId = 'product-reference-reviewed-001';
const nl = String.fromCharCode(10);

const rows = [
  { id: 'SF015', code: '015', face: true, product: true, control: 'segment-004-SF015-face-product-brand-mask-reference-v5', start: 818, end: 849, description: '主讲人的可见旧脸与黑色外层衣物前手持的浅色旧内衣。' },
  { id: 'SF016', code: '016', face: true, product: true, control: 'segment-004-SF016-face-product-brand-mask-reference-v5', start: 849, end: 896, description: '主讲旧脸和手持旧内衣；画中画中的另一张旧脸、黑色旧内衣，以及被遮挡的 Qiafuren/恰夫人旧品牌字。' },
  { id: 'SF017', code: '017', face: true, product: true, control: 'segment-004-SF017-face-product-brand-mask-reference-v5', start: 896, end: 1019, description: '主讲人的可见旧脸和手持浅色旧内衣；右侧或中部的非品牌尺寸清单必须原样保留。' },
  { id: 'SF018', code: '018', face: true, product: false, control: 'segment-004-SF018-face-product-brand-mask-reference-v5', start: 1019, end: 1020, description: '最后一帧侧身画面中可见的旧脸；浅色普通上衣、字幕和背景不属于产品目标。' }
];

async function readJson(path) {
  return JSON.parse(await readFile(join(root, path), 'utf8'));
}

async function writeJson(path, value) {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), JSON.stringify(value, null, 2) + nl, 'utf8');
}

async function writeText(path, value) {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), value, 'utf8');
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function locked(state, id) {
  const artifact = state.artifacts.find(item => item.id === id && item.status === 'locked');
  if (!artifact) throw new Error('locked artifact is required: ' + id);
  return artifact;
}

function unitId(index) {
  return 'segment-004-unit-' + String(index + 1).padStart(3, '0') + '-mask-v2';
}

function promptFor(row) {
  const targetText = [
    row.face ? '可辨认旧脸' : null,
    row.product ? '实际可辨认旧内衣' : null,
    row.id === 'SF016' ? '可读旧品牌字' : null
  ].filter(Boolean).join('、');
  const identity = row.face
    ? '@素材[' + identityId + '] 只提供所有可见女性脸的新身份、稳定五官比例和肤色观感；不得改变发际线、头发、耳朵、脖子、身体、普通衣物、产品、表情节奏、口型、光线、构图或声音。'
    : '';
  const product = row.product
    ? '@素材[' + productId + '] 只提供我方肤色米杏内衣的罩杯、前部网纱领口、七档调节扣、肩带、侧围、背部多排扣、材质和颜色；不得迁移白底、摆放方式或任何文字，也不得改变手、皮肤、普通衣物、字幕、背景或声音。'
    : '';
  const faceChange = row.face
    ? '将马赛克覆盖的每一张实际可见旧脸替换为同一新身份。'
    : '本行没有可见旧脸目标；不得凭空添加或替换人脸。';
  const productChange = row.product
    ? '将马赛克覆盖的每一处实际旧内衣替换为我方肤色米杏七档调节扣内衣，并沿用原有位置、尺度、运动、前后遮挡、手指接触和阴影关系。'
    : '本行没有实际露出旧内衣目标；不得从普通衣物、皮肤或口播语义猜测、添加或展示内衣。';
  const brandChange = row.id === 'SF016'
    ? '画中画内马赛克覆盖的 Qiafuren/恰夫人旧品牌字不得复原、不得替换成任何新品牌；该原位置保留为空白或无文字的中性底色。画中画内不含品牌的既有通用卖点小字、主画面字幕和背景不得改写。'
    : '不得新增品牌名、未获准广告词、文字、水印或字幕。';
  return [
    '@素材[' + row.control + '] 是本次画面的视觉控制视频，只负责原有帧顺序、节奏、画幅、裁切、构图、机位、运镜、身体动作、手部接触、普通衣物、背景、灯光和已有字幕/非品牌信息的位置。视频中的' + targetText + '均已被贴边马赛克遮挡；这些马赛克区域不是旧身份、旧产品或旧品牌外观的来源，绝不复原、猜测或保留被遮挡的旧内容。',
    identity,
    product,
    faceChange + productChange + brandChange,
    '重点处理：' + row.description + '严格保持未遮挡的普通衣物、手、皮肤、背景、灯光、已有字幕、非品牌尺寸清单、镜头、帧顺序、口型、视线和动作时序，不扩张修改到衣物遮住的部位。生成自然、清晰、与可见口型匹配的中文口播和轻微室内环境声；不得提及或生成旧品牌名。'
  ].filter(Boolean).join(nl) + nl;
}

async function buildContract() {
  const prior = await readJson('segments/segment-003-contract-v6.json');
  const sourceFacts = await readJson('planning/source-facts/source-facts-v7-281581985b98.json');
  const timingByRowId = new Map(sourceFacts.timeline.map(row => [row.rowId, row]));
  const input = {
    id: contractId,
    segmentId,
    revision: 1,
    rubricId: prior.rubric.id,
    immutableConstraints: [
      '只处理锁定源片 27.266667–34.000000 秒（帧 818–1019）；源时序、帧数、切点、画幅、裁切和播放速度不可改变。',
      '执行单元必须精确对应当前锁定 ' + sourceFactsId + ' 的 SF015–SF018 四条连续事实行；每一条只允许一个生成镜头，之后按原时码确定性拼接。',
      '所有可辨认旧脸和实际可辨认旧内衣均使用贴边马赛克遮挡后替换；SF015/SF016/SF017 为脸与产品，SF018 为脸-only。不得将手、黑色外层衣物、浅色普通上衣、字幕、非品牌尺寸清单或背景替换为产品。',
      'SF016 的主画面脸/手持内衣、画中画脸/黑色内衣与 Qiafuren/恰夫人旧品牌字都是目标；旧品牌字不得生成新品牌，原位置只保留空白或无文字中性底色。画中画非品牌通用卖点小字与 SF017 非品牌尺寸清单均为保护像素。',
      '每个生成节点必须 enableSound=on 并生成原生音频。当前 Seedance 2.5 的 videoEdit2video 无运行时音频槽，因此不得把无绑定音频误写成关闭音频；也不得声称生成音轨是原 AAC 的逐样本拷贝。'
    ],
    executionUnits: rows.map((row, index) => {
      const timing = timingByRowId.get(row.id);
      if (!timing) throw new Error('missing source-fact timing for ' + row.id);
      return {
        id: unitId(index),
        sourceFactRowId: row.id,
        startSec: timing.startSec,
        endSec: timing.endSec,
        sourceFrameStartInclusive: row.start,
        sourceFrameEndExclusive: row.end,
        generationShotCount: 1
      };
    }),
    assetResponsibilities: prior.assetResponsibilities,
    audioExecutionPlan: {
      ...prior.audioExecutionPlan,
      rationale: 'The user explicitly requires generated audio to remain enabled globally and for this project. The selected videoEdit2video route uses native generated audio with no runtime audio upload.'
    },
    executionControl: { ...prior.executionControl, plannedShotCount: rows.length },
    allowedStrategies: prior.allowedStrategies,
    attemptPolicy: prior.attemptPolicy,
    completionEvidence: [
      'Gate 5 exact coverage-ledger audit passes every segment-004 old-face, exposed-product and SF016 old-brand target, and verifies the SF016 non-brand PIP claims plus SF017 size list remain protected.',
      'The four output units retain source fact boundaries SF015–SF018 and deterministically concatenate to frames 818–1019 without a missing, duplicated or retimed frame.',
      'Each future prepared node must read back Seedance 2.5 videoEdit2video, enableSound=on, adaptive ratio, automatic duration and 480p; SF015/SF016/SF017 bind both replacement face and product, while SF018 binds only the replacement face.',
      'No paid generation is submitted until each exact LibTV canvas node, media bindings, prompt, modeType, enableSound=on, adaptive duration, ratio and resolution are read back and the user reviews the current node.'
    ]
  };
  await writeJson('planning/segment-004-contract-v1-input.json', input);
}

async function buildUnits() {
  const state = await readJson('project-state.json');
  const sourceFacts = locked(state, sourceFactsId);
  const contract = locked(state, contractId);
  const identity = locked(state, identityId);
  const product = locked(state, productId);
  const executionControl = (await readJson('segments/segment-004-contract-v1.json')).executionControl;
  for (const [index, row] of rows.entries()) {
    const control = locked(state, row.control);
    const id = unitId(index);
    const promptPath = 'prompts/' + id + '/source-prompt.txt';
    const sourcePrompt = promptFor(row);
    const images = [
      ...(row.face ? [{ id: identityId, role: 'identity', path: identity.path, sha256: identity.sha256 }] : []),
      ...(row.product ? [{ id: productId, role: 'product', path: product.path, sha256: product.sha256 }] : [])
    ];
    const mediaResponsibilities = {
      [row.control]: {
        controls: ['source frame order', 'composition', 'camera', 'body action', 'hands and contact timing', 'existing captions and non-brand text'],
        mustNotControl: ['old facial identity', 'old bra structure', 'old product material', 'old brand word', 'new brand text', 'generated audio identity']
      },
      ...(row.face ? { [identityId]: { controls: ['replacement facial identity', 'facial proportions', 'skin appearance'], mustNotControl: ['hair', 'body', 'clothes', 'product', 'background', 'timing', 'audio'] } } : {}),
      ...(row.product ? { [productId]: { controls: ['replacement bra structure', 'beige material', 'mesh neckline', 'seven-level adjustment closure'], mustNotControl: ['hands', 'skin', 'ordinary clothes', 'captions', 'non-brand text', 'background', 'white product-photo background', 'audio'] } } : {})
    };
    const unit = {
      schemaVersion: 1,
      id,
      projectId,
      segmentId,
      sourceFactRowId: row.id,
      model: 'Seedance 2.5',
      operation: 'source_modification',
      generationContract: { modeType: 'videoEdit2video', ratio_auto: 'adaptive', duration_auto: 0, resolution: '480p', enableSound: true, paidGenerationSubmitted: false },
      targets: { face: row.face, product: row.product },
      sourceVideo: { id: row.control, path: control.path, sha256: control.sha256, derivedFromArtifactId: sourceAuthorityId, canvasNodeName: 's004-' + row.code + '-control-mask-v5' },
      images,
      prompt: { path: promptPath, sha256: sha256(sourcePrompt) },
      sourceFactAnalysis: { id: sourceFacts.id, sha256: sourceFacts.sha256 },
      segmentContract: { id: contract.id, sha256: contract.sha256 },
      canvasPreparation: { uploadAuthorized: false },
      audioPlan: { strategy: 'native_generate', runtimeUpload: false, generateAudio: true, enableSound: true },
      outputCore: { sourceFrameStartInclusive: row.start, sourceFrameEndExclusive: row.end, transportFrameStartInclusive: 0, transportFrameEndExclusive: row.end - row.start },
      mediaResponsibilities,
      executionControlContract: executionControl
    };
    await writeText(promptPath, sourcePrompt);
    await writeJson('planning/execution-units/' + id + '.json', unit);
  }
}

async function buildPackageRegistrations() {
  for (const [index] of rows.entries()) {
    const id = unitId(index);
    await writeJson('planning/registration/source-modification-package-' + id + '.json', {
      id: 'source-modification-package-' + id,
      type: 'execution_package',
      segmentId,
      executionUnitId: id,
      revision: 1,
      status: 'draft',
      path: 'prompts/' + id + '/source-modification-package.json'
    });
  }
}

async function registerControls() {
  const descriptors = await readJson('planning/registrations/segment-004-face-product-brand-mask-controls-v5.json');
  for (const descriptor of descriptors) {
    const artifact = await registerArtifact(root, descriptor);
    await autoLockArtifact(
      root,
      artifact.id,
      'system: v5 local control passed source checks plus independent visual and integrity reviews; no LibTV upload, node creation, or generation'
    );
  }
}

if (mode === 'contract') await buildContract();
else if (mode === 'units') await buildUnits();
else if (mode === 'registration') await buildPackageRegistrations();
else if (mode === 'register-controls') await registerControls();
else throw new Error('usage: node scripts/build-segment-004-mask-v2-artifacts.mjs <project-root> <contract|units|registration|register-controls>');
