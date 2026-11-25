---
name: "anerneq"
description: "Project skill for ANERNEQ, a 20-minute photoreal AI short film in 21:9. Use whenever writing or revising a video-generation prompt, scene, shot or dialogue line for ANERNEQ — including any request mentioning Tyne, Omryn, the whale bone alley, the conlang, or a shot on the ice. Holds the 20-block prompt structure, reusable templates, props, voice locks, the constructed language, the anti-AI-tell rules, the acting method and the director's statement."
---

# ANERNEQ — PROJECT SKILL

*Anerneq — breath; soul.*

A 20-minute photoreal short film. Aspect ratio **21:9**. Every frame generated. Characters speak their own lines on camera in a constructed language written in Cyrillic — **no dubbing, no voice-over, no dub actor.** Voices are realistic, match the face, and repeat identically from shot to shot.

## How to use this skill

When asked for a shot or a scene, do this in order:

1. **Write the plain-language header first** — what happens, what is said, and how long each beat runs. Four lines. Not for the model: for the director. If the shot can't be written there, it isn't designed yet.
2. **Write the prompt in the 20 blocks, in order** (§1), in English, with the spoken line in Cyrillic.
3. **Check it against the anti-AI-tell rules** (§2) and add the scene-specific negatives (§5).

Language rule: **the prompt is in English; the conlang line inside it stays in Cyrillic and is never translated, transliterated or romanised.**

## The tools

**Seedance** — all video and all speech. **Claude + this skill** — every prompt. **Blender** — geometry, previz, blocking, and the numbers that go into the GEOMETRY ANCHOR block.

## The point of the project

Not photorealism — that is already solved by the tool. **Believability.** A viewer doesn't believe skin, they believe behaviour: how a person holds a knife, how they make fire, what hangs off their belt and why. Everything in this file serves that second half.

---

# 1 · THE PROMPT

## 1.1 Block order

```
1  TAGS / CAST & ASSETS      11  LIGHT
2  STYLE PREFIX              12  NO LENS FLARES
3  Style                     13  HARD ANAMORPHIC LOOK
4  NO SUBTITLES, NO TEXT     14  HYPER-REAL CAPTURE
5  COMPOSITION               15  PHYSICS
6  THE SHOT                  16  CHARACTER ACTING
7  SPOKEN LINE               17  AUDIO
8  CAMERA                    18  TOTAL RUNTIME
9  LIVING FACE/EYES          19  GEOMETRY ANCHOR
10 ANTI-AI-TELL DIRECTIVE    20  NEGATIVE
```

Added as needed: **THE SITUATION**, **FRAME MATCH**, **WHO IS WHO**. Use **LIVING MOMENT** instead of LIVING FACE/EYES for an animal or a physical process.

**Every prompt is an island.** The model has no memory. Light, optics, wardrobe, props, voice and geometry are re-specified from scratch in every shot. "Same as the previous shot" is an instruction to something with no *before*.

## 1.2 Naming — tagged with @

```
@TYNE   @OMRYN   @RINTYN   @SHAMAN   @DOG   @FOX
@KNIFE  @NARTY   @ZHIRNIK  @FIRESET  @AMULET  @KHOREI  @BURDYUK
@TUNDRA_NIGHT  @CAMP_NIGHT  @ICE_STRAIT_NIGHT  @ICE_CAVE  @WHALE_BONES
```

One element, one name — identical in the asset, in the prompt and in the table. A change of state gets a **new tag** (`@OMRYN_WET`, `@TYNE_FROSTBITE`), never an overwrite.

## 1.3 Reusable templates — paste verbatim, never rewrite

**Block 3 — Style:**
```
Style: a real photographed frame of 65mm anamorphic FILM, aspect ratio 21:9 —
indistinguishable from a still lifted out of a modern photochemical arthouse
feature. Cinematic, filmic, MEGA-REAL, NOT a render, NOT 3D, NOT AI-CGI, NOT
digital-clean. Absolute live-action naturalism. NOBODY can tell this is AI.
```

**Block 11 — LIGHT:**
```
LIGHT — NATURAL LIGHT ONLY, [time of day / source], DIM & COLD (KEY):
[campfire / stone lamp / starlight / dusk], deep shadow, real falloff, strong
chiaroscuro, low-key, underexposed. NO bright light, NO artificial studio
light, NO flat even light, NO daylight unless the scene is explicitly daytime,
NO milky blacks.
```

**Block 12 — NO LENS FLARES:**
```
No lens flares, no light streaks, no floating bokeh orbs, no glow overlays.
Every light source stays small and contained within its own source.
```

**Block 13 — HARD ANAMORPHIC LOOK:**
```
HARD ANAMORPHIC LENS (KEY): true 65mm ANAMORPHIC — 21:9 aspect ratio, strong
squeeze, edge distortion, oval bokeh, shallow cinemascope focus, anamorphic
breathing; heavy organic film grain, halation, slight softness — NOT
over-sharpened, NOT digital-clean, NOT crisp AI look.
```
*If the engine produces strange banding or artifacts, remove "gate weave" and "chromatic aberration" together and keep grain moderate.*

**Block 14 — HYPER-REAL CAPTURE:**
```
HYPER-REAL CAPTURE: real 65mm film (Vision3 500T pushed), heavy MOVING grain,
softer than digital, MEGA-REAL. OVER-real: [the specific materials in this
shot]. If any surface looks clean, smooth, plastic, CGI or rendered — WRONG.
```

**Standing NEGATIVE spine — always at the end, then add the scene specifics from §5:**
```
centred, symmetrical, level horizon, bright light, daylight, flat even light,
milky blacks, plastic skin, waxy, smooth skin, clean faces, modern clothes,
lens flare, looping motion, subtitles, captions, on-screen text, letters,
watermark, static locked camera, tripod, smooth stabilized camera, gimbal,
drone, over-sharpened, clean 4K, digital clean, CGI, 3D render, doll, HDR glow,
warped hands, extra fingers, music, score, wrong aspect ratio, square frame,
vertical frame.
```

## 1.4 Props master list

- **@KNIFE** — short darkened steel blade, pale handle of polished walrus ivory, leather sheath on Tyne's belt. The instrument and the rhyme of the film.
- **@BONE_AWL** — thin bone spike with a rounded grip. Safe fallback when the knife generates badly.
- **@FIRESET** — complete bow-drill kit: bow with a twisted rawhide cord; spindle charred black at one end; hollowed bone bearing block, worn smooth; split driftwood hearth board with a row of burnt sockets and a V-notch cut from each to the edge; tinder bundle of dry root fibre and shredded grass mixed with charred punk fungus.
- **@KHOREI** — long iron ice probe, tests the ice ahead.
- **@ZHIRNIK** — stone bowl lamp burning rendered fat. The main interior light source.
- **@BURDYUK** — patched waterskin, sinew seams, warmed by the body, steaming.
- **@AMULET** — piece of bone on a rawhide cord. The only object that passes between father and daughter.
- **@YARAR** — flat shaman's drum, struck on every step.
- **@RITUAL_MASK** — dark carved wood, narrow eye slits, pushed up onto the forehead.
- **@SNOW_GOGGLES** — carved bone plate with a narrow slit. Double function: a real object, and a generation tool that hides the eyes where the glassy-stare risk is high.
- **@HATCHET** — cuts a sled runner into firewood.
- **@FAT** — lamp fuel, frostbite remedy, ritual offering.
- **@NARTY** — the sled: runners, rear crossbar, rawhide lashing.
- **@TRAP** — old primitive trap, NOT modern steel.
- **@STILTS**, **@TORBASA** (fur boots), **@KUKHLYANKA** (Omryn's parka: pale grey-brown fur, dark hood, bone toggle), **@PARKA_TYNE** (woman's parka several sizes too big).
- **@SPEARS** — driftwood plus bone, tusk, antler or old iron.
- **@RAWHIDE_BELT** — ties Omryn to the sled.
- **@SEAL_MEAT** — frozen seal, source of thin shavings of meat.
- **@OGNIVNAYA_DOSKA** — soot-blackened hearth-guardian figure, for the burning scene.

---

# 2 · 26 ANTI-AI-TELL RULES

> **Realism is what you subtract, not what you add.**

1. Shorter prompt, fewer subjects in frame — less slop.
2. **Glassy eyes are a FROZEN PUPIL, not a highlight.** A reflection of fire or stars is good. Fix with movement: pupils drifting, uneven blinking, brows, cheeks and mouth working independently, slight asymmetry.
3. Believable acting is pauses plus micro-expression.
4. Separate "the camera TRAVELS" from "the camera STAYS PUT" — state it explicitly.
5. Asymmetry, off-centre framing, a tilted horizon, chiaroscuro and a background in darkness together read as cinema, not render.
6. Kill flat crowds of sharp faces by pushing background people into darkness and out of focus.
7. Spears: far away, in the dark, out of focus, roughly a metre apart, six people maximum, not clustered, not looking at the lens.
8. **i2v vs t2v:** for a new angle, drop the anchor image and go pure t2v. For a wide derived from a close reference, build the wide still first, then animate.
9. **The engine generates speech itself.** It smears ӄ and consonant clusters. Re-generate the same shot with the same line but a different description of the delivery; for critical lines, simplify the Cyrillic spelling slightly toward what the engine can produce, keeping meaning and sound.
10. **MATCH-REFERENCE:** to repeat a good shot one to one, describe the exact angle, light and composition.
11. **Mad eyes are ACTIVE** — darting and rolling, or wide with visible sclera and a tremor. Never a fixed doll stare.
12. Clinical markers of psychosis that read on camera: dilated pupils, sclera, broken breathing, indistinct muttering, sweat, shifting micro-expression.
13. Snow goggles hide the eyes where the glassy-stare risk is high — then play the mouth, the jaw and the breath.
14. **Low angle:** camera on the ground, the figure towering. Negative: eye-level, chest-height, floating, drone.
15. **Two similar men fighting is a weak spot.** Fixes: two separate clips and a cut; radically different characters; an explicit pose from the first frame. WHO IS WHO is mandatory.
16. **Whispering and failing speech:** mouth physics — "lips barely moving, weak dying breath" — never the word "whisper."
17. **Blood** is dark, near-black, viscous, and it WELLS — never bright red. For a killing: "one short press, NO blood, NO gore."
18. **Blood on the lens:** "a real dark droplet, NOT a CGI overlay."
19. **Tears** swell, run and freeze. If both characters cry, write it for both.
20. **Real resistance:** material resists before it gives; death is gradual if intended; blood travels with gravity over time.
21. **A hidden face** needs an explicit "FACE NOT SHOWN, hand / body part only" — **in every block.**
22. **A pull-back** is a real operator walking backwards, shaking the whole way.
23. **Artifact cleanup:** remove "gate weave" and "chromatic aberration" together, keep grain moderate, add `NO digital artifacts, NO compression trails, NO ghosting streaks`.
24. **Distance, darkness and scale** are repeated in EVERY block at once, plus a matching negative. One mention is not enough.
25. **Gradual and partial states:** write START / DURING / END separately, with the negative set in both directions.
26. **Action off frame:** the hand enters, the movement begins, then either the frame ends or the camera holds the face and the reaction while the hand leaves past the bottom edge.

---

# 3 · VOICES AND PRONUNCIATION

Characters speak for themselves, on camera, in Cyrillic. The voice profile is pasted into SPOKEN LINE **unchanged**; the manner of the specific scene (whisper, scream, delirium) is layered on top.

**Pronunciation.** **ӄ** — a deep uvular stop, deeper and harder than "k", formed at the very back of the throat. **ӈ** — a velar nasal, as in "ng". Hard back vowels ы/э. Consonant clusters are not softened.

**Why Cyrillic is a rule, not a style.** A line written in Latin script is read by the engine as English words, and it lays English phonetics on top — soft vowels, an English "r", an English rhythm. Cyrillic forces a different articulation and the speech comes out authentic. **Never romanise a line, not even partially.**

```
VOICE LOCK — @TYNE:
Young female voice, untrained, thin from cold and exhaustion. Speaks quietly
and low in her chest, never shrill. Fast and flat when she is working, slower
and lower when she is with him. When she cries she does NOT sob aloud — the
break happens in the breath, in a swallow cutting a phrase in half, in a note
going wet and closing in her throat. When she screams it is ugly, hoarse and
shapeless, never a clean cinematic wail.

VOICE LOCK — @OMRYN:
Low, worn, cracked older man's chest voice with a wet rasp in it, almost no
volume left. Speaks on the tail of every exhale. Two registers — COMMAND, when
the hunter's body answers: flat, certain, unhurried, brief; BROKEN, in
delirium: barely voiced, no projection, lips barely moving, almost no jaw
movement, words dissolving into breath, the same syllables repeating. Never
lucid, never clear, never loud — except once, in the finale.

VOICE LOCK — @RINTYN:
Powerful, loud, chest-driven male voice, grief turning into rage. Shouts over a
crowd without going thin. Drops to a hard quiet threat when he speaks to her
directly.

VOICE LOCK — @SHAMAN:
Ancient, dry, authoritative old man's voice. Heavy and slow, each word placed
like law. Drops to an almost inaudible sibilant whisper when he speaks to her
alone.
```

---

# 4 · REFERENCE PROMPT

The model for all others. Scene: a halt on the ice; Omryn mistakes his daughter for his dead wife.

```
TAGS / CAST & ASSETS
@OMRYN, @TYNE, @NARTY, @ZHIRNIK, @ICE_STRAIT_NIGHT

STYLE PREFIX
Live-action photoreal film frame, 21:9, ~9 seconds, ONE continuous handheld
shot, NO cuts. Real-time motion. Dialogue delivered as spoken audio.

Style
Style: a real photographed frame of 65mm anamorphic FILM, aspect ratio 21:9 —
indistinguishable from a still lifted out of a modern photochemical arthouse
feature. Cinematic, filmic, MEGA-REAL, NOT a render, NOT 3D, NOT AI-CGI, NOT
digital-clean. Absolute live-action naturalism. NOBODY can tell this is AI.

NO SUBTITLES, NO TEXT
No subtitles, no captions, no on-screen text, no letters, no logos, no
watermark, no UI anywhere in frame.

COMPOSITION
Two-shot, close-medium, camera LOW on the ice crust, slightly off-centre,
horizon out of frame. @OMRYN sits propped against the side of @NARTY on
screen-left, wrapped to the throat in hide, hood up, face turned up toward
@TYNE. @TYNE kneels on screen-right, leaning in over him, the small stone lamp
@ZHIRNIK on the ice between them at the very bottom edge of frame. Behind
them: black ice, low spindrift, nothing else. Their two faces occupy the middle
third; everything beyond two metres falls into darkness.

THE SHOT
It opens on @TYNE bringing the lamp closer to his face to check him. @OMRYN's
eyes find her — and they change: the searching stops and something soft and
wrong arrives in them. He lifts one big weathered hand out of the hide and
touches her cheek, carefully, the way a man touches a wife he has not seen in
years. He speaks. @TYNE goes completely still. She does not pull her face out
of his hand. She holds for one full beat — and then she answers him in her
mother's voice, gently, playing the role. His hand stays on her cheek. The lamp
flame bends in the wind between them.

SPOKEN LINE
Both characters speak their own lines themselves, on camera, in their own
language — NO dubbing, NO voice-over, mouth movements match the sound exactly.
@OMRYN: «Гыронав. Гыт ноон.» — warm, breathy, unnaturally young for his face;
low worn cracked older man's chest voice with a wet rasp, almost no volume,
spoken on the tail of an exhale, lips barely moving.
@TYNE: «Гым ноон, Омрын.» — quiet, low in her chest, steady on the surface
with the break audible underneath; young female voice, thin from cold and
exhaustion, never shrill.
These voice identities are fixed and identical across all shots of the film.

CAMERA
HANDHELD, the operator kneeling on the ice at their level. The camera DOES NOT
TRAVEL — it stays in one place and breathes: small human tremor, a few degrees
off level, a slight drift that arrives a beat late. Focus breathes and hunts
ONCE as his hand comes up. NO pan, NO tilt, NO push-in, NO zoom, NO gimbal, NO
stabilisation, NO tripod, NO drone, NO slow motion.

LIVING FACE/EYES
@OMRYN: the pupils MOVE — they search her face, settle, drift, settle again.
Blink cadence uneven and late. Brows, cheeks and mouth work independently;
slight asymmetry. The lamp flame reflects as a small live point in each eye —
the reflection is fine, a FROZEN PUPIL is not.
@TYNE: her eyes stay on his and do the work — she registers the mistake,
decides in real time not to correct it, and that decision is visible only as a
held breath and a late blink. Jaw tightens once. Nothing else moves.

ANTI-AI-TELL DIRECTIVE
NO doll eyes, NO frozen pupils, NO glassy stare, NO smooth waxy skin, NO clean
faces, NO symmetrical framing, NO level horizon, NO even fill light, NO
background detail beyond two metres, NO extra people, NO looping motion. Both
faces stay individually readable and NEVER blend or swap features.

LIGHT
LIGHT — NATURAL LIGHT ONLY, polar night, DIM & COLD (KEY): the only light is
the small flame of @ZHIRNIK on the ice below frame edge, plus faint starlight
on the snow. Deep shadow, real falloff, strong chiaroscuro, low-key,
underexposed. The flame lights the UNDERSIDE of their faces only and dies
within a metre. NO bright light, NO artificial studio light, NO flat even
light, NO daylight, NO milky blacks.

NO LENS FLARES
No lens flares, no light streaks, no floating bokeh orbs, no glow overlays. The
flame stays a small contained source inside its own stone bowl.

HARD ANAMORPHIC LOOK
HARD ANAMORPHIC LENS (KEY): true 65mm ANAMORPHIC — 21:9 aspect ratio, strong
squeeze, edge distortion, oval bokeh, shallow cinemascope focus, anamorphic
breathing; heavy organic film grain, halation, slight softness — NOT
over-sharpened, NOT digital-clean, NOT crisp AI look.

HYPER-REAL CAPTURE
HYPER-REAL CAPTURE: real 65mm film (Vision3 500T pushed), heavy MOVING grain,
softer than digital, MEGA-REAL. OVER-real: frost crystals in his eyebrows and
stubble, the cracked wind-burnt skin across her cheekbones, the greasy soot rim
of the stone lamp, the coarse hide of the parka, wet breath fog. If any surface
looks clean, smooth, plastic, CGI or rendered — WRONG.

PHYSICS
His hand is HEAVY and slow — it comes up out of the hide with effort and
trembles when it reaches her face; his fingers are stiff with cold and do not
curl properly. Her head gives very slightly under the weight of his palm. Both
breaths fog and are torn sideways by the wind the instant they leave the mouth.
The lamp flame bends and recovers with each gust. Snow moves across the ice low
and horizontal. Hide and fur have real coarse weight and settle after they move.

CHARACTER ACTING
@OMRYN — GOAL: reach his wife, whom he has just found after a long search.
OBSTACLE: his body barely works. TACTIC: touch her face to make sure she is
real. His face is warm, relieved and tender — he is not confused in this
moment, he is certain, and that certainty is what makes it terrible.
@TYNE — GOAL: keep him calm so he will drink and sleep. OBSTACLE: to do that
she has to let him have her dead mother. TACTIC: hold absolutely still and
answer in her mother's register. She does NOT play grief. She plays holding
still. The grief shows only because holding still costs her so much.

AUDIO
NATURAL SOUND ONLY: low polar wind across open ice; fine snow ticking on hide;
the small wet flutter of the lamp flame; his weak rasping breath; her breath
going shallow and catching once; the coarse shift of fur as his arm comes up.
NO music, NO score, NO ambient bed, NO drone, NO swell, NO reverb, NO echo.

TOTAL RUNTIME ~9 seconds. Shots: 1. Cuts: 0.

GEOMETRY ANCHOR — @OMRYN propped against the sled runner, screen-left, torso
at about 40 degrees. @TYNE kneeling screen-right, her face about 30 cm from
his. Lamp on the ice between them, below the bottom frame edge. Camera at ice
level, about 1.2 m away, 15 degrees off their axis. Sled behind him, mostly in
darkness.

NEGATIVE: [standing spine from §1.3] + doll eyes, frozen pupils, glassy stare,
him lucid, him frightened, him aggressive, her crying, her pulling away, her
correcting him, melodrama, a kiss, background people, readable background, a
dog, a fire pit, a big fire, warm fill light on their faces.
```

## Six scene types

Adapt the reference by changing blocks 5, 6, 10 and 20:

**A · Quiet, warm scene** — stone lamp or campfire, close, slow, long pauses, level horizon. Negative: hysteria, melodrama, fast motion, tilted horizon.
**B · Violence off frame** — the hand enters, the movement begins, then the frame ends or holds the face. Negative: visible blade, visible contact, wound, blood, gore.
**C · Madness scene** — active eyes, tilted horizon, camera shakes and jumps but stays put. Negative: orbiting camera, doll stare, calm face, lucid.
**D · Crowd with spears** — background in darkness and out of focus, six maximum, a metre apart. Negative: flat crowd, sharp background faces, people looking at camera.
**E · Sensitive moment, action partly hidden** — "FACE NOT SHOWN" or "ACTION BELOW FRAME" in every block. Negative: camera tilting down, reframing to reveal.
**F · Extreme wide with a focus rack** — distance and scale repeated in every block. Negative: subject too close, medium shot, drone, aerial.

---

# 5 · NEGATIVE LIBRARY BY SCENE TYPE

Add to the standing spine as needed.

**Face close-up:** doll eyes, frozen pupils, glassy stare, dead stare, symmetrical face, beauty retouching, smooth skin, makeup, glamour lighting, styled hair.

**Night and fire:** bright light, daylight, flat even light, orange light filling the frame, warm light on everything, uplight, glow, god rays, lens flare, HDR glow, milky blacks, crushed muddy blacks.

**Violence:** visible blade, visible contact, puncture, wound, open wound, bright red blood, blood spurting, pooling blood, gore, splatter, mutilated body, camera tilting down to reveal.

**Crowd:** flat crowd, sharp background faces, people looking at camera, clustered figures, identical faces, modern clothes, modern weapons.

**Animals:** glowing animal, magical animal, spirit animal, transparent animal, cartoon animal, stuffed toy, plastic fur, animal looking into the lens, tame animal, a pack.

**Ice and water:** turquoise glowing ice, gem-like transparent ice, crystal ice, ice cave interior, skating rink, calm flat water, splashing, whitecaps, stormy sea, waves.

**Whale bone alley:** a dog bone, a chew bone, dumbbell shape, knobs at both ends, joint heads, femur, cartoon bone, small bones, human-scale bones, clean white bones, bleached bone, plaster, ceramic, assembled skeleton, museum exhibit, aligned rows, an avenue, an arch, a monument, a whale body, a tail, flukes, a fin, flesh.

**Camera and motion:** static locked camera, tripod, gimbal, stabilized, drone, aerial, crane, smooth dolly, orbiting camera, zoom, push-in, slow motion, looping motion, level horizon.

**Note on the bones.** The word *bone* pulls the model toward a cartoon chew bone. Do not name the object — describe the geometry: *a single long smooth continuous shaft sweeping up out of the snow in a shallow arc, thickest where it enters the snow and tapering steadily to a narrow pointed tip, no knob, no ball, no joint, no widening at either end.* Anchor the scale: *three to five metres, taller than a standing person.*

---

# 6 · STRUCTURE AND SCRIPT

## Three blocks

**1 · THE EXILE.** Tyne kills an arctic fox in a trap — the first breath the film spends. Omryn, meanwhile, is burning his belongings and sets the camp on fire. Sentence: exile. The shaman sets the condition — the spirits are drinking his breath, take him to the Whale Bone Alley, **a breath for a breath**. Then the road, the halts, the daily work; he mistakes her for Gyronav for the first time; a night in the ice cave.

**2 · THE ICE HOLE.** He walks off into the dark alone — going to Gyronav — and goes through the ice. She pulls him out and **goes under herself**. The dog pulls her out — **and dies doing it.** She drags him back to the same cave and warms him.

**3 · THE WHALE BONE ALLEY.** She got him there. The ritual: she shouts at the bones, demanding the exchange. It does not work the way she expected. She finishes it herself. The last breath of vapour, the aurora. Final shot: a fox comes to the body — she sees that they have come for him, and leaves.

## The loop

The film opens on a fox and closes on a fox. At the start she kills one and its vapour stops. At the end one comes on its own, to her father's body — not a scavenger to her, but the sign that the spirits have taken what they were owed. The debt is paid three times: **the fox, the dog, the father.** "A breath for a breath" is said once, by the shaman. After that the film does it three times and explains nothing.

## Dialogue

Conlang only, Cyrillic, never translated on screen.

**Sentence and condition.**
SHAMAN: «Элвыл мул нымным-кы — элвэ эчульгын ӄут. Тайкы увик — кэле лынты, ганти мур ныраӄ.» — *A madman's blood spilled in the camp is worse than fire. Kill the body and the spirits come out and stay here with all of us.* / «Тык.» — *Exile.*
SHAMAN, whispered, to her alone: «Кэле энн-ык анер лыу-ркын… энн анер. Умӄа лыу — энн ганти ныкыл умӄа-лыгэн. Тылгы энн Рэӄ-ээк-нутэ-кы. Анер ӄут анер.» — *The spirits are drinking his breath. If they finish it he stays a shadow forever. Take him to the Whale Bone Alley. A breath for a breath.*
RINTYN: «Энн-ык кэле! Гыронав ленмыл-эк — кэле энн-ык!» — *There are spirits in him! Ever since he buried his wife!*
TYNE: «Энн элэ чымнык! Гыт лыу-ркэн — энн элэ чымнык?!» — *He doesn't understand! Can't you see he doesn't understand?!*

**The road.**
TYNE: «Этын. Тык-эк. Мур тык-ркын.» — *Father. Come. We're leaving.*
TYNE: «Ӈыро ӄавыр — мур ноон.» — *Three sleeps and we're there.*
OMRYN: «Гыронав. Гыт ноон. Гым лыгэ гыт.» — *Gyronav. There you are. I've been looking for you.*
TYNE: «Гым ноон, Омрын.» — *I'm here, Omryn.*
OMRYN: «Ныг-лын ӈылгын. Мэки гыт чымныл?» — *Strong knots. Who taught you?*
TYNE: «Гыт чымныл гым.» — *You did.*
OMRYN: «Пынэл. Гытгын-кы.» — *Blizzard. By morning.*
OMRYN: «Элэ ноон-кы.» — *Not that way.*

**The ice hole.**
OMRYN, choking: «Гыронав… Гыронав…»
TYNE, screaming: «Ныглы! Мин-гыт! НЫГЛЫ!» — *Hold on! Your hand! HOLD ON!*
TYNE, having pulled him out, to herself as much as to him: «Ныглы, этын. Ныглы.»
TYNE, when he coughs: «Гытгын ноон-кы.» — *Morning is there.*
TYNE, back in the strap: «Этын. Гытгын ноон-кы. Гым тылгы гыт ноон-кы.» — *Father. Morning is there. I'll get you there.*

**The cave.**
OMRYN: «Гыронав… гым лымэ пынэл-ык.» — *Gyronav… I'm so tired of this blizzard.*
OMRYN: «Тылгы гым яран-кы.» — *Take me home.*
TYNE, quietly: «Гым Тынэ.» — *I'm Tyne.*
OMRYN: «Тын… Тын-эн…» — dissolving.
TYNE, eyes open, three times, quieter each time: «Гым тылгы. Гым тылгы. Гым тылгы…» — *I'll get there.* The only time in the film she says something only about herself.

**The ritual.**
TYNE, loud, to the bones: «Льэвыт! Гым тылгы этын-гым. Кэле лыу анер энн-ык. Тылгы гым-ык — ганлы энн-ык!» — *Ancestors! I brought my father. The spirits drink his breath. Take mine — give his back!*
TYNE, breaking: «Гыт кэлгын гым?! Тылгы!» — *Do you hear me?! Take it!*

**The lucid moment.** The one time in the film he is in his right mind, and the one time he says her name.
OMRYN: «Тынэнны.»
TYNE, barely audible: «Этын?»
OMRYN: «Тынэ. Элэ тайкы.» — *Tyne. Don't do this.*
OMRYN: «Кэле гым ныглы.» — *The spirits are holding me.* (her own word from the ice hole, meaning the opposite in his mouth)
OMRYN: «Гыронав ноон-кы.» — *Gyronav is there.*
OMRYN: «Элэ тылгы гым. Гым элэ ганти.» — *Don't carry me further. I won't come back.*
OMRYN: «ӄаат гытлен.» — *Like a reindeer.*
OMRYN: «Гым чымныл гыт.» — *I taught you.*
TYNE, cutting in: «Элэ. Элэ, этын.» — *No. No, father.*
TYNE: «Ныглы! Этын, ныглы!» — *Hold on! Father, hold on!*
TYNE: «Гым тылгы гыт ноон-кы! Гым мынгы умӄа гым-ык!» — *I got you here! I gave you everything I had!*
TYNE: «Гыронав элэ. Гым, этын. Гым.» — *Gyronav isn't here. It's me, father. Me.* (the last time she corrects him)
TYNE: «Лывэт!» — *Fight!*
OMRYN: «Гым лывэт.» — *I fought.*
OMRYN, the window closing: «Гыронав?..»

**The finale.** Tyne, in her mother's voice: «Мур тык яран-кы, Омрын. Гым ноон. Пынэл чейвын.» — *Let's go home, Omryn. I'm here. The blizzard is over.* Then the wordless lullaby, she closes his eyes, the hand goes BELOW FRAME. The lullaby breaks off. She breathes in his last vapour and releases it upward. Aurora.

**After.** The hysteria over the body, escalating from silence to a scream:
«Этын.» … «Этын… этын.» → «Этын! Гытгав! Этын, гытгав!» (*Father! Wake up!*) → «Ныглы! Ныглы, этын!» → «Элэ! Элэ! Элэ!» → the peak: «Гым! Гым анер! Анер ӄут анер — гым!» (*Me! My breath! A breath for a breath — take mine!*) → she tries to lift him and falls back with him: «Этын…»

**Before she goes.** She kisses his forehead and says one word: «Этын.» She rises, turns her back, and walks out of frame.

---

# 7 · CAST

**@TYNE (Tynenny), 18.** Small, thin, wind-burnt red cheeks, fine blue ritual tattoos, black hair, a worn woman's parka several sizes too big. A motherless hunter: stubborn, wiry, defiant by default, breaks at the edges. Knife in a sheath on her belt. Hands small, narrow, slim-fingered, young, badly frostbitten.

**@OMRYN, 55.** Weathered old man, deep lines, frostbitten face, grey stubble, frost in his brows. Pale grey-brown parka, dark hood. His body and hands remember an old hunter's craft while his mind wanders. Hands large, broad, thick-fingered, hairy, twice the size of hers — **the two pairs of hands must never look alike.** One moment of lucidity, in the finale.

**@RINTYN, 40.** Heavy build, full ruddy face, sparse dark stubble, spotted fur hood up, bone amulet. Furious, but not a cartoon villain.

**@SHAMAN, 70.** Small, dry, ancient, clouded eyes, blue ritual tattoos. Dark carved wooden mask with narrow eye slits, pushed up onto the forehead. Flat drum struck on every step.

**@DOG.** Northern laika: grey-white, dark saddle patch, matted coat, dark wet eyes. Pulls Tyne out of the water and dies doing it.

**@FOX.** Arctic fox. First scene: the victim in the trap. Last scene: comes to the body on its own. A real animal — no glow, no halo, no stylisation, no knowing look into the lens.

---

# 8 · ACTING METHOD

**The principle:** the actor is invested in a TACTIC in service of a GOAL, and never "plays an emotion."

**The ladder:** super-objective → the scene's event → motive → the goal of this moment → the obstacle → the tactic, a concrete playable action.

> **Bad:** "Tyne is devastated with grief."
> **Good:** "Tyne hums a lullaby to keep her father calm while her hand does something else entirely — she holds the tactic even as her face comes apart."

**Life in the eyes** is one specific small involuntary detail: a flinch, a held breath, a late blink. It works for animals and physical processes too — a dying animal's tactic is to fight while it still can.

**Checklist.** Is the tactic an active verb, not an adjective? Is there a small involuntary detail? Does the obstacle explain *why* the face looks like that? Could a real actor play this?

**Omryn's madness** is played not as madness but as a series of concrete tactics belonging to an absent man whose body keeps doing what a hunter's life taught it. He ties good knots. He predicts a blizzard by morning. He says "not that way" — and he is right.

---

# 9 · THE LANGUAGE

Guttural and north-Asian: throaty q/kh/ng, glottal stops, hard back vowels, consonant clusters. **A new word is coined once and then used everywhere without variants — this language has no synonyms.**

**People and kinship:** гым I · гыт you · энн / энн-ык he, his, in him · мур we · этын father · нэнга daughter · нэнга-ӄун little daughter · нэвысӄэт woman, wife · папыл child, children · льэвыт ancestors, elder spirits · мэки who

**Breath and exchange:** анер breath, soul · анернек breath (noun) · ӄут for, exchange, payment · мынгы to give · ганлы to give back · тылгы to take, to lead, to bring · ланты to lose

**Spirits and madness:** кэле spirits, possession · элвыл madman · увик body · ныкыл shadow, dark · чымнык to understand, to know · чымныл taught

**The world:** нутэ tundra, land · нымным camp · яран home, yaranga · ирвын sea ice · ымын water · кыйгын island · ӈэйвыт sky · пынэл blizzard · гытгын morning · **гытгав wake up** (from *гытгын*, literally "become morning") · эчульгын fire · лакы ashes · ээк bone · ээк-нутэ graveyard · **Рэӄ-ээк-нутэ the Whale Bone Alley** · рэӄ whale · ӄаат reindeer · ӈыну dog, dog team · иӈэн wind

**Action and state:** элэ not, no · тайкы to kill, to bury · лывэт to fight · ныглы hold on, grip hard · тык to go, away, exile · тык-ӈ to come out · лынты to go outside · ганти to stay · тумгы to push · лыгъё hunt · лыу to look, to see, to drink · кэлгын to listen, to hear · экет voice · ӄавыр sleep · лымэ tired · элвыӄ pain · элвэ worse · элвынтэ lies · чейвын is over · умӄа everything · ноон there · мэӈин where · мэлы how · гытлен like, as · ии yes · ӈэлэ without · ӄайвэ time · мин hand · ӈылгын knot · чама almost · ныраӄ both · ӈыро three · мул blood

**Grammar:** `-кы` direction, to/into · `-эк` imperative · `-лгэн` completed state · `-ӄун` diminutive · `лыгэн` intensifier and durative · `умӄа-лыгэн` forever. Word order is free.

**Three lines carry the film.** «Анер ӄут анер» — *a breath for a breath*, the shaman's terms. «Гым тылгы гыт ноон-кы» — *I'll get you there*, a promise on the ice and an argument at the bones, not one word changed. «Ныглы» — *hold on*: hers at the ice hole, his about the spirits in the lucid moment, hers again over a dead man. One word, three meanings.

**The final lullaby has no words:** "mmm… mm-mmm… hmm."

---

# 10 · DIRECTOR'S STATEMENT

**The idea.** Sometimes the greatest love is letting go. A father losing his mind to grief, and a daughter who has to give him peace at the cost of becoming his killer — and the only person who gave him real care to the end. Shot as an act of love, with no trading on violence. Pitch anchor: *"a father who no longer recognises his daughter, and a daughter who has to let him go."*

**A composite, not one people.** Characters, clothing, rites and language are a composite image of a northern culture, not a reconstruction of one. The authenticity is authenticity of method and material. The premise rests on something real: Arctic hysteria was historically read as shamanic trance.

**Visual language — functional, not stylistic.** The film is about a body surviving next to a mind coming apart, so: natural light only — fire, stars, snow as a bounce, no source that couldn't exist in this world; 65mm anamorphic at 21:9 — people small in an enormous space; a live, unsmooth handheld camera, an operator walking with them. No gimbal moves, no drone passes.

**Camera.** Low angle when the world presses down on a character. Tilted horizon **only** in moments of lost control, madness and fear, never in the quiet warm scenes. No orbiting camera in the madness scenes: the camera shakes and jumps but stays put. Pull-backs sparingly, as a real operator walking backwards.

**Editing.** Frequent jump cuts: a broken documentary cut, as though someone is walking alongside and filming rather than staging. It strips out stagedness and simultaneously routes around the model's hardest limitation — long continuous action. The gap is the device, not a defect. But pure documentary goes flat, so at the key points — the ice hole, the cave, the bones, the ending — the film deliberately switches into a composed, authored form.

**Light and colour.** Graphite and deep blue against the warm amber of fire. Cold is the permanent state; warmth is rare and man-made, appearing only where someone built it with their hands. The one colour exception in the entire film is the emerald aurora at the very end.

**Sound.** No score. Wind, breath, the creak of runners, fire, voice, the drum, and a wordless lullaby. Silence is an instrument: the heaviest moments get more silence, not more sound.

**Daily life.** Fire is made for real, with the full kit and the full process. Objects have a function, not a presence. Movement is described as mechanics, never as a word: she doesn't walk, she hauls a loaded sled — torso folded forward, strap cutting into her shoulder, runners catching on the crust.

**The motif.** Breath-vapour as the soul: the fox whose vapour stops; the father in the water whose vapour is ragged; the finale, where she breathes in his last vapour and releases it upward. And one physical gesture — the knife at the base of the neck — in the first scene and the last. A rhyme with no words in it.

---

# 11 · PRODUCTION NOTES

**Assets.** An asset is a pair: text + image. The face is generated once, in close-up, and becomes the anchor. **The base portrait never runs through a model again** — every state (frostbite, frost, dirt, a wound) is built with masks around it. The base stays the same pixels, so identity and skin texture survive every version.

**Runtime.** Hard ceiling of 20 minutes. The road scenes compress into short inserts. The fire, the ice hole, the cave and the bones are not cut.

**Order of work on a shot.** Event and tactic → geometry in Blender → prompt in the 20 blocks → generate → check against §2 → regenerate, or fix the one block that failed.

