# Firefly prompts – Bromita face assets

Owner: Firefly (graphic design) · Requested by: PM · Approved by: PO

Source image: `assets/source/bromita.png` (443×554, blurry avatar crop with a circle mask
and a green status badge over the lower-right jaw).

## Firefly settings

- Tool: Firefly web → **Generate image**
- Model: **Gemini 3 (w/ Nano Banana Pro)**
- Reference images: upload `assets/source/bromita.png`
- Aspect ratio: **Square (1:1)**
- Resolution: **2K**
- Generate 4 variants, then pick the one that looks most like him. Likeness matters more than polish.

---

## Prompt 1 – Base portrait (the animation master frame)

```
Use the attached photo as a strict identity reference. Recreate this exact same man as a clean, high-resolution, photorealistic studio portrait. Preserve his identity exactly: same face shape and proportions, same eyes, eyebrows, nose, ears, hairline, skin tone and natural skin texture. Do not beautify, slim, smooth, age or stylize him.

Keep these features exactly as in the reference: short light-brown hair, short on the sides and slightly receding at the temples; thick black rectangular glasses with the same frame shape and thickness; short, even light-brown beard and moustache with the same density and shape.

Fix the problems of the source photo: remove the circular avatar crop, the dark corners and the green check-mark badge completely. Rebuild the hidden lower-right part of the jaw, beard and chin naturally so it matches the left side. Remove blur and compression artifacts.

Framing: perfectly front-facing, head straight and level, no tilt, looking directly into the camera. Head and top of the shoulders in frame, face centered horizontally, with clear empty space above the hair. Simple plain dark-grey crew-neck top.

Expression: calm, neutral and relaxed. Mouth gently closed with lips touching, a very slight friendly hint of a smile, jaw relaxed, eyes naturally open.

Lighting: soft, even frontal studio light, no harsh shadows. No reflections or glare on the glasses lenses, so the eyes are clearly visible.

Background: flat, uniform light grey (#D9D9D9), no gradient, no vignette, no objects, no text.

Photorealistic, sharp focus, high detail, square 1:1.
```

**Why it is written this way:** the animation will move only the mouth and jaw (and blink the
eyes) on top of this frame. That only works if the base frame faces straight ahead, has the
mouth closed, has even lighting and sits on a flat background that is easy to mask.

**Acceptance check (PO):** "That's him" at first glance. No green badge or leftover circle.
Glasses look the same. Eyes visible through the lenses. Background completely flat.

---

## Prompt 2 – Mouth-shape (viseme) set

Run these **after** Prompt 1 is approved. Use the **approved base portrait** as the reference
image, not the original avatar. Use one generation per shape. Same settings: 1:1, 2K.

Template (replace `{SHAPE}` with each line from the table):

```
Use the attached portrait as the exact reference. Keep everything identical: same person, same pose, same head position and size in the frame, same glasses, hair, beard, clothing, lighting and flat light-grey background. Do not move, rotate or rescale the head. Change ONLY the mouth, lips and jaw so that he is {SHAPE}. Keep the eyes, eyebrows and the rest of the face unchanged. Photorealistic, natural, square 1:1.
```

| File name | `{SHAPE}` |
|---|---|
| `viseme_rest.png` | *(the approved base portrait itself; no generation needed)* |
| `viseme_MBP.png` | pressing his lips firmly together, as when saying "M", "B" or "P" |
| `viseme_AI.png` | saying "A" as in "father": mouth wide open, jaw dropped, upper teeth and some of the tongue visible |
| `viseme_E.png` | saying "E" as in "see": lips stretched wide sideways, mouth slightly open, both rows of teeth visible |
| `viseme_O.png` | saying "O" as in "go": lips rounded into an open oval, jaw medium open |
| `viseme_UW.png` | saying "OO" as in "food": lips pushed forward into a small tight round pucker |
| `viseme_FV.png` | saying "F" or "V": upper front teeth resting lightly on the lower lip |
| `viseme_L.png` | saying "L" or "TH": mouth slightly open, tongue tip touching the back of the upper front teeth |
| `viseme_etc.png` | saying "S", "T" or "K": teeth almost together and visible, lips slightly parted and relaxed |

## Prompt 3 – Blink

```
Use the attached portrait as the exact reference. Keep everything identical: same person, pose, head position, glasses, mouth, lighting and background. Change ONLY the eyes: both eyes gently and fully closed in a natural relaxed blink, eyelids visible behind the glasses lenses. Photorealistic, square 1:1.
```

File name: `blink_closed.png`

---

## Hand-off

Put the approved files in `assets/face/` and commit them, or drop them in the folder and the dev
team will commit them. The generator can drift by a few pixels between images. That is expected:
the dev team aligns each frame to the base portrait and uses only the mouth/eye regions
(story ANIM-2).
