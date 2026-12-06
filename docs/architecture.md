# Midi Stroke — Architecture Overview

This document describes the **shared engine** the instrument apps — Piano, Drums, Saxophone — are
built on. Read this first; the per-instrument docs ([piano-app.md](piano-app.md),
[drums-app.md](drums-app.md), [saxo-app.md](saxo-app.md)) only describe what each app does
*differently*. Two more apps stand beside them: Theory ([theory-app.md](theory-app.md)) and Games
([games.md](games.md)). How a key is judged has its own page ([judging.md](judging.md)), and so
has what practice does with it ([practice.md](practice.md)).

---

## 1. What the app does

Midi Stroke is a sight-reading / rhythm trainer. It:

1. Loads a music score (an **MEI** file) and renders it to an SVG with **Verovio**.
2. Renders that SVG as a horizontally-scrolling "score view" on a **Pixi.js** canvas, with a
   fixed playhead/cursor.
3. Reads the score's **timemap** from Verovio — every note's start, end, pitch and staff — which is
   the single source of truth for playback, the cursor and the judging.
4. Plays a metronome, the player's own instrument and, when asked, the score itself through
   **Tone.js**, whose transport is the clock.
5. Listens to a connected **MIDI instrument** and judges what the player presses against what the
   score expects.
6. Shows a per-instrument "virtual instrument" that lights up what to press next.

There are three modes (`GameMode`):

- **`standard`** (*Rhythm*): playback runs continuously; each note must be struck in time.
- **`practice`**: playback pauses on each note-group and waits for the right note(s).
- **`ear`** (*By ear*, piano and saxophone): hear a phrase, play it back
  ([learn-by-ear.md](learn-by-ear.md)).

---

## 2. Tech stack

| Concern | Library |
|---|---|
| UI | React 19 + TypeScript + Vite 7 |
| Notation rendering, timemap, MusicXML → MEI | [Verovio](https://www.verovio.org/) 6 (WASM) |
| Score canvas | Pixi.js 8 (SVG rasterised into sliced textures) |
| Audio / transport / timing | Tone.js 15 |
| MIDI input | Web MIDI API in a browser; a native bridge in the desktop and phone shells |
| Shells | Tauri 2 (desktop, Android, iOS) — [mobile.md](mobile.md) |
| Offline | vite-plugin-pwa (Workbox) — §7 |

---

## 3. Entry & routing

```
main.tsx → <ErrorBoundary> → App.tsx
    ├── 'splash' → <SplashScreen onSelectApp=… />
    ├── 'piano'  → <StatsProvider><GameProvider instrument="piano"><PianoApp/></…></…>
    ├── 'drums'  → …instrument="drums"…<DrumsApp/>
    ├── 'saxo'   → …instrument="saxo"…<SaxoApp/>
    ├── 'theory' → …instrument="theory"…<TheoryApp/>
    └── 'games'  → <GamesApp/>            (no providers: the games keep their own state)
```

- [App.tsx](../src/App.tsx) keeps `currentApp` and `initialSong` — a piece to open straight away,
  set when a game hands a piece over to an instrument.
- [SplashScreen.tsx](../src/components/SplashScreen.tsx) shows one card per app.
- **Each app has its own `StatsProvider` and `GameProvider`.** A provider reads what is stored as it
  mounts and writes as it goes, so progress carries from one app to the next through storage.
- The `instrument` prop on `GameProvider` is the single source of truth for which instrument is
  active. It is **read-only** to consumers — set once at mount.
- [ErrorBoundary.tsx](../src/components/ErrorBoundary.tsx) wraps it all: an error while rendering
  stops the transport and shows what went wrong, with **Reload** and **Report it**, in place of a
  blank page.

> **Adding an instrument** touches every place in the switch-point table of §9.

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
| `instrument` | `'piano' \| 'drums' \| 'saxo' \| 'theory'` | Active instrument (provider prop, read-only). |
| `selectedSong` | `string \| null` | The loaded piece: a library path, `opfs:…`, a generator's URL (`scale:`, `sax:`, `drums:`, `lick:`, `groove:`), `local:<name>` for a file opened for the session ([localScores.ts](../src/utils/localScores.ts)). |
| `timemap` / `loadTimemap` | `TimemapData \| null` | The loaded score as the app plays it ([timemap.ts](../src/utils/timemap.ts)) — §4.1. |
| `playPosition` | `number` | The transport's position, polled every 50 ms: **ticks, a look-ahead in front of the sound**. Fit to wake things up, not to time them ([judging.md](judging.md) §1). |
| `playSizeTicks` | `number` | The piece's length in ticks. |
| `isPlaying` / `setIsPlaying` | `boolean` | Transport play/pause state. |
| `tempo` / `setTempo`, `tempoLock`, `scoreTempo` | | The opening tempo as played; the slider; a recording's tempo while it accompanies; the score's own tempo map. |
| `seek(ticks)` | fn | Jump the transport to an absolute tick. |
| `gameMode` / `setGameMode` | `'standard' \| 'practice' \| 'ear'` | The mode. Rhythm or Practice is remembered per instrument. |
| `waitingForNotes`, `resumePractice` | | Practice: the pitches the player must press to continue; go on. |
| `songCompleted` / `setSongCompleted` | `boolean` | A session has just ended (§6, the results). |
| `loopRange` / `setLoopRange` | `LoopRange \| null` | Bars chosen on the minimap. |
| `playLoop`, `loopsAsPasses` | | What the transport plays round: the bars chosen, or a drum pattern's own bars — and whether each time through is a session of its own. |
| `steps`, `stepping`, `tempoRamp`, `loopPass` | | Practice that reacts ([practice.md](practice.md)). |
| `pianoRange` / `setPianoRange` | `{min,max} \| null` | **Piano**: the keyboard's range. Remembered; `null` asks again. |
| `handSelection` / `setHandSelection` | `'right' \| 'left' \| 'both'` | **Piano**: which staff is played. Remembered. |
| `saxoInputTranspose` | `number` | **Saxophone**: semitones added to what the controller sends to reach the written staff. Remembered. |
| `saxoNotationSize` | `'100' \| '75'` | **Saxophone**: how large the notation is drawn, as a percentage of the size that fills its band. Remembered (`midi-stroke-saxo-notation-size`); 75 % until changed. |
| `countIn`, `midiStartAnywhere`, `pauseOnScroll`, `visualMetronome`, `isMetronomeMuted`, `playbackTarget` | | The ⚙ settings and the 🎧 panel's choice, remembered. |

### 4.1 The timemap and the tick model

Everything is counted in **transport ticks**: `TONE_PPQ = 192` to a quarter note. Verovio gives
each event's position in quarter notes (`qstamp`), so a tick never depends on the tempo: the slider
scales playback through the transport's BPM without moving a single note.

`extractTimemap(toolkit, meiDoc)` reads, from the loaded document:

- `onsets` — every moment with a note to strike: its tick, and each note's MIDI pitch (as Verovio
  resolves it: key signature and accidentals applied), staff, end tick (ties merged, so a held note
  appears once), notehead (drums), `@vel` (grooves), staccato;
- `measureTicks`, `totalTicks`, `meter`;
- `tempo` — the score's own ([tempo.ts](../src/utils/tempo.ts));
- `dynamics` — the markings it engraves ([dynamics.ts](../src/utils/dynamics.ts));
- `slurs` — its slurs and phrase marks ([steps.ts](../src/utils/steps.ts)).

Before a score is loaded it is prepared, in memory only ([mei.ts](../src/utils/mei.ts),
[expandRepeats.ts](../src/utils/expandRepeats.ts)): repeats and jumps written out, a one-beat
**count-in measure** put first when it has none (so the music starts at tick 192), ids given to
notes without one, every tie given its end, instrument names removed.

### 4.2 The playback hooks

[src/hooks/useMidiFile.ts](../src/hooks/useMidiFile.ts) holds the hooks that follow the transport,
one called by each app:

- `useMidiFile()` — piano and saxophone. Schedules the practice pauses on the transport at each
  onset (filtered by `handSelection` on the piano), polls the position every 50 ms, and ends the
  piece when it has been **heard to its end** (`pieceEnded`: the played clock, not the transport's
  look-ahead).
- `useDrumsMidiFile()` — drums. Waits on pads (`padForScoreNote`); a pattern of up to four bars
  loops on the transport's own loop, anything longer plays through and ends as a piece does.

The end of a session goes through [useFinishSession.ts](../src/hooks/useFinishSession.ts)
([judging.md](judging.md) §3).

### 4.3 What the device remembers

All in `localStorage`, nothing leaves the device. Reading never trusts what it finds.

| What | Where |
|---|---|
| The ⚙ settings, the playback target | [GameContext.tsx](../src/context/GameContext.tsx) (`useStoredFlag`) |
| The keyboard's range, the mode per instrument, the hands, the piece last played per instrument, the saxophone controller's octave | [remembered.ts](../src/utils/remembered.ts) |
| The device's delay | [games/latency.ts](../src/games/latency.ts) |
| Statistics, the games' bests, the theory course's progress | §8 |
| The drum pad map, the phone layout override, a score server's address | their own modules |

Imported scores and accompaniments are in the Origin Private File System
([opfs.ts](../src/utils/opfs.ts)), library scores once opened in the Cache API (§7).

---

## 5. Hooks

Instrument-agnostic unless said otherwise.

### `useVerovio()` — [useVerovio.ts](../src/hooks/useVerovio.ts)
Loads the Verovio WASM module and exposes `{ toolkit }`, one per mount: Verovio merges options into
the instance it is given, so consumers with different rendering options must not share one. The
toolkit renders MEI — `toolkit.loadData(mei)` → `toolkit.renderToSVG(1, {})` — and gives the
timemap (`renderToTimemap`, `getMIDIValuesForElement`).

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
Consumers listen in one of three ways:
- `useMidi()`: the state, for display. That covers `activeNotes` (held keys), `lastNote`, the
  devices, the breath level and the TravelSax keys.
- `subscribeMidiBreath(fn)`: one call per breath message — CC 2, 7, 11 or channel pressure — with
  the `performance.now()` it arrived at. The state's `breath` is for the meter; the saxophone's
  breath through a session ([useBreathLog.ts](../src/hooks/useBreathLog.ts)) needs every message
  and its time.
- `useMidiNotes({ onNoteOn, onNoteOff })`: one call per message, for anything that must react to
  every key. That covers scoring, practice, By ear, calibration, the pad-map editor, theory input
  and the live instrument sound. A note-on carries its velocity and the `performance.now()` it
  arrived at; a note-off, the note and the same kind of time. React merges state updates made in
  the same frame, so a consumer watching `lastNote` would see two quick notes as one: a chord, a
  fast run, a drum roll. Inside a handler, `getMidiState()` gives the keys held at that moment,
  this one included.

The handlers are kept in a ref refreshed on each render, not `useEffectEvent`: React 19.2 never
refreshes an effect event inside a `memo()` component, and `VirtualPiano` and `VirtualSaxo` are
both memoised.

### `useGameLogic()` — [useGameLogic.ts](../src/hooks/useGameLogic.ts)
The scoring brain, called once per app. It returns:
- `expectedNotes` — the notes to press now, from the timemap and the polled `playPosition`: what
  the virtual instrument glows. A guide; it judges nothing.
- `verdicts` — what the judge said of each key held down, so a pressed key is coloured by its own
  judgement.

In **Rhythm** every key is judged as it arrives (`useMidiNotes`), on the clock the player is timed
on, by [rhythmJudge.ts](../src/utils/rhythmJudge.ts); every key let go is timed against the end of
its note. In **Practice** it answers the pause the transport is waiting on. Everything judged goes
to the session's log and to the header's counters by one call. It filters by hand on the piano,
moves the saxophone controller's notes into the written octave, and matches drum hits through the
pad map ([drumMap.ts](../src/utils/drumMap.ts)). The rules and the clocks:
[judging.md](judging.md).

### `useAudio()` — [useAudio.ts](../src/hooks/useAudio.ts)
Tone.js playback of *the player's own input*, plus a `MembraneSynth` metronome. The click falls
on the beat the count-in and the visual metronome count — the meter's, at the tempo, from each bar
line (`clickTicks` in [metronomeBeat.ts](../src/utils/metronomeBeat.ts)): a dotted quarter in a 6/8
jig, and on the beat after a pickup. It is silent in practice and while a recording accompanies the
piece. The audio engine is built once per instrument, not on every change of mode. It is
**instrument-aware**, and the three voices are different in kind:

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

[PianoScoreView.tsx](../src/components/piano/PianoScoreView.tsx),
[SaxoScoreView.tsx](../src/components/saxo/SaxoScoreView.tsx) and
[DrumsScoreView.tsx](../src/components/drums/DrumsScoreView.tsx) follow the same shape:

1. **Load the MEI** (`loadSongText`: a fetch, the device's own files, or a generator) and prepare
   it (§4.1).
2. **Render** with Verovio to one very wide single-page SVG (`breaks: 'none'`), and read the
   **timemap** from the same loaded document (`loadTimemap`).
3. **Measure** the SVG offscreen: each measure's place on the page against its ticks
   ([placeMeasures.ts](../src/utils/placeMeasures.ts)) — the map from score tick ↔ horizontal pixel
   (below).
4. **Rasterise** the SVG into canvas slices, each a Pixi `Sprite`, in a scrolling container
   ([scoreRaster.ts](../src/utils/scoreRaster.ts)).
5. **Animate**: a Pixi ticker reads the position **as it is heard** each frame (`cursorTicks`),
   converts tick → x, and scrolls the container so it sits under the fixed cursor.
6. Pointer drag / arrow keys / minimap → `seek()`.

The piano view additionally has: a **sticky clef strip** (the first measure pinned at the
left edge while the rest scrolls), a **minimap** with measure ticks + a playhead + red wrong-note
markers, and **hand-selection overlays** (translucent bands dimming the inactive staff). The
saxophone's is the piano's on a single staff, its clef strip cut down to the clef and signatures
([saxo-app.md](saxo-app.md) §7). The drums view is simpler — the whole pattern is
centred and only the cursor sweeps.

### Where the page stands under the cursor — [placeMeasures.ts](../src/utils/placeMeasures.ts)

Each measure is crossed at **one speed**, from the place the playhead is at its first tick (`from`)
to the place it is at its last (`to`); `tickToGlobalX` and `globalXToTick` are that map and its
inverse, so a page let go after a drag stays where it is. A repeat's second time is on the bars it
repeats. What `from` and `to` are is the ⚙ setting **Cursor follows** (`scrollAnchor`,
`midi-stroke-scroll-anchor`, remembered; `ScrollAnchor`):

| | A measure runs | On a bar's first beat |
|---|---|---|
| **bar lines** (as it comes) | from its bar line to the next | the cursor is at the line: short of the note by the line's clearance — about four fifths of a notehead (10.8 px of the piano's page, 25.2 of the saxophone's, 15.3 of the drums'), more after a key signature or an accidental |
| **notes** | from halfway between its bar line and its first notehead, to the same place in the next bar (`noteStarts`) | half the clearance short; the other half is past the bar's last notes |

- The first notehead is the one on the bar's first tick — of several struck together, the middle
  one ([scoreRaster.ts](../src/utils/scoreRaster.ts) `measureNoteheadLefts`: the heads alone, no
  accidentals). A bar that opens on a rest starts as far past its line as is usual in the score.
  A start is never before its bar line nor after its first notehead.
- The bar lines themselves (`x`, `width`) stay what they are under both: the loop's repeat signs
  go by them, and the clef strip is the same under both. By the notes, then, the cursor is half
  the clearance past a loop's end sign when the loop comes round, as it is past every bar line it
  crosses; and the start sign, which waits by the cursor while the loop plays, waits that much
  before it — where its bar line is as the loop begins (`placeAt` in
  [useLoopMarks.ts](../src/hooks/useLoopMarks.ts)), and where the end sign meets it. On the
  saxophone, whose strip has three staff spaces of bare staff before the cursor, it waits no
  further before it than that has room for (`room`).
- Both placements are made when a score is loaded (`placeScore`); the setting swaps the one the
  ticker and the drag read, with nothing drawn again.
- **What it does, and does not.** Measured on the 468 bundled scores (two drum patterns hold no
  note), each laid out in a browser at its instrument's size; distances from the cursor to the notehead being played, in notehead
  widths (13.6 px on the piano's page, 31.7 on the saxophone's, 17.9 on the drums'):

  | | bar lines | notes |
  |---|---|---|
  | a bar's first beat — halved in every collection | about 0.8 (the piano's jazz licks 1.63, the handwritten saxophone pieces 1.21) | about 0.4 (0.81, 0.60) |
  | mean — piano exercises, Kunz, Hanon | 0.50, 0.58, 0.40 | 0.23, 0.22, 0.23 |
  | mean — saxophone: public domain, English folk | 0.53, 0.51 | 0.23, 0.32 |
  | mean — drum patterns (three collections) | 0.50 – 0.68 | 0.34 – 0.47 |
  | mean — jazz licks: piano, saxophone | 1.16, 0.82 | 0.70, 0.59 |
  | mean — every note of every score | 0.67 | 0.40 |

  Evenly spaced, a bar's noteheads lie on a line in time, and *notes* brings the cursor to within
  half the clearance of each. A bar that mixes long and short notes is not evenly spaced — short
  notes get more room than their time — and one speed per bar is then far off whichever is chosen.
  In 36 of the 468 scores *notes* is worse than the bar lines on one count or the other: the mean
  in 24 (by up to 0.6 of a notehead), the furthest note in 31 (by up to 1.2) — 27 drum patterns,
  6 jazz licks, 3 English folk tunes. Following those would take a place for every notehead, and
  a page that changes speed inside the bar.

`npm run check:scroll` covers both placements on made-up geometry; real engraving needs a browser
to lay it out.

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
Whatever starts the music by itself — a key on the instrument, the next step of a piece, the
results' buttons — goes through `usePlayStart()` in the same file, which starts and never stops:
two of those arriving together must not undo each other.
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
the transport as it is heard (`heardTicks`, [playClock.ts](../src/utils/playClock.ts)), not the
scheduler's lookahead the score's play position uses, so the arrow bottoms out as the metronome
clicks. A key's dot goes where the player was when they pressed it (`playedTicks`: the time heard,
less the device's measured delay), the same time the judge uses — so a key the judge finds on the
beat lands in a trough. Each view hands it the area (clef strip to cursor, the staves'
top line to bottom line) every frame. Scores load without instrument names
(`removeInstrumentNames` in [mei.ts](../src/utils/mei.ts)), which Verovio would print where the
wave goes. *Visual metronome* in the ⚙ settings switches it (`visualMetronome` in the game
context, remembered in localStorage); off, the views hand it no area and it draws nothing.
`npm run check:metronome`.

### The settings — [SettingsDialog.tsx](../src/components/SettingsDialog.tsx)

The ⚙ button at the end of [PlayControls](../src/components/PlayControls.tsx) opens what is set
once: the sound (`isMetronomeMuted`), the tempo slider, `countIn`, `midiStartAnywhere`,
`pauseOnScroll` and `visualMetronome` — game-context flags, each remembered in localStorage
(`useStoredFlag` in [GameContext.tsx](../src/context/GameContext.tsx)) — then **Timing**, the
device's delay with a button to measure it ([judging.md](judging.md) §1), and what is the
instrument's own: the piano's keyboard range with **Recalibrate**, the octave the saxophone's
controller sends and the size its notation is drawn at ([saxo-app.md](saxo-app.md) §7). It shares
its cards with
the 🎧 [PlaybackPanel](../src/components/PlaybackPanel.tsx) ([dialogStyles.ts](../src/components/dialogStyles.ts)):
an icon, a name, and what the option does in its `title`. The dialog is portalled
to `<body>`: on a phone the bar lives in a sliding drawer whose transform would otherwise hold a
fixed dialog inside it. `countIn` off, `usePlayToggle()` starts the transport at once.
`midiStartAnywhere` on, `MidiStartHint` arms on any pause, not only at the start ("to continue").
Dragging the score or the minimap goes through `useScrollPause()`
([useScrollPause.ts](../src/hooks/useScrollPause.ts)): `begin` on pointer-down pauses the
transport, `end` on pointer-up starts it again when it was playing and `pauseOnScroll` is off.

### The results — [SessionResults.tsx](../src/components/SessionResults.tsx)

Mounted once in each app, it is the handler of `songCompleted`. A session ends at an exact place in
the order things happen ([useFinishSession.ts](../src/hooks/useFinishSession.ts)): the judge
settles the notes nobody played, the session's log is set aside, the header's counters start again
— and `SessionResults` takes the finished session, makes its `SessionRecord` from the log alone
([sessionResults.ts](../src/utils/sessionResults.ts) `summarizeSession`), has `recordSessionEnd`
keep it in the song's `sessions` (the last `HISTORY_MAX` per mode) and opens the dialog — not for a
drum pattern, which loops on and records each time through, nor by ear. What the log holds and what
the record is made of: [judging.md](judging.md) §3.

The dialog draws, from the record and the log: the numbers — precision, accuracy, hits, wrong and
missed notes, the longest run, the timing, how many hits were **perfect**, how many notes were
**held** for their length, how many of the score's changes of **dynamics** were followed; a
precision chart over the song's records; the whole piece as a strip with each wrong and missed
note; and in rhythm the visual metronome's wave over the whole piece (`swingAt(beatsAt(...))` at
the meter's `pulseTicksOf` — the cursor's own) as a scrolling SVG, every key a dot on it coloured
by how close it was, and under it on the same bars how hard each key was struck, against what the
score asks — or, on the saxophone with a controller that says, the breath through the whole piece
([breath.ts](../src/utils/breath.ts)). After Practice, which has no wave, the velocities or the
breath have a strip of their own ([judging.md](judging.md) §4). **⟲ Loop bars…** puts the bars where the mistakes were thickest on a loop
([practice.md](practice.md) §3); ↺ Replay calls `usePlayToggle()`; Play next sets the next piece
([useSongNeighbours.ts](../src/hooks/useSongNeighbours.ts), the header's ◀ ▶ too) and plays it once
its timemap has loaded; Rhythm, after a Practice session, sets the mode to `standard` and plays once
it has turned. On the piano the hands stand left of ↺ Replay
([HandSelector.tsx](../src/components/HandSelector.tsx), the play bar's own control): whatever the
results start next plays with them. `npm run check:session`.

## 7. Score assets

- Stored under `public/<instrument>/<collection>/*.mei`.
- Catalogued in `public/<instrument>_files.json` — a flat array of
  `{ path: "<instrument>/<collection>", name: "<file>.mei" }`.
- [SongSelector.tsx](../src/components/SongSelector.tsx) fetches the catalog, groups it by `path`
  and lets the player pick; it offers the piece last played on the instrument again (**Continue**).
  [SongNavigator.tsx](../src/components/SongNavigator.tsx) uses the same catalog for prev/next.
- **Brought in from outside** ([scoreImport.ts](../src/utils/scoreImport.ts)): a file opened for
  the session, or a ZIP kept on the device ([opfs.ts](../src/utils/opfs.ts)). MEI as it is;
  MusicXML — `.musicxml`, `.xml`, compressed `.mxl` — converted to MEI by a Verovio toolkit of its
  own on the way in, so that **only the MEI is kept**. Of a score of several parts, the piano gets
  the part with two staves and the saxophone the first saxophone part; a saxophone part is read as
  written. The drums take MEI only. `npm run check:import`.
- **Offline** ([vite.config.ts](../vite.config.ts)): the app's own files are precached — the
  licks' data, the games' sounds and the licence texts with them — and a score is cached the first
  time it is opened (piano, saxophone and drums MEI; the theory courses' worksheets). A score never
  opened still needs the network. The score server's field in the picker shows only in a
  development build, on a device that has connected before, or with `?server` in the address.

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

## 8. Stats, progress & theming

- **Stats** — [StatsContext.tsx](../src/context/StatsContext.tsx) (the provider) and
  [stats.ts](../src/context/stats.ts) (`useStats()` and the data model). Per-song, per-mode
  (`rhythm`/`practice`) counts and the last fifty sessions, in `localStorage`
  (`midi-stroke-stats`). The store is written a moment after it changes — at most every two seconds
  while keys are coming — and at once when a session ends, when statistics are cleared or imported,
  and when the page is hidden or left. Urgency belongs to the store an update makes, not to the
  moment it was asked for.
- **Progress in and out** — [progressFile.ts](../src/utils/progressFile.ts),
  [ProgressTransfer.tsx](../src/components/ProgressTransfer.tsx), from the statistics panel's
  **Export / Import**: the statistics, the games' bests and the theory course's progress as one
  versioned JSON file — saved, shared, or copied as text. Importing **merges**: every session of
  either side is kept once, the larger of each count, the better result of each game level;
  importing the same file twice changes nothing. Whatever is read — from storage or from a file —
  goes through `sanitize…` first, so a record that is not one never reaches the app.
  `npm run check:progress`.
- **Theme** — CSS custom properties in [index.css](../src/index.css). Default = piano (purple
  `--color-accent: #646cff`); `.theme-drums`, `.theme-saxo`, `.theme-theory` and `.theme-games`
  override it. The app root div opts in via its class.

### Checks

Pure modules have a check each, run in Node with the app's own code bundled by esbuild, Verovio's
WASM and xmldom: `npm run check:<name>`, and `npm run check` for all of them
([scripts/check-all.mjs](../scripts/check-all.mjs)). [ci.yml](../.github/workflows/ci.yml) runs the
lint, the build and every check — and the build on Windows — on pull requests, and the deploy and
release workflows wait for it.

---

## 9. Instrument switch-points (the checklist)

Every place that branches on the instrument string. **Adding a new instrument means visiting each
of these.**

| File | What to change |
|---|---|
| [App.tsx](../src/App.tsx) | Add to `currentApp` union + a routing branch wrapping the new app in `GameProvider instrument="…"`. |
| [SplashScreen.tsx](../src/components/SplashScreen.tsx) | Add card + widen `onSelectApp` prop union. |
| [GameContext.tsx](../src/context/GameContext.tsx), [game.ts](../src/context/game.ts) | Widen `instrument` in `GameState` and the `GameProvider` props union. Possibly add a playback hook; say whether the piece is cut into steps and whether a short score loops. |
| [useGameLogic.ts](../src/hooks/useGameLogic.ts) | What key plays a note (`keyOf`), whether notes are held (releases), the hand filter. |
| [remembered.ts](../src/utils/remembered.ts), [SettingsDialog.tsx](../src/components/SettingsDialog.tsx) | What the device remembers for it, and its own setting, if any. |
| [scoreImport.ts](../src/utils/scoreImport.ts) | Which part of a MusicXML score it takes, or that it takes MEI only. |
| [useAudio.ts](../src/hooks/useAudio.ts) | Pick the voice for the instrument: a sample set, a synth, or a one-shot kit. |
| [PlayControls.tsx](../src/components/PlayControls.tsx) | Hand-selection UI is gated on `instrument === 'piano'`; ensure the new instrument is handled. |
| [SongSelector.tsx](../src/components/SongSelector.tsx) | Gating `if (instrument === 'piano' && !pianoRange) return null;` — confirm new instrument's gating. |
| `public/<instrument>_files.json` + `public/<instrument>/…` | New manifest + score assets. |
| [vite.config.ts](../vite.config.ts) | The offline cache's route for its scores. |
| [index.css](../src/index.css) | New `.theme-<instrument>` block. |
</content>
