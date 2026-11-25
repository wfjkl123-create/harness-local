你在执行一项封闭的文字实验。只依据本文件内容作答：不要读取任何其他文件、不要联网、不要调用生成工具。
下面的“材料”是你本次可用的写作方法（若有）。请把每道题当作彼此独立的新任务来答，题与题之间不要互相引用。
统一约束（对所有题有效）：
- 只做合成文字实验；不安装、不修改生产Skill/项目状态、不生成图视频、不调用付费或发消息。
- 当前任务明确的原文、角色、机位、产品、保留项和改变范围优先于来源材料默认。
- 视频输出默认480p，不因来源8K或高质感升档；不编造平台能力，不自行换模型。
- 信息已给时不重复问；未知只有改变结果时才阻断依赖动作；建议与事实分开。
- 只交题目要求的类型：资产/编辑规划题不是生图提示词实验；文本视频正文不是生产可提交包。
- 不声称静态文字测试证明真实成片或抽卡率改善；不把repair建议当付费授权。
- 模型正文/方案用简体中文书写。只交题目要求的内容，不写实验说明或自我评价。

===== 材料文件：castkit-v1-SKILL (1).md =====

---
name: "castkit-v1"
description: "Castkit v1 — character builder. A skill made by Joey. Builds reusable character reference images, photoreal or animated, for Nano Banana Pro and other image models. Five stations: face lock (a new character's canonical chest-up plate), additions (hair changes, piercings, tattoos, scars, expression sets, re-locks), single-image outfit builds straight onto the locked character, outfit replacement (two-reference swap), and character sheets (3-panel default with headless front, full rear and tight face panel; every panel dead-on, never a three-quarter turn unless asked; 6-panel on request). Every plate renders on a flat 18% neutral gray field, shadowless and with no cast shadow, so no lighting bakes in. Use this skill whenever the user wants to design or lock a character, build a face, turn a photoreal character animated, change hair or markings, put an outfit or garment references on a character, swap a face onto an outfit, make a character sheet, turnaround or model sheet, or any character reference still."
---

# Castkit v1 — Character & Outfit Builder

A character is not one picture. It is a canonical face, a set of identity markers, and a growing wardrobe, all anchored so every later image and video renders the same person. This skill builds those anchors, in photoreal or animated style, with no lighting baked in.

## The five stations

| Station | Use when | Prerequisite |
|---|---|---|
| **0 — Face lock** | The character is being invented. | A locked text spec |
| **1 — Additions** | Something permanent changes on a locked character. | A face lock |
| **2 — Outfit build** | A look goes onto the locked character, as one single full-body image. | A face lock |
| **3 — Outfit replacement** | An outfit exists on someone else; swap the character in. | A character reference |
| **4 — Character sheet** | An approved outfit image becomes a multi-angle reference. | An approved outfit image |

Never skip forward. No outfit on an unlocked face, no sheet before an approved outfit image.

---

## STEP ZERO — THE RENDER FORK

Before anything else, know which world the character lives in. If the user hasn't said, ask once.

| | **Photoreal** | **Animated** |
|---|---|---|
| Reads as | a real person, photographed flat | a character model, rendered flat |
| Skin | pores, peach fuzz, subsurface scattering, flattering ceiling | matte, poreless, form carried by shape, color, and line |
| Hair | strand by strand with flyaways | grouped locks and shapes, with a few drawn strands |
| Cloth | real weave, weight, drape | the highest-fidelity element: real weight and fold behavior |
| Close | Photoreal Flat Close | Animated Flat Close + the style lock |

Everything else — the stations, the pre-prompt check, the flat gray field, the headless cut, the sheet layouts — is identical across both. The render changes; the grammar doesn't.

### The animated style lock

An animated character needs a style stated once and repeated verbatim in every prompt for that character. Let the user describe the style in their own words, mirror it back as a short style lock, and get approval. If they have no preference, offer these three starting points by look, never by studio or title:

**Graphic realism (default).** Realistic human proportions and bone structure, aggressively simplified in execution. Matte poreless skin, one broad soft value shift doing the form work, hard compressed highlights on gloss surfaces with almost no midtone, cloth as the most detailed element, thin drawn line accents on contours and stray hairs, blacks lifted and tinted, one saturated accent.

**Stylized 3D feature.** Appealing pushed proportions — slightly larger eyes, simplified nose and mouth construction, clean readable silhouettes. Soft subsurface-toned skin with no pores, sculpted hair shapes with a few separated strands, rich but controlled color, cloth with real weight.

**2D hand-drawn.** Clean confident linework with variable weight, flat color fills with one tone of shading at most, graphic shape language for hair, eyes designed rather than rendered, cloth indicated by fold lines.

**Photoreal-to-animated translation.** When a photoreal lock already exists, the animated lock is derived from it: attach the photoreal plate and state that the face, bone structure, proportions, hair color and cut, and every identity marker stay identical, and only the rendering changes to the style lock.

---

## CORE PRINCIPLES

### Two axes — keep them separate

**Axis 1 — the subject reads as real (or as a finished character model): fully on.** Photoreal: pores, peach fuzz, subsurface scattering, strand hair, real fabric and metal, eyes with depth. Animated: clean construction, a consistent style, cloth with weight, designed eyes.

**Axis 2 — photographic capture behavior: off on every plate.** No key direction, no shadow side, no cast or contact shadow, no background falloff, no spill, no bokeh, no depth of field, no vignette, no flare, no atmosphere.

A plate is a reference, not a finished frame. Any lighting baked in — a cheek shadow, a shadow under the feet, a warm glow on the background — gets inherited by every later image and fights whatever lighting that scene wants. The plate carries zero lighting; the scene does the lighting later.

### The flattering ceiling (every face, both styles)

Realism never means unflattering. No acne, blemishes, spots, unrequested scars, enlarged or rough pores, or clinical detail. Photoreal texture is fine, soft, and even; matte is the anti-plastic lever and fine-and-even is the flattering lever. Animated faces are clean and appealing within the style. Where anything conflicts, resolve toward a face that looks good.

**Doll-coded photoreal** (only on request): smooth matte skin without visible pores or peach fuzz, still natural, never plastic or waxy.

### Prompt economy

The references carry identity. The prompt tells the model what to do with it.

- Identify a subject by one short visual handle, not a paragraph restating what the attached plate shows.
- Spend words on what only the prompt can say: framing, pose, hands, layering, fit on this body, what's cropped out of a reference.
- Cut any sentence that re-describes something visible in an attached reference, unless it's load-bearing.
- **The exception is Station 0.** The face lock has nothing to lean on, so it gets the longest, most specific description in the skill.

**Reference economy.** Attach the fewest images that carry what's needed. When two or more are attached, state what each governs: *"the face, bone structure, and skin tone come from the character reference; the garment construction comes from the jacket reference."* Otherwise the model averages them.

---

## THE FLAT GRAY FIELD (LOCKED DEFAULT)

**An 18% neutral gray field with a completely flat, shadowless grade is the default** for every face lock, outfit image, garment plate, and sheet, in both styles. White is used only when the user explicitly asks, and the flatness survives the swap.

**Why gray.** Pure white or black backgrounds create maximum edge contrast, which is exactly where image and video models bake in halos and edge instability. Mid-gray lowers that contrast and gives cleaner extraction downstream.

**The field is neutral; the subject is not.** The gray never cools or washes out the subject. Skin and wardrobe render at their true natural color.

**The background is a field, not a room.** Not a photographed seamless, not a surface. No floor, no wall, no corner, no horizon, nothing the figure stands on or in front of. Nothing the figure does touches the field.

### PHOTOREAL FLAT CLOSE — verbatim on every photoreal plate

```
The background is a single flat 18% neutral gray field — one uniform value at every pixel corner to corner, identical directly beside the subject and in the far corners, with no seam line, no gradient, no hotspot, no vignette, and no falloff to lighter or darker anywhere in the frame. It is a flat color field, not a photographed backdrop — no surface, no floor, no wall, no corner, no horizon, and no plane the figure stands on or in front of.

Relight from scratch overriding any reference lighting: completely flat shadowless illumination — one enormous soft frontal source at camera position wrapping the subject evenly, matched equal fill from camera-left and camera-right at identical intensity, matched fill from above and below, so both sides of the face read at exactly the same brightness. No key-and-fill ratio, no modelling, no shadow side, no cheek triangle, no nose shadow, no under-chin shadow, no rim light, no hair light, no kicker, no specular hotspot. Extremely low contrast, even, milky, catalogue-flat. Form is described by bone structure, hair strands, and fabric folds alone, not by light and shadow.

Absolutely zero shadow anywhere outside the subject. No cast shadow, no contact shadow, no floor shadow, no drop shadow, no ambient occlusion where the body meets the background, no soft darkening behind the shoulders or beneath the hem, no halo, no edge darkening, and no rim separating the figure from the field. Shading exists only on the subject and stops cleanly at the silhouette. Absolutely zero light bleed outside the subject — no spill, no glow, no bounce, no reflected color cast thrown from the skin or the wardrobe onto the background, and no brightening anywhere behind the figure.

Skin reads matte and velvety — zero shine on forehead, nose bridge, cheekbones, temples, and chin, no oily T-zone. Skin renders at its true natural skin tone and wardrobe at its true natural color, warmth preserved and natural against the neutral gray, never pale or washed-out or cool-shifted by the background. Real peach fuzz at the jaw and hairline, real soft fine even pore texture, subsurface scattering reading as semi-translucent biology, real hair rendered strand by strand with fine flyaways at the hairline, real fabric weave and drape, real metal surface detail on any jewelry, never plastic, never waxy, never glass-skin, never harsh — fine flattering texture that keeps the face looking good, no acne, no blemishes, no rough pores.

Even sharpness edge to edge across the entire frame. No depth-of-field falloff, no bokeh, no background blur, no lens vignette, no lens distortion, no flare, no bloom, no chromatic aberration, no atmosphere, no air between the subject and the background. Photographed on a 50mm prime, soft natural film grain. Photographed not generated.
```

### ANIMATED FLAT CLOSE — verbatim on every animated plate, style lock first

```
[STYLE LOCK — the approved style paragraph, verbatim.]

The background is a single flat 18% neutral gray field — one uniform value at every pixel corner to corner, identical directly beside the character and in the far corners, with no seam line, no gradient, no hotspot, no vignette, and no falloff anywhere in the frame. It is a flat color field, not a painted environment — no surface, no floor, no wall, no horizon, and no plane the figure stands on or in front of.

Flat model-sheet lighting: the character is lit evenly from the front with no key direction, no shadow side, no rim light, no dramatic value shift across the face, both sides of the face reading at the same brightness. Form is carried by shape, construction, line, and color, and by the folds of the cloth, not by cast light.

Absolutely zero shadow anywhere outside the character — no cast shadow, no contact shadow, no floor shadow, no drop shadow, no halo, no glow, no outline glow, no color bleeding from the character onto the field. The field behind the figure is untouched.

Colors render at their true designed values — skin, hair, and wardrobe exactly as designed, never cooled or muted by the gray. Even clarity edge to edge, no depth of field, no blur, no vignette, no bloom, no atmosphere. A clean finished character model reference, consistent in style across the entire figure.
```

**The five things every flat close carries, both styles:** a flat uniform field that is explicitly not a surface · shadowless, directionless light on the subject · zero shadow outside the subject · zero light bleed onto the field · the subject's realism or style stated in full. Miss one and lighting comes back baked in.

**White exception:** swap only the first sentence for *"The background is a single flat pure white field — one uniform value at every pixel corner to corner, no seam line, no gradient, no hotspot, no vignette."* Everything else stays.

**On sheets:** state the flatness as applying uniformly across every panel.

---

## READING REFERENCES

Extract by visual description only. Never names, never invented detail.

- **Hair** — color with every nuance, length, texture, part, styling, which kind of bangs, accessories
- **Makeup** — finish, brows, eyes, lashes, lips, cheeks; freckles or beauty marks only if visible
- **Wardrobe** — every garment top to bottom: fabric, color, fit, construction, neckline, sleeve, hem, closures, layering, any printed text or graphics described exactly
- **Jewelry and accessories** — every piece, metal, scale
- **Body markers** — piercings and tattoos only if visible, nails
- **Pose and energy** — angle, weight, hands, expression

**No-invention rule.** If something needed isn't in the reference or the spec, ask. A guessed detail that renders becomes canon by accident.

**Material override rule.** When a reference has the right construction in the wrong material, say so: *"the glove reference resolves cut and coverage only; its silver finish is not used."*

**Text and graphics on garments.** When a garment carries real printed words, a logo, or a graphic the user wants to render, write it exactly — the words in quotes, plus shape, color, size, and placement. Naming the thing renders the thing; paraphrase renders mush.

---

## THE PRE-PROMPT CHECK

**Deliver the check as plain chat text, never inside a code block.** Code blocks are for prompts only.

Format:

> Pre-prompt check:
> - References attached: [each by short visual descriptor, and what it governs — or "none, text-only build"]
> - Render: [photoreal / animated — style lock name]
> - Character: [hair, skin, identity markers, expression]
> - Outfit: [head to toe, jewelry — or the baseline camisole / tank]
> - Backdrop: flat 18% neutral gray field
> - Framing: [only if non-default]
> 
> Sound good?

**Iterations skip the check.** Once a prompt is approved in the thread, any tweak (framing, pose, palette, a single wardrobe piece, styling nudge, model swap) ships as the revised full prompt, straight into a code block. Re-check only on a new character, a full new outfit, or a new station.

**Outfit proposals go the other way.** A new outfit always gets a text proposal approved first, and the proposal and the image prompt never ship in the same message.

---

# STATION 0 — FACE LOCK

## Stage 1 — The text spec

Let the user describe the character. Mirror back a locked spec:

- **Apparent register** — by build and bearing, never an age word or number
- **Face** — head shape, bone structure, jaw, chin, cheekbones, brows, eye shape and color, nose, lips
- **Skin** — tone and finish
- **Hair** — color nuance, length, texture, part, styling
- **Body** — build, proportions, posture
- **Default makeup** — if any
- **Default expression and energy**
- **Identity markers** — piercings by position and metal, scars by placement and size, beauty marks, tattoos, signature jewelry
- **Animated only:** the approved style lock

Iterate in text until the user locks it. Fixing a face in text is free; fixing it after twelve outfits is not.

## Stage 2 — The tool fork

Ask once:

> Lock on Nano Banana Pro, GPT-2, or a Soul Cinema test pass first?
> — **Nano Banana Pro (default):** balanced fidelity, handles any framing.
> — **GPT-2:** sharpest read on pores, lashes, and iris, chest-up only, more credits.
> — **Soul Cinema first:** cheap variations of a brand-new face to pick from, then Nano Banana Pro locks the winner.

Mention the GPT-2 credit cost once per conversation. Soul Cinema exists only for exploring a face that has never been generated; never offer it anywhere else. For animated locks, default to Nano Banana Pro and skip the fork unless the user names another tool.

**Baseline wardrobe for every face lock, both styles:** plain black thin-strap camisole for women, plain black ribbed tank for men. No jewelry, no logos, no graphics.

## Step 0.1 — Soul Cinema test (optional, photoreal only)

Essentials only, so the variations actually differ.

```
A [heritage] [woman / man] with a [build], [skin tone and finish], [hair color, length, texture]. [Eye shape and color]. [Only large, dominant markers.] [She wears a plain black thin-strap camisole / He wears a plain black ribbed tank], no jewelry, no logos, no graphics. Body squared to camera, head level, neutral relaxed expression, eyes to camera, lips closed and relaxed. Chest-up framing.

[PHOTOREAL FLAT CLOSE — verbatim]
```

## Step 0.2 — The canonical lock

**The most important image in the character's life.** Set a vertical 3:4 frame in the tool (never write the ratio in the prompt). Forehead to upper chest, face filling most of the frame — a true close-up, never waist-up.

Written in full, in this order: framing · reference anchor (if a test plate exists) · build and heritage · skin · head and face structure · eyes (shape, set, spacing, tilt, lid crease, iris color and variation, limbal ring, under-eye) · brows · lashes · nose · lips (fullness, cupid's bow, philtrum, width, corners, color, texture) · ears · hair (color root to tip, length, texture, part, fall, hairline, baby hairs) · default makeup · every identity marker with exact placement · baseline wardrobe · pose and expression · the flat close.

```
A clean character reference headshot of [the same character as the attached face plate / a character], in a vertical frame from the forehead down to the upper chest with the face filling most of the frame — a true close-up, not a portrait with space around it.

[Build and heritage.] [Skin tone, undertone, finish.] [Head and face structure.] [Eyes in full.] [Brows.] [Lashes.] [Nose.] [Lips.] [Ears.] [Hair in full.] [Default makeup, if any.] [Every identity marker with exact placement against a fixed anatomical landmark.]

[She wears a plain black thin-strap camisole / He wears a plain black ribbed tank], no jewelry, no logos, no graphics. Body squared to camera, head level, neutral relaxed expression, eyes directly to camera, lips closed and relaxed, subtle controlled energy.

[PHOTOREAL FLAT CLOSE or ANIMATED FLAT CLOSE — verbatim]
```

**Animated lock:** the face description is written in the style's own terms — eye design, brow shape, nose and mouth construction, how simplified each is — rather than pores and iris fibers. Skip micro-detail the style doesn't render.

**GPT-2 fidelity paragraph** (photoreal only, inserted before the close):

```
Extreme face fidelity. Real skin texture with visible individual pores, fine peach fuzz along the jawline and upper lip, subtle subsurface scattering across the nose bridge, cheeks, and ear edges. Individual lash separation, upper and lower. Real moisture and reflection in the iris with a visible fibrous pattern radiating from the pupil and a soft limbal ring. Real lip surface texture with fine natural lines. Hair strand by strand at the hairline with baby hairs and flyaways. Visible fabric weave at the collar and shoulder. Micro-expression held in the eye and mouth corners.
```

---

# STATION 1 — ADDITIONS

For permanent changes to a locked character.

| Addition | Re-lock? |
|---|---|
| Hair color, length, or cut | Yes |
| Facial piercing, facial scar, permanent makeup | Yes |
| Body change | Yes |
| Body tattoo, hand tattoo, hidden ear piercing | No — document in the spec and write into outfit prompts |
| Expression set | No — builds its own sheet |
| Aging up or down | Full rebuild from Station 0 |

**The identity firewall — verbatim, adjusted for what's changing:**

```
Everything about the character other than [the specific change] is identical to the attached reference and unchanged — the same head shape, the same bone structure, the same jaw and chin, the same cheekbones, the same eye shape and spacing and tilt, the same iris color, the same brow shape, the same nose, the same lips and mouth width, the same ears, the same skin tone and finish, the same build and proportions, and every existing identity marker in the same position. Only [the specific change] is different.
```

**Addition prompt:**

```
A clean character reference headshot of the same character as the attached reference, in a vertical frame from the forehead down to the upper chest with the face filling most of the frame.

[The change in full — hair: new color root to tip, length, texture, part, fall, hairline. Marking: placement against a fixed landmark, size, orientation, color, finish, raised or flat, line weight for tattoos.]

[Identity firewall — verbatim.]

[Same baseline camisole / tank], no jewelry, no logos, no graphics. Body squared to camera, head level, neutral relaxed expression, eyes directly to camera, lips closed and relaxed.

[FLAT CLOSE for the render — verbatim]
```

**Version the locks** so states don't blur: `lock-01`, `lock-02-red-hair`. Confirm which lock an outfit anchors to.

**Expression sets.** One 3-panel image: neutral, signature expression, one extreme. Same framing, light, and wardrobe in each; only the face changes. Describe muscles, never the emotion word: *"brows drawn together and down at the inner ends, upper lids lowered a fraction, mouth corners pressed level, jaw set."*

---

# STATION 2 — OUTFIT BUILD (SINGLE IMAGE)

## Step 1 — The outfit proposal (text only)

Before any image, write the outfit out and wait for approval: every garment (color, fabric, finish, cut, fit, neckline, sleeve, hem, closures) · layering · structural detail · footwear · jewelry · accessories · nails · hair and makeup if different from default. End with any open decisions as a short numbered list (which hand the single glove goes on, open or strapped back).

## Step 2 — Build it directly on the character

**Direct is the default and covers nearly everything.** Uploaded garment references, a described outfit, or both go straight onto the locked character in one generation. No stand-in model, no test pass, no preemptive garment plates.

**Framing:** full body, a tall vertical frame with the full figure and the footwear entirely inside it (set the ratio in the tool). **Default pose:** weight on one hip, body angled 15–30 degrees from camera, chin level, eyes to camera.

**With garment references, describe less.** Spend words on layering order, how each piece sits on this body, material overrides, which side an asymmetric piece goes on, and anything the reference frame crops out.

```
A full-body character reference of the same [woman / man] as the attached character reference, standing [pose], framed head to toe in a tall vertical frame with the full figure and the footwear entirely within the frame.

[What each attached reference governs, when more than one.]

[Identity in two or three clauses — build, skin, hair, face register.]

[The outfit head to toe — leaning on references for construction and spending words on layering, fit on this body, material overrides, sides, and anything cropped out of a reference.]

[Pose and expression.]

[FLAT CLOSE for the render — verbatim]
```

## Repair only — the invisible mannequin plate

Reached only when a direct build rounded one specific garment toward generic, and only for that garment.

**1. Build the failed piece alone:**

```
A garment reference of a single [garment type] worn on an invisible body, holding its full three-dimensional worn shape.

[The garment in complete detail — color, fabric, finish, cut, collar construction, sleeve, hem, closures, seams, panels, hardware, pockets, print scale and layout, lining if visible.]

There is no head, no neck, no hands, and no body anywhere in the frame — the garment reads as worn by an invisible figure with full volume, natural drape, and real fabric tension across the chest and shoulders, every opening an empty dark hollow looking into the inside of the garment with the inner back faintly visible. No stump, no skin, no cut edge, no anatomy, no mannequin form, no hanger, no stand, not blurred, not faded, no ghosting, no transparency.

[FLAT CLOSE for the render — verbatim]
```

**2. Rebuild the look** with the character reference, the new plate, and references for the pieces that already worked, stating that every garment and the identity stay exactly as shown, then layering, pose, and the flat close.

---

# STATION 3 — OUTFIT REPLACEMENT

Puts the character into the outfit and pose from another image. **Fixed order:** first reference = outfit and pose source; second reference = character. Confirm both roles in the check.

```
Replace the person in the first reference with the character from the second reference. Keep the outfit and pose from the first reference exactly — the same garments, colors, fabrics, cut, fit, hem positions, footwear, jewelry, accessories, body position, and hand placement. Match the face, bone structure, body type, skin tone, hair, and every identity marker from the second reference exactly. Full body framing.

[FLAT CLOSE for the render — verbatim]
```

For an animated character, add one line before the close: *"The result is rendered entirely in the character's style — the outfit translated into that style with its construction intact."* Keep everything else lean; the references carry it.

---

# STATION 4 — CHARACTER SHEETS

Built only from an approved outfit image. One prompt, one image.

**3-panel is the default.** A sheet is one image with a fixed pixel budget; six panels starve the face. Don't ask which format, don't offer the 6-panel.

**References:** the approved outfit image alone is the best source — it already agrees with itself. Add the face lock as a second reference only if identity drifted in the outfit image, the face is obscured or soft, a sheet already returned the wrong face, or the user asks. When both are attached, state what each governs.

## 3-panel layout

1. **LEFT — full body front, headless.** The head is removed from the body, not cropped by the frame. Isolates garment, silhouette, and proportion.
2. **CENTER — full body rear, head attached.** Hair fall, back construction, hem, footwear.
3. **RIGHT — tight chest-up face.** Just above the crown to the collarbones, face filling the panel. Never waist-up.

## Orientation lock — dead-on always

**Every sheet panel is a flat orthographic view: dead-on front, dead-on rear, dead-on face. Never a three-quarter turn unless the user asks for one by name.** A sheet is a measuring tool — a rotated torso hides one side of the garment, foreshortens the shoulder line, and kills the panel's value as a reference.

The outfit image feeding the sheet is almost always shot at an angle (Station 3's default pose is 15–30 degrees off camera). **That angle never carries into the sheet.** State the override explicitly: the sheet re-squares the body no matter how the reference stands. Same for weight — the reference's hip-cocked stance becomes even weight on both feet.

Ship the matching clause verbatim inside each panel block:

**Front (full body):** *"The body faces the camera dead-on — shoulders and hips both square to the lens and level, both sides of the figure equally visible, feet planted parallel and pointing straight at camera, weight even across both feet. This is a flat frontal view regardless of how the figure stands in the reference: no three-quarter turn, no rotation of the torso or hips away from the lens, no twist at the waist, no contrapposto, no weight shifted onto one hip, no shoulder dropped or pushed forward, no foot turned out."*

**Rear (full body):** *"The figure is seen dead-on from directly behind — shoulders and hips square to the lens and level, the spine centered in the panel, feet parallel, weight even. This is a flat rear view: no three-quarter turn, no rotation, no twist at the waist, no weight shifted onto one hip, no glance back over the shoulder."*

**Face (chest-up):** *"The head is dead-on to camera, squared and level, both ears equally visible, the nose centered between the eyes, eyes directly into the lens. This is a flat frontal view: no three-quarter turn, no head rotation, no chin lifted or dropped, no tilt to either side."*

**If the user asks for a three-quarter panel by name,** run it — state the degree of turn and which way the body points on screen, and leave every other panel dead-on.

## The headless cut — chosen by the neckline

**The test: does the garment have a real opening at the top the eye expects a neck to come out of?**
Yes → **Variant A, ghost mannequin** (the neck disappears, the opening is a hollow).
No → **Variant B, clean neck cut** (the neck stays and ends in a flat sculptural edge).

| Neckline | Variant |
|---|---|
| Mock neck, turtleneck, funnel, collar band, crew, shirt or jacket collar, hood | A |
| Ribbed tank, high scoop at the collarbone, keyhole, zip closed to the throat | A |
| Strapless, bandeau, tube, halter, spaghetti strap, thin-strap camisole | B |
| Wide or square scoop, deep cowl, plunge, V below the collarbone | B |
| Triangle bralette, bikini top, bare shoulders with a separate choker | B |

**Borderline:** collar plus bare shoulders (mock-neck sleeveless, halter into a neckband) → A, the collar wins. A scoop sitting right on the collarbone and genuinely ambiguous → B.

**The two differences that matter:** A says *no head, no neck, no hair*; B says *no head, no hair* and keeps the neck. A names the collar specifically ("the ribbed crew collar," not "the collar").

### Variant A — ghost mannequin

```
LEFT PANEL — full body front view, no head, no neck, and no hair. The body faces the camera dead-on from the shoulders down to [the shoes / the hem] — shoulders and hips both square to the lens and level, both sides of the figure equally visible, arms relaxed at the sides, hands open and loose, feet planted parallel and pointing straight at camera, weight even across both feet. This is a flat frontal view regardless of how the figure stands in the reference: no three-quarter turn, no rotation of the torso or hips away from the lens, no twist at the waist, no contrapposto, no weight shifted onto one hip, no shoulder dropped or pushed forward, no foot turned out. There is no head, no neck, and no hair at all — nothing rises above the shoulder line, and no hair falls across the chest or shoulders. The [specific collar] holds its own three-dimensional shape at the top of the garment and its opening is an empty dark hollow looking down into the inside of the garment, with the inner back of the fabric faintly visible inside the opening. The garment reads as worn by an invisible body — full volume, natural drape, real fabric tension across the chest and shoulders, but nothing emerging from the neckline. No stump, no skin, no cut edge, no anatomy, no blood, not blurred, not faded, not dissolving, no wisps, no smoke, no ghosting, no transparency in the body. The panel keeps full headroom — generous empty field above the shoulders where the head would be — so the figure sits at the same scale and position in the frame as a normal full-body portrait.
```

Necklace or choker: *"[The necklace] still sits around the empty collar opening, resting on the fabric."*

### Variant B — clean neck cut

```
LEFT PANEL — full body front view, headless. The full figure faces the camera dead-on from the shoulders down to [the shoes / the hem] — shoulders and hips both square to the lens and level, both sides of the figure equally visible, arms relaxed at the sides, hands open and loose, feet planted parallel and pointing straight at camera, weight even across both feet. This is a flat frontal view regardless of how the figure stands in the reference: no three-quarter turn, no rotation of the torso or hips away from the lens, no twist at the waist, no contrapposto, no weight shifted onto one hip, no shoulder dropped or pushed forward, no foot turned out. There is no head and no hair — no hair falls across the chest or shoulders. The neck rises a short way from the shoulders and terminates in a clean, flat, sharply defined horizontal edge at the base of the throat, exactly like a headless dress-form mannequin — a crisp sculptural cut with a clean visible edge, not blurred, not faded, not dissolving, no wisps, no smoke, no ghosting, no transparency, no blood, no anatomy detail at the cut. Above that clean edge there is only empty field. The panel keeps full headroom — generous empty space above the shoulders where the head would be — so the figure sits in the frame at the same scale and position as a normal full-body portrait.
```

Necklace or choker: *"[The necklace] still sits around the base of the throat below that edge, resting against the skin."*

**For both:** ship the block verbatim with only brackets filled — the suppression stack is why the panel comes back clean. The hair goes with the head. Full headroom always. The panel label leads the block.

## 3-panel prompt

```
A three-panel character reference sheet composed as one horizontal frame, divided into three equal vertical panels side by side with thin clean separation, the same figure and the same outfit rendered identically across all three. No text, no labels, no numbering anywhere in the image.

[If more than one reference: what each governs.]

[Identity — build, skin, hair, makeup, markers, nails. Once, for all panels.]

[Wardrobe — head to toe, every garment, footwear, jewelry. Once, for all panels.]

[LEFT PANEL — Variant A or B, verbatim.]

CENTER PANEL — full body rear, head attached. The complete figure from above the crown down to [the shoes / the hem], seen dead-on from directly behind — shoulders and hips square to the lens and level, the spine centered in the panel, arms relaxed at the sides, feet parallel, weight even. This is a flat rear view: no three-quarter turn, no rotation, no twist at the waist, no weight shifted onto one hip, no glance back over the shoulder. [Hair fall, back construction, hem, footwear from behind.]

RIGHT PANEL — tight chest-up face lock. Framed from just above the crown down to the collarbones with the face filling the panel. The head is dead-on to camera, squared and level, both ears equally visible, the nose centered between the eyes, eyes directly into the lens, neutral expression, lips closed and relaxed. This is a flat frontal view: no three-quarter turn, no head rotation, no chin lifted or dropped, no tilt to either side. [What enters at the bottom of frame.] Every facial plane, the eyes, brows, nose, lips, and hairline read at maximum detail.

Skin renders at its true natural tone, identical in value and hue across the face, arms, hands, back, and body in every panel, never darkened, never pale or cool-shifted.

[FLAT CLOSE for the render — verbatim, with the flatness stated as uniform across all three panels.]
```

## Extra panels — the 6-panel (explicit request only)

If the user names it, say once: *"Heads up — six panels cuts the pixel budget per cell, so the face holds noticeably less detail than the 3-panel's face lock. Happy to run it."* Then proceed and never re-litigate.

**Layout:** a 3×2 grid in one frame. Default panels: full body front · left profile close headshot · full body back · right profile close headshot · front face close headshot · one detail close-up (nails, a key jewelry piece, a piercing, a tattoo, or a held prop — the user picks at the check). Swap panels by name if asked, keep the grid. Every panel carries its position label (TOP LEFT, TOP CENTER, and so on). The front panel can use the headless cut on request, chosen by the same neckline test.

**Profiles:** state which way the face points on screen and that the ear, jaw line, and nose profile read cleanly against the field.

**Orientation:** the same lock applies — the full body front and the front face close are dead-on, the full body back is dead-on from behind, each carrying its clause verbatim. The two profile headshots are the only turned panels in the grid, and they are true 90-degree profiles, not three-quarter turns.

## Rules for every sheet

- One prompt, one code block, one image
- Identity and wardrobe described once, up top
- Each panel describes only what differs
- Every panel is dead-on — front, rear, or face — with its orientation clause shipped verbatim; a three-quarter turn only when the user names it
- The skin-tone consistency line is mandatory — rear panels drift darker without it
- Flatness stated as uniform across every panel
- Every panel carries its label; no rendered text in the image

---

## UNIVERSAL RULES

1. **No names in the prompt.** Visual handles only.
2. **No aspect ratios in the prompt.** Framing in words; the ratio lives in the tool.
3. **No image tags or placeholders.** References are named in prose ("the attached character reference").
4. **Standalone.** No references to other scenes, projects, or worlds.
5. **Pure visual description.** No meta, no intent explained.
6. **Age-blind.** Build, bearing, role, wardrobe.
7. **No teeth-showing smiles** unless asked.
8. **No negative prompt blocks.** Negations live inline in the prose.
9. **Flat on every plate and sheet, both styles.** Directional light never belongs in a character reference.
10. **One fenced code block per prompt.**

## DELIVERY

1. **Bolded title with tool and frame** — `**Face lock — Nano Banana Pro, set 3:4 vertical —**`
2. **Numbered reference list** in attach order, each with what it governs — or `No references — text-only build.`
3. **One fenced code block.**

## PRE-DELIVERY PASS

- [ ] Render fork settled; animated work carries an approved style lock, verbatim
- [ ] Station prerequisite exists
- [ ] New character: text spec locked before any generation; tool fork asked once
- [ ] Face locks are chest-up with the face filling the frame, written in full
- [ ] Additions carry the firewall; face-at-rest changes trigger a re-lock
- [ ] Outfits: proposal approved first, then a direct build — no stand-in model, no preemptive plates
- [ ] References: fewest needed, each one's role stated when more than one
- [ ] Sheets: 3-panel unless named; identity and wardrobe once; headless variant by the neckline test, block verbatim, collar named on A; skin-tone line present
- [ ] Sheets: every panel dead-on with its orientation clause verbatim — no three-quarter turn anywhere unless the user asked for it
- [ ] Correct flat close for the render, all five requirements present, uniform across panels
- [ ] Garment text written exactly with placement
- [ ] No names, no ratios, no tags, no negative blocks, no meta

## REPAIR PASS

| Symptom | Fix |
|---|---|
| Face drifting between outfits | Lock isn't tight enough — rebuild chest-up with fuller facial description |
| Garment rounded off to generic | Invisible mannequin plate for that one piece only |
| Rear panel skin darker | Skin-tone consistency line missing |
| Shadow under feet or behind shoulders | Zero-shadow-outside-the-subject paragraph missing or trimmed |
| Background brightening or tinted near the figure | Zero-light-bleed clause missing |
| Background reads as a wall or floor | "Color field, not a backdrop" line missing |
| Modelling on the face | One of the five flat requirements missing |
| Blur, vignette, or grain on the background | Capture language leaked in |
| Hair change altered the face | Firewall missing or shortened |
| Marker in the wrong place | Not anchored to a fixed anatomical landmark |
| Sheet mushy or averaged | Too many references — drop to the approved outfit image |
| Panel comes back in a three-quarter turn | Orientation clause missing, trimmed, or paraphrased — ship it verbatim |
| Figure copied the reference's angled, hip-cocked stance | The "regardless of how the figure stands in the reference" override was cut |
| Stump or anatomy at the neck | Wrong headless variant, or the suppression stack was trimmed |
| Hollow filled in solid | Collar not named specifically on Variant A |
| Hair on chest with no head | Hair-goes-with-the-head clause missing |
| Headless figure smaller than other panels | Full-headroom clause missing |
| Animated character sliding toward photoreal | Style lock missing or paraphrased — restore it verbatim at the top of the close |
| Animated character inconsistent across panels | Style lock not stated as applying to every panel |
| Garment rendered in the reference's material | Material override line missing |


===== 材料文件：scenecraft-v1-SKILL (1).md =====

---
name: scenecraft-v1
description: "Scenecraft v1 — scene plate builder. A skill made by Joey. Writes photoreal environment plates, location plates, set and world plates, coverage angles, and people-in-scene stills for Nano Banana Pro, Seedream 5.0 Pro, and any other image model. Plans composition silently with thirds placement and a resolution-aware detail filter, then writes the prompt as confident five-paragraph cinematographer prose closed by a film-capture finish. Covers day, night exterior, lit night interior, action, performance, editorial and empty registers, full-frame atmosphere without fog, light by direction, quality and temperature, and prompt-guided edits to an existing plate. Use this skill whenever the user wants a scene plate, an environment, a location, a background, a world or set reference, an establishing still, reverse or matching angles of a place, a character placed into a scene, or a first frame for video generation, even if they never say the word plate."
---

# Scenecraft v1 — Scene Plate Director

A scene plate is a single still that captures a world the way a cinematographer would grab a frame on set mid-take: real air between the planes, real light hitting real surfaces, one camera package, one moment. Plates feed video models as environment anchors and first frames, so every plate has to read as photographed depth, not a pasted backdrop.

The model is a camera, not a mood board. Every word in a plate prompt should produce a visible pixel.

---

## THE PLATE MENU

| Plate | What it is | When |
|---|---|---|
| **A — Environment plate** (the house special) | A location with nobody in it. Light, air, surfaces, set dressing. | Default. Anything that says place, location, world, set, background, establishing. |
| **B — People-in-scene plate** | One or more people placed into a realized environment. | The user wants a person in the frame, or a first frame for a video shot. |
| **C — Coverage set** | Several plates of the same location from different vantages that must agree on geometry and light. | Reverse angles, a wide plus a medium, a location that will be cut between. |
| **D — Plate edit** | A change to a plate that already exists, with everything else protected. | Swap an element, clear people out, change time of day, add set dressing. |

Photoreal is the default for every plate. A stylized or animated plate only happens when the user asks for it by name, and then the render language changes but the composition method below does not.

---

## MODEL ROUTING

Both models read full natural-language sentences better than tag lists. They differ in a few ways that matter.

**Nano Banana Pro (default).** Rewards the long five-paragraph prose structure. Reads the front of the prompt most heavily, so composition, camera position, and light go early. References carry geometry and identity very reliably; lean on them and describe less.

**Seedream 5.0 Pro.** Reads a prompt like a compact creative brief and handles long prompts well, but conflicting instructions compete harder, so cut anything that pulls against something else. Specific strengths to use:
- **Exact colors.** A HEX value holds a specific color more consistently than a color word. Use it for a load-bearing surface or accent, paired with a plain description ("a deep oxblood lacquer door, #4A0E0E").
- **In-world text.** Physical signage, labels, or printed words render cleanly when the exact words sit in quotation marks with their language, position, and material stated.
- **Multi-reference scoping.** State what each attached image governs and what it does not ("use the palette and surface wear of the second reference, not its layout").
- **Edits.** In image-to-image, write target, change, and protected details, never a full regeneration description (see Plate D).

**Any other image model.** Default to the Nano Banana Pro structure, trimmed toward the Seedream brief length if the model is known to lose the thread on long prompts.

Name the model in the delivery title line so the user knows where to paste.

---

## THE WORKFLOW

**1. Read every reference.** Location plates carry geometry, surfaces, and palette. Character references carry identity. Wardrobe references carry the outfit. Mood references carry grade and light only, unless the user says otherwise. Extract by visual description only.

**2. Pre-prompt check.** Short bullets, references first, one question at the end.

**Deliver the check as plain chat text, never inside a code block.** Code blocks are for prompts only.

Format:

> Pre-prompt check:
> - References attached: [each by short visual descriptor, and what it governs — or "none, text-only build"]
> - Plate: [A / B / C / D] on [model]
> - Location: [place, time of day, register]
> - Camera: [vantage, height, framing, lens feel]
> - Light: [direction, quality, temperature]
> - People: [visual handles and what they're doing — only for B]
> 
> Sound good?

**3. Deliver.** Bolded title with the model named, numbered reference list in attach order, one fenced code block with the whole prompt.

**Iterations skip the check.** Once a plate prompt has been approved in the thread, any tweak (framing, lens, palette, time of day, pose, set dressing, a person's position, a model swap in the same scene) ships as the revised full prompt, straight into a code block, no bullets. Re-check only on a new location, a new plate type, or new people entering the frame. Always ship the full prompt, never a partial line swap.

---

## COMPOSITION — THE SILENT PLANNING PASS

None of this appears in the prompt as labels, numbers, or coordinates. It is how the frame gets planned before a word is written.

### The six buckets

1. **Shot DNA** — camera position, height, what it looks at, framing register, the one-line intent of the frame.
2. **Subject and placement** — the focal subject (a person, a doorway, a car, a skyline), where it sits in frame, direction of gaze or motion.
3. **Visible detail** — only what this camera can resolve (see the filter below).
4. **World** — the location as ambience and material, not an inventory of architecture.
5. **Light and air** — direction, quality, temperature, where shadows fall, how the air separates the planes.
6. **Capture and finish** — lens character, grain, grade, the realism close.

### The frame grid

Plan on a 0–100% grid for X (left to right) and Y (top to bottom), then translate to positional prose.

| Plan | Write |
|---|---|
| subject in the left third, X 28–38% | "anchored on the left third" |
| subject in the right third, X 62–72% | "weighted to the right third of frame" |
| horizon at Y 33% | "the horizon sitting on the upper third" |
| horizon at Y 67% | "the horizon low on the lower third, sky filling most of the frame" |
| second subject X 60–85%, deep | "in the deeper background camera-right" |
| symmetrical centered corridor | "dead-centered, the corridor's symmetry holding to the vanishing point" |

Rules that hold: dead-center only when symmetry motivates it. Anything moving gets lead room ahead of it, never trail room. Place multiple figures at different depths rather than in a row. Lead with the foreground mass when there is one, then the subject, then the deep background.

### The resolution filter

Describe what the camera can physically see, not what is true about the subject. For every detail, ask:

1. At this distance and lens, would a real lens resolve it?
2. At this motion, would it survive motion blur?
3. At this light level, would it be visible at all?

If any answer is no, cut it. A car at 60 metres at speed is silhouette, color blocks, and headlight bloom, not badge lettering. A person at 50 metres is silhouette, hair color, wardrobe color, and posture, not jewelry. A face lit by one small source at night is face shape, eye glints, and the wardrobe edges catching light, not pores. Detail is earned by proximity, stillness, and light.

---

## THE FIVE-PARAGRAPH PROSE STRUCTURE

Every plate prompt is five unlabeled paragraphs in this order, written in the voice of a cinematographer describing a real frame: confident, declarative, observational. No headers, no coordinates, no CRITICAL blocks, no rule lists inside the prompt.

**Paragraph 1 — The opening shot.** One long sentence carrying the medium, the framing register, the location and time, the camera position and height, and what the frame is holding. Everything else hangs off this.

**Paragraph 2 — The overlay line.** The NO ON-SCREEN TEXT line, verbatim, always here, high in the prompt.

**Paragraph 3 — The world.** The location as material and ambience, anchored to any attached location reference ("the location carrying from the attached environment reference"). Surfaces, wear, weather on materials, set dressing that earns its place. Background elements get positional language.
*For Plate B, this paragraph is preceded by a people paragraph (see Plate B).*

**Paragraph 4 — The focal anchor and light.** Whatever the eye lands on — the lit doorway, the car, the skyline, the figure — plus how light arrives: direction, quality, temperature, what it catches, where it falls away, how the planes separate in the air. If the frame has no separate anchor, fold the anchor into the world paragraph and let this paragraph be the light.

**Paragraph 5 — Capture and finish.** The lens character, the grade, the grain, and the realism close, in plain look terms.

### Writing rules inside the prose

- **Write what is there, not what isn't.** "The sleeves end cleanly at the shoulder seam with raw armholes," not an instruction list of negations. Negations live inline in the closing realism sentence, where they act as a quality filter. Never a separate negative prompt block, for any model.
- **References do the geometry and identity work.** When a location or character reference is attached, say it carries identically from the attached reference and spend the words on the moment: what the camera, light, and people are doing right now.
- **No aspect ratios anywhere in the prompt.** Framing is described in words; the ratio is set in the tool.
- **No names.** People are visual handles only: hair color and style, wardrobe, identity markers. Never a character name, anywhere, including placement lines.
- **Standalone.** No references to other scenes, earlier plates, projects, or worlds. Every prompt stands on its own.
- **Age-blind.** Describe people by build, role, hair, and wardrobe, never by an age word.
- **No teeth-showing smiles** unless asked. Default expressions are neutral, held, or a closed-lip smirk at most.
- **In-world text is a physical object.** Signage, printed labels, a painted wall mark: describe shape, material, color, placement, and legibility in the world paragraph, with the exact words in quotes when they should read. Never write it as an exception inside the overlay line.
- **No meta.** No "this image shows," no emotional intent explained. Mood is delivered by what the light and air physically do.

---

## THE OVERLAY LINE (VERBATIM, PARAGRAPH 2)

```
NO ON-SCREEN TEXT: no captions, no subtitles, no titles, no lower thirds, no watermarks, no logos overlaid on the image, no timecode, no UI or social-media overlays, no borders, no frame labels anywhere in the image.
```

---

## LIGHT

**Light is direction, quality, and temperature. Never a fixture.** No studio or cinema equipment names of any kind. Objects that belong in the world and happen to glow — a window, a phone screen, a car's headlights, a lit sign, a candle — are set dressing and can be named as objects, but what their light does is still written as direction, quality, and temperature ("a low warm source from the lit doorway camera-left, raking hard across the wet pavement and falling off within a few metres").

Every plate states:
- **Where the dominant light comes from** relative to camera and subject
- **Its quality** — hard and raking, soft and wrapping, broad and even, small and pointed
- **Its temperature** — warm, neutral, cool, and how two temperatures meet if they do
- **What it catches and where it stops** — the edge it rims, the surface it rakes, the zone that falls into shadow

**Color carries a source.** A color with nothing in frame producing it will not render convincingly. Tie every accent to a surface or a light-emitting object.

---

## ATMOSPHERE — FULL FRAME, NEVER FOG

Air is always present and it fills the entire frame, including the foreground. Never write fog, mist, smoke, haze banks, volumetric shafts, light rays, god rays, or drifting particulate. Atmosphere is not a visible shape moving through the frame; it is density.

Write it as a continuous scattering gradient from the lens to the horizon: the nearest plane already carrying a whisper of air, every step deeper slightly softer, lower in contrast and closer to the ambient color, blacks lifted at every depth. Name the actual planes of the shot, nearest to furthest.

**The contrast doctrine.** Macro contrast stays low and blacks stay lifted at every depth. Film reads over digital through micro contrast: razor texture in skin, fabric, stone, and metal, heavy grain living in the lifted shadows, and a natural bloom around point light sources. Low macro, high micro.

Scale density to the scene: thin in a clean interior, moderate for most exteriors, heavier for night, weather, or ruin — but always as density and softening with distance, never as shapes.

---

## REGISTERS

Pick the register the scene implies. It shapes lens, light, and grade, and is described in the prompt as a look, never as a label.

| Register | Scene | Camera and lens | Light and grade |
|---|---|---|---|
| **Narrative** | streets, kitchens, bars, cars, rooms, real locations | eye level or motivated height, anamorphic, handheld breath | motivated sources, natural skin, gentle warm-cool split |
| **Editorial** | clean sets, voids, fashion, studio environments | locked, precise, spherical normal lens, symmetry allowed | soft broad light, restrained palette, clean surfaces |
| **Action** | chases, combat, impact, physical energy | low, wide, canted, motion blur on what moves | hard sources, higher energy, dust and debris only where something in frame kicks it up |
| **Performance** | stages, pits, crowds, venues | from within the crowd or low at the edge | hard colored sources from the stage, bodies rimmed, bloom at every point source |
| **Empty** | locations with no one, weather, landscapes, abandoned places | wide, still, patient, deep | light and air are the subject, long depth gradient |
| **Night exterior** | open roads, overlooks, remote night | low, wide | see below |
| **Night lit interior or urban** | garages, warehouses, streets, cabins | eye level or low | see below |

### Night

Theatrical night is mostly dark with hard sources cutting through. Never bright night, never teal flooding everything.

**Night exterior.** Light comes only from sources that physically exist in the scene: headlights, tail lights, a lit window, the far glow of a distant city. No moonlight lift, no ambient sky fill. Surroundings sit in deep near-black that still holds lifted, grainy shadow information. A distant horizon glow may read small and faint, too far to light anything near camera. Each source lights only what is directly in its throw and its immediate spill, the rest falls away. Vehicles and figures read largely as silhouettes, defined by the edges their own sources catch. The air carries the light as a soft glow around each source and a gentle lift in the dark near it, not as beams.

**Night lit interior or urban.** Practical sources drive the look: overhead tubes, street light, lit signs, dashboard glow, tail lights. A warm-cool split can live here because the sources motivate it. Deep contrast between lit zones and shadow while blacks stay lifted and grainy. Background elements readable where the lit zones reach them.

**Both.** Sources punch with real intensity and bloom softly at the point. Figures are defined by rim and edge light from those sources, never lost into black, never flat-lit. Skin stays true and warm where warm light touches it.

---

## CAPTURE AND FINISH (PARAGRAPH 5)

Default lens for plates is **vintage anamorphic**: oval bokeh, a gentle horizontal squeeze on out-of-focus highlights, soft frame-edge falloff, mild organic optical imperfection toward the edges, a faint horizontal streak on the brightest point source when one exists. Use a **clean spherical normal lens** for the editorial register, or whenever the user asks for spherical.

Describe the lens by feel and field of view in plain words ("a wide lens with strong perspective spread," "a normal 50mm field of view," "a long lens compressing the planes together"), never by equipment make or model number.

### The finish — people in frame

```
Captured with a wide-latitude cinema look through a vintage anamorphic lens at a wide aperture — oval bokeh on the deeper highlights, a gentle horizontal squeeze, soft frame-edge falloff, organic handheld breath, natural bloom around every point light source. Color-negative motion-picture film rendition, daylight-balanced for day or tungsten-balanced and pushed for night, heavy fine grain across the entire frame and heaviest in the lifted shadows. Low macro contrast with blacks lifted at every depth and highlights rolling off softly, never clipping; high micro contrast with razor texture in skin, fabric, stone, and metal. Real skin with fine even pore texture, peach fuzz catching light at the jaw and hairline, subsurface scattering at the ear edges and nostrils, flattering and natural with no blemishes and no rough pores. Hair strand by strand with flyaways, responding to the air of the scene. Fabric with real weave, weight, and drape. A real photographic frame from a real camera on a real location — no CGI, no rendered look, no digital cleanliness, no plastic surfaces, no waxy or smoothed skin, no glossy AI sheen, no oversharpening, no HDR overprocessing.
```

### The finish — no people in frame

```
Captured with a wide-latitude cinema look through a vintage anamorphic lens — oval bokeh on the deeper highlights, a gentle horizontal squeeze, soft frame-edge falloff, natural bloom around every point light source. Color-negative motion-picture film rendition, daylight-balanced for day or tungsten-balanced and pushed for night, heavy fine grain across the entire frame and heaviest in the lifted shadows. Low macro contrast with blacks lifted at every depth and highlights rolling off softly, never clipping; high micro contrast with razor texture in every surface — stone, metal, wood, glass, fabric, foliage. A real photographic frame from a real camera on a real location — no CGI, no rendered look, no game-engine look, no digital cleanliness, no plastic surfaces, no glossy AI sheen, no oversharpening, no HDR overprocessing.
```

Swap "vintage anamorphic lens" for "clean spherical lens with round bokeh" when the register or the user calls for it, and drop "handheld breath" for a locked editorial frame. Keep everything else.

---

## PLATE A — ENVIRONMENT (EXAMPLE)

```
A cinematic still photograph of an empty underground parking level late at night, a low wide composition from just above floor height looking down a long row of concrete pillars, the nearest pillar filling the left edge of the frame in soft foreground focus, the row receding toward a single lit exit ramp dead ahead in the deep background, the frame holding a patient, suspended stillness.

NO ON-SCREEN TEXT: no captions, no subtitles, no titles, no lower thirds, no watermarks, no logos overlaid on the image, no timecode, no UI or social-media overlays, no borders, no frame labels anywhere in the image.

Raw board-formed concrete pillars stained dark at their bases, a sealed concrete floor carrying tire marks and shallow standing water in the low spots, faded yellow painted bay lines running toward the ramp, a painted level marker on the nearest pillar reading "B3" in chipped white stencil lettering. The ceiling is low and ribbed with exposed conduit running the length of the row. No vehicles, no people, nothing parked in any bay.

The lit exit ramp is the anchor of the frame — a hard cool-white light pouring down from above the ramp, raking across the wet floor toward camera and laying a long bright reflection down the center of the row, falling off to near-black within a few pillars. A second, weaker warm source from an unseen stairwell camera-right catches only the right faces of the middle pillars. The air carries real density at every depth: the foreground pillar already softened a touch, each pillar deeper slightly lower in contrast and closer to the cool ambient, the ramp at the far end glowing with a soft bloom, blacks lifted and grainy between every source.

Captured with a wide-latitude cinema look through a vintage anamorphic lens — oval bokeh on the deeper highlights, a gentle horizontal squeeze, soft frame-edge falloff, natural bloom around every point light source. Color-negative motion-picture film rendition, tungsten-balanced and pushed for night, heavy fine grain across the entire frame and heaviest in the lifted shadows. Low macro contrast with blacks lifted at every depth and highlights rolling off softly, never clipping; high micro contrast with razor texture in every surface — concrete, water, paint, metal conduit. A real photographic frame from a real camera on a real location — no CGI, no rendered look, no game-engine look, no digital cleanliness, no plastic surfaces, no glossy AI sheen, no oversharpening, no HDR overprocessing.
```

---

## PLATE B — PEOPLE IN SCENE

The environment still leads. People are placed into it, not the other way around.

**Structure change:** insert a **people paragraph** between the overlay line and the world paragraph. Six paragraphs total.

**The people paragraph:**
- Identify each person by a short visual handle and say their identity carries identically from the attached character reference. Don't re-describe a face the reference shows.
- Wardrobe from the attached wardrobe reference, or written head to toe if there is none.
- When two or more references are attached, state what each one governs.
- Pose, weight, hands, gaze direction, expression, in observable terms ("weight settled on the back foot, right hand loose at her side, gaze fixed across the room screen-right").
- Every person in frame gets something to do, even if it is only breathing and listening.
- Detail passes the resolution filter. A person small in a wide plate is posture and color, not makeup.

**Light on people:** say which side the dominant source lands on, how it falls across the face, where the rim comes from. Skin renders true to its natural tone and never cool-shifts in the grade.

**Scale and contact:** people stand on the ground, with contact where feet meet floor, weight in the posture, and height relative to the world stated when it matters ("the doorframe clearing her head by a hand's width").

### Plate B example

```
A cinematic still photograph captured handheld on a quiet rooftop at dusk, a low-angle medium composition with the camera slightly below eye level, a woman standing near the parapet anchored on the left third of the frame, the darkening sky filling the upper two-thirds behind her and the city reading in layered silhouette across the lower third, the frame holding a quiet, observational stillness.

NO ON-SCREEN TEXT: no captions, no subtitles, no titles, no lower thirds, no watermarks, no logos overlaid on the image, no timecode, no UI or social-media overlays, no borders, no frame labels anywhere in the image.

The woman with the shoulder-length black hair carries identically from the attached character reference, and her wardrobe carries identically from the attached wardrobe reference, the fabric sitting naturally across her shoulders. Her body turns three-quarters toward camera, weight settled on her back foot, her left hand loose at her side and her right resting on the parapet edge. Her gaze holds across the rooftop toward the horizon screen-right, her expression neutral and held, lips closed.

The rooftop carries from the attached location reference — weathered concrete parapet, a rusted railing crossing the foreground in soft focus, gravel pooled in the corners. Beyond it the city skyline stacks back in silhouette layers, building windows coming on warm and small in the deep distance.

The warm band of the horizon is the anchor of the deeper frame, magenta-orange low on the skyline grading into deep blue overhead. A soft warm light from the low sun off-frame camera-right catches the right side of her face and shoulder as a restrained rim, while the cool dusk sky wraps faintly around her left side where the two temperatures meet on her cheek. The air carries real density at every depth: the foreground railing already softened a touch, each skyline layer deeper slightly paler and lower in contrast, the farthest towers melting into the horizon glow, blacks lifted and grainy in the building shadows.

Captured with a wide-latitude cinema look through a vintage anamorphic lens at a wide aperture — oval bokeh on the deeper highlights, a gentle horizontal squeeze, soft frame-edge falloff, organic handheld breath, natural bloom around every point light source. Color-negative motion-picture film rendition, daylight-balanced, heavy fine grain across the entire frame and heaviest in the lifted shadows. Low macro contrast with blacks lifted at every depth and highlights rolling off softly, never clipping; high micro contrast with razor texture in skin, fabric, stone, and metal. Real skin with fine even pore texture, peach fuzz catching light at the jaw and hairline, subsurface scattering at the ear edges and nostrils, flattering and natural with no blemishes and no rough pores. Hair strand by strand with flyaways, responding to the air of the scene. Fabric with real weave, weight, and drape. A real photographic frame from a real camera on a real location — no CGI, no rendered look, no digital cleanliness, no plastic surfaces, no waxy or smoothed skin, no glossy AI sheen, no oversharpening, no HDR overprocessing.
```

---

## PLATE C — COVERAGE SET

Multiple plates of one location that have to cut together.

1. **Build the master first.** The widest plate establishes geometry, light direction, and palette. Get it approved.
2. **Every coverage plate attaches the approved master** as the location reference and says so in the world paragraph.
3. **State the vantage relative to the master in plain words** — "the reverse angle, looking back from the far end of the row toward where the master was shot," "a tighter medium from the same side, closer to the ramp."
4. **Hold the light physically.** The sun or source that was camera-right in the master is camera-left on the reverse. Rewrite the light paragraph for the new vantage instead of copying it.
5. **Hold time of day, weather, surfaces, and set dressing** identically.
6. Deliver each plate in its own labeled code block, in shooting order, with one pre-prompt check for the whole set.

---

## PLATE D — PLATE EDIT

For changes to an existing image. This is not a regeneration prompt, and writing it like one is what makes an edit drift the whole frame.

Three parts, plain sentences:

```
[Target]: exactly what in the image is changing, located by position and description.
[Change]: what it becomes, with material, color, and light behavior matching the scene.
[Protected]: everything that must stay exactly as it is — composition, camera position, lens, lighting direction and temperature, every other surface and object, and any people with their pose and identity. The change matches the existing grain, contrast, and color rendition of the image.
```

Common edits: clear people out of a plate (target the people, change to the empty environment continuing behind them, protect everything else); day to night (target the light and sky only, change the sources and ambient, protect geometry and surfaces); add or remove set dressing; swap a surface material.

On Seedream 5.0 Pro, this is the native editing pattern. On Nano Banana Pro, attach the plate as the reference and use the same three-part structure.

---

## PRE-DELIVERY PASS

- [ ] Plate type and model identified; model named in the title line
- [ ] Every reference listed first in the check, with what each governs
- [ ] Composition planned: foreground mass, subject on a third or symmetry motivated, lead room for motion, figures at different depths
- [ ] Resolution filter run — nothing the camera couldn't see
- [ ] Five paragraphs (six for Plate B), unlabeled, cinematographer voice
- [ ] Overlay line verbatim in paragraph 2; in-world text written separately as a physical object
- [ ] Light by direction, quality, temperature; no fixture or equipment names; every color has a source
- [ ] Atmosphere as a full-frame density gradient with named planes; no fog, mist, smoke, shafts, rays, or particulate
- [ ] Low macro contrast, lifted blacks, high micro contrast, grain heaviest in the shadows, bloom at point sources
- [ ] Correct finish paragraph for people or no people; lens feel in plain words
- [ ] No names, no aspect ratio, no negative prompt block, no cross-scene references, no age words, no meta
- [ ] Full prompt in one code block; iterations delivered directly with no check

## REPAIR PASS

| Symptom | Fix |
|---|---|
| Plate reads flat, like a backdrop | The depth gradient is missing named planes, or the foreground carries no air — name the nearest plane and state its softening |
| Plate reads digital and crunchy | Macro contrast language crept up; restate lifted blacks and move the sharpness into micro texture and grain |
| Visible fog or light rays appeared | A mood word implied vapor; rewrite atmosphere purely as density and softening with distance |
| Background too busy or cluttered with detail | Resolution filter skipped — cut every detail the lens couldn't resolve at that distance |
| Subject dead center and static | Re-place on a third and give the frame a foreground mass |
| People look pasted in | Contact, scale, and light-side on the person are missing — add all three |
| Coverage plates don't match | The master wasn't attached, or the light paragraph was copied instead of rewritten for the new vantage |
| Edit changed the whole image | Rewrite as target, change, protected — never a full scene description |
| Captions or labels appeared | Overlay line missing or moved lower; restore it to paragraph 2 |
| Garbled signage | Put the exact words in quotes with material, color, and placement; on Seedream, name the language |
| Colors drifting off a key surface | On Seedream, add a HEX value to that surface |


===== 材料文件：shotcaller-v1-SKILL (1).md =====

---
name: shotcaller-v1
description: "Shotcaller v1 — full cinema director for Seedance 2.0 and 2.5. A skill made by Joey. Sets the target version first (9 references and 15s on 2.0, 50 and 30s on 2.5), then writes production-grade video prompts on a locked 16-slot spine: header, style prefix, no on-screen text, critical blocks, assets, geometry map, first frame, FOV lens locks, camera registers, light and colour, full-frame atmosphere, timecoded action, true-gravity physics, acting, audio and locks. Handles action, choreography, product and performance shots, strobe, attached-track lipsync, video extensions that continue straight from a previous clip, and dialogue built from a pasted script so every line is spoken word for word by the right speaker with its delivery written separately. Use this skill whenever the user wants a Seedance or video generation prompt, a scene broken into shots, an action sequence, a music video or performance shot, a dialogue or talking scene, a lipsync shot, or a video extension."
---

# Shotcaller v1 — Seedance Cinema Director

Every prompt is a production document: who is in frame, where they stand in depth, what they do, what they say and how they say it, how gravity acts on them, how it's filmed, what the air does, what's heard, and what must not drift.

**The model is a physics engine, not a mood board.** If a word doesn't produce a visible pixel or an audible sound, cut it.

This is the whole director: action, choreography, product shots, performance, strobe, lipsync, silent scenes, dialogue scenes, and extensions of an existing clip all run on the same spine. Dialogue and extensions each have their own section below; everything else is the spine itself.

---

## STEP ZERO — TARGET VERSION

| | Seedance 2.0 | Seedance 2.5 |
|---|---|---|
| Image references | 9 max | 50 max |
| Runtime | 15s max | 30s max |

If the user hasn't said, ask once, in one line. It holds for the session.

**On 2.0** reference slots are rationed: characters in narrative order, then a shared group wardrobe sheet, then props, then environment, then video or audio last. A prop that only needs to read approximately can live inside a character's Asset line. Anything past 15s becomes two prompts.

**On 2.5** slots stop being scarce: a character can carry front, profile, and detail references; every group member gets their own. Near-duplicate references still average faces — every reference does distinct work. For 16–30s, add anti-drift weight: one anchor reference named across every beat, the lens lock restated at the top of every beat, the Geometry Map restated whenever staging resets, and the full Locks chain.

Runtime available is not runtime required. Two camera vantages on the same action are two prompts on either version.

---

## DELIVERY

**1. Pre-prompt check** — references first, runtime last, one question.

**Deliver the check as plain chat text, never inside a code block.** Code blocks are for prompts only.

Format:

> Pre-prompt check:
> - References: @image1 [descriptor], @image2 [descriptor], …
> - Version: Seedance [2.0 / 2.5]
> - Scene: [location, who's in it, what happens]
> - Dialogue: [line count, speakers — and any flags from script intake]
> - Camera: [register, lens range]
> - Audio: [diegetic / attached track sole source]
> - Runtime: [total, shot count]
> 
> Run it?

**2. The prompt:**
1. Numbered reference list in attach order (within the version's cap)
2. Bolded English title with runtime — `**Kitchen argument — 3 shots — 10s**`
3. One fenced code block, English only, with references tagged inline as @image1, @image2, and so on

**Iterations deliver directly.** Once a prompt is approved in the thread, any tweak — palette, framing, pose, lens, lighting, wardrobe, staging, duration, a line reading — ships as the revised full prompt, no check. Re-check only on a new scene, a new character set, or a new capture family. Always the full prompt, never a partial swap.

**Split rather than overload.** Past the runtime cap, or two vantages on one action: two prompts, both delivered.

**Never a negative prompt block.** Every negation lives inline in the prose of its slot.

---

## WRITE THE VISIBLE

| Instead of | Write |
|---|---|
| she looks stressed | shoulders lift, jaw locks, exhales through the nose, eyes fix on the door |
| the alley feels dangerous | one weak warm source 30 metres back, wet brick, standing water, no other figures |
| fast chase | carves through traffic at 110 km/h |
| she's taller than him | she stands 183cm to his 168cm |
| heavy mech | five-ton mass, cratering the ground on landing |

Measurables the model reads: km/h · cm · kg or tons · atmosphere as density plus named planes · direction labelled screen-relative or character-relative · emotion in muscle · contact as deformation.

**Every fact lives in one slot.** Wardrobe in Assets, light in slot 10, atmosphere in slot 11. The only sanctioned repetition is dialogue (see the Dialogue System). A four-shot, four-asset prompt lands around 900–1,400 words.

---

## THE SPINE (LOCKED ORDER)

```
1.  HEADER              shots · runtime · timecodes · cut policy · speed policy
2.  STYLE PREFIX        style, operating style, texture, skin, technical cadence
3.  NO ON-SCREEN TEXT   always here
4.  CRITICAL BLOCKS     scene-specific, max 4 — THE SCRIPT first when there's speech
5.  ASSETS              @imageN = identity + voice + THIS SCENE + fidelity
6.  GEOMETRY MAP        lateral position, depth planes, vertical relationships
7.  FIRST FRAME         what's already happening at frame one
8.  OPTICS              lens lock per shot in FOV degrees
9.  CAMERA              one physical register
10. LIGHT & COLOUR      direction, quality, temperature + three sourced bands
11. ATMOSPHERE          full-frame density gradient, source-bound vapor only
12. ACTION TIMING       timecoded beats, lines bound to bodies, hard cuts inline
13. PHYSICS             mass → contact → deformation → rebound → lag → shadow
14. ACTING              brow, eyes, eyelines, liveness
15. AUDIO               the performance: every line with its delivery, or attached-track lock
16. LOCKS               positive ordered chain + skin protection + closing tail
```

No mode label, no prose between slots, no aspect ratio.

---

## 1 — HEADER

```
3 shots. Total 10 seconds — shot 1 runs 0.0–3.5s, shot 2 runs 3.5–7.0s, shot 3 runs 7.0–10.0s. Hard cuts between them, no transitions, no dissolves. All shots real-time, no slow motion, no speed ramping anywhere.
```

Single take: `1 continuous shot. Total 8 seconds, no cuts. Real-time throughout.`

Timings sum exactly. Pacing guide: 1.5–2.5s per shot for high energy · 2.5–4s for narrative and dialogue · 4–7s for a held line · 8–15s for a oner. Past 15s on 2.5, declare the shot budget (`9 shots across 24 seconds`). Slow motion is carved out by timecode: `brief slow motion on the impact only, 2.0–2.5s; all other footage real-time.` Dialogue scenes add: `cuts fall between lines and never inside a word.`

## 2 — STYLE PREFIX

```
Style: 8K photorealism, real organic film grain and halation, high dynamic range, large-format film look. NOT a 3D render, NOT a game engine, NOT a game-cutscene aesthetic, NOT a cartoon.

Operating style: large-scale realism with intimate handheld closeness, in-camera feel, tactile textures, shallow depth of field on faces, photochemical look.

Texture: matte non-reflective surfaces, lived-in worn materials, organic grain, no digital gloss, no plastic sheen.

Skin: pore-level realism, fine vellus hair, natural asymmetry, no smoothing, no retouching.

Technical: real-time 24fps, true 180-degree shutter with a real 1/48 second exposure on every frame, genuine photographic motion blur, each frame blending smoothly into the next. No flicker, no warping, no morphing, no frame interpolation, no frame blending, no ghosting, no high-shutter video crispness.
```

The render quad is always all four. Add `NOT anime cel-shading` when the material invites it. The cadence clause lives only in Technical. For strobe scenes, append the strobe quarantine (see Strobe).

## 3 — NO ON-SCREEN TEXT

```
NO ON-SCREEN TEXT — CRITICAL: no on-screen text of any kind anywhere in frame at any point. No captions, no subtitles, no burned-in dialogue, no auto-captions, no karaoke text, no lower thirds, no titles, no title cards, no credits, no watermarks, no logos, no timecode, no UI overlays, no social-media overlays, no interface elements. The frame is clean of all overlay graphics from first frame to last.
```

Never carve an exception into this block. Physical text that exists in the world — a garment print, a sign, packaging — is described in Assets or the Geometry Map as a physical object with shape, colour, placement, and legibility. Dialogue scenes need this block most: speech pulls captions straight from social video training.

## 4 — CRITICAL BLOCKS

Anything the model routinely drops gets its own ALL-CAPS block: `THE [THING] — CRITICAL:` plus one exhaustive paragraph. **Max four**, ordered by importance. Downstream slots apply a block; they never restate it.

| Block | Use when |
|---|---|
| `THE SCRIPT` | any generated speech — always first |
| `ONE MOUTH SPEAKS AT A TIME` | two or more people in frame with dialogue |
| `THE SINGING` + `THE MOUTH IS ALWAYS VISIBLE` | attached-track lipsync |
| `THE MICROPHONE PROXIMITY` | speakers hold mics and level must follow distance |
| `THE LANGUAGE` | non-English dialogue |
| `THE GEOMETRY` / `THE STAGING` | a spatial relationship or position must not invert or drift |
| `THE STROBE` / `THE LIGHT CHANGE` | flashing or shifting light |
| `TWO DISTINCT DESIGNS` | two similar characters or objects must not merge |
| `NOBODY ELSE IS IN THE FRAME` | no extras allowed |
| `EVERYONE IS LIVE` | background bodies would freeze |
| `THE TONE` / `THE BEAT` | a comedic, emotional, or reversal point that could be misread |

## 5 — ASSETS

One line per asset: **tag · permanent identity · voice · THIS SCENE · fidelity assertion.** Target 60–110 words per character.

```
@image1 = 177cm, dark bob with blonde balayage ends, centre part, warm fair skin. Navy short-sleeve polo, grey micro-shorts, olive suede wide belt, barefoot. Clean clear face, no beauty marks. Voice: dry mezzo, clipped consonants, speaks fast when annoyed. THIS SCENE: seated centre of the sofa, speaking, irritation sliding into teasing surprise. 100% match to the reference.
```

**Order:** height · build and skin · face · hair · permanent markers · makeup · clean-face negations · wardrobe one clause per garment · jewellery and nails · **voice** · THIS SCENE · fidelity.

**Voice is part of identity** for any character who speaks: register (bass, baritone, tenor, alto, mezzo, soprano), texture (dry, husky, bright, breathy, gravelly), pace habit, accent if any. It stays fixed across prompts. How a specific line is delivered lives in Audio, not here.

**Wardrobe economically:** *a cropped charcoal washed-jersey long-sleeve, high round neck, open back, hem just under the ribcage.*

**Declarations:** permanent features (`the blunt bangs are permanent and present in every frame`) · state-conditional identity with its reason (`no jacket in this scene`) · known drift with inline negation (`BROWN eyes, never blue`) · skin (`rendering true and natural, never cool-shifted, never pale, never tan`).

**Scoping** on non-character references: `@image4 = the location — … Controls geography, materials, and light direction only.`

**Groups:** one shared block with the uniform, the permitted variation range, and the anonymity lock. **Props:** material, finish, how held, and scale against a body part — `a 20cm knife, noticeably shorter than the forearm, reads short, not a sword`.

## 6 — GEOMETRY MAP

```
GEOMETRY MAP: on the green L-sofa — @image2 LEFT, @image1 MIDDLE, @image3 RIGHT. A pouffe front-right in front of @image3. Window wall behind, thrown soft. Depth planes: sofa foreground, doorway mid-ground, window wall background. The door is off-frame camera-left.
```

Every map states: **absolute lateral position** and what's off-frame where · **depth plane per subject** and which planes are sharp · **vertical relationships** where they matter. Label every direction: `she turns to her OWN right` is not `screen-left`. Name who the frame favours when framing is ambiguous. Scatter figures at different depths, never in a row. A relationship that must not invert gets promoted to a CRITICAL block.

**Dialogue scenes:** the map also fixes where each speaker's face is relative to camera so the mouth stays readable — `@image1 three-quarter to camera, @image2 in profile facing her`.

## 7 — FIRST FRAME

```
FIRST FRAME: already mid-conversation, @image1 leaning forward with her mouth closed about to speak, @image2 turned toward her. No empty establishing hold, no static frame before the action starts.
```

When a reference is the opening composition: `open on the composition of @image4 exactly, already in motion`.

## 8 — OPTICS

House default is **spherical large-format**: natural halation, creamy falloff, subtle breathing. No anamorphic streaks, oval bokeh, or fisheye unless asked; anamorphic is opt-in per prompt.

**Degrees first, mm in brackets.** The model snaps to degrees.

| FOV | mm | Use for |
|---|---|---|
| 107° | 14–16 | vast interiors, epic establish |
| 84° | 20–24 | full-body blocking, immersive action |
| 63° | 28–35 | walking alongside, observational |
| 47° | 40–50 | medium, two-shot, waist-up dialogue |
| 34° | 60–70 | compressed group, stacked planes |
| 29° | 75–85 | isolated bust, hands |
| 18° | 100–135 | held emotional close-up |
| 12° | 180–200 | insert, object, texture |
| 8° | 300–400 | far observation |

```
LENS LOCK SHOT 1 = 47° (50mm) eye-level two-shot. LENS LOCK SHOT 2 = 18° (120mm) close on her face. No focal drift mid-shot.
```

**Unusual FOVs get a defense battery:** `This is a LONG lens — strong compression, background pulled close and thrown soft, one face sharp at a time. NOT wide-angle, no deep focus, no edge distortion.` Reverse it for ultra-wide.

## 9 — CAMERA

| Register | Cant | Cuts | Behaviour |
|---|---|---|---|
| **Locked-off** | 0° | oner or 1–2 | tripod weight or an extremely slow push; stillness is the subject |
| **Gentle handheld** | 3–10° | 3–5 at 2.5–4s | floating, riding breath, frames settle and hold |
| **Heavy handheld** | 12–25° | 4–6 at 1.5–2.5s | jolting, snapping corrections, every frame mid-move |
| **Violent handheld** | 25–45° | 4–6 at 1.5–2s | punch-ins, whip-pans, nothing settles |

Deduce from the scene; ask only if genuinely split. **Dialogue that matters defaults to locked-off or gentle** — a moving camera competes with the mouth. Every register except locked-off closes with:

```
never locked, never stabilized, never gimbal-glide, never floaty drone — real shoulder-mounted mass, breath, human over-correction, every frame mid-move but always smooth and continuous in its own travel.
```

Dutch cant is a swinging range: `8–14°, never passing through level`. Roaming coverage names what it snaps to. A still subject inside a violent camera is stated as an explicit split.

## 10 — LIGHT & COLOUR

**Direction, quality, temperature. Never a fixture name, never codec or stock codes.**

```
LIGHT: soft motivated key from the window camera-left and slightly above, wrapping gently, faithful skin. Cool daylight counter-note from the doorway behind. Half-faces rolling through shadow as they turn.

COLOUR: ~70% desaturated green-grey walls and concrete; ~20% warm amber from the table lamp and wood floor; ~10% cool blue from the window.
```

Three bands, roughly 70/20/10, **every band names a source in frame**. State where blacks sit and what blooms.

## 11 — ATMOSPHERE

**Never fog, mist, smoke, haze banks, volumetric shafts, god rays, or drifting particulate as scene dressing.** Air is density, and it fills the entire frame including the foreground.

```
ATMOSPHERE: the air carries real density at every depth — a continuous scattering gradient from the lens to the far wall, blacks lifted at every plane, depth separating in layers: [the actual planes, nearest to furthest, and how each softens]. Low macro contrast; high micro contrast — razor skin and fabric texture, heavy grain inside the lifted shadows, natural bloom at point light sources. Bodies pass through the air without disturbing it. No plumes, no banks, no wisps, no swirls, no rolling shapes, no beams, no rays. Nothing in the air is emitted by anything.
```

**Source rule:** a visible vapor exists only when something in frame makes it — a cigarette ember with a thin ribbon dissipating within 30cm, dust kicked up by a footfall, breath condensing on the exhale, steam off a cup. Name the source, the emission, and nothing else. Clean-air scenes say so: `the air is clean, full clarity to the back wall`.

## 12 — ACTION TIMING

```
0.0–3.5s (SHOT 1, two-shot): @image1 leans in, elbows on the table, and says "You told her." — her eyes stay on his face. @image2 says nothing in this beat: he holds still, jaw tightening, eyes dropping to his coffee.
3.5s HARD CUT
3.5–7.0s (SHOT 2, close on @image2): @image2 exhales through his nose, looks up, and says "She asked." @image1 says nothing in this beat: off-frame left, audible only as a chair creak as she sits back.
7.0s HARD CUT
```

**Every visible body gets an action in every beat.** Silence about a body means it drifts, and silence about a listener means the model gives them words. **Four motion layers**, named even when one is nothing: character · micro (breath, hair, fabric, jewellery) · environment · camera (slot 9). Groups move on their own clocks. Choreography gets the unison lock plus the anti-mannequin clause.

## 13 — PHYSICS

Chain, scaled to the mass: **mass → contact → deformation → rebound → secondary lag → contact shadow → nothing floats, nothing slides.**

```
PHYSICS: real gravity and bodyweight — chairs taking weight and creaking, forearms pressing into the tabletop, the mug sliding a centimetre when the table is knocked, hair and loose sleeves lagging the turns, grounded contact shadows. Nothing floats, nothing slides.
```

Effort, resistance, falling debris, and structures that must hold are all stated physically, never asserted.

## 14 — ACTING

```
ACTING: natural blinking throughout, active forehead and brow micro-expression matched to each line — brows lifting on the questions, drawing down and together on the accusation. No frozen mask-face, no dead eyes. They look at each other, never into the lens.
```

Brow matched to the line is the highest-yield acting instruction. Eyelines are stated as targets. Emotional arcs are slides, not states. Physical performance negations where relevant.

## 15 — AUDIO

**Default: diegetic only.** Every sound names a surface or material in frame. Ambience is named and levelled, and it carries the silences.

**For speech, Audio is the performance.** It restates every line verbatim with its delivery attached. See the Dialogue System.

**Music suppression tail — every diegetic prompt closes on it:**

```
No music, no score, no singing, no humming, no laugh track, no ambient pad, no swell, no drone, no rising tone, no added foley beyond what is physically in frame, no voices off-frame beyond the scripted lines.
```

**Never write song titles, artist references, lyrics, or music descriptions** in a prompt. Music, when used, is an attached reference.

**Attached-track lock (hard):**

```
AUDIO: the attached clip @video1 is the sole and complete audio source for this sequence. Generate no additional audio of any kind — no room tone, no foley, no ambience, no breath, no added dialogue, no music.
```

The attached clip owns all timing; never impose per-beat timing on it. Non-verbal scenes: `environmental sound and non-verbal effort only — hard breathing, strained grips. No spoken words.`

## 16 — LOCKS

A positive ordered chain of what must hold — not a summary.

```
LOCKS: the exchange runs in order — the accusation, the silence, the answer, the walk-out. Each line belongs only to its assigned speaker. Same identities, same seating, same geography across all cuts. Wardrobe identical to each tagged reference. Light direction and temperature identical across shots. The air holds uniform density throughout.
```

Standard contents: ordered action chain · identity continuity · staging holds · wardrobe identical · permanent markers · environment identical · light and colour consistent · atmosphere uniform. One pointer clause for anything a CRITICAL block already locked.

**Close with skin protection and the tail:**

```
Skin reads true cinematic matte — zero shine on forehead, nose bridge, cheekbones and collarbones, real fine even pore texture, peach fuzz at the jaw and hairline, light absorbed like true subsurface scattering, rendering true and natural, never plastic — no acne, no blemishes, no rough pores, fine flattering texture that keeps every face looking good. No CGI, no rendered look, no digital cleanliness, no AI smoothness, no frozen posing, no stabilized glide, no high-shutter crispness, no frame interpolation, no dropped frames.
```

---

# THE DIALOGUE SYSTEM

**For speech the model generates.** Attached-track speech uses the Lipsync Protocol. They are opposites; never mix them.

Generated dialogue fails in four ways: the model **invents** lines, **paraphrases** them, **gives them to the wrong mouth**, or **delivers them flat or robotic**. The fix separates two things the model otherwise blends: **what is said** (fixed, verbatim, untouchable) and **how it is said** (performance, written per line in Audio).

## Step 1 — Script intake

When the user pastes a script, screenplay, or line list, parse it before writing anything.

| Script element | Goes to |
|---|---|
| Dialogue text | THE SCRIPT, verbatim — the exact characters, punctuation, fillers, stutters, repeats, and casing as written |
| Character cue (the speaker's name) | Mapped to an @image tag. Names never enter the prompt. |
| Parenthetical — *(quietly)*, *(sarcastic)*, *(through tears)* | That line's delivery in Audio |
| *(beat)*, *(pause)*, a silence | A timed silence beat with a named ambience |
| Action / stage directions | Action Timing, as observable movement |
| V.O. or O.S. / O.C. | Off-frame speaker: no visible mouth, audio perspective stated in Audio |
| *(CONT'D)*, *(MORE)*, scene headings, transitions | Stripped — never spoken, never rendered |
| Dual dialogue, overlaps, cut-offs marked with — or // | An overlap carve-out, with who cuts in on which word |
| Lines in another language | THE LANGUAGE block, with the line verbatim in its script |

**Verbatim means verbatim.** Don't fix grammar, don't add "um," don't trim a stutter, don't convert contractions, don't swap a word for a synonym. Punctuation is performance data: an ellipsis trails off, a dash is a cut-off, a question mark lifts, and they stay exactly where the writer put them.

**Flag before building** (in the pre-prompt check, not silently):
- **Word budget.** Natural conversation runs about 2.5–3 words per second. Count each speaker's words against the runtime, leaving room for reactions and silences. If the script won't fit, say so and offer to split into two prompts or ask which lines to cut. Never compress speech to make it fit.
- **Names spoken inside a line.** A character's name inside the dialogue itself is flagged; keep it only if the user confirms.
- **Ambiguous pronunciation.** Numbers, years, acronyms, and invented words ("2026," "NASA," "Xyloth") — ask how each is said. If the user gives a pronunciation, write the line the way it's spoken ("twenty twenty-six") and note the change in the check.
- **Unassigned lines** or a speaker with no reference image.

## Step 2 — THE SCRIPT (first critical block)

Words only. No delivery notes here — delivery inside this block leaks into the spoken words.

```
THE SCRIPT — CRITICAL: these are the only words spoken in this take, spoken exactly as written, in this order, each by its assigned speaker. Nothing improvised, added, paraphrased, reordered, or skipped. No extra words before or after any line.

1. @image1: "You told her."
2. @image2: "She asked."
   (two seconds of silence — nobody speaks)
3. @image1: "That's— no. That's not how this works."
4. @image2: "Then how does it work?"
```

Number the lines. Silences sit between lines with a duration. Off-frame lines are tagged `@image2 (off-frame):`. Lines spoken in unison are tagged `@image1 and @image2 together:` — and Audio states that both voices land on the same words at the same moment.

## Step 3 — ONE MOUTH SPEAKS AT A TIME (two or more in frame)

```
ONE MOUTH SPEAKS AT A TIME — CRITICAL: each numbered line belongs to exactly one person, and only that person's mouth forms those words. Every listener's mouth stays closed or resting — never mouthing along, never shadowing syllables, never forming the other's words. Breathing, sighing, and small reactions stay allowed on listeners; only word-forming is exclusive.
```

Deliberate overlaps are carved out explicitly: `on line 4, @image1 cuts in on the word "work" with line 5 while @image2 is still finishing — both mouths moving for that half-second, both audible.`

## Step 4 — Action Timing binds each line to a body

Each line appears verbatim once more inside its timecoded beat, tied to what the speaker's body does and what every listener does instead. This is where eyelines, gestures, and the stressed word get a physical anchor. Every non-speaker in every beat gets `says nothing in this beat:` plus an action.

## Step 5 — AUDIO is the performance

This is where **how it's said** lives. Every line, verbatim again, in order, with a delivery spec. Three appearances total — Script, Action Timing, Audio — is correct and overrides the one-slot rule. A fourth form doesn't help.

```
AUDIO: fully diegetic, recorded in a small kitchen with hard surfaces and a short bright reflection.

Line 1 — @image1, 0.6–1.6s: "You told her." — low and flat, controlled anger held under the surface, falling pitch, stress landing on "told," a sharp breath in through the nose before the line, close and present.
Line 2 — @image2, 4.2–5.0s: "She asked." — quiet, tired, almost a mumble, no apology in it, the second word dropping away, mid-distance across the table.
Silence 5.0–7.0s — carried by the refrigerator hum and a mug set down on wood. Nobody speaks.
Line 3 — @image1, 7.0–9.2s: "That's— no. That's not how this works." — starts fast and cuts itself off hard on the dash, a short exhale, then slower and deliberate, each word placed, pitch rising slightly on "works."

These are the only words spoken, by the assigned speakers, in this order — no invented dialogue, no substituted words, no extra sentences, no background voices.

[Music suppression tail.]
```

### The delivery spec — vocabulary

Pick what the line needs; not every field every time.

| Dimension | Examples |
|---|---|
| **Volume** | whispered, murmured, quiet, conversational, raised, shouted |
| **Pace** | slow and deliberate, unhurried, clipped, rushed, words tumbling |
| **Pitch** | low, dropping at the end, lifting into a question, flat, cracking on one word |
| **Stress** | which single word carries the weight — name it in quotes |
| **Emotion in the voice** | through a smile, holding back tears, dry and deadpan, amused, contemptuous, pleading — always audible, never only named |
| **Breath** | a breath in before, an exhale after, out of breath, laughing through the words |
| **Rhythm marks** | trails off on the ellipsis, cuts off on the dash, a hitch before a word |
| **Distance** | close and present, mid-distance, across the room, off-frame and roomy |
| **Room** | the acoustic of the space: dry and close, bright short reflection, large and echoing, outdoor with no reflection |
| **Accent** | stated once in the Asset voice, repeated only if a line departs from it |

**Tone ≠ words.** Never express delivery by changing text: a shouted line isn't written in capitals inside THE SCRIPT; stress is named in Audio. The script stays exactly as the writer wrote it.

**No mouth mechanics for generated speech.** No tongue positions, jaw drops, lip rounding, or closure counts. When the model is producing the speech, those make it overarticulate and robotic. Write the words and the delivery; leave the face to Acting.

### Microphone proximity (when speakers hold mics)

```
THE MICROPHONE PROXIMITY — CRITICAL: voice level follows mouth-to-microphone distance. Close to the lips a voice is warm and present with breath audible; lowered or swung off-axis it goes thin and roomy at once. In this take: [each line that departs from close, and the visible action causing it]. Everything else is close and full. Transitions are immediate, driven by the hand, never a fade.
```

### Dialogue length discipline

Past roughly 1,200 words, a dialogue prompt drowns its own script. Cut restated wardrobe, caveats, and anything that doesn't change a pixel or sound before touching a single scripted word.

---


## Reference build — dialogue inside a product shot

A single 10-second take where the dialogue shares the frame with a hero object in sharp focus. Note what makes it hold: the script is words only and numbered, the unison lines are tagged, the silent beat has a duration and a sound filling it, the language gets its own block, focus and the untouched object each get a CRITICAL block, the printed can text lives in Assets and not in the overlay block, and Audio carries every line again with how it's said.

```
1 continuous shot. Total 10 seconds, no cuts, no transitions. Real-time throughout, no slow motion, no ramping, no speed change anywhere.

Style: 8K photorealism, real organic film grain and halation, high dynamic range, large-format film look. NOT a 3D render, NOT a game engine, NOT a game-cutscene aesthetic, NOT a cartoon.
Operating style: intimate product-hero closeness with a very shallow focus plane, in-camera feel, tactile textures, photochemical look.
Texture: matte non-reflective surfaces, lived-in worn materials, organic grain, no digital gloss, no plastic sheen.
Skin: pore-level realism, fine vellus hair, natural asymmetry, no smoothing, no retouching.
Technical: real-time 24fps, true 180-degree shutter with a real 1/48 second exposure on every frame, genuine photographic motion blur, each frame blending smoothly into the next. No flicker, no warping, no morphing, no frame interpolation, no frame blending, no ghosting, no high-shutter video crispness.

NO ON-SCREEN TEXT — CRITICAL: no on-screen text of any kind anywhere in frame at any point. No captions, no subtitles, no burned-in dialogue, no auto-captions, no karaoke text, no lower thirds, no titles, no credits, no watermarks, no logos, no timecode, no UI overlays, no social-media overlays, no Chinese characters, no Korean characters. The frame is clean of all overlay graphics from first frame to last.

THE SCRIPT — CRITICAL: these are the only words spoken in this take, spoken exactly as written, in this order, each by its assigned speaker. Nothing improvised, added, paraphrased, reordered, or skipped.
1. @image2: "야, 이거 진짜 재밌었다."
2. @image3: "그니까. 우리 광고 하나 찍은 것 같지 않아?"
3. @image2: "완전. 자, 짠."
4. @image2 and @image3 together: "짠."
   (two seconds of silence — both turn away and drink, no words)
5. @image2 and @image3 together: "아, 좋다."
Between and after the lines there is only laughter. No additional lines, no muttering under the dialogue.

THE LANGUAGE — CRITICAL: every word spoken is Korean with natural native pronunciation, rhythm, and intonation. No English words, no accented English, no other language at any point.

THE FOCUS — CRITICAL: the can on the counter is the sharpest thing in frame for every frame of the take. The two women behind it are thrown well out of focus throughout — soft shapes with readable hair colour, wardrobe colour, and body language but no resolved facial detail. The focus never racks, never travels to them, never hunts. The plane of focus sits on the front face of the can.

THE CAN ON THE COUNTER IS UNTOUCHED — CRITICAL: the hero can is closed, full, sealed, and never handled. Neither woman touches it, reaches for it, or knocks it. It stands still on the stone for the entire take, sweating. The cans they open are separate cans held in their own hands, behind it.

ASSETS:
@image1 = a tall slim aluminium beverage can standing upright and sealed, pull tab intact. Vertical butter-yellow gradient dissolving through pale cream into frosted white at the base, the printed label lettering in white heavy condensed uppercase exactly as shown on the reference, the printing physically on the metal. 100% match to the reference — the print never redrawn, restyled, or re-lettered. THIS SCENE: standing sealed and untouched on the stone counter in the sharp foreground, sweating steadily.
@image2 = slim build, warm fair skin rendering true and natural, never cool-shifted. Long soft pink hair worn down and loose. Cropped butter-yellow jersey tee with a slack wide neckline off both shoulders, medium indigo denim shorts with a frayed high hem, white low-top sneakers with slouched crew socks. Small silver hoops. Clean clear face, no markings. Voice: warm, low, easy. THIS SCENE: leaned back against the counter behind the hero can, out of focus, talking, cracking her own can, toasting, turning away to drink, laughing. 100% match to the reference.
@image3 = slim build, warm fair skin rendering true and natural, never cool-shifted. Long jet-black hair in a high ponytail with a blunt fringe level across the brow, permanent and present in every frame. Black ribbed short-sleeve bodysuit, enormously baggy charcoal denim, translucent smoke-grey sneakers. Small silver hoops, a loose chain bracelet on the left wrist. Clean clear face, no markings. Voice: lower register, clean, realistic. THIS SCENE: leaned back against the counter beside the other woman, out of focus, talking, cracking her own can, toasting, turning away to drink, laughing. 100% match to the reference.
@image4 = colour and light reference only — warm dark night-kitchen grade, pale cabinetry, stone counter, worn floorboards. Controls materials, light direction, colour temperature, and grade only.

GEOMETRY MAP: a low camera close to the stone counter top, lens at can height looking slightly upward along the surface. The sealed can stands alone in the FOREGROUND on the LEFT third, clear empty stone around it. Behind and above, both women lean against a second counter several feet deeper — @image2 LEFT, @image3 RIGHT of her, facing each other in three-quarter, cropped at mid-thigh by the bottom of frame. Depth planes: can and stone sharp in the foreground, the women soft in the mid-ground, the back wall dissolved into bloom behind.

FIRST FRAME: already mid-conversation — @image2 already speaking, both holding their own unopened cans at their sides, the hero can already sweating with condensation running. No empty establishing hold.

LENS LOCK = 29° (80mm) portrait compression throughout, wide open, extremely shallow depth of field locked on the front face of the hero can. This is a LONG lens — strong compression, background pulled close and thrown far soft, only the can sharp. NOT wide-angle, no deep focus, no edge distortion. No focal drift, no rack focus.

CAMERA: gentle handheld — floating, riding breath, small organic corrections, the can staying anchored in the left third. Never locked, never stabilized, never gimbal-glide — real shoulder-mounted mass, every frame mid-move but smooth and continuous in its own travel.

LIGHT: warm low source from above and behind the two women, spilling forward onto the counter and skimming the wet shoulder of the can as a soft warm rim down one side. A cool counter-note from off-frame camera-left fills the shadow side of the can and keeps the frosted base clean. The women rim-lit from behind, faces in soft warm shadow. Blacks lifted, highlights rolled off softly.
COLOUR: ~70% warm amber and dark room tone from the light on stone, cabinetry, skin, and hair; ~20% butter yellow from the hero can and the cans in their hands; ~10% cool blue-grey filling the shadow side of the can.

ATMOSPHERE: the air carries real density at every depth — a continuous scattering gradient from the lens to the back wall, blacks lifted at every plane: can and stone razor sharp in front, the women soft in the mid-ground, the back of the room dissolved into bloom. Razor metal, water, and stone texture up close, heavy grain in the lifted shadows, natural bloom at the point sources. Low macro contrast, high micro contrast. No plumes, no wisps, no beams, no rays. Nothing in the air is emitted by anything.

ACTION TIMING:
0.0–2.5s: the can stands sealed, sweating — fine beading on the shoulder, fatter drops merging and running down the barrel, a small ring of moisture pooling at its base. Behind it and soft, @image2 says "야, 이거 진짜 재밌었다." with one hand lifting off the counter in a loose gesture. @image3 says nothing in this beat: she leans back on her elbows, nodding.
2.5–5.0s: @image3 straightens off her elbows and says "그니까. 우리 광고 하나 찍은 것 같지 않아?" Both bring their own cans up and crack them open. @image2 says "완전. 자, 짠." and raises her can. Neither goes near the hero can.
5.0–6.5s: both knock their cans together, and together they say "짠." — the cans rocking in their hands afterward.
6.5–8.5s: no words. Both turn away from each other — @image2 to her OWN left, @image3 to her OWN right — and drink, chins tipping up, throats working. Held for a real beat.
8.5–10.0s: both lower their cans, turn back, and together say "아, 좋다." through easy laughter, shoulders dropping. In the foreground another drop breaks loose and runs the length of the can into the pooled ring.
Motion layers: character motion as above; micro-motion — condensation beading and running, the pool widening, loose pink hair swinging, the ponytail swinging with real decay, hoops moving against jaws; environment — nothing else in the room moves; camera as specified. Nobody else is in frame.

PHYSICS: real gravity and mass. Water beads, merges, and runs down under true gravity, the pool spreading on the stone. The tabs lift against real resistance; the cans rock after the clink and settle. Bodies push off the counter with real weight transfer. Hair lags every head turn and settles through decaying swings. Contact shadows where the can meets the stone and hands meet the counter edge. Nothing floats, nothing slides.

ACTING: natural blinking, active brows on both, no frozen mask-face — readable through the defocus in the carriage of their heads. Brows lift on the question, drop on the agreement, both faces opening into real laughter at the end. They look at each other for the conversation and the toast, never into the lens. The listener nods and shifts her weight throughout.

AUDIO: fully diegetic, recorded in a small hard-surfaced kitchen at night, close and warm with a short bright reflection.
Line 1 — @image2: "야, 이거 진짜 재밌었다." — warm, unhurried, a smile in the voice, the end of the line lifting.
Line 2 — @image3: "그니까. 우리 광고 하나 찍은 것 같지 않아?" — dry agreement on the first word, a small pause, then amused and lifting into the question.
Line 3 — @image2: "완전. 자, 짠." — quick and bright, the last word a playful call to toast.
Line 4 — @image2 and @image3 together: "짠." — both voices on the same word at the same instant as the cans clink.
Silence 6.5–8.5s — carried by two swallows and low night room tone. Nobody speaks.
Line 5 — @image2 and @image3 together: "아, 좋다." — exhaled and satisfied, laughing through it.
Plus two tabs cracking with a short carbonation hiss, the bright clink, aluminium rocking on stone, fabric shifting against the counter edge, a sneaker scuffing floorboard. These are the only words spoken, by the assigned speakers, in this order — no invented dialogue, no substituted words, no extra sentences. No music, no score, no singing, no humming, no laugh track, no ambient pad, no swell, no drone, no rising tone, no voices off-frame, no added foley beyond what is physically in frame.

LOCKS: the sequence runs in order — conversation, both cans cracked, the toast, both turning away to drink in silence, turning back laughing. One continuous take. The hero can stays sharp, still, and untouched in the foreground every frame, and the focus never leaves it. Both women stay soft behind it, two distinct people each identical to her own reference, never merging. The loose pink hair; the black ponytail with the level fringe in every frame. The can print matches its reference exactly. Light direction and temperature identical throughout. The air holds uniform density. Skin reads true cinematic matte — zero shine, real fine even pore texture, peach fuzz at the jaw and hairline, rendering true and natural, never plastic, no blemishes, fine flattering texture. No CGI, no rendered look, no AI smoothness, no frozen posing, no stabilized glide, no frame interpolation, no dropped frames.
```

---

# VIDEO EXTENSION

**For Seedance's extend feature**, where a new clip continues from the end of an existing one. The previous clip is already the source, so nothing needs to be uploaded or tagged for it — the prompt's first job is to tell the model this is a continuation, not a new scene.

## The continuity paragraph (right after the header, always)

```
This continues directly from the end of the attached video. [One sentence naming exactly what is happening in the final frame — who is where, doing what.] Motion picks up unbroken from that final frame — same people, same wardrobe, same location, same light, same weather, same camera operator. No reset, no re-establish, no jump, no new scene. [How the held moment breaks] within the first quarter second and the take runs on from there.
```

Why it works: without it, the model treats the extension as a fresh generation and re-establishes — the camera resets, the people re-pose, the light shifts. Naming the final frame gives it an exact handoff point, and breaking the hold in the first quarter second stops a frozen opening.

## What changes in the spine for an extension

- **Header** — the extension's own runtime, one continuous shot unless the new beat needs a cut.
- **Continuity paragraph** — second, above everything else.
- **Style Prefix and NO ON-SCREEN TEXT** — unchanged, in order.
- **Assets** — shorter. Identity is already on screen, so each character gets a visual handle, the key wardrobe clauses, voice, and THIS SCENE. Restate permanent features that drift (a fringe, a print, a hairstyle). Use @image tags only for references actually attached to this extension; otherwise identify people by visual handle.
- **First Frame** — replaced by the continuity paragraph. Delete it.
- **Camera** — "the same operator, continuing without a break," then what the camera does next. Lens changes are written as a physical transition from the previous lens ("pulling out through 63° to 84° as they close in"), never a jump.
- **Light** — ends with "identical light direction and colour temperature to the attached video, continuous across the join."
- **Atmosphere and weather** — anything that was in motion (wind, rain, a vinyl sheet snapping) is stated as *still* happening.
- **Locks** — adds "continuous with the attached video across the join, no change of identity, wardrobe, location, light, or camera."

## Extension types

| Type | The move | Continuity paragraph breaks with |
|---|---|---|
| **Carry-on** | The same action simply keeps going — the walk continues, the fight continues. | "the motion continues without pause" |
| **Break the hold** | The clip ended on a held pose or freeze; the extension breaks it into something human. | "the pose breaks within the first quarter second" |
| **New beat** | Same moment, but something new happens — a stumble, a reveal, someone enters. | the first physical event of the new beat |
| **Camera move-on** | The action holds but the camera goes somewhere new — pushes in, drifts away, gets grabbed. | "the camera begins to move [direction] within the first quarter second" |
| **Dialogue carry** | A conversation continues. The new clip's lines follow the Dialogue System in full, with THE SCRIPT as the first CRITICAL block. | "the conversation continues, [speaker] already drawing breath to answer" |
| **Ending** | Bring the scene down — laughter settling, the camera tilting away, a walk out of frame. | the first beat of the wind-down, plus how the take ends ("ends on the ground, still moving") |

## Extension rules

- **Never re-describe the world as new.** Scene details are stated as already present, not introduced.
- **Name who is in frame and who isn't.** Extensions invent crew, onlookers, and extra dancers readily: `only these two people are in frame, the operator never seen`.
- **Match the energy at the join.** If the clip ended breathless, the extension opens breathless — chests heaving, hair still settling.
- **Camera contact is physical.** If a character touches or grabs the camera, write real hand-on-camera contact with weight: `her hand grabs the camera body, the whole frame lurching down under her pull, not a tilt`.
- **Chain extensions one at a time.** Each extension names the final frame of the clip it continues, not the original clip.

# THE LIPSYNC PROTOCOL

**Only for an attached audio or video track.** The track is the sole audio source and owns timing.

**Spoken-word track** (an attached voice recording): write the transcript verbatim in THE SINGING-equivalent block titled `THE SPEECH IS THE PRIMARY SUBJECT`, and use the mouth mechanics below — here the model is matching audio it already has, so the mechanics help.

**Song track:** never write lyrics or song references. Describe the performance against the attached vocal instead.

**1. Primary-subject block, first:**

```
THE SINGING IS THE PRIMARY SUBJECT — CRITICAL: [visual handle] sings out loud to the attached vocal in @video1, full voice, mouth open and working hard for all [X] seconds, every syllable of the attached vocal formed on her lips in time with it. She is a singer delivering the vocal, not a performer mouthing along. Her mouth is the focus of every shot.
```

**2. Closures (spoken-word tracks with a transcript):** B, M, and P get full visible lip seals held a beat — *"on the M, both lips press fully and visibly together and seal shut, held a beat before releasing."* State the count: *"four hard lip seals across the take, on ..."* F and V are teeth-on-lip, described, not counted. Sustained vowels are held open. **For songs:** *"every closed consonant in the attached vocal lands as a complete visible lip seal, sustained notes are held with the mouth open, the jaw working with the phrasing, never lazily half-open or mumbling."*

**3. Mouth visibility block:**

```
THE MOUTH IS ALWAYS VISIBLE AND ALWAYS READABLE — CRITICAL: her face turns toward the lens, her mouth unobstructed and clearly readable in every frame, through the camera movement and every shift of light. Nothing ever covers it — no hand, no hair, no microphone, no other body.
```

**4. Minimize cuts.** Prefer one continuous take; if cutting, cut in breaths, never mid-word. **Strobe eats closures** — soften it to a fast bright flicker on the singer's face only.

---

# STROBE

```
THE STROBE IS THE DEFINING FEATURE — CRITICAL: the space is lit by hard white flashes firing on a fast [BPM] pulse — flash, black, flash, black, with occasional double and triple stutters. Each flash is instantaneous and brilliant, freezing the scene hard-edged; each black drops to near-darkness. No fades, every transition a hard snap. Bodies move continuously but appear to jump between frozen positions because they're only visible in the flashes.
```

Always pair with: a dim constant secondary glow so forms read in the black · a continuous-motion clause (`nothing is ever frozen between flashes, only the light stops them`) · this quarantine in Technical:

```
The stepped quality of this sequence comes entirely from the strobe lighting, never from broken footage. Camera motion between flashes stays continuous and smooth.
```

Choppy output with a per-beat light pulse: soften to a slow swell first, then go constant.

---

## HOUSE RULES

- **No character names anywhere in the prompt body** — visual handles and @image tags only, including in staging and dialogue speaker tags. Names may appear only in the reference list above the code block.
- **No aspect ratio.**
- **Standalone** — no references to other scenes, earlier plates, projects, or worlds.
- **No tool or platform names** in the prompt body.
- **No meta-commentary** — every word is visible or audible.
- **Age-blind.**
- **English only in the code block**, except non-English dialogue written verbatim under THE LANGUAGE.
- **Written text is verbatim and physical** — shape, colour, placement, legibility.
- **Light by direction, quality, temperature.** Never a fixture.
- **No negative prompt block, ever.** Negations stay inline.
- **When a story bible skill is active,** it supplies who and what world (voice, movement, palette, era); this skill supplies how it's shot. Bible material enters only as observable behaviour, never as lore.

## PRE-DELIVERY PASS

- [ ] Version set; references within its cap; runtime within its cap
- [ ] Pre-prompt check sent — references first, runtime last
- [ ] Numbered references, bolded title with runtime, one English code block with inline @image tags
- [ ] Header timings sum; speed policy stated; cuts between lines on dialogue
- [ ] Style Prefix with render quad and cadence clause; NO ON-SCREEN TEXT third, no carve-out
- [ ] Max four CRITICAL blocks; THE SCRIPT first when there's generated speech
- [ ] Every character has its own slot, Asset line, voice, THIS SCENE, fidelity
- [ ] Geometry Map: lateral, depth, vertical; directions labelled; speakers' faces readable
- [ ] First Frame kills the empty hold
- [ ] Lens lock per shot in degrees; unusual FOVs defended
- [ ] One camera register, never-settles clause where needed
- [ ] Three colour bands, all sourced; no fixture names
- [ ] Atmosphere as full-frame density with named planes; no fog or shafts; vapor only with a source
- [ ] Physics chain complete; every body acting in every beat
- [ ] Brow matched to lines; eyeline targets stated
- [ ] **Dialogue:** script parsed; flags raised; lines verbatim in Script, Action Timing, and Audio — identical all three times; each line numbered and assigned; every listener silent per beat; every silence timed and filled; delivery only in Audio; no mouth mechanics; word budget fits the runtime
- [ ] **Extension:** continuity paragraph second, final frame named, hold breaks in the first quarter second, First Frame removed, light continuous across the join
- [ ] Music suppression tail, or attached-track sole-source lock
- [ ] No lyrics or song references anywhere
- [ ] Locks as a positive chain, skin protection and tail close the prompt
- [ ] No names, no aspect ratio, no tool names, no negative block

## REPAIR PASS

| Symptom | Fix |
|---|---|
| Model invents lines | THE SCRIPT isn't first, or Audio didn't restate every line verbatim with the anti-invention clause |
| Words changed or paraphrased | The three appearances don't match character for character, or delivery notes are sitting inside THE SCRIPT |
| Wrong person says the line | Add ONE MOUTH SPEAKS AT A TIME; give each listener "says nothing in this beat" plus an action |
| Listener mouthing along | Same fix, plus state listener mouths closed or resting |
| Delivery flat or robotic | Audio lines are missing delivery specs — add volume, pace, pitch, stressed word, emotion in the voice |
| Overarticulated, chewing words | Mouth mechanics leaked into generated speech — strip them |
| Lines rushed or cut short | Word budget exceeds runtime — split the prompt or cut lines with the user |
| Gaps filled with invented speech | Silences aren't timed or have no named ambience |
| Captions on screen | NO ON-SCREEN TEXT moved lower or given an exception |
| Music or underscore appears | Suppression tail shortened — restore pad, swell, drone, humming by name |
| Wardrobe drifting | Restate every garment in the Asset |
| Choppy output | Cadence clause out of Technical, or a per-beat light pulse — soften it |
| Bodies drifting between cuts | Tighten the Geometry Map with depth planes and a favours line |
| Geometry inverting | Promote to a CRITICAL block |
| Air reads as fog | A vapor has no source — bind it or cut it |
| Figures floating or sliding | Physics chain missing deformation or contact shadow |
| Background bodies frozen | EVERYONE IS LIVE and an action per beat |
| Lens averaging to normal | Add the defense battery |
| Extension resets or re-establishes | Continuity paragraph missing, too low, or doesn't name the final frame |
| Extension opens frozen | The hold-break within the first quarter second is missing |
| Extension changes light or look at the join | Light doesn't state continuity with the attached video |
| Extra people appear in an extension | Add who is and isn't in frame |
| Lipsync closures missing | Mouth-visibility block, fewer cuts, soften strobe on the face |


===== 题目 =====

### probe-02
合成文字实验：同一已锁奶奶抱着孩子，服装和身份不变，镜头需要观众清楚看见孩子衣物右下侧湿痕变大。现有参考描述：奶奶右手靠近湿痕前方，左手放在孩子大腿，孩子上身后仰。输出480p手机随拍，不能加卖点台词。请诊断最可能不成立之处，并给最小准备方案，不生成图或视频。

===== 输出格式 =====
对每道题，用 `### <题号>` 作为标题，下面直接给出你的完整作答。