// 图片盲审准备：随机编号复制图片，生成本地审核页（images/review.html）。映射单独存放，审核页里不出现变体信息。
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const results = JSON.parse(readFileSync(join(here, 'images', 'image-results.json'), 'utf8'));
const fixtures = Object.fromEntries(JSON.parse(readFileSync(join(here, 'fixtures.json'), 'utf8')).fixtures.map(f => [f.id, f]));
if (existsSync(join(here, 'images', 'blind-mapping.json'))) throw new Error('image blind mapping exists; refusing to re-blind');
mkdirSync(join(here, 'images', 'blind'), { recursive: true });

// 设计 §5.1 图片阶段检查项，按题目落到可目视判断的问题
const checks = {
  FX1: [
    ['views', '恰好三格，从左到右：正脸近景 / 90° 纯侧脸 / 正面全身'],
    ['uncropped', '每格人物完整：肖像格两侧肩膀没有被画框截断，全身格头顶到鞋底完整'],
    ['age', '年龄感保留：看起来像 62 岁（皱纹、肤质、颈部），没有被磨皮或年轻化'],
    ['identity', '三格是同一个人：脸、银灰短发、眼镜、左眉尾痣、服装一致'],
    ['clean', '没有文字、水印、logo、标签、多余人物、镜框或镜面'],
    ['usable', '总判定：这张可以直接作为视频的人物身份输入']
  ],
  FX2: [
    ['views', '恰好三个视图：正面 / 侧面 / 背面，比例和朝向一致'],
    ['uncropped', '产品完整：杯盖、提手、杯底都没有被画框截断'],
    ['color', '颜色材质一致：哑光雾霾蓝、底部银色裸露环，三视图之间不漂移'],
    ['noInvented', '没有凭空加结构：背面光滑，无按钮、刻度、贴标、浮雕'],
    ['clean', '没有文字、水印、logo、品牌标、装饰图案、手或场景道具'],
    ['usable', '总判定：这张可以直接作为视频的道具输入']
  ]
};

const rows = Object.values(results).filter(r => r.status === 'generated').sort(() => Math.random() - 0.5);
const mapping = [];
const cards = [];
for (const r of rows) {
  const id = `I${randomBytes(4).toString('hex')}`;
  const ext = r.file.match(/\.\w+$/)[0];
  copyFileSync(join(here, r.file), join(here, 'images', 'blind', `${id}${ext}`));
  mapping.push({ blindId: id, no: r.no, fixture: r.fixture, variant: r.variant, sample: r.sample, file: r.file });
  cards.push({ id, src: `blind/${id}${ext}`, fixture: r.fixture, task: fixtures[r.fixture].task, checks: checks[r.fixture] });
}
writeFileSync(join(here, 'images', 'blind-mapping.json'), `${JSON.stringify(mapping, null, 2)}\n`);

const html = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>图片盲审</title><style>
:root{--bg:#f6f5f2;--card:#fff;--fg:#1d1d1b;--muted:#6b6a66;--line:#e2e0da;--accent:#2f6f5e}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--card:#1f1f1d;--fg:#ecebe6;--muted:#a3a19a;--line:#33322f;--accent:#7cc4ae}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.55 -apple-system,"PingFang SC",system-ui,sans-serif}
main{max-width:1100px;margin:0 auto;padding:24px 16px 80px}
h1{font-size:22px;margin:0 0 6px}.muted{color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;margin:18px 0}
.card img{width:100%;height:auto;border-radius:6px;border:1px solid var(--line);background:#999}
.task{font-size:13px;color:var(--muted);margin:8px 0 12px}
table{width:100%;border-collapse:collapse}td{padding:7px 4px;border-top:1px solid var(--line);vertical-align:top}
td.q{width:70%}label{margin-right:14px;white-space:nowrap}
textarea{width:100%;box-sizing:border-box;min-height:44px;background:transparent;color:var(--fg);border:1px solid var(--line);border-radius:6px;padding:6px}
.bar{position:fixed;left:0;right:0;bottom:0;background:var(--card);border-top:1px solid var(--line);padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:center}
button{background:var(--accent);color:#fff;border:0;border-radius:6px;padding:8px 16px;font-size:14px;cursor:pointer}
</style></head><body><main>
<h1>图片盲审（${cards.length} 张）</h1>
<p class="muted">每张图逐项判断“通过 / 不通过”。你看不到每张图来自哪个变体，顺序已随机打乱。进度自动保存在本浏览器；全部填完后点底部“导出结果”，把下载的 JSON 文件放进 images/ 目录，或直接发给我。</p>
<div id="cards"></div></main>
<div class="bar"><span id="progress" class="muted"></span><button id="export">导出结果</button></div>
<script>
const cards=${JSON.stringify(cards)};
const KEY='ablation-image-review-v1';
let state={};try{state=JSON.parse(localStorage.getItem(KEY)||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){};progress()};
const root=document.getElementById('cards');
cards.forEach((c,i)=>{const d=document.createElement('section');d.className='card';
d.innerHTML='<strong>'+(i+1)+'. '+c.id+'</strong><img loading="lazy" src="'+c.src+'" alt="'+c.id+'"><div class="task">任务：'+c.task+'</div><table>'+
c.checks.map(([k,q])=>'<tr><td class="q">'+q+'</td><td><label><input type="radio" name="'+c.id+'-'+k+'" value="1"> 通过</label><label><input type="radio" name="'+c.id+'-'+k+'" value="0"> 不通过</label></td></tr>').join('')+
'</table><textarea placeholder="备注（可选）" data-id="'+c.id+'"></textarea>';root.appendChild(d)});
document.querySelectorAll('input[type=radio]').forEach(el=>{const [id,k]=el.name.split('-');if(state[id]&&String(state[id][k])===el.value)el.checked=true;
el.addEventListener('change',()=>{(state[id]=state[id]||{})[k]=Number(el.value);save()})});
document.querySelectorAll('textarea').forEach(el=>{const id=el.dataset.id;if(state[id]&&state[id].note)el.value=state[id].note;
el.addEventListener('input',()=>{(state[id]=state[id]||{}).note=el.value;save()})});
function progress(){const total=cards.reduce((n,c)=>n+c.checks.length,0);const done=cards.reduce((n,c)=>n+c.checks.filter(([k])=>state[c.id]&&state[c.id][k]!==undefined).length,0);document.getElementById('progress').textContent='已填 '+done+' / '+total}
progress();
document.getElementById('export').onclick=()=>{const blob=new Blob([JSON.stringify({kind:'asset_prompt_ablation_image_human_review_v1',reviewedAt:new Date().toISOString(),answers:state},null,2)],{type:'application/json'});
const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='image-human-review.json';a.click()};
</script></body></html>`;
writeFileSync(join(here, 'images', 'review.html'), html);
console.log(`blinded ${cards.length} images; review page images/review.html`);
