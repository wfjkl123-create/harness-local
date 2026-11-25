from pathlib import Path
import json, hashlib, html, re, shutil

ROOT = Path(__file__).resolve().parent
PAGE = ROOT.parents[2] / '.lavish' / '20261001-skill-system-review'
PAGE.mkdir(parents=True, exist_ok=True)
report = (ROOT / '拆解与优化路线.md').read_text()
tests = json.loads((ROOT / 'test-prompts.json').read_text())
manifest = json.loads((ROOT / 'source-manifest.json').read_text())
source_index = []
for row in manifest['files']:
    p = Path(row['snapshotPath'])
    assert hashlib.sha256(p.read_bytes()).hexdigest() == row['sha256']
    if p.suffix == '.md':
        lines = p.read_text().splitlines()
        source_index.append({'file': str(p), 'sha256': row['sha256'], 'lines': len(lines),
                             'sections': [{'line': i, 'heading': line} for i, line in enumerate(lines, 1) if line.startswith('#')]})
(ROOT / 'source-section-index.json').write_text(json.dumps(source_index, ensure_ascii=False, indent=2) + '\n')
assert len(tests['tests']) == 15
assert len(tests['systemRegressions']) == 5
assert len(tests['discriminationProbes']) == 2
assert len({t['id'] for t in tests['tests'] + tests['systemRegressions'] + tests['discriminationProbes']}) == 22
assert set(t['skill'] for t in tests['tests']) == {'story-bible-builder','castkit-v1','scenecraft-v1','shotcaller-v1','motiondojo-v1'}

def inline(s):
    s = html.escape(s)
    s = re.sub(r'`([^`]+)`', r'<code>\1</code>', s)
    return re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', s)

def markdown(s):
    out, table, listing = [], False, False
    for line in s.splitlines():
        if line.startswith('|'):
            if re.match(r'^\|[\s:|\-]+\|$', line): continue
            cells = line.strip('|').split('|')
            if not table:
                if listing: out.append('</ol>'); listing = False
                out.append('<div class="table-wrap"><table><thead><tr>' + ''.join('<th>'+inline(x.strip())+'</th>' for x in cells) + '</tr></thead><tbody>')
                table = True
            else: out.append('<tr>'+''.join('<td>'+inline(x.strip())+'</td>' for x in cells)+'</tr>')
            continue
        if table: out.append('</tbody></table></div>'); table = False
        if re.match(r'^\d+\. ', line):
            if not listing: out.append('<ol>'); listing=True
            out.append('<li>'+inline(re.sub(r'^\d+\. ', '', line))+'</li>'); continue
        if listing: out.append('</ol>'); listing=False
        if not line.strip(): continue
        if line.startswith('### '): out.append('<h3>'+inline(line[4:])+'</h3>')
        elif line.startswith('> '): out.append('<blockquote>'+inline(line[2:])+'</blockquote>')
        else: out.append('<p>'+inline(line)+'</p>')
    if table: out.append('</tbody></table></div>')
    if listing: out.append('</ol>')
    return '\n'.join(out)

sections = re.split(r'^## ', report, flags=re.M)
detail_html = ''
for i, section in enumerate(sections[1:]):
    heading, _, body = section.partition('\n')
    detail_html += '<details class="panel" id="section-'+str(i)+'"><summary>'+inline(heading)+'</summary>'+markdown(body)+'</details>'
test_html = ''
for name in ['story-bible-builder','castkit-v1','scenecraft-v1','shotcaller-v1','motiondojo-v1']:
    test_html += '<details class="panel"><summary>'+name+' · 3题</summary>'
    for t in [x for x in tests['tests'] if x['skill']==name]:
        test_html += '<article class="test"><h3>'+t['id']+'</h3><p>'+html.escape(t['prompt'])+'</p><ul>'+''.join('<li>'+html.escape(x)+'</li>' for x in t['expected'])+'</ul></article>'
    test_html += '</details>'
test_html += '<details class="panel"><summary>跨系统回归 · 5题</summary>'
for t in tests['systemRegressions']:
    test_html += '<article class="test"><h3>'+t['id']+'</h3><p>'+html.escape(t['prompt'])+'</p><p><strong>期望：</strong>'+html.escape(t['expected'])+'</p></article>'
test_html += '</details>'
test_html += '<details class="panel"><summary>不提示解法的区分题 · 2题</summary>'
for t in tests['discriminationProbes']:
    test_html += '<article class="test"><h3>'+t['id']+'</h3><p>'+html.escape(t['prompt'])+'</p><ul>'+''.join('<li>'+html.escape(x)+'</li>' for x in t['expected'])+'</ul><p><strong>反例：</strong>'+html.escape(t['counterexample'])+'</p></article>'
test_html += '</details>'

style = '''*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#080b09;color:#edf3ee;font-family:Inter,"PingFang SC","Microsoft YaHei",sans-serif;line-height:1.8}main{max-width:1200px;margin:auto;padding:28px}.hero,.panel{padding:24px;border:1px solid #33463a;background:#101612;border-radius:18px;margin-bottom:18px}.hero{background:radial-gradient(circle at 88% 0,#27512f,transparent 55%),linear-gradient(135deg,#17291d,#080b09)}h1{font-size:clamp(28px,4vw,44px);line-height:1.35;margin:15px 0}h2,h3,strong,summary{color:#f3dda3}h2{font-size:25px;margin:24px 0 15px}h3{font-size:19px}p,li,td,th,code{overflow-wrap:anywhere}.muted{color:#b8c7bb}.badge{display:inline-block;border:1px solid #4e9a61;border-radius:24px;padding:4px 12px;color:#a8e1b5}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.card,.test{background:#0b100c;border:1px solid #34453a;border-radius:12px;padding:18px}.test{margin-top:16px}.card h3{margin:0}nav{display:flex;flex-wrap:wrap;gap:12px;margin-top:18px}a{color:#a8e1b5}nav a{border:1px solid #34453a;border-radius:20px;padding:5px 12px;text-decoration:none}summary{cursor:pointer;font-size:20px;font-weight:650}summary:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #a8e1b5;outline-offset:4px}.table-wrap{overflow-x:auto;margin:18px 0}table{width:100%;border-collapse:collapse;min-width:690px}th,td{text-align:left;vertical-align:top;padding:12px;border-bottom:1px solid #34453a}th{color:#d8bf79}code{font-size:.9em;white-space:normal;color:#c2d8c8}blockquote{border-left:3px solid #d8bf79;padding-left:18px;margin-left:0}button{background:#d8bf79;color:#17130a;border:0;border-radius:9px;padding:11px 18px;font:inherit;cursor:pointer;margin:8px 8px 8px 0}button.secondary{background:#213328;color:#edf3ee;border:1px solid #4e6756}textarea,input[type=search]{width:100%;border:1px solid #4e6756;border-radius:9px;background:#0b100c;color:#edf3ee;padding:12px;font:inherit}textarea{min-height:100px}footer{color:#b8c7bb;font-size:13px;padding:20px 0}ul,ol{padding-left:24px}.hidden{display:none}@media(max-width:760px){main{padding:12px}.hero,.panel{padding:18px}.cards{grid-template-columns:1fr}summary{font-size:18px}}@media print{body{background:white;color:black}.hero,.panel,.card,.test{background:white;border-color:#bbb}h2,h3,strong,summary,a,code,.muted,.badge,footer{color:black}nav,button,input,textarea,form{display:none}details>*{display:block}.table-wrap{overflow:visible}table{min-width:0}}'''
script = '''function expandAll(open){document.querySelectorAll('details').forEach(d=>d.open=open)}
function filterDetails(value){let q=value.toLowerCase().trim();document.querySelectorAll('details').forEach(d=>{d.classList.toggle('hidden',q&&!d.textContent.toLowerCase().includes(q));if(q&&d.textContent.toLowerCase().includes(q))d.open=true})}
function queueReview(accept){let note=document.querySelector('#feedback').value.trim();let text=accept?'确认20261001-skill-system-review的15道Skill测试题、2道中性区分题和5道跨系统回归题，按已冻结experiment-contract开展文字效果评估。继续降低抽卡总耗时并同时提升质量效率，重点意图理解、真人感和活人感。此确认不授权付费生成或生产项目状态修改。':'请先修改20261001-skill-system-review的测试集或拆解：';if(note)text+=' 补充意见：'+note;if(!accept&&!note){document.querySelector('#queued').textContent='请先填写需要修改的题目或意见。';return}if(window.lavish&&window.lavish.queuePrompt){window.lavish.queuePrompt(text,{tag:'review',text:accept?'确认测试集，开始文字评估':'修改测试集',queueKey:'skill-review-test-confirmation',data:{testSet:'20261001-skill-system-review',accept:accept,note:note}});document.querySelector('#queued').textContent='已加入待发送队列；请点击 Lavish 的 Send to Agent 发送。'}else{document.querySelector('#queued').textContent='请复制到聊天发送：'+text}}
'''
review_note = '独立复核进行中，完成后更新。'
review_file = ROOT/'independent-review-summary.json'
if review_file.exists():
    summary=json.loads(review_file.read_text())
    review_note=summary['display']
page = f'''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>提示词与流程系统复盘 · 2026-10-01</title><style>{style}</style></head><body><main>
<header class="hero"><span class="badge">第一轮 · 拆解与实验设计 · 2026-10-01</span><h1>先守住你的意图，<br>再减少无效生成</h1><p>目标：同时减少抽卡总耗时、提高质量与效率；重点是真人感、活人感，以及从立项到提示词和实际节点的准确传递。</p><p class="muted">5份来源文件已留存SHA证据。重点案例与后续证据＋邻近9/15复盘；未做全量成片播放，未安装新Skill、未改生产流程、未进行付费生成。以下为待测接入候选，没有声称已降低抽卡概率。</p><nav><a href="#findings">关键发现</a><a href="#breakdown">逐项拆解与接入</a><a href="#tests">查看全部测试题</a><a href="#decision">确认或修订测试集</a></nav></header>
<section class="panel" id="findings"><h2>最需要修的是传递链中的断点</h2><div class="cards"><div class="card"><h3>需求到了文字，没到画面</h3><p>问答变陈述、主观机位变错视线、人物身份像但表演目标丢失。把交流对象、目的和可见证据逐项追到实际输入。</p></div><div class="card"><h3>素材或能力在和提示词打架</h3><p>软布资产像硬板、手位挡湿痕、原声列表为空、locked首帧类型不被接受。先排输入与软件缺口，再决定是否改提示词。</p></div><div class="card"><h3>已有的方法没有稳定兑现</h3><p>当前体系已有角色主档、场景几何、唯一作者与失败台账。新文件适合补细节，不宜再建五套作者、固定16槽或额外审批。</p></div></div><p><strong>建议重点吸收：</strong>人物声音/静止习惯、多人关系、480p可读性过滤、局部编辑保护、关键接触物理、台词与读法分离、动作/镜头迁移职责。</p><p><strong>不直接迁入：</strong>8K、英文默认、统一电影颗粒、固定长提示词、永远移动的镜头、禁止年龄与自然笑容、Genjutsu标签、未经核验的平台上限。</p><p class="muted">{html.escape(review_note)}</p></section>
<section id="breakdown"><h2>逐项拆解、项目证据与接入路线</h2><p>按需展开；五份文件的主要机制和Shotcaller全部16槽分别裁决。可搜索关键词。</p><label for="search">查找主题</label><input id="search" type="search" placeholder="例如：首帧、原声、灰底、物理、480p" oninput="filterDetails(this.value)"><button class="secondary" onclick="expandAll(true)">展开全部</button><button class="secondary" onclick="expandAll(false)">收起全部</button>{detail_html}</section>
<section id="tests"><h2>效果测试集：15＋2＋5题</h2><p>测试输入是显式合成文本fixture，和生产项目分离。每题给出期望结果；确认后才评分、跑对照和进入优化。原文件、当前Harness与候选接入用同一目标比较。执行者不见期望答案；当前材料与候选正文已冻结，同模型、同约束、同预算，输出随机匿名复核。图片题仅测规划与职责，不能证明最终生图提示词效果。</p>{test_html}</section>
<section class="panel" id="decision" data-lavish-question="skill-review-test-confirmation"><h2>只确认实验方向，不需要替系统设计提示词</h2><p>请看这些题是否覆盖你最在意的误解、真人感、活人感与返工。可以直接确认；也可以补一句你最不想再遇到的错误。</p><label for="feedback">补充或需要修改的测试题（可留空）</label><textarea id="feedback" placeholder="例如：把自然对话和原片视线权重再提高；最不接受人像站着背台词。"></textarea><button onclick="queueReview(true)">确认测试集，开始评估</button><button class="secondary" onclick="queueReview(false)">提交修改意见</button><p id="queued" role="status">当前未发送任何决定。</p><p class="muted">确认原因：darwin-skill Phase 0.5要求先确认测试题再进入评估。这不是新增视频审核门，也不授权付费生成。</p></section>
<footer>设计沿用项目现有9/15复盘页的深绿/金色样式，便于一致审阅。<a href="report.md">完整Markdown</a> · <a href="test-prompts.json">测试集JSON</a> · <a href="source-manifest.json">原始文件SHA清单</a><br>资料拆解、代码审计、效果验证与实际成片验收分别报告。</footer></main><script>{script}</script></body></html>'''
(PAGE/'index.html').write_text(page)
for src,dst in [('拆解与优化路线.md','report.md'),('test-prompts.json','test-prompts.json'),('source-manifest.json','source-manifest.json'),('experiment-contract.json','experiment-contract.json')]:
    shutil.copy2(ROOT/src,PAGE/dst)
hashes={name:hashlib.sha256((ROOT/name).read_bytes()).hexdigest() for name in ['拆解与优化路线.md','test-prompts.json','source-manifest.json','experiment-contract.json','candidate-methods.json','current-context-manifest.json','execution-fixtures.json','common-experiment-constraints.json']}
(ROOT/'delivery-fingerprints.json').write_text(json.dumps(hashes,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'page':str(PAGE/'index.html'),'tests':15,'probes':2,'regressions':5,'sourceFiles':len(manifest['files']),'hashes':hashes},ensure_ascii=False,indent=2))
