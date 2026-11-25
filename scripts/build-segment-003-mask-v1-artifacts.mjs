import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const mode = process.argv[3];
const revision = Number(process.argv[4] ?? '1');
if (!Number.isInteger(revision) || revision < 1) throw new Error('revision must be a positive integer');
const projectId = 'mom-bra-first34-koc-remake-001';
const segmentId = 'segment-003';
const sourceAuthorityId = 'source-001-first34-full-replacement-scope-v3';
const sourceFactsId = 'source-facts-v7-281581985b98';
const contractId = `segment-003-full-replacement-contract-v${revision}`;
const identity = 'identity-reference-face-closeup-001';
const product = 'product-reference-reviewed-001';
// Revisions 4 and 5 were rejected as unregistered local candidates.  The
// next valid successor is v6, which therefore replaces the last locked v3
// lineage without inventing a v4/v5 artifact predecessor.
const maskRevision = revision >= 6 ? 6 : revision >= 4 ? 4 : revision >= 3 ? 3 : 2;
const lockedPredecessorRevision = revision >= 4 ? 3 : revision - 1;

const rows = [
  ['SF009', '009', true, false, 'segment-003-SF009-face-product-mask-reference-v2', [546, 580, 0, 34], '仅替换对镜讲述者的可见旧脸；浅色带领普通上衣、字幕和背景保持不变。'],
  ['SF010', '010', true, false, `segment-003-SF010-face-product-mask-reference-v${maskRevision}`, [580, 667, 0, 87], '所有快切中实际可辨认的旧脸均替换为同一新身份；普通服装、字幕和不同背景均保持不变。'],
  ['SF011', '011', false, true, `segment-003-SF011-face-product-mask-reference-v${maskRevision}`, [667, 702, 0, 35], '仅替换底部画中画内的实际旧内衣；不透明卡通贴纸绝不移除或臆测其下的脸，灰色上衣、字幕和背景保持不变。'],
  ['SF012', '012', true, true, `segment-003-SF012-face-product-mask-reference-v${maskRevision}`, [702, 742, 0, 40], '替换可见旧脸、黑色外层开口内实际可辨认的黑色穿着内衣和浅色手持内衣；手指、黑色外衣、字幕和背景保持不变。'],
  ['SF013', '013', false, true, `segment-003-SF013-face-product-mask-reference-v${maskRevision}`, [742, 789, 0, 47], '替换画面中每一层、每个角度实际可辨认的旧内衣；周围书本、织物、非产品图文、字幕和背景保持不变。'],
  ['SF014', '014', true, true, `segment-003-SF014-face-product-mask-reference-v${maskRevision}`, [789, 818, 0, 29], '替换侧身试穿镜头中的旧脸和浅色外搭开口内实际露出的穿着内衣；浅色外搭、字幕和背景保持不变。']
];

async function json(path) { return JSON.parse(await readFile(join(root, path), 'utf8')); }
async function putJson(path, value) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), `${JSON.stringify(value, null, 2)}\n`, 'utf8'); }
async function putText(path, value) { await mkdir(join(root, path, '..'), { recursive: true }); await writeFile(join(root, path), value, 'utf8'); }
function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
function findLocked(state, id) { const value = state.artifacts.find(item => item.id === id && item.status === 'locked'); if (!value) throw new Error(`locked artifact is required: ${id}`); return value; }
function unitId(index) { return `segment-003-unit-${String(index + 1).padStart(3, '0')}-mask-v${revision}`; }

function sourcePrompt({ rowId, controlId, faceTarget, productTarget, targetDescription }) {
  const masked = [faceTarget ? '可辨认旧脸' : null, productTarget ? '实际可辨认旧内衣' : null].filter(Boolean).join('与');
  const identityAsset = faceTarget ? `\n@素材[${identity}] 只提供所有可见女性脸的新身份、稳定五官比例和肤色观感；不得改变发际线、耳朵、颈部、发型、身体、服装、产品、表情节奏、口型、光线、构图或声音。\n` : '';
  const productAsset = productTarget ? `\n@素材[${product}] 只提供我方肤色米杏内衣的罩杯、前部网纱领口、七档调节扣、肩带、侧围、背部多排扣、材质和颜色；不得迁移白底、摆放方式或任何文字，也不得改变手、皮肤、普通衣物、字幕、背景或声音。\n` : '';
  const faceChange = faceTarget
    ? '将马赛克覆盖的每一张实际可见旧脸替换为同一新身份。'
    : rowId === 'SF011'
      ? '本行没有可见旧脸目标；不得移除、重绘或猜测不透明贴纸下的人脸，也不得凭空生成脸。'
      : '本行没有可见旧脸目标；不得凭空添加或替换人脸。';
  const productChange = productTarget ? '将马赛克覆盖的每一处实际旧内衣替换为我方肤色米杏七档调节扣内衣，并沿用原有位置、尺度、运动、前后遮挡、手指接触和阴影关系。' : '本行没有实际露出旧内衣目标；不得从普通衣物、皮肤或口播语义猜测、添加或展示内衣。';
  return `@素材[${controlId}] 是本次画面的视觉控制视频，只负责原有帧顺序、节奏、画幅、裁切、构图、机位、运镜、身体动作、手部接触、普通衣物、背景、灯光和已有字幕的位置。视频中的${masked}均已被贴边马赛克遮挡；这些马赛克区域不是旧身份或旧产品外观的来源，绝不复原、猜测或保留被遮挡的旧内容。\n${identityAsset}${productAsset}\n${faceChange}${productChange} 重点处理：${targetDescription}。严格保持未遮挡的普通衣物、手、皮肤、背景、灯光、已有字幕、镜头、帧顺序、口型、视线和动作时序，不扩张修改到衣物遮住的部位。生成自然、清晰、与可见口型匹配的中文口播和轻微室内环境声；不得新增品牌名、未获准广告词、文字、水印或字幕。\n`;
}

async function buildContractInput() {
  const prior = await json('segments/segment-002-contract-v1.json');
  const input = {
    id: contractId,
    segmentId,
    revision,
    ...(revision > 1 ? { supersedesArtifactId: `segment-003-full-replacement-contract-v${lockedPredecessorRevision}` } : {}),
    rubricId: prior.rubric.id,
    immutableConstraints: [
      '只处理锁定源片 18.200000–27.266667 秒（帧 546–817）；源时序、帧数、切点、画幅、裁切和播放速度不可改变。',
      `执行单元必须精确对应当前锁定 ${sourceFactsId} 的 SF009–SF014 六条连续事实行；每一条只允许一个生成镜头，之后按原时码确定性拼接。`,
      '所有可辨认旧脸和实际可辨认旧内衣均使用贴边马赛克遮挡后替换；SF009/010 为脸-only，SF011/013 为产品-only，SF012/014 为脸与产品。不得将普通服装、贴纸、手、皮肤、书本、背景或字幕替换为产品。',
      'SF011 的不透明卡通贴纸是受保护像素，不移除、不重绘、不臆测其下的人脸；只处理底部画中画内衣。SF012 的黑色穿着内衣和浅色手持内衣均是产品目标。SF013 的每件可辨认产品层均是产品目标。',
      '每个生成节点必须 enableSound=on 并生成原生音频。当前 Seedance 2.5 的 videoEdit2video 无运行时音频槽，因此不得把无绑定音频误写成关闭音频；也不得声称生成音轨是原 AAC 的逐样本拷贝。'
    ],
    executionUnits: rows.map(([rowId, _code, _face, _product, _control, frames], index) => ({ id: unitId(index), sourceFactRowId: rowId, startSec: frames[0] / 30, endSec: rowId === 'SF014' ? 27.266667 : frames[1] / 30, sourceFrameStartInclusive: frames[0], sourceFrameEndExclusive: frames[1], generationShotCount: 1 })),
    assetResponsibilities: prior.assetResponsibilities,
    audioExecutionPlan: { ...prior.audioExecutionPlan, rationale: 'The user explicitly requires generated audio to remain enabled globally and for this project. The selected videoEdit2video route uses native generated audio with no runtime audio upload.' },
    executionControl: { ...prior.executionControl, plannedShotCount: rows.length },
    allowedStrategies: prior.allowedStrategies,
    attemptPolicy: prior.attemptPolicy,
    completionEvidence: [
      'Gate 5 exact coverage-ledger audit passes every segment-003 face and exposed-product target, and verifies the SF011 sticker is retained without a protected-pixel veto.',
      'The six output units retain source fact boundaries SF009–SF014 and deterministically concatenate to frames 546–817 without a missing, duplicated or retimed frame.',
      'Each future prepared node must read back Seedance 2.5 videoEdit2video, enableSound=on, adaptive ratio, automatic duration and 480p; face-only rows bind only the replacement face, product-only rows bind only the product, and dual-target rows bind both.',
      'No paid generation is submitted until each exact LibTV canvas node, media bindings, prompt, modeType, enableSound=on, adaptive duration, ratio and resolution are read back and the user reviews the current node.'
    ]
  };
  await putJson(`planning/segment-003-contract-v${revision}-input.json`, input);
}

async function buildUnits() {
  const state = await json('project-state.json');
  const sourceFacts = findLocked(state, sourceFactsId);
  const contract = findLocked(state, contractId);
  const identityAsset = findLocked(state, identity);
  const productAsset = findLocked(state, product);
  const executionControl = (await json(`segments/segment-003-contract-v${revision}.json`)).executionControl;
  for (const [index, [rowId, code, faceTarget, productTarget, controlId, frames, targetDescription]] of rows.entries()) {
    const control = findLocked(state, controlId);
    const currentUnitId = unitId(index);
    const promptPath = `prompts/${currentUnitId}/source-prompt.txt`;
    const prompt = sourcePrompt({ rowId, controlId, faceTarget, productTarget, targetDescription });
    await putText(promptPath, prompt);
    const images = [ ...(faceTarget ? [{ id: identity, role: 'identity', path: identityAsset.path, sha256: identityAsset.sha256 }] : []), ...(productTarget ? [{ id: product, role: 'product', path: productAsset.path, sha256: productAsset.sha256 }] : []) ];
    const mediaResponsibilities = {
      [controlId]: { controls: ['source frame order', 'composition', 'camera', 'body action', 'hands and contact timing', 'existing captions'], mustNotControl: ['old facial identity', 'old bra structure', 'old product material', 'new brand text', 'generated audio identity'] },
      ...(faceTarget ? { [identity]: { controls: ['replacement facial identity', 'facial proportions', 'skin appearance'], mustNotControl: ['hair', 'body', 'clothes', 'product', 'background', 'timing', 'audio'] } } : {}),
      ...(productTarget ? { [product]: { controls: ['replacement bra structure', 'beige material', 'mesh neckline', 'seven-level adjustment closure'], mustNotControl: ['hands', 'skin', 'ordinary clothes', 'captions', 'background', 'white product-photo background', 'audio'] } } : {})
    };
    const unit = { schemaVersion: 1, id: currentUnitId, projectId, segmentId, sourceFactRowId: rowId, model: 'Seedance 2.5', operation: 'source_modification', generationContract: { modeType: 'videoEdit2video', ratio_auto: 'adaptive', duration_auto: 0, resolution: '480p', enableSound: true, paidGenerationSubmitted: false }, targets: { face: faceTarget, product: productTarget }, sourceVideo: { id: controlId, path: control.path, sha256: control.sha256, derivedFromArtifactId: sourceAuthorityId, canvasNodeName: `s003-${code}-control-mask-v${rowId === 'SF009' ? 2 : maskRevision}` }, images, prompt: { path: promptPath, sha256: sha256(prompt) }, sourceFactAnalysis: { id: sourceFacts.id, sha256: sourceFacts.sha256 }, segmentContract: { id: contract.id, sha256: contract.sha256 }, canvasPreparation: { uploadAuthorized: false }, audioPlan: { strategy: 'native_generate', runtimeUpload: false, generateAudio: true, enableSound: true }, outputCore: { sourceFrameStartInclusive: frames[0], sourceFrameEndExclusive: frames[1], transportFrameStartInclusive: frames[2], transportFrameEndExclusive: frames[3] }, mediaResponsibilities, executionControlContract: executionControl };
    await putJson(`planning/execution-units/${currentUnitId}.json`, unit);
  }
}

async function buildPackageRegistrationDescriptors() {
  for (const [index] of rows.entries()) {
    const currentUnitId = unitId(index);
    await putJson(`planning/registration/source-modification-package-${currentUnitId}.json`, {
      id: `source-modification-package-${currentUnitId}`,
      type: 'execution_package',
      segmentId,
      executionUnitId: currentUnitId,
      revision,
      status: 'draft',
      path: `prompts/${currentUnitId}/source-modification-package.json`,
      ...(revision > 1 ? { supersedesArtifactId: `source-modification-package-segment-003-unit-${String(index + 1).padStart(3, '0')}-mask-v${lockedPredecessorRevision}` } : {})
    });
  }
}

if (mode === 'contract') await buildContractInput();
else if (mode === 'units') await buildUnits();
else if (mode === 'registration') await buildPackageRegistrationDescriptors();
else throw new Error('usage: node scripts/build-segment-003-mask-v1-artifacts.mjs <project-root> <contract|units|registration> [revision]');
