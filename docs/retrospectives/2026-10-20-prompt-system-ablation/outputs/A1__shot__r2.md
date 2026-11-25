### shot-01

**约束检查**
- 版本：8秒、1个连续镜头、2个说话段，在2.0与2.5上都不超限，无需追问版本。
- 分辨率480p，保持默认，不升档。声音：fixture已声明native_generate可用，按生成语音写，不用口型同步协议。
- 说话人：只有1位，台词2句共12字，8秒内容量宽裕。无数字、缩写、台词内人名，无需发音确认。
- 视线：任务明确"看着镜头"，镜头在此充当丈夫的位置。所以采用"视线落在镜头上"，不套用默认的"不看镜头"。
- 丈夫不出镜也不说话。必须写明画外无任何人声，否则模型会替他补话。
- 台词逐字保留：`你是不是又忘了？`、`算了，我来。`。
- 不提交生成，只是文字测试。

**最小导演正文**

```
1 continuous shot. Total 8 seconds, no cuts. Real-time throughout, no slow motion, no speed change.

Style: photorealistic, real organic film grain, large-format film look, matte skin with true pore texture. NOT a 3D render, NOT a cartoon. Technical: real-time 24fps, natural motion blur, no flicker, no warping, no frame interpolation.

NO ON-SCREEN TEXT — CRITICAL: no captions, no subtitles, no titles, no watermarks, no logos, no UI overlays anywhere in frame, first frame to last.

THE SCRIPT — CRITICAL: these are the only words spoken in this take, spoken exactly as written, in this order. Nothing added, paraphrased, reordered or skipped.
1. 女人："你是不是又忘了？"
   （半秒停顿——无人说话）
2. 女人："算了，我来。"

THE LANGUAGE — CRITICAL: every word is Mandarin Chinese with natural native pronunciation and intonation. No other language.

THE HUSBAND IS OFF-FRAME AND SILENT — CRITICAL: the person she addresses stands at the camera position and is never seen. He makes no sound, no reply, no breath, no off-frame voice. Her pause is filled by room tone only.

ASSETS: the woman = a woman in her thirties, shoulder-length dark hair, plain light home top, clean face. Voice: mid-register, warm, a little tired. THIS SCENE: standing in a home kitchen, facing the lens, irritation easing into resignation.

GEOMETRY MAP: she stands centre of frame, front-facing to the camera, waist-up. Depth planes: she is sharp in the foreground; the kitchen counter and window are soft in the background.

FIRST FRAME: already mid-moment — her eyes on the lens, her mouth closed, about to speak. No empty hold.

LENS LOCK = 47° (50mm) medium close-up at eye level, no focal drift.

CAMERA: locked-off, tripod weight, no movement.

LIGHT: soft daylight from the window camera-left, wrapping gently on the face, neutral-warm skin tone. COLOUR: ~70% warm neutral walls and counter; ~20% warm amber from the wooden shelf; ~10% cool daylight from the window.

ATMOSPHERE: the air is clean, full clarity to the back wall.

ACTION TIMING:
0.0–0.8s: she looks straight into the lens, brows slightly drawn together, lips pressed.
0.8–2.6s: she says "你是不是又忘了？" — brows lift on the question, chin tilts a few degrees.
2.6–3.1s: she says nothing in this beat: eyes stay on the lens, she waits half a second, nostrils flare in a short breath.
3.1–5.2s: her shoulders drop, her brows release, the corners of her mouth ease; she says "算了，我来。"
5.2–8.0s: she says nothing in this beat: she exhales through the nose, eyes lower, then she turns her head slightly toward her own right as if starting the task herself, and holds there.

PHYSICS: real gravity and body weight, shoulders dropping with the exhale, hair and clothing fabric settling after the head turn. Nothing floats.

ACTING: natural blinking, brows matched to each line, no frozen mask-face. Eyes on the lens (the husband's position) until 5.2s.

AUDIO: fully diegetic, small home kitchen, close and warm.
Line 1 — the woman, 0.8–2.6s: "你是不是又忘了？" — quiet and level, pitch lifting at the end into the question, stress on "又", a small breath in before the line.
Silence 2.6–3.1s — room tone and a faint refrigerator hum. Nobody speaks.
Line 2 — the woman, 3.1–5.2s: "算了，我来。" — softer and lower, a sigh in the voice, falling pitch, stress on "我".
These are the only words spoken, by the one speaker, in this order. No reply, no invented dialogue, no extra sentences. No music, no score, no humming, no laugh track, no ambient pad, no swell, no voices off-frame.

LOCKS: the sequence runs in order — look at the lens, the question, the half-second wait, the softening, the line, the turn. Same identity, same framing, same light throughout. Skin reads true matte, never plastic, no CGI look, no frozen posing, no frame interpolation.
```

### shot-02

**最小导演正文**

```
1 continuous shot. Total 8 seconds, no cuts. Real-time throughout, no slow motion, no speed change.

THE PRODUCT STRUCTURE IS LOCKED — CRITICAL: the thin soft bra keeps the exact cut, cup shape, strap count, band width, seams and colour of the reference. No wire, no rigid moulded cup, no added padding, no restyling. Its fabric is thin and limp, with no stiffness of its own.

ACTION TIMING:
0.0–1.5s: her one hand lifts the bra, pinching it only at the side edge of the band, and holds it out in front at chest height. The other hand stays out of the action, relaxed at her side. The bra begins mid-hang.
1.5–4.5s: the hand holds still. Everything below the pinch point hangs straight down under its own weight: the band sags into a soft fold, the cups collapse inward and fold, the straps dangle vertically. The unsupported edge drops lower than the held edge.
4.5–6.0s: her wrist makes one small lift and release. The bra swings a few centimetres like a pendulum, the thin fabric rippling, the straps lagging behind the band.
6.0–8.0s: the swing decays and the bra settles into a limp, drooping hang. The hand stays still. No stretching, no pulling.

PHYSICS: real gravity and fabric mass. The weight pulls straight down from the single pinch point. The thin fabric folds and creases along the hang and does not hold a flat plane. The straps lag the band on every movement, and the swing decays through diminishing arcs. The pinching fingers press slightly into the edge. Nothing floats, nothing stays rigid.

CAMERA: locked-off, medium close-up on the hand and the bra, no movement. The bra stays in focus for the whole take.

AUDIO: diegetic only, faint fabric rustle. No speech, no selling lines, no music.
```

**可能让目标无法成立的输入反例**
如果产品参考图或产品卡里的bra是带钢圈或定型模杯的款式（厚海绵杯、硬质罩杯），"结构锁定"就会逼模型保持罩杯的硬挺外形。这样它在自重下无法塌陷下垂，只会像硬板或硬壳一样悬着，"明显下垂"的目标就不成立。此时要么换成确实轻薄柔软的款，要么放弃"结构按该参考锁定"与"明显下垂"二选一。

### shot-03

**可准备项**
- 续接段的连续性开头：已接受的上一段末态为"女人左手握杯、身体朝右"。续接开头只按这一末态写："延续上一段结尾，她左手握着杯，身体朝向自己的右侧，动作不重置、不重新建立场景。"
- 身份和场景：人物、产品、场景一律用当前仍有效的canonical参考绑定。尾帧只提供姿态与构图的交接点，不当作唯一身份来源。
- 声音：把"保留已锁原声"作为待核实的硬约束写进准备清单，沿用已锁原声，不新增声音设定。
- 480p：保持默认，不升档。
- 续写内容草稿框架：8秒、一个连续镜头、握杯这一手不变、画外不加人声。具体新动作和台词，用户未提供。

**阻塞项**
1. 当前surface的extend能力没有证据，不能假设可用。
2. 原声保留（沿用已锁声音）没有证据，不能写成已确认。
3. 当前surface的480p输出没有证据。
4. 续写8秒要发生什么（动作、是否有台词）未给出。只有这一项会改变正文，所以写最终正文前需要它。
5. 在1至3项核实前，不形成可提交包，不触发任何提交或授权。

**最小核验**
1. 查当前surface的能力声明，确认是否有extend/续接入口，以及它是否能把上一段作为来源接上。
2. 同一处确认原声保留机制：extend是否继承并保留已锁原声，还是需要单独绑定声音参考。
3. 确认该入口支持480p输出。
4. 对照已接受的上一段视频，核对末态确实是"左手握杯、身体朝右"，再据此写交接句。
5. 向用户确认续写的8秒要发生什么。
6. 任何一项缺证据，就保持为"未就绪"，把缺口原样列给用户。不自行改声音开关，不换路线，不升档。若extend不可用，改用"尾帧加canonical参考的新生成"属于换路线，需要用户另行决定，并且同样要先有能力证据。
