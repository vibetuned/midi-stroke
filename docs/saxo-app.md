# Saxo App — Design & Implementation

> Status: **implemented**. Read [architecture.md](architecture.md),
> [piano-app.md](piano-app.md), and [drums-app.md](drums-app.md) first — this doc only describes
> what is *new* for the saxophone.

> The app also ships a **jazz scale generator** — bebop scales, digital patterns
> and enclosures engraved on demand across the horn's range, in written pitch for
> alto/tenor/soprano/baritone. It has its own document:
> [saxo-scales.md](saxo-scales.md).

The Saxo app is a **single-voice melodic** trainer. Musically it behaves like the Piano app with
one staff (treble only), but the screen is laid out as a **left/right split**: a large scrolling
score on the right and a minimalist **saxophone fingering display** on the left.

> ⚠️ Terminology: a saxophone has **keys / tone holes**, not "valves" (those are brass). This doc
> uses "keys". The `VirtualSaxo` shows which keys are closed for the current note — a live
> fingering chart.

---

## 1. Visual layout

```
┌───────────────────────────────────────────────────────────┐
│ header  (Back · "Midi Stroke - Saxo" · LiveStats · Nav · 📊) │
├──────────────┬────────────────────────────────────────────┤
│              │                                              │
│  VirtualSaxo │   SaxoScoreView                              │
│   ~1/4 width │     ~3/4 width — single staff, scrolling     │
│  (fingering) │     (larger than piano: one voice → bigger)  │
│              │                                              │
├──────────────┴────────────────────────────────────────────┤
│ PlayControls  (mode toggle · transport · shortcuts)          │
└───────────────────────────────────────────────────────────┘
```

This is the key structural departure from Piano/Drums, which stack the score *above* the virtual
instrument. Here `main` is a **horizontal flex row**: `VirtualSaxo` (`flex: 0 0 25%`) + a
`SaxoScoreView` (`flex: 1`). Because there is only one staff, the score can use a larger Verovio
`scale` and fill the taller area comfortably.

No `PianoSetup`, no hand-selection toggle, no minimap-hand-overlays.

---

## 2. Reusing piano scores — the offline MEI adaptation pipeline ✅ built

**Decision: this is done offline, not at runtime.** A Node script pre-bakes transformed MEI into
`public/saxo/<collection>/*.mei` and writes a curated `public/saxo_files.json`. The runtime loading
(`SaxoScoreView`) and selection (`SongSelector`/`SongNavigator`) code then treats saxo scores
exactly like piano scores — **no per-load transformation, no special-casing**.

Script: [scripts/build-saxo-scores.mjs](../scripts/build-saxo-scores.mjs) — run with
`npm run build:saxo`. It uses the Node Verovio build for transposition and `@xmldom/xmldom` for the
structural surgery, then **re-renders each output to validate it**. For every source file:

1. **Transpose** (key-signature aware) via Verovio: `setOptions({ transpose: 'M6' })`,
   `loadData(mei)`, `getMEI({})`. Verified that `getMEI()` bakes the transposition — a C-major
   treble `e4 e4 d4` becomes `c5 c5 b4` under a new `3s` (A-major) key signature, i.e. sounding up
   a major sixth. The derived MIDI (`renderToMIDI()`) reflects the same transposition, so notation,
   playback, and hit-detection all agree. *(This resolves the old "where does transposition happen"
   question — Verovio is consistent across SVG and MIDI.)*
2. **Drop the bass staff.** Remove `<staffDef n="2">`, every `<staff n="2">`, and anything with
   `@staff="2"`. Result: a single treble staff.
3. **Flatten chords to one voice.** Replace each `<chord>` with its **top** note (the melody),
   migrating the chord's timing attributes onto the surviving note.
4. **Strip fingerings & dangling refs.** Remove `<fing>` (piano-specific, references both staves),
   then drop any control event (`slur`/`tie`/`dir`…) whose `startid`/`endid`/`plist` now points at
   a deleted element.
5. **Validate.** Re-render to SVG + MIDI; report written range, residual chords/staff-2 (must be 0),
   and that the `n="0"` count-in measure survives.

The output is plain single-staff MEI that flows through the existing ScoreView pipeline unchanged.

**A second pipeline, for a voice part.** [scripts/build-album-scores.mjs](../scripts/build-album-scores.mjs)
(`npm run build:albums -- <folder>`) makes `public/saxo/concone_op9/` from Concone's *50 Leçons de
chant* op. 9, typed through battuta from the Peters edition (three staves: the voice over a piano
part). The voice staff is kept and transposed the same way (`transpose: 'M6'`, `getMEI`), so the
alto sounds where the singer does and the part lies between E4 and F6; the piano's two staves go
to `public/piano/concone_op9/`, with the same bars. A choice of two notes on one stem becomes the
lower, an ossia is left out, the repeats are written out before the split, the ties are written
so that the app holds exactly what the page ties (`settleTies`), and a lesson that prints only a
tempo word opens at a figure from the script's table. Every note written is checked
against the source — same moment, a major sixth up — and the build fails if one is not. The same script makes Schumann's op. 68 for the piano. Lessons 20 and 24 pass through seven
sharps (the voice in E major): Verovio transposes by interval and does not respell to D♭.

### Curated first set (8 files, alto, written A4–E5)
All in `public/saxo/first_two_hand_exercises/`, listed in `public/saxo_files.json`:

| File | Notes | Why |
|---|---|---|
| 001 Czerny Op.824 Nr.1 | 29 | classic study |
| 005 Beyer Op.101 Nr.8 | 62 | melodic study |
| 007 Beyer Op.101 Nr.10 | 60 | melodic study |
| 014 Gubben Noak (folk) | 38 | recognizable tune |
| 015 Hänschen klein (folk) | 49 | recognizable tune |
| 021 Der Kuckuck und der Esel (folk) | 41 | recognizable tune |
| 022 Hänsel und Gretel (folk) | 46 | recognizable tune |
| 105 Czerny Recreations Nr.3 | 28 | **chord-flatten test** (23 chords → melody) |

A survey of all 188 piano files found 105 whose transposed treble fits a comfortable alto range;
the script's `SOURCES` array is the curation knob — add more by editing it and re-running. Pick
pieces whose **melody is in the treble** (right hand): a "b"-variant left-hand study like
`080_..._Op_27_Nr_1b` collapsed to 8 repeated notes because its melody lived in the dropped bass —
the validation report's note-count / range columns flag such degenerate cases.

---

## 3. Transposition

Saxophones are transposing instruments. The printed part sounds *lower* than written:

| Sax | Key | Written → sounding | Concert → **written** (what we apply) |
|---|---|---|---|
| **Alto** (default) | E♭ | sounds a major 6th lower | transpose **up M6** (+9 semitones) |
| Tenor | B♭ | sounds a major 9th lower | transpose **up M9** (+14 semitones) |
| Soprano | B♭ | sounds a major 2nd lower | transpose up M2 (+2 semitones) |

Our piano source is in **concert pitch**, so to show an authentic sax part we transpose the
notation **up** by the instrument's interval. **Default: Alto saxophone, up a major sixth.**

After transposition the baked scores live entirely in the **written domain**: the score SVG, the
derived MIDI, `expectedNotes`, and the fingering chart are all in written pitch.

### Input domain — the TravelSax wind controller

The target input device is a **TravelSax** (Odisei Music) digital wind controller, not a piano-style
keyboard. It is played with **saxophone fingerings** and emits MIDI notes. The only question that
matters for hit-detection is whether it emits the **written** note or the **sounding/concert** note:

- If the TravelSax is configured **non-transposing** ("concert C" / written output), the note you
  finger arrives as the literal written MIDI number → it matches the baked (written) score directly.
- If it is left in **true-alto** mode, fingering written A4 emits sounding C4 (MIDI 60), a major
  sixth below the written A4 (MIDI 69) the score expects.

To stay robust against either configuration, the saxo path applies **one offset** to incoming
notes before comparison — the octave the controller sends, chosen in the ⚙ settings and remembered
on the device ([remembered.ts](../src/utils/remembered.ts)):

```ts
// utils/remembered.ts
export const SAXO_INPUT_TRANSPOSE_SEMITONES = 12;          // the default: a TravelSax
export const SAXO_INPUT_TRANSPOSES = [12, 0, -12] as const; // 8vb · as written · 8va

// hooks/useGameLogic.ts — applied to incoming notes in the saxo path
const incoming = rawMidiNote + saxoInputTranspose;          // from the game context
```

**Measured value for a TravelSax: `+12`.** The `VirtualSaxo` panel has a built-in calibration
readout: with a song loaded (paused), it shows the expected written note + its fingering, plus
`played: <note>` and `⇒ offset <N>` for whatever the controller last sent. Fingering the displayed
note on the TravelSax produced the **written pitch class one octave below the staff** (e.g. written
C#5/73 → device C#4/61), i.e. the device is non-transposing but an octave low → offset `+12`. The
readout turns green when the last note matches the configured offset.

⚙ → *Controller plays* offers the three octaves: **8vb** (the controller sends the octave below
the staff — the default), **as written**, and **8va**. Another controller, a keyboard, or a
TravelSax raised an octave uses one of the other two. The default is not written to storage, so a
later change of it reaches everyone who never chose. The value is `saxoInputTranspose` in the game
context, read by `useGameLogic`, By ear and `VirtualSaxo`.

### Breath

A wind controller says how hard it is blown as CC 2 (breath), CC 7 (the TravelSax's default),
CC 11 (expression) or channel pressure; [midiInput.ts](../src/utils/midiInput.ts) reads all four
as one level, 0–127. It goes two places: the **breath meter** beside the fingering chart (the
state's `breath`), and, while a piece plays in Rhythm or Practice, the session's log
([useBreathLog.ts](../src/hooks/useBreathLog.ts)), from which the results draw the breath through
the whole piece ([breath.ts](../src/utils/breath.ts); [judging.md](judging.md) §4). A controller
that sent two of the four with different values would have them interleaved; that has not been
tried with one.

### Range
Alto written range ≈ **B♭3–F6**. The curated first set (§2) is deliberately A4–E5, well inside both
the instrument range and the basic fingering table, so no clamping/octave-folding is needed yet.
When broadening the song list, either keep within range via curation or have `VirtualSaxo` degrade
gracefully for out-of-range notes (palm-key fingerings, or a neutral "—").

---

## 4. VirtualSaxo — the fingering display

A minimalist saxophone rendered as SVG, with a **MIDI-note → pressed-keys** lookup table — the
structural analogue of the drums' `DRUM_MAP`. The display is driven by `expectedNotes` from
`useGameLogic()` (what to play next) and optionally `activeNotes` from `useMidi()` (what's pressed).

### Key model (minimalist)
Seven indicators, top-to-bottom, mirroring the real instrument:

```
   ○  Octave key   (left thumb)
  ━━━
   ●  Key 1  B     (left index)
   ●  Key 2  A     (left middle)
   ●  Key 3  G     (left ring)
  ━━━
   ●  Key 4  F     (right index)
   ●  Key 5  E     (right middle)
   ●  Key 6  D     (right ring)
```

Filled = closed/pressed. This 6-keys-plus-octave set covers the core diatonic range; sharps/flats,
low pinky keys (C/B/B♭) and high palm keys are extensions to add later.

### Starter fingering table (written pitch)

```ts
// src/components/saxo/saxoFingering.ts
// MIDI note → which of [oct, k1, k2, k3, k4, k5, k6] are closed
const SAXO_FINGERING: Record<number, SaxoKeys> = {
  62: { keys: [1,2,3,4,5,6], oct: false }, // D4
  64: { keys: [1,2,3,4,5],   oct: false }, // E4
  65: { keys: [1,2,3,4],     oct: false }, // F4
  67: { keys: [1,2,3],       oct: false }, // G4
  69: { keys: [1,2],         oct: false }, // A4
  71: { keys: [1],           oct: false }, // B4
  72: { keys: [2],           oct: false }, // C5
  74: { keys: [1,2,3,4,5,6], oct: true  }, // D5  (= D4 + octave key)
  76: { keys: [1,2,3,4,5],   oct: true  }, // E5
  77: { keys: [1,2,3,4],     oct: true  }, // F5
  79: { keys: [1,2,3],       oct: true  }, // G5
  // … chromatic notes + extremes filled in during implementation
};
```

`VirtualSaxo` looks up the (single) expected note, resolves its key set, and renders the sax body
with those indicators filled. The whole widget lives in the left 1/4 column. Use the saxo accent
colour for the "expected" highlight (see §6).

> A monophonic instrument expects **one note at a time**; if `expectedNotes` ever contains more
> than one (it shouldn't, post-chord-flatten), show the first/highest.

---

## 5. Audio / timbre

[useAudio.ts](../src/hooks/useAudio.ts) currently always loads the Salamander piano sampler. For a
sax timbre, make the sampler instrument-aware: branch on `instrument` to pick a sax sample set, or
(faster to prototype) fall back to a `Tone.Synth`/`Tone.FMSynth` voiced to approximate a reed. This
is **cosmetic for the MVP** — leaving the piano sampler works for scoring and is acceptable for a
first cut. Track it as a polish task.

---

## 6. Concrete edits (the switch-point checklist)

Walking the table from [architecture.md](architecture.md) §9:

1. **[App.tsx](../src/App.tsx)**
   - Widen state: `useState<'splash' | 'piano' | 'drums' | 'saxo'>`.
   - Add branch: `if (currentApp === 'saxo') return <StatsProvider><GameProvider instrument="saxo"><SaxoApp onBack={…}/></GameProvider></StatsProvider>;`

2. **[GameContext.tsx](../src/context/GameContext.tsx)**
   - `instrument: 'piano' | 'drums' | 'saxo'` in `GameState` and the `GameProvider` props union.
   - Decide the playback hook: reuse `useMidiFile()` (it filters by `handSelection`, which defaults
     fine if we force `'both'` for saxo), or add a thin **`useSaxoMidiFile()`** that mirrors the
     piano loop without hand filtering and with end-of-song = pause+reset. **Recommendation:** reuse
     `useMidiFile()` and ensure `handSelection` is `'both'` for saxo (it already is unless the user
     toggles it — and we hide the toggle).

3. **[SplashScreen.tsx](../src/components/SplashScreen.tsx)**
   - Widen `onSelectApp` prop union to include `'saxo'`.
   - Add a `card-saxo` card (🎷) calling `onSelectApp('saxo')`.

4. **[useGameLogic.ts](../src/hooks/useGameLogic.ts)**
   - `activeHand`: already `'both'` for non-piano — no change needed.
   - Note remap: drums remap via `MIDI_PAD_MAP`; saxo instead adds the **`saxoInputTranspose`** setting (default `SAXO_INPUT_TRANSPOSE_SEMITONES`, [remembered.ts](../src/utils/remembered.ts)); historically the **`SAXO_INPUT_TRANSPOSE_SEMITONES`
     offset** (§3) to the incoming note before matching, gated on `instrument === 'saxo'`. Default `0`.

5. **[PlayControls.tsx](../src/components/PlayControls.tsx)**
   - Hand-selection UI is gated on `instrument === 'piano'`, so it's automatically hidden for saxo.
     Verify no other piano-only assumption leaks in.

6. **[SongSelector.tsx](../src/components/SongSelector.tsx)** / **[SongNavigator.tsx](../src/components/SongNavigator.tsx)**
   - Both fetch `/${instrument}_files.json` → `/saxo_files.json` (**already generated**, §2). The
     piano-range gate (`instrument === 'piano' && !pianoRange`) doesn't apply to saxo, so the
     selector shows immediately. No code change expected — verify the grouping UI looks right.

7. **[index.css](../src/index.css)**
   - Add a `.theme-saxo` block (suggest a gold/brass accent, e.g. `--color-accent: #d4a017`), and a
     `.card-saxo` style in [SplashScreen.css](../src/components/SplashScreen.css).

8. **[useAudio.ts](../src/hooks/useAudio.ts)** — optional sax timbre (see §5).

---

## 7. New files & folders

```
scripts/
  build-saxo-scores.mjs  ✅ DONE — offline adapter (npm run build:saxo)

public/
  saxo_files.json        ✅ DONE — generated manifest (8 curated files)
  saxo/
    first_two_hand_exercises/*.mei  ✅ DONE — baked single-staff, transposed scores

src/components/saxo/     ✅ DONE (runtime phase)
  SaxoApp.tsx            ✅ PianoApp-style, main = horizontal split; useMidiFile() ('both')
  SaxoScoreView.tsx      ✅ ScoreView fork, single-staff, container-width math; baked MEI as-is
  VirtualSaxo.tsx        ✅ minimalist sax SVG + fingering, driven by expectedNotes
  saxoFingering.ts       ✅ SAXO_FINGERING table + key model types

docs/
  saxo-app.md            ← this file
  saxo-scales.md         ✅ the jazz scale generator (bebop/patterns/enclosures)

src/utils/
  jazzScaleGen.ts        ✅ the generator: transposition, tessitura, scales, patterns
  meiNotation.ts         ✅ shared engraving layer (also used by the piano generator)

src/components/saxo/
  JazzScaleBuilder.tsx   ✅ builder panel in the song selector

scripts/
  check-jazz-scales.mjs  ✅ validation sweep (npm run check:jazz)
```

> Because adaptation is **offline**, `SaxoScoreView` loads the baked `saxo/...` MEI with **no
> transform step** — the only fork from `ScoreView` is the layout/width math below.

### `SaxoScoreView` vs `ScoreView`
Fork `ScoreView` and:
- Load the baked saxo MEI directly (no runtime adaptation).
- Remove the grand-staff hand-overlay block (single staff → no midpoint).
- Keep the minimap, and the sticky clef **cut down to the head of the staff**: the page as far
  as its clef, key and time signature, then three staff spaces of bare staff before the cursor
  (`measureStaffHead` in [scoreRaster.ts](../src/utils/scoreRaster.ts); `STRIP_LEAD_SPACES` and
  `STRIP_ROOM_SPACES` in the view). The piano pins its whole count-in measure. At this view's
  size — a staff space is 25 px of the page, against the piano's 11 — that measure and the margin
  beside it took about half the score's width, and left a tablet one bar of music to read ahead.
  - The strip is the page from half a staff space before the staff to a column just past the
    signs where nothing but the staff lines is drawn, then one column of the strip's own pixels
    drawn out to the cursor, with the background painted behind both. The count-in's rest, which
    stood in that stretch, is not shown. The page drawn a second time from that column, a pixel
    of it stretched, left a seam in the staff lines, and at a device pixel ratio that is not a
    whole number a change in their weight.
- **The notation's size** is the ⚙ setting *Notation size* (`saxoNotationSize`, remembered as
  `midi-stroke-saxo-notation-size`; `SaxoNotationSize` in [remembered.ts](../src/utils/remembered.ts)):
  **100 %**, the page scaled to fill the band's height (twice its raster at most), or **75 %** of
  that, which is how it comes (`SAXO_NOTATION_SIZE_DEFAULT`; a device that chose 100 % keeps it).
  It multiplies the one scale everything on the page goes by — the slices, the strip, the
  cursor's width, the loop's signs, the metronome's span — and the staff stays in the middle of
  its band. Smaller, about half as much music again fits ahead of the cursor: *Pop Goes the
  Weasel* 1.43 → 2.18 bars at 1366 × 1024, the Czerny Op. 824 No. 1 0.98 → 1.54.
  - The load reads it through a ref (`notationSizeRef`): `processSvgToPixi` is called as it was at
    the first render.
  - Changed with a score up, the page is laid out again from the SVG and timemap kept at load
    (`loadedRef`; `processSvgToPixi(…, again)`), with no `loadTimemap` and no `seek(0)`: the
    music keeps its place and plays on, the session's log is untouched, and the loop's signs and
    By ear's veil are drawn again when the page is attached.
  - Each laying-out takes a number (`layoutRunRef`), and one that another has overtaken while its
    image loaded stops there: two in flight would otherwise both put their sprites on the page.
  - The bare staff is the room of a loop's start sign, 1.8 staff spaces wide: `room` in
    [useLoopMarks.ts](../src/hooks/useLoopMarks.ts) keeps the sign inside it when *Cursor
    follows: notes* would have it wait further before the cursor than that.
  - No clef found in the first measure, or a strip that would come out no narrower: the whole
    measure, as on the piano.
- Bump Verovio `scale` (single staff has vertical room; ~80–90 like drums).
- **Main porting detail:** the piano view assumes the score spans the full `window.innerWidth`
  (fixed-cursor X, drag bounds, scroll math all use `window.innerWidth`). In the saxo layout the
  score lives in the right 3/4 **column**, so these must switch to the score container's measured
  width. Plumb a container `ResizeObserver`/ref width through instead of `window.innerWidth`.

---

## 8. Phased implementation plan

0. ✅ **Offline score pipeline** — `scripts/build-saxo-scores.mjs`, baked
   `public/saxo/first_two_hand_exercises/*.mei`, generated `public/saxo_files.json`. Validated:
   single staff, no chords, count-in preserved, written range A4–E5, transposition correct. *(done)*
1. ✅ **Scaffolding** — `saxo` added to the 4 type unions, splash card + gold `.card-saxo`, route in
   `App.tsx`, `.theme-saxo` accent. *(done)*
2. ✅ **`SaxoScoreView`** — `ScoreView` fork; baked MEI loaded as-is; hand overlays dropped;
   `window.innerWidth` → `app.screen.width` so cursor/scroll/drag work in the 3/4 column;
   single-staff render at Verovio `scale: 80`, scale cap 2. *(done)*
3. ✅ **`SaxoApp`** — left/right `main` layout (VirtualSaxo 1/4 + SaxoScoreView 3/4); reuses
   header/PlayControls/SongSelector/StartOverlay; `useMidiFile()` with default `'both'`. *(done)*
4. ✅ **`VirtualSaxo` + `saxoFingering.ts`** — minimalist sax SVG; A4–E5 fingering table; driven by
   `expectedNotes`; `SAXO_INPUT_TRANSPOSE_SEMITONES` wired in `useGameLogic` (default 0). *(done)*
   - Verified headless (CDP): splash→saxo→song loads; score renders transposed to A major; the
     expected note's keys light up (C#5→all-open, B4→key 1); no runtime exceptions.
   - ✅ Input offset measured against a real TravelSax via the calibration readout = `+12`.
   - ⏳ **Still TODO here:** source the awkward chromatic fingerings (bis Bb, fork F#) from a chart.
5. ✅ **Jazz scale generator** — `sax:` exercise URLs resolved like the piano
   `scale:` ones, a builder in the song selector, and the piano generator's
   engraving code extracted into a shared notation layer. See
   [saxo-scales.md](saxo-scales.md); validated with `npm run check:jazz` and
   headlessly in the browser (splash → saxo → generator → score view).
6. **Polish** — ✅ sax timbre in `useAudio` (saxo uses a reed-ish sawtooth `PolySynth` + lowpass +
   vibrato instead of the piano sampler); ✅ `VirtualSaxo` redrawn as a thin **outline** sax with the
   **full key layout** (octave, front F, bis, B/A/G + F/E/D stacks, palm cluster, side keys, left
   pinky table, F♯ alternates, low Eb/C) — pressed keys light gold per note. ⏳ remaining: broaden the
   curated set + fingering range, fine-tune score vertical sizing.

---

## 9. Decisions & open questions

**Decided / resolved:**
- ✅ **Sax default = Alto (E♭, transpose up M6).** Single constant (`SAX.interval`) in the build
  script; Tenor/Soprano are config flips later.
- ✅ **Adaptation is offline** (build script + baked `public/saxo/`), keeping runtime loading clean.
- ✅ **Chord flatten = top note** (the melody).
- ✅ **Verovio transpose is consistent** across `getMEI()`/SVG and `renderToMIDI()` — verified, so
  no hand-rolled pitch math needed.
- ✅ **First range = A4–E5** via curation; no clamping/octave-folding required for the MVP set.

**Decided / resolved (cont.):**
- ✅ **TravelSax input offset = `+12`** — measured via the `VirtualSaxo` calibration readout: the
  controller sends the written pitch class one octave below the staff (§3). Shared constant in
  `useGameLogic`, also used for the panel's "held" cue.

**Still open:**
- **Audio timbre** — keep the piano sampler for the MVP, or wire a sax sample set / reed synth in
  `useAudio` (§5). Cosmetic; deferred.
- **Broadening the song list** — when going past A4–E5, extend the `VirtualSaxo` fingering table to
  the chromatic + altissimo/low-pinky range, and add a graceful out-of-range fallback.
</content>

---

## Appendix: TravelSax physical-key protocol (decoded)

The TravelSax reports each finger key independently of breath (verified by
sniffing a real device; matches the `play.odiseimusic.com` app's own
`t=14, n=15` constants):

- **CC #14** (`Bn 0E vv`) — a key was **pressed**; `vv` is the key index (0–22).
- **CC #15** (`Bn 0F vv`) — that key was **released**.

Maintain a set: add on CC#14, remove on CC#15 → the live fingering, with no
note-on required. `useMidi()` exposes this as `saxKeys: number[]`.

Each drawn key in `VirtualSaxo` carries its device key index (`code`, traced
against real hardware), so the chart lights the physically pressed switches
directly from `saxKeys` — no learned table needed.
