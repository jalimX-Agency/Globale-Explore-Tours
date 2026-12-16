# Design system report

A complete design system for #E93423: color, spacing, radius, borders, elevation, motion, layout, type and imagery, in light and dark, standard and high contrast, comfortable and compact spacing, left to right and right to left, and full and reduced motion. Every color pairing passed the WCAG contrast gate, so the files below are ready to use.

Character: warm, bold, airy, sharp, formal and still. In this system the brand marks links and accents beside ink actions, Space Grotesk sets the display type, and a landing page starts from the editorial-column composition.

## Built from

- Brand color: #E93423
- Scripts: Latin only (built with the Latin-only option).
- Axes: from the brief (industry: hospitality-travel; tone: sharp, clear, practical, solid); character nudges: geometry -0.2, formality +0.1, motion -0.1; not recognized and ignored: travel agency staff and commission agents using a CRM all day (audience), data table (must_have), kanban (must_have), gradient (forbidden).

Seven axes shape the look. Each runs from 0 to 1, and the scale says what each end means.

| Axis | Value | Scale |
|---|---|---|
| warmth | 0.75 | cool 0 to warm 1 |
| contrast | 0.7 | muted 0 to bold 1 |
| density | 0.25 | airy 0 to packed 1 |
| geometry | 0.04 | sharp 0 to rounded 1 |
| formality | 0.7 | playful 0 to formal 1 |
| motion | 0.3 | still 0 to lively 1 |
| type personality | 0.45 | geometric 0 to humanist 1 |

## WCAG gate

WCAG gate passed: 1308 checks, 0 failing, 0 pairings skipped; 215 rule checks, 0 failing.

A check measures one color pairing, such as text on its background, in one mode; a rule check covers the rest, such as minimum sizes, widths and durations.

Color pairings were measured in light and dark, at standard and high contrast. Standard contrast meets WCAG 1.4.3 (text 4.5:1) and 1.4.11 (non-text 3:1). High contrast raises text to WCAG 1.4.6 (7:1) and most non-text parts to a 4.5:1 floor of our own, since WCAG sets no enhanced non-text level.

## Who it is for

What the brief's fields changed, and why. The same inputs give the same changes every time.

- The system is Latin only: the brief names fr, en, none written in Arabic script
- tokens.css opens in light mode and sets color-scheme; data-theme still switches it: the brief sets light as the default scheme
- The brand's role is accent: the brief names it
- The faces lean sans, with a book target of 0.00: display Space Grotesk (sans-serif), text Noto Sans: the brief says the product is software, and a product people use in tasks wants interface faces, not book faces

## Character nudges

What the brief's character nudges did: each moved one axis after the words, and the axis moves the foundations named.

- geometry -0.2: from 0.24 to 0.04; geometry moves radius and imagery.
- formality +0.1: from 0.6 to 0.7; formality moves radius, type, elevation, motion, imagery and layout.
- motion -0.1: from 0.4 to 0.3; motion moves motion, color, type and layout.

## What the engine did not read

The engine reads a fixed vocabulary and the brief's structured fields. These words changed nothing; say them as below and build again, or they stay unread.

- audience "travel agency staff and commission agents using a CRM all day" is plain text, which the engine does not parse. Say who the readers are with the brief's fields: age ("children", "teens", "adults", "all-ages", "older-adults").
- must_have "data table" moves no axis. must_have accepts: airy, angular, approachable, bold, calm, caring, casual, clean, clear, clinical, cold, compact, cool, corporate, crisp, data-heavy, dense, direct, dramatic, dynamic, editorial, efficient, elegant, energetic, expert, fast, fresh, friendly, functional, gentle, geometric, human, humanist, innovative, inviting, irreverent, kinetic, lively, loud, minimal, modern, muted, organic, playful, practical, precise, premium, professional, quick, quiet, reliable, robust, rounded, secure, serious, sharp, simple, smooth, soft, solid, spacious, stable, static, still, subtle, technical, trusted, trustworthy, vibrant, warm, welcoming. Or pass what it means as character nudges from -0.3 to 0.3 on the axes, for example "character": {"contrast": 0.1, "geometry": -0.1}.
- must_have "kanban" moves no axis. must_have accepts: airy, angular, approachable, bold, calm, caring, casual, clean, clear, clinical, cold, compact, cool, corporate, crisp, data-heavy, dense, direct, dramatic, dynamic, editorial, efficient, elegant, energetic, expert, fast, fresh, friendly, functional, gentle, geometric, human, humanist, innovative, inviting, irreverent, kinetic, lively, loud, minimal, modern, muted, organic, playful, practical, precise, premium, professional, quick, quiet, reliable, robust, rounded, secure, serious, sharp, simple, smooth, soft, solid, spacious, stable, static, still, subtle, technical, trusted, trustworthy, vibrant, warm, welcoming. Or pass what it means as character nudges from -0.3 to 0.3 on the axes, for example "character": {"contrast": 0.1, "geometry": -0.1}.
- forbidden "gradient" limits no axis. forbidden accepts: brutalism, cool-tones, dense, loud, playful, rounded, soft, warm-tones.

## Brand color

Where the brand color appears, and whether it stays exact in each mode. A brand fill keeps the exact color whenever its text reads naturally on it; where black text would sit on a saturated mid tone, or a mode needs more contrast, it moves to the nearest step of the brand's scale, and the line says how far.

- The main action is ink, a neutral from the end of the ramp; the brand colors the links, accents (color.text.accent), the selected state and the focus ring.
- The logo (color.logo) is the brand color #E93423 exactly in every mode.

## Notes

These are choices the engine made from the inputs: first the colors it moved off their default step so every pairing meets its contrast minimum, and why, then the other choices it made from the brand color and the axes. Modes are named in words; tokens.json keys the same modes, so dark mode, high contrast is scheme:dark,contrast:high there.

### Colors moved to meet contrast

- In light mode, standard contrast, color.text.link moved from color.brand.600 to color.brand.700: on color.surface.selected it measured 4.48:1, now 6.51:1, and WCAG 1.4.3 needs 4.5:1.
- In light mode, standard contrast, for the color.action.primary button the engine changed color.focus.ring from color.brand.700 to color.brand.500. It now measures 16.65:1 for text on the fill, 12.23:1 for the edge on the surfaces it sits on and 3.10:1 for the focus ring on the surface.
- In light mode, standard contrast, for the color.surface.brand button the engine changed color.surface.brand from color.brand.exact to color.brand.fill. It now measures 4.51:1 for text on the fill.
- In light mode, standard contrast, for the color.action.on-brand button the engine changed color.text.on-brand-action from color.brand.exact to color.brand.700. It now measures 8.23:1 for text on the fill and 4.19:1 for the fill on the brand band.
- In light mode, high contrast, color.syntax.comment moved from color.neutral.700 to color.neutral.800: on color.surface.code it measured 6.87:1, now 9.31:1, and WCAG 1.4.6 needs 7:1.
- In light mode, high contrast, for the color.surface.brand button the engine changed color.surface.brand from color.brand.exact to color.brand.fill-high. It now measures 7.03:1 for text on the fill.
- In light mode, high contrast, for the color.action.on-brand button the engine changed color.text.on-brand-action from color.brand.exact to color.brand.900. It now measures 15.42:1 for text on the fill and 6.53:1 for the fill on the brand band.
- In dark mode, standard contrast, color.text.muted moved from color.neutral.400 to color.neutral.300: on color.surface.raised it measured 3.73:1, now 5.21:1, and WCAG 1.4.3 needs 4.5:1.
- In dark mode, standard contrast, for the color.action.primary button the engine changed color.text.on-action from color.base.white to color.base.black and color.focus.ring from color.brand.200 to color.brand.500. It now measures 15.10:1 for text on the fill, 9.31:1 for the edge on the surfaces it sits on and 3.07:1 for the focus ring on the surface.
- In dark mode, standard contrast, for the color.action.danger button the engine changed color.text.on-danger from color.base.white to color.base.black. It now measures 6.35:1 for text on the fill and 3.92:1 for the fill on the surfaces it sits on.
- In dark mode, standard contrast, for the color.surface.brand button the engine changed color.surface.brand from color.brand.exact to color.brand.fill. It now measures 4.51:1 for text on the fill.
- In dark mode, standard contrast, for the color.action.on-brand button the engine changed color.text.on-brand-action from color.brand.exact to color.brand.700. It now measures 8.23:1 for text on the fill and 4.19:1 for the fill on the brand band.
- In dark mode, high contrast, color.category.1.text moved from color.category-1.200 to color.category-1.100: on color.surface.raised it measured 6.95:1, now 9.18:1, and WCAG 1.4.6 needs 7:1.
- In dark mode, high contrast, for the color.action.primary button the engine changed color.text.on-action from color.base.white to color.base.black. It now measures 19.50:1 for text on the fill, 12.02:1 for the edge on the surfaces it sits on and 9.51:1 for the focus ring on the surface.
- In dark mode, high contrast, for the color.action.danger button the engine changed color.text.on-danger from color.base.white to color.base.black. It now measures 11.56:1 for text on the fill and 7.12:1 for the fill on the surfaces it sits on.
- In dark mode, high contrast, for the color.surface.brand button the engine changed color.surface.brand from color.brand.exact to color.brand.fill-high. It now measures 7.03:1 for text on the fill.
- In dark mode, high contrast, for the color.action.on-brand button the engine changed color.text.on-brand-action from color.brand.exact to color.brand.900. It now measures 15.42:1 for text on the fill and 6.53:1 for the fill on the brand band.

### Other choices

- Brand role accent: the brand marks words and links, and the main action is ink (the brief set it).
- In light mode, color.surface.brand is color.brand.fill with white text rather than color.brand.exact with black text: black text there weighs 0.11 in naturalness, more than the move of 0.02 from the brand.
- In dark mode, color.surface.brand is color.brand.fill with white text rather than color.brand.exact with black text: black text there weighs 0.12 in naturalness, more than the move of 0.02 from the brand.
- radius: roundness 0.00 from geometry 0.04 and formality 0.7, base corner 0px
- border.focus-ring.width: 3px, contrast axis 0.7 is dramatic
- elevation: depth 0.64 from contrast 0.7 and formality 0.7
- motion: overshoot 0.174 from motion 0.3 and formality 0.7, 5px travel step, pace 0.60 (swap 350ms, arrive 600ms), press scale 0.98, inertial scroll 0
- layout: container 1280px, landing page 1280px container, landing gap 128px at desktop and 96px on a phone, measures 24rem for landing copy and 33rem for reading
- type: display Space Grotesk, text Noto Sans, mono IBM Plex Mono, ratio 1.2785, display weight 500, hero 70px (36px on a phone), landing display 115px at 1440px wide (60px on a phone at most, 11.48vw), line height 0.99
- imagery: hero 2:1, card 16:9, scrim alpha 0.56 (0.68 under high contrast)

## Fonts

The tokens name these faces. fonts.css holds a metric-matched fallback for each, so text keeps its size and line breaks while a face loads; it does not load the faces. Load them one of two ways, each together with fonts.css, both linked before tokens.css, and edit neither file.

- Space Grotesk (display), weights 300, 360, 400, 460, 480, 490, 500, 530, 550, 560, 570, 600, 700, OFL-1.1.
- Noto Sans (text), weights 300, 360, 400, 460, 480, 490, 500, 530, 550, 560, 570, 600, 700, OFL-1.1.
- IBM Plex Mono (mono), weights 300, 400, 500, 600, 700, OFL-1.1.

From Google Fonts: add these tags to the page head, then link fonts.css.

    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300..700&family=Noto+Sans:wght@100..900&family=IBM+Plex+Mono:wght@300;400;500;600;700&display=swap">

Self-hosted: link fonts-self-host.css and put the WOFF2 files it names in a fonts/ folder beside it. A static face looks for the reader's installed copy of each weight first.

## Page composition

The layout a landing page starts from, scored from the axes and the brief's fields; the landing playbooks build on it, and the JSON result names it as composition.

- editorial-column: a narrow reading column with a large display title, pull quotes and images set into the text. It scored 0.58, ahead of split at 0.58, mostly for humanist type and formality.

## Photography

The pages use photographs. When the client gives none, source them to this direction; every photo on a page shares one grade, and lint --render checks the grade lock. Derived from the axes, the brand color and the brief's fields.

- Subject: the people who use the product at their real desks and sites, mid-task, the screen out of frame or out of focus; people are adults. Framing: wide frames with room to breathe, centred and symmetric.
- Kinds: people in context, places, the product or goods, details and textures, staged lifestyle (the goods styled in a real room, never people posed for the camera).
- Source: the client's own photos first: this place, these people, these goods and this work as they are. Where there are none, ask for each shot by what it shows (this counter, this front desk, this crew on this site); until those arrive, stand-ins from a stock library that pass this direction fill the gap, listed for replacement.
- Avoid: handshakes and high-fives, a laptop or phone showing charts, people pointing at a screen, a team posed around a table, locks, shields and glowing circuits, server rooms in neon light, coins, piggy banks and growing plants, medical props on white, faces smiling at the camera.
- Look: warm, golden light; balanced exposure; natural contrast; natural color; rich blacks; fine grain; a candid, natural moment.
- Grade: mean lightness 50.4 (L*), temperature +8 (b*), chroma 17.8 (C*), contrast 21.8 (the spread of L*), black point 5.7, grain 0.26, energy 0.42.
- Grade lock: every photo within 7.2 of the page's mean lightness, 3.6 of its temperature and 5.2 of its chroma; the page's mean within lightness 38.4 to 62.4, temperature 2 to 14 and chroma 9.8 to 25.8.
- Search words: the people who use the product at their real desks and sites, mid-task, the screen out of frame or out of focus; people are adults, warm, golden light, balanced exposure, natural contrast, natural color, rich blacks, fine grain, a candid, natural moment.

## Brand art

Generated from the axes and the colors above, so a page is never empty for want of photos. Three layers, a quiet neutral plane, the brand's focal shape and support accents, split the drawn area about 60, 30 and 10 percent; warmth moves area from the neutral to the accents, geometry rounds the shapes, and formality sets how many accents there are and how square to their lines they sit.

- art/shapes.svg: a hero composition, a neutral plane, the brand's focal shape and support accents on the right third, with the left open for a heading. It keeps the focal shape in a phone crop; under dir="rtl" mirror it with transform: scaleX(-1).
- art/pattern.svg: a 240px tile that repeats without seams behind a section, a card or an empty state; as a CSS background it repeats at 240px, and background-size scales it.
- art/gradient.svg: a wash in one hue, from the page through the brand tint to the brand, never to a second hue; contrast turns it from left to right toward top to bottom.
- Each is decoration: place it with an empty alt (alt="") or as a CSS background, never as the only carrier of a message. Inline it to follow dark mode; as an image it shows the light colors. Colors sit in style attributes, so a policy that blocks inline styles needs the image form.
- Text over the art, such as a headline across a full-bleed hero, sits on a layer of color.media.veil in color.text.on-media, and so do the label, edge and focus ring of a control there; the veil is measured over the art's own colors, so light art keeps its colors. Keep the photo scrim (imagery.scrim) for photos.

## Files

- tokens.json: every token in the W3C design tokens format (DTCG 2025.10), with its values for each mode.
- tokens.css: CSS custom properties. Switch a mode with an attribute on the html element: data-theme="dark" for dark mode, data-contrast="high" for high contrast, data-density="compact" for compact spacing, dir="rtl" for right to left, data-motion="reduced" for reduced motion. With no attribute, dark mode, high contrast and reduced motion follow the operating system setting.
- fonts.css: metric-matched fallback faces; link it before tokens.css, together with the Google Fonts link or fonts-self-host.css (see Fonts).
- fonts-self-host.css: the faces from your own fonts/ folder, for pages that do not load them from Google Fonts.
- system-report.md: this report.
- art/: generated brand art, decorative SVG (see Brand art).
