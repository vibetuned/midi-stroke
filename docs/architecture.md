# Midi Stroke — Architecture Overview

This document describes the **shared engine** that every instrument app (Piano, Drums, and
the planned Saxo) is built on. Read this first; the per-instrument docs
([piano-app.md](piano-app.md), [drums-app.md](drums-app.md), [saxo-app.md](saxo-app.md))
only describe what each app does *differently*.

---

## 1. What the app does

Midi Stroke is a sight-reading / rhythm trainer. It:

1. Loads a music score (an **MEI** file) and renders it to an SVG with **Verovio**.
2. Renders that SVG as a horizontally-scrolling "score view" on a **Pixi.js** canvas, with a
   fixed playhead/cursor.
3. Derives a **MIDI** performance from the same MEI (also via Verovio) and plays it back through
   **Tone.js**, driving a metronome and the on-screen scroll.
4. Listens to a connected **MIDI instrument** (Web MIDI API) and compares what the player presses
   against what the score expects, scoring hits / misses / wrongs.
5. Shows a per-instrument "virtual instrument" widget that lights up the keys/pads/keys the player
   should press next.

There are two game modes:

- **`standard`** (a.k.a. *rhythm*): playback runs continuously; you must hit each note within a
  timing window.
- **`practice`**: playback pauses on each note-group and waits until you press the correct
  note(s), then resumes.

---

## 2. Tech stack

| Concern | Library |
|---|---|
| UI | React 18 + TypeScript + Vite |
| Notation rendering | [Verovio](https://www.verovio.org/) (WASM) — MEI → SVG and MEI → MIDI |
| Score canvas | Pixi.js (SVG rasterised into sliced textures) |
| Audio / transport / timing | Tone.js |
| MIDI parsing | `@tonejs/midi` |
| MIDI input | Web MIDI API (`navigator.requestMIDIAccess`) |

---

## 3. Entry & routing

```
main.tsx → App.tsx
                ├── 'splash' → <SplashScreen onSelectApp=… />
                ├── 'piano'  → <StatsProvider><GameProvider instrument="piano"><PianoApp/></…></…>
                └── 'drums'  → <StatsProvider><GameProvider instrument="drums"><DrumsApp/></…></…>
```

- [App.tsx](../src/App.tsx) keeps a single state: `currentApp: 'splash' | 'piano' | 'drums'`.
- [SplashScreen.tsx](../src/components/SplashScreen.tsx) shows one card per instrument and calls
  `onSelectApp('piano' | 'drums')`.
- **`StatsProvider` wraps `GameProvider`** so stats persist across instrument switches.
- The `instrument` prop on `GameProvider` is the single source of truth for which instrument is
  active. It is **read-only** to consumers — set once at mount.

> **Adding an instrument touches the routing in 4 type unions** (see the switch-point table in
> §9). This is the seam the Saxo app plugs into.

### On a phone

A phone — a touch screen whose short side is at most 500 px
([useMobileLayout.ts](../src/hooks/useMobileLayout.ts)) — gets its own layout for the piano, drums
and saxophone apps; tablets and desktops get the desktop one, which the phone layout leaves
untouched (each app builds its header once and hands it to whichever layout it renders).
`?layout=mobile` / `?layout=desktop` / `?layout=auto` overrides the detection, remembered on the
device.

- **Landscape only.** Held upright, a phone shows [RotateNotice](../src/components/mobile/RotateNotice.tsx)
  over everything (with a full-screen-and-lock button where the browser allows it, Android's Chrome);
  installed as an app, the manifest asks for landscape.
- **One thing at a time**: [MobileShell](../src/components/mobile/MobileShell.tsx) shows the score
  or the virtual instrument across the screen, picked by a toggle at the top left. Both stay
  mounted (the score view is what loads the song and its timemap); the hidden one is only
  `visibility: hidden`. The score views take a `fill` prop to use the whole height; the
  instruments are drawn at their desktop sizes and scaled to fit by
  [FitBox](../src/components/mobile/FitBox.tsx) (the keyboard may grow longer keys).
- **The rest under two notches**: the app's header (back, the song navigator, live stats,
  playback, statistics) slides down from the top notch, which shows the song's name; the play
  controls slide up from the bottom notch, which carries a ▶/⏸ of its own. The By ear panel,
  when it is up, stays docked above the bottom notch. A small MIDI dot sits top right.
- The splash's phone rules are scoped by `html.phone`, set by the same hook.

---

## 4. State — `GameContext`

[src/context/GameContext.tsx](../src/context/GameContext.tsx) holds the state (`GameProvider`),
and [src/context/game.ts](../src/context/game.ts) is how the rest of the app sees it: `useGame()`,
the `GameState` type, `GameMode`, `HandSelection` and the tempo limits. They are kept apart so the
`.tsx` file exports only a component, which Vite's hot reload needs. The most relevant fields:

| Field | Type | Purpose |
|---|---|---|
| `instrument` | `'piano' \| 'drums'` | Active instrument (provider prop, read-only). |
| `selectedSong` | `string \| null` | Path of the loaded MEI file. |
| `midiData` | `Midi \| null` | Parsed `@tonejs/midi` object derived from the MEI. |
| `ppqRatio` | `number` | `Tone.Transport.PPQ / midi.header.ppq`; scales source ticks → Tone ticks. |
| `playPosition` | `number` | Current transport position in **Tone ticks**. |
| `playSizeTicks` | `number` | Total length in Tone ticks. |
| `isPlaying` / `setIsPlaying` | `boolean` | Transport play/pause state. |
| `tempo` / `setTempo` | `number` | BPM (default 120). |
| `countIn`, `midiStartAnywhere`, `pauseOnScroll`, `visualMetronome`, `isMetronomeMuted` | `boolean` | The ⚙ settings, remembered in localStorage. |
| `seek(ticks)` | fn | Jump the transport to an absolute tick. |
| `loadMidiData(base64)` | fn | Parse a base64 MIDI string, compute `ppqRatio`, set duration. |
| `gameMode` / `setGameMode` | `'standard' \| 'practice'` | Mode toggle. |
| `waitingForNotes` | `number[]` | Practice mode: MIDI pitches the player must press to continue. |
| `removeWaitingNote` / `resumePractice` | fn | Clear waiting notes / resume transport. |
| `songCompleted` / `setSongCompleted` | `boolean` | Set when a song reaches its end. |
| `pianoRange` / `setPianoRange` | `{min,max} \| null` | **Piano-only**: calibrated key range. |
| `handSelection` / `setHandSelection` | `'right' \| 'left' \| 'both'` | **Piano-only**: which staff is active. |

### Tick model

There are two tick resolutions and a fixed offset you must keep straight:

- **Source ticks** — the MEI/MIDI file's own PPQ (e.g. `ppq="128"` in the sample files).
- **Tone ticks** — `Tone.Transport.PPQ` (192). Everything in `playPosition` / `seek` is in Tone
  ticks. Convert with `ppqRatio`.
- **`OFFSET_TICKS = 192`** — a one-beat count-in. Score tick 0 corresponds to
  `playPosition = OFFSET_TICKS`. Both score views and the virtual widgets subtract this offset
  when mapping playback position to the score.

### The playback hooks

[src/hooks/useMidiFile.ts](../src/hooks/useMidiFile.ts) holds **one playback-loop hook per
instrument**, each called by its app:

- `useMidiFile()` — piano. 50 ms poll; **filters notes by `handSelection`**
  (`isTrackActiveForHand(trackIndex, hand)`, where track 0 = right/treble, track 1 = left/bass);
  on song end it pauses and resets to 0.
- `useDrumsMidiFile()` — drums. No hand filtering; remaps MEI pitches to drum-pad MIDI via
  `MEI_TO_PAD`; on song end it **loops** back (`seek(144)`) instead of stopping.

> A new instrument with single-voice melodic behaviour will most likely reuse `useMidiFile()`
> with `handSelection = 'both'`, or get a thin `useSaxoMidiFile()` — see [saxo-app.md](saxo-app.md).

---

## 5. Hooks

[src/hooks/](../src/hooks/) contains four hooks, all but `useGameLogic` are instrument-agnostic.

### `useVerovio()` — [useVerovio.ts](../src/hooks/useVerovio.ts)
Loads the Verovio WASM module once and exposes `{ toolkit }`. The toolkit renders MEI:
`toolkit.loadData(mei)` → `toolkit.renderToSVG(1, {})` and `toolkit.renderToMIDI()`.

### MIDI input — [midiInput.ts](../src/utils/midiInput.ts), [useMidi.ts](../src/hooks/useMidi.ts)
One connection for the whole app, from Web MIDI or the Tauri native bridge, opened on first use.
The bridge is midir on desktop and the native-midi plugin on Android and iOS
([src-tauri/plugins/native-midi](../src-tauri/plugins/native-midi), [mobile.md](mobile.md)); both
raise the same `midi-message` and `midi-devices` events, and the web app calls `midi_start` once it
listens (a phone's bridge starts then).
Notes the app sends — score playback to an output ([midiOut.ts](../src/utils/midiOut.ts)),
the ROLI guide lights ([keyLights.ts](../src/utils/keyLights.ts)) — are noted by
[midiEcho.ts](../src/utils/midiEcho.ts), and a note-on that comes back as their echo (the same key
and velocity, within 40 ms of being sent, as a ROLI Piano does) is dropped before anyone hears it.
Consumers listen in one of two ways:
- `useMidi()`: the state, for display. That covers `activeNotes` (held keys), `lastNote`, the
  devices, the breath level and the TravelSax keys.
- `useMidiNotes({ onNoteOn, onNoteOff })`: one call per message, for anything that must react to
  every key. That covers scoring, practice, By ear, calibration, the pad-map editor, theory input
  and the live instrument sound. React merges state updates made in the same frame, so a consumer
  watching `lastNote` would see two quick notes as one: a chord, a fast run, a drum roll. Inside
  a handler, `getMidiState()` gives the keys held at that moment, this one included.

The handlers are kept in a ref refreshed on each render, not `useEffectEvent`: React 19.2 never
refreshes an effect event inside a `memo()` component, and `VirtualPiano` and `VirtualSaxo` are
both memoised.

### `useGameLogic()` — [useGameLogic.ts](../src/hooks/useGameLogic.ts)
The scoring brain. Exposes `expectedNotes: { note: number; trackIndex: number }[]` — the notes
hittable *right now*, used to glow the virtual instrument. It:
- Computes expected notes from `midiData` + `playPosition` (windowed by tolerance).
- Filters by hand for piano (`activeHand = instrument === 'piano' ? handSelection : 'both'`).
- Matches drum hits through the pad map ([drumMap.ts](../src/utils/drumMap.ts)).
- Judges every key as it arrives (`useMidiNotes`) and records hits, misses and wrongs in the stats.

> This is the **one hook that already branches on `instrument`** (lines ~28 and ~217). A new
> instrument needs a decision here: does it filter by hand (no) and does it remap notes (probably
> not). Default behaviour = piano-without-hands works for a melodic instrument.

### `useAudio()` — [useAudio.ts](../src/hooks/useAudio.ts)
Tone.js playback of *the player's own input*, plus a `MembraneSynth` metronome (muted in practice
mode). It is **instrument-aware**, and the three voices are different in kind:

| Instrument | Voice | Note |
|---|---|---|
| piano, theory | `Tone.Sampler` with the Salamander grand samples | ~10 MB, fetched on first use |
| saxo | reed-ish `PolySynth` (sawtooth → lowpass → vibrato) | synthesized, nothing to fetch |
| drums | the synthesized kit in [drumKit.ts](../src/utils/drumKit.ts) | one-shot voices keyed by **pad number**, not pitch |

Piano and saxo are pitched, so they share the `triggerAttack(freq)` / `triggerRelease(freq)` path.
Drums are not: a pad is a one-shot voice, so the note-on handler calls `kit.trigger(padNote, velocity)`
and there is nothing to release.

### Tempo — [tempo.ts](../src/utils/tempo.ts)
The viewers keep time from the timemap's quarter-note positions and the Tone transport's BPM, never
from Verovio's milliseconds — so a score's own tempo has to be read and handed to the transport, or
every piece plays at whatever the slider says. `extractTimemap()` attaches it as `timemap.tempo`.

- **Where it comes from**, in order of precedence: `@midi.bpm` (quarter notes per minute),
  `@midi.mspb` (microseconds per quarter — the literal MIDI set-tempo value), `@mm` with
  `@mm.unit` / `@mm.dots`, and finally tempo text that spells a metronome mark ("♩ = 132", SMuFL
  glyphs included). On `<scoreDef>` it is the opening tempo; on a `<tempo>` element it is a change
  at that point (`@startid`, else `@tstamp`, else the measure start).
- **Why not Verovio's value**: Verovio ignores `@midi.mspb` altogether, reads a dotted `@mm.unit`
  as 4/3 of the unit instead of 3/2 (dotted quarter = 60 plays at 80), and ignores tempo text. It
  still supplies *where* marks fall — measure starts and note onsets for the loaded document.
- **The slider**: loading a score that states a tempo moves the slider to it; a score that states
  none opens at the tempo the user last chose for such pieces, so one piece's marking never leaks
  into the next. The slider sets the *opening* tempo and later changes keep their proportion to it,
  so half speed halves every section.
- **Following changes**: `GameProvider` owns the transport BPM and, when a score changes tempo,
  polls the playhead every 40 ms rather than scheduling transport events — so seeking back across a
  change restores the earlier tempo too. Auditions (`playTimemap`) integrate time across the same
  tempo map.

### Playback — [playback.ts](../src/utils/playback.ts), [midiOut.ts](../src/utils/midiOut.ts)
Hearing what is on the page, **as sound or as MIDI**. Both sinks are driven from the same
[timemap](../src/utils/timemap.ts) the scrolling score uses, so notation and playback cannot
disagree.

- **Audio** plays the app's own instrument. `useAudio()` registers whatever it built
  (`registerPlaybackVoice`), so a played score sounds on the piano sampler, the saxo synth or the
  drum kit — never a second copy of them.
- **MIDI** sends note-on/note-off to a chosen output port instead, and sounds nothing locally.
  Web MIDI in browsers, the Rust `midi_send` shim in the Tauri shell (which now caches one
  connection **per port**, so the key lights and playback can aim at different devices).
- Two entry points: `playTimemap()` schedules a one-off audition on the audio clock (the exercise
  builders' ▶ Listen), and `schedulePlayback()` attaches the performance to the Tone transport, so
  a piece sounds as it scrolls and follows the tempo slider, seeking and the practice pauses.
- Drums are the special case: the score notates voices as pitches, so both sinks translate through
  `padForScoreNote()` — the notehead is what separates a snare from a rim shot, which is why the
  timemap carries `head`.

The target (`off` / `audio` / a port name) lives in `GameContext` and is remembered. It is set
from two places sharing that one value: the 🎧 panel beside the stats button in each app's header
([PlaybackPanel.tsx](../src/components/PlaybackPanel.tsx)), which spells the three choices out and
lists the MIDI ports, and the compact selector beside each exercise builder's ▶ Listen.

---

## 6. Score rendering pipeline (the ScoreView family)

Both [ScoreView.tsx](../src/components/ScoreView.tsx) (piano) and
[DrumsScoreView.tsx](../src/components/DrumsScoreView.tsx) follow the same shape:

1. **Load MEI** (`fetch`) → parse `meterSig` to compute `ticksInMeasure`
   (`count * (4/unit) * 192`).
2. **Render** with Verovio to one very wide single-page SVG
   (`pageWidth: 60000`, `breaks: 'none'`).
3. **Measure** the SVG offscreen: read each `.system .measure` bounding box to build
   `measureData[] = { id, x, width, startTick, endTick }`. This is the map from score tick ↔
   horizontal pixel.
4. **Rasterise** the SVG into ≤2048px-wide canvas slices, each a Pixi `Sprite`, added to a
   scrolling container.
5. **Animate**: a Pixi ticker reads `playPositionRef` each frame, converts tick → x via binary
   search over `measureData`, and scrolls the container so the current position sits under the
   fixed cursor line.
6. Pointer drag / arrow keys / minimap → `seek()`.

The piano `ScoreView` additionally has: a **sticky clef strip** (the first measure pinned at the
left edge while the rest scrolls), a **minimap** with measure ticks + a playhead + red wrong-note
markers, and **hand-selection overlays** (translucent bands dimming the inactive staff). The drums
view is simpler — the whole pattern is centred and only the cursor sweeps.

> The Saxo view is closest to the piano `ScoreView` (it scrolls) but **single-staff**, so the
> grand-staff / hand-overlay machinery is dropped. See [saxo-app.md](saxo-app.md).

---

### The count-in — [countdown.ts](../src/utils/countdown.ts)

Play — the button, the space bar, the phone's ▶ — goes through `usePlayToggle()`
([usePlayToggle.ts](../src/hooks/usePlayToggle.ts)): a bar counted in before the transport starts,
"4, 3, 2, Start" in 4/4, a beat apart (the meter's beat at the tempo, `pulseTicksOf` in
[metronomeBeat.ts](../src/utils/metronomeBeat.ts): a slow 6/8 in eighths), shown by
[CountdownOverlay](../src/components/CountdownOverlay.tsx) from `countdown` in the game context and
clicked unless the sound is muted. The music comes in one beat after "Start": from the beginning,
the transport starts in time to play the score's count-in rest as the "1"; from anywhere else, that
beat is silent. The transport is started on the audio clock (`transport.start(time)`), so the
count and the music are one pulse. Pressed again while it counts, it stops. By ear has no count.
[MidiStartHint](../src/components/MidiStartHint.tsx) starts it from the instrument: while the song
waits at its start (the count-in, or a loop's first bar) and no `[role="dialog"]` is open, the first
note-on calls the same toggle, once per arming.
`npm run check:countdown`.

### The visual metronome — [visualMetronome.ts](../src/utils/visualMetronome.ts)

A layer on each score view's PIXI stage, under the cursor: a small arrow on the cursor at the
bottom of its swing on every beat (the meter's: [metronomeBeat.ts](../src/utils/metronomeBeat.ts),
counted from each bar line) and at the top between, its trace over the last two to four beats
drawn back to the left — over the sticky clef strip on the piano and saxophone, over the bar just
played (fainter) on the drums — and a dot wherever a key was pressed (`useMidiNotes`). It runs on
the transport at the audio clock's present (`heardTicks`), not the scheduler's lookahead the
score's play position uses, so the arrow bottoms out as the metronome clicks and a key pressed
with the click lands in a trough. Each view hands it the area (clef strip to cursor, the staves'
top line to bottom line) every frame. Scores load without instrument names
(`removeInstrumentNames` in [mei.ts](../src/utils/mei.ts)), which Verovio would print where the
wave goes. *Visual metronome* in the ⚙ settings switches it (`visualMetronome` in the game
context, remembered in localStorage); off, the views hand it no area and it draws nothing.
`npm run check:metronome`.

### The settings — [SettingsDialog.tsx](../src/components/SettingsDialog.tsx)

The ⚙ button at the end of [PlayControls](../src/components/PlayControls.tsx) opens what is set
once: the sound (`isMetronomeMuted`), the tempo slider, `countIn`, `midiStartAnywhere`,
`pauseOnScroll` and `visualMetronome` — game-context flags, each remembered in localStorage
(`useStoredFlag` in [GameContext.tsx](../src/context/GameContext.tsx)). It shares its cards with
the 🎧 [PlaybackPanel](../src/components/PlaybackPanel.tsx) ([dialogStyles.ts](../src/components/dialogStyles.ts)):
an icon, a name, and what the option does in its `title`. The dialog is portalled
to `<body>`: on a phone the bar lives in a sliding drawer whose transform would otherwise hold a
fixed dialog inside it. `countIn` off, `usePlayToggle()` starts the transport at once.
`midiStartAnywhere` on, `MidiStartHint` arms on any pause, not only at the start ("to continue").
Dragging the score or the minimap goes through `useScrollPause()`
([useScrollPause.ts](../src/hooks/useScrollPause.ts)): `begin` on pointer-down pauses the
transport, `end` on pointer-up starts it again when it was playing and `pauseOnScroll` is off.

### The results — [SessionResults.tsx](../src/components/SessionResults.tsx)

Mounted once in each app, it is the handler of `songCompleted` (set by `useMidiFile` /
`useDrumsMidiFile` when the transport reaches the end). It makes the session's
`SessionRecord` ([sessionResults.ts](../src/utils/sessionResults.ts) `summarizeSession`) from the
stats context's counts and the session log, has `recordSessionEnd` keep it in the song's
`sessions` (the last `HISTORY_MAX` per mode, in the same localStorage store as the totals), resets
the session and opens the dialog — not for a drum pattern, which loops on (`drumScoreLoops`), nor
by ear.

The session log ([sessionLog.ts](../src/utils/sessionLog.ts)) is a module-level store, outside
React because keys come faster than renders: `useGameLogic` logs every key judged — a `hit` at the
tick it was heard (`heardTicks`, the audio clock's present) with its `offset` from the note's tick,
a `wrong`, and each `miss` at the missed note's tick — and `SessionResults` the time played
(`sessionPlaying`, from `isPlaying`). `resetSession` clears it with the counts.

The dialog draws, from the record and the log: the numbers; a precision chart over the song's
records; the whole piece as a strip with each wrong and missed note; and in rhythm the visual
metronome's wave over the whole piece (`swingAt(beatsAt(...))` at the meter's `pulseTicksOf` — the
cursor's own) as a scrolling SVG, every logged key a dot on it, the strip showing and moving its
window. ↺ Replay calls `usePlayToggle()`; Play next sets the next piece
([useSongNeighbours.ts](../src/hooks/useSongNeighbours.ts), the header's ◀ ▶ too) and plays it once
its timemap has loaded; Rhythm, after a Practice session, sets the mode to `standard` and plays once
it has turned (the practice pauses read it through an effect). `npm run check:session`.

## 7. Score assets

- Stored under `public/<instrument>/<collection>/*.mei`.
- Catalogued in `public/<instrument>_files.json` — a flat array of
  `{ path: "<instrument>/<collection>", name: "<file>.mei" }`.
- [SongSelector.tsx](../src/components/SongSelector.tsx) fetches `/${instrument}_files.json`,
  groups by `path`, and lets the user pick. [SongNavigator.tsx](../src/components/SongNavigator.tsx)
  uses the same manifest for prev/next.
- MEI files are cached via the Cache API for offline use (`mei-files` cache).

### MEI shape (piano sample)

```xml
<scoreDef>
  <staffGrp>
    <staffDef n="1" ppq="128"><clef shape="G" line="2"/><meterSig count="3" unit="4"/></staffDef>
    <staffDef n="2" ppq="128"><clef shape="F" line="4"/><meterSig count="3" unit="4"/></staffDef>
  </staffGrp>
</scoreDef>
…
<measure n="1">
  <staff n="1"><layer><note dur="4" oct="4" pname="e"/>…</layer></staff>   <!-- treble -->
  <staff n="2"><layer><note dur="2" oct="3" pname="c"/>…</layer></staff>   <!-- bass   -->
  <fing staff="1" startid="#…">3</fing>…                                    <!-- fingerings -->
</measure>
```

- `n="0"` is a one-measure count-in (a rest).
- Chords appear as `<chord><note/><note/></chord>`.
- **Ties** are held, never struck twice. The timemap joins a note to the one of the same pitch
  that starts as it ends, however the tie is written: a `<tie>` between notes or chords (by id,
  with or without `#`, or by beat with `@tstamp`/`@tstamp2`), or `@tie` on a note or a chord. As a
  score loads — after `expandRepeats`, `ensureCountInMeasure` and `ensureNoteIds` —
  `completeTies()` ([mei.ts](../src/utils/mei.ts)) gives every tie its end, the next note of its
  pitch in the same voice, and puts right one that points past it, so Verovio draws exactly the
  ties the app holds. In memory only: the score is not changed. `npm run check:ties`.
- This is exactly the structure the Saxo pipeline must transform: **drop staff `n="2"`, flatten
  chords to a single voice, transpose** — see [saxo-app.md](saxo-app.md).

---

## 8. Stats & theming

- **Stats** — [StatsContext.tsx](../src/context/StatsContext.tsx) (the provider) and
  [stats.ts](../src/context/stats.ts) (`useStats()` and the data model). Per-song,
  per-mode (`rhythm`/`practice`) counts in `localStorage` (`midi-stroke-stats`). The app records
  `recordPlay` / `recordSessionEnd` on completion and resets `sessionStats` on song change. This is
  instrument-agnostic — a new instrument inherits it for free.
- **Theme** — CSS custom properties in [index.css](../src/index.css). Default = piano (purple
  `--color-accent: #646cff`). `.theme-drums` overrides to red `#f5576c`. The app root div opts in
  via `className="app-container theme-drums"`. A new instrument adds a `.theme-saxo` block + a
  splash card class.

---

## 9. Instrument switch-points (the checklist)

Every place that branches on the instrument string. **Adding a new instrument means visiting each
of these.**

| File | What to change |
|---|---|
| [App.tsx](../src/App.tsx) | Add to `currentApp` union + a routing branch wrapping the new app in `GameProvider instrument="…"`. |
| [SplashScreen.tsx](../src/components/SplashScreen.tsx) | Add card + widen `onSelectApp` prop union. |
| [GameContext.tsx](../src/context/GameContext.tsx) | Widen `instrument` in `GameState` and the `GameProvider` props union. Possibly add a playback hook. |
| [useGameLogic.ts](../src/hooks/useGameLogic.ts) | Decide hand-filter (no) and note-remap (no) behaviour for the new instrument. |
| [useAudio.ts](../src/hooks/useAudio.ts) | Pick the voice for the instrument: a sample set, a synth, or a one-shot kit. |
| [PlayControls.tsx](../src/components/PlayControls.tsx) | Hand-selection UI is gated on `instrument === 'piano'`; ensure the new instrument is handled. |
| [SongSelector.tsx](../src/components/SongSelector.tsx) | Gating `if (instrument === 'piano' && !pianoRange) return null;` — confirm new instrument's gating. |
| `public/<instrument>_files.json` + `public/<instrument>/…` | New manifest + score assets. |
| [index.css](../src/index.css) | New `.theme-<instrument>` block. |

These are the exact lines the [saxo-app.md](saxo-app.md) plan walks through.
</content>
