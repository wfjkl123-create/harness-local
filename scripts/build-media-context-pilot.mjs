import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { runImagePromptPlan } from '../src/commands/image-prompt-plan.js';

// This prepares only the three explicitly requested candidate images. It does
// not register formal video assets or mutate the project's workflow state.
const root = resolve(process.argv[2] ?? 'projects/english-posture-drama-90s-20261101');
const task = process.argv[3] ?? 'male-details';
const base = 'assets/character-candidates-v1/libtv-pilot';
await mkdir(join(root, base, 'prompts'), { recursive: true });
const hash = data => createHash('sha256').update(data).digest('hex');
const schema = JSON.parse(await readFile('/tmp/media-pilot-seedream-schema.json', 'utf8'));
if (schema.modelKey !== 'doubao-seedream-5-0-pro' || !schema.schema.properties.ratio.enum.includes('4:3')) throw new Error('verified Seedream schema missing');
await writeFile(join(root, base, 'seedream-schema.json'), `${JSON.stringify(schema, null, 2)}\n`);
const model = { id: 'libtv-seedream5pro-pilot-v1', executionSurface: 'libtv-official-cli',
  supportedOperations: ['create', 'edit'], supportedProfileIds: ['*'],
  supportedAspectRatios: schema.schema.properties.ratio.enum,
  qualityOptions: schema.schema.properties.quality.enum, maxInputImages: 10, ratioPolicy: 'native',
  evidenceStatus: 'verified', evidence: { source: `${base}/seedream-schema.json`,
    scope: 'official CLI tool schema; count=1, 2K, references up to ten',
    notes: 'Schema compatibility only, not proof of visual quality or actual billing.' }, updatedAt: new Date().toISOString() };
await writeFile(join(root, base, 'model-profile.json'), `${JSON.stringify(model, null, 2)}\n`);
const style = { id: 'posture-casting-realism-v1', version: 1,
  description: '中性摄影棚实拍人物定妆候选；真实干燥皮肤与可分辨的毛发、衣料，不做剧情镜头',
  locks: ['中性灰色无缝摄影棚', '柔和侧主光和轻微补光', '自然皮肤分区质感和真实毛发', '成年人物；固定脸型和服装'] };
const female = task === 'female-board';
const details = task === 'male-details';
if (!['male-details', 'female-board', 'male-board'].includes(task)) throw new Error('unknown pilot task');
const bindings = [];
async function bind(id, path, role, selector, transfer, ignore) {
  bindings.push({ tag: `Image${bindings.length + 1}`, artifactId: id, path,
    sha256: hash(await readFile(join(root, path))), primaryRole: role, subjectSelector: selector, transfer, ignore });
}
if (female) {
  await bind('female-face', 'brief/confirmed-inputs/female-face.png', '唯一女主身份与面部骨相依据', '图中成年女性的脸与头发', ['脸型', '五官比例', '年龄观感', '栗棕头发与绿灰眼睛'], ['图片版式', '衣服', '背景']);
  for (const [i, filename, role, transfer] of [
    [1, '纹理01-分区肤质.png', '仅控制面部不同区域肤质', ['细微毛孔', '干燥皮肤层次']],
    [2, '纹理02-眉毛睫毛.png', '仅控制眉毛睫毛的纤维表面', ['眉毛纤维', '睫毛疏密']],
    [3, '纹理03-头发发际线.png', '仅控制栗棕发丝与发际线表面', ['发束分离', '碎发与发际线']]
  ]) await bind(`female-texture-${i}`, `brief/texture-reference-candidates/${filename}`, role, '参考板中与所声明表面对应的局部区域', transfer, ['人物身份', '脸型', '肤色', '服装', '排版']);
} else if (!details) {
  await bind('male-details', `${base}/outputs/male-details.png`, '只提供男性肤质、眉睫和深棕短发表面，不定义完整脸型', '皮肤、眉睫和短发局部', ['局部肤质', '眉睫纤维', '短发表面'], ['完整身份', '脸型', '画面版式', '背景']);
}
const id = `pilot-${task}-v1`;
const identity = female
  ? '成年欧美外观女性，28至32岁；Image1是唯一身份权威，完整保持脸型、眼距、鼻唇轮廓与年龄观感。栗棕低马尾，绿灰眼睛，基础身材自然且连续。'
  : '原创成年欧美白人男性，30至35岁；高鼻梁、深棕眼睛、硬朗方形下颌、自然眉骨、深棕短发与清晰发际线，宽肩健身身材；像可靠健身教练的英俊气质，不指定演员，不使用超级英雄服装。';
const wardrobe = female ? '灰色合体圆领短袖运动上衣，黑色高腰及踝运动裤，干净白色低帮运动鞋，无品牌图案。'
  : '深海军蓝合体短袖运动T恤，炭灰色运动长裤，黑色训练鞋，无品牌图案。';
const ir = { schemaVersion: 1, id: `ir-${id}`, projectId: 'english-posture-drama-90s-20261101', segmentId: null,
  assetId: id, atomicAssetId: id, assetType: details ? 'character_detail_board' : 'character_wardrobe_candidate',
  profileId: 'character_board_v1', operation: bindings.length ? 'edit' : 'create',
  purpose: details ? '为英文健身房剧情广告制作一张原创男主局部材质摄影参考板，供随后男主定妆图使用；仅候选，不是视频正式输入。'
    : `为英文健身房剧情广告制作一张${female ? '女主' : '男主'}全身与脸部定妆摄影候选板，核对身份、基础体型与固定服装；不是穿前穿后效果图。`,
  responsibility: details ? '男性皮肤、眉毛睫毛、短发发际线的可信实拍表面' : '一位成年人物的身份、基础体型与固定服装',
  mustNotControl: ['剧情动作', '产品功效', '视频机位', '正式审核或资产锁定'],
  templateSource: 'knowledge/asset-prompt-templates.md#模板-B',
  skillsApplied: ['gpt-image-2-style-library', 'harness-image-prompt', 'seedance-characters', 'libtv-cli'],
  selfContainedContextVersion: '1.0', visualStyleContract: style, inputBindings: bindings,
  subjectContract: { characterId: female ? 'female-lead' : 'male-trainer', tag: female ? 'Female lead' : 'Male trainer', identityDefinition: identity,
    wardrobe: details ? '只出现局部皮肤和毛发，不展示衣服' : wardrobe,
    bodyProportions: female ? '自然成年女性体型，不缩腰，不改变胸部组织体积；挺立但放松的中性站姿' : '自然成年男性宽肩健身比例，不夸张肌肉',
    action: '安静稳定的摄影棚参考姿态', expression: '平静中性' },
  compositionContract: details ? {
    layout: '恰好三个竖向并排摄影区域：左侧额头、面颊与鼻翼的局部肤质；中间单侧眼睛、眉毛、睫毛近景；右侧短发顶部与发际线近景。三处属于同一位文字定义的成年男性。',
    view: '局部微距；不出现完整人脸或全身', subjectCount: 1
  } : { layout: '恰好左右两个摄影区域：左侧约三分之二宽为完整正面站姿，从头顶到鞋底完整入画，手自然垂放；右侧约三分之一宽为同一人物的脸部正面近景。两区服装、发型、光线和身份一致；不添加背面或其他视图。',
    view: '全身正面与脸部近景的两区摄影定妆板', subjectCount: 1 },
  photographyContract: { camera: details ? '100mm微距，皮肤表面处在清晰焦内' : '全身85mm视感、眼平机位；脸部近景保持自然透视',
    background: '纯净中性灰色摄影棚', lighting: '左前方大柔光箱，右侧轻补光；表面细节可读，肤色自然',
    texture: '额头、鼻翼、脸颊的毛孔尺度自然有区别；眉毛睫毛有疏密与自然方向，发丝成束且有细碎过渡；衣料有真实织物感',
    realism: '清晰可信的实拍摄影，干燥自然皮肤、微小不完美与克制高光' },
  preserve: bindings.length ? ['文字定义的脸型与基础体型', '输入职责的严格分离', '明确指定的服装'] : [],
  ...(bindings.length ? { editScope: { mode: 'reference_derivation', change: '根据明确分工的输入派生全身与面部定妆候选', continuityAfterChange: '人物身份、基础身体比例、指定发型与服装在两区一致；材质输入只影响声明表面' } } : {}),
  constraints: ['恰好一位成年人物的摄影资料', '按声明区域输出，背景干净', '可见手指与四肢自然，面部骨相连续'],
  avoid: ['文字、字母、标签、水印或logo', '塑料皮肤或均匀噪点', '油腻额头反光', '重复身体或额外区域', '产品功效示意'],
  acceptanceChecks: details ? ['恰好三个局部摄影区域', '无完整脸或全身', '皮肤、眉睫与短发均可辨认且属于同一男性', '无美颜塑料质感']
    : ['恰好全身与脸部两个区域', '全身头顶、双手与鞋完整', '两区同一身份、发型与服装', ...(female ? ['与Image1的骨相与五官一致', '材质参考不改变身份或肤色'] : ['男性短发和局部纹理与Image1一致']), '自然皮肤发丝与衣料'],
  outputSpec: { aspectRatio: '4:3', quality: '2K' }, executionProfile: model.id, count: 1, autoRetry: false, modelFallbackPlan: [] };
const input = { id: `plan-${id}`, projectId: ir.projectId, executionMode: 'sequential', maxConcurrency: 1,
  visualStyleContract: style, characterBoards: [], promptIrs: [ir], planScope: 'project_only' };
const inputPath = `${base}/${id}-input.json`;
await writeFile(join(root, inputPath), `${JSON.stringify(input, null, 2)}\n`);
const plan = await runImagePromptPlan(['--project', root, '--input', inputPath, '--model-profile', `${base}/model-profile.json`]);
const request = plan.requests[0];
const promptPath = `${base}/prompts/${id}.txt`;
await writeFile(join(root, promptPath), request.prompt);
const canvas = JSON.parse(await readFile('/tmp/media-pilot-canvas-create.json', 'utf8')).projectMeta.uuid;
const manifest = { schemaVersion: 1, id, purpose: ir.purpose, promptPath, model: 'Seedream 5.0 Pro',
  contextPolicy: { transport: 'libtv-node-references', mainThreadImageBytes: 0 },
  parameters: { canvasUuid: canvas, ratio: '4:3', quality: '2K', count: 1, planPath: plan.path,
    nodeName: id, watermark: false },
  inputBindings: bindings.map(b => ({ id: b.artifactId, path: b.path, sha256: b.sha256, role: b.primaryRole })),
  maxSubmissions: 1, autoRetry: false };
await writeFile(join(root, base, `${id}-manifest.json`), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(JSON.stringify({ id, promptPath, planPath: plan.path, lint: request.lint, inputCount: bindings.length, count: 1, autoRetry: false }));
