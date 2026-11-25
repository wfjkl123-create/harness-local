#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Build a local candidate gallery. Copies originals unchanged; never generates media."""
from pathlib import Path
import argparse
import datetime
import hashlib
import html
import json
import shutil

ROOT = Path(__file__).resolve().parents[1]

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--project', type=Path, default=ROOT / 'projects/minimizer-ab-20260914-001')
    ap.add_argument('--output', type=Path, default=ROOT / '.lavish/minimizer-all-image-candidates')
    args = ap.parse_args()
    project, output = args.project.resolve(), args.output.resolve()
    jobs_path = project / 'planning/libtv-image-jobs.json'
    plan = json.loads(jobs_path.read_text())
    frames = sorted(set([j['frameIndex'] for j in plan['jobs']] + [195]))
    jobs = {j['frameIndex']: j for j in plan['jobs']}
    output.mkdir(parents=True, exist_ok=True)
    media = output / 'media'
    media.mkdir(exist_ok=True)
    records = []
    for frame in frames:
        source = project / f'assets/source-frames/source-f{frame:03d}.png'
        if frame == 195:
            candidate = project / 'assets/user-reference/flat-f195-user.png'
            origin = '用户参考'
        else:
            candidate = project / f'assets/codex-generated/f{frame:03d}-v1.png'
            origin = 'Codex 候选'
            if not candidate.is_file():
                candidate = project / f'assets/libtv-generated/f{frame:03d}-v1.png'
                origin = 'LibTV 候选'
        rec = {'frame': frame, 'time': round(frame / 30, 3),
               'stage': '终态参考' if frame == 195 else ('过渡' if jobs[frame]['stage'] == 'transition' else '平坦终态'),
               'source': None, 'result': None, 'origin': origin if candidate.is_file() else '缺图',
               'sourceSha256': None, 'resultSha256': None}
        for role, path in [('source', source), ('result', candidate)]:
            if path.is_file():
                name = f'{role}-f{frame:03d}{path.suffix.lower()}'
                target = media / name
                shutil.copyfile(path, target)
                rec[role] = 'media/' + name
                rec[role + 'Sha256'] = digest(path)
        records.append(rec)
    manifest = {'projectId': project.name, 'builtAt': datetime.datetime.now().astimezone().isoformat(),
                'planSha256': digest(jobs_path), 'status': 'candidates_for_combined_view_not_accepted',
                'images': records}
    (output / 'gallery-manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    count = sum(bool(r['result']) for r in records)
    cards = []
    for r in records:
        f = r['frame']
        picture = (f'<img src="{r["result"]}" alt="第{f}帧候选图" loading="lazy" decoding="async">'
                   if r['result'] else '<span class="missing">暂无候选图<span>点开可查看原帧</span></span>')
        cards.append(f'''<article class="card" id="frame-{f}" data-frame="{f}" data-missing="{str(not bool(r['result'])).lower()}">
<button class="photo" type="button" onclick="openCompare({f})" aria-label="查看第{f}帧源图与结果对照">{picture}</button>
<div class="card-info"><div class="card-heading"><b>f{f:03d} <span>{r['time']:.3f} 秒</span></b><span class="badge">{r['stage']}</span></div>
<p class="origin">{r['origin']}</p><label class="mark"><input type="checkbox" value="{f}" class="pick"> 标记待改</label></div></article>''')
    data = json.dumps(records, ensure_ascii=False).replace('</', '<\\/')
    page = TEMPLATE.replace('__CARDS__', '\n'.join(cards)).replace('__DATA__', data)
    page = page.replace('__TOTAL__', str(len(records))).replace('__READY__', str(count)).replace('__MISSING__', str(len(records)-count))
    page = page.replace('__BUILT__', html.escape(manifest['builtAt'])).replace('__PLAN_SHA__', manifest['planSha256'])
    (output / 'index.html').write_text(page)
    print(json.dumps({'html': str(output/'index.html'), 'available': count, 'missing':len(records)-count, 'positions':len(records)}, ensure_ascii=False))

TEMPLATE = r'''<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>平胸效果 · 全部候选图片</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#080b09;color:#edf3ee;font-family:Inter,"PingFang SC","Microsoft YaHei",sans-serif}button,input,textarea{font:inherit}button{cursor:pointer}a{color:#b3dfbf}.shell{max-width:1500px;margin:auto;padding:24px}.hero,.feedback{border:1px solid #33463a;background:#101612;border-radius:22px;padding:24px;margin-bottom:20px}.hero{background:radial-gradient(circle at 88% 0,#3d3520,transparent 42%),linear-gradient(135deg,#17271d,#080b09)}.eyebrow,.badge{color:#d8bf79;font-size:12px}h1{font-size:clamp(28px,4vw,44px);margin:10px 0;line-height:1.4}h2{font-size:20px}p{line-height:1.7}.muted,.origin{color:#b8c7bb}.stats{display:flex;gap:24px;flex-wrap:wrap;margin-top:18px}.stats b{font-size:24px;color:#d8bf79;margin-right:6px}.toolbar{display:flex;gap:15px;align-items:center;flex-wrap:wrap;position:sticky;top:0;z-index:3;background:#101612f5;border:1px solid #33463a;border-radius:14px;padding:12px 16px;margin:18px 0}.toolbar label,.mark{display:flex;gap:8px;align-items:center;cursor:pointer}input[type=checkbox]{width:18px;height:18px;accent-color:#d8bf79}.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.card{overflow:hidden;background:#101612;border:1px solid #33463a;border-radius:15px}.card.marked{border:2px solid #d8bf79}.photo{padding:0;display:block;width:100%;aspect-ratio:9/16;background:#0c120e;border:0;color:#b8c7bb}.photo img{display:block;width:100%;height:100%;object-fit:contain}.missing{display:flex;flex-direction:column;justify-content:center;height:100%;gap:12px;font-size:20px}.missing span{font-size:13px}.card-info{padding:13px}.card-heading{display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap}.card-heading b span{font-size:12px;color:#b8c7bb;font-weight:400}.origin{font-size:12px;margin:9px 0}.mark{font-size:14px;padding:6px 0}.badge{border:1px solid #4c492f;border-radius:5px;padding:3px 6px}.feedback{margin-top:24px}.action{border:1px solid #5d6149;background:#d8bf79;color:#17130a;font-weight:700;border-radius:10px;padding:11px 16px}.secondary{background:#17271d;color:#edf3ee;border-color:#425d4b}.actions{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0}textarea{background:#080b09;border:1px solid #3e5143;border-radius:10px;color:#edf3ee;padding:12px;width:100%;line-height:1.6}footer{color:#829287;font-size:12px;line-height:1.7;overflow-wrap:anywhere;margin:24px 0}dialog{border:1px solid #506154;border-radius:18px;background:#0d140f;color:#edf3ee;width:min(1160px,96vw);max-height:96vh;padding:18px}dialog::backdrop{background:#000b}.dialog-bar{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap}.dialog-bar h2{margin:5px 0}.compare{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:14px}.compare figure{margin:0;min-width:0}.compare figcaption{color:#d8bf79;margin-bottom:8px}.compare img{width:100%;height:auto;display:block;background:#080b09}.compare .empty{aspect-ratio:9/16;display:grid;place-items:center;background:#080b09}.dialog-footer{display:flex;gap:15px;flex-wrap:wrap;margin-top:14px;align-items:center}[hidden]{display:none!important}@media(max-width:1000px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:700px){.shell{padding:12px}.hero,.feedback{padding:18px}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.compare{gap:8px}.card-heading{display:block}.badge{display:inline-block;margin-top:7px}.toolbar{position:static}.action{padding:10px 12px}}@media(max-width:420px){.compare{grid-template-columns:1fr}.stats{gap:12px}}
</style></head><body><main class="shell">
<header class="hero"><span class="eyebrow">图片候选 · 集中查看</span><h1>先看整组，再标记要改的图</h1><p class="muted">每张展示当前可用候选，点击照片查看源帧对照。细微动作差异留到集中查看时判断；缺图单独标出，不用原图冒充结果。</p><div class="stats"><span><b>__TOTAL__</b>个编辑位置</span><span><b>__READY__</b>张可查看（含用户参考）</span><span><b>__MISSING__</b>个缺图</span></div><p class="muted">这是候选集合，尚未代表整组验收。f195使用你提供的效果图。每个位置优先显示Codex候选，其次显示LibTV候选。</p></header>
<div class="toolbar"><label><input type="checkbox" id="onlyMarked">只看待改</label><label><input type="checkbox" id="onlyMissing">只看缺图</label><span id="selectionCount" aria-live="polite">已标记 0 张</span><button type="button" class="action secondary" onclick="document.getElementById('feedback').scrollIntoView({behavior:'smooth'})">整理修改清单</button></div>
<section class="grid" aria-label="候选图片列表">__CARDS__</section>
<section class="feedback" id="feedback" data-lavish-question="minimizer-candidate-feedback"><h2>修改清单</h2><p class="muted">勾选只保存在此页面；未勾选不表示自动通过。可以补充每张要改的内容，再导出文本或加入发送队列。</p><label for="notes">补充意见</label><textarea id="notes" rows="4" placeholder="例如：f030变化太快；f225保留这个平坦程度。"></textarea><div class="actions"><button class="action" type="button" onclick="exportText()">导出选择文本</button><button class="action secondary" type="button" onclick="copyText()">复制清单</button><button class="action secondary" type="button" onclick="queueFeedback()">加入发送队列</button></div><textarea id="exportPreview" rows="5" readonly aria-label="修改清单文本预览"></textarea><p id="feedbackStatus" class="muted" aria-live="polite">尚未加入发送队列。</p></section>
<footer>设计沿用本项目审核页的深绿、金色与圆角卡片，照片为主要内容。<br>构建时间：__BUILT__ · <a href="gallery-manifest.json">候选来源与文件指纹</a><br>任务清单 SHA256：__PLAN_SHA__</footer>
</main>
<dialog id="comparison"><div class="dialog-bar"><h2 id="dialogTitle"></h2><button class="action secondary" type="button" onclick="document.getElementById('comparison').close()">关闭</button></div><div class="compare"><figure><figcaption>原视频对应帧</figcaption><div id="sourceImage"></div></figure><figure><figcaption id="resultCaption">当前候选</figcaption><div id="resultImage"></div></figure></div><div class="dialog-footer"><button class="action secondary" type="button" onclick="stepCompare(-1)">上一张</button><label class="mark"><input type="checkbox" id="dialogPick"> 标记此图待改</label><button class="action secondary" type="button" onclick="stepCompare(1)">下一张</button><span class="muted">点击对照图片可打开完整尺寸。</span></div></dialog>
<script>
const records=__DATA__, storeKey='minimizer-candidate-gallery-selection-v1';let selected=new Set(), currentFrame=null;
try{const saved=JSON.parse(localStorage.getItem(storeKey)||'{}');selected=new Set((saved.frames||[]).filter(f=>records.some(r=>r.frame===f)));document.getElementById('notes').value=saved.notes||'';}catch(e){}
function selectionText(){const frames=[...selected].sort((a,b)=>a-b),notes=document.getElementById('notes').value.trim();return '大胸显小图片候选集中查看\n待改帧：'+(frames.length?frames.map(f=>'f'+String(f).padStart(3,'0')+'（'+(f/30).toFixed(3)+'秒）').join('、'):'未选择')+'\n补充意见：'+(notes||'暂无')+'\n本次仅反馈所选图片；未选择的图片不自动视为通过。';}
function save(){try{localStorage.setItem(storeKey,JSON.stringify({frames:[...selected],notes:document.getElementById('notes').value}));}catch(e){}}
function refresh(){document.querySelectorAll('.pick').forEach(el=>{el.checked=selected.has(Number(el.value));el.closest('.card').classList.toggle('marked',el.checked);});document.getElementById('selectionCount').textContent='已标记 '+selected.size+' 张';document.getElementById('exportPreview').value=selectionText();if(currentFrame!==null)document.getElementById('dialogPick').checked=selected.has(currentFrame);filterCards();save();}
function filterCards(){const marked=document.getElementById('onlyMarked').checked,missing=document.getElementById('onlyMissing').checked;document.querySelectorAll('.card').forEach(c=>c.hidden=(marked&&!selected.has(Number(c.dataset.frame)))||(missing&&c.dataset.missing!=='true'));}
function setPick(frame,checked){checked?selected.add(frame):selected.delete(frame);refresh();}
document.querySelectorAll('.pick').forEach(e=>e.addEventListener('change',()=>setPick(Number(e.value),e.checked)));document.getElementById('notes').addEventListener('input',refresh);['onlyMarked','onlyMissing'].forEach(id=>document.getElementById(id).addEventListener('change',filterCards));document.getElementById('dialogPick').addEventListener('change',e=>setPick(currentFrame,e.target.checked));
function fillImage(id,path,label){const el=document.getElementById(id);el.replaceChildren();if(!path){const empty=document.createElement('div');empty.className='empty';empty.textContent='缺图';el.append(empty);return;}const a=document.createElement('a');a.href=path;a.target='_blank';a.rel='noopener';const img=document.createElement('img');img.src=path;img.alt=label;a.append(img);el.append(a);}
function openCompare(frame){currentFrame=frame;const r=records.find(x=>x.frame===frame);document.getElementById('dialogTitle').textContent='f'+String(frame).padStart(3,'0')+' · '+r.time.toFixed(3)+'秒 · '+r.stage;fillImage('sourceImage',r.source,'第'+frame+'帧原图');fillImage('resultImage',r.result,'第'+frame+'帧候选');document.getElementById('resultCaption').textContent=r.origin;document.getElementById('dialogPick').checked=selected.has(frame);const d=document.getElementById('comparison');if(!d.open)d.showModal();d.scrollTop=0;}
function stepCompare(delta){const i=records.findIndex(r=>r.frame===currentFrame),n=i+delta;if(n>=0&&n<records.length)openCompare(records[n].frame);}
function exportText(){const text=selectionText(),url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='图片待改清单.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);document.getElementById('feedbackStatus').textContent='已导出选择文本；未向代理发送。';}
async function copyText(){try{await navigator.clipboard.writeText(selectionText());document.getElementById('feedbackStatus').textContent='清单已复制；未向代理发送。';}catch(e){const t=document.getElementById('exportPreview');t.focus();t.select();document.getElementById('feedbackStatus').textContent='请复制已选中的清单文本。';}}
function queueFeedback(){if(!selected.size&&!document.getElementById('notes').value.trim()){document.getElementById('feedbackStatus').textContent='请先标记图片或填写意见。';return;}if(window.lavish&&window.lavish.queuePrompt){window.lavish.queuePrompt(selectionText(),{tag:'图片候选反馈',text:'图片待改清单（'+selected.size+'张）',queueKey:'minimizer-candidate-feedback',element:document.getElementById('feedback'),data:{frames:[...selected].sort((a,b)=>a-b),notes:document.getElementById('notes').value}});document.getElementById('feedbackStatus').textContent='已加入发送队列，请在Lavish点击发送给代理。';}else{document.getElementById('feedbackStatus').textContent='当前页面没有发送连接，请复制或导出清单。';}}
refresh();
</script></body></html>'''

if __name__ == '__main__':
    main()
