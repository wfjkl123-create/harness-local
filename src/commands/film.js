import { resolve } from 'node:path';
import { option } from './args.js';
import { filmBook } from '../services/film-book-service.js';
import { filmResidue } from '../services/film-residue-service.js';
import { loadPitfalls, recordPitfall } from '../services/replication-pitfall-service.js';
import { RESIDUE_ITEMS } from '../domain/replication-residue.js';
import { filmKeyframe, filmKeyframeCheck, filmKeyframePick, filmMosaic } from '../services/film-keyframe-service.js';
import { filmSwap, filmSourceRejected, filmDepthRoute, filmExtraSubmit, filmShotSkip, filmOwnClip, filmBindCheck, filmStart, filmShow, filmAdopt, filmReview, filmBudget, filmAutopilot, filmApprove, filmSubmit, filmReconcile, filmFetch, filmSplice, filmCheck, filmCard, filmClip, filmListen, filmWords, filmVerdict, filmStatus, filmStats, filmAsset, filmShots, filmBg, filmBgUserPass } from '../services/film-service.js';

export const FILM_USAGE = `剧情/复刻片的主路径（每一步都自动记账到 <项目>/film/，并更新 项目卡.md 的段落进度）：
  film start     --project <目录> --title <片名> --kind A|B|C|D [--libtv-project <画布UUID>] [--watermark true|false] [--no-asset-gate（只给老项目）] [--no-shot-gate（只给老项目）]
  film swap      --project <目录> --person yes|no --statement "<用户需求原话>"   A 类记下换不换人（换人也默认绑糊脸原片）
  film extra-submit --project <目录> --segments S1,S2 --statement "<用户原话>"   额度用完后用户点名追加，每段 1 次（小云雀）
  film depth-route --project <目录> --segment <段> --statement "<用户原话>"   用户点名走深度路线时引用原话留底（深度 + 分镜本来就放行，不用先登记）
  film source-rejected --project <目录> --segment <段> --note "<LibTV 原始报错>"   这段原片过不了审核，记下原始报错；不绑原片的段每个镜头要配图
  film residue   --project <目录> --segment <段> [--node <v-…>] [--videos <文件…> --images <图…> --audios <声音…>]   提交前查残留：先不带结论跑一次，出拼图、这一段的镜头、八个问题和共用坑表；看完带 --face --hair --room --pattern --voice --outfit --angle --back "没有：…|处理了：…|保留：…" 再跑一次（素材没换可以只补缺的几项）。--outfit 写“起–止 原片哪件 → 我们哪款”盖满每个镜头，--angle 逐个镜头写和房间图对不对得上，--back 写露后背、翻里面的镜头绑哪张产品图。没查、没写全、素材换了、坑表有新条目，film show / submit / bindcheck 都会拦；抠图换背景的视频会被认出来
  film pits                                                              看共用坑表
  film pit-add   --when "<什么情况>" --wrong "<会出什么错>" --do "<提交前怎么做>" --from "<哪条片、多少积分>"   踩了新坑当场记，其他复刻对话下次提交前会被要求先看
  film shot-skip --project <目录> --shot <镜头号> --note "<为什么不需要图>"   某一镜确实不需要画面图
  film own-clip  --project <目录> [--node <v-…，小云雀的包不用写>] --file <本项目成片> --note "<哪一段、做什么用>"   自己生成的片子当参考（例：嘴型）才允许绑进换人片
  film bindcheck --project <目录> --segment <段名> --images <图…> [--videos <视频…>] [--audios <声音…>]   不走 LibTV 的包（小云雀）提交前做同样的检查，只查不提交
  film shots     --project <目录> --source <原片> --segments "S1:0-12.9,S2:12.9-22.2" [--source-start <秒>] [--source-end <秒>] [--transcript <转写.json>] [--cuts "2.57,16.73" --cuts-evidence "<逐帧核实：前后帧画面、帧差>"]   A 类先出原片镜头地图（自动检测漏掉的切点用 --cuts 补，只补逐帧核实过的；误报的用 --not-cuts "8.87" --not-cuts-evidence "<逐帧核实>" 排除）：硬切、固定还是运镜、是不是同一机位；film show 按它查提示词（生产经验第 36 条）
  film bg        --project <目录> --segment <段名> [--images <底图> <关键帧> ...] [--pairs --statement <用户原话>] [--user-pass --statement <用户原话>]   量背景：给 --images 量关键帧相对底图；不给就量这段成片的背景运动和接缝，A 类采用前必须过；近景量不出来、用户看图放行时用 --user-pass；段内跳剪取景变、用户同意逐帧对原片比时用 --pairs（图成对：原片帧 关键帧 …）
  film mosaic    --project <目录> --source <原片> [--start <秒>] [--end <秒>] [--block 24] [--frames "1.2,3.4"] [--upload]   原片传不上 LibTV（审核）：出整帧 24 像素马赛克视频（无声，提深度用）和马赛克截帧（关键帧姿势参考）；路线：马赛克视频上传 → 画布提深度 → 深度+关键帧+原声（生产经验第 39 条）
  film kf        --project <目录> --name <帧名> --t <原片秒> --prompt-file <提示词.txt> --refs <参考节点...> [--base] [--fix-only] [--model "Seedream 5.5"] [--ratio 9:16] [--quality 2K]   出一张关键帧：只认节点自己的 data.url，空节点报错不下载；记 work/kf/plan.json（加锁合并，并行不丢条目）
  film kf        --project <目录> --check     逐个读回关键帧节点：空的标 empty 并把本地图移到 work/kf/bad，有图的本地缺了或换了就重新下载
  film kf-pick   --project <目录> --from <原片秒> --to <原片秒> --fixed <脸+产品卡+场景等固定图数> [--max 10] [--fix]   关键帧超过 MAGI-2 图片上限时按时间均匀挑，不从中间删
  film show      --project <目录> --segment <段名> [--node <LibTV视频节点>]    读回节点+平台体检，写出完整生成包给用户看
  film adopt     --project <目录> --segment <段名> --node <已生成的节点> --note "<怎么生成的、授权原话>"   把账本外已生成的段记进来
  film review    --project <目录> --segment <段名> --verdict pass|fail --file <审查记录.md> --reviewer "<谁审的>"   每版提示词都要先过对抗式审查
  film budget    --project <目录> --extra <次数> [--segments <计划段数>] --statement "<用户原话>"   设一次返修额度：总提交数最多 段数+extra，每段可自动返修 1 次
  film asset     --project <目录> --node <图片节点> --role character|product|scene --file <本地图> [--t <对应原片第几秒；文件名是 K-9.8 这样的不用写>] [--built --note '<怎么构建的 / 复用哪个已构建资产>']   登记绑进视频的图；人物和产品没 --built 时 film show 报 BLOCK（用户 2026-11-26：人物图、产品图一律重新构建，除非用已构建好的图）
  film autopilot --project <目录> --segments <计划段数> [--extra <段数>] --statement "<用户把整条交给助手的原话>"   简单复刻全权：开工时授权一次
  film approve   --project <目录> --segment <段名> --auto [--reason "<返修原因>"]   全权片：审查+体检通过、时长够（A 类 4 秒，其他 10 秒）后自己授权
  film approve   --project <目录> --segment <段名>|all --fingerprint <指纹> --statement "<用户原话>"
  film approve   --project <目录> --segment <段名> --fingerprint <指纹> --rework --reason "<自查哪里不合格>"   额度内的返修
  film submit   --project <目录> --segment <段名>                          付费：每个授权只提交一次
  film reconcile --project <目录> --segment <段名> --from-node                 提交没拿到任务号：自动核对节点上的任务是不是这次提交建的
  film reconcile --project <目录> --segment <段名> --task-id <任务号> | --not-created   核不上时，人工在画布核实后登记
  film fetch     --project <目录> --segment <段名>                          读回任务，完成就下载，绝不重提
  film fetch     --project <目录> --segment <段名> --file <从画布下载的视频> --statement "<用户原话>"   节点没写回、CLI 下载不到时，登记用户从画布下载的成片（核对任务号）
  film splice    --project <目录> --segment <段名> --plan "<段名>:<起帧>-<止帧>,..." --note "<为什么修、修哪几秒>"   只修几秒：把修补段按帧拼进这一段，拼接版成为这一段的成片
  film check     --project <目录> [--source <原片> --source-start <秒> --source-end <秒>] [--keep-source-voice]
  film card      --project <目录> [--check <检查目录>] [--file <填好的 card.json>]   交付前：核对审片卡每项都有结论和证据，给出 返工/问用户/听声音/可交付
  film listen    --project <目录> [--check <检查目录>] [--lines <台词定稿.txt>] [--prompt "<人名、品牌名>"] [--language zh|en|es]   本地转写（不给语言就自动识别）+语调测量：标出要听的片段、写口型连拍（不接外部模型）
  film words     --project <目录> --segment <段名> --source <原片> [--source-start <秒>] [--source-end <秒>] [--language en|zh|es]   台词比对门：成片和原片同一段逐词比对（本地转写）；采用前必须过，或用户听过后 --words-heard
  film clip      --project <目录> --from <秒> --to <秒> [--check <检查目录>]       切出一段给用户听（助手听不到声音）
  film verdict   --project <目录> --segment <段名> --accept|--reject --statement "<用户原话>" [--words-heard] [--bg-seen]   记采用前必须先 film card 和 film words（没过的要用户听过）
  film verdict   --project <目录> --segment <段名> --reject --self-check --statement "<自查发现的问题>"
  film status    --project <目录>
  film stats     [--projects <项目总目录，默认 projects>]                    各项目首次通过率、按模型的采用率、用户花的精力
  film book      [--projects <项目总目录>] [--since 2026-12-01] [--out <报表.md>] [--prices <单价.json>]   片子账本：每条片的提交、失败、生成秒数、返修、一次过和用时，写出 md 和 csv；单价表形如 {"HappyWan 480P": 每秒积分}`;

function listAfter(args, flag) {
  const at = args.indexOf(flag);
  if (at === -1) return [];
  const after = args.slice(at + 1);
  const stop = after.findIndex(x => x.startsWith('--'));
  return stop === -1 ? after : after.slice(0, stop);
}

function seconds(args, name) {
  const raw = option(args, name, { required: false });
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error(`--${name} must be a number of seconds`);
  return value;
}

export async function runFilm(args, { libtv } = {}) {
  const [action, ...rest] = args;
  if (!action || action === 'help' || action === '--help') return { usage: FILM_USAGE };
  if (action === 'stats') return filmStats(resolve(option(rest, 'projects', { required: false }) ?? 'projects'));
  if (action === 'book') {
    const [out, prices] = ['out', 'prices'].map(name => option(rest, name, { required: false }));
    return filmBook(resolve(option(rest, 'projects', { required: false }) ?? 'projects'), { since: option(rest, 'since', { required: false }), out: out && resolve(out), pricesFile: prices && resolve(prices) });
  }
  if (action === 'pits') return { kind: 'film_pits', rows: await loadPitfalls() };
  if (action === 'pit-add') return recordPitfall({ when: option(rest, 'when'), wrong: option(rest, 'wrong'), act: option(rest, 'do'), from: option(rest, 'from') });
  const root = resolve(option(rest, 'project'));
  const segment = () => option(rest, 'segment');
  const deps = libtv ? [libtv] : [];
  switch (action) {
    case 'start': {
      const watermark = option(rest, 'watermark', { required: false });
      if (watermark !== undefined && !['true', 'false'].includes(watermark)) throw new Error('--watermark must be true or false');
      return filmStart(root, { title: option(rest, 'title'), kind: option(rest, 'kind'), libtvProject: option(rest, 'libtv-project', { required: false }), watermark: watermark === 'true', assetGate: !rest.includes('--no-asset-gate'), shotGate: !rest.includes('--no-shot-gate') });
    }
    case 'asset': return filmAsset(root, { node: option(rest, 'node'), role: option(rest, 'role'), file: option(rest, 'file'), built: rest.includes('--built'), note: option(rest, 'note', { required: false }), t: seconds(rest, 't') });
    case 'swap': return filmSwap(root, { person: option(rest, 'person'), statement: option(rest, 'statement') });
    case 'extra-submit': return filmExtraSubmit(root, { segments: option(rest, 'segments')?.split(','), statement: option(rest, 'statement') });
    case 'depth-route': return filmDepthRoute(root, { segment: option(rest, 'segment'), statement: option(rest, 'statement') });
    case 'source-rejected': return filmSourceRejected(root, { segment: option(rest, 'segment'), note: option(rest, 'note') });
    case 'shot-skip': return filmShotSkip(root, { shot: Number(option(rest, 'shot')), note: option(rest, 'note') });
    case 'own-clip': return filmOwnClip(root, { node: option(rest, 'node', { required: false }), file: option(rest, 'file'), note: option(rest, 'note') });
    case 'bindcheck': return filmBindCheck(root, { segment: segment(), images: listAfter(rest, '--images'), videos: listAfter(rest, '--videos'), audios: listAfter(rest, '--audios') });
    case 'residue': {
      const answers = Object.fromEntries(Object.keys(RESIDUE_ITEMS).map(item => [item, option(rest, item, { required: false })]));
      return filmResidue(root, {
        segment: segment(), node: option(rest, 'node', { required: false }), images: listAfter(rest, '--images'), videos: listAfter(rest, '--videos'), audios: listAfter(rest, '--audios'),
        answers: Object.values(answers).some(v => v !== undefined) ? answers : undefined, alteredOk: option(rest, 'altered-ok', { required: false })
      }, libtv ? { libtv } : {});
    }
    case 'shots': return filmShots(root, { source: option(rest, 'source'), sourceStart: seconds(rest, 'source-start') ?? 0, sourceEnd: seconds(rest, 'source-end'), segments: option(rest, 'segments'), transcript: option(rest, 'transcript', { required: false }), manualCuts: option(rest, 'cuts', { required: false }), manualCutsEvidence: option(rest, 'cuts-evidence', { required: false }), falseCuts: option(rest, 'not-cuts', { required: false }), falseCutsEvidence: option(rest, 'not-cuts-evidence', { required: false }) });
    case 'bg': {
      if (rest.includes('--user-pass')) return filmBgUserPass(root, { segment: segment(), statement: option(rest, 'statement') });
      const at = rest.indexOf('--images');
      const after = at === -1 ? [] : rest.slice(at + 1);
      const stop = after.findIndex(x => x.startsWith('--'));
      const images = stop === -1 ? after : after.slice(0, stop);
      return filmBg(root, { segment: segment(), images, pairs: rest.includes('--pairs'), statement: option(rest, 'statement', { required: false }) });
    }
    case 'mosaic': {
      const block = option(rest, 'block', { required: false });
      const frames = option(rest, 'frames', { required: false });
      const times = frames === undefined ? [] : frames.split(',').map(x => Number(x.trim()));
      if (times.some(x => !Number.isFinite(x) || x < 0)) throw new Error('--frames must be comma-separated seconds');
      return filmMosaic(root, { source: option(rest, 'source'), start: seconds(rest, 'start') ?? 0, end: seconds(rest, 'end'), block: block === undefined ? undefined : Number(block), frames: times, upload: rest.includes('--upload') }, libtv ? { libtv } : {});
    }
    case 'kf': {
      if (rest.includes('--check')) return filmKeyframeCheck(root, ...deps);
      const opt = n => option(rest, n, { required: false });
      return filmKeyframe(root, {
        name: option(rest, 'name'), t: seconds(rest, 't'), promptFile: option(rest, 'prompt-file'), refs: listAfter(rest, '--refs'),
        base: rest.includes('--base'), fixOnly: rest.includes('--fix-only'),
        ...(opt('model') ? { model: opt('model') } : {}), ...(opt('ratio') ? { ratio: opt('ratio') } : {}), ...(opt('quality') ? { quality: opt('quality') } : {})
      }, ...deps);
    }
    case 'kf-pick': {
      const max = option(rest, 'max', { required: false });
      return filmKeyframePick(root, { from: seconds(rest, 'from'), to: seconds(rest, 'to'), fixed: Number(option(rest, 'fixed')), ...(max === undefined ? {} : { maxImages: Number(max) }), fix: rest.includes('--fix') });
    }
    case 'show': return filmShow(root, { segment: segment(), node: option(rest, 'node', { required: false }) }, ...deps);
    case 'adopt': return filmAdopt(root, { segment: segment(), node: option(rest, 'node'), note: option(rest, 'note') }, ...deps);
    case 'review': return filmReview(root, { segment: segment(), verdict: option(rest, 'verdict'), file: option(rest, 'file'), reviewer: option(rest, 'reviewer') });
    case 'budget': {
      const extra = Number(option(rest, 'extra'));
      const planned = option(rest, 'segments', { required: false });
      return filmBudget(root, { extra, statement: option(rest, 'statement'), segments: planned === undefined ? undefined : Number(planned) });
    }
    case 'autopilot': {
      const extra = option(rest, 'extra', { required: false });
      return filmAutopilot(root, { segments: Number(option(rest, 'segments')), extra: extra === undefined ? undefined : Number(extra), statement: option(rest, 'statement') });
    }
    case 'approve': {
      if (rest.includes('--auto')) return filmApprove(root, { segment: segment(), fingerprint: option(rest, 'fingerprint', { required: false }), auto: true, reason: option(rest, 'reason', { required: false }) });
      const rework = rest.includes('--rework');
      return filmApprove(root, {
        segment: segment(), fingerprint: option(rest, 'fingerprint'), rework,
        statement: rework ? undefined : option(rest, 'statement'),
        reason: rework ? option(rest, 'reason') : undefined
      });
    }
    case 'submit': return filmSubmit(root, { segment: segment() }, ...deps);
    case 'reconcile': return filmReconcile(root, { segment: segment(), taskId: option(rest, 'task-id', { required: false }), notCreated: rest.includes('--not-created'), fromNode: rest.includes('--from-node') }, ...deps);
    case 'fetch': {
      const file = option(rest, 'file', { required: false });
      return filmFetch(root, { segment: segment(), ...(file === undefined ? {} : { file, statement: option(rest, 'statement') }) }, ...deps);
    }
    case 'splice': return filmSplice(root, { segment: segment(), plan: option(rest, 'plan'), note: option(rest, 'note') });
    case 'check': {
      const source = option(rest, 'source', { required: false });
      const sourceStart = seconds(rest, 'source-start') ?? 0; const sourceEnd = seconds(rest, 'source-end');
      if (!source && (sourceEnd !== undefined || sourceStart)) throw new Error('--source-start/--source-end need --source');
      return filmCheck(root, { source, sourceStart, sourceEnd, keepSourceVoice: rest.includes('--keep-source-voice') });
    }
    case 'card': return filmCard(root, { check: option(rest, 'check', { required: false }), file: option(rest, 'file', { required: false }) });
    case 'listen': return filmListen(root, { check: option(rest, 'check', { required: false }), lines: option(rest, 'lines', { required: false }), prompt: option(rest, 'prompt', { required: false }), language: option(rest, 'language', { required: false }) });
    case 'words': return filmWords(root, { segment: segment(), source: option(rest, 'source'), sourceStart: seconds(rest, 'source-start') ?? 0, sourceEnd: seconds(rest, 'source-end'), language: option(rest, 'language', { required: false }) });
    case 'clip': return filmClip(root, { check: option(rest, 'check', { required: false }), from: seconds(rest, 'from'), to: seconds(rest, 'to') });
    case 'verdict': {
      const accept = rest.includes('--accept'); const reject = rest.includes('--reject');
      if (accept === reject) throw new Error('verdict needs exactly one of --accept or --reject');
      return filmVerdict(root, { segment: segment(), accepted: accept, statement: option(rest, 'statement'), selfCheck: rest.includes('--self-check'), wordsHeard: rest.includes('--words-heard'), bgSeen: rest.includes('--bg-seen') });
    }
    case 'status': return filmStatus(root);
    default: throw new Error(`unknown film action: ${action}\n${FILM_USAGE}`);
  }
}
