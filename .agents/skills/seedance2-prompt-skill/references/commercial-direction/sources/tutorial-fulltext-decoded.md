

The full step-by-step is on YouTube: [How to Create a Cinematic Sports Ad With Seedance 2.5 (Full Tutorial)](https://www.youtube.com/) All the clips below come from that tutorial, and the prompts are included!



What does it take for an AI ad to feel like a real short film? I spent 72 hours finding out with Claude and Higgsfield [Cinema Studio](https://higgsfield.ai/cinema-studio): three heroes (a goalkeeper, a dancer and a schoolboy) in one sportswear commercial. Here's the finished ad first, then the full workflow: every prompt and the takes I used in the final cut.



{"__type":"asset-embed","__kind":"file","__refId":"0437da56-147f-4a9d-b4cc-89ce09305f77","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/0437da56-147f-4a9d-b4cc-89ce09305f77.mp4","__filename":"Spec-FINAL_lowres (1).mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



I make a commercial like this in three steps: assets, scenes and editing. This post follows them in order and also includes the scenes I skip in the video. At the end, I break down what the whole ad cost.



## Before You Start

Build every character, outfit, prop and location as an Element before you write any scene. Use the same @ names in Claude and in Higgsfield: when you paste Claude's prompt into Cinema Studio, the matching Elements attach themselves.

I keep everything in one Cinema Studio project, with a folder for each hero.



## The Skills

Two skill files are below as .md: Directing Workflow and Dance Direction.

Directing Workflow: turns a short scene request and your references into a shot plan and a full video prompt, with the shots, camera moves and acting.

Dance Direction: turns a dance clip or a written choreography brief into real steps (support foot, weight shifts, arms) inside the video prompt, so you can ask for specific moves instead of "make her dance".



{"__type":"asset-embed","__kind":"file","__refId":"8d7e9461-661c-4e7a-a044-b261d86323ed","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/8d7e9461-661c-4e7a-a044-b261d86323ed.md","__filename":"directing-workflow.md","__fileKind":"file","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





{"__type":"asset-embed","__kind":"file","__refId":"34ae56f5-5693-4253-bada-6fe32fa59075","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/34ae56f5-5693-4253-bada-6fe32fa59075.md","__filename":"dance-direction.md","__fileKind":"file","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



To add a skill in Claude, open Customize → Skills, upload the .md file and switch it on. Then mention the skill in your request. You won't need the skills for the assets; they come in with the scenes.



## Element Names

Save each approved asset under its name and use these exact names in Claude and Higgsfield.



The reference images archive has the character sheets, outfits, props and locations from this project. Use them to follow along, or swap in your own character and clothes.



{"__type":"asset-embed","__kind":"file","__refId":"9e7ea241-5542-4afc-81d4-9ec4ff3d7d0d","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/9e7ea241-5542-4afc-81d4-9ec4ff3d7d0d.zip","__filename":"spec-commercial-reference-images-complete.zip","__fileKind":"file","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





## The Plan: Four Beats for Three Heroes

This ad jumps between three heroes, so I build it on a four-beat script: setup, problem, choice, resolution. Every scene I generate gets one of those jobs. That decides how I split each story into blocks and, later, how I cut them together.

Take the goalkeeper: his fall in training is the problem, and the save in the final match is the resolution, so they're two separate blocks. In the edit, the save sits right next to the other two heroes' resolutions.



## Step One: Assets

What it does: turns the story into reusable Elements (characters, outfits, props and locations) before any scene is generated.

Start with a shot list. It tells you which characters, clothes and locations each hero actually needs.



### 媒体组：Shot lists: characters and locations for the goalkeeper, the dancer and the schoolboy

媒体：shotlist_goalkeeper_characters.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/9aa7d2a1-dd8f-48ee-bdb0-f30b6c1faebf.png
说明：
PROMPT:
[无内嵌提示词]

媒体：shotlist_goalkeeper_locations.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/228895c9-ec7c-4196-b621-fda7dd012098.png
说明：
PROMPT:
[无内嵌提示词]

媒体：shotlist_dancer_characters.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/3c8f6d8a-adf6-466e-8872-1169c28bfcae.png
说明：
PROMPT:
[无内嵌提示词]

媒体：shotlist_dancer_locations.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/030ad362-4504-46a0-82cc-f326169bfe28.png
说明：
PROMPT:
[无内嵌提示词]

媒体：shotlist_schoolboy_characters.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/8bc01ce5-4b3f-48cf-ac9c-4d435e9f1690.png
说明：
PROMPT:
[无内嵌提示词]

媒体：shotlist_schoolboy_locations.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/106fd9ee-b51a-4d54-8511-e8b1c429118e.png
说明：
PROMPT:
[无内嵌提示词]



Every asset follows the same loop: I describe it to Claude in a few lines, Claude writes the full prompt, and I generate it in Cinema Studio. When the asset is approved, I save it as an Element with an @ name and give Claude the same image under the same name.



### Character Sheet: The Goalkeeper

What it does: creates the goalkeeper's base character sheet, with one large portrait and headless front and back body views on a gray background.

Use this same sheet layout for every character; it keeps the face consistent from scene to scene. I run it in [Soul Cinema](https://higgsfield.ai/generate?imageModel=soul_cinematic), my go-to model for people because it keeps real skin texture, generate four options and keep the face that looks like a real person, not a model. Save it as @char_gk_main1.



{"__type":"asset-embed","__kind":"file","__refId":"473f531d-0d2a-43c0-8d24-19625f83aa06","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/473f531d-0d2a-43c0-8d24-19625f83aa06.webp","__filename":"char_gk_main1.webp","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



```text
Three-panel cinematic character sheet, one horizontal 16:9 image on a seamless flat matte MID-GREY studio backdrop (neutral grey, no gradient, no floor line, no shadows on the backdrop), soft even diffused studio light, neutral white balance. Three panels side by side at identical scale: (1) LEFT — a large head-and-shoulders PORTRAIT including his entire cap and face, looking into camera — the ONLY face and the ONLY head on the sheet; (2) MIDDLE — full-body FRONT view of the wardrobe from the BASE OF THE NECK to the SHOES: the top edge of the panel cuts through the base of the neck, the head, cap and hair lie above the border and are NOT shown; the panel starts at the open shirt collar, the neck-to-toe figure fills the whole panel height, shoes fully visible with a few centimetres of grey below them; (3) RIGHT — full-body BACK view framed exactly the same way, top edge at the base of the neck, no head, same scale, both shoes visible. HARD RULE: panels 2 and 3 contain NO head, NO face, NO cap, NO hair — only the neck stump at the top border, collar, shoulders, torso, arms, legs and shoes; do not draw a smaller head inside them, this is a framing crop of a complete healthy body. Identical wardrobe, light and scale in panels 2 and 3. No captions, labels, panel borders, text or watermark. THE MAN: an original Portuguese man exactly 35 years old, a modest neighbourhood shoe salesman who is also an amateur football goalkeeper — a characterful working man with quiet dignity, naturally handsome in an understated way, a warm, likable, trustworthy face. Mature but youthful-looking face, slightly long, harmonious features, warm medium-brown complexion, defined cheekbones, a straight refined nose with the faintest natural irregularity, full well-shaped lips, a thin dark moustache and a small chin beard with only light short stubble on the cheeks, clean jawline, thick dark wavy hair with no grey showing under the cap. Large deeply expressive dark-brown eyes with long lashes and naturally muted catchlights, a calm attentive gaze full of warmth and quiet kindness, softly relaxed brows, closed relaxed mouth with the faintest hint of a smile. Clearly thirty-five, no deep wrinkles. Slim athletic build, upright balanced posture, relaxed empty hands at his sides. WARDROBE, identical in every view: an old faded warm-ivory cotton shirt with an open collar and the sleeves rolled to the forearms; over it an old tobacco-brown wool waistcoat with faded edges, a chest pocket and mismatched dark buttons, its back in the same brown cloth with a thin maroon binding; a simple old brown leather belt with a plain buckle; long slim-straight charcoal-brown wool trousers covering both legs down to the shoes; worn dark-brown leather lace-up shoes scuffed at the toes; an old dark charcoal-grey wool newsboy flat cap with a soft puffy eight-panel crown draping forward over a short brim — visible only in the portrait. No shorts, no bare legs, no bare torso, no jewellery, no bag, no props, no logos, no lettering. SKIN AND TEXTURE: realistic natural skin with visible fine pores, faint expression lines at the eyes, subtle uneven tone, unretouched photographic texture, completely matte — no wet shine, no specular highlights, no glare, no beauty filter, no digital smoothing, no plastic or waxy look. Tactile living cotton, wool and aged leather; everyday authenticity, not costume styling. Extremely soft diffused wraparound light like a giant overcast softbox, shadowless, no rim light, no hard shadows. Muted palette of warm ivory, tobacco brown, charcoal and warm skin against the grey; eye-level 50mm lens for the portrait, 85mm for the body views; subtle natural film grain, calm intimate documentary mood, photoreal cinematic realism. One original character shown in three views only, no other people, no cropped feet.
```





### The Logo

What it does: creates the brand mark, simple enough to read on a shirt or a shoe.

I use [GPT Image](https://higgsfield.ai/generate?imageModel=imagegen_2_0) 2 for clean, flat graphics and generate four options. Pick one wide, open shape: thin double outlines turn into noise at chest size. Save it as @prop_logo, so every outfit uses this exact mark instead of a new one.



{"__type":"asset-embed","__kind":"file","__refId":"fed4e09f-6628-46c9-8653-855524ba798a","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/fed4e09f-6628-46c9-8653-855524ba798a.png","__filename":"56429c766dac26db.png","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



```text
Abstract minimalist sportswear logo mark: ONE open outline form on a pure black background — a clean white STROKE of even, engineered weight tracing a simple geometric path. The character: precise, technical,athletic minimalism — like a stadium running track seen from above, an orbit line, a chain link, a bent paperclip, a circuit of a racetrack — a closed or almost-closed loop drawn with machine-like calm.The stroke may open with one clean break or gap in its path; terminals cut flat or rounded. Smooth uniform curves, long straight runs allowed, geometric rather than organic. Radically simple, iconic, timeless — the kindof mark that works embroidered on a chest or debossed in rubber. Abstract glyph-like character is welcome, but it is NOT an actual letter of any alphabet, NOT a number, NOT a literal object, NOT an existing brand logo.Mark only, centered, generous empty space. Flat vector, crisp edges, no gradients, no shadows, no texture, no text. Every generation invents a different loop path, proportion and break placement within this same precise outline style.  Monochrome: #FFFFFF on #000000 only.
```





### Clothes: The Match Kit

What it does: dresses the approved goalkeeper in the green match kit while keeping his face and body.

Attach: @char_gk_main1 (his character sheet) and @outfit_match1 (the kit, front and back). I run the edit in [Seedream 5.0 Pro](https://higgsfield.ai/generate?imageModel=seedream_v5_pro): it changes the clothes and keeps the face. Check the crest, black panels, number and C logo against the outfit sheet, then save the result as @char_goalkeeper_match.



### 媒体组：Inputs: @char_gk_main1 and @outfit_match1

媒体：char_gk_main1.webp
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/473f531d-0d2a-43c0-8d24-19625f83aa06.webp
说明：
PROMPT:
[无内嵌提示词]

媒体：outfit_match1.webp
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/9b5d3db8-22bb-4091-b783-80583a5fd4af.webp
说明：
PROMPT:
[无内嵌提示词]





{"__type":"asset-embed","__kind":"file","__refId":"1f0de579-543f-4a5e-8990-4bf03836b9cb","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3CiZHOr4wYAn3ZbaXHOMKh5GSF5/hf_20260925_024120_1f0de579-543f-4a5e-8990-4bf03836b9cb.png","__filename":"hf_20260925_024120_1f0de579-543f-4a5e-8990-4bf03836b9cb.png","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
EDIT of @char_gk_main1 — the base character sheet of the 35-year-old Portuguese goalkeeper. OUTPUT: a CHARACTER SHEET, one horizontal image on a flat even mid-grey studio backdrop (no gradient, no floor line, no shadows on the backdrop), soft even studio light. THREE PANELS left to right: (1) LEFT — a large chest-up portrait, face fully visible, calm serious expression, the collar and upper jersey visible — the ONLY head on the sheet; (2) MIDDLE — full-body FRONT view from the base of the neck to the feet, the top edge cuts through the base of the neck, no head; (3) RIGHT — full-body BACK view framed the same way, no head; panels 2 and 3 at one identical scale, boots fully visible with grey below them. No captions, labels or watermark. IDENTITY: keep his exact face from @char_gk_main1 — bone structure, dark-brown eyes, nose, lips, thin moustache and small chin beard, warm medium-brown skin, his own short dark curly hair, dry and natural, NO cap. Real skin, clean, not plastic. BODY: tall, slim, long-legged, athletic, upright. REMOVE all his civilian clothes — no cap, no waistcoat, no ivory shirt, no belt, no wool trousers, no leather shoes; nothing of the old wardrobe remains. WARDROBE — dress him EXACTLY in the jersey and shorts from @outfit_match1 (the match kit product sheet: front view left, back view right): lime green long-sleeve goalkeeper jersey with black shoulder panels and three short black bars per shoulder, black crew collar, the small black 'C' mark on the wearer's right chest, the round VILA SAREIA / FUTEBOL CLUBE crest on the wearer's left chest, the black number 1 on the chest, PEDRINHO above a black number 1 on the back; lime shorts with a black side panel and a small black 'C' — reproduce it faithfully on the body, letters and crest legible, do not redesign it. ADD, described here because they are not on the kit sheet: lime green KNEE-HIGH football socks pulled up to just below the kneecap; BLACK football boots; black-and-orange goalkeeper gloves with white fingers; a bright YELLOW captain's armband with a small black 'C' emblem on his anatomically LEFT upper arm (viewer's right in the front panel, viewer's left in the back panel). Bare skin between shorts and socks. No knee support, no bandage — both knees bare above the socks. Front and back panels show the same kit at identical scale, gloves on, boots fully visible. No other logos, numbers or lettering than those of the kit. Photographic, sharp, catalogue-clean.
```



For your own product, shoot it front and back. That's how the model gets the cut, the print and the logo right.



### Prop: The Knee Brace

What it does: creates a clean prop sheet of the knee brace he later cuts off: front and back at three-quarter angles, at the same scale.

Keep the brace hollow, with no leg or mannequin inside, so the model treats it as an object it can put on any leg. Save it as @prop_bandage.



{"__type":"asset-embed","__kind":"file","__refId":"ed4f0a79-4913-4803-a3ab-f1029ba2ad9e","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3CiZHOr4wYAn3ZbaXHOMKh5GSF5/hf_20260924_015614_ed4f0a79-4913-4803-a3ab-f1029ba2ad9e.png","__filename":"hf_20260924_015614_ed4f0a79-4913-4803-a3ab-f1029ba2ad9e.png","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



```text
Product asset sheet of ONE elastic knitted KNEE SLEEVE (compression knee support) — the SAME single object shown twice from two genuinely different angles — on a flat even mid-grey studio backdrop, soft even studio light, only a faint soft contact shadow under it. THE OBJECT IS EMPTY AND HOLLOW: a three-dimensional anatomical tubular sleeve of stretchy knitted fabric that keeps its rounded cylindrical volume on its own, standing upright, slightly wider at the top than at the bottom, gently bent at the knee angle. No leg, no body, no mannequin, no stand, no hand, no invisible-person effect beyond the natural volume of the tube. VIEW 1 (left half of the sheet): FRONT THREE-QUARTER view, the camera about 45 degrees off the front axis and slightly above — you see the front face turning away into the side, the round closed patellar zone (a raised padded circular area over the kneecap with a small white oval patch at its centre) clearly on the near-front, the curved side wall of fabric, and a glimpse of the open top edge as a dark ellipse. VIEW 2 (right half of the sheet): BACK THREE-QUARTER view of the same sleeve, camera about 45 degrees off the back axis and slightly above — the plain back knit of the popliteal side facing the camera, the fabric wall curving around, the OPEN TOP clearly visible as an oval opening with the inner side of the knit showing, the padded kneecap zone hidden or only at the far edge. Both views identical in scale, height, lighting and colour; nothing is flat or frontal, every edge shows the cylinder’s roundness.
APPEARANCE — stay as close as possible to a real grey-and-white medical knit knee sleeve: heather light-grey seamless circular knit body with visible fine knit texture; darker grey small-mesh honeycomb zones on the sides; two thin white lines running down and curving around the knee area to frame the patellar zone; dense ribbed cuffs at the top and bottom edges, each with a thin white stripe, the top cuff slightly wider; soft matte textile with slight natural stretch creases. NOT a rolled bandage, NOT a strip of gauze, NOT a rigid brace, NOT a flat cut-out — no straps, no hinges, no velcro, no metal, no buckles, no logos, no text. Photographic realism, catalogue clarity, no watermark.
```





### The Kit With the Brace

What it does: makes a second version of the match kit with the brace on his right knee, for the changing-room scene.

Attach: @char_goalkeeper_match and @prop_bandage, and run the edit in Seedream 5.0 Pro. Save it as @char_goalkeeper_changingroom; keep the version without the brace for the match.



{"__type":"asset-embed","__kind":"file","__refId":"25c0209d-c60d-470a-8419-15bf0d63569c","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3CiZHOr4wYAn3ZbaXHOMKh5GSF5/hf_20260930_163501_25c0209d-c60d-470a-8419-15bf0d63569c.png","__filename":"hf_20260930_163501_25c0209d-c60d-470a-8419-15bf0d63569c.png","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





### The Dancer and the Schoolboy

What it does: builds the other two heroes with the same two moves: approve the face on a clean sheet, then dress each look with an edit.



### 媒体组：The dancer in ballet and street looks; the schoolboy in his hoodie and Nerdy23 jersey

媒体：bfefd771-2639-4caa-9e14-d18409112ab0.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/bfefd771-2639-4caa-9e14-d18409112ab0.png
说明：
PROMPT:
[无内嵌提示词]

媒体：bc37bcc1-eb96-461f-a5c2-6eb8b5905d2e.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/bc37bcc1-eb96-461f-a5c2-6eb8b5905d2e.png
说明：
PROMPT:
[无内嵌提示词]

媒体：12ac507a-f938-41d4-bf7d-785b1fb29ede.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3BtqdNv4suDVOYLjnoc5pxjeNeO/12ac507a-f938-41d4-bf7d-785b1fb29ede.png
说明：
PROMPT:
[无内嵌提示词]

媒体：char_boy_jersey.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/93a6f97e-d31c-4346-a483-cd1858622b4c.png
说明：
PROMPT:
[无内嵌提示词]



I bring in each look when a scene needs it. All their sheets are in the reference images archive above.



## Step Two — Direct the Scenes

I write the scene prompts with my Directing Workflow skill from the download at the top. It turns a short scene description into a shot plan: shots, camera moves, timing and acting. Load it once in Claude (Customize → Skills → upload the file → switch it on), then mention it in your request.

I split every story into blocks. One block is one prompt, and one prompt can hold several scenes. I run each prompt a few times and cut the best moments from different takes together. Every hero's story follows four beats: setup, problem, choice and resolution.



## The Goalkeeper

An injured goalkeeper has one last big match and a knee that might not hold. His story takes five blocks. The clinic, his home and the street are the setup. Training is the problem. The tunnel and the changing room are his choice. The match is the resolution.



### Setup — The Clinic and His Home

What it does: introduces him and his injury with two scenes in one prompt. At the clinic the doctor explains the damage, and at home he pulls the knee brace on.

Attach: @loc_doctor, @loc_home, @char_goalkeeper_doctor (his everyday clothes), @char_goalkeeper_home and @prop_bandage (the knee brace).

Tip: if a pose matters, open with a static wide shot. Then the model sees him standing at the table before the camera moves in. If the first frame is too close, the model has to guess the pose.



{"__type":"asset-embed","__kind":"file","__refId":"c19e2f31-cbb2-4b70-a086-3b29876237e0","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/c19e2f31-cbb2-4b70-a086-3b29876237e0.mp4","__filename":"goalkeeper_clinic_home_selected.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
Cinematic 12-second sequence in TWO SECTIONS, four shots, hard cut between sections, realistic, no overacting. SECTION "1 - at doctor": shots 1-3 in a clinic (0-8s), quiet and still. HARD CUT. SECTION "2 - at home": shot 4,
one continuous take in his flat (8-12s), quiet. Modern cinema film stock look, clean and crisp, no halation, no bloom, no lens flare. Nobody ever looks into the camera. SECTION "1 - at doctor" — CLINIC (shots 1-3, 0-8s).
Location @loc_doctor: a small-town exam room, daytime, dim cool light through vertical blinds, cold muted teal-green grade, deep soft shadows. The hero @char_goalkeeper_doctor STANDS LEANING BACK against the edge of the exam
table — backside and thighs resting on it, legs straight and slightly apart — his BACK TO THE WINDOW with closed blinds, both HANDS IN HIS TROUSER POCKETS, back straight, shoulders level, eyes lowered to the floor; he faces
into the room, body angled toward the right wall; dark cabinets on his left. The window rims his shoulders and curls with cool backlight. On the right wall a wall-mounted radiograph viewer glows cool blue-white with a knee
X-ray clipped in it. The DOCTOR — a Black man of about 50, white coat over shirt and tie, short greying hair, reading glasses, calm — appears ONLY in shot 3. The hero's pose is identical in all three shots. SHOT 1 (0-2s).
35mm, STATIC. Establishing wide shot from the entrance side: the hero alone, leaning on the table in front of the glowing blinds, hands in pockets, eyes down; cabinets left, glowing viewer on the right wall; the doctor is
off-frame right. Still room. SHOT 2 (2-4s). 24mm. MEDIUM shot of the hero alone, framed from just above his head to his HIPS, hands in pockets near the bottom edge. Camera HIGH above his head, tilted DOWN, positioned to his
front-right so we see the RIGHT side of his face in THREE-QUARTER view from above: top of his curls, forehead, both lowered eyes. Because of the high angle the background shows the CORNER where floor meets walls, the lower
part of the cabinets on his left, part of the window with blinds behind his left shoulder, and the padded edge of the exam table with its paper sheet beside his hips. Smooth steady DOLLY IN for the whole shot, closing about a
quarter of the distance, keeping the high angle; hips and hands stay in frame. ACTING: a lost, empty gaze — eyes well below the lens, on the floor, unfocused; face slack, jaw loose, lips slightly parted; no frown, no tears, no
sigh, no movement at all. The doctor is not in this shot. SHOT 3 (4-8s). 16mm rectilinear, NOT fisheye. Camera VERY LOW, practically ON the steel top of the doctor's instrument TROLLEY — a few centimetres above it, level with
it — so the tray of instruments, bandage rolls and bottles loom huge and soft in the foreground, the near rim of the trolley across the very bottom of the frame. A smooth, brisk DOLLY OUT for all 4 seconds, sliding back along
the trolley surface, the instruments dropping out of the bottom of frame as the WIDE SHOT of the room is revealed: the hero on the left half, FULL LENGTH, leaning on the table, hands in pockets, eyes down, motionless; on the
right, by the glowing viewer, the DOCTOR in three-quarter view, a thin metal POINTER in his LEFT hand tracing a slow circle around the knee joint on the X-ray, a single A4 sheet — a printed prescription — down at his side in
his RIGHT hand. He speaks calmly in ENGLISH, explaining a serious knee injury in an even clinical voice, for example: "The damage to the ligament is serious. If you keep playing on this knee, you may not walk properly again."
About 2 s into the shot he lowers the pointer, lets that hand drop, TURNS toward the hero — eyes first, then head and shoulders — and simply LOOKS AT HIM, steadily, pausing mid-sentence with a quiet exhale, holding the look
to the end; the hero does not react, eyes still on the floor. The dolly out continues gently to the end. HARD CUT. SECTION "2 - at home" — SHOT 4 (8-12s), ONE continuous take within this section, no cuts inside it, realistic,
quiet, no overacting, NO slow motion. Location @loc_home, the modest old living room of a Portuguese footballer of little means, DAYTIME: soft cool daylight from the open frosted-glass balcony doors on the right, the kitchen
beyond the arched opening in the back wall, the low striped olive-brown corduroy TWO-SEAT sofa along the left wall with one green cushion in its left corner, the small brass table lamp with a cream pleated shade (switched OFF)
just beyond the sofa's right end, the low white cabinet with framed pictures by the balcony doors, the dark wooden coffee table in front of the sofa with a white ceramic mug of tea (tea-bag tag over the rim) and a small white
plate with crumbs, the dusty blue carpet, pale panelled walls; cold muted grade, deep soft shadows, modern cinema film stock look, clean and crisp, no halation, no bloom, no lens flare. The room is exactly as in @loc_home;
nothing is added to it except the knee sleeve on the hero. THE HERO @char_goalkeeper_home, in his grey tank top and dark shorts, BAREFOOT, SITS ON THE RIGHT END OF THE SOFA — the end nearest the arched kitchen opening and the
pleated lamp, toward the balcony light — on the edge of the seat, leaning forward, his RIGHT leg extended forward with the heel on the carpet, his LEFT foot flat on the floor. THE OBJECT: the KNEE SLEEVE @prop_bandage — the
grey knit compression knee support with white cuff stripes and the round padded kneecap zone — is ALREADY ON HIS RIGHT LEG and ALREADY OVER THE KNEE, only not yet fully up: at the first frame the sleeve covers the knee, its
round kneecap pad roughly over the kneecap, its bottom cuff on the upper shin, and its TOP cuff still sitting just above the knee, not yet up on the thigh — both his hands already GRIP that top cuff on either side of the leg,
thumbs hooked inside it, ready for the final pull. It is a TIGHT sleeve: the knit is stretched hard around the leg and grips and DRAGS THE SKIN as it moves. He never looks into the camera. CAMERA: 35mm lens, ONE continuous
move. The camera starts at the FAR LEFT END of the sofa, LOW, at the height of his KNEE — about 45 cm above the carpet — looking ALONG the sofa toward him, so the striped corduroy of the sofa seat and its rolled arm run away
from the lens in perspective on the left half of the frame, the hero small at the far end of the sofa, the unlit pleated lamp just past his shoulder, the arched kitchen opening and the bright balcony doors behind and beside
him; the coffee table's dark top with the mug and plate at the lower right edge. From the first frame a SMOOTH, STEADY DOLLY IN along the sofa toward him for the whole 4 seconds of the section, staying low at knee height, with
a LIGHT, gradual TILT UP as it approaches so the face keeps rising into the frame; the move ENDS EARLY ENOUGH — the camera stops about 1.7 m from him, NOT closer — in a MEDIUM-WIDE shot that holds his WHOLE HEAD with clear
HEADROOM: a visible gap of empty wall above the top of his hair, the top of his head well inside the frame, never touching or crossing the upper edge; the tilt up is strong enough that the face and the whole head sit in the
upper third with air above them; his RIGHT KNEE in the sleeve sits in the lower part of the frame above the bottom edge, and both HANDS on the sleeve are fully inside the frame. HEAD PRIORITY: if keeping the head fully in
frame means staying further away or framing looser, stay further away — the head must be complete with headroom in EVERY frame of the shot, from the first to the last; never a crop through the hair, forehead or eyes. The
camera never overshoots, never crops the head, the knee or the hands. Slight low angle, looking a little up at him at the end. ACTION, one continuous flow: 8-9s — ONE MOVEMENT: he HAULS the sleeve the rest of the way up in a
SINGLE firm pull of both hands — one motion, not tugs — the top cuff travelling from just above the knee up onto the lower thigh; the knit stretches thin and pale over his knuckles and the skin of the thigh is dragged upward
under the cuff and then settles back as the cuff passes; the effort shows in his forearms and shoulders and in a short held breath, head bowed over the knee. 9-10s — the sleeve SEATS: the round kneecap pad rests centred over
the knee, the top cuff up on the lower thigh; he runs both palms once down over the knit, smoothing it flat, and his hands come to rest on the knee. 10-12s — for the last TWO FULL SECONDS he LOOKS DOWN AT THE SLEEVE with an
EMPTY GAZE: eyes on it but unfocused, seeing nothing, face slack and still, no frown, no head movement, shoulders low; and he lets out one LIGHT, UNACCENTED EXHALE through the MOUTH — lips barely parting, a quiet release of
breath, not a sigh, nothing performed, the shoulders dropping a millimetre — then stillness; a man looking at the thing that has become his life; he holds this to the last frame while the camera finishes its approach. RULES:
no other people, no pets, no text, no logos, no watermark; the room, light and grade exactly as @loc_home; the hero's head is fully in frame with headroom in every frame — no crop of the head at any moment; the knee sleeve
@prop_bandage is the only thing on his legs, on the RIGHT leg only, the left leg bare; the sleeve is on the leg and over the knee from the first frame and is pulled UP in one movement, never put on from the foot, never taken
off; no camera cuts, no speed changes. Sound: clinic — room tone, the doctor's calm English speech clearly audible in shot 3, the tap of the pointer, breath; home — quiet flat, one rasp of stretched knit as the cuff slides up,
a faint pat of the palms, a light quiet exhale through the mouth, a creak of the sofa, distant street sounds and birds from the open balcony. No music, no text, no logos, no watermark.
```





### Setup — Paint the Mural Into the Street

What it does: builds his mural into the street location with one image edit, so it looks the same in every shot.

Attach: the empty street under the bridge (@loc_street) and the mural (@prop_grafiti). The edit puts the mural on the near pier and hangs an old lamp above it. The lamp has the same warm colour as the street lamps, so the light on the mural matches the street. Everything else stays untouched.



### 媒体组：Empty street, mural, final @loc_street_edit

媒体：hf_20260925_002643_4f61b33c-61da-4b87-9627-6307de55e22c.png
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3CiZHOr4wYAn3ZbaXHOMKh5GSF5/hf_20260925_002643_4f61b33c-61da-4b87-9627-6307de55e22c.png
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260926_171521_8361b565-e1e2-4476-84c8-afe52bbc8ab0.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/b951a6e7-38ae-45ec-8aac-15f4c23416a1.png
说明：
PROMPT:
[无内嵌提示词]

媒体：loc_street_edit.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/0efdd2fc-fd3b-4a15-8809-4b6084a558a8.png
说明：
PROMPT:
[无内嵌提示词]





```text
EDIT of the attached photograph <<<image_1>>> (street under a curving concrete road bridge at late blue hour, wet asphalt after rain, warm amber street lamps, a large graffiti tag on the near bridge pier). Make EXACTLY FIVE changes (with the size, age and brightness rules below) and keep everything else in the photograph identical — same camera, same framing, same 16:9 crop, same bridge geometry, same sky, same trees and grass, same wet road, same street lamps, same colour grade, same grain and softness.

CHANGE 1 — THE MURAL: on the NEAR pier (the large funnel-shaped concrete column on the right that carries the existing blue-and-yellow tag), REPLACE the existing graffiti tag completely with the goalkeeper mural from <<<image_2>>> — a stylised GRAPHIC line-art mural (bold black outlines, flat fills, hard cel-shading, not photoreal): the footballer from the waist up, facing the viewer with a faint confident smirk, holding the ball against his chest in both black-and-orange gloves, in his lime-green jersey with black shoulder panels, in front of the angular blue-and-yellow shard background, with the worn plaster patches of the source; keep his face, pose, kit, the shard pattern and the graphic style exactly as in <<<image_2>>> — copy the artwork, not the wall or the sky around it. Fit the mural to the real surface of the pier: it wraps around the curved concrete, follows the perspective and the taper of the column, sits at the same height as the tag it replaces but SMALLER than that tag (see MURAL SIZE below), with matte flat mural paint and hard black line work, the rough concrete and old stains showing through the paint like the worn patches in the source. No lettering, numbers or words anywhere in the mural. The painting must read as real paint on this real column, lit by the scene, not as a pasted picture.

CHANGE 2 — THE LAMP: REPLACE the small round lamp currently mounted on the near pier above the graffiti with an OLD municipal wall lamp — a vintage bracket luminaire of the 1970s–80s kind: a small round or drum-shaped enamelled metal shade, chipped paint, rust at the bracket, a yellowed glass or plastic diffuser, on a short rusty steel arm bolted to the concrete; small — no wider than a hand — a modest old fixture on the huge pier, NOT a modern LED panel, NOT a rectangular floodlight, nothing sleek or new. It burns WARM AMBER-ORANGE, the same colour temperature as the street lamps already in this photograph (the lamp post on the left and the chain of lamps along the bridge) — no white, no cool, no green light.

LAMP LIGHT (mandatory): a modest but clearly working old bulb — the lamp head glows a visible warm amber, about as bright as the small distant street lamps on the bridge; it casts a SOFT, GENTLE warm wash down the pier onto the top of the mural, a low warm pool that fades out toward the mural's lower half and into the blue ambient dusk within a couple of metres; the mural stays mostly in the cool blue light with a light amber tint over its upper part — readable, softly touched, never blasted; NO hard spotlight circle, NO hot spot on the concrete, NO bright pool on the ground, no beam or cone, no halation, no lens flare; at most a faint warm smear in the wet-asphalt reflection below.

CHANGE 3 — THE OLD TAG: MOVE the original blue-and-yellow graffiti tag that was on the near pier onto the FARTHER pier in the background (the second concrete column further under the bridge, left of centre), scaled down correctly for its distance, wrapped around that column's curved surface, sitting in the same dim ambient light and the same soft focus as its surroundings — the same tag, same colours, only relocated.

CHANGE 4 — SECOND OLD LAMP: on that FARTHER pier, above the relocated tag, ADD ONE MORE lamp of exactly the same old type — an identical vintage round enamelled bracket lamp, rusty arm, warm amber-orange bulb — glowing visibly, a little dimmer than the near one because of distance, casting the same soft warm wash down onto the old tag so the tag is gently lit from above and reads in the dusk, without a hard spot, without a lit patch on the ground; scaled correctly for its distance and softly out of focus like the pier it sits on. Both lamps together stay secondary to the lamp post on the left — small, warm, old, believable municipal lights.

MURAL BRIGHTNESS (mandatory): the mural is paint on a concrete pier in the shade of a bridge at dusk — it sits inside the cool blue ambient exposure of the photograph, as dim as the surrounding concrete, with only the soft warm wash from the old lamp above lifting its upper part a little; NO glow of its own, NO lit-up poster look, NO bright saturated lime green or bright skin tones — the colours read muted through the blue dusk and the faint amber tint; it must never be the brightest thing in the frame, darker than the sky and the wet-road reflections; if the painting draws the eye by brightness, it is too bright.

MURAL SIZE (mandatory): the mural is SMALLER than the tag it replaces — about 25–30% smaller: it occupies only the lower QUARTER of the pier, roughly the height of one and a half standing people, narrower than the pier so bare concrete remains visible on both sides of it, its top edge well below the lamp with plain concrete between the lamp and the painting; a modest street mural, not a monument-sized wall.

MURAL SIZE REDUCTION (mandatory, supersedes the size above): make it SMALLER STILL — about HALF the size of the original tag: the painting is roughly the height of ONE standing person, occupying only the lowest SIXTH of the pier, a small picture low on the base of the huge column, with a wide band of bare concrete above it and bare concrete on both sides; it is a small detail of the scene, the kind of mural you would walk past, not a landmark.

MURAL AGE (mandatory): the mural was painted YEARS ago and is worn by time — shown in TWO ways only: (1) WORN EDGES — along the outer edges of the painting and at its corners the paint has RUBBED OFF in irregular patches, so the picture does not end in a clean line but frays into bare grey concrete, with a few smaller worn-through spots inside the picture where the concrete shows; (2) LOW SATURATION — the colours are faded and chalky, drained of saturation: the lime green is a dull greyish olive, the blue and yellow shards are pale dusty tones, the skin is a muted grey-brown; nothing in the mural is vivid. No rain streaks, no algae, no dramatic cracks or peeling sheets — just rubbed-off edges and washed-out colour, quiet and believable.

CHANGE 5 — SMOOTH PIER FACES (high priority, must be clearly visible in the result): in the source photograph EVERY concrete pier — the near funnel-shaped pier, the pier on the left with the tag, the piers in the middle distance — has a VERTICAL RIDGE / lighter vertical STRIPE running down the exact centre of its face from the bridge deck to the ground, like a raised rib or a formwork seam that catches the light. REPAINT the face of every pier so that this central vertical ridge is GONE: each pier face becomes one smooth, flat-curved, continuous grey concrete surface, evenly toned from left edge to right edge, with NO vertical line, NO raised rib, NO lighter or darker vertical band, NO seam, NO edge highlight anywhere down its middle — the way a plain round concrete column looks. Do this on ALL piers, near and far, not only on the one with the mural. Also the glow of the small lamps must NOT form a narrow bright vertical strip down the pier: the warm wash they leave is a soft, wide, even gradient across the pier face, never a stripe. The piers keep their outline, taper, general weathering and stains; only their faces are made uniform. The mural and the tag then sit on this plain, unbroken concrete.

REFLECTION (mandatory, the one exception to the 'no light on the ground' rules above): the road and pavement in front of the near pier are wet, so they must carry a LIGHT, natural MIRROR IMAGE of the pier's base — a faint, stretched, broken reflection of the dim lamp point and of the mural's pale colours on the wet asphalt directly below them, exactly the way the existing street lamps in the photograph already reflect in the wet road; it is a reflection, not illumination: soft, low-contrast, smeared by the wet texture and the puddles, a subtle vertical smear of dull amber from the lamp and of muted grey-olive and dusty blue from the painting, no brighter than the reflections of the far bridge lamps that are already in the photo, fading out within a metre or two of the kerb; it does NOT light the ground, does NOT create a warm pool, and stays quieter than the reflection of the lamp post on the left.

RULES: both added lamps together stay secondary to the single lamp post on the left — small, old, warm, never the brightest thing in the frame; do not add people, cars or new objects; do not change the weather, the sky texture, the time of day, the bridge, the road or the framing; do not brighten or re-grade the image; keep the muted cool blue-hour grade with warm amber lamp accents, the fine 35mm grain and the existing softness. Photographic realism.
```





### Setup — The Street

What it does: he walks past a mural of himself just as a vandal sprays "Reformar-se VELHO!" (Portuguese for "Retire, old man") across it.

Attach: @char_goalkeeper_doctor and @loc_street_edit.

Tip: let the timing tell the story. A car passes, the mural appears behind it, and the vandal is just finishing the tag. Then cut to a slow push-in on his face with no big reaction.



{"__type":"asset-embed","__kind":"file","__refId":"d2efa58c-6e46-4fec-9fde-f76df71edcf5","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/d2efa58c-6e46-4fec-9fde-f76df71edcf5.mp4","__filename":"gk_street_skip_1080p.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
Cinematic 6-second sequence, two shots, one hard cut, realistic, no overacting, NO slow motion. Location @loc_street_edit: a blue-hour street under a curving concrete road bridge after rain — wet asphalt, warm street lamps, a two-lane road, and on the far side of the road, on the near funnel-shaped bridge pier, the goalkeeper MURAL lit by a small old lamp, with a FRESH RED spray-painted vandal tag in two lines across it: "Reformar-se" / "VELHO!". Cold blue dusk, deep shadows, modern cinema film stock look, muted grade, clean and crisp, no halation, no bloom, no lens flare. The hero @char_goalkeeper_doctor in his everyday clothes, a BLACK SPORTS BAG on a strap over his shoulder, walks along the pavement on the NEAR side of the road — the camera's side — so the road and then the mural lie across the street from him. He never looks into the camera.

SHOT 1 (0-4s). 24mm lens, steadicam. MEDIUM shot of the hero, framed from the top of his head down to his hips but TIGHT — close enough that the black sports bag hanging at his side is partly CUT OFF by the edge of the frame, only its upper part and the strap visible. He starts in THREE-QUARTER view FROM BEHIND — his back and the bag toward us — walking at an unhurried, heavy pace along the near pavement from left to right; the camera performs a smooth ORBIT AROUND him, gliding from the three-quarter back view around his right side to a three-quarter FRONT view, so that by the middle of the shot his FACE is visible; his head is held straight but his EYES look DOWN at the pavement, a subdued, downcast mood. At the very start of the orbit a CAR drives past on the road between him and the mural, from LEFT to RIGHT across the frame, headlights ON, its beams and tail-lights smearing across the wet asphalt, briefly passing between the camera and the far side of the road. As the car clears the frame, the MURAL across the road is REVEALED behind it: at the foot of the mural a VANDAL in a black hoodie with the hood up is still at work — HALF-CROUCHED, knees bent, one arm raised to the wall with a spray can, finishing the last stroke: the EXCLAMATION MARK of the word "VELHO!", the red paint still wet and dripping; he finishes it, turns and RUNS off to the RIGHT of the frame in a hurry, glancing nervously left and right over his shoulder as he goes. The instant the vandal starts running, the FOCUS RACKS from the hero to the mural and the fleeing figure, and the red two-line tag "Reformar-se" / "VELHO!" is sharp and legible across the road; the hero notices the movement a beat later, STOPS walking and turns his head to look across the road at the mural, then his body follows, half-turned toward it, the bag still on his shoulder. The camera slows down smoothly as he stops but never fully stops — it keeps drifting gently around him to the end of the shot.

SHOT 2 (4-6s). 24mm lens, close to him. PORTRAIT of the hero standing still on the pavement in THREE-QUARTER view, framed from the TOP OF HIS HEAD down to his CHEST — the top of his head almost touching the upper edge, the BOTTOM EDGE of the frame cutting across his chest at the sternum, so the chest and the top of his shirt front stay fully visible: a head-and-CHEST portrait, NOT a head-and-shoulders crop, NOT a face close-up; the camera slightly ABOVE his eye level, looking DOWN at him a little; the black bag strap on his shoulder, the wet street and the distant warm lamps soft and out of focus behind him. A smooth, steady DOLLY IN toward him for the whole shot, clearly noticeable, closing about a quarter of the distance, the chest staying in frame to the last frame. His face is turned toward the mural across the road, eyes on the red words, reading them; a quiet, subdued reaction — face still, lips slightly parted, no frown, no anger, nothing performed; he does not move; the cold street light on the near side of his face, the far side in shadow.

Natural sound only: his footsteps on wet pavement, the car passing with a wet hiss of tyres and a fading engine, the rattle and hiss of the spray can, the vandal's running steps, distant city hum, a drip of water from the bridge, his breath. No dialogue, no music, no text other than the graffiti tag, no logos, no watermark.
```





### Problem — Build the Training Field

What it does: creates the training ground where his comeback falls apart, with the colour grade chosen before generating.

I shoot the pitch diagonally from one corner. The three-quarter angle gives the model the depth of the field and a clear line to run. It's blue hour with every floodlight off: dark, but bright enough to see the space.

In Cinema Studio: Image → Soul Cinema, then pick a HEX colour preset before you generate. I use The Morning After Rain: a cold sky, neutral shadows and no purple cast, so the field matches the rest of the film.



{"__type":"asset-embed","__kind":"file","__refId":"ec4988d0-a4ad-44d5-9d37-b64d1a38a805","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/ec4988d0-a4ad-44d5-9d37-b64d1a38a805.webp","__filename":"loc_pitch_morning_after_rain.webp","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
Photograph, 16:9, EXTREME WIDE ESTABLISHING SHOT of a small municipal football ground in a Portuguese hill town at LATE DUSK — the last light after sunset, a still frame from a quiet cinematic drama. NO PEOPLE anywhere, the
ground is empty. CHECKLIST — MUST BE IN THE FRAME: (1) MOST of the green FOOTBALL PITCH visible as a diagonal wedge, with its white lines, the centre circle and ONE GOAL (the far one); (2) behind the far touchline the red
RUNNING TRACK; (3) on the track the SMALL arched translucent players' BENCH with one row of blue seats; (4) behind it the SEPARATE long GRANDSTAND with seat blocks BLUE – YELLOW – BLUE under a flat blue canopy, its weathered
white front wall with two faded-blue doors and the blue-railed staircase on the right; (5) the hillside behind with white houses and terracotta roofs; (6) lattice FLOODLIGHT MASTS that are SWITCHED OFF; (7) the red RUNNING
TRACK LANES in the near foreground under the camera; (8) a BIG open sky taking more than half of the frame. THE GROUND — GEOMETRY (mandatory, same place as the bench location): a green grass pitch with white touchlines, a
centre circle and a penalty area; beyond the far touchline a six-lane red-brown running track; on the track, at the middle of the far side, the SMALL players' bench — an arched translucent polycarbonate shelter about 6 m long
with one row of 10–12 blue plastic seats — a separate small structure; behind it, across the track, the GRANDSTAND — a long stepped stand of about six rows of plastic seats in three solid blocks BLUE on the left, YELLOW in the
centre, BLUE on the right, under a flat opaque blue metal canopy on slim posts, a weathered flaking white rendered front wall with two plain faded-blue doors, a blue handrail along the front and a short white staircase with a
blue handrail at the right end; the two structures clearly apart. Beyond the stand the town climbs the slope: white and cream houses with terracotta roofs, hedges and dark trees, a tall lattice floodlight mast beside the stand
and two or three more masts around the ground. Low concrete walls and a wire fence at the edges. A goal with a white frame and net may stand at one end of the pitch, in the depth. CAMERA (mandatory, exact angle — a
CORNER-TO-CORNER DIAGONAL, NOT a frontal view): a 24 mm lens, camera at about 1.2 m, standing ON THE RUNNING TRACK just outside ONE CORNER of the pitch, a few metres behind the corner flag, and aimed at the DIAGONALLY OPPOSITE
corner of the pitch — so the pitch's long diagonal runs from the bottom-left of the frame toward the far corner near the centre of the frame. What this angle gives: in the FOREGROUND the curved red track lanes with their white
lines sweep large across the bottom of the frame; just beyond them the corner arc and the flag; from that corner the near touchline runs away toward the RIGHT and the goal line runs away toward the LEFT, opening the pitch as a
wide green wedge; ONE GOAL — the far goal — stands small at the far end, off-centre; the grandstand and the little arched bench run along the far touchline on one side of the frame, seen at a slant, foreshortened, never
square-on; the hillside of houses and dark trees rises behind them; a lattice floodlight mast stands against the sky. The camera is NOT on the touchline, NOT behind a goal, NOT facing the stand straight on — the stand is to
the side, the far corner is ahead. Horizon LOW, at about the lower third, so the sky fills well over half of the picture. Straight verticals, no fisheye bending. FOREGROUND: at the lower edge, close to the lens, the
blue-painted steel handrail of the track fence enters the frame, softly out of focus, no more than 10% of the frame; gentle swirly Petzval-type bokeh there and in the far corners. TIME AND LIGHT (mandatory): LATE DUSK, about
twenty-five minutes after sunset — the ground already sinking into night, DARK. WEATHER: PARTLY CLOUDY, NOT overcast — a few long torn bands of dark cloud drift across an open sky. THE SKY (same mood as a cold blue-hour film
frame): deep indigo-violet at the top, dark cold blue through the middle, and only a THIN low band of dusty orange-peach glow right at the horizon behind the houses and the black silhouettes of the trees; the undersides of the
low clouds catch a faint mauve. This sky is the only light: dim, cold, shadowless skylight from above, no direction, no cast shadows; the faint horizon glow touches nothing but the roofline. ALL FLOODLIGHTS ARE OFF — the masts
stand as dark silhouettes with unlit lamp heads; no stadium lamps, no street lamps, no lit windows in the houses, no car lights, no glow anywhere on the ground. EXPOSURE: DARK — under-exposed by about two stops; the sky is the
only bright area, the grass, track and stand sink into deep shadow, details readable but dim, the houses almost silhouettes. Quiet, empty, slightly melancholic. Modern clean scan of 35mm
film, fine light grain, absolutely NO halation, no bloom. NOT THIS: not a floodlit night match, not a full orange sunset, not a flat overcast grey sky, not bright green grass, not daytime, not HDR, no lens flare. RULES: no
people, no animals, no balls on the pitch, no cars, no readable text, no banners, no logos, no signs; correct scale, believable modest municipal ground; the bench and the grandstand exactly as described. Photographic realism.
No watermark.
```





### Problem — Film the Warm-up Yourself

What it does: gives the warm-up a real rhythm by taking the movement from a phone clip I filmed myself.

Tip: if you need a specific move, film it. A clip shows the rhythm better than words can. In mine, his right knee comes up high on every other stride.

Attach: in Claude, add the clip along with @char_goalkeeper_training1, @char_goalkeeper_training2 and @loc_pitch, and say the clip is only for the movement. In Cinema Studio, pick [Seedance 2.5](https://higgsfield.ai/generate?videoModel=seedance_2_5) and add the clip next to the images as a video asset. There it's called @Video 1.



### 媒体组：My clip (@Video 1) and the warm-up take I kept

媒体：IMG_4925.mov
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/a96896ca-71dd-4433-ad0f-ab8734057d01.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：9ad8c632-68f3-4d38-b1e1-36ac8fcedd8c.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/9ad8c632-68f3-4d38-b1e1-36ac8fcedd8c.mp4
说明：
PROMPT:
[无内嵌提示词]



```text
Create a 6-second photorealistic warm-up sequence: three shots, hard cuts, real speed, no slow motion. Location @loc_pitch, the small municipal stadium at blue hour before sunrise: pitch, stand and hillside town in soft, even blue twilight under a pale lilac-blue sky, floodlights off, no sunlight, no fog or haze. The goalkeeper is @char_goalkeeper_training1: his face, curly hair and build, the dark teal long-sleeve training top with black sleeves, black shorts, white socks, white boots, goalkeeper gloves and the grey knee brace on his RIGHT knee, the same in every shot. @char_goalkeeper_training2 is the same man: use it only to confirm his face and the brace from more angles, never its lime bib. He is alone and never looks into the camera.

@Video 1 is a MOVEMENT REFERENCE ONLY. Take from it exactly how he moves: a light forward jog in a steady rhythm where, on every other stride, the RIGHT KNEE is driven up high, to hip height, the lower leg hanging loose, then the foot lands and the jog continues; the left leg keeps low, ordinary strides. Take nothing else from the clip: not its person, clothes, room, light or camera. Ignore the walking at its start.

SHOT 1 (0–3s): 24mm, camera at grass level, blades of grass in the foreground. He starts far away on the pitch and jogs straight toward the camera with the move from @Video 1, while the camera rushes low toward him, rising slightly, then slows and settles in front of him, framing him from the knees up as his right knee comes up. He stays in frame the whole time.

SHOT 2 (3–4.5s): 50mm, close on his legs from a low three-quarter front angle, tracking with him: the right knee in its grey brace rises high, the left boot lands on the grass, a couple of footballs soft on the grass behind him.

SHOT 3 (4.5–6s): 50mm close-up of his face in three-quarter view, the camera moving with him as he keeps jogging, his head bobbing lightly with the rhythm. Brows drawn, jaw set, mouth closed, breathing through his nose, eyes fixed ahead on the grass. Not at the camera.

Modern cinema film look, clean and crisp, natural skin, readable dark clothes, no halation, no bloom, no lens flare. Sound: breath, boots on grass, birds, the distant town. No music, no text, no logos, no watermark, no other people, no fall, no cone drill.
```





### Problem — The Fall at the Cone

What it does: stages the drill so the fall reads as his knee giving out, not a trip, then cuts to the coach watching.

Attach: @char_goalkeeper_training1, @char_goalkeeper_training2, @char_coach, @loc_pitch and @Video 1. Spell out the order: he sprints to the cone, plants his right foot and starts to turn, then the knee gives way. He drops onto his left side, rolls onto his back and grabs his knee. Then a wide shot from the bench: the coach stands with his arms folded and watches.

Tip: for long prompts, render 480p drafts first. They're cheaper and faster, and good enough to judge movement and framing. Finalize only the takes you'll use in 1080p. For sweat, one line is enough: "sweat at the hairline."



{"__type":"asset-embed","__kind":"file","__refId":"2085bc05-79d3-4679-b227-7012255fa6c7","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/2085bc05-79d3-4679-b227-7012255fa6c7.mp4","__filename":"goalkeeper_training_full.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
Cinematic 26-second sequence in TWO SECTIONS, nine shots, hard cuts, realistic, no overacting, NO slow motion. SECTION "1 - at doctor / stadium warm-up": shots 1-3 at the stadium (0-7s), the warm-up, dynamic. HARD CUT. SECTION "4.1 - training": shots 4-9 at the same stadium (7-26s), the training, the fall and the coach's verdict. Both sections at the same location @loc_pitch in the cool blue hour before sunrise, floodlights off. Modern cinema film stock look, clean and crisp, no halation, no bloom, no lens flare. Nobody ever looks into the camera. SECTION "1 - at doctor / stadium warm-up" — STADIUM (shots 1-3, 0-7s). Location @loc_pitch at BLUE HOUR before sunrise: pitch, stand and hillside town in soft even blue twilight under a pale lilac-blue sky; NO sunlight, floodlights OFF, no artificial light, no fog, no haze, no smoke. The goalkeeper @char_goalkeeper_training1, alone, same training kit in every shot, face always in three-quarter or profile. Camera always moving; he stays in frame every second. <<<video_1>>> — MOVEMENT ASSET ONLY for shot 2, take nothing else from it (not its person, clothes, setting, light or camera; ignore the walking at its start). THE MOVE: a light forward trot in which he SHAKES OUT his RIGHT LEG — on every second stride the RIGHT KNEE is DRIVEN UP HIGH, clearly ABOVE HIP HEIGHT, thigh past horizontal, far higher than a normal running stride; from that high knee the lower leg swings loosely forward and a little outward with a relaxed flick, the foot flapping, then lands and the trot continues; the LEFT leg jogs with ordinary low strides. The contrast — low left stride, exaggerated HIGH right knee — must be visible in every cycle. No other exercise. SHOT 1 (0-2s). 35mm. MEDIUM CLOSE-UP from the chest up. He stands still on the grass. The camera starts in a PURE PROFILE on his LEFT side — he faces frame-left — and ORBITS smoothly around toward his front without stopping, ending in a THREE-QUARTER FRONT view with both eyes visible. ACTING in order: eyes slightly lowered to the grass ahead, face still, mouth closed; a slow deep breath IN through the NOSE, chest and shoulders rising; one DECISIVE, slightly SHARP exhale through the MOUTH, lips parting; with the end of the exhale his gaze LIFTS forward and level, jaw set, and he STARTS WALKING, the first step landing on the last frames. Nothing else performed. SHOT 2 (2-5s). 24mm. WIDE FULL-LENGTH shot, FRONTAL to his path, camera at GROUND LEVEL just above the grass, blue sky and dark stand behind him. He starts far away, walking toward the camera; on his second step he breaks into the trot from <<<video_1>>> straight at the lens — RIGHT KNEE driven UP HIGH above the hip every second stride, lower leg flicking out loosely, left leg low. At the same time the camera flies TOWARD him low along the grass, ACCELERATING as they close head-on, then SMOOTHLY DECELERATES and settles about two metres in front of him — he stays IN FRAME throughout, full length at first and never tighter than hips-up, NEVER passing the camera, NEVER leaving frame; the shot ends with him still trotting toward the lens, centred, right knee high. Real speed. SHOT 3 (5-7s). 85mm. TIGHT CLOSE-UP of his FACE ONLY, forehead to chin filling the frame, no shoulders, background a soft blue blur. ANGLE — HALF-SIDE THREE-QUARTER, NOT FRONTAL: the camera travels BESIDE him and a little ahead, about 45 degrees off his line of travel on his LEFT side, so we see his LEFT cheek fully and only part of the right side of his face, his nose pointing away from the lens toward the frame edge, the far eye sitting close to the line of the nose, his left ear visible; he looks straight ahead along his path, never toward the lens, his face never squares to the camera; the camera keeps this 45-degree offset the whole shot while moving at his pace as he continues the trot, head bobbing lightly. ACTING — the face is VISIBLY TENSE, pain held under control but not hidden: LIPS PRESSED HARD, corners of the mouth pulled down, JAW CLENCHED so the cheek muscles bunch, BROWS DRAWN DOWN with a deep vertical crease between them, eyes NARROWED with tightness at their corners, nostrils FLARED as he breathes hard through the NOSE with the mouth shut, a vein at the temple, sweat at the hairline — nothing slack, nothing neutral; yet no open-mouthed grimace, no scream, no wince, no head movement. Eyes fixed hard ahead. HARD CUT. SECTION "4.1 - training" — TRAINING (shots 4-9, 7-26s). Six shots, hard cuts, NO slow motion anywhere, everything at real speed, realistic, no overacting. Location @loc_pitch, the small municipal stadium, early morning in cool blue-hour light just before sunrise, floodlights off. LIGHT AND LOOK (mandatory): a CONTRASTY image — deep, dense shadows against a bright sky, the goalkeeper and the ground exposed dark and moody, no flat grey murk, no lifted shadows; the sky where the SUN IS ABOUT TO RISE is the one bright thing — a low band of pale orange-peach glow along the horizon under a cold indigo-blue sky — and it is the DOMINANT BACKGROUND: in most shots the camera looks TOWARD the sunrise side, so the hero is set against that glowing horizon, half in silhouette, cool rim light on his edges, the stand, mast and hillside town dark against the sky. Modern cinema film stock look, deep blacks, clean crisp highlights, no halation, no bloom, no lens flare. The hero is the goalkeeper @char_goalkeeper_training2, exactly as in his asset, with the grey knit KNEE SLEEVE on his RIGHT knee; the coach is @char_coach — the same man in every shot. Orange training cones stand on the grass. THE STORY OF THE SCENE: he trains through a knee injury — the right knee gives way, he falls, he gets up and keeps going, limping; the coach watches and disapproves. CAMERA RULES: only steadicam, dolly and crane, smooth, NEVER handheld, NEVER static; rectilinear lenses only, NOT fisheye. Nobody looks into the camera. No music.

SHOT 4 (7-9s). 35mm lens. MEDIUM shot from the SIDE, framed from the waist up, the steadicam tracking ALONGSIDE him at exactly his speed: the hero sprints across the pitch at full speed, arms driving, face set, breathing hard through the mouth, dark against the glowing horizon; the pitch and the far stand stream past behind him in a blur.

SHOT 5 (9-12s). 24mm lens. TWO ORANGE CONES on the grass about thirty metres apart — the shuttle drill: the NEAR cone, where he will turn, and the FAR cone, where he started, visible in the depth behind him. The camera starts FURTHER BACK than the near cone — several metres beyond it on the far side — and FLIES IN fast and low toward the near cone as the hero sprints toward it from the far cone, the camera closing at speed so that it ARRIVES a few metres from the near cone, in THREE-QUARTER view of him, FULL LENGTH, exactly as he gets there, then slows to hold him. He REACHES the near cone — fully, arriving at it, not before it — brakes hard, boots skidding, plants his RIGHT foot, the leg with the knee sleeve, beside the cone and BEGINS THE TURN: his body starts rotating around the cone back toward the far cone, torso halfway through the pivot, all his weight loaded on the right knee — and IN THAT INSTANT, MID-TURN, THE KNEE GIVES WAY: the right leg buckles as if someone had kicked it hard at the exact moment of the pivot, though nobody is there, and he FALLS — the fall happens AT the cone, during the turn, never on the run-up to it. Throughout the fall the FAR cone stays visible in the depth of the frame behind him, small, marking where he came from. HOW he falls is free — a stumble, a collapse, a tumble, a skid, whatever is most natural and believable for a real body losing a knee mid-turn — with two fixed conditions: he goes down onto his LEFT side, the left leg, hip or shoulder taking the fall, NEVER landing on the right knee; and the ENTIRE fall is seen in frame from the first buckle of the knee to the moment he is down on the grass, full length, no cut, he never leaves the frame. The near cone may be knocked over. Real speed, no slow motion.

SHOT 6 (12-14s). 50mm lens. DOLLY: an ACCELERATING PUSH-IN on his face and upper body — the camera gathers speed toward him through the shot and arrives close on his face at the end; this shot is about his emotion. Action: lying on his LEFT side, he ROLLS over onto his BACK — the roll from side to back must be clearly seen — and both hands clamp around his RIGHT KNEE, pulling it up toward his chest; his face is twisted with pain but he is SILENT: no scream, no cry, he ENDURES it — lips pressed hard together, forehead and brows clenched into deep creases, eyes squeezed tightly SHUT, teeth clenched behind the closed lips, and his head tips BACK, pressing into the grass with the pain; a short hard breath forced out through the nose. The bright sky behind him, his face dark and contrasty.

SHOT 7 (14-18s). TOP SHOT. The camera DIRECTLY ABOVE HIS FACE, looking STRAIGHT DOWN at 90 degrees, starting in a CLOSE-UP portrait of his face on the grass, then PULLING AWAY straight UP — rising, the frame widening steadily to a FULL-LENGTH view of him from above and then wider still, the grass around him and the fallen cone entering the frame. Action: face still tense, he OPENS his eyes; he lifts his gaze to the RIGHT KNEE he is holding in both hands, looking down along his own body at it; half a second later he DECISIVELY and SHARPLY pushes himself up and STANDS on his LEFT leg — one clean strong movement, no hesitation, the right leg kept light and unloaded; then he turns and LIMPS away across the grass — a clear limp, favouring the right leg, stiff, each step short on the right — while the camera keeps rising until he limps OUT OF THE FRAME; the shot ends on the empty grass and the fallen cone from high above.

SHOT 8 (18-22s). 100mm TELEPHOTO lens, compressed perspective. A VERY WIDE shot from the stand side of the pitch: the coach @char_coach stands ON THE GRASS at the SMALL PLAYERS' BENCH — the low arched translucent shelter with one row of blue seats that stands at the edge of the pitch in front of the grandstand — with his BACK to us, beside the shelter, looking out at the pitch; the camera is BEHIND him, a little above his head, the shelter's arched roof at the edge of the frame; BACKGROUND (keep this picture): the coach's dark blurred back and the arched translucent roof of the bench shelter fill the right half of the foreground; beyond them the pitch opens out — the far touchline, the low concrete wall and fence, the hillside town, a tall lattice floodlight mast standing against the sky on the left, and the sunrise sky: a band of orange-peach glow along the horizon under cold blue-grey cloud, the ground below dark and moody. On the grass, small in the frame, the SAME TWO ORANGE CONES from the fall — but FAR APART, at least forty metres between them, one near the left edge of the pitch area, the other far to the right, most of the visible pitch between them, never close together — and the hero runs the shuttle between those two distant cones despite the injury: a SLIGHT but CLEAR LIMP in his run — the right leg landing short and stiff, each stride on it a little shorter and a small dip of the body on that side, a hitch in the rhythm at every second step — but he keeps a fast pace, turning at each far cone, pushing through, stubborn, not stopping. The camera DOLLIES BACK smoothly and steadily for the whole shot, revealing more and more of the coach's BACK, shoulders and the back of his head in the foreground. FOCUS: for the first two seconds (18-20s) the hero and the two cones are SHARP in the distance and the coach's back is soft; at 20s — the second second of the shot — the FOCUS RACKS smoothly onto the COACH: his back, shoulders and the back of his head become sharp, dark against the glowing sky, while the hero and the cones fall into soft blur beyond him, and it stays that way to the end of the shot.

SHOT 9 (22-26s). 50mm lens. MEDIUM CLOSE-UP of the coach @char_coach in HALF-SIDE THREE-QUARTER view, framed from the top of his head down to his CHEST inclusive, the blue seats and translucent roof of the small bench shelter soft behind him; a LIGHT, slow, steady DOLLY IN toward him through the whole 4 seconds, closing only a little, never rushed. His ARMS are FOLDED across his chest, each hand gripping the opposite forearm, shoulders set. He simply WATCHES the hero on the pitch with a SERIOUS, steady gaze — eyes fixed on him, brow level, jaw firm, mouth closed, unreadable, weighing what he sees; his head stays STILL — no shaking, no nodding, no turning, no shouting, nothing else on him moves except a slow blink. The orange horizon glow behind him. Not at camera.

SOUND — warm-up: natural only — the nasal inhale and sharp mouth exhale of shot 1, breath, boots on grass, birds, the distant town. Training: breath, boots skidding on grass, the dull thud of the fall, a hard breath through the nose, no scream, distant birds, the town waking. NO whistle — no whistle sound anywhere in the scene. No music, no text, no logos, no watermark, no slow motion, no fisheye, no handheld.
```





### Choice — The Tunnel and the Changing Room

What it does: puts two scenes in one prompt. In the tunnel the coach tells him management wants to replace him. In the changing room he cuts off the knee brace.

Attach: @loc_pitch_corridor, @loc_dressingroom, @char_coach, @char_goalkeeper_training2, @char_goalkeeper_changingroom and the blocking sketch @diagram_coach, which goes last.



{"__type":"asset-embed","__kind":"file","__refId":"2116f703-6dbc-41b7-8279-7d9cdf976ab7","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/2116f703-6dbc-41b7-8279-7d9cdf976ab7.webp","__filename":"ref_tunnel_blocking.webp","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



Tip: when placement matters, draw it. A rough sketch with two figures fixes where each man stands and which way he faces. The faces, clothes, light and colour still come from the character and location assets.



{"__type":"asset-embed","__kind":"file","__refId":"cdf1148a-1811-40fd-a6ff-d084c9cd14f1","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/cdf1148a-1811-40fd-a6ff-d084c9cd14f1.mp4","__filename":"goalkeeper_tunnel_sketch.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
Cinematic 12-second sequence in TWO SECTIONS, hard cut between them. SECTION "5 - with coach" (0-6s): one single continuous shot in the players' tunnel, no cuts inside it, tense dramatic atmosphere. HARD CUT. SECTION "6 -
cutting bandage" (6-12s): two shots in the dressing room, written after it. SECTION "5 - with coach" — SHOT 1 (0-6s). TIMELINE: 0-2s the coach speaks; 2-4s the hero removes the hand and speaks his whole line standing still;
4-6s the hero turns and walks away while the camera lands on the coach. Location @loc_pitch_corridor, the narrow tiled players' tunnel under the stand. @diagram_coach — POSITION ASSET ONLY. Use this asset solely to
read where each man is placed, his pose and his facing direction inside @loc_pitch_corridor. Every visual quality of the shot — style, light, colour grade, faces, wardrobe, environment — comes exclusively from
@loc_pitch_corridor and the character sheets; the shot is a fully photoreal live-action frame. WHO IS WHO ON THE ASSET: the YELLOW figure = the coach @char_coach → standing on the LEFT of the pair, further down the
corridor, facing the hero; the BLUE figure = the hero goalkeeper @char_goalkeeper_training2 → standing on the RIGHT of the pair, facing the coach; both framed by the bright exit behind them. FRAMING: both men are seen FROM THE
HIPS UP — the bottom edge of the frame cuts them at the hips; their legs and feet are NOT in frame (the asset shows full figures only to mark position — crop them at the hips). RENDER RULE: place the real, photoreal
@char_coach and @char_goalkeeper_training2 into the real location @loc_pitch_corridor at the positions this asset defines, and take nothing else from it. LOCKS: all style, light and texture come exclusively from
@loc_pitch_corridor and the character sheets; @diagram_coach defines positions only; the yellow and blue on the asset identify who is who on that asset only — wardrobe and grading come from the character and
location assets; both men stay in their asset-locked positions until the hero's scripted exit walk. ATTACHMENT ORDER: @loc_pitch_corridor and the character sheets first, @diagram_coach last. LIGHT: NO artificial
light at all, every strip light in the tunnel is switched OFF, dark fixtures, no glow; the only light is natural daylight from the pitch exit at the far end, and only a little of it reaches the two men, a faint cool wash
grazing the edges of their bodies and faces, so they stand ALMOST IN SILHOUETTE against the bright exit, dark shapes with just enough edge light to read their gestures and the outline of their expressions; the tiled walls dark
with faint glints; very low overall brightness, deep rich shadows, the bright exit the only strong light in the frame. Modern cinema film stock look, cool cyan-blue shadows against the warm daylight at the exit, deep blacks,
restrained highlights, clean and crisp, no halation, no bloom, no lens flare. Wide-angle 20mm rectilinear lens, NOT fisheye. CAMERA PLACEMENT: the camera starts from the location asset position, at the near end of the
corridor looking toward the exit, but placed RIGHT NEXT TO the RIGHT wall, almost touching the tiles, at chest height, and tracks FORWARD along the right wall for the whole shot, the tiled wall sliding past large and close on
the right edge of the frame in strong perspective; the two men stand further down the corridor in the MIDDLE of its width — in the centre of the floor, equally far from both walls, a clear 1.5 metres of empty floor and visible
daylight between the coach's back and the right wall and the same on the other side; the coach faces the camera side, the hero faces him standing close in front of him. NOBODY TOUCHES A WALL: the coach is not against the
tiles, not leaning, no shoulder or back on the wall, he stands free in open space; the camera approaches them along the right wall and sees them against the bright exit beyond, with the tiled right wall passing well to the
right of them. THROUGH THE EXIT, far away in the daylight on the pitch, a handful of footballers in the team's TURQUOISE kit are training — running, passing — tiny and soft in the distance, just a hint of life beyond the
tunnel.

The shot OPENS on a MEDIUM SHOT from this wall-hugging position, side-on to the corridor: the coach @char_coach stands in the centre of the corridor, well away from both walls, empty floor and a clear gap between his back and
the right wall visible, and the hero goalkeeper @char_goalkeeper_training2 stands facing him opposite. THE HERO'S HANDS (mandatory): his LEFT hand is WEARING one goalkeeper glove, and that gloved left hand HOLDS the second
glove — the other glove of the pair dangling from the gloved fist; his RIGHT hand is BARE — no glove on it, bare skin and fingers clearly visible. One glove on the left hand, the other glove held in it, the right hand naked.
The coach has one hand resting on the hero's shoulder and gesticulates with the other hand as he speaks, hesitant, uneasy, searching for words, in a LOW DEEP BASS voice, in Portuguese, trailing off: "A direção quer
substituir-te..." The camera glides forward hugging the right wall at a moderate, noticeably brisker pace, the tiles sliding past close on the right, in a steady push-in toward the two men. The hero listens, then with his BARE
RIGHT hand takes the coach's hand off his shoulder and pushes it away, and, STANDING STILL, feet planted, facing the coach, not moving from his spot, the spare glove still held in his gloved left hand, says calmly and firmly,
standing his ground, steady voice, not shouting, not aggressive, quiet conviction, in Portuguese, putting a clear stressed emphasis on the final word MIM, meaning me: "Nós dois sabemos que a equipa precisa de MIM." STRICT
ORDER OF EVENTS: he speaks the ENTIRE line standing still, face to face with the coach, and does not take a single step while speaking; he finishes the line, holds the coach's eyes for a short beat in silence, and only THEN
turns and WALKS away, at a normal walking pace, not running, down the corridor toward the bright exit and the pitch, out of the frame. He never speaks while walking; the line is completely finished before his first step. The
camera continues its steady push-in at the same pace and arrives at a CLOSE-UP of the coach: he stays where he is, lost, his hand still half raised, staring after the hero, thoughtful and troubled, the look of a man who senses
he is making a mistake, breathing slowly, weighing it. Hold on his face to the end. Neither man ever looks into the camera.

HARD CUT. SECTION "6 - cutting bandage" (6-12s). Photorealistic, real time, no slow motion; clean optics — NO halation, NO bloom, NO lens flare, NO light shafts or beams, NO glowing or white eyes.
ASSETS: @char_goalkeeper_changingroom — face, complete goalkeeper kit AND the grey knit knee sleeve on the RIGHT knee worn OVER the green sock, exactly as on the sheet; 100% match. @loc_dressingroom — the room only: wooden
stalls with hanging jerseys, black leather bench, LED strips under the shelves, ceiling panels, carpet, grade; not a keyframe. No video asset.
LOOK: handheld with living micro-drift, shallow focus, fine grain. Light SOFT and EVEN: warm LED wash from his stall shelf on shoulders, arms and knee; soft diffused ceiling light on the face so both eyes read as normal dark
brown eyes — matte, no glow, no bright reflection filling an eye, no hot spot; panels dim, never blown out. Grade of @loc_dressingroom: teal shadows, warm honey wood, natural skin, deep blacks with detail.
SETUP: PEDRINHO sits on the black leather bench in his stall, the spare jersey behind his left shoulder, UPRIGHT with a STRAIGHT BACK — never hunched; only the head inclines to the knee. Right leg extended, heel on the carpet;
left foot flat. Gloves OFF on the bench by his left hip, bare hands. Knee sleeve on the RIGHT knee only, over the sock. SCISSORS: plain matte stainless bandage scissors, 14 cm blades with blunt rounded tips, two black finger
rings; right hand — thumb in the small ring, index and middle fingers in the large ring, blades pointing DOWN along the OUTER side of the thigh; left thumb and forefinger pinch the top cuff and lift it 2 cm off the skin, the
lower blade in the gap between knit and skin. THE CUT is ONE continuous run down the outer side — the hand travels without stopping, the rings closing three or four times, snip-snip-snip, from the top cuff past the knee to the
bottom cuff in under a second; the sleeve splits open its whole length and falls open; the sock is NOT cut; skin never touched, no blood. No one else in the room, no dialogue, no text.
SHOT 2 (6-9s). 35mm. LOW ANGLE from below the knee: camera on his RIGHT side at shin height, ~60 cm from the knee, tilted UP — the sleeved right knee LARGE and sharp in the lower-right foreground, the scissors and both hands
just above it with blades and rings readable, his upright torso rising behind, face at the upper right inclined to the work, ceiling panels above, bench and stall wood at the left edge; focus on knee and scissors. Operator creeps ~8 cm closer. From frame one the scissors are in position under the pinched cuff.
6-7s a deep nasal inhale, shoulders rising, breath HELD — no exhale in this shot. 7-8s the ONE cutting run on the held breath; the sleeve gapes open, skin showing. Then the scissors hand rests on the thigh and the left
hand peels the split sleeve off the leg and drops it on the carpet by the boot. Eyes on the cut line, then away. Hard cut.
END STATE: sleeve on the carpet; right knee bare, sock intact; scissors in the right hand on the thigh; back straight, face lowered; chest still full, no exhale.
SHOT 3 (9-12s). 50mm, handheld, one even walk. SIDE VIEW from his LEFT at HIS SHOULDER HEIGHT: he sits upright facing frame-RIGHT; the stalls with their hanging jerseys run away behind him on the LEFT of the frame, the room
falls into soft depth on the RIGHT. The camera starts 1.8 m to his left, chest-up framing, and walks toward him ALONG the bench line, staying on his side, one even pace, no stop, ending 0.7 m away in a close head-and-shoulders
side view, the stall dividers and jerseys sliding past soft in the left foreground. 9s head inclined down toward the knee, hands below frame, back straight. 9-10s ONLY the head lifts and turns over his LEFT shoulder
to the lens — the torso stays upright and side-on, hands on his thighs below frame — one blink at the start of the turn; by 10s his eyes are DEAD CENTRE on the lens, level, both eyes locked on the camera, not past it. FACE:
slightly tense and set — a fighter about to step into the ring — jaw firm, brow level and hard, lips slightly PRESSED, mouth closed. 10-11s one LONG, SLOW, DEEP, CONFIDENT breath IN through the NOSE — more than a second of
drawing air in, chest expanding steadily, shoulders rising, nostrils pulling, lungs filling to the top — and with it the CHIN LIFTS a few degrees, head carried high, quiet greatness, not thrown back. 11-12s the breath HELD:
chest fully expanded, shoulders up, nothing let out — NO exhale before the end; nothing on him moves; eyes steady, unblinking, reading the lens as another man's eyes. No smile, no snarl, no head toss. Frame holds.
ACTING (the work is in the eyes and the breath): the decision is already made — nothing on him is broken. The lens is the one man who wrote him off — the coach who replaced him, the doctor who said six weeks, the striker who
stopped looking at the goal. He cuts like cutting the rope that ties him to the bench; then he lets that man come closer, lifts his head, finds both his eyes, breathes in deep and holds it, and simply lets him see he is ready
and that he is the bigger man — checking whether the other man knows it yet. Gaze always engaged, never glassy.
END STATE: eyes straight into the lens, head over the left shoulder and still, chin slightly lifted, chest full on a held inhale, torso upright and side-on, hands unseen; camera at 0.7 m on his left at shoulder height, jersey
wall soft at the left edge.
AUDIO — section 5: dialogue in Portuguese only, the coach's voice deep and bass; echo of the corridor, the hero's unhurried footsteps fading toward the exit, distant pitch sounds. Section 6: quiet dry dressing room — low HVAC
hum, faint fluorescent buzz, the bench creaking once at 6s; a deep inhale at 6-7s then held; 7-8s three or four quick steel snips with a soft knit crunch, close-mic; 8s the sleeve dropping on carpet; at the head
turn one LONG audible nasal inhale (10-11s), then the silence of a held breath — no exhale. No music, no dialogue.
No music, no text, no logos, no watermark.
```





### Resolution — The Match

What it does: shows his comeback in one prompt: the walk-out from the tunnel, the shot, the save, the counterattack and his reaction.

Attach: @char_goalkeeper_match (no knee brace), @char_team_home, @char_team_opponent, @loc_match and @prop_ball. Anything that appears more than once gets its own asset, so the kits and players stay the same in every take. The crowd is already in the stadium asset.

Tip: that's a lot of story for 22 seconds, so write a detailed request. Name every beat in order, from the walk-out to the final smile and raised finger.



### 媒体组：Cut from four takes: walk-out, save, long kick and reaction

媒体：goalkeeper_match_wide.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/cde2c006-6bf3-4a1f-a925-33c8d01fdf56.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：goalkeeper_match_closer.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/1c82c0ba-7b7c-467d-aa9f-46c0e91f7a50.mp4
说明：
PROMPT:
[无内嵌提示词]





```text
SECTION "7 - match". Cinematic 22-second sequence, nine shots, hard cuts, photorealistic, real time, NO slow motion. Modern cinema film stock look, clean optics — NO halation, NO bloom, NO lens flare.
Location @loc_match, the stadium at night under full floodlights, a big match, the stands PACKED with roaring fans in turquoise scarves and shirts, flags, phone lights. LIGHTING: dark and moody — floodlights on but the image
exposed LOW, the pitch a deep muted green, the stands sinking into dark blue shadow with only faces and scarves catching light, black night sky, deep rich blacks, restrained highlights; players lit by hard cool floodlight from
above with strong facial shadows. The hero is @char_goalkeeper_match, number 1, yellow captain's armband on his left arm; the surname on his back is printed in white block capitals and reads EXACTLY "PEDRINHO" —
P-E-D-R-I-N-H-O, eight letters, spelled correctly, above the large 1, the same in every shot where his back is seen. His team @char_team_home: TURQUOISE shirts with BLACK sleeves, turquoise shorts and socks, black boots.
Opponents @char_team_opponent: BURGUNDY-AND-BLACK VERTICAL STRIPES, black shorts, burgundy socks, white boots; their goalkeeper in a SLATE-GREY kit with white trim. Every ball is @prop_ball, the same scuffed white match ball
in every shot. 12mm rectilinear lens (NOT fisheye) unless a lens is named; steadicam and crane, always moving. CAMERA RULE: the hero is NEVER frontal — always three-quarter or side-on — and the camera is NEVER static: every
shot is a push-in, a pull-back or an orbit. ONE attack on our goal only, seen from behind our net; the hero CATCHES it. The hero never looks into the camera.
SHOT 1 (0-2s). Players' tunnel mouth. Low steadicam behind the hero, close on his BACK — the large 1 and "PEDRINHO" fill the frame, the armband on his arm — as he walks out of the dark tunnel into the blazing floodlit stadium.
DEPTH: at the LEFT and RIGHT EDGES of the frame, between camera and hero, the dark out-of-focus silhouettes of two or three other players walking out in the line — shoulders, backs of heads — soft blurred shapes close to the
lens that cover only the edges, never his back, number or name. Stewards in yellow vests at the exit, the stands rising on both sides, fans banging the boards, the roar swelling as he steps into the light.
SHOT 2 (2-4s). Close-up of the hero walking onto the pitch, steadicam at his pace, face in three-quarter: chin up, eyes wide, taking in the huge floodlit stadium, concentrated. Behind him, soft, the two teams walk out in two
lines — his turquoise-and-black teammates behind him on the left, the striped opponents on the right with their grey keeper second in line; fans wild around them.
SHOT 3 (4-8s). 70mm. Camera BEHIND OUR GOAL, INSIDE THE NET: the white mesh fills the frame softly OUT OF FOCUS in the immediate foreground; the hero's BACK — 1 and "PEDRINHO" — LARGE at the right edge in his ready crouch,
knees bent, gloves open, shifting on his toes; beyond the net, sharp, the striped opponents build the attack with THREE quick PASSES before anyone shoots: a striped player on the LEFT edge of the box plays it square to a
second player in the centre, who lays it off to a THIRD arriving on the RIGHT, who slides it back to the central player — left, centre, right, back to centre, turquoise defenders closing and not reaching it, the hero's back
shifting with each pass — and only then the central player STRIKES hard and rising toward our goal, HIGH to the TOP-RIGHT corner, the hero's right, up under the bar. Slow push-in through the net.
SHOT 4 (8-9s). 16mm rectilinear, NOT fisheye. WIDE from a HALF-SIDE angle: camera LOW beside the goal on the hero's RIGHT, a few metres off the post, looking across the goalmouth in three-quarter, the whole goal frame,
six-yard box and packed stand in frame, steadicam pushing in. The hero EXPLODES up and to his RIGHT, full-stretch leap to the top-right corner, arms fully extended, and CATCHES the ball cleanly in BOTH GLOVES under the
crossbar, pulling it into his chest as he comes down — a clean CATCH, NOT a punch, NOT a parry, the ball never leaves his hands. The crowd erupts.
SHOT 5 (9-12s). 24mm at GRASS LEVEL, lens just above the turf, a LIGHT DOLLY to the RIGHT curving around him: he CRASHES down HARD on his right shoulder and hip, the ball clamped in both arms against his chest, sliding, turf
flying; he lies a beat, then lifts his head in half-profile: the face fights the pain — jaw clenched, a hard breath through the nose — but shows MORE CONFIDENCE than pain: eyes steady and hard, chin set, a man who took the hit
and kept the ball.
SHOT 6 (12-14s). The PUNT. Camera LOW at hip height, BEHIND and to the LEFT of the hero — back-left three-quarter, never frontal — steadicam gliding forward with him: he is already on his feet with the ball, takes two,
three quick steps out of his goal with the ball in BOTH HANDS at his chest, then he TOSSES it forward-down and hits a huge full-swing VOLLEY with his RIGHT foot, the leg swinging high through, body arching back — the ball
ROCKETS UP steeply into the floodlit sky, far above the players, a towering long kick toward the opponents' half — HIGH and LOFTED, NOT a low drive; the camera sweeps slightly right past his shoulder and tilts up after the
ball.
SHOT 7 (14-15s). The far half, steadicam tracking alongside: a turquoise forward sprints at full speed looking BACK over his shoulder at the ball dropping from high out of the sky; he outruns the striped defender beside him
and takes the ball on the run in one touch.
SHOT 8 (15-17s). From BEHIND THE OPPONENTS' GOAL, camera low, the net mesh soft in the foreground, the grey-kitted keeper seen from behind in his crouch; the camera TRAVELS LATERALLY from LEFT to RIGHT behind the net for the
whole shot, the mesh sliding across the foreground. The turquoise forward, a striped defender chasing, STRIKES hard and RISING to the TOP corner under the crossbar; the grey keeper LEAPS full stretch, both gloves reaching up —
his fingertips TOUCH the ball, it is almost in his hands — but it SLIPS through his fingers by a hair and drops into the net behind him, the mesh bulging toward the lens; he lands empty-handed. GOAL by the smallest margin. The
stadium erupts.
SHOT 9 (17-22s). The finale. 35mm. Steadicam, ONE continuous move — ORBIT + RISE + PUSH-IN — that ENDS on a HALF-SIDE THREE-QUARTER FROM ABOVE, never on a frontal frame. START: wide full-length from a half-side angle on
his LEFT (we see his left cheek), camera LOW at waist height, floodlight masts and packed stand behind him. MOVE: the camera glides around his FRONT in one unbroken arc toward his RIGHT, passing THROUGH the frontal position
only in motion, never slowing there, and continues until it is about 45 degrees to his RIGHT — half-side on his RIGHT cheek — and STOPS there; while it orbits it RISES from low to well ABOVE his head and PUSHES IN to a MEDIUM
shot framed at the CHEST. FINAL FRAME (about 19s to 22s, held): camera ABOVE him, LOOKING DOWN at his upturned face from the half-side on his RIGHT — nose pointing toward frame-LEFT, right cheek, right ear and right jaw
fully visible, the left side foreshortened; face and shoulders NOT square to the lens; because he looks UP to the lights his whole face is open from above. ACTION: he stands by his post breathing hard, watching the far end;
when he SEES the ball go in — a beat of disbelief, then his legs give and he DROPS TO HIS KNEES where he stands, face turned UP to the night sky and floodlights; his RIGHT arm rises, bent, the gloved hand beside his head with
the INDEX FINGER pointing straight UP — one raised finger, the other hand loose on his thigh. FACE: pure HAPPINESS — a WIDE full smile, teeth showing, cheeks lifted, eyes OPEN and wet, shining, on the edge of tears of joy,
brows lifted, looking up; NOT laughing — mouth not thrown open, no laugh, no shout, no sob, no shaking shoulders — the wide smile held, the open shining eyes, slow deep breaths, a tear may run. Hold on the chest-medium of his
upturned, smiling, tear-bright face seen from above in three-quarter to the end.
SOUND: the roar of a full stadium throughout, chants, drums, the gasp and eruption on the catch and on the goal, boots and ball, breath, whistle. No music, no text other than the names and numbers on the kits, no logos except
those on the kits and on @prop_ball, no watermark, no slow motion.
```



One hero down, two to go. The other two follow the same four beats, so their sections move faster.



## The Dancer: From Ballet Class to the Battle

My second hero is a ballet dancer who wants to do hip-hop, and her family doesn't get it. Her story uses the same four steps as the goalkeeper's: the setup is a match cut and a family dinner, the problem is the locker room, the choice is practice plus an argument with her dad, and the resolution is a dance battle.

Every character sheet, outfit and location named below is in the reference-images download at the top.



### Setup — Match Cut and Dinner

What it does: Opens on a facial match cut from the ballet studio to the bridge, then cuts to a silent dinner where she sits next to her dad and her mom glances at her once.

Attach: her ballet, streetwear and home character sheets, both parents, the earbuds, and three locations: the studio, the bridge and the dining room.

Tell the camera where the shot ends. Name the first frame, the single move and the final framing: start on her empty chair, push in as she sits, and end on her face with her dad's shoulder at the edge. I seat her mother at the other end of the table so the distance between them shows.



### 媒体组：The two takes I kept: the match cut from one, the dinner push-in from the other

媒体：hf_20260918_232842_6fe6e6a4-6b4c-4c06-b7ef-79000012229e.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260918_232842_6fe6e6a4-6b4c-4c06-b7ef-79000012229e.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260925_043230_91058b7e-ab51-4482-9806-30c28681d9d7.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260925_043230_91058b7e-ab51-4482-9806-30c28681d9d7.mp4
说明：
PROMPT:
[无内嵌提示词]





```text
Photorealistic live-action sequence, real time, three shots, hard cuts only. Preserve each character’s identity from the supplied assets.

SHOT 1 — BALLET STUDIO. Use the ballet character and studio assets. Close three-quarter view of her face. She holds still and slowly closes her eyes. The camera makes a very slow backward move.

SHOT 2 — BRIDGE. Hard cut on fully closed eyes. Match her facial scale, head angle, eye position, and placement in the frame. Use the streetwear character, bridge, and white earbud assets. Continue the same slow camera movement. She opens her eyes and exhales. No morphing or dissolve.

SHOT 3 — DINNER. Hard cut to the dining room. Use the three family character sheets and the dining-room asset. Father sits at the far short end of the table. His daughter takes the first chair on his right; her mother sits at the other end of the table. Begin with both parents eating and the daughter’s chair empty. She enters through the white door carrying her plate, sets it down, and sits. Father continues eating without looking up. Mother gives one brief look, then returns to her food.

CAMERA — Begin at seated eye level above the empty near half of the table, aimed at the daughter’s empty chair from the first frame. As she enters, make one continuous straight physical push toward that chair. Keep the camera orientation fixed: do not pan toward the door, track her route, orbit, or zoom. Continue moving closer after she sits. End in a tight medium close-up of her face and shoulders, slightly left of center, with the top of her plate and fork hand visible below. Keep her father’s shoulder and arm softly visible at the right edge. The mother leaves the frame only through cropping as the camera advances. Hold this closer composition at the end.

Quiet, restrained performances; no dialogue. Keep the assets separate between scenes. Earbuds appear only on the bridge. Preserve the dining room’s layout and lighting. No additional people, text, subtitles, or watermarks.
```





### Problem — The Locker Room

What it does: Shows her alone on the locker-room bench after ballet class, reading negative comments under her dance video while the video plays on her phone.

First, generate what plays on the screen: a six-second vertical clip of her dancing on the bridge. Attach it in Cinema Studio as a video asset, next to the phone, her ballet character sheet, the bridge and the locker room.



{"__type":"asset-embed","__kind":"file","__refId":"acb3585d-c841-4b66-9872-9b3decf79082","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260921_205359_acb3585d-c841-4b66-9872-9b3decf79082.mp4","__filename":"hf_20260921_205359_acb3585d-c841-4b66-9872-9b3decf79082.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



In the prompt, give the clip one job: it's the screen content and plays only inside the display. The room, the phone and her face each come from their own asset.



### 媒体组：I built the scene from five takes of the same prompt: the girls leaving, the phone, the comments, her lying down, the wide shot

媒体：hf_20260925_125147_27835b78-278f-4ded-8864-8eec3eec0534.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260925_125147_27835b78-278f-4ded-8864-8eec3eec0534.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260925_135548_b1ebdacf-5a4c-4e37-b8f1-fefb60e32d74.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260925_135548_b1ebdacf-5a4c-4e37-b8f1-fefb60e32d74.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260925_150335_9f70f6d6-cf7d-4ecd-9cae-1ca27515f4e8.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260925_150335_9f70f6d6-cf7d-4ecd-9cae-1ca27515f4e8.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260921_212103_ff85bf6b-6d3e-4430-a3c4-37cc47875bb3.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260921_212103_ff85bf6b-6d3e-4430-a3c4-37cc47875bb3.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260923_193539_dcc3d68a-28f6-419d-90fb-5ee2ad6c7e3d.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260923_193539_dcc3d68a-28f6-419d-90fb-5ee2ad6c7e3d.mp4
说明：
PROMPT:
[无内嵌提示词]





```text
LOCKER ROOM — THE FRIENDS LEAVE, THE PHONE, HER FACE, SHE LIES DOWN, SHE FLOATS INTO THE SUN — 10 SECONDS, SIX SHOTS

CONTENT NOTE
A quiet, non-sensual dramatic scene. The Girl is an adult dancer, dressed throughout exactly as in her asset — her ballet clothes: leotard, tights and wrap skirt, hair tied in a bun. Her clothes never change, never come off and never shift out of place. No sensuality, no suggestive or intimate framing at any point.

ACTIVE ASSETS
<<<image_2>>> = the Girl — face, skin tone, body proportions, her hair tied in a bun and her ballet clothes. 100% identity match at every distance in every shot, including inside the phone video. The asset's background, lighting and pose are not inherited.
<<<image_1>>> = the locker room — geometry, lockers, windows, floor and walls only. NOT a keyframe: camera angle, framing, lighting state and any people in it are not inherited.
<<<image_4>>> = the smartphone — device shape, color, bezels, screen corners only. The screen content is described below.
<<<video_1>>> = the footage that plays on the phone screen — the Girl's posted dance video. Use this clip AS the screen content in Shots 2 and 3, frame-accurate: its framing, motion, location and light are shown on the phone exactly as in the clip, playing continuously. It never appears outside the phone screen.
<<<image_3>>> = the bridge / street location seen ONLY inside <<<video_1>>> — consistency for its geometry and light. Not a location of the scene itself.

STORY (never spoken aloud)
The Girl loves hip-hop dance; her parents forbid it and make her take ballet. After ballet class her classmates leave the locker room laughing. Alone, still in her ballet clothes, she opens the dance video she posted and reads the comments under it. They close her down. She sets the phone down, lies on the bench, curls up, closes her eyes — and, as if the weight finally leaves her, she lifts off the bench and floats, still curled, in the sunlight.

DURATION AND STRUCTURE
EXACTLY 10 seconds, 16:9 full frame. SIX SHOTS, five hard cuts: at 1s, 2s, 3s, 4s and 7s. Hard end at 10s, no fade.

LOCATION — <<<image_1>>>
The locker room exactly as in <<<image_1>>>, with one layout rule: the wooden bench stands FREE in the CENTER of the room, not against the lockers — open floor on both sides of it, the locker rows a good two meters away on either side, the exit door at the far end. High windows along one wall. Where the asset is silent: no signs, stickers, logos or text; no brand marks on anyone or anything.

ATMOSPHERE AND LIGHT — ONE RAY OF SUN, FALLING ON HER SIDE
Late-afternoon sun comes through ONE high window and falls as a single strong, slanting shaft of light across the room — a clean diagonal beam through faint haze, dust motes turning slowly inside it, the wood of the bench and the metal of the lockers where it lands lit warm gold. Everything outside the beam is cool, quiet shadow: the lockers dim blue-grey, the far end of the room almost dark.
THE BEAM FALLS ON HER SIDE OF THE ROOM AND ON HER, IN EVERY SHOT: the window is on her side, so the light lands on the bench where she sits and lies, catching her face and the line of her figure and setting a soft warm rim along her silhouette. She is the brightest thing in every frame, lifted out of the cool shade behind her; the side of her turned away from the window falls into soft shadow. The light on her never changes through the film, in the close shots and in the wide alike.
In the close shots the phone screen adds its cool glow to her face from below, against the warm sun from the side. No added lights, no lens flares beyond the beam's natural bloom, no glow on her figure — nothing glows in the levitation except the sun already in the room.

STYLE
Live-action, photoreal. 35mm film character: visible fine grain, soft halation where the beam hits and around the lit screen, gentle highlight roll-off, lifted milky shadows, natural motion blur, 24 fps, real time — the levitation is slow because her body moves slowly, not because of slow motion. Spherical rectilinear glass, round bokeh. Slow, hushed, felt: every movement unhurried, every cut landing on stillness; nothing is played big. No music score. No logos, watermarks or text anywhere except the phone screen.

COLOR
Cool, muted, low-saturation room — lockers, floor and shadow pulled blue-grey — against the warm gold of the single sunbeam on her. Skin natural and warm; the screen's glow cool white; her ballet clothes keep their asset color, soft, not glossy. The only other saturated element is <<<video_1>>> on the screen — its daylight, sky and street kept as in the clip. Blacks dense but not crushed, highlights soft and unclipped, the beam bright but never blown out.

CAMERA — ALL SHOTS
Lens: 12mm rectilinear ultra-wide, aperture f/1.4 MINIMUM — wide open, never stopped down; shallow focus on her (or on the screen), the room soft but present as shape and depth. The wide-angle look comes from proximity and perspective, NEVER from fisheye: the bench runs away toward the vanishing point, the locker rows and window frames converge, near things read large, verticals at the frame edges lean slightly; straight lines bend only at the extreme edges, the center stays straight, faces stay natural and true to <<<image_2>>>. No zoom.
Handheld-stabilizer character in every shot: a gimbal carried by a still operator — smooth, light continuous micro-movement, faint breathing. Every camera movement in the film eases in and eases out — nothing starts or stops abruptly, no jerks, no snaps, no mid-move corrections. It never orbits. Framing always favors her face, her hands and the room.

SCREEN DESIGN — CLEAN, NO SLOP
Whenever the phone screen is visible it must be rendered cleanly and correctly: a simple, generic short-video app UI with no branding. Straight, even, properly aligned rows; consistent margins and type sizes; one clean sans-serif typeface; every word real, correctly spelled English with correct spacing; no gibberish, no scrambled or melted letters, no doubled or overlapping text, no duplicated rows, no repeated handles or repeated avatars, no random symbols or emoji clutter, no smeared UI edges, no warped icons, no watermarks, no logos, no verified badges, no real accounts. Six DIFFERENT avatar photographs, each a different subject. If a detail cannot be rendered cleanly, leave it out rather than render it malformed.

SHOT 1 — 0–1s — SHORT: ALONG THE SIDE OF THE BENCH, ONTO HER
Camera low, just above the bench seat, positioned just BESIDE the bench — off its axis — gliding forward along the bench toward the Girl, who sits at its far end about 2 meters away; a smooth forward glide of about 80 cm, easing in at the start and easing out at the cut. The bench surface runs as a long diagonal from the near foreground into the frame toward her; open floor and the distant lockers slide past on the far side; she grows quickly in the frame, seen from the front-side in three-quarter, alone on the central bench in her ballet clothes, hair in its bun, the sunbeam falling on her from the window side — her face and the line of her figure warm and bright against the cool dim room. In the background beyond her, toward the exit at the far end: three or four girls from the same ballet class in their own dance clothes, bags on their shoulders, walking away, laughing among themselves, none looking back, moving out through the door. first her hand comes up out of the bag beside her with <<<image_4>>>; then she lifts it and the screen lights her face from below as she looks down at it.
Sound: the friends' laughter and voices receding, a door far away, lockers ticking, her breath.

SHOT 2 — 1–2s — CLOSE ON THE PHONE: THE VIDEO FULL-SCREEN
Hard cut. Close-up of <<<image_4>>> in her hands from over her shoulder, the phone in portrait filling most of the frame, the shadowed room around it, the sun catching the edge of her hand from the window side. The screen is ENTIRELY the video: <<<video_1>>> playing full-screen, edge to edge — the Girl (<<<image_2>>>, her face clearly recognizable) dancing on the bridge of <<<image_3>>> in daylight, the clip's own framing, motion and light, playing continuously. On the right side of the screen a vertical column of THREE small generic icons with counts: a heart, a comment bubble, a share arrow. NOTHING ELSE on the screen — no progress bar, no timeline, no time code, no caption, no username, no sound bar, no other icons, no logos. Her thumb rests at the screen's edge. Camera: slow push of about 3 cm, eased in and out, handheld drift only.
Sound: the video's music, tinny and small from the phone speaker.

SHOT 3 — 2–3s — MACRO: THE COMMENTS, SIX DIFFERENT PEOPLE
Hard cut. Extreme macro of the phone screen, perpendicular to it; the screen fills the whole 16:9 frame edge to edge. The comment sheet is open over <<<video_1>>>, which keeps playing dimmed behind it: a white sheet with rounded top corners, a small "Comments" header with a count, a text field "Add a comment…" at the bottom. Rendered per SCREEN DESIGN — clean, aligned, legible. Six comments by DIFFERENT REAL PEOPLE, each row with its own distinct avatar photograph and its own handle, English, correctly spelled:
1. avatar: a young woman's casual selfie — "lena.moves" — "the background is the best part, as always" — 2h — 48 likes
2. avatar: a man in a cap, outdoors — "d.rico_" — "can we get a version with just the sunset?" — 2h — 31 likes
3. avatar: a sunset landscape — "sunsetchaser99" — "the beat is doing one thing, she's doing another" — 1h — 26 likes
4. avatar: a cat — "mochi.and.me" — "more confidence than skill" — 1h — 19 likes
5. avatar: a woman with glasses, black-and-white — "marta_bl" — "so this is the best take?" — 54m — 12 likes
6. avatar: a dancer mid-move, blurry — "julesonthebeat" — "I would've left this in drafts" — 40m — 9 likes
Focus at f/1.4 on the comment under her thumb, the lines above and below softening. Her thumb slides up once, slowly and smoothly, and the list moves by about two rows with a natural eased scroll; then stops.
Sound: the video's music muffled under the sheet; the tick of her thumb on glass.

SHOT 4 — 3–4s — FRONTAL CLOSE-UP: SHE READS, AND IT HURTS
Hard cut. Frontal close-up of the Girl's face and shoulders, camera at her eye level about 45 cm from her, the glow of <<<video_1>>> on her face from below, the warm sun from the window side rimming her cheek and hair, the room soft behind. She looks down at the phone and reads: her eyes move slowly along the lines and glisten, her face still, thoughtful, a quiet hurt in it — lips barely pressed, one slow blink, her shoulders lowering a little as her breath goes out; no tears, no grimace. Camera holds in place with faint handheld breathing; no travel, no pan. She does not look into the lens. Cut on her face, still reading.
Sound: the video's music small from the speaker; her breath.

SHOT 5 — 4–7s — FROM THE FRONT: SHE SETS THE PHONE DOWN AND LIES INTO A CURL, THE CAMERA FLOWS DOWN AND TURNS WITH HER
Hard cut. Camera in FRONT of her, facing her, at her seated eye level, about 1.0 meter from her face. First frame: she sits on the central bench in her ballet clothes, the phone in her hands lighting her face from below, the sun from the window side on her, head bowed; the bench runs across the frame behind her hands, the locker rows of <<<image_1>>> converge away on both sides, the beam cutting the room with dust in it. At f/1.4 she is sharp, the room soft.
Her action: 4–5s she lowers the phone and sets it screen-up on the bench beside her, its glow now lighting her from the side and below. 5–6s she tips slowly sideways and lies down on the bench on her side, in one soft continuous movement, drawing her knees up toward her chest and folding her arms in — settling into a compact curl on the bench, face toward the camera; her hand finds the phone on the wood and takes it, holding it against her chest, and its screen goes dark. 6–7s she lies still, eyes open and lowered, breathing slowly, the sun lying along the length of her figure. Her bun stays tied; her skirt and leotard settle naturally and stay in place.
Camera movement — ONE SMOOTH, FLOWING, CONTINUOUS MOVE locked to her body, gentle from first frame to last: as her head goes down the camera sinks with it on a soft curve from seated eye level to bench level, keeping her face in the same place in the frame; at the same time it ROLLS with her by about 85 degrees on a long, even arc, so her face stays upright while the world turns — the bench swinging from horizontal to vertical, the locker rows leaning over, the sunbeam sweeping slowly across the frame; and it eases in by about 25 cm, ending about 75 cm from her face. The whole move has a long gentle acceleration at the start and a long gentle deceleration at the end; the roll, the descent and the push blend into a single silky motion with no step, no snap, no pause in the middle, no correction. It begins as she begins, settles to rest with her at 6s, and from 6s to 7s the camera is still except for faint handheld breathing. No pan, no orbit, no zoom.
Sound: a soft tap as the phone is set on the wood; the music turns muffled, then stops as the screen goes dark; the soft sound of her settling onto the bench, fabric against wood.

SHOT 6 — 7–10s — VERY DISTANT WIDE: SHE FLOATS IN THE SUNBEAM IN THE SAME CURL
Hard cut. A very wide shot of the whole room from its far end, camera at about 1.3 meters height on the room's axis, about 6 meters from the bench, pulling back very slowly and continuously by about 40 cm over the shot, eased in and out. The room in full: the long locker rows converging on both sides, the open floor, the free-standing bench small in the center, the far wall and door, the one great slanting shaft of sun coming from the high window on her side and cutting the room to the floor, dust turning in it.
From the FIRST FRAME of this shot she is ALREADY FLOATING: about a meter and a half above the empty bench, in the exact center of the room, inside the sunbeam, in EXACTLY THE SAME POSE she lay down in — a compact curl on her side, knees to chest, arms folded in, head bowed — eyes closed, in her ballet clothes with the skirt hanging softly toward the floor, the switched-off phone held in one hand against her chest. The beam lifts her out of the cool room: she is the brightest thing in the frame, warm gold against blue-grey shade. No rising from the bench in this shot — she is already up.
7–9s she drifts, very slowly and smoothly, a few degrees around her own axis and a few centimeters upward — one continuous, even, silken motion, no jitter, no bobbing, no change of speed, like a body turning in still water — dust turning around her.
9–10s she comes to rest and hangs motionless in the light, small in the vast quiet room, her soft shadow on the empty bench below. Hard end.
Sound: the room's deep quiet, a distant drip, the faint hum of the building, her slow breathing barely there.

PHYSICS
Real weight everywhere except the levitation itself: the bench takes her when she lies down and does not move when she leaves it; the phone rests dark in her hand; her clothes and hair obey gravity — she floats, they hang, and her clothes stay in place. The lying down, the curl and the float are slow, smooth and continuous, with no visible force, no acceleration, no wobble. No wires, no glow, no particles beyond the natural dust in the sun, no distortion of the air, no VFX — a plain, physical, impossible event in an ordinary room.

RULES
1. Exactly six shots, hard cuts at 1s, 2s, 3s, 4s and 7s; hard end at 10s. 16:9.
2. The Girl is <<<image_2>>> at every distance — in her ballet clothes and bun exactly as in the asset, in every frame, in the room and inside the phone video. The room is <<<image_1>>> with the bench free-standing in the center; the device is <<<image_4>>>. The phone screen in Shots 2 and 3 shows <<<video_1>>> exactly; <<<image_3>>> is the location inside that video.
3. <<<video_1>>> appears only on the phone screen — never as the scene's own location or camera.
4. Lens 12mm rectilinear, aperture f/1.4 minimum in every shot, shallow focus; never fisheye, never a distorted face.
5. The sunbeam comes from the window on HER side and falls on her in every shot; she is the brightest element in every frame, rimmed warm against the cool shade. The light never changes through the film.
6. Camera: forward glide beside the bench in 1; push-in in 2; hold in 3; hold in place in 4; in 5 one smooth flowing move — sinking, rolling about 85 degrees and easing in, all locked to her body, with a long ease-in and ease-out and no jerk anywhere — then still; in 6 a very slow eased pull-back. No pans, no orbits, no whips, no zoom.
7. In Shot 6 she is already floating from the first frame, in the same curl, eyes closed, the dark phone in her hand. The float is silky and even — no jitter, no bobbing.
8. The phone screen in Shot 2: the video full-screen plus three icons on the right — heart, comment, share — and nothing else; no progress bar, no timeline, no time code, no captions. In Shot 3: six clean, correctly spelled English comments from six different people with six different avatars, per SCREEN DESIGN. No malformed text or UI anywhere.
9. Light: one sunbeam from one high window plus the phone screen; no ceiling lamps; nothing glows during the levitation except the sun already in the room.
10. No dialogue, no narration, no subtitles, no captions, no text outside the phone.
11. No logos, brand marks or watermarks anywhere.
12. Real time only — no slow motion, no speed ramps. The levitation is slow motion of the body, not of the footage.
13. She never looks directly into the lens; her eyes stay closed from 7s to the end.
14. Non-sensual throughout: her ballet clothes stay exactly as in the asset and in place in every frame; no undressing, no suggestive or intimate framing, no isolated body-part close-ups other than her face. A quiet dramatic scene.

AUDIO
[Music] No score. Only the tinny music of <<<video_1>>> from the phone speaker in Shots 2–5, muffled when the phone is set on the wood at 5s and stopping as its screen goes dark before 6s.
[Sound design] 0–1s the friends' laughter and voices receding toward the door, a door closing far away, lockers ticking, her breath, the small sound of the phone coming out of the bag. 1–3s the video's music small from the speaker, muffled under the comment sheet, the tick of her thumb on glass. 3–4s the music small; her breath. 4–7s a soft tap as the phone is set on the wood; the music muffled and then gone; the soft sound of her settling onto the bench, fabric against wood. 7–10s the deep quiet of the empty room, a distant drip, the faint hum of the building, her slow breathing barely there.
No dialogue, no narration.

HOLD FOR THE FULL TIMELINE
<<<image_2>>> identity at every distance, ballet clothes and bun as in the asset; <<<image_1>>> for the room with the bench free in the center; <<<image_4>>> for the phone; <<<video_1>>> on the screen in Shots 2 and 3; <<<image_3>>> only inside that video.
Six shots: a short low glide along the side of the bench onto her as her classmates leave laughing and she takes out the phone; the phone with <<<video_1>>> full-screen and three icons — heart, comment, share; a clean macro of six comments from six different people; a frontal close-up as she reads and it hurts; from the front, she sets the phone down and lies into a curl while the camera flows down and rolls about 85 degrees with her in one silky eased move; a very distant wide of the whole room with one shaft of sun on her, floating in the center in the same curl, dark phone in hand, eyes closed, drifting smoothly and coming to rest.
Cool muted room against one warm sunbeam falling on her side, dust in the light, the screen's cool glow on her face, warm skin, the video on the screen as the only other saturated color; film grain and halation; real time, slow and hushed.
12mm rectilinear at f/1.4 minimum, natural faces; smooth eased camera moves with handheld breathing; clean screen UI; ballet clothes in place, non-sensual throughout; no logos, no text outside the phone, no dialogue, no slow motion, no VFX glow. Hard end on her floating curled in the sun.
```





### Choice — Practice

What it does: Shows her practicing despite the comments in eight seconds: four shots on the bridge and four in the studio, with a different outfit in each place.

Attach: her streetwear and studio character sheets, the bridge, the studio, the sneakers and the earbuds.

Use the Dance Direction skill, the second skill in the download at the top. It turns real dance videos into named steps, like two side steps, a quarter-turn and a low drop. You ask for specific moves instead of "make her dance", then check each move in the result. Ask for one connected phrase, not walking mixed with dancing, or she may break into a run.



{"__type":"asset-embed","__kind":"file","__refId":"74dd0477-7475-4494-a76e-b670036ab67f","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/74dd0477-7475-4494-a76e-b670036ab67f.mp4","__filename":"dancer_practice.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
ACTIVE INPUTS
<<<image_1>>> = HEROINE OF SCENE 1: exact face, hair, body proportions and outfit, excluding original footwear and ear accessories. Do not inherit expression, pose, background or lighting.
<<<image_5>>> = HEROINE OF SCENE 2: exact face, hair, body proportions and outfit, excluding original footwear and ear accessories. Do not inherit expression, pose, background or lighting.
<<<image_2>>> = LOCATION OF SCENE 1: the bridge / street. Preserve its real geometry, surfaces, objects, palette, time of day and lighting.
<<<image_6>>> = LOCATION OF SCENE 2: the studio. Preserve its real geometry, surfaces, objects, palette, time of day and lighting.
<<<image_4>>> = exact matching footwear worn by both heroines throughout. Preserve silhouette, materials, colors, laces, soles and existing branding.
<<<image_3>>> = two tiny true-wireless in-ear earbuds, naturally fitted, one in each ear of each heroine. Exact asset design and color. No wires, headband, over-ear cups or case.

STRUCTURE
8 seconds, exactly 8 shots, 7 hard cuts. TWO SCENES: Scene 1 — <<<image_1>>> dancing in <<<image_2>>>, 0–4s, four shots. Hard cut at 4s. Scene 2 — <<<image_5>>> dancing in <<<image_6>>>, 4–8s, four shots. Each heroine appears only in her own scene, each location only in its own scene. Exactly one person on screen at any time.

INTENT
One determined hip-hop dancer per scene, already mid-phrase in the first frame of her scene. She dances to win: concentrated eyes, neutral lips, controlled effort. No smile, half-smile, smirk or flirtatious expression. Natural breathing and blinking. She never looks into the camera or touches her face, hair or earbuds. <<<image_4>>> on her feet and <<<image_3>>> in both ears in every frame, the earbuds naturally visible whenever the angle allows.

CHOREOGRAPHY
Classic street-dance vocabulary: grounded bounce, quick weight exchanges, shoulder-led turns, expressive torso angles and broad connected arm sweeps — an original solo phrase for each heroine. Cross-open footwork, a compact quarter-turn, a low lateral drop, a rising torso release. Arms counterbalance the feet; shoulders and ribs lead changes of direction. Internal rhythm about 112 BPM, no audible beat. Athletic energy, generous amplitude, soft knees, every movement flowing into the next. No robotic jerks, head whips, ballet poses, acrobatics or disconnected posing. No partners, extra people, cars or crowds.

CAMERA — FAST PHYSICAL PUSH-IN / PULL-OUT
Eight distinct setups. Within each scene, alternate FAST PUSH IN and FAST PULL OUT. Every shot starts with the camera already moving at speed: most of the approach or retreat within the first second, then controlled braking while still moving until the cut. Strong visible changes of perspective and subject size. Wide setups travel about 0.6–1.2 m, details about 0.2–0.35 m. Fixed focal length within a shot; the camera moves only along the optical axis. No pan, tilt, orbit, sideways tracking, roll, handheld shake or digital zoom. Angles and heights change only through cuts. Hands and feet stay inside full-body frames. Within each scene, match supporting foot, body position and movement phase across cuts; the detail shot shows part of the same continuing choreography.

SCENE 1 — <<<image_1>>> — <<<image_2>>> — 0–4s

0–1s — SHOT 1 — FRONT-RIGHT FULL BODY, 35mm — FAST PUSH IN
Already mid-phrase, she opens her stance and rises from the low groove through a connected chest-to-hip release; arms travel upward on a broad diagonal, softly bent.

1–2s — SHOT 2 — FRONT-LEFT MEDIUM-WIDE, 50mm — FAST PULL OUT
The diagonal reach continues into a torso rebound to the opposite side. Frame head, hips and both hands. Large, deliberate movement, fluid shoulders and elbows.

2–3s — SHOT 3 — LOW REAR THREE-QUARTER FULL BODY, 28mm — FAST PUSH IN
Two compact lateral steps link into a quarter-turn; she drops low and reopens her arms. Approach strongly from knee height. Cut mid-transfer without breaking the phrase.

3–4s — SHOT 4 — DISTANT BIRD'S-EYE EXTREME WIDE, 18mm — FAST VERTICAL PULL OUT
Cut directly to an already high, distant camera looking straight down — the only overhead shot of the film. She occupies about 8–12% of frame height in a broad view of the same bridge / street. Withdraw vertically along the optical axis, no rotation, no tilt, never through structures. The transfer continues into an open step, a broad arm sweep and another grounded rebound; she keeps dancing to the cut, no pose.

SCENE 2 — <<<image_5>>> — <<<image_6>>> — 4–8s

4–5s — SHOT 5 — LOW REAR-RIGHT FOOTWORK DETAIL, 50mm — FAST PULL OUT
Hard cut to the studio. Already mid-phrase, recovering from a low lateral step: the free foot gathers, crosses lightly and begins to open again. Retreat from both <<<image_4>>> — lifted heel, believable traction, no sliding a loaded foot.

5–6s — SHOT 6 — FRONT-RIGHT FULL BODY, 35mm — FAST PUSH IN
She opens her stance and rises from the low groove through a connected chest-to-hip release; arms travel upward on a broad diagonal, softly bent.

6–7s — SHOT 7 — FRONT-LEFT MEDIUM-WIDE, 50mm — FAST PULL OUT
The diagonal reach continues into a torso rebound to the opposite side. Frame head, hips and both hands. Large, deliberate movement, fluid shoulders and elbows.

7–8s — SHOT 8 — LOW REAR THREE-QUARTER FULL BODY, 28mm — FAST PUSH IN
Two compact lateral steps link into a quarter-turn; she drops low and reopens her arms. Approach strongly from knee height. She keeps dancing through the final frame, mid-transfer. No final pose or celebration. Hard end at 8s.

CONTINUITY, IMAGE AND AUDIO
Each scene uses a clear area of its location, within one step of its center; landmarks, lighting and colors preserved across all angles. Add nothing: no equipment, mirrors, haze or decorative lights beyond what the assets show. On rough surfaces, lift the unloaded foot instead of sliding it. Photoreal cinematic sports film, natural skin and fabric, subtle grain, soft highlight roll-off, 24 fps feel, believable motion blur. Normal speed, no slow motion or speed ramps. Preserve the selected aspect ratio. Stable identity and anatomy in each scene; <<<image_4>>> remain fitted, <<<image_3>>> secure; reflections match the dancer exactly.

[Music] None — an external track will be added later. No headphone leakage, no audible counting.
[Ambience] Scene 1: the street. Scene 2: the studio.
[Sound design] Breathing, fabric and articulate sneaker contact.
[Dialogue] None.
No captions, titles, added logos or watermark. Preserve existing asset branding.
```





### Choice — The Argument

What it does: She walks to her room with her dad following. He says two lines, she answers "I'll take care of myself," and only then closes the door.

Attach: her home character sheet, her father and the hallway.

In dialogue, give every line to one person and tie the action to the end of a line. "She closes the door only after finishing her line" keeps the door from cutting her off.



{"__type":"asset-embed","__kind":"file","__refId":"65dd9a9a-529b-4f4c-88b8-ca415a42729c","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/65dd9a9a-529b-4f4c-88b8-ca415a42729c.mp4","__filename":"dancer_family_source.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
Photorealistic live-action scene. Use the supplied home character sheet for the daughter, the father’s home character sheet, and the hallway asset. Preserve their identities, clothing, and the hallway layout. Keep the doorway and the room beyond it consistent across shots.

Begin in the hallway. The daughter walks briskly toward her bedroom, with her father following behind her. The camera moves backward ahead of her at eye level, keeping her in a medium close-up and her father visible behind her.

The father says, “Don’t tie your life to the street.” He follows with, “I want to take care of you.” His delivery is firm and concerned, without shouting. The daughter listens without interrupting.

She turns into her bedroom. The camera follows the turn and settles outside the doorway in a three-quarter view. She leaves the door partly open, looks back at her father through the gap, and says, “I’ll take care of myself.” Her delivery is quiet, even, and deliberate.

She finishes the entire line before closing the door firmly in one movement. The father remains outside. His reaching hand stops and lowers. Nobody speaks after the door closes.

Hard cut inside the bedroom: a short, slow push toward the daughter beside the closed door, her hand still resting against it. Preserve the same door, warm practical lighting, and architecture established in the preceding shot.

Warm practical lighting, restrained performances, natural movement and room sound. No additional dialogue, people, subtitles, or music. No overlapping speakers. No door closing before her reply ends.
```





### Resolution — The Battle

What it does: Resolves her story in three parts: her footwork in the center of the circle, her friends lifting her after the win, and her dad watching from the crowd as a small smile appears.

Attach: the venue, which already brings the crowd, her battle look with the cream sneakers and the C logo, and separate character sheets for the opponent, the judge and her father in his battle outfit.

In a crowded scene, direct the edges as well as the center. Say where every secondary character stays: the opponent outside the far edge of the circle, the judge seated. This keeps the center clear and her feet visible. Give each person and object its own asset slot.



### 媒体组：Two takes of the final prompt: the first low shot comes from take 1, the other two shots from take 2

媒体：hf_20260930_163336_4f7584ba-53cc-483e-94e5-43c1cda62bec.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260930_163336_4f7584ba-53cc-483e-94e5-43c1cda62bec.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260930_163336_50d6850f-d01b-4bfa-8ef6-b449e33c8f23.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260930_163336_50d6850f-d01b-4bfa-8ef6-b449e33c8f23.mp4
说明：
PROMPT:
[无内嵌提示词]



Keep the push-in on her father. His reaction closes the family story, which would otherwise end at the closed bedroom door.



```text
Photorealistic live-action battle sequence, 16:9, real time, hard cuts only. Use separate assets for the dancer, her cream leather sneakers with gum soles, the C emblem, the venue with its audience, the opponent, the judge, and the father in his battle outfit. Preserve each identity and outfit. The father is a separate asset from the logo. Keep the venue’s existing lighting and grade consistent throughout.

DANCE: The heroine performs grounded hip-hop alone in the center: skate steps, a reverse Running Man, low pendulum steps, then a travelling skate combination. Use five shots: a rear-right full-body pullback; a low detail of both sneakers and the C emblem; a low rear-left full-body push; an overhead view of the circle; a low front-left full-body push. Keep her feet visible in full-body shots and the camera outside her footpath. She stays focused and never looks into the lens. The judge sits beside the DJ platform with a notebook. Spectators react individually around the boundary.

REVISED BLOCKING — OPPONENT: During every dance shot, the opponent remains outside the far boundary of the circle, behind the heroine in ground-level views. He never steps into the circle, approaches her, enters the foreground, or obscures her body or feet. He may fold his arms or make a small facial reaction while staying in place. His crew stays beside him; nobody pulls or restrains him. The judge remains seated. Keep the performance area clear.

CELEBRATION: Hard cut after the dance. She has won. Three or four friends approach, crouch, support her under the thighs and back, and lift her together. Follow from inside the crowd with a handheld push and upward tilt. She laughs, steadies herself on a shoulder, then raises her fists. Keep anatomy and support physically coherent. The opponent applauds from the edge; the judge stays near the DJ platform.

FATHER: Hard cut to the father in the audience, wearing his supplied battle outfit. The dancer stays off-screen. Make a slow eye-level push through a real gap between spectators until his face is clearly visible. He stays still while the surrounding crowd celebrates. A small smile appears, followed by a slight nod. No tears, exaggerated gestures, or additional dialogue.

Natural movement, foot contacts, fabric motion, instrumental hip-hop and crowd reactions. No slow motion, speed ramps, morphing, duplicated people, added text, or camera movement through bodies.
```





## The Schoolboy

A quiet kid gets called a nerd. With him, the hard part is text: a word on a note and a name on a jersey both have to come out exactly right. His story is five blocks across the same four beats: school and home, the note, the jersey walk and the tournament.



### Setup — School and Home

What it does: shows two sides of his life, school and home, with one scene each.

Same face and glasses in both, two outfits: the navy hoodie for school (@char_boy_hoodie) and the grey sweatshirt for home (@char_schoolboy_everyday).

Tip: keep him at a three-quarter angle, never frontal. I generated the bedroom from the corner of the room, so the angle is already built into the location. In the classroom, I lock that angle in the prompt instead.



### Block 1 — The Classroom

What it does: opens behind him at the last desk, then cuts to a low three-quarter push-in on him, alone in a silent class.

Attach: image 1 — @char_boy_hoodie; image 2 — @loc_classroom.



{"__type":"asset-embed","__kind":"file","__refId":"c4b66994-b7aa-4822-b0a5-09efeb92bd70","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3BtqdNv4suDVOYLjnoc5pxjeNeO/hf_20261001_164024_c4b66994-b7aa-4822-b0a5-09efeb92bd70.mp4","__filename":"hf_20261001_164024_c4b66994-b7aa-4822-b0a5-09efeb92bd70.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
[IMAGE USAGE — read first]
<<<image_1>>> = CHARACTER SHEET: identity, face, hair and wardrobe of the boy. Use for likeness only.
<<<image_2>>> = LOCATION ASSET: the classroom's architecture, desk style, window wall, materials — and the ONLY source for light direction, window brightness, exposure, shadow tone and color palette. Nothing in this prompt describes light or color; take all of it from this image — including the color and surface of the board, the walls, the desks, the floor and the ceiling. The asset photo looks toward the FRONT of the room. Shot 2 of this video looks the OPPOSITE way — toward the BACK wall of the same room, which is not in the photo and is described below. It is NOT the first frame of the video, NOT a start frame, and the video does NOT open on its composition, camera position or framing. The asset image's viewpoint never appears in the video.

FIRST FRAME OF THE VIDEO: a wide-angle frame on a handheld gimbal — 18mm at f/1.2 — from the back of the classroom, just behind and to the aisle side of the boy's desk, 1.6 m from his shoulder, lens 120 cm above the floor, tilted down 5°, looking toward the FRONT of the room: the whole depth of the room in one frame — the board on the far wall, exactly as in the location asset, left of center and deep in the frame, a teacher writing on it in silence, the ceiling above, rows of students' backs and heads seated in pairs receding toward it, and in the right foreground, large and close, the boy's near shoulder and the back-side of his head, both of his hands resting on the desk top — the left flat beside the notebook, the right holding a pen on the page. This is frame one.

SEQUENCE — "CLASSROOM · THE FRONT OF THE ROOM, THEN THE REVERSE: A LOW-ANGLE WIDE-LENS THREE-QUARTER PUSH-IN" — 2 shots, hard cut, ~8s — 24fps

[SEQUENCE LOCK]
Interior classroom matching the location asset in architecture, materials, light and color — weekday morning, a silent written exercise in progress.
ROOM GEOMETRY LOCK — the room has two ends. THE FRONT END: the wall where the teacher stands with the board — its color, surface, frame and size exactly as in the location asset; every desk faces it; it appears in Shot 1 only. THE BACK END: a plain painted wall with no board of any kind — against it stands a tall cabinet with glass doors and shelves of books, its material and finish matching the furniture in the location asset, a wall clock hangs above head height, a row of coat hooks with two backpacks hanging on them runs along the wall, and in the corner the last window of the window wall meets it. The boy sits at the LAST desk of the window row, in the BACK corner, with his back to this back wall and the last window, facing the front. Shot 2 looks toward the back end; everything the camera sees behind the boy in Shot 2 is this back wall, the cabinet, the clock, the hooks, the last window and the ceiling above them — nothing else.
ONE CLOCK LOCK — there is exactly ONE wall clock in the whole room: the one on the back wall above the boy's head. No clock on the front wall, none on the side walls, none above the board, none above the door, none anywhere else. If the location asset shows a clock anywhere at the front, it is NOT reproduced. One clock, one face, one place.
Two-seat desks in rows, two students per desk, both seated side by side BEHIND the desk on the same side, all facing the same way; the front edge of every desk is clear. The room is 8 meters deep and 6 meters wide; the windows run along one side wall. The seat beside the boy is empty. A full class of about twenty students, 14–15 years old, in ordinary school clothes as in the location asset: most writing, one resting a chin on a fist, one girl twisting a strand of hair around a finger, one boy yawning behind his hand. The teacher, a woman in her forties, writes on the board at the front end, her back half-turned to the class.
SILENCE LOCK — nobody in the room speaks, in any language, at any moment. Every mouth in the room is closed. The teacher writes without talking. No student whispers, laughs or reads aloud. The only sound is the ambient sound of the room.
HANDS LOCK — for as long as the desk is in frame, BOTH of the boy's hands rest on the desk top and are visible. Left hand flat, palm down on the desk beside the open notebook, fingers relaxed and slightly spread, wrist on the desk. Right hand on the notebook holding a plain ballpoint pen loosely between thumb and first two fingers, the tip resting on the page. Both forearms lie on the desk from elbow to wrist. Neither hand ever leaves the desk, drops into his lap or rises to his face.
LENS LOCK — wide-angle rectilinear primes at aperture f/1.2, wide open on both shots, never stopped down. Shot 1: 18mm (FOV 90° horizontal). Shot 2: 16mm (FOV 97° horizontal). Strong wide-angle perspective: deep space, near objects large and far objects small, lines rushing to their vanishing points; straight lines stay straight; volumes stretch toward the extreme edges, so the boy's face never sits near an edge — it stays on the golden-ratio verticals. At f/1.2 a thin plane of focus rides the boy; what lies in front of and behind it falls off into soft focus, while the wide lens keeps the shape of the room readable.
CAMERA LOCK — both shots are a STRAIGHT PUSH-IN on a HANDHELD GIMBAL with a LIGHT SHAKE. The operator walks the camera forward on a handheld 3-axis gimbal in one straight line toward the boy, at one constant height and one constant tilt — no arc, no sideways drift, no rise or drop, no pan or tilt during the move. The gimbal smooths the walk into one even glide; on top of it rides a light handheld shake, so the shot reads as handheld, not as a dolly: a soft float of 1–2 cm and a fine micro-tremor from the operator's hands, the horizon steady within half a degree. No footstep jolts, no bounce, no lurches, no wandering framing, no corrective pans.

SHOT 1 — "THE FRONT OF THE ROOM" (0–3s)
[1 · SCENE] From the back of the room, looking toward the front end. The 18mm takes in the whole depth of the room: the board on the far wall — exactly as in the location asset — left of center and deep in the frame, writing on it, the teacher at its right half writing in silence; the ceiling across the top of frame; between the camera and the far wall, the rows of students' backs and heads bent over notebooks receding toward the board, hands, a raised elbow, the aisle running forward through the middle-left of frame. No clock on this front wall.
[2 · SUBJECT & PERFORMANCE] The boy from <<<image_1>>> in the right foreground, seen from behind and slightly to the side — his near shoulder, the back-side of his head, the line of his cheek, and past his shoulder the desk top with both hands on it: the left flat beside the notebook, the right holding the pen on the page. He sits upright, still, facing the front. At 1s the boy's right thumb rolls the pen a quarter turn and settles it; the left hand stays flat on the desk. At 2s a student two rows ahead turns his head toward the window for a moment and turns back to his notebook without a word; the teacher keeps writing.
[3 · CAMERA] 18mm (FOV 90°), f/1.2 wide open. Straight push-in on a handheld gimbal, held at chest height by a standing operator, lens 120 cm above the floor, tilted down 5° so the desk top and both hands stay in frame. One even glide straight toward his shoulder, 1.6 m → 1.2 m over the 3 seconds at a steady slow speed — height and tilt unchanged, no arc, no sideways drift; his shoulder holds its place in frame while the far wall stays in frame the whole shot, growing slightly. Light handheld shake on top of the glide: a soft float of 1–2 cm and a fine micro-tremor, no footstep jolts, the horizon steady. Asymmetric frame: the boy's shoulder and head large on the right golden-ratio vertical, his hands and desk in the lower right, the teacher and the class deep across the left; Dutch 2°, held constant. Focus at f/1.2 on the boy's shoulder and hands; the class and the far wall fall off soft but readable. End state at 3s: his near shoulder and the back-side of his head a little larger on the right golden-ratio vertical, both hands still on the desk in the lower right, the board and the writing teacher deep in the left of frame.
[4 · OPTICS] Aperture f/1.2, wide open. Light, exposure, color and grade entirely from the location asset <<<image_2>>>.
[5 · AUDIO] Ambient only, no voices: the teacher writing on the board at the front — soft, rhythmic taps and strokes; twenty pens scratching on paper; a page turning; a chair creak; the wall clock ticking; the boy's pen turning once in his fingers within the first second.

HARD CUT

SHOT 2 — "THE REVERSE · LOW-ANGLE WIDE-LENS THREE-QUARTER PUSH-IN FROM THE DIAGONAL" (3–8s)
[THREE-QUARTER LOCK — the most important rule of this shot] This shot is NOT frontal. The camera never stands in front of the boy's face and never looks at him along the line he is looking along. He faces the FRONT of the room; the camera approaches him from his FRONT-LEFT DIAGONAL — from the direction of the neighboring row's desk one row ahead and one row over, on the aisle side — along a line 45° off his facing direction. His nose points toward frame right, at the front wall, 45° away from the lens; his gaze passes well to the right of the camera the entire time. Checks that must hold in every frame: the near eye clearly larger than the far eye; the far eye visible but narrower and close to the bridge of the nose; the near cheek and jaw wider than the far side; the far cheek a thin strip; the tip of the nose inside the outline of the far cheek, never crossing it; the near ear fully visible, the far ear hidden; one shoulder clearly closer to the lens than the other. If both eyes look the same size, or his nose points at the lens, or both ears show, the frame is wrong. The push-in travels exactly along this 45° line from first frame to last, so the three-quarter never drifts toward frontal as the camera closes in.
[1 · SCENE] The REVERSE angle: the camera has turned around from Shot 1 and now stands diagonally ahead of the boy on the aisle side, looking back toward the BACK END of the room where he sits. Behind the boy, at 1–3 meters, the frame sees the back end of the room and nothing else: the plain painted back wall behind his near shoulder with the one wall clock above his head and the row of coat hooks with two backpacks, the tall cabinet with glass doors and books standing against the wall toward the aisle side, and the last window of the window wall behind his far shoulder with the pier between them, and the ceiling above it all — materials, light and color as in the location asset. Around the camera's path: seated classmates in pairs at their desks, heads bent over open notebooks, a pencil case, a backpack hanging off a chair back.
[2 · SUBJECT & PERFORMANCE] The boy, 14–15, seated at the last desk in the window row, torso square to his desk, facing the front of the room — his body does NOT turn toward the camera; the camera is the one standing off on his diagonal. Upright and easy: spine straight, shoulders level and loose. Both forearms on the desk, both hands on the desk top: the left hand flat, palm down beside the open notebook, fingers relaxed; the right hand on the notebook holding the pen loosely, the tip resting on the page, the hand still.
He is calm and attentive, watching the lesson ahead of him. Mouth closed. The gaze is steady and level, aimed straight ahead at the front of the room — well to the right of the camera, never into the lens — not drifting. Face relaxed: lips closed and soft, brows level, jaw loose, forehead smooth. Blink rate slow and even, one blink every 4–5 seconds. The breath is slow, visible only as the collar rising and falling. No tension anywhere in the neck or hands.
Background action, all silent: at 3–4s, as the camera glides past them, the two classmates at the nearest desk on the left edge of frame both lift their heads and look toward the boy at the window for a moment, then bend back to their notebooks. He does not react — his head and eyes stay forward, his face does not change. A page turns somewhere; a girl stretches her neck; a boy scratches his head.
Beats:
3–7s — he sits and watches the lesson while the camera pushes in toward him along the diagonal: first his seated figure and the two hands on the desk read, then the level gaze aimed off to frame right, then the relaxed face in three-quarter, large above the lens. At 4s his right thumb rolls the pen a quarter turn in his fingers and settles it again, the tip never leaving the page; the left hand stays flat on the desk. One slow blink at 5s.
7–8s — the camera arrives close beneath him, still on his diagonal. He is watching the lesson, calm, eyes steady on one point far to the right of the lens. One unhurried breath lifts his chest and collar.
7–8s — at 7s his eyes lower toward the notebook for half a second and come back up, the head barely moving. Then stillness: level gaze forward, lips closed and soft, only the breath.
[3 · CAMERA] 16mm (FOV 97°), f/1.2 wide open, straight lines stay straight.
LOW-ANGLE STRAIGHT PUSH-IN ON A HANDHELD GIMBAL ALONG THE 45° DIAGONAL: the gimbal is carried low — lens 85 cm above the floor, just above the desk tops, 25 cm below the boy's eye line — tilted up 15°, and travels straight toward him along the 45° line from his front-left diagonal at that one height and that one tilt from the first frame of the shot to the last. The gimbal smooths every step into one continuous glide; the light handheld shake rides on top — a soft float of 1–2 cm, a fine high-frequency micro-tremor, the horizon steady within half a degree of its 2° Dutch. No footstep jolts, no bounce, no lurches, no wandering framing, no corrective pans, no arc around him, no tilting to follow him, and above all no drifting toward his front — the operator holds the diagonal.
Seen from below: the lens sits under his eye line, so the underside of his jaw and chin read and the room rises above his head — a low angle, never a worm's-eye view; his eyes always fully readable.
Start (3s): the shot opens already gliding, 2.2 meters from the boy on the 45° diagonal. The 16mm takes in the back end of the room from below: the nearest desk and its two seated students as large, soft foreground on the left edge — their shoulders and the back of one head, seen from below, never crossing in front of the boy; the window wall along the right of frame; the plain back wall with the cabinet, the one clock and the coat hooks rising across the far end; the ceiling across the top of frame; the boy at his desk in the back corner, seen from the desk up, his face in the lower third of the frame, in three-quarter view — face turned 45° from the lens toward frame right, both eyes readable, the near side of the face larger than the far — his face on the left golden-ratio vertical, both hands on his desk, the empty seat beside him, the last window behind his far shoulder.
Move (3–7s): one continuous straight glide toward him along the 45° diagonal, low over the desk tops — 2.2 m → 0.7 m in 4 seconds, a very slow walking pace of about half a meter per second, even through the middle and easing out over the last 0.4 m into a soft, clean stop at 7s, no overshoot. The lens stays at 85 cm and the tilt at 15° up the whole way; the operator holds the diagonal exactly — never swinging in front of him toward a frontal view, never drifting around toward his shoulder. His face holds its place on the left golden-ratio vertical and his angle to the lens holds at 45° — both eyes readable from the first frame to the last, the near side of the face always larger than the far, the nose always pointing toward frame right. Because the lens stays low while it closes in, his face sits higher in the frame the closer the lens gets — from the lower third to just above the middle — and the low angle deepens; this is only the geometry of the low lens closing in: the camera never tilts, and the boy himself stays seated and still. The foreground students loom large and stretched at the left edge and slide out past it by about 4s; the corner of a nearer desk passes huge along the bottom edge and slides out at about 3s.
```





### Block 2 — Home

What it does: shows him bored at his desk until his mom appears in the doorway, and he turns back to his notebook.

Attach: image 1 — @char_schoolboy_everyday; image 2 — @loc_schoolboy_bedroom. The camera is a slow dolly push-in from the window corner, with his mom soft in the background and no dialogue.



{"__type":"asset-embed","__kind":"file","__refId":"3ea0a492-082f-4d17-8162-c395365d3ce7","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3BtqdNv4suDVOYLjnoc5pxjeNeO/hf_20260928_203211_3ea0a492-082f-4d17-8162-c395365d3ce7.mp4","__filename":"hf_20260928_203211_3ea0a492-082f-4d17-8162-c395365d3ce7.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
[IMAGE USAGE — read first]
<<<image_1>>> = CHARACTER SHEET: identity, face, hair AND wardrobe of the boy — reproduce him exactly, dressed exactly as in the asset.
<<<image_2>>> = LOCATION ASSET: his bedroom — the desk pushed against the wall under the big window with the blinds, the monitor standing in front of the window, the PC tower and the black desk lamp on the left end of the desk, the black racing-style chair with the red piping, the bookshelf to the right of the desk, the white louvered closet doors on the right wall, the bed with the plaid blanket, the dark wood floor and the rug. Reproduce it exactly and take light direction, white balance and color palette from this image. NOT a start frame. He sits at this desk FACING THE WINDOW. The room's door is in the wall BEHIND him, opposite the window, out of the asset's frame.
THE CHAIR'S BRANDING: the black racing chair carries ONE brand mark and one only — the word HIGGSCHAIR, embroidered in clean white sans-serif capitals across the top of the headrest, about 12 cm wide, spelled exactly H-I-G-G-S-C-H-A-I-R. No other word, no other logo, no other lettering anywhere on the chair — not on the backrest, not on the wings, not on the seat, not on the base. This is the only text allowed in the entire frame.
THE POSTERS on the wall right of the window are replaced with plain abstract prints — color fields and shapes, NO letters, NO words. The corkboard keeps only photos and blank scraps, no writing.
Nothing in this prompt describes light direction or color — both come from the location asset. On top of it the grade below is applied HARD.
ADDITIONS: on the desk, in front of the keyboard, an open notebook and textbook, a pen. OUTSIDE THE WINDOW — the ordinary view from the asset: green trees, a yard, daylight.

[NO OTHER BRANDS · NO OTHER TEXT LOCK]
Apart from HIGGSCHAIR on the chair's headrest, no logos, no brand names, no lettering, no readable text anywhere in the frame — not on the monitor, the tower, the keyboard, the walls, the clothes, the books. Every other surface is clean of writing.

THE MOTHER — no asset: an East Asian woman around forty, clearly his mother — the same almond eye shape and straight brows as the boy, the same nose bridge, the same oval face and mouth, black hair tied back loosely, a soft plain knit cardigan over a T-shirt. She never enters the room.

[THREE-QUARTER ANGLE LOCK — the most important rule of this shot]
The boy is seen in a THREE-QUARTER FRONT view, 45° — NOT frontal, NOT profile. He faces the window; the camera stands in the LEFT corner by the window, beside the lamp and the PC tower, 45° off the line between his face and the window, so his gaze passes well to the side of the lens and his nose points 45° away from it. Checks that must hold in every frame: both eyes visible, the near eye clearly larger than the far eye; the near cheek and jaw wider than the far side; the far ear hidden behind the head; the tip of the nose inside the outline of the far cheek, never crossing it; his shoulders turned 45° to the lens, one shoulder clearly closer to camera than the other. If both eyes look the same size, the frame is wrong.

[CAMERA MOVEMENT LOCK]
NO HANDHELD. NO SHAKE OF ANY KIND. Dolly track: one perfectly smooth mechanical move — soft ease-in, constant slow glide, soft ease-out. NO tremor, NO judder, NO sway, NO micro-jitter, NO snaps, NO reframing. Horizon locked at the specified Dutch angle. A rail shot.

[GRADE LOCK]
CONTRAST — strong filmic S-curve, well above the asset: blacks crushed to true black with detail only in the top of the shadows — the back of the room, the doorway behind him and the room side of his face go genuinely dark; midtones pulled down and separated; the window's daylight on his face, his hands and the notebook pushed bright and crisp right up to the edge of clipping without crossing it. His face split cleanly into a bright window side and a dark room side with a defined edge between them. Every frame carries real black and real white — no lifted shadows, no milky haze, no flat gray midtones.
SATURATION — rich and full: the asset's palette pushed to a deep saturated version of itself — skin dense and warm, the wood and the plaid blanket printed and solid, the chair's red piping vivid, the green outside the window deep — never pastel, never washed out.

SHOT — "STARING OUT THE WINDOW" — one continuous shot, 5s — 24fps — 28mm (FOV 65° horizontal), rectilinear

[SCENE LOCK]
Afternoon in his room from <<<image_2>>>. The camera stands in the LEFT corner by the window, the window's edge and the blinds just entering the right side of frame, the daylight coming in from the right and lighting the near side of his face. The room opens behind him toward the left of frame: the dark floor, the foot of the bed, and the open door in the back wall beyond his far shoulder, a dim hallway through it.
SILENCE — nobody speaks, in any language; his lips move without a sound, hers stay closed.

[1 · SCENE]
Three-quarter front on the boy from the window corner: the desk's near edge running diagonally across the lower frame with the notebook and pen, the monitor's dark side edge soft at the far right, the daylight from the right raking across his face and hands; the black chair's tall backrest rising behind his shoulders with HIGGSCHAIR readable on the headrest above his head; behind that, the room falling into deep shadow and the open doorway on the left third of the background, small, the hallway beyond nearly black.

[2 · SUBJECT & PERFORMANCE]
<<<image_1>>>, 14–15, bored. Chin in his left palm, elbow on the desk, the pen idle in his right hand, body slumped 15° in the chair, his whole body turned toward the window — 45° away from the camera.
0–3s — he stares out the window, off to the right of frame, well past the lens, at nothing: eyes unfocused, drifting a few degrees at a time as if following something small outside, lips moving in a silent idle count; at 2s a long bored exhale through the nose lifts his shoulders and drops them. He never looks at the camera.
3–4s — in the doorway behind him his mother steps into view from the hallway and stops: a shoulder against the door frame, arms folded, head tilted two degrees, face level and patient, lips closed, eyes on him. She says nothing.
4–5s — he feels it: his eyes come into focus, his head turns over his far shoulder toward the door, away from camera; half a second of eye contact, no startle; he turns back toward the desk, straightens up, the hand comes off his chin, both forearms settle on the desk, his eyes drop to the notebook and the pen starts moving in short strokes — his face now angled down at the page, still three-quarter to the lens. She stays in the doorway, watching, to the cut.

[3 · CAMERA]
DOLLY PUSH-IN on rails — one continuous glide toward him for the full 5 seconds along the 45° line: from 1.6 m to 1.0 m from his face, ease-in over the first half second, constant slow speed, ease-out over the last half second; the frame tightening from a medium shot (the top of the headrest to his hips, desk edge at the bottom) to a medium close-up (headrest top to his chest). The 45° angle is held for the whole move — the dolly never swings around toward his front. Zero shake. Horizon locked.
Lens at his seated eye height, 110 cm, level.
Frame, asymmetric throughout: he on the right golden-ratio vertical, facing out of frame to the right toward the window; the doorway with his mother on the left third of the background in deep shadow; the dark room between them. Dutch 2°, held constant.
Focus on his near eye the whole shot; his mother in the doorway readable but soft, never sharp.

[4 · OPTICS · LIGHT · GRADE]
Light direction, white balance and color palette from the location asset; contrast and saturation as locked above.
STRONG anamorphic lens character: horizontal squeeze and compression, oval elliptical bokeh, horizontally stretched highlights, curved barrel edge distortion, chromatic aberration toward the edges. NO lens flares, NO light streaks, NO floating bokeh circles. 2.39:1.
24fps output.

[5 · AUDIO]
NO MUSIC. SFX ONLY — diegetic sound and live audio throughout. No score, no soundtrack, no background music of any kind.
NO DIALOGUE, NO SPEECH, NO VOICES — in any language. Ambient sound only.
Afternoon room tone: a wall clock ticking, the PC tower's fan idling, faint birds, a car passing beyond the window. 0–3s: his slow breathing, the long exhale at 2s. 3s: soft slippers in the hallway, stopping; a faint rustle of her cardigan against the door frame. 4–5s: the chair creaking as he turns and straightens, forearms settling on the desk, the pen beginning to scratch in short strokes to the cut.
```





### Problem — The NERD Note

What it does: creates the note as its own prop asset, so the word NERD reads exactly right in every shot.

Tip: text is where video models slip. Always start a written word from an image asset, never from a description inside the video prompt. It's only an image, so I run eight in one batch and keep the cleanest one.



{"__type":"asset-embed","__kind":"file","__refId":"8da93c44-d92b-4d8c-a4f1-7bc449c73aaf","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260930_172146_8da93c44-d92b-4d8c-a4f1-7bc449c73aaf.png","__filename":"hf_20260930_172146_8da93c44-d92b-4d8c-a4f1-7bc449c73aaf.png","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
Photorealistic still — a PHOTOGRAPH of a real crumpled handwritten note against a PURE BLACK background, 4:3 — an isolated asset for compositing.

BACKGROUND

Solid, uniform, pure black (#000000) from edge to edge. Nothing else in the frame: no surface, no wall, no locker, no texture, no gradient, no vignette, no reflections, no shadow falling on the background. Only the sheet and its two tape strips exist.

THE SHEET

One sheet of lined notebook paper, landscape orientation, torn from a spiral notebook: the ragged torn perforation holes along its LEFT edge, thin pale blue ruled lines, no other print, no red margin line. The sheet has been crumpled into a ball and flattened out again — a fine web of creases and soft folds across the whole surface, a few sharper fold lines catching the light, the corners slightly curled, one lower corner dog-eared, faint pencil ghost marks and grey finger smudges here and there. Off-white paper with visible fiber texture. It fills about 80% of the frame width, centered, seen exactly frontally, flat, no perspective tilt.

THE TAPE

Exactly TWO strips of beige masking tape: one across the TOP edge of the sheet, centered, one across the BOTTOM edge, centered — each about a third of the sheet's width, matte, slightly wrinkled, edges torn by hand, a little translucent so the paper shows faintly through them, each set at a slightly different small angle. No tape on the corners, no tape on the sides.

THE HANDWRITING AND THE DRAWING — A REAL BULLY WROTE THIS WITH A REAL MARKER

This is not lettering and not an illustration. It is the actual trace of a black chisel-tip permanent marker pressed onto real paper by a teenager's hand, fast, careless and mean — a note made to humiliate a classmate. Every stroke shows it:

— THE WORD: NERD in big rough capitals across the upper half of the sheet. The letters are NOT identical or symmetrical: the N taller and heavier than the E, the R leaning, the D's bowl lopsided; the baseline drifts slightly upward to the right; the spacing uneven. Each letter was gone over two or three times: overlapping, not-quite-aligned strokes with doubled edges, small gaps where a pass missed, darker zones where passes stack. Pressure changes along every stroke — thick where the chisel tip was flat, thin where it turned on its edge; small pools of ink where the marker touched down and lifted; a hand-wobble in every long line. The ink dense matte black, bleeding a hair into the paper fibers; in places the marker running dry, leaving streaky half-transparent strokes; one or two grey finger smears across ink that was not yet dry. The word is underlined with ONE fast, rough, curved swoosh that starts thick, thins out, wobbles and overshoots.

— THE MOCKING CARICATURE, below the word, filling the lower half of the sheet: a crude, cruel cartoon of the boy, drawn in seconds — a big lumpy head with messy scribbled hair; HUGE round glasses, far too big for the face, one lens with a crack scratched into it and a little blob of tape drawn on the bridge; crossed, googly eyes; a tiny nose; a mouth of big crooked buck teeth sticking out; a few dots for pimples; two fat teardrops flying off the face; a stick-figure body far too small for the head, a rumpled collared shirt, skinny stick arms clutching a game controller; oversized clown feet. A rough arrow drawn from the word NERD down to the figure's head. Beside the caricature, a laughing face with its tongue out and squeezed-shut eyes, and next to it, small and scribbled, the letters HA HA HA in the same marker, sloppy and uneven. Everything in the drawing is lopsided, wobbly and overworked — lines drawn twice, a corrected line left uncorrected, ink pooling at the corners — exactly how a bully doodles in a hurry between classes.

— Immediately to the right of the D, a small circle face drawn in one careless pass: a wobbly circle that does not quite close, angry slanted brows, two dot eyes, a wide jagged grin full of pointed teeth.

Nothing else is written — no other words or symbols; the only lettering on the sheet is NERD and the small HA HA HA. The whole thing reads instantly as real: a real note, really drawn by a real hand, photographed.

LIGHT

Soft, even, neutral white light from the front, slightly from above — like a copy stand: the whole sheet evenly lit, the creases showing as gentle light-and-shadow relief, no hot spots, no glare on the ink, no colored cast, no shadow cast onto the black background. Clean edges between paper and black so the sheet can be cut out.

CAMERA

50mm macro-capable lens, camera square to the sheet, sharp focus across the whole sheet — every crease, fiber, perforation hole, tape wrinkle and marker stroke crisp, the ink bleed and the dry streaks clearly visible. Neutral color, natural contrast, very fine grain. A photograph, not an illustration.

NEGATIVE

No typed or printed letters, no clean vector shapes, no perfectly smooth or uniform lines, no symmetrical letters, no polished cartoon style, no digital-looking ink, no extra words beyond NERD and HA HA HA, no misspelling. No hands, no people, no wall, no locker, no table, no shadow on the background, no glow, no reflections, no logos, no watermark.
```





### Block 3 — The Locker

What it does: walks him up to his locker, then cuts to a close-up of the note as his hand reaches for it.

Attach: image 1 — @loc_school_hallway; image 2 — @char_boy_hoodie; image 3 — @prop_note_nerd.

Tip: keep the note visible on the locker during the approach, so the close-up lands. No reaction face: his eyes find the note mid-step, and his walk slows to a stop.



{"__type":"asset-embed","__kind":"file","__refId":"bf87e0b3-137d-4642-a599-9a50e9834bb9","__mediaKind":null,"__url":"https://d8j0ntlcm91z4.cloudfront.net/user_3I2eozELkLBFqfyhRHmIVMUq6xb/hf_20260930_195939_bf87e0b3-137d-4642-a599-9a50e9834bb9.mp4","__filename":"hf_20260930_195939_bf87e0b3-137d-4642-a599-9a50e9834bb9.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}





```text
[IMAGE USAGE — read first]
<<<image_2>>> = CHARACTER REFERENCE: identity, face, hair AND wardrobe of the boy at school — reproduce him exactly, dressed exactly as in the reference. Nothing in this prompt describes his clothes.
<<<image_1>>> = LOCATION REFERENCE: the school hallway with the lockers — reproduce its architecture, lockers, floor, walls, ceiling, materials exactly, and take light direction, white balance and color palette from this image. NOT a start frame.
<<<image_3>>> = PROP REFERENCE: the note — one torn sheet of lined notebook paper with the word NERD in black marker and a mean little caricature of him underneath, stuck to a locker door with two strips of masking tape, one at the top and one at the bottom. Reproduce this exact sheet — its crumples, its handwriting, its drawing, its tape — one to one. It is the ONLY readable text in the sequence.
Nothing in this prompt describes light direction or color — both come from the location reference. On top of it the grade lock below is applied HARD.
OTHER STUDENTS in the hallway wear ordinary mixed everyday clothes — a gray hoodie, a green T-shirt, a denim jacket, a black sweatshirt, a striped long-sleeve. None of them is dressed like him. No brands, no logos, no readable text on anyone or anywhere except the note.

[PERFORMANCE LOCK — no acting]
He is unbothered. Gaze slightly lowered, chin down about 10°, shoulders loose, face neutral — jaw relaxed, mouth closed, brows level. When he sees the note there is no frozen beat and no "reaction face": his eyes land on it mid-step, his walk slows to a stop as a body does when it reads something, the jaw sets a millimeter, and that's all. No widened eyes, no sigh, no head shake, no looking around. He never looks at the camera.

[CAMERA MOVEMENT LOCK — every shot]
LIGHT HANDHELD over a smooth push-in: each shot is a slow continuous push-in toward its subject with a soft ease-in and ease-out, and on top of it only the faintest live-operator feel — a fine tremor under 0.5 cm, a breathing sway of about 1 cm, the horizon drifting within ±1°. NO footstep judder, NO snaps, NO visible reframing, NO speed changes.

[FRAMING LOCK]
NO SYMMETRICAL FRAMES — the subject off center on a golden-ratio vertical, the camera off the corridor's axis, one side of the frame heavier than the other. Rectilinear, straight lines straight, no fisheye.

[GRADE LOCK — every shot, non-negotiable]
A BOLD, PUNCHY, HIGH-CONTRAST, COLOR-RICH IMAGE — far above the reference in both contrast and saturation.
CONTRAST — a hard filmic S-curve: blacks crushed to TRUE BLACK with detail only in the top of the shadows — the far end of the corridor, the gaps and seams between lockers, the underside of the ceiling and the dark side of his face fall to solid black; midtones pulled down and clearly separated; the light on his face, on the locker fronts and on the white paper pushed bright and crisp right up to the edge of clipping without crossing it. His face split into a bright side and a black side with a clean hard edge between them. Every frame carries real black and real white — no lifted shadows, no milky haze, no flat gray midtones, no low-contrast "log" look, no soft faded film emulation.
SATURATION — rich, dense, well above natural: every hue in the location reference pushed to its deepest saturated version — the lockers' paint thick and vivid, the floor's color solid, the students' clothes printed in strong color, skin warm and dense, the black marker on the note pure black on pure white. Colors look printed, not filtered — never pastel, never washed out, never desaturated, never gray-green, never muted.

[AUDIO LOCK — every shot]
NO MUSIC. SFX ONLY — diegetic sound and live audio throughout. No score, no soundtrack, no background music of any kind.
NO DIALOGUE. NO SPEECH. NO VOICES, NO WHISPERS, NO LAUGHTER — in any language. The hallway crowd is a wordless wash of footsteps and locker doors only.

SEQUENCE — "THE NOTE" — 2 shots, 4s — 24fps — 2.39:1

SHOT 1 — 0:00–0:02.5 — frontal, the approach — 24mm (FOV 75° horizontal)
[1 · SCENE] <<<image_1>>> between classes. His locker is in the row along one wall; on its door, at chest height, the note from <<<image_3>>>, small at this distance but its white paper and black marker readable. Other students pass behind and beside him in the wardrobe listed, none of them looking at him; a couple of lockers clang down the row. The corridor behind him falls off into black.
[2 · SUBJECT & PERFORMANCE] <<<image_2>>>, backpack on one shoulder, walking toward his locker — and toward the camera — at an ordinary pace, gaze slightly lowered. At 1.2s, two steps from the locker, his eyes land on the note without his head moving; his pace eases and he stops at 1.8s in front of the door, half a step closer than he needs to be, the jaw setting a millimeter. At 2.3s his eyes are still on it. Cut.
[3 · CAMERA] FRONTAL — the camera directly in front of him, facing him as he walks toward it, placed just past his locker so the locker door with the note is in frame at the left edge and he is on the right golden-ratio vertical; slight high angle, lens at 185 cm tilted down 10°, framing from above his head to his belly. Push-in from 3.0 m to 2.0 m with the light handheld feel as locked — as he walks toward the lens and the lens creeps toward him, the frame tightens quickly from medium to a tight medium. Dutch 2°. Focus on his eyes; the note readable but soft at the frame's edge.
[4 · LIGHT · GRADE] Light direction and palette from the location reference; then the grade lock in full — his face and the locker fronts bright and dense, the corridor's depth solid black.
[5 · AUDIO] Hallway ambience: many footsteps on hard floor, a locker door slamming down the row, a backpack zipper, his own steps slowing and stopping at 1.8s, his even breathing.

HARD CUT

SHOT 2 — 0:02.5–0:04 — the note — 36mm (FOV 55° horizontal)
[1 · SCENE] CLOSE-UP of the note on the locker door — <<<image_3>>> filling most of the frame: the torn, crumpled sheet, the black marker NERD, the caricature, the two strips of masking tape at its top and bottom, the painted metal of the locker door around it with its small dents and scratches, its color deep and saturated against the paper. The edge of his shoulder and the strap of his backpack soft at the right edge of frame.
[2 · SUBJECT & PERFORMANCE] The paper is still except for one corner that lifts a few millimeters in the draft of passing students and settles. At 3.6s his hand enters from the right, fingers reaching for the top tape strip — cut before they touch it.
[3 · CAMERA] Push-in from 0.6 m to 0.4 m on the note, lens at the note's height, 130 cm, level, with the light handheld feel as locked. The note on the left golden-ratio vertical, the locker's metal and his shoulder on the right. Dutch 3°. Focus on the marker letters.
[4 · LIGHT · GRADE] Light direction and palette from the location reference; then the grade lock in full — the white paper the brightest thing in frame, pure black marker on it, the locker around it dense and dark, the crumples carrying hard little shadows.
[5 · AUDIO] The hallway noise softer and further away; the paper corner lifting and settling with a faint crackle; the rustle of his sleeve as the hand comes in.
```





### Extra Scene — The Gaming Room

What it does: a 30-second training session in a dark computer club, where he drills one move until it's perfect. This scene isn't covered in the video breakdown.

Attach: @loc_lan_room and @char_boy_hoodie; the prompt calls them by name. The game never appears on a screen: the camera stays on the monitors' side, so the game shows up only as light on his face and a reflection in his eyes. Nobody watches him; it's only him and his hands.



```text
ONE LOCATION · ONE TIME — LOCK. The entire 30 seconds happen in ONE room: the computer club of @loc_lan_room. No other location ever appears. One continuous moment in time: the same light state in every shot, exactly as in @loc_lan_room — a dark, windowless room, no daylight, no windows, no lamps; the monitors are the only light and they light everything, the walls and ceiling falling off into darkness. The time of day never changes, the light never changes, the room never changes. Every cut is a new angle inside this same room at this same moment.

THE GAME IS NEVER SHOWN AS A SCREEN. The camera is always on the MONITORS' SIDE of the desks, looking back at him: the dark backs of the monitors may sit in the foreground, soft, but no screen surface, no interface, no game image ever appears. The game exists only in two ways: as the COLOR and steadiness of the light his monitor throws onto his face, hands and keyboard — a cool blue-white glow, steady, brightening one step for a fraction of a second on every shot he fires — and as the REFLECTION of the screen in his EYES on the eye close-ups: the whole glowing rectangle of the monitor curved across each iris and the wet surface of the eye, with light and shapes MOVING inside it — the reflection slides when he turns, flashes white for two frames when he fires, settles to a steady glow between fights. The reflection reads as a living screen in his eyes, never as readable text or interface; it is the only place the game is ever visible. Nothing else in this prompt describes the game.

ONLY HIM. This is a sequence about one boy playing. Nobody reacts to him: no coach, no watchers, no one looking over, no exchanged glances, no nods, no applause. The other players in the room are background — heads down in their own headsets, their own light on their faces, never turning toward him, never looking up. The camera never cuts to another person's face. Every shot is him, his hands, his eyes, or the room with him in it.

LENS — 36mm-equivalent on EVERY shot, FOV 55° horizontal, rectilinear, straight lines straight. Inserts on hands and eyes are the same lens brought close — 25–40 cm from the subject — with the background falling away soft.

HANDHELD, NO STABILIZER, IN EVERY SHOT — the camera is in an operator's hands the whole time: a continuous fine tremor visible in every frame, breathing sway of 1–2 cm while standing, footstep judder of 2–3 cm whenever the operator moves, the horizon rolling ±2° and never sitting level, small visible reframing corrections when the subject drifts. On the close inserts the tremor is magnified: the frame breathes on a fingertip, a knuckle, a lash. Nothing is ever smooth or locked off.

NO SYMMETRICAL FRAMES. Every frame off-center: the subject on a golden-ratio vertical or intersection, one side heavier than the other, the hands never centered on the desk.

EVERY SHOT IS A PUSH-IN — AND THE PUSH-INS ARE FAST. The camera LUNGES toward its subject: a quick step or a hard lean that covers most of its distance in the first half of the shot and brakes hard, the frame overshooting a centimeter and settling. Never a pull-back, never static, never a slow glide — the camera moves the way he moves: fast in, dead stop.

DYNAMIC CUTTING. 19 shots in 30 seconds — most shots 1–2 s, the inserts the shortest. EVERY CUT IS A NEW ANGLE AND A NEW SIZE: wide → mouse → face → eyes → keys → across the table → hands from above — never two consecutive shots from the same side of the room, the same height or the same size. The rhythm is: wide shot, insert, face, insert, insert, wide — the eyes, the keys and the mouse come back again and again, each time from a new angle. Only two shots are long: the eye hold before the big shot and the face after it.

[IMAGE USAGE — read first]
@char_boy_hoodie = CHARACTER SHEET: identity, face, hair AND WARDROBE of the boy — and ONLY the boy. Reproduce him exactly in every shot, dressed exactly as in the asset — the navy hoodie from the character sheet; do not change his clothes. Nobody else in the sequence wears his clothes or resembles him. The only addition: a black over-ear gaming headset.
@loc_lan_room = THE ONLY LOCATION ASSET: the computer club — a small dark windowless room, low ceiling, bare gray walls, a dark door in the far wall; two long rows of black desks facing each other down the middle, five PC stations per row, black monitors, keyboards, mice on large dark mousepads, black gaming chairs. Reproduce its architecture, furniture and materials exactly, and take light direction, white balance, exposure and color palette from this image for every shot: the monitors are the light, the walls and ceiling fall off dark. NOT a start frame. The room is empty in the asset — the people in it are described below.
Nothing in this prompt describes light direction or color — both come from @loc_lan_room. The only thing added on top is contrast (see optics lock). The desks hold only what is in the asset: monitors, keyboards, mice, mousepads, cables — no props, no keychains, no bottles, no phones.

THE CLUB — locked: the room of @loc_lan_room, a TRAINING SESSION, not a tournament. Four other players at stations along his row and across the table, each in his own practice, headsets on, heads down, never looking at him. Nobody stands, nobody watches, no coach. A working room.

[BACKGROUND CAST LOCK — background only, never in close-up, never reacting]
To his RIGHT — a white American boy, 16, short blond hair, a black zip hoodie over a white T-shirt. To his LEFT — an East Asian boy, 15, straight black hair pushed back by his headset, a plain grey sweatshirt. ACROSS the table — a Black American boy, 17, short twists, a dark green bomber jacket. ACROSS, one seat over — a Latina girl, 16, dark high ponytail, a red plaid flannel shirt open over a white tee. Four people besides the hero, no two dressed alike, nobody dressed like the boy, nobody resembling him; the same four people in every shot where they appear; each stays in his own light, eyes on his own screen, for all 30 seconds.

SEQUENCE — "NERD · TRAINING" — 19 shots, 30s — 24fps — one location, the computer club: a kid who is very, very good, drilling one move until it is perfect — hold the corner, counter-strafe, one flick, one shot — sharp, every time

[SEQUENCE LOCK]
@char_boy_hoodie, 14–15. Dressed exactly as in the character sheet, headset on. He sits at the station second from the near end of his row: right hand on the mouse, left on the keyboard, forearms on the desk, torso leaning 10° forward, eyes on the monitor 60 cm away; the monitor's cool blue-white light is on him in every shot; the monitor itself is never shown.
HE PLAYS SHARP — cool, but every movement is a strike. Nothing drifts: the hands SNAP from one position to the next and stop dead, like a drum hit — mouse flicks of 4–8 cm that finish in two frames, keys HIT not pressed, the fingers bouncing off them. The head jerks a centimeter toward each new target and freezes. The torso rocks — a hard lean into the screen on the fight, a quick drop back against the chair after the kill, the chair creaking under it. Between rounds the gestures are big and fast and sure: the right hand whips off the mouse, shakes out once in the air and slaps back down into the grip; the headset cup gets knocked half a centimeter with one hard knuckle; the shoulders roll once, hard, and drop. The feet stay planted — all the energy is above the desk. No grimace, no anger — he never misses, so there is nothing to be angry about. This is intensity, not frustration: the look of someone who hits every shot and knows it.
HIS FACE IS LEGIBLE — every emotion readable in quick, real muscle changes, never posed: FOCUS = the eyes narrow a millimeter, the brows draw down a hair, the lips close and press, the jaw sets, the head drops a centimeter toward the screen. A KILL = a quick one-sided smirk snapping the mouth up on the near side, a sharp exhale through the nose that jolts the chest, one eyebrow flicking up and down; sometimes the tongue punching into the cheek for a second; sometimes a sharp single nod. CONFIDENCE between rounds = the face loosens all at once, the lips part, the eyes soften, a quick tilt of the head, a nod to himself. ANTICIPATION before the big one = the lips press flat, the nostrils widen on a breath, the eyes stop moving, the whole body stops. THE LANDING = the head snaps back, the eyes close for a second, the mouth opens on a long exhale, then a real smile — brief, to himself, teeth not showing — that fades in two seconds into calm. He is enjoying this, and it shows — to nobody but himself.
Face still ONLY in the two locked moments — the eye hold (shot 14) and the flick (shot 15) — where everything stops dead before the strike.
THE ENDING IS NOT A CELEBRATION. No fists, no shout. A hard shove back from the desk, the brief smile to himself, the long exhale — then the chair pulled back in with one sharp pull, the mouse slapped to center, the hands landing in the starting position — the next repetition already beginning as the sequence ends. Work, done well, and he knows it.
HANDS: five fingers on every hand, anatomically correct; the right hand in a claw grip on the mouse — index and middle fingers on the two buttons, thumb on the side, wrist floating a centimeter above the pad; the left hand on the keyboard with the index, middle and ring fingers on three adjacent keys, the thumb resting on the spacebar.
Dutch angle 2–4° on every shot. Cuts are hard cuts.

[OPTICS LOCK — every shot]
Light direction, white balance, exposure and color palette: from @loc_lan_room, identical in every shot; the screen light cool blue-white.
CONTRAST — hard and contrasty: rich dense blacks, deep clean shadows, midtones held back, highlights bright and crisp but never clipping; the monitor's glow on his face and hands the brightest thing in the room, his face lit from one side only by the steady light of his screen; real blacks in every frame.
STRONG anamorphic lens character: horizontal squeeze and compression, oval elliptical bokeh, horizontally stretched highlights, curved barrel edge distortion, chromatic aberration toward the edges. NO lens flares, NO light streaks, NO floating bokeh circles. 2.39:1.
24fps output.

[AUDIO LOCK]
NO MUSIC. SFX ONLY — diegetic sound and live audio throughout. No score, no soundtrack, no background music of any kind.
NO DIALOGUE, NO SPEECH, NO COMMENTARY — in any language; nobody in the room speaks. The room: four other keyboards and mice far and soft, chairs creaking, PC fans, tiny game sound leaking from headsets — unidentifiable, small. His keys and mouse are the loudest things in the room — hard, percussive. No outside sound — the room is sealed.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 1 — THE ROOM · FAR END, HIGH — 0–2s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] The computer club of @loc_lan_room from the far end, the camera on the monitors' side so every monitor shows its dark back: two rows of PC stations facing each other, five players in headsets lit from the front by their screens, heads down. He is at the station second from the near end, headset on, leaning hard into his light — the only one moving fast.
[2 · SUBJECT] Leaning into the screen, the FOCUS face, hands striking in short fast bursts. At 1s his head JERKS left a centimeter and freezes; at 1s the right hand whips off the mouse, shakes out once in the air and slaps back down; at 2s the torso rocks back against the chair and straight forward again. The others don't move except for their hands.
[3 · CAMERA] 36mm. Handheld from the far end of the room, HIGH — lens 2.2 m, just under the low ceiling, tilted down 18° — a fast walking lunge from 6 m to 4.2 m along his row, three quick steps with 2–3 cm jolts, braking hard at 2s and settling, monitor backs passing dark in the foreground. Dutch 3°. Asymmetric: he on the left golden-ratio vertical, the rows receding right. Focus on him.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] Five keyboards and mice, PC fans, chairs; tiny game sound leaking from headsets; his mouse slapping down at 1s, the chair creak at 2s.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 2 — MOUSE · DESK LEVEL — 2–3s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Close on his right hand on a black gaming mouse, the large dark pad with a scuffed edge, the monitor's glow falling on the hand from beyond the frame's edge.
[2 · SUBJECT] Claw grip, five fingers, tendons standing up. At 2s the hand SNAPS 6 cm left and stops dead in two frames; at 3s snaps back 4 cm right, stops dead; at 3s the hand LIFTS the mouse, swings it 10 cm in the air and SLAMS it back to center — the pad jumps. Cut on the slam.
[3 · CAMERA] 36mm brought close. Handheld, lens 10 cm above the desk, 30° off the mouse's axis — fast lunge from 35 cm to 22 cm in the first half-second, braking hard, the tremor magnified on the knuckles. Dutch 4°. Asymmetric: the hand on the left golden-ratio vertical, the empty pad across the right. Focus on the knuckles.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] Two hard scrapes, the lift, the slam — loud.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 3 — HIS FACE · THE FIRST KILL — 3–5s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Medium close-up from the monitor side, three-quarter front, the dark back edge of his monitor soft at the frame's left, the room black behind him.
[2 · SUBJECT] The FOCUS face, the head jerking a centimeter with each target. At 4s the screen's light on his face brightens a step — one shot — and the whole body REACTS: the head snaps back 3 cm, the torso drops against the chair, and the KILL face hits — a one-sided smirk snapping the mouth up, one eyebrow flicking, a sharp exhale that jolts the chest. At 4s he rocks straight back into the screen and the smirk is gone, the eyes already on the next corner.
[3 · CAMERA] 36mm. Handheld, 45° off his facing direction, lens 120 cm, fast lunge from 1.0 m to 0.65 m, braking at 4s just before the kill. Dutch 3°. Asymmetric: he on the right golden-ratio vertical, the monitor's dark edge left. Focus on his eyes.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] One tiny shot leaking from his headset; the chair creaking as he drops back; his sharp exhale.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 4 — EYES · THE GAME IN THEM — 5–6s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Extreme close-up on his eyes and the bridge of his nose, the headset band at the top edge. The screen is REFLECTED in both eyes — a glowing blue-white rectangle curved across each iris and the wet surface of the eye, light and dark shapes moving inside it as the view swings — a living screen in his eyes, no readable text.
[2 · SUBJECT] The eyes SNAP to a corner, lock, snap to the next — four times in a second, each a hard stop, the reflection sliding across the irises with each snap; at 5s the reflection flashes white for two frames — he fired — and the lids tighten; at 5s a quick, pleased blink and the brows settle back down.
[3 · CAMERA] 36mm brought close. Handheld, 40° off his facing direction, lens at his eye height, fast lunge from 40 cm to 28 cm, braking hard, the operator's breathing visible as the frame drifting on the lashes. Dutch 3°. Asymmetric: the near eye on the right golden-ratio intersection. Focus on the near iris and the reflection in it.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] His breath through the nose, fast; the mouse scraping below frame; the room far.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 5 — KEYS · THE STRAFE — 6–7s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Close on his left hand on a mechanical keyboard, the monitor's light on the key edges, the pad's edge in the lower corner.
[2 · SUBJECT] A counter-strafe HIT, not pressed — ring, index, ring — three strikes in under a second, the fingers bouncing off the keys, the keycaps popping back; at 6s the thumb SLAMS the spacebar once and the whole hand lifts 2 cm off the board and drops back into position, dead still.
[3 · CAMERA] 36mm brought close. Handheld, lens 12 cm above the desk at the keyboard's near corner, looking along the rows — fast lunge from 30 cm to 20 cm, braking hard, the frame overshooting and settling. Dutch 3°. Asymmetric: the fingers on the right golden-ratio vertical, the key rows running off left.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] CLACK, CLACK, CLACK — the spacebar's hard THOCK — then nothing.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 6 — ACROSS THE TABLE — 7–8s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] From the OPPOSITE row, behind the Black boy in the green bomber: his shoulder, twists and headset large and soft in the right foreground, never turning, the back of his monitor dark, and beyond the gap between the two rows of monitor backs — the hero, directly across, lit by his own screen, framed between two black monitor backs.
[2 · SUBJECT] The hero through the gap: leaning hard into the screen, the FOCUS face, the head jerking to targets; at 7s the light on his face brightens a step — another one — and he DROPS back against the chair, the tongue punching into his cheek, one sharp nod to himself; at 8s he launches straight forward again, the right hand whipping off the mouse, shaking out, slapping back down, the face loosening into the CONFIDENCE look. The boy in the foreground keeps playing, head down.
[3 · CAMERA] 36mm. Handheld from behind the opposite chair, lens 130 cm, fast lunge from 1.6 m to 1.0 m toward the gap, braking hard, the foreground shoulder sliding out of the right edge. Dutch 3°. Asymmetric: the hero on the left golden-ratio vertical in the gap, the monitor backs heavy right. Focus through the gap on his face.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked — monitor backs black, his face the one lit thing in the gap.
[5 · AUDIO] The foreground player's keyboard close; the room; the hero's chair creaking as he drops back, his mouse slap across the table.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 7 — MOUSE · FROM THE OTHER SIDE — 8–9s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Close on the right hand on the mouse from the far side of the pad this time — the hand coming toward the lens, the keyboard's edge soft behind it.
[2 · SUBJECT] Three tiny 5 mm snaps — holding the corner — then at 9s one hard 8 cm flick toward the lens and the index finger hits once, the wrist stopping dead, the forearm jolting.
[3 · CAMERA] 36mm brought close. Handheld, lens 8 cm above the desk, fast lunge from 30 cm to 20 cm, braking hard. Dutch 4°. Asymmetric: the hand on the right golden-ratio vertical, the dark pad running off left. Focus on the index finger.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] Three small scrapes, one hard scrape, one sharp CLICK.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 8 — HANDS FROM ABOVE — 9–11s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Straight down from above his desk — lens 70 cm above the desktop, tilted down 60° — both hands in frame: the left on the keyboard at the top-left, the right on the mouse at the lower-right, the dark pad between them, the top of his head and the headset band entering the bottom edge; the monitor's light rakes across the desk from the top of frame, the monitor itself out of frame.
[2 · SUBJECT] The two hands in violent counter-rhythm — keys hammered, the mouse snapping in 6 cm arcs with dead stops; at 10s the right hand lifts the mouse, swings it and SLAMS it back to center; at 11s the left hand lifts off the board, the fingers snap wide once, and drop back onto the keys.
[3 · CAMERA] 36mm. Handheld from above, fast lunge from 70 cm to 45 cm, braking hard, the tremor on both hands. Dutch 4°. Asymmetric: the mouse hand on the lower-right golden-ratio intersection, the keyboard hand upper-left. Focus on the mouse hand.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] Keys and mouse hammering together, the slam at 10s.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 9 — EYES · TRACKING — 11–12s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Extreme close-up on the eyes from the OTHER side of his face this time, the far eye nearer the lens, the screen's reflection curved across both irises — a glowing rectangle with shapes sliding through it.
[2 · SUBJECT] The eyes track one thing moving — a smooth slide left to right across both irises in under a second, the reflection sliding with it, the head turning a few millimeters behind the eyes; at 12s the reflection flashes white — a shot — and the eyes jump back to center and lock; at 12s the brows slam down a hair. FOCUS.
[3 · CAMERA] 36mm brought close. Handheld, 40° off axis on the opposite side, lens at his eye height, fast lunge from 40 cm to 26 cm, braking hard, the frame breathing on the lashes. Dutch 2°. Asymmetric: the near eye on the LEFT golden-ratio intersection. Focus on the near iris.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] His breath; one tiny shot in the headset; the mouse below frame.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 10 — PROFILE · ALONG THE DESK — 12–13s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Low along his desk from the near end of the row — lens 20 cm above the desktop — the mouse hand large and soft in the foreground, his face in sharp profile beyond it, lit from the front by the unseen monitor at the left edge of frame, the row of dark monitor backs receding behind him.
[2 · SUBJECT] The profile jerks a centimeter toward each target; at 13s the light on the face brightens a step and the head snaps back, the chest jolting on a sharp exhale, the one-sided smirk visible in profile; at 13s the right hand in the foreground whips up, shakes out hard twice in the light, and slaps down into the grip at 13s; the head drops back toward the screen.
[3 · CAMERA] 36mm. Handheld, low, fast lunge from 80 cm to 50 cm along the desk edge, braking hard, the foreground hand swelling. Dutch 3°. Asymmetric: the face on the right golden-ratio vertical, the hand heavy lower-left. Focus on the face, the hand soft.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked — his profile a lit edge against black.
[5 · AUDIO] The exhale; the hand shaking out, the slap into the grip; the room's clatter.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 11 — KEYS · FROM THE OTHER SIDE — 13–14s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Close on the left hand on the keyboard from the opposite side of the desk this time, the key rows receding right.
[2 · SUBJECT] The same counter-strafe — ring, index, ring — three HARD strikes in under a second, identical to the last time, the fingers bouncing off, the thumb SLAMMING the spacebar. Machine-even, machine-hard.
[3 · CAMERA] 36mm brought close. Handheld, lens 12 cm above the desk, fast lunge from 30 cm to 20 cm, braking hard. Dutch 3°. Asymmetric: the fingers on the left golden-ratio vertical.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] Three hard strikes, the spacebar's THOCK; the room.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 12 — ALONG THE DESKS · FLOOR LEVEL — 14–16s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] From the near end of his row, very low — lens 40 cm above the floor, just under the desk tops — looking along the row: chair legs, the players' knees and sneakers, the monitors' light spilling over the desk edges above.
[2 · SUBJECT] Two stations in, his legs are the only still ones in the row: both feet planted flat, knees still, while the blond's knee beside him bounces and the Asian boy's foot taps — but above the desk line his chair ROCKS: at 15s it tips back hard on its base and at 15s slams forward again, the casters jumping a centimeter.
[3 · CAMERA] 36mm. Handheld, low, fast lunge from 2.5 m to 1.5 m along the row under the desk line, two quick steps, braking hard. Dutch 4°. Asymmetric: his planted feet on the right golden-ratio vertical, the chair legs receding left. Focus on his feet and the chair base.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked — the floor black, the knees rim-lit from the spill above.
[5 · AUDIO] The neighbors' sneakers tapping, the chair base creaking back and slamming forward, casters knocking; the room's clatter from above.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 13 — HIM · FROM THE WALL — 16–17s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] From the bare wall behind his row, past the dark edge of a black gaming chair soft in the left foreground: the hero at his station in three-quarter from behind-side, the glow of the unseen monitor on his face, the empty aisle behind him.
[2 · SUBJECT] The hero whips his right hand off the mouse, shakes it out hard twice in the air and slaps it back into the grip; one hard knuckle knocks the headset cup half a centimeter; at 17s he takes one big breath that lifts the shoulders and DROPS them, and the ANTICIPATION face sets in — the lips press flat, the nostrils widen, the head drops a centimeter toward the screen; at 17s the eyes lock on a point and the whole body stops dead — the first stillness in the sequence.
[3 · CAMERA] 36mm. Handheld, lens 150 cm, fast lunge from 2.0 m to 1.3 m past the chair toward the hero, braking hard at 17s — the camera stops when he stops. Dutch 3°. Asymmetric: the chair heavy on the left, the hero on the right golden-ratio vertical. Focus on the hero.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] The hand shaking out, the slap of the grip, the knuckle on the headset; the big breath; the room thinning.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 14 — EYES · THE HOLD — 17–20s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Extreme close-up on his eyes — lashes, the headset band at the top edge — the screen reflected in both irises, a steady glowing rectangle, and for once NOTHING moves inside it: a still frame of light in his eyes.
[2 · SUBJECT] Everything stops. After all the motion — nothing. The eyes lock on one point and hold. No blink. The brows drawn down, the lids lowered a millimeter — the hunter's squint. At 20s one small shape MOVES inside the reflection — crossing the glowing rectangle in his eye — and the pupils widen a fraction and the lower lids tighten. The target has shown itself.
[3 · CAMERA] 36mm brought close. Handheld, 40° off axis, lens at his eye height — the ONE slow push-in of the sequence, 35 cm to 25 cm over the full 3 seconds, the tremor the only motion. Dutch 2°. Asymmetric: the near eye on the right golden-ratio intersection. Focus on the near iris and the reflection in it.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] The room thins; his breath stops at 19s; a single tiny footstep in the headset; the fans.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 15 — THE FLICK — 20–21s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Close on the right hand on the mouse, the monitor's light on it from beyond the frame.
[2 · SUBJECT] Stillness for half a second — then at 21s the hand EXPLODES 6 cm left in one motion and the index finger hits once, inside two frames, the wrist stopping dead, the tendons standing up, the whole forearm jolting with the stop. The light on the hand flashes one step brighter and settles. Hold. Cut on the hold.
[3 · CAMERA] 36mm brought close. Handheld, low, 10 cm above the desk, fast lunge from 30 cm to 22 cm in the first half-second, dead still by 21s — the camera is stopped when the hand fires. Dutch 4°. Asymmetric: the hand starting on the right golden-ratio vertical, ending center-left after the snap. Focus on the index finger.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] Silence, then the hard scrape and one sharp CLICK at 21s; a single tiny shot in the headset.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 16 — THE SHOVE BACK · FAR END, LOW — 21–23s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] From the far end of the room again but LOW this time — lens 90 cm, between the two rows, the monitor backs rising dark on both sides like walls — the hero's lit face small at the end of the corridor of monitors, the other players' heads down on both sides.
[2 · SUBJECT] The light on his face brightens a step and settles — and he SHOVES back from the desk: both hands hit the desk edge, the chair rolls back 20 cm, his head tips back, the arms drop to his sides. Nobody else looks up; four heads stay down in their own light.
[3 · CAMERA] 36mm. Handheld, low, fast lunge from 5 m to 3.5 m down the corridor between the monitor backs, two hard steps, braking as he shoves back. Dutch 3°. Asymmetric: the hero on the left golden-ratio vertical, the monitor backs heavy right. Focus on him.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] The chair rolling back, the casters; the room's clatter continuing unchanged.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 17 — HIS FACE · THE LANDING — 23–26s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Close on his face from the three-quarter front angle, the head tipped back against the chair, the dark edge of the monitor's back soft at the frame's left, the room black behind him.
[2 · SUBJECT] The LANDING face: at 23s the eyes close for one full second; the mouth opens on a long exhale that empties the chest; at 24s the eyes snap open and a real smile arrives — brief, to himself, teeth not showing, the cheeks lifting, the eyes creasing at the corners — and holds for two seconds; at 25s he snaps forward off the chair back toward the screen, the smile gone, the lips closed, the eyes already sliding to the next corner.
[3 · CAMERA] 36mm brought close. Handheld, 45° off axis, lens at his eye height, fast lunge from 60 cm to 40 cm in the first second, then the frame swaying with the operator's breath. Dutch 3°. Asymmetric: his face on the right golden-ratio vertical.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] His long exhale; the chair creaking as he snaps forward; the room's clatter.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 18 — EYES · BACK IN — 26–27s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Extreme close-up on the eyes, the screen's reflection sliding back into both irises as the head comes forward — the glowing rectangle growing, settling, shapes moving inside it again.
[2 · SUBJECT] The eyes still soft from the smile for a quarter-second — then at 26s they narrow a millimeter, the brows draw down, the reflection steadies: FOCUS, back on. At 27s the eyes snap to a corner and lock.
[3 · CAMERA] 36mm brought close. Handheld, 40° off axis, lens at his eye height, fast lunge from 40 cm to 28 cm, braking hard. Dutch 3°. Asymmetric: the near eye on the right golden-ratio intersection. Focus on the near iris.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] His breath settling, fast and even; the room.

HARD CUT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SHOT 19 — RESET · AGAIN — 27–30s
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
[1 · SCENE] Close on the desk from the side, low: the near edge of the desk, the dark pad and the cables, the keyboard beyond, the monitor's light on everything from beyond the frame; the room dark behind.
[2 · SUBJECT] At 27s the chair is YANKED back in — his torso and arms sweep into frame as the chair hits the desk; the right hand grabs the mouse, lifts it and SLAMS it to the center of the pad; the left hand drops onto the keyboard, the fingers snap wide once, and land on the three keys. At 28s the right hand whips up, shakes out once in the light, and slaps down into the claw grip at 29s. A beat later, two fast 5 mm snaps of the mouse — holding the corner again. The hands go dead still. The next repetition has begun. Hold to 30s.
[3 · CAMERA] 36mm brought close. Handheld, lens 15 cm above the desk, 30° off the desk's edge — fast lunge from 50 cm to 30 cm across both hands in the first second as the chair comes in, braking hard, then the tremor on the knuckles. Dutch 4°. Asymmetric: the right hand large on the left golden-ratio vertical, the keyboard hand receding right. Focus on the right hand.
[4 · LIGHT] As in @loc_lan_room, screen light cool blue-white; contrast as locked.
[5 · AUDIO] The chair hitting the desk, the mouse slam, the keys landing, the hand slapping into the grip, two sharp scrapes; the room steady; his breathing fast and even. Hold to 30s.
```





### Choice — The Nerdy23 Jersey

What it does: walks him back through the school in his esports jersey. “Nerd” was a label they stuck on him; Nerdy23 is the gamertag he picked.



{"__type":"asset-embed","__kind":"file","__refId":"01f06d3e-8d38-49fc-9ba8-0fdee3f2ed8a","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/01f06d3e-8d38-49fc-9ba8-0fdee3f2ed8a.webp","__filename":"outfit_nerdy23.webp","__fileKind":"image","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



Attach: image 1 — @char_boy_hoodie for his identity; image 2 — @outfit_nerdy23; image 3 — @loc_school_hallway. Start behind him so we can read Nerdy23, track backward in front of him, and end on the students noticing him.

Tip: check the back print against the outfit sheet on every take. If the lettering drifts, run the same prompt again; it already spells Nerdy23 and asks for the exact capitalization. Keep the print flat, with no glow and nothing covering it, and only he wears the jersey.



### 媒体组：The kept run with the exact Nerdy23 lettering, and the walk in the final cut

媒体：jersey_nerdy23_final.png
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/da477289-efe3-429a-b8d9-5a39ebf86a9a.png
说明：
PROMPT:
[无内嵌提示词]

媒体：s_choice_1080p.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/ef1572c7-dc32-4448-a878-00320783184b.mp4
说明：
PROMPT:
[无内嵌提示词]





```text
SEQUENCE: “NERD — THE JERSEY”
DURATION: 7 seconds.
EDIT: Exactly three shots and two hard cuts.
SHOT 1: 0–2s.
SHOT 2: 2–5s.
SHOT 3: 5–7s.
FORMAT: 2.39:1.
FRAME RATE: 24 fps.

LENS AND FRAMING

Use a fixed 24mm-equivalent rectilinear lens in every shot, approximately 75° horizontal field of view.

Keep architectural lines straight throughout the image. No fisheye, curved barrel distortion, digital crop, optical zoom or changing focal length.

SHOT 1 begins as a true LONG SHOT:
The boy's entire figure, from head to shoes, occupies approximately one third of the frame height. The hallway is large around him.

SHOT 1 ends as a CLOSER FULL-BODY SHOT:
His entire figure occupies approximately 55–60% of the frame height. His head and shoes remain visible. Do not force the shot into waist-up framing.

SHOT 2 remains a MEDIUM SHOT:
Waist up, with constant subject scale throughout.

SHOT 3 remains a MEDIUM CLOSE-UP:
The watching students are framed from their heads to approximately mid-chest, with constant subject scale throughout.

CAMERA MOVEMENT

Only Shot 1 contains a push-in.

Shot 1:
A clearly perceptible physical approach from behind, at a steady, moderate pace. Neither a crash push-in nor a barely noticeable drift.

Shot 2:
Backward tracking at the boy's walking speed, maintaining constant distance and a constant front three-quarter angle. No approach or tightening.

Shot 3:
Lateral tracking to the left, parallel to the students. No forward or backward component.

Every shot contains continuous physical camera movement and natural handheld texture.

HANDHELD CHARACTER

Handheld, without a stabilizer.

Use fine hand tremor, small footstep judder and occasional restrained framing corrections. The overall travel remains controlled and readable.

Maintain a slight 2–3° Dutch bias with subtle handheld horizon variation. Avoid violent shaking or deliberate camera rotation.

COMPOSITION

No symmetrical corridor compositions.

Keep the camera offset toward one wall rather than on the corridor's center axis.

Place the boy near the right golden-ratio vertical and the corridor's vanishing point toward the left third whenever the angle permits.

Preserve clear space around the subject. Passing students must not obscure the jersey or interrupt his walk.

ASSET MAP

<<<image_1>>> — BOY'S IDENTITY.
Preserve his exact face, hair, build and apparent age, approximately 14–15.
Use his identity only. Replace the asset clothing with the jersey from <<<image_2>>>.

<<<image_2>>> — BOY'S JERSEY.
Preserve the exact cut, colors, panels, stripes, chest logo and back print.

The upper back reads:
Nerdy23

Preserve the exact spelling, capitalization and placement from the asset.

The lettering is ordinary flat, matte printing on fabric. It bends naturally with the jersey and receives the same hallway illumination as the surrounding material.

No glowing letters, metallic reflections, illuminated outlines or independent brightness.

He wears dark jeans and sneakers. No backpack, shoulder bag or objects in his hands. The back print remains unobstructed.

<<<image_3>>> — HALLWAY AND LIGHT.
Preserve the asset architecture, walls, doors, windows, floor, ceiling and materials.

Take all light direction, white balance and color palette from this image. Use it as a location asset, not as a mandatory starting composition.

Do not invent architectural features or additional light sources.

ONE JERSEY

The asset jersey belongs only to the boy.

Every other student wears ordinary school clothing. No additional esports jerseys, sports shirts, matching gradient prints or garments resembling his jersey.

Preserve distinct faces, hairstyles and outfits. No duplicated students or repeated wardrobe clones.

OTHER STUDENTS

Maintain these recognizable students across shots:

— A boy in a black hoodie, hood down, with gray sweatpants.
— A girl in an oversized cream knit sweater and blue jeans.
— A boy in an open red plaid flannel over a white T-shirt.
— A girl in a denim jacket over a black top, wearing a beanie.
— A tall boy in a plain gray crewneck sweatshirt and dark chinos.
— A girl in a brown corduroy jacket carrying a tote bag.
— A boy in a navy puffer vest over a striped long-sleeve shirt, wearing a backward cap.
— A girl in a green cardigan with a backpack on one shoulder.
— Two boys in plain T-shirts and jeans: one olive T-shirt, one white.

Other students carry ordinary backpacks, lowered phones or a skateboard under one arm.

The hallway is crowded between periods. Approximately 40–50 additional students occupy the depth of the corridor, standing in small groups or walking in both directions.

Keep the corridor populated to its far end while maintaining a clear walking lane for the boy. Nearby students remain beside his path or step aside before he reaches them.

CONTINUOUS WALK

The boy is already walking in the first frame.

He maintains the same unhurried walking pace throughout the seven seconds: approximately 4 km/h, with a steady, even step.

His heel contacts the floor and his weight rolls naturally through the foot. His arms swing loosely and his shoulders respond subtly to each step.

Approximate heel contacts:
evenly spaced through all seven seconds.

He never stops or slows for the camera, the students or the direct look into the lens.

The head turn in Shot 2 happens while his body continues walking along the same path. The camera maintains enough space for uninterrupted movement.

In Shot 3, he passes through the foreground and continues walking off-screen. His footsteps remain audible to the end.

PERFORMANCE

Quiet confidence.

Shoulders open, chest lifted, chin slightly raised, spine long, hands relaxed.

His mouth stays closed in a restrained, knowing smirk, with one corner slightly higher than the other. Never a broad smile.

He looks forward along his path and does not return the surrounding students' attention.

The only exception is the camera in Shot 2:
He begins turning his head toward the lens at 3s.
His eyes arrive on the lens by 3s.
He holds direct eye contact from 3s until the cut at 5s while continuing to walk.

The expression remains calm and proud. No wink, nod, shrug, exaggerated swagger or visible sigh.

STUDENT REACTIONS

As he passes, nearby students notice the jersey's back print and then follow him with their eyes.

Use restrained, individually timed reactions:
A lifted eyebrow, a small approving nod, a phone lowered, a brief glance between friends or a discreet nudge.

Their attention follows his actual position. Reactions spread through the corridor rather than happening simultaneously.

Nobody laughs or speaks. Mouths remain closed.

LIGHT AND IMAGE

Light direction, white balance and palette come entirely from <<<image_3>>>.

Increase contrast relative to the asset:
Dense blacks, deep but readable shadows, restrained midtones and crisp highlights below clipping.

Preserve natural skin texture and the jersey's asset colors. The jersey is the most saturated garment in the frame, surrounded by more muted school clothing.

Its printed lettering and logos receive ordinary scene lighting and never glow.

Use cinematic highlight roll-off, natural motion blur and restrained background separation. Subtle oval background bokeh is acceptable, but in-focus geometry remains rectilinear.

No lens flares, light streaks, artificial glow or floating bokeh graphics.

SHOT 1 — THE BACK
0–2s

SCENE AND FIRST FRAME

A low rear three-quarter view down the crowded hallway.

The boy is already walking away from the camera. His whole figure is visible from head to shoes, approximately one third of the frame height.

Show substantial floor around his feet, architectural depth above and beside him, and students extending into the distance.

His jersey is the only one in the frame. The back print is naturally small at this distance and becomes clearer as the camera approaches.

The boy in the black hoodie is ahead on the left. The girls in the cream sweater and denim jacket are ahead on the right.

ACTION

The boy continues his steady walk without turning his head.

At approximately 1s, the black-hoodie boy turns to follow the passing back print.

At approximately 2s, the two girls notice the name and exchange a brief impressed glance.

Other heads turn farther down the corridor with small timing differences.

CAMERA

Fixed 24mm-equivalent rectilinear lens.

Begin low behind him, with the lens approximately 95 cm above the floor, offset toward the window side of the corridor.

Keep the viewing direction nearly level, with only the slight upward adjustment needed to preserve the full figure.

Advance physically toward him throughout the two seconds. Follow faster than he walks so that the gap steadily decreases.

The push-in has a controlled, moderate visual pace. His figure grows continuously and noticeably; the nearby students and architectural edges shift through natural parallax.

Use one consistent approach. No sudden acceleration, dramatic lunge, abrupt deceleration or last-second attempt to reach a tighter crop.

Preserve his off-center placement. Small handheld corrections keep his head and shoes inside the frame.

By 2s, his full figure occupies approximately 55–60% of the frame height. The hallway still surrounds him, but he has become clearly dominant.

Do not end waist-up. Do not crop his feet. Keep advancing through the cut.

END STATE

He remains mid-stride, facing forward, with the jersey's back visible. His walk continues across the cut.

AUDIO

Footsteps, shoe scuffs, clothing rustle and distant nonverbal hallway activity.

His heel contacts remain evenly spaced.

No voices or music.

HARD CUT AT 2s.

SHOT 2 — THE FACE
2–5s

SCENE AND FIRST FRAME

Front three-quarter view of the same uninterrupted walk.

A waist-up MEDIUM SHOT shows his face, jersey front and small chest logo.

Behind him, the populated corridor recedes past his shoulder. The tall boy in the gray crewneck, the girl in the green cardigan and the boy in the navy puffer vest remain recognizable.

ACTION

2–3s:
He looks forward along his path, continuing the same walking rhythm.

At approximately 2s, the tall boy watches him pass with a small eyebrow lift.

3–4s:
Without changing his stride, the boy smoothly turns his head toward the camera. His eyes settle on the lens a fraction after the head begins turning.

His shoulders and torso remain angled along his walking direction.

4–5s:
He holds direct eye contact for the full two seconds. The restrained smirk remains in place.

Allow one natural blink around 4s.

His body continues advancing, with visible arm swing and small shoulder movement accompanying each step.

At approximately 3s, the green-cardigan girl turns after him and discreetly nudges the puffer-vest boy, who also looks.

CAMERA

Fixed 24mm-equivalent rectilinear lens.

Handheld ahead of him at a front three-quarter angle, approximately 45° from his travel direction. Lens height approximately 135 cm.

Move backward along a path parallel to his walk, matching his speed.

Maintain the same longitudinal distance and lateral offset. The camera-to-subject distance stays constant throughout.

Hold the waist-up medium framing without tightening:
The lower frame edge stays near his waist.
Headroom stays consistent.
His apparent size remains unchanged.

The perspective remains three-quarter on his torso. Only his head turns toward a nearly frontal relationship with the lens.

Keep him off-center with the corridor receding toward the opposite side. Focus follows his eyes.

No push-in, closing gap, pull-away, zoom or close-up.

END STATE

At 5s, he is still walking, still looking into the lens and still framed waist-up at the same scale.

AUDIO

Continuous footsteps, clothing movement, distant door sounds and shoe scuffs.

His heel contacts keep the established rhythm.

No voices or music.

HARD CUT AT 5s.

SHOT 3 — THE FACES THAT WATCH HIM
5–7s

SCENE AND FIRST FRAME

A MEDIUM CLOSE-UP of the watching students beside the corridor wall.

In front:
The girl in the green cardigan, backpack on one shoulder.
Beside her, the boy in the navy puffer vest, striped long-sleeve shirt and backward cap.

Behind them:
The tall boy in the gray crewneck, slightly softer in focus.

Frame the front pair from head to approximately mid-chest. Preserve three distinct, natural faces.

ACTION

5–6s:
The main boy passes close through the foreground from left to right, out of focus.

His jersey forms a brief soft foreground passage without hiding the students for the entire interval. His walking pace remains unchanged.

He exits frame right and continues down the corridor.

6–7s:
The girl's eyes and head follow him to the right, eyebrows slightly raised and mouth closed.

The puffer-vest boy follows the same moving subject with his own timing and gives one small approving nod.

The tall boy watches over their shoulders.

At approximately 6s, the girl nudges the puffer-vest boy's arm while keeping her attention down the corridor. He briefly glances toward her and then returns his gaze to the departing boy.

Finish with their attention still directed toward him off-screen right.

CAMERA

Fixed 24mm-equivalent rectilinear lens.

Handheld at approximately 160 cm, slightly offset toward the window side.

Track approximately 40 cm to the LEFT over the full two seconds, parallel to the students.

Maintain constant perpendicular distance from the front pair. The movement has no forward or backward component.

Keep the medium close-up scale unchanged from first frame to last. The faces shift gently within the composition while the background produces lateral parallax.

Use small handheld reframing corrections to preserve the front pair and the tall boy behind them.

Focus on the girl's eyes, with the puffer-vest boy beside her also readable and the tall boy slightly softer.

No push-in, approach, tightening or zoom.

END STATE

At 7s, the three students remain turned toward the boy's off-screen path. The camera is still moving laterally.

AUDIO

The boy's footstep at approximately 5s passes close to the microphone.

His next steps recede naturally down the hallway.

Clothing rustle, other footsteps and distant door sounds continue underneath.

No voices or music.

FINAL LOCK

Exactly three shots within seven seconds.

Only Shot 1 reduces camera-to-subject distance.

Shot 1: long shot to closer full-body framing.
Shot 2: constant-distance waist-up tracking.
Shot 3: constant-distance lateral tracking on the watching faces.

The boy never stops or slows.
Only the boy wears the asset jersey.
The back print remains exactly Nerdy23.
Lighting and architecture remain consistent with <<<image_3>>>.

No dialogue, whispers, laughter, narration, music, subtitles, captions, watermarks or added graphics.
```





### Resolution — The Tournament

What it does: puts him on a big stage with stage lights and his team in matching jerseys, building to the win.

Attach: image 1 — @char_boy_jersey; image 2 — @loc_esports_tournament; image 3 — @char_teammates.

Tip: give the team one sheet with all four teammates in the same jersey. Without it, the model fills the stage with random extras. I set the batch size to 2 and cut from both takes: the wide shot, his face and the arena from the first, the headset, the hands and the smile from the second.



### 媒体组：Tournament — both takes used in the edit

媒体：hf_20260929_182814_fb03d47e-36bd-4965-9a26-a2891f744c88.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3BtqdNv4suDVOYLjnoc5pxjeNeO/hf_20260929_182814_fb03d47e-36bd-4965-9a26-a2891f744c88.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：hf_20260929_182817_1124f847-7b65-4f93-8b47-e3effcf65c64.mp4
URL: https://d8j0ntlcm91z4.cloudfront.net/user_3BtqdNv4suDVOYLjnoc5pxjeNeO/hf_20260929_182817_1124f847-7b65-4f93-8b47-e3effcf65c64.mp4
说明：
PROMPT:
[无内嵌提示词]





```text
[IMAGE USAGE — read first]
<<<image_1>>> = HERO ASSET, a three-panel sheet of ONE person: PANEL 3 (right) is his head — an East Asian boy of 14–15, black tousled hair, round thin silver-rimmed glasses; PANELS 1 and 2 (left, center) are his body from the front and the back, wearing his jersey — a V-neck esports jersey with a navy-to-teal gradient body, white raglan sleeves with thin navy piping, black straight jeans, white sneakers; on the back a small logo below the collar and the word NeRdy across the shoulder blades. The head from panel 3 sits on the body from panels 1–2: same boy, glasses on, in that jersey. Reproduce him exactly.
<<<image_3>>> = TEAMMATES ASSET, four boys in the same team jersey — a navy-to-teal gradient V-neck with white raglan sleeves, a plain front with no logo, black jeans or joggers, black sneakers. Left to right: the tall thin one with the light-brown fade; the one with dark curly hair and black glasses; the chubby blond one; the East Asian one with long black hair tied back. Reproduce all four faces, builds and jerseys exactly. All four sit on both sides of the hero in every shot that shows the row. None of them is the hero.
<<<image_2>>> = LOCATION ASSET: the tournament stage — five white desks in a row on a low black platform, five white-and-black gaming chairs, five monitors, headsets, the dark hall with the lighting truss and the blue beams. Reproduce it exactly, and take light direction, white balance and color palette from this image. NOT a start frame. The five players from the character sheets sit in these five chairs.
Nothing in this prompt describes light color or white balance — both come from the location asset. On top of it the grade lock below is applied.

[IN-FRAME MOTION LOCK — three layers, all alive in every frame]
LAYER 1 — THE SEATED AUDIENCE. In front of the stage, rows of black folding chairs on a raked floor, a few hundred spectators SEATED in them, in ordinary dark mixed clothes — hoodies, jackets, T-shirts — no logos, no readable text, no faces ever sharp. Seated does not mean still: they lean forward onto their knees, sit back hard, half-rise and drop, twist to the person beside them, grab a neighbor's arm, clap over their heads, point at the stage; dozens hold phones up with the FLASHLIGHT on — white points swaying above the seats (no phone screens ever visible). A big moment sends a wave through the rows — a hundred people rocking forward at once. At the win the whole block STANDS UP at once, chairs scraping, arms up.
LAYER 2 — THE TEAM AND THE STAGE PEOPLE. The players play HARD and VISIBLY: bodies rocking with the mouse arm, heads snapping toward a teammate and back, a hand pressed to the headset cup, a finger jabbed sideways to call a direction, a palm slammed on the desk, a half-stand and a drop back into the chair, a fist pumped low at the hip after a kill, a knee bouncing so the whole chair rocks, glasses pushed up, a sleeve wiped across the forehead. Behind the row A COACH — a man around thirty, plain dark zip jacket, lanyard, headset around his neck — paces, crouches behind a chair, points over a shoulder, claps twice, paces again. A STAGE RUNNER in black with a headset crosses the foreground below the platform three times, a silhouette wiping through the frame. A CAMERA OPERATOR with a shoulder rig, black silhouette, works the front edge of the stage and crosses the frame once.
LAYER 3 — THE STAGE ITSELF. The truss fixtures are moving heads: the blue beams SWEEP across the hall and over the seated rows, cross, tilt down onto the players and back up, never static; haze makes every beam a solid moving bar. A strip of plain light along the platform's front edge PULSES in the asset's blue — a bar of light, not a screen. At the win two CONFETTI CANNONS fire white and silver paper up through the beams, and low CO2 jets blow white plumes at both platform ends.
Nothing in any frame is static. Foreground objects — monitor backs, chair backs, shoulders, raised arms, the runner, the operator, confetti — wipe through the frame constantly.

[ASYMMETRY LOCK — hard rules]
NO SYMMETRICAL FRAMES AND NO SYMMETRICAL ANGLES, ever. The camera is NEVER on the centerline of the row, the stage or the aisle; every position is offset to one side and every move travels diagonally, never straight down the middle. The hero is never centered — always on a golden-ratio vertical, and his eyeline always leads into the emptier side of frame. One side of every frame is heavier than the other: a big soft foreground object on one side, depth on the other. The row of desks is always seen at an angle, receding in a diagonal, never flat and frontal. Two equal halves, a centered subject, a head-on view of the row — any of these is a wrong frame.

[WARDROBE LOCK]
All five players wear the team jersey exactly as it appears in the assets — the gradient navy-to-teal V-neck with white raglan sleeves, copied one to one, nothing else on top. The hero's jersey is the one from panels 1–2 of his sheet; the teammates' jerseys are the ones from their photo. The hero wears his round silver glasses in every frame. The coach, the runner, the operator and the audience never wear anything resembling the jersey.

[CHAIR BRANDING]
The five white-and-black gaming chairs carry ONE brand mark each and one only — the word HIGGSCHAIR, embroidered in clean sans-serif capitals across the top of the headrest, about 12 cm wide, spelled exactly H-I-G-G-S-C-H-A-I-R, in a color that contrasts with the headrest. No other word, no other logo, no other lettering anywhere on any chair.

[TEAM LOCK]
Five players at the five stations, left to right: teammate — teammate — HERO — teammate — teammate. FIVE heads, FIVE identical jerseys. The hero sits in the middle chair.

NO SCREENS ARE EVER SHOWN. Every camera position is on the AUDIENCE SIDE of the desks — among the seats, in the aisle, in front of the stage, or on the stage in front of the monitors — looking back at the players. Monitor backs may fill the foreground, soft, but no screen surface, no game image, no UI ever appears; no phone screens, no LED walls with images. Arcs stay on the audience side and never swing behind the players.
NO OTHER BRANDS, NO OTHER TEXT anywhere — apart from HIGGSCHAIR on the headrests and NeRdy on the hero's back, no lettering or logos on anything.

[PERFORMANCE LOCK — real, not acted]
Everything the boys do is fast and real — the way real teenagers behave, not the way actors play "focus" or "joy". No frozen beats before a reaction: every reaction starts the instant its cause happens. No wide-eyed shock faces, no open-mouthed silent screams, no fists raised over heads, no heads thrown back. Fist bumps are quick and casual. The win is a laugh-exhale, a crooked grin, a head shake, a messy stand-up, the headset pulled off without ceremony. Movements overlap and interrupt each other. Nobody looks at the lens.

[CAMERA MOVEMENT LOCK — every shot]
HANDHELD WITH ENERGY, always in motion: every shot is a continuous fast move — a push-in, a lateral rush, an arc, a crane drop, a whip — travelling at 1.0–2.0 m/s unless a shot says otherwise, with a live operator's feel on top: a tremor of 1 cm, a breathing sway of 2 cm, the horizon rolling ±2°, quick reframes as the operator chases action. NO footstep bounce, NO stutter, NO jump cuts inside a shot — fluid and fast, not shaky. Every move ends closer to the hero than it began. Three-quarter front at 45° whenever we see the hero's face clearly: both eyes visible, the near eye clearly larger than the far, the far ear hidden. Rectilinear, straight lines straight, no fisheye.

[OPTICS · FLARE LOCK — every shot]
STRONG anamorphic lens character: horizontal squeeze and compression, oval elliptical bokeh, horizontally stretched highlights, curved barrel edge distortion, chromatic aberration toward the edges. 2.39:1.
OPTICAL FLARES FROM THE MOVING STAGE FIXTURES ARE ON: whenever a fixture or a beam source is inside or just outside the frame it throws a long thin horizontal anamorphic streak — cool blue-white, sharp-edged, one streak per source, a tight glow at the source — and because the fixtures are moving heads the streaks SWEEP across the frame, appear and vanish as beams swing past the lens, flicker when heads, arms and confetti cross them. Phone flashlights render as small oval bokeh points, never as streaks. Flares come ONLY from the real fixtures and beams. Blacks stay black under a streak; no flare covers the hero's eyes for more than a beat. No rainbow rings, no hexagonal ghosts, no haze wash over the whole frame.
24fps output.

[GRADE LOCK — every shot] CONTRAST — strong filmic S-curve, well above the asset: blacks crushed to true black with detail only in the top of the shadows — the hall, the seated rows, the gaps between stations and the dark side of every face go genuinely black, even under the flares; midtones pulled down and separated; the screen-glow on faces and hands, the beams, the streaks, the confetti and the flashlights pushed bright and crisp right up to the edge of clipping without crossing it. Every face split into a bright side and a dark side with a clean edge between them. Every frame carries real black and real white — no lifted shadows, no milky haze, no flat gray midtones. SATURATION — rich and full: the asset's palette pushed to a deep saturated version of itself, the jerseys' colors dense and printed, the beams a saturated cold blue, skin warm — never pastel, never washed out.

[AUDIO LOCK — every shot]
NO MUSIC. SFX ONLY — diegetic sound and live audio throughout. No score, no soundtrack, no background music of any kind.
NO DIALOGUE. NO SPEECH. NO VOICES, NO WHISPERS, NO LAUGHTER, NO CHANTING — in any language. The crowd is a wordless wash of applause, murmur, chair noise, stamping and movement only.

SEQUENCE — "THE FINAL" — 18 shots, 30s — 24fps — 36mm (FOV 55° horizontal) throughout — 2.39:1

SHOT 1 — 0:00–0:02 — down the side aisle
[1 · SCENE] Low in the side aisle of the seated block, off to the left of the hall, the backs of chairs and the shoulders of seated spectators huge and soft on the right side of frame, flashlights swaying above them; ahead and to the right, small and sharp, the lit stage seen at a steep diagonal — the row of five receding away from camera, the hero in the middle, beams crossing over it, the platform strip pulsing.
[2 · SUBJECT & PERFORMANCE] The seated crowd leaning forward as one, a man in the aisle seat half-rising and dropping back; on stage five bodies rocking at the desks, the coach crouched behind a chair; a beam swings down the row and lights the hero for a beat.
[3 · CAMERA] FAST GLIDE FORWARD down the aisle at 1.8 m/s, lens 130 cm, level, chair backs and shoulders ripping past the right edge of the lens, from 14 m to 10 m from the hero, a streak from a fixture sweeping the top of frame. Handheld energy as locked. The hero on the right golden-ratio vertical, the aisle's dark floor filling the lower left. Dutch 4°. Focus locked on the hero.
[4 · LIGHT · GRADE] From the location asset; grade lock in full.
[5 · AUDIO] The crowd close: chairs creaking, feet, breath, a rising murmur; the keyboards ahead.

HARD CUT

SHOT 2 — 0:02–0:04 — fist bumps, rushing along the row
[1 · SCENE] On the stage, the row from the audience side at a steep diagonal, camera skimming 40 cm above the white desks, monitor backs and keyboards blasting through the left foreground; the five above them, headsets around necks, the coach walking the line behind, beams sweeping.
[2 · SUBJECT & PERFORMANCE] A chain of fast casual fist bumps toward the hero: far-left bumps the next at 2s, that one bumps the hero at 3s, the hero swings right and bumps at 3s, the far-right lunges across and bumps at 3s; the coach claps twice behind them; at 3s five hands slam headsets on and five bodies drop into the lean.
[3 · CAMERA] LATERAL RUSH WITH PUSH-IN — sliding RIGHT along the desks at 1.5 m/s from the left end, 1.3 m in front of the players, each bump crossing frame as the camera passes; at the hero the move hooks inward into a fast push to 0.9 m, three-quarter front at 45°, and cuts before it settles. Handheld energy as locked. Dutch 3°. Focus snapping bump to bump, then the hero's near eye.
[4 · LIGHT · GRADE] From the location asset; grade lock in full.
[5 · AUDIO] Knuckles four times fast, a double tap, two claps, chairs creaking, headsets slapping on, a breath in.

HARD CUT

SHOT 3 — 0:04–0:05 — the eyes
[1 · SCENE] CLOSE-UP of the hero's face from the audience side, three-quarter front at 45°, hair to collar, the face on the right of frame and black hall on the left — the round silver glasses, screen-glow bright on the near side, HIGGSCHAIR soft behind; a beam sweeps behind his head and its streak crosses the frame; the coach's dark shape passes behind.
[2 · SUBJECT & PERFORMANCE] Eyes flicking in fast saccades, the head snapping left toward a teammate and back in a quarter second, a hard exhale at 4s, the jaw working; at 5s the eyes narrow and the mouth-corner pulls.
[3 · CAMERA] FAST PUSH-IN from 1.0 m to 0.5 m in 1 second, lens 115 cm, level, handheld energy as locked, a quick reframe on the head-snap. Dutch 3°. Focus on the near eye through the lens.
[4 · LIGHT · GRADE] From the location asset; grade lock in full.
[5 · AUDIO] Breath close and fast; keys and mouse hammering below; the crowd swelling.

HARD CUT

SHOT 4 — 0:05–0:06 — the mouse
[1 · SCENE] Tight on the hero's desk from the audience side, angled along the desk edge: the right hand on the mouse on the left of frame, the pad's empty space and the keyboard's corner on the right, the white sleeve dragging, the monitor back soft at the top; the runner's black legs wipe the far background.
[2 · SUBJECT & PERFORMANCE] Fast strafes — 4 cm left, 4 cm right, twice — then a hard flick right at 6s and a click, the whole forearm moving.
[3 · CAMERA] FAST PUSH-IN from 0.7 m to 0.35 m, lens 15 cm above the desk, 10° down, panning with the flick, handheld energy as locked. Dutch 4°. Focus on the fingers.
[4 · LIGHT · GRADE] From the location asset; grade lock in full.
[5 · AUDIO] Mouse ripping across the pad, the click, the crowd loud.

MATCH CUT — on the click: right index finger on the mouse button → left fingers on the keys, same scale

SHOT 5 — 0:06–0:07 — the keys
[1 · SCENE] The left hand on the keyboard from the audience side, low, the key rows raking away diagonally to the upper right, a beam sweeping across the white desk behind the hand.
[2 · SUBJECT & PERFORMANCE] Fingers hammering a four-key cluster, the thumb slamming the long bar twice, the wrist lifting and dropping; the hand jumps to a second cluster at 7s.
[3 · CAMERA] FAST PUSH-IN from 0.6 m to 0.3 m, lens 12 cm above the desk, 8° down, entering diagonally along the rows, handheld energy as locked. The hand on the right golden-ratio vertical. Dutch 4°. Focus on the fingertips.
[4 · LIGHT · GRADE] From the location asset; grade lock in full.
[5 · AUDIO] Keys clattering hard, the space bar twice, the roar building.

HARD CUT

SHOT 6 — 0:07–0:08 — the call
[1 · SCENE] Medium on the hero from the audience side, three-quarter front at 45°, the left teammate large and soft in the left foreground, the hero on the right golden-ratio vertical, HIGGSCHAIR behind his head, beams sweeping.
[2 · SUBJECT & PERFORMANCE] At 7s the hero's left hand comes off the keys and jabs two fingers sideways toward the left teammate — a direction call — and slaps back onto the keys at 7s; the left teammate nods hard and lunges into his screen; at 8s the hero presses his right hand flat against the headset cup for a beat, listening, then back to the mouse; his whole upper body rocks forward.
[3 · CAMERA] FAST PUSH-IN from 1.6 m to 0.9 m, lens 110 cm, level, a quick reframe following the hand jab, handheld energy as locked. Dutch 3°. Focus on the hero's face; the teammate soft.
[4 · LIGHT · GRADE] From the location asset; grade lock in full.
[5 · AUDIO] The hand slapping back onto the keys, the headset cup pressed, keys and mice, the crowd.
```





{"__type":"asset-embed","__kind":"file","__refId":"8726d22e-9dea-415f-96d9-9179bc3f58b8","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/8726d22e-9dea-415f-96d9-9179bc3f58b8.mp4","__filename":"s_resolution_1080p.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



At school, he was alone. Now he's part of a team.



## Step Three — Editing

What it does: cuts the three stories into one film, switching heroes when they hit the same beat.

Make each story work on its own first. Intercutting won't save a weak story; it only hides the flaws for a few seconds. Then give every cut a clear reason: matching beats.

A setup matches a setup. In the first 17 seconds, we meet all three: the ballet studio, the doctor and the classroom.



### 媒体组：Three setups

媒体：e_setups_1080p_part1of2.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/ab175da1-0cc8-4d1e-81e2-efbb3ef8090a.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：e_setups_1080p_part2of2.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/463a7ad3-6ac6-48ff-8c84-d2e29259c3bf.mp4
说明：
PROMPT:
[无内嵌提示词]



A problem matches a problem. The goalkeeper falls, then we cut to the ball hitting the boy in the gym.



{"__type":"asset-embed","__kind":"file","__refId":"8636a84e-6463-48f5-a4b6-8eddfb71513f","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/8636a84e-6463-48f5-a4b6-8eddfb71513f.mp4","__filename":"e_fall_to_gym_1080p.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



A choice matches a choice. He cuts off the brace, the boy puts on his jersey and she picks up the sneakers: three decisions, back to back.

A resolution matches a resolution: the stadium, the tournament and the battle. At the peak, his fingers on the keyboard cut to her feet on the floor.



{"__type":"asset-embed","__kind":"file","__refId":"14403d8e-57cc-4944-b8de-6297c77b82b6","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/14403d8e-57cc-4944-b8de-6297c77b82b6.mp4","__filename":"e_keys_to_feet_1080p.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



Another one from the resolution: the ball in the goalkeeper's gloves, then the schoolboy's hand on the mouse.



{"__type":"asset-embed","__kind":"file","__refId":"30e11119-88eb-4199-9746-1602d92c19e5","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/30e11119-88eb-4199-9746-1602d92c19e5.mp4","__filename":"e_ball_to_mouse_1080p.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



Cut on the details you generated: the knee brace, the jersey and the shoes. Those close-ups keep the clothes and gear part of the action.



{"__type":"asset-embed","__kind":"file","__refId":"423eaa2f-641e-4527-bae7-cf3606fcbf2b","__mediaKind":null,"__url":"https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/423eaa2f-641e-4527-bae7-cf3606fcbf2b.mp4","__filename":"e_details_1080p.mp4","__fileKind":"video","__width":null,"__description":null,"__prompt":null,"__promptHidden":false}



Toward the end, bring the payoffs together: the save, the tournament, the battle and the reactions. Then end on the packshot. By then the C on the goalkeeper's kit and on her sneakers already means something.



### 媒体组：Payoffs and packshot

媒体：e_payoffs_1080p_part1of2.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/fb6f024a-4e02-4c4b-9565-18e41a3d3b35.mp4
说明：
PROMPT:
[无内嵌提示词]

媒体：e_payoffs_1080p_part2of2.mp4
URL: https://d2ol7oe51mr4n9.cloudfront.net/user_3JdxfCfYFP0Cn76oVrc3Mc5eXcF/9ee5037e-2e66-4917-8284-9065a5032938.mp4
说明：
PROMPT:
[无内嵌提示词]



## Quality and Cost

This project cost up to about 8,500 credits, counting the takes I didn't use: about 100 for preparation, 3,900 for the goalkeeper, 2,500 for the dancer and 2,000 for the schoolboy. A real shoot with three casts, a stadium and a dance battle would cost hundreds of thousands. If you make a commercial like this for a brand, put the credits into the production budget.

The whole project took 72 hours. What I'd take into the next one: approach the story as a director. Before you generate anything, know how that shot makes the story work.



## Ready to Make Your Own?

Every prompt, asset and both skills from this project are in this post. Start with one character and one piece of your own clothing, then give your hero the four beats: setup, problem, choice, resolution. If you get stuck, jump into the Discord to get help and share what you're making.







[CTA metadata] {"__type":"blog-cta","__text":"Want to Make your own commercial?","__label":"Let's Create!","__href":"https://higgsfield.ai/generate"}

