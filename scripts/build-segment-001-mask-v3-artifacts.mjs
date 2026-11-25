import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const mode = process.argv[3];
const projectId = 'mom-bra-first34-koc-remake-001';
const segmentId = 'segment-001';
const sourceAuthorityId = 'source-001-first34-full-replacement-scope-v3';
const identity = 'identity-reference-face-closeup-001';
const product = 'product-reference-reviewed-001';
const rows = [
  ['SF001', '001', 'segment-001-SF001-face-product-mask-reference-v2', 'SF001-context-2s-face-product-mask-v2.mp4', [0, 33, 0, 33], '开场的正面与侧身人脸，以及黑色穿着内衣'],
  ['SF002', '002', 'segment-001-SF002-face-product-mask-reference-v2', 'SF002-face-product-mask-v2.mp4', [33, 120, 0, 87], '侧身画面的人脸；行尾露出的黑色穿着内衣和浅色手持内衣'],
  ['SF003', '003', 'segment-001-SF003-face-product-mask-reference-v2', 'SF003-face-product-mask-v2.mp4', [120, 187, 0, 67], '对镜口播人脸；行尾转场露出的黑色穿着内衣'],
  ['SF004', '004', 'segment-001-SF004-face-product-mask-reference-v2', 'SF004-context-2s-face-product-mask-v2.mp4', [187, 234, 7, 54], '黑色穿着内衣、浅色手持内衣，以及两次可见的人脸']
];

async function json(path) {
  return JSON.parse(await readFile(join(root, path), 'utf8'));
}

async function putJson(path, value) {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function putText(path, value) {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), value, 'utf8');
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function findLocked(state, id) {
  const artifact = state.artifacts.find(item => item.id === id && item.status === 'locked');
  if (!artifact) throw new Error(`locked artifact is required: ${id}`);
  return artifact;
}

function sourcePrompt({ rowId, controlId, targetDescription }) {
  return `@素材[${controlId}] 是本次画面的视觉控制视频，只负责原有帧顺序、节奏、画幅、裁切、构图、机位、运镜、身体动作、手部接触、普通衣物、背景、灯光和已有字幕的位置。视频中全部可辨认旧脸与实际露出的旧内衣已被贴边马赛克遮挡；这些马赛克区域不是旧身份或旧产品外观的来源，绝不复原、猜测或保留旧脸和旧内衣。\n\n@素材[${identity}] 只提供所有可见女性脸的新身份、稳定五官比例和肤色观感；不得改变发际线、耳朵、颈部、发型、身体、服装、产品、表情节奏、口型、光线、构图或声音。\n\n@素材[${product}] 只提供我方肤色米杏内衣的罩杯、前部网纱领口、七档调节扣、肩带、侧围、背部多排扣、材质和颜色；不得迁移白底、摆放方式或任何文字，也不得改变手、皮肤、普通衣物、字幕、背景或声音。\n\n全片将马赛克覆盖的每一张可见旧脸替换为新身份；将马赛克覆盖的每一处实际露出旧内衣替换为我方肤色米杏七档调节扣内衣，并沿用原有位置、尺度、运动、前后遮挡、手指接触和阴影关系。重点处理：${targetDescription}。严格保持未遮挡的普通衣物、手、皮肤、背景、灯光、已有字幕、镜头、帧顺序、口型、视线和动作时序，不扩张修改到衣物遮住的部位。生成自然、清晰、与可见口型匹配的中文口播和轻微室内环境声；不得新增品牌名、未获准广告词、文字、水印或字幕。\n`;
}

async function buildContractInput() {
  const old = await json('segments/segment-001-contract-v3.json');
  const input = {
    id: 'segment-001-full-replacement-contract-v4',
    segmentId,
    revision: 4,
    rubricId: old.rubric.id,
    immutableConstraints: [
      old.immutableConstraints[0],
      '执行单元必须精确对应当前锁定 source-facts-v4-aaac4b6350f7 的 SF001、SF002、SF003、SF004 四条连续事实行；每一条只允许一个生成镜头，之后按原时码确定性拼接。',
      '每条控制片均使用贴边马赛克遮挡全部可见旧脸及实际露出的旧内衣；被遮挡内容不是身份或产品权威。每一张可见脸均使用同一新身份，所有可辨认旧内衣均使用我方米色七档调节扣产品结构。',
      '普通衣物、手、皮肤、字幕、背景、手机及其外壳均为受保护非目标像素；不得因脸或产品替换扩大改动范围，也不得改写衣物遮住的内衣。',
      old.immutableConstraints.at(-1)
    ],
    executionUnits: old.executionUnits.map((unit, index) => ({
      ...unit,
      id: `segment-001-unit-00${index + 1}-mask-v3`
    })),
    assetResponsibilities: old.assetResponsibilities,
    audioExecutionPlan: old.audioExecutionPlan,
    executionControl: old.executionControl,
    allowedStrategies: old.allowedStrategies,
    attemptPolicy: old.attemptPolicy,
    completionEvidence: [
      'Gate 5 exact coverage-ledger audit passes all segment-001 faces and exposed-product targets with no protected-pixel veto.',
      'The four output units retain source fact boundaries SF001–SF004 and deterministically concatenate to frames 0–233 without a missing, duplicated or retimed frame.',
      'Each prepared node readback proves Seedance 2.5 videoEdit2video, enableSound=on, adaptive ratio, automatic duration, 480p, four exact tight-masked control clips and the two correctly scoped replacement images; no runtime audio input is claimed.',
      'No paid generation is submitted until each exact LibTV canvas node, media bindings, prompt, modeType, enableSound=on, adaptive duration, ratio and resolution are read back and the user reviews the current node.'
    ]
  };
  await putJson('planning/segment-001-contract-v4-input.json', input);
  console.log('wrote planning/segment-001-contract-v4-input.json');
}

async function buildUnits() {
  const state = await json('project-state.json');
  const sourceFacts = findLocked(state, 'source-facts-v4-aaac4b6350f7');
  const contract = findLocked(state, 'segment-001-full-replacement-contract-v4');
  const identityAsset = findLocked(state, identity);
  const productAsset = findLocked(state, product);
  const controlArtifacts = new Map(rows.map(([, , id]) => [id, findLocked(state, id)]));
  const v3 = await json('segments/segment-001-contract-v3.json');

  for (const [index, [rowId, code, controlId, filename, frames, targetDescription]] of rows.entries()) {
    const control = controlArtifacts.get(controlId);
    const unitId = `segment-001-unit-00${index + 1}-mask-v3`;
    const promptPath = `prompts/${unitId}/source-prompt.txt`;
    const prompt = sourcePrompt({ rowId, controlId, targetDescription });
    await putText(promptPath, prompt);
    const unit = {
      schemaVersion: 1,
      id: unitId,
      projectId,
      segmentId,
      sourceFactRowId: rowId,
      model: 'Seedance 2.5',
      operation: 'source_modification',
      generationContract: { modeType: 'videoEdit2video', ratio_auto: 'adaptive', duration_auto: 0, resolution: '480p', enableSound: true, paidGenerationSubmitted: false },
      targets: { face: true, product: true },
      sourceVideo: {
        id: controlId,
        path: control.path,
        sha256: control.sha256,
        derivedFromArtifactId: sourceAuthorityId,
        canvasNodeName: `s001-${code}-control-mask-v2`
      },
      images: [
        { id: identity, role: 'identity', path: identityAsset.path, sha256: identityAsset.sha256 },
        { id: product, role: 'product', path: productAsset.path, sha256: productAsset.sha256 }
      ],
      prompt: { path: promptPath, sha256: sha256(prompt) },
      sourceFactAnalysis: { id: sourceFacts.id, sha256: sourceFacts.sha256 },
      segmentContract: { id: contract.id, sha256: contract.sha256 },
      audioPlan: { strategy: 'native_generate', runtimeUpload: false, generateAudio: true, enableSound: true },
      outputCore: {
        sourceFrameStartInclusive: frames[0], sourceFrameEndExclusive: frames[1],
        transportFrameStartInclusive: frames[2], transportFrameEndExclusive: frames[3]
      },
      mediaResponsibilities: {
        [controlId]: {
          controls: ['source frame order', 'composition', 'camera', 'body action', 'hands and contact timing', 'existing captions'],
          mustNotControl: ['old facial identity', 'old bra structure', 'old product material', 'new brand text', 'generated audio identity']
        },
        [identity]: {
          controls: ['replacement facial identity', 'facial proportions', 'skin appearance'],
          mustNotControl: ['hair', 'body', 'clothes', 'product', 'background', 'timing', 'audio']
        },
        [product]: {
          controls: ['replacement bra structure', 'beige material', 'mesh neckline', 'seven-level adjustment closure'],
          mustNotControl: ['hands', 'skin', 'ordinary clothes', 'captions', 'background', 'white product-photo background', 'audio']
        }
      },
      executionControlContract: v3.executionControl
    };
    await putJson(`planning/execution-units/${unitId}.json`, unit);
    console.log(`wrote ${unit.id} for ${filename}`);
  }
}

if (mode === 'contract') await buildContractInput();
else if (mode === 'units') await buildUnits();
else throw new Error('usage: node scripts/build-segment-001-mask-v3-artifacts.mjs <project-root> <contract|units>');
