import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(process.argv[2] ?? '.');
const mode = process.argv[3];
const projectId = 'mom-bra-first34-koc-remake-001';
const segmentId = 'segment-002';
const sourceAuthorityId = 'source-001-first34-full-replacement-scope-v3';
const sourceFactsId = 'source-facts-v6-32701b365a74';
const contractId = 'segment-002-full-replacement-contract-v1';
const identity = 'identity-reference-face-closeup-001';
const product = 'product-reference-reviewed-001';

const rows = [
  ['SF005', '005', true, 'segment-002-SF005-face-product-mask-reference-v2', 'SF005-face-product-mask-v2.mp4', [234, 264, 0, 30], '被提起白色上衣下实际露出的浅色穿着内衣；双手、白色上衣、皮肤和字幕保持不变。'],
  ['SF006', '006', false, 'segment-002-SF006-face-product-mask-reference-v2', 'SF006-face-product-mask-v2.mp4', [264, 371, 0, 107], '该行只有可见旧脸。白色普通上衣、浅色裙装、手势、字幕和背景均保持不变，不凭空添加内衣。'],
  ['SF007', '007', true, 'segment-002-SF007-face-product-mask-reference-v2', 'SF007-face-product-mask-v2.mp4', [371, 435, 0, 64], '外层开口中实际露出的黑色网纱穿着内衣和手持浅色内衣；绿色图案手机外壳、双手、黑色外衣和顶部/底部文字保持不变。'],
  ['SF008', '008', true, 'segment-002-SF008-face-product-mask-reference-v2', 'SF008-face-product-mask-v2.mp4', [435, 546, 0, 111], '外层开口中实际露出的黑色网纱穿着内衣和位置持续变化的手持浅色内衣；绿色图案手机外壳、双手、黑色外衣和文字保持不变。']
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

function sourcePrompt({ controlId, productTarget, targetDescription }) {
  const productAsset = productTarget
    ? `\n@素材[${product}] 只提供我方肤色米杏内衣的罩杯、前部网纱领口、七档调节扣、肩带、侧围、背部多排扣、材质和颜色；不得迁移白底、摆放方式或任何文字，也不得改变手、皮肤、普通衣物、字幕、背景或声音。\n`
    : '';
  const change = productTarget
    ? '将马赛克覆盖的每一处实际露出旧内衣替换为我方肤色米杏七档调节扣内衣，并沿用原有位置、尺度、运动、前后遮挡、手指接触和阴影关系。'
    : '本行没有实际露出的旧内衣目标；不得从普通衣物、皮肤或口播语义猜测、添加或展示内衣。';
  return `@素材[${controlId}] 是本次画面的视觉控制视频，只负责原有帧顺序、节奏、画幅、裁切、构图、机位、运镜、身体动作、手部接触、普通衣物、背景、灯光和已有字幕的位置。视频中全部可辨认旧脸${productTarget ? '与实际露出的旧内衣' : ''}已被贴边马赛克遮挡；这些马赛克区域不是旧身份${productTarget ? '或旧产品' : ''}外观的来源，绝不复原、猜测或保留旧脸${productTarget ? '和旧内衣' : ''}。\n\n@素材[${identity}] 只提供所有可见女性脸的新身份、稳定五官比例和肤色观感；不得改变发际线、耳朵、颈部、发型、身体、服装、产品、表情节奏、口型、光线、构图或声音。\n${productAsset}\n全片将马赛克覆盖的每一张可见旧脸替换为新身份；${change}重点处理：${targetDescription}。严格保持未遮挡的普通衣物、手、皮肤、背景、灯光、已有字幕、镜头、帧顺序、口型、视线和动作时序，不扩张修改到衣物遮住的部位。生成自然、清晰、与可见口型匹配的中文口播和轻微室内环境声；不得新增品牌名、未获准广告词、文字、水印或字幕。\n`;
}

async function buildContractInput() {
  const prior = await json('segments/segment-001-contract-v4.json');
  const input = {
    id: contractId,
    segmentId,
    revision: 1,
    rubricId: prior.rubric.id,
    immutableConstraints: [
      '只处理锁定源片 7.800000–18.200000 秒（帧 234–545）；源时序、帧数、切点、画幅、裁切和播放速度不可改变。',
      `执行单元必须精确对应当前锁定 ${sourceFactsId} 的 SF005、SF006、SF007、SF008 四条连续事实行；每一条只允许一个生成镜头，之后按原时码确定性拼接。`,
      '每条控制片均使用贴边马赛克遮挡全部可见旧脸及实际露出的旧内衣；被遮挡内容不是身份或产品权威。每一张可见脸均使用同一新身份，所有可辨认旧内衣均使用我方米色七档调节扣产品结构。',
      'SF006 只有可见脸、无实际露出内衣，不能因“全替换”而把普通衣物误替换为产品。SF007/008 的黑色网纱穿着内衣和浅色手持内衣均为产品目标；手机、手、外衣、皮肤、字幕和背景为受保护非目标像素。',
      '每个生成节点必须 enableSound=on 并生成原生音频。当前 Seedance 2.5 的 videoEdit2video 无运行时音频槽，因此不得把无绑定音频误写成关闭音频；也不得声称生成音轨是原 AAC 的逐样本拷贝。'
    ],
    executionUnits: rows.map(([rowId, code, _productTarget, _controlId, _filename, frames]) => ({
      id: `segment-002-unit-${String(Number(code) - 4).padStart(3, '0')}-mask-v1`,
      sourceFactRowId: rowId,
      startSec: frames[0] / 30,
      endSec: frames[1] / 30,
      sourceFrameStartInclusive: frames[0],
      sourceFrameEndExclusive: frames[1],
      generationShotCount: 1
    })),
    assetResponsibilities: prior.assetResponsibilities,
    audioExecutionPlan: {
      ...prior.audioExecutionPlan,
      rationale: 'The user explicitly requires generated audio to remain enabled globally and for this project. The selected videoEdit2video route uses native generated audio with no runtime audio upload.'
    },
    executionControl: { ...prior.executionControl, plannedShotCount: rows.length },
    allowedStrategies: prior.allowedStrategies,
    attemptPolicy: prior.attemptPolicy,
    completionEvidence: [
      'Gate 5 exact coverage-ledger audit passes all segment-002 faces and exposed-product targets with no protected-pixel veto.',
      'The four output units retain source fact boundaries SF005–SF008 and deterministically concatenate to frames 234–545 without a missing, duplicated or retimed frame.',
      'Each prepared node readback proves Seedance 2.5 videoEdit2video, enableSound=on, adaptive ratio, automatic duration and 480p; SF006 binds only the replacement face while SF005/SF007/SF008 bind both face and product.',
      'No paid generation is submitted until each exact LibTV canvas node, media bindings, prompt, modeType, enableSound=on, adaptive duration, ratio and resolution are read back and the user reviews the current node.'
    ]
  };
  await putJson('planning/segment-002-contract-v1-input.json', input);
  console.log('wrote planning/segment-002-contract-v1-input.json');
}

async function buildUnits() {
  const state = await json('project-state.json');
  const sourceFacts = findLocked(state, sourceFactsId);
  const contract = findLocked(state, contractId);
  const identityAsset = findLocked(state, identity);
  const productAsset = findLocked(state, product);
  const executionControl = (await json('segments/segment-002-contract-v1.json')).executionControl;
  for (const [index, [rowId, code, productTarget, controlId, filename, frames, targetDescription]] of rows.entries()) {
    const control = findLocked(state, controlId);
    const unitId = `segment-002-unit-${String(index + 1).padStart(3, '0')}-mask-v1`;
    const promptPath = `prompts/${unitId}/source-prompt.txt`;
    const prompt = sourcePrompt({ controlId, productTarget, targetDescription });
    await putText(promptPath, prompt);
    const images = [
      { id: identity, role: 'identity', path: identityAsset.path, sha256: identityAsset.sha256 },
      ...(productTarget ? [{ id: product, role: 'product', path: productAsset.path, sha256: productAsset.sha256 }] : [])
    ];
    const mediaResponsibilities = {
      [controlId]: {
        controls: ['source frame order', 'composition', 'camera', 'body action', 'hands and contact timing', 'existing captions'],
        mustNotControl: ['old facial identity', 'old bra structure', 'old product material', 'new brand text', 'generated audio identity']
      },
      [identity]: {
        controls: ['replacement facial identity', 'facial proportions', 'skin appearance'],
        mustNotControl: ['hair', 'body', 'clothes', 'product', 'background', 'timing', 'audio']
      },
      ...(productTarget ? {
        [product]: {
          controls: ['replacement bra structure', 'beige material', 'mesh neckline', 'seven-level adjustment closure'],
          mustNotControl: ['hands', 'skin', 'ordinary clothes', 'captions', 'background', 'white product-photo background', 'audio']
        }
      } : {})
    };
    const unit = {
      schemaVersion: 1,
      id: unitId,
      projectId,
      segmentId,
      sourceFactRowId: rowId,
      model: 'Seedance 2.5',
      operation: 'source_modification',
      generationContract: { modeType: 'videoEdit2video', ratio_auto: 'adaptive', duration_auto: 0, resolution: '480p', enableSound: true, paidGenerationSubmitted: false },
      targets: { face: true, product: productTarget },
      sourceVideo: {
        id: controlId,
        path: control.path,
        sha256: control.sha256,
        derivedFromArtifactId: sourceAuthorityId,
        canvasNodeName: `s002-${code}-control-mask-v2`
      },
      images,
      prompt: { path: promptPath, sha256: sha256(prompt) },
      sourceFactAnalysis: { id: sourceFacts.id, sha256: sourceFacts.sha256 },
      segmentContract: { id: contract.id, sha256: contract.sha256 },
      audioPlan: { strategy: 'native_generate', runtimeUpload: false, generateAudio: true, enableSound: true },
      outputCore: {
        sourceFrameStartInclusive: frames[0], sourceFrameEndExclusive: frames[1],
        transportFrameStartInclusive: frames[2], transportFrameEndExclusive: frames[3]
      },
      mediaResponsibilities,
      executionControlContract: executionControl
    };
    await putJson(`planning/execution-units/${unitId}.json`, unit);
    console.log(`wrote ${unit.id} for ${filename}`);
  }
}

if (mode === 'contract') await buildContractInput();
else if (mode === 'units') await buildUnits();
else throw new Error('usage: node scripts/build-segment-002-mask-v1-artifacts.mjs <project-root> <contract|units>');
