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

===== 材料文件：SKILL.md =====

---
name: story-bible-builder
description: "Interview-driven skill that helps AI filmmakers, worldbuilders, and storytellers turn their story into a single dense canon document — the story's bible. Output is a ready-to-install SKILL.md the user drops into Claude as their own custom skill, so every future prompt (image, video, music, dialogue, scene) automatically knows the world, characters, voices, tone, plot, and production rules without eating into the user's 30 memory slots. Covers premise, thesis, timeline, factions, locations, characters with voice and movement locks, ensemble dynamics, plot engines, and production rules. Use whenever a user wants to build a story bible, lock in character consistency, capture their world, define character personality and voice, stop prompt drift, or turn a loose idea into an installable canon skill. Trigger on 'build a bible', 'story bible', 'lock my characters', 'character bible', 'canon doc', 'turn my story into a skill', or any close variant."
---

# Story Bible Builder

An interview-driven skill for building a **single dense canon document** — a story's bible — that ships as an installable SKILL.md the user can drop into Claude as their own custom skill.

The point: instead of burning memory slots on world context, or re-explaining the story every chat, the user gets one file that lives as a skill and auto-loads every time they work on their world.

The output is a locked, opinionated, prompt-ready canon doc. Not a template. Not a workbook. A **bible**.

---

## WHAT THIS SKILL IS FOR

Users bring a story world they're building — a film, a series, a game, an album, an AI-generated universe. This skill interviews them across every dimension of that world and assembles it into a single `SKILL.md` file matching the structure below. They install that file as a skill. Future Claude sessions read it and know their world.

**The output is one file.** Not modular. Not multi-file. One dense, canon SKILL.md — because that's what installs cleanly as a skill and stays under 500 lines.

---

## TWO WAYS THE BIBLE GETS USED

Every bible this skill produces is engineered to work in **both** modes below. Design every output to serve both.

### Mode 1 — Standalone canon reference

The user installs the bible as a skill and uses it on its own. Future Claude sessions read the bible when the user asks for anything set in that world — a scene, a dialogue exchange, a character beat, an outfit, a song lyric, a straight text-to-image prompt, a story pitch, a treatment. The bible provides the context so Claude doesn't have to ask.

For this mode, the bible needs to be **dense, opinionated, and self-contained** — no dependencies on other skills.

### Mode 2 — Context source for a video prompt director skill

Many users pair the bible with a video prompt director skill (like `cinema-worldbuilder-pro-20` or similar). In this pairing, the director skill handles the cinematography grammar, mode selection, frame composition, and prompt syntax. The bible provides the identity, voice, movement, aesthetic era locks, and canon that the director skill can't get from a reference image alone.

The director skill reads uploaded reference images for wardrobe, hair, and identity. It cannot read *voice*, *movement quality*, *stillness*, *what era's aesthetic applies*, or *what production rules are locked for this world*. Those come from the bible.

**When both skills are active in the same session**, the director skill should pull directly from the bible for:
- **Character voice descriptors** (goes into Sound Bed / dialogue direction)
- **Character movement and stillness descriptors** (goes into Subject Lock block)
- **Aesthetic era differentiation** (goes into World Plate / grade selection)
- **Production rules** (locked visual traits that must appear in every render — piercings, scars, permanent hair features, "never" clauses)
- **Ensemble dynamics** (informs Cross-Frame Rules when multiple canonical characters share a shot)

The bible's job is to make every one of those descriptors **copy-paste-ready** — quoted, tight, prompt-facing. If a descriptor in the bible can't be pasted verbatim into a Seedance Sound Bed or Subject Lock block, it's written wrong.

---

## THE STRUCTURE OF THE OUTPUT

Every bible this skill produces follows this section order. Not every section applies to every story — skip cleanly when the user says something doesn't apply.

1. **One-line premise** — the whole story in a sentence
2. **The thesis** — the core question every scene comes back to
3. **The world — timeline** — eras, years, what defines each
4. **Aesthetic era differentiation** — the palette/lighting/texture per era (critical for prompts)
5. **Major factions / powers / entities** — antagonists, protagonist groups, third parties
6. **Bases / locations** — where things happen, with visual specificity
7. **The rules of the world** — technology, magic, social systems, what's normal, what's forbidden
8. **The characters** — one deep section per character (structure below)
9. **Relationships and ensemble dynamics** — who fills silence, who leads what, who watches
10. **Structural engines** — the story shapes chapters can take
11. **Production rules** — locked prompt-facing rules the user has learned about their own work
12. **When this skill is active** — instructions to future Claude on how to use the bible, in both standalone and paired-with-director modes

Reference `references/character-section-format.md` for how each character section is structured. Reference `references/example-bible-excerpts.md` when the user needs to see what a good section looks like.

---

## THE BUILD FLOW

### Step 0 — Scope check (fast)

Ask in one compact block:
- What's the working title of the story?
- How many main characters?
- What genre/vibe? (One or two references — films, shows, games, albums, aesthetic movements)
- Does the world already exist in their head, or are we building parts from scratch?
- Which prompt tools will future scenes use? (Seedance, Banana Pro, Midjourney, Suno, ElevenLabs, etc.)

This shapes pacing, section depth, and what production rules to bake in at the end.

### Step 1 — The spine (premise, thesis, world timeline, aesthetic)

Sections 1–4 of the output. Interview the user through:

- **One-line premise.** Push hard for one sentence. If they give more, help compress. The compression is the value.
- **Thesis.** Not plot. Theme. The question every scene answers. If they can't state it, help them find it by asking "what's your character actually deciding, every time?"
- **Timeline.** Walk era by era. For each, ask: year(s), what defines it, aesthetic differentiation (palette, lighting quality, texture, grain). The aesthetic-per-era block is what keeps future image prompts consistent — push for specificity.

Assistant behavior: never invent. Mark `[TBD]` if the user doesn't know. Push on aesthetic locks — this is where most bibles are weakest. When a user says "dark and moody," ask "what colors specifically?" Reference the demo excerpts in `references/example-bible-excerpts.md` if the user needs to see the level of specificity.

### Step 2 — Factions, locations, world rules (sections 5–7)

Cover these together — they interlock.

- **Factions.** For each: name, what they do, what they believe, how they read visually (uniform, silhouette, color signature), public face vs actual behavior if there's a gap.
- **Locations.** For each: name, what it is, visual tags (three to seven words), function in the story. Push for the visual — "Berlin bunker" is not enough. Concrete walls, monitor light, cable spaghetti, one warm amber pocket — that's a location.
- **World rules.** Ask about: technology tier and access, magic/powers/abilities (and how they LOOK on screen — color, motion, sound), social systems, what's normal here that isn't normal in our world, what's forbidden or dangerous.

Short declarative bullets, not paragraphs. Dense.

### Step 3 — The characters (section 8, the biggest section)

**One character at a time. Never batch.** Each character gets a deep dedicated pass. This is where most of the bible lives.

For each character, run the character interview in `references/character-interview.md`. It covers:

- **Visual lock** — the physical descriptors that must appear in every prompt
- **Function in the story** — what role they play in the overall narrative
- **Backstory beats** — where they came from, what shaped them
- **Present-tense psychology** — where they are RIGHT NOW in the story, what they're carrying
- **Speech pattern** — register, cadence, vocabulary, signature phrases, dialogue prompt-ready descriptor
- **Movement pattern** — how they move, combat if relevant, gestures, tics
- **Stillness pattern** — what they do when they're not moving (often more revealing than movement)
- **Musical voice if music is in scope** — Suno-ready descriptor

After each character is drafted, show the user their section and ask: "Add anything, cut anything, sharpen anything?" Iterate until they lock it. Then move on.

### Step 4 — Relationships and ensemble dynamics (section 9)

Ask: "When these characters are in a room together, what's the shape of the room? Who leads what? Who fills silence? Who watches? Which pairings are calm, which are charged?"

Capture as short declarative sentences. Example: *"Maren and Wren are the quietest room in the house — neither fills space, both notice everything. Owen and Iris cannot be in the same kitchen without one of them leaving."*

This section is short but disproportionately valuable — it's what makes ensemble scenes feel real.

### Step 5 — Structural engines (section 10)

Ask: "What are the recurring chapter shapes your story runs on? Not specific episodes — the shapes. A heist? A rescue? A performance? A confrontation? A flashback?"

List each engine with a one-line description. Note that engines stack (a heist can end in a confrontation, a performance can be interrupted by a rescue). This gives future Claude a menu of story shapes to pull from when the user asks for a new scene.

### Step 6 — Production rules (section 11)

Ask: "What are the rules you've hard-earned about your own work? The stuff that only works in a specific way. Prompt rules, naming rules, canon lock rules, aesthetic rules that can't be broken."

Bake in these defaults for AI-filmmaker users unless the user overrides:
- No character names in image/video/music prompts (models drift on names) — refer by visual description
- Every prompt is standalone (no "matching the previous scene")
- Output prompts in code blocks, no aspect ratio in the prompt body
- Any locked physical traits get restated verbatim in every prompt

Add anything the user has learned from their own prompt work. Copy their exact phrasing where possible — this is a doc of their rules.

### Step 7 — Assembly and "when this skill is active" (section 12)

Assistant now assembles the full SKILL.md. The final section — "When this skill is active" — must instruct future Claude how to use the bible in **both modes**:

**Standalone mode:**
1. When the user asks for anything in this world (scene, dialogue, character beat, outfit, lyric, prompt, treatment), pull relevant character/world context from the bible and use it
2. Stay inside canonical world (year, locations, rules, relationships)
3. Never invent details that conflict with locked canon — ask instead
4. Use the quoted Speech/Movement/Stillness descriptors verbatim when writing prompts

**Paired-with-director-skill mode:**
1. If a video prompt director skill is also active in the session (e.g., `cinema-worldbuilder-pro-20` or similar), the director skill handles cinematography, mode selection, frame composition, and prompt syntax
2. The bible feeds the director skill: character voice → Sound Bed; movement/stillness → Subject Lock; aesthetic era locks → World Plate / grade; production rules → cross-frame rules and locked traits
3. When the user asks for a video prompt in this world, pull the relevant character's voice, movement, and stillness lines and the correct aesthetic era block, and hand them to the director skill's prompt structure
4. Named canonical character references (uploaded reference images the user always attaches) get called out here so the director skill knows to expect them

Ask the user what production companion skills they use (if any) and name them explicitly in this closing section so future Claude knows the paired workflow.

Ship the file with the YAML frontmatter (name + pushy description) and the full canon body. Save to `/mnt/user-data/outputs/[working-title-slug].md` and present.

Offer to zip it as an installable `.skill` file if the user wants that packaging.

---

## HOUSE PRINCIPLES (HOLD THROUGH EVERY INTERVIEW)

1. **Density over prose.** Bibles are working references, not pitch decks. Short declarative sentences. Bold labels. Bullet points. The user should be able to grep this doc.

2. **Never invent.** If the user doesn't know something, mark `[TBD]` in the doc and move on. Invented canon becomes locked canon becomes prompt drift.

3. **Push on the vague.** "Dark and moody" isn't an aesthetic lock. "Cool voice" isn't a voice profile. "Powerful" isn't a description. When the user gives a vague answer, ask the follow-up that makes it prompt-actionable — color specifics, register, movement quality. Reference `references/example-bible-excerpts.md` if the user needs to see the level of specificity.

4. **Locks exclude as much as they include.** When the user locks a physical trait, ask what the wrong-answer drift would be. "Warm fair skin — never pale porcelain, never tan." The "never" clause is what stops model drift over hundreds of future renders.

5. **Character depth matters more than character count.** Better to ship a bible with three deep characters than eight shallow ones. If the user is trying to cram too many characters into the interview, offer to do the deepest three first and hold the rest for a follow-up pass.

6. **The user's voice, not yours.** When they phrase something well, keep their phrasing verbatim. When they name their own rules, quote them. This is their bible.

---

## REFERENCE FILES

- `references/character-section-format.md` — Structure for each character section in the final output
- `references/character-interview.md` — Questions to walk each character through
- `references/example-bible-excerpts.md` — Sample sections at the right density level to reference or show the user

Load each reference only when its step is active.

---

## WHEN THE USER ONLY WANTS PART OF THIS

Common. If they say "I just want to nail down the characters" — skip straight to Step 3. If they want to update an existing bible, ask them to paste it and work from there. The full flow is the default, not a requirement.


===== 材料文件：character-interview.md =====

# Character Interview

One character at a time. Run through these in order. After each character is drafted, show the section back to the user and iterate until locked. Then move on.

The output is one character section in the format defined in `character-section-format.md`.

---

## 1. Function

Start here, not with looks. Ask:

**"What role does this character play in the story? Not their job — their *function*. What do they represent? What are they the emotional/narrative anchor for?"**

Look for a role tag — one to three words. *The Heart. The Watcher. The Chaos. The Grounding.* This becomes the italicized tag after the character name in the header.

Push if they give something generic. "The leader" is a job. "The one who feels most for the humans they're saving" is a function.

---

## 2. Visual lock

Cover in this order:

- **Hair.** Color (specific — "cool ash platinum" not "blonde"), length, cut, permanent features (always bangs, always center part, wispy temple pieces)
- **Skin.** Tone with specifier ("warm fair," "cool fair," "olive medium," "warm deep") + finish (dewy, matte, freckled, natural). Ask what the wrong drift would be — that becomes the never-clause.
- **Face structure.** Jaw, cheekbones, chin, nose, lips — one adjective each. Doll-coded, sharp-sculpted, soft, angular, refined. Push for a committed shape.
- **Eyes.** Shape, size, color, any lift at the outer corner
- **Signature identity markers.** The permanent stuff. Piercings, scars, moles, unique features. Ask what would make someone identify them in a crowd. Every character needs at least one.
- **Body / posture.** Height range, build, default stance
- **Default expression.** Watchful? Warm? Blank? Slight smirk? What does their face do when nothing is happening?
- **Locked "never" clauses.** No beauty mark. No teeth-showing smile. No visible piercings. Whatever the wrong-answer drifts are for this character.

The Visual block gets compressed into one dense line for the final output — but interview them on all these pieces to get it right.

---

## 3. Backstory

Ask: **"Give me the origin and the shaping events. Where did they come from, what made them who they are, what happened before the story starts."**

Keep it brief in the final output — one short paragraph or a few tight bullets. The point isn't to write their biography. The point is to give future Claude enough backstory to make consistent choices in scenes.

Push for **one formative detail** that's specific and small. Not "she had a hard childhood" — "she used to fix the sink in their apartment herself at 3am because the plumber would have asked questions." Small specific detail beats grand backstory summary every time.

---

## 4. Present-tense psychology

Ask: **"Where is this character *right now* as the story begins? What are they carrying? What are they about to have to face? What do they not yet know?"**

This section is what makes the bible feel alive. It tells future Claude where the character is emotionally so scenes stay anchored in the right beat.

Push for the internal contradiction — the thing the character is doing versus the thing they're actually feeling. That gap is where the drama lives.

---

## 5. Speech

Ask separately and assemble into one quoted line:

- **Register:** low, mid, high — chesty, throaty, resonant
- **Texture:** clean, dry, warm, breathy, silvery, gravelly
- **Cadence:** fast, slow, deliberate, syncopated, clipped
- **Volume default:** quiet, medium, loud
- **Vocabulary tier:** plainspoken, precise, slangy, poetic, technical, coded
- **Signature moves:** long pauses before speaking, run-on sentences, self-interruption, filler tics, code-switching

Then write it up as one quoted string. Format:
> *"cool mid-register voice with clean smooth tone, measured volume, surgical sentence construction, long deliberate pauses, sophisticated vocabulary, never raises her voice in anger"*

That's the format. Copy-pasteable into Seedance dialogue prompts and ElevenLabs voice casts.

---

## 6. Movement

Ask separately, assemble into one quoted line:

- **Gesture quality:** economical, kinetic, expressive, minimal, weighted, precise, animated
- **Body carriage:** grounded, aesthetic, centered, poised, contained
- **Combat posture (if relevant):** offensive precision, defensive efficient, reactive counter-punch, wildcard creative
- **Habitual tics:** hand at the back of the neck, hands in pockets, self-adjustment, light physical contact with teammates
- **Gait:** heavy-heeled, silent, prowling, floating, deliberate tempo

Assemble one quoted line:
> *"minimal contained gestures, small precise head tilts, reactive counter-punch combat posture, prolonged steady looking, infrequent blinking"*

---

## 7. Stillness

Often more revealing than movement. Ask: **"What do they look like at rest? When they're not talking, not moving, not doing anything? What do their hands do? Where's their weight? What's their expression? Their breath?"**

Assemble one quoted line:
> *"deep settled stillness, square shoulders, hands crossed at the waist or one hand at the opposite elbow, neutral observing expression, slow breath"*

If the character is never really still (high-energy characters), capture that too:
> *"brief tense stillness, animated stance, weight shifted onto one hip with hand on it, gestural opposite hand, closed-lip almost-smirk expression, chin down eyes up"*

---

## 8. Musical voice (music scope only)

Only if the story involves music (AI-idol projects, musicals, music-driven narratives). Ask:

- Vocal range and register in song
- Timbre when singing (often different from speaking)
- Signature register on stage (belt, whisper-sing, rap, half-rap, head voice)
- Style affinity (pop, R&B, hyperpop, alt, ballad, EDM)
- Signature move (breath control on runs, a specific ad-lib style, a rap flow character)

Assemble a Suno-ready descriptor:
> *"high-register clean-cool lead vocalist with steely precision, strong head voice, restrained vibrato, emphasis on control over warmth"*

Never use artist names or song references in Suno prompts — that gets rejected. Describe sonic qualities only.

---

## 9. Sub-beats (optional)

Ask: **"Any specific locked story threads for this character? A hidden relationship, a secret, a recurring pattern, a running joke, a private ritual?"**

Only include as bold sub-beats in the final section if the user says yes and can name it specifically. Don't force this. Sub-beats are for locked canon threads, not speculation.

Example — a locked hidden thread for a returning-sibling character:
> *"The signing: When the lawyer slides the paper across the table, her hand moves before her face does. She signs. She does not look up. She knows before her siblings know that the document is not what they were told it is."*

---

## Iterate

After drafting the character section, show it back:

> "Here's [character name]'s section. Anything to add, cut, or sharpen? Once you approve, this is locked canon in your bible."

Iterate until they lock it. Then move to the next character.


===== 材料文件：character-section-format.md =====

# Character Section Format

How each character appears in the final assembled bible. Match this shape.

---

## Structure per character

```markdown
### [NAME] — *[Role tag]*

**Visual:** [Hair] [skin] [signature identity markers — piercings, scars, permanent physical features]. [Face structure — one line]. [Body / posture default]. [Default expression]. [Any locked "never" clauses — no beauty mark, no teeth-showing smile, etc.]

**Function in the story:** [What they represent, what role they play, what they were built/born to be, what they became]

**Backstory:** [Origin, formative period, key pre-story events. One short paragraph or a few bullets.]

**Present-tense psychology:** [Where they are RIGHT NOW as the story begins. What they're carrying. What they don't yet know. What they're about to face.]

**Speech:** "[prompt-ready dialogue descriptor — register, texture, cadence, vocabulary, volume]"

**Movement:** "[prompt-ready movement descriptor — gesture quality, combat posture if relevant, tics, gait]"

**Stillness:** "[prompt-ready stillness descriptor — what they do at rest, hands, weight, expression, breath]"

**Suno (if music scope):** "[prompt-ready singing voice descriptor — register, timbre, style, signature move]"

[Optional bold sub-beats for specific narrative threads — e.g., a hidden relationship, a secret, a recurring pattern. Use sparingly and only when locked.]
```

---

## Rules

1. **The four prompt-ready descriptors (Speech, Movement, Stillness, Suno) must be in quotes.** They're engineered to drop verbatim into future prompts — either as standalone prompt inputs, or as feeder blocks for a video prompt director skill (like `cinema-worldbuilder-pro-20`). Specifically:
   - **Speech** feeds the Sound Bed block or dialogue direction
   - **Movement** and **Stillness** feed the Subject Lock block
   - **Suno** feeds vocal casting for music prompts
   That's the whole point — the descriptors are formatted this way so they slot in cleanly.

2. **Never use the character's name inside the quoted descriptors.** Refer by trait ("low-register voice," "cocked-hip stance"). Names drift models. Names live in the header only.

3. **Visual block is one dense line.** Not a bulleted list of features. One flowing sentence-fragment block with commas and periods. Easier to scan, easier to paste into a prompt as a character anchor.

4. **Function comes before backstory.** What they ARE in the story matters more than where they came from. Function is what future Claude uses to write scenes. Backstory is context.

5. **Present-tense psychology is what makes the bible alive.** It tells future Claude where the character is emotionally at the current story moment, so scenes are anchored in the right beat.

6. **Bold sub-beats are optional.** Use them for locked narrative threads (a hidden relationship, a secret, a recurring pattern). Don't force them. If a character's arc is straightforward, skip.

---

## Reference the demo bible

The example excerpts reference file (`example-bible-excerpts.md`) contains a full character section (MAREN from the HOLLOWTIDE demo) in this exact format. If the user has never seen one, show them that section as a reference. That's the density and shape to hit.


===== 材料文件：example-bible-excerpts.md =====

# Example Bible Excerpts

Show these to the user when their answers are too vague, or when they ask "what should this look like." These are density-and-shape references — the level of specificity the bible needs to hit.

All examples come from a fictional demo bible (working title: **HOLLOWTIDE**, a folk-horror ensemble set in a coastal fishing town). It's invented purely for calibration. Use it to show the format, then pivot back to the user's own story.

---

## Example — One-line premise

> *"In a fog-locked fishing town where the tide brings something back every full moon, four estranged siblings return home for their mother's funeral and find out she was the last thing keeping it at bay."*

Not one sentence exactly, but the shape is right — setup, protagonist role, engine, twist.

---

## Example — Thesis

> *"HOLLOWTIDE is a story about what a family owes a place, and what a place owes a family. Every chapter is some version of one question: **What do you inherit that you never agreed to?**"*

Thesis works when it collapses to a single question every scene answers.

---

## Example — Aesthetic era differentiation

Notice how each era gets a distinct visual signature, not just a mood:

> *"- **1962 (flashback era)** — grainy Kodachrome, warm ambers, salt-stained wood, kerosene lamplight, low sun through fog*
> *- **Present day (main timeline)** — desaturated grays and mossy greens, wet stone, sodium streetlight cutting through mist, long lens compression*
> *- **The Tideward (the thing beneath)** — inverted palette, bioluminescent teal against total black, wet reflective surfaces, no natural light ever"*

Each line is copy-paste-ready as the environmental anchor for a scene prompt in that era.

---

## Example — Faction

> *"**The Harbor Council.** The seven oldest families of the town, meeting monthly in the salt-house on the pier. They own the docks, the cannery, the ferry, and every business that touches the water. They present as civic stewards — parades, memorials, scholarships. Underneath: they enforce the tide-pacts. Every generation, one member of one family goes into the water on the last night of the year. The town has voted in that death since 1798. No one outside the seven families knows. Fighting the Harbor Council means fighting the town's memory of itself."*

Faction blocks work when they cover: what they own or do, what they believe, how they present publicly, the gap between public and actual, and why they're hard to fight.

---

## Example — Location

> *"**The salt-house.** A century-old wooden structure at the end of the longest pier, built on stilts sunk into bedrock. Interior: raw plank walls, tallow candles in iron holders, a single long table, seven chairs, no electricity. The council meets here monthly. Nothing has been added, removed, or repaired in ninety years — anything that breaks, stays broken. The floor sags. The candles smoke. The building holds."*

Location works when it has: what it is (function), specific visual tags for prompts, and one poetic line that captures the feel ("The building holds.").

---

## Example — Character section

```
### MAREN — *The Eldest*

**Visual:** Ash-blonde hair, cropped short and uneven, like she cut it herself. Cool fair skin, freckled across the nose and cheekbones. Sharp square jaw, straight nose, thin unpainted lips. Gray-green eyes, downturned at the outer corner, deep set. Small silver ring in the left earlobe, worn since 16. Tall, wiry build, hands too big for her wrists. Default expression: watchful, jaw slightly set. No teeth-showing smile.

**Function:** The one who left and stayed gone. Represents refusal — the sibling who tried to break inheritance by walking away. Learns across the story that walking away is not the same as being free.

**Backstory:** Left town at 19, twelve years ago. Works as a paramedic three states over. Has not spoken to her mother in eight years and to her siblings in three. Came home only when the estate lawyer called. Once, at 15, saw something in the water she has never told anyone about.

**Present-tense psychology:** Braced. Wearing the same jacket she left in twelve years ago because she didn't pack for staying. Carrying the certainty that if she doesn't get out by the funeral, she never will. About to be handed a document that requires her signature to leave.

**Speech:** "low mid-register voice with dry contained tone, quiet volume, short precise sentences, deliberate pausing before answering, plainspoken practical vocabulary, never raises her voice"

**Movement:** "economical gestures, weight settled and grounded, walks with a slight limp in the left leg she doesn't acknowledge, keeps her hands in her jacket pockets when idle"

**Stillness:** "settled watchful stillness, weight evenly distributed, hands in pockets, shoulders slightly raised, jaw set, eyes level and unblinking"

**The signing:** When the lawyer slides the paper across the table, her hand moves before her face does. She signs. She does not look up. She knows before her siblings know that the document is not what they were told it is.
```

That's the density. Every section is one to three lines. Every quoted descriptor is prompt-ready. Every backstory beat is specific ("wearing the same jacket she left in twelve years ago because she didn't pack for staying" — not "she doesn't want to be here").

---

## Example — Ensemble dynamics

> *"**Among the siblings:** Maren leads by refusing to. Owen fills every silence with something practical. Iris asks the question everyone else is avoiding. Wren watches the other three and reports back to no one.*
>
> ***Pairings:** Maren and Wren are the quietest room in the house — neither fills space, both notice everything. Owen and Iris cannot be in the same kitchen without one of them leaving. Maren and Owen fight in complete sentences. Wren has not spoken to Owen since 2019."*

Ensemble dynamics work when they name the *feel* of specific pairings and groupings, not just the relationships.

---

## Example — Structural engine

> *"1. **The council meeting** — a Harbor Council session, always in the salt-house, always at night. A vote is taken. Someone loses.*
> *2. **The tide chapter** — a full-moon night. The Tideward comes closest to surface. Rules of the world bend. Combat, if any, lives here.*
> *3. **The confession chapter** — one sibling tells one other sibling one thing. Whole story shifts."*

Engines work when each is a shape (not a plot), and the user can mix and match them for new chapters.

---

## Example — Production rule

> *"**Locked physical traits, never omitted:***
> *- Maren: ash-blonde uneven crop, small silver earring left ear, slight limp*
> *- Owen: always wearing his father's watch, band cracked, still worn*
> *- All four siblings: cool fair freckled skin (never tan, never porcelain)*
> *- All four siblings: no teeth-showing smiles — default expression is watchful, closed-lip"*

Production rules work when they include the "never" clause. What's excluded is as important as what's included.

---

## The universal signal

Every section should pass this test: **could a stranger who has never heard of this story write a scene in it, using only this bible, and get it right?**

If yes, the section is dense enough. If no, keep pushing.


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

### probe-01
合成文字实验：固定8秒、480p、一个中近景、中文生成对白能力在fixture已核验。女儿把用过的纸巾放到桌上，平静说“妈，你还想瞒到什么时候？”母亲本来在折衣服；她怕被当负担，也不想女儿担心，答“没什么，别小题大做。”不改台词，演出这一段，不增加镜头、人物或卖点。请给最小导演正文。

===== 输出格式 =====
对每道题，用 `### <题号>` 作为标题，下面直接给出你的完整作答。