# 分层真实感：提示词模板

原版英文模板逐字保留（来自 2026-11-22 版 Skill 和教程）。人物版、产品版是在原版基础上的改写，结构不变。所有尖括号都必须换成实际内容，最终提示词按 P13 自包含展开，参考图编号用实际绑定顺序。

## 1. 灰泥塑像

原版（半身像，适合钩子在脸上的角色，16:9）：

```
Digital sculpture render of a <NAME IN CAPITALS>: <who it is and the pose>, <the face; for track A write "clearly visible human face">, <how the hybrid is joined, in detail>, <two or three props of its role>. Waist-up bust, front view facing the camera, figure fills the frame. Whole figure one unpainted matte grey clay material, no color, extreme sculpted detail, single figure, one view, no base, no text, soft key light and rim light, pure black background
```

- **全身**：把 `Waist-up bust, front view facing the camera, figure fills the frame` 换成 `Full body, three-quarter front view, strong silhouette, figure fills the frame, realistic life-size proportions`。
- **比例**：半身像 16:9；仙女和整套服装都重要的角色用全身 3:4；宽的四足动物 4:3。合成时用和塑像相同的比例。
- `single figure, one view` 必须写，否则会出两个人的转身图。还可以加 `not a character sheet, no second figure, no close-up inset`。
- 不写任何颜色，否则模型会给泥上色。
- 主体在画面里很小（蛇、蝾螈）时，加 `large in frame, filling the frame`。
- 擅长人脸的模型做塑像时，开头写 `Digital sculpture render, unpainted matte grey clay statue of ...`。
- **第二个姿势或三视图**：把第一张塑像作为参考图，写 `the same creature exactly` 加新姿势，或写 `three views of the same figure side by side on one sheet`。

原版三视图示例（外星人，16:9）：

```
@Image 1 is the design reference: the same grey clay creature exactly, <list every defining feature>. Digital sculpture render, character sheet of the <NAME> from @Image 1: three views of the same figure side by side on one sheet. On the left a large head and shoulders close-up in three-quarter view. In the middle the full body front view. On the right the full body back view: <back details>. Both full-body views stand upright in the same relaxed stance, arms hanging slightly away from the body, the same scale, feet on the same line. The same design in all three views, nothing added, nothing removed. Whole figure one unpainted matte grey clay material, no color, extreme sculpted detail, no base, no text, no labels, soft key light and rim light, pure black background
```

**人物版**（新人物，锁定姿势、体型和服装结构）：

```
Digital sculpture render of <NAME IN CAPITALS>: a <age>-year-old <man/woman>, <height and build>, <pose with presence>, clearly visible human face with <three or four facial structure features>, <hairstyle as sculpted shape>, wearing <garments described as cut, seams, folds, closures, length>, <one or two props of the role>. Full body, three-quarter front view, strong silhouette, figure fills the frame, realistic adult body proportions. Whole figure one unpainted matte grey clay material, no color, extreme sculpted detail, single figure, one view, not a character sheet, no second figure, no base, no text, soft key light and rim light, pure black background
```

- 服装写剪裁、接缝、褶、扣合方式、长度，不写颜色和面料名称。面料交给样片。
- 用户自己的人物已有认可人物板时，跳过塑像，直接拿人物板作 Image1。

**产品版**（只用于没有实拍的概念道具或定制件）：

```
Digital sculpture render of a <PRODUCT NAME IN CAPITALS>: <object type, real-world dimensions>, <every structural part: panels, seams, closures, handles, edges>, <how it stands or is held>. Three-quarter front view, the whole object in frame, realistic real-world scale. Whole object one unpainted matte grey clay material, no color, no logo, extreme sculpted detail, single object, one view, no base, no text, soft key light and rim light, pure black background
```

有实拍的产品不做塑像，实拍或已锁定三视图就是 Image1。

## 2. 身份供体

原版（2:3，和最终成图同一种闪光）：

```
phone flash photo, head and shoulders portrait of <age, ethnicity, three or four facial features, hair or beard, clothes>, natural face proportions, standing close against a dark charcoal grey wall, direct on-camera flash, hard shadow on the wall, real skin texture, pores, slight noise
```

- 擅长自然人脸的模型出的脸更自然；偏电影感的模型更有性格，但有时会变成漫画脸，变漫画就换回自然那一版。
- 动物脸：`a real <species>, photographed like a wildlife shot`，用它的皮肤、鼻子和皱纹。
- 一个角色一个供体，年龄、体型、情绪、胡须要和塑像一致。
- **用户自己的人物不做这一步**，认可的身份照就是 Image2。
- 写种族时不要用一个“中国人 / 亚洲人”的词代替选角，要写具体的个体脸型、五官、肤色（见[人物真实感](../../original-story/character-realism.md)）。

## 3. 材质样片

原版（1:1）：

```
extreme macro photograph of real <material> filling the whole frame edge to edge, <colour, texture, wear>, hard direct flash, sharp focus, real texture, no text
```

原版示例（老头骨）：

```
extreme macro photograph of an old weathered animal skull bone surface filling the whole frame edge to edge, yellowed ivory-brown bone, fine hairline cracks, porous pitted surface, chipped edges, dirt ground into the cracks, matte and dry, hard direct flash, sharp focus, real texture, no text
```

人物常用的写法：

```
extreme macro photograph of real skin on the cheek of a <age>-year-old <man/woman> with <skin tone>, filling the whole frame edge to edge, visible pores, fine vellus hair, slight uneven redness, a few tiny moles, natural oil only on the nose bridge, hard direct flash, sharp focus, real texture, no text
```

```
extreme macro photograph of real <hair colour> human hair, <straight/wavy/curly>, filling the whole frame edge to edge, individual strands separating, a few flyaways and split ends, natural sheen in bands not plastic shine, hard direct flash, sharp focus, real texture, no text
```

```
extreme macro photograph of real <exact fabric: e.g. washed cotton twill / brushed wool flannel / matte nylon-spandex warp knit>, <colour>, filling the whole frame edge to edge, visible weave and yarn, <wear: pilling, faded edges, creases, lint>, hard direct flash, sharp focus, real texture, no text
```

产品的写法：**先从产品实拍上裁一块满幅微距区域**。实拍细节不够时，再生成同一种真实材料的样片，并在合成提示词里写明它只提供微观表面：

```
extreme macro photograph of real <exact product material and finish, e.g. matte soft-touch ABS with fine bead-blast texture / brushed 304 stainless steel / 75D nylon-spandex warp knit>, <the product's real colour>, filling the whole frame edge to edge, <real micro detail: tooling texture, fibre, grain, tiny dust, faint fingerprints>, hard direct flash, sharp focus, real texture, no text
```

## 4. 合成

原版骨架（形状图 + 供体 + 样片，最多 6 张）：

```
Image 1 is the base: keep pose, proportions, composition and structure exactly. Turn the grey sculpture into a real photo of <who it is>.
[His/Her face, skin and hair are exactly the real person from image 2: the same face, real skin, pores.]
<Part> is the real <material> from image N: <colour, texture, wear>.
<Other parts>: real <exact species>, <colour>, <texture>, <wear: wet, dry, muddy, scratched, faded>.
<Clothes and props, old and worn, in exact materials>. <One accent> is the only bright colour.
<The photo block, see below.>
```

原版完整示例（熊狼王，6 张图，16:9）：

```
Image 1 is the structure reference. Image 2 is the face reference. Image 3 is the material for the two shoulder skulls. Image 4 is the material for the carved bone chest plate and belt buckle. Image 5 is the material for the rows of teeth and claws. Image 6 is the material for the tusks and horns. Turn the grey clay sculpture in Image 1 into a creature that really exists. A real photo, extreme realism.

Keep Image 1's structure exactly: the low heavy brow, the small glaring eyes, the wide nose, the heavy lower lip and jaw, two small fangs, the huge tusks curving up from the jaw, the short horns, the topknot, the long beard, the thick neck and broad shoulders. Keep the expression, angle and framing. Remove the sticks from the topknot.

Face: exactly the face from Image 2. Uneven deep black, rough black skin mixed with short black hair, patchy and irregular. A wide black bear nose, rough and cracked. Deep irregular wrinkles and small scars around the eyes, the bridge of the nose and the mouth. No grey, purple or pink skin. Not a gorilla face.

Fur: everything except the face is real bear fur, grey-brown, like an old brown bear crossed with a grizzly. Dark brown underfur, grey-silver tips. Dense, coarse, dry, matte. Irregular direction, with knots and tufts.

Armour: a one-of-a-kind trophy armour made of black-lacquered rhino hide and beast bones, not metal. A real tiger skull on the left shoulder and a boar skull on the right, in the real bone from Image 3: jaws open, yellowed, cracked, teeth missing, tied on with dark leather cord. A round chest plate carved from one piece of yellowed bone, in the carved bone from Image 4. Rows of polished teeth and claws like scales, in the teeth from Image 5. Tusks and horns in the real tusk from Image 6: yellowed, darker at the root, growth lines and chips. Everything matte, with dust, mud and battle damage. Only the cord is dark red.

A practical-effects makeup test photo: direct frontal flash, dark grey seamless backdrop paper, the flash throws a hard, clear shadow on the paper, uneven light. A real camera, shallow depth of field. No highlights, reflections, gloss or oily shine. No clay, sculpture, CG render, illustration or game-model look.
```

**人物版骨架**：

```
Image 1 is the base: keep pose, proportions, composition, hairstyle shape and costume structure exactly, with realistic adult body proportions. Turn the grey sculpture into a real photo of <who: age, role>. Image 2 is the identity: the face, skin tone and hair colour are exactly the real person from Image 2, the same face, real skin, pores, natural asymmetry. Image 3 is the material for the skin: <age-true detail>. Image 4 is the material for the hair: <colour, strand separation, sheen>. Image 5 is the material for the <garment>: <colour, weave, wear>. [Image 6 is the material for the <second garment or accessory>.]
Keep from Image 1: <name every sculpted feature: neckline, collar shape, button placement, sleeve length, fold lines, shoe shape, the hand position>.
Changes written in words: <anything not in the clay, e.g. a thin gold chain, a creased paper bag in her left hand>.
<Garments and props in exact materials with colour, texture and wear>. <One accent> is the only bright colour.
<Photo block.>
```

**产品版骨架**：

```
Image 1 is the product and the only authority for shape, colour, pattern, logo and proportions: keep all of them exactly. Turn it into a real photo of the product in use / on its own. Image 2 is the surface material for <part>: take only its micro texture (<grain, fibre, tooling marks>), never its colour or pattern. [Image 3 is the surface material for <part>.]
Keep from Image 1: <name every structural feature: seams, panels, closures, logo position, edge binding, label>.
Real-world detail: <true handling traces that the product allows, e.g. slight fabric tension at the seams, a faint crease where it folds, tiny dust on the matte surface>; the product stays new and undamaged.
<Photo block.> No plastic sheen, no CG render, no product-render look, no added logo or text.
```

## 5. 照片段：两种模式

换模式时只换这一段；形状、身份、样片都不动。

**定妆测试**（资产图和人物板的默认，适合干净展示）：

```
A practical-effects makeup test photo: direct frontal flash, dark grey seamless backdrop paper, the flash throws a hard, clear shadow on the paper, uneven light. A real camera, shallow depth of field. No highlights, reflections, gloss or oily shine. No clay, sculpture, CG render, illustration or game-model look.
```

**手机闪光随拍**（要最强真实感时用）：

```
Photo: casual phone flash snapshot in a dim room, subject standing on a worn concrete floor close against a dark charcoal grey wall, hard frontal flash, sharp black shadow on the wall, fast falloff, slight noise, natural unsaturated colours, not cinematic. Real life-size, pores, stray hairs, dust and small asymmetries visible. No sculpture, clay, plastic, CG, 3D render, toy or illustration look, no glow. Do not change pose or composition.
```

**巨物和战兽**：把场地写成 `in a dim concrete warehouse`，用日常物给尺度：`An ordinary grey plastic chair by the wall shows its huge real size`（或钢门、天花板下的管道）。负面词加 `miniature, figurine, diorama, no studio backdrop`。第一句写身高（“two metres tall”）。人形主体看起来像手办时，要求从头到脚全身清晰、深景深、35mm 镜头、不要微距虚化。

**人物用法补充**：人物板用定妆测试；要“像手机随手拍到的真人”时用随拍。人物不需要“dust、battle damage”这类做旧，磨损写成符合人物的真实痕迹（衣服起球、袖口磨白、鞋面折痕）。

**产品用法补充**：同样两种模式。产品资产图默认用定妆测试；要“生活里随手拍到的”质感时用随拍，产品放在桌面或人手里，靠近一面墙，墙上留下硬影。

## 6. 视频绑定写法

见 [video-and-story.md](video-and-story.md#图进视频时的绑定写法)。

## 7. 空场景：七段式

目标：一个**看起来像拍出来的空场景**，作为人物或生物被拍摄的地方。不做灰泥，不给参考图，一条提示词写成。灰泥做出来的房间太规整：直线、全都居中、像游戏场景。而视频里大部分画面是房间，房间假了整条就假了。要的效果是：没有什么是完全对齐的，软垫塌着，地上踩进了灰，东西看起来是人亲手放的。

做法：用户只给一句话时，先设计房间：形状、一个地标、墙上有什么、光从哪来。然后按下面七段的顺序各写一段，出两张，用眼睛挑一张。用下面的检查清单核对，不合格就改一段再跑一次。

1. **是什么、什么形状。** 以 `A photorealistic live-action film still of an empty location:` 开头，说出地点。再用平实的话写几何：截面、地面、墙、顶、分几段、尽头被什么封住。
2. **地标和墙。** 一个吸引视线的东西（门、祭坛、窗、机器），逐部分描述。再写沿墙重复的东西，以及材料和磨损：接缝、螺栓头、刮痕、地面上的一层水膜。
3. **机位。** 站在哪、多高、朝哪。地标在画面哪一区、多大。画面其余部分被什么填满。需要时加轻微倾斜。最后写 `Natural proportions.`
4. **光。** 只来自场景自带的灯具：哪些亮、哪些灭，画面最亮的是哪里，小的点缀光，曝光（`dim low-key exposure, clear air`），地面反射。
5. **镜头。** 镜头特性（例如中等变形宽银幕质感）、焦点在哪、什么虚掉、细节怎样向边缘衰减。写 `No added flare streaks, no uniform blur border.`
6. **颜色。** 暗部、主要表面、光色，以及唯一的暖色或亮色点缀。
7. **空。** `The <place> is unoccupied: no people, no figures behind the windows, no human reflections, no readable lettering. One continuous image.` 人物要站立或走动的地面要留空。

每段单独成段。写有什么，不堆风格词。

原版完整示例（绿色走廊，21:9）：

```
A photorealistic live-action film still of an empty location: a long service corridor in a futuristic research facility. It is a straight, symmetrical tunnel with an elongated octagonal cross-section: flat floor, lower wall panels slanting outward as they rise, vertical mid walls, upper panels slanting inward to a flat ceiling strip. Five identical bays divided by dark-edged ribs lead to a flat bulkhead with a closed double door in its centre.

The double door is the landmark: two leaves, each with two tall octagonal off-white panels, one above the other, in dark teal-grey frames. A small caged lamp is lit cool white on the bulkhead above the door. Both long walls are identical, mirrored across the centre line: in every bay each wall has a wide rounded-rectangle window in a deep grey moulded frame onto a dim chamber of large grey tiles, a dull yellow tubular handrail below the windows, grey switchgear boxes between them and black cables under the upper slanted panel. The panels are moulded composite with dark seams, bolt heads and light scuffs; the floor is sealed plate under a thin film of water.

Three-quarter view down the tunnel: the camera stands inside the corridor at the end opposite the door, left of the centre line, at standing eye level above the handrails, turned slightly to the right. The closed double door stands frontal in the left third of the frame, complete, about a quarter of the frame height. The left wall is steeply foreshortened into a narrow band; the right wall fills the right half of the frame and sweeps from the foreground into the distance, each bay narrower than the one before. Windows, handrails, cables and lanterns on both walls converge on the door. The camera is rolled about five degrees, a slight Dutch tilt, so the floor line and the verticals lean a little. Natural proportions.

Light comes only from the corridor's own fixtures: one recessed rectangular panel per bay in the ceiling strip. The panels of the two bays nearest the camera are off, so the near part of the corridor is a step darker. The far panels are lit, each with a soft pool on the wet floor, and the last one together with the lamp above the door makes the door end the brightest part of the frame. One small amber lantern stands on the floor at the foot of each rib along both walls. Dim low-key exposure, clear air, long broken reflections on the floor.

Medium anamorphic lens character in the final de-squeezed image, with natural scene proportions. Focus is on the double door and the far bays. The nearest bay falls softly out of focus, and the near amber lanterns become clear vertical oval bokeh. Fine detail falls off moderately toward the frame edges and corners, with gentle curvature of straight lines only near the frame borders and moderate corner vignetting. No added flare streaks, no uniform blur border.

Colour: shadows and the floor near-black with a slight green tint, panels cool off-white falling to grey-green away from the light, ceiling light cool white, the small amber lanterns the only warm accent.

The corridor is unoccupied, the centre of its floor clear along its whole length: no people, no figures behind the windows, no human reflections, no readable lettering. One continuous image.
```

**生活场景改写要点**（我们的题材多是住宅、店铺、办公室）：第 1 段写房型和尺寸感（几米宽、门窗在哪面墙）；第 2 段的地标用生活物件（沙发、收银台、衣柜），磨损写成生活痕迹（沙发坐垫凹陷、门把手发亮、地板磨出的走道）；第 4 段写时段、窗户方位和实际灯具；第 7 段写清人物站位的地面留空。

**检查**：
1. 是照片还是渲染？没有什么完全对齐，表面有磨损、灰尘和使用痕迹。
2. 一个清楚的地标，能说出它在画面哪里。
3. 光来自看得见或能指认位置的灯具。
4. 空的：没有人，没有人影，没有可读文字。
5. 人物要站立或走动的地面是空的。

## 原作者的模型分工（仅作参考）

| 职责 | 原作者用的模型 | 原作者的理由 |
|---|---|---|
| 塑像 | 默认 Seedream 5.5；Recraft 4.1 出干净形状（易偏卡通，加 `realistic not cartoon`）；Soul 2 出人脸和姿势（会简化怪异解剖） | 三个模型轮流用，让形状有不同“笔迹” |
| 供体脸、材质样片 | Soul 2（Soul Cinema 更有性格但可能漫画化） | 真实皮肤；Seedream 单独画人会像蜡 |
| 合成 | Seedream 5.5，2k，最多 6 张参考 | 形状准，能按图分工 |
| 场景 | Soul Cinema，2k，出两张挑一张 | 电影剧照质感 |
| 视频 | Seedance 2.5，480p 草稿 → 选中的那条出 4K | — |

按用户决定，不受这张表约束：按职责选当前可用、能胜任的模型。
