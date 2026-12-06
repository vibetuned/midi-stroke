---
title: Getting started
description: What you need, how to connect your MIDI instrument, and your first session in Midi Stroke.
---

## What you need

- **A MIDI instrument** — a keyboard for piano, a pad controller (built for
  the Yamaha FGDP-50) for drums, or a wind controller (built for the
  TravelSax) for saxo. Theory works without one.
- **Midi Stroke** — the [desktop app](../desktop/) on macOS, Windows or
  Linux, or the web app in a browser with Web MIDI.

### Install the desktop app

This is the way to run it. MIDI is handled by the operating system
(CoreMIDI, WinMM, ALSA), so no browser support question arises, hot-plugging
a controller works, and everything runs offline.

```sh
brew install --cask vibetuned/tap/midi-stroke   # macOS
winget install Vibetuned.MidiStroke             # Windows
```

On Debian and Ubuntu there is a signed apt repository, and an AppImage for
everything else — see the [desktop app page](../desktop/) for both, and for
what each release ships.

### Or use the browser

**[ms.vibetuned.com/app](https://ms.vibetuned.com/app/)** runs the same
trainer in **Chrome, Edge or Opera**. Safari and Firefox don't ship the Web
MIDI API, so on those the desktop app is the only option.

Either way, plug your instrument in first (so it's detected right away), then
pick an instrument card.

### On a phone

The browser app works on a phone too — Chrome on Android plays with a USB or
Bluetooth MIDI instrument; Safari on an iPhone has no Web MIDI, so there the
score and playback work, but not playing in. Hold the phone **sideways**: the
piano, drums and saxophone show the **score**, or your **instrument** (the
keyboard, the drum grid, the fingering), across the whole screen — switch with
the toggle at the top left.

- The **top notch**, with the song's name, opens the menu: back, the song
  navigator, statistics and playback.
- The **bottom notch** opens the play controls — mode, hands, the ⚙
  settings — and its **▶** plays and pauses without opening them.
- In *By ear*, its panel stays on screen.

Installed from the browser (*Add to Home screen*), the app stays in landscape.

## First session

1. **Start** — the first click boots the audio engine (one gesture is needed
   before any app may make sound).
2. **Piano only: calibrate your keys** — press the lowest and the highest key
   of your keyboard once. The virtual keyboard then only draws keys you
   actually have. It is asked once and remembered on the device;
   **Recalibrate** in the [settings](#settings) asks again.
3. **Pick a piece** — collections on the left, pieces on the right. The
   badge on a piece shows your best precision so far. Next time, **▶ Continue**
   at the top offers the piece you played last, and the instrument opens in
   the mode — and, on the piano, with the hands — you left it in.
4. **Play.** The score scrolls under a fixed cursor; the virtual instrument
   at the bottom (or the fingering chart, for saxo) glows the notes to play.

## The two modes

| Mode | What happens |
|---|---|
| **Rhythm** | Playback runs in time. A key counts when it is struck within 170 ms of its note, early or late, whatever the tempo. Every note of a chord has to be played for the chord to count; a key struck a second time for the same note is one too many. Late, missed or wrong notes count against your precision. |
| **Practice** | Playback pauses at every note (or chord) and waits until you press exactly the right keys, then moves on. Wrong presses are counted but never block you. |

Pressing **play** counts you in first: a bar, in large numbers over the
score and a click on each beat (unless the sound is muted) — **4, 3, 2,
Start** in 4/4, **3, 2, Start** in 3/4, **2, Start** in 2/4. The score's own
rest is the "1": the music comes in one beat after *Start*. A quick 6/8 is
counted in two dotted quarters (**2, Start**), a slow one in six eighths
(**6, 5, 4, 3, 2, Start**). Press play again while it counts to stop it, or
switch the count-in off in the [settings](#settings).

You can also start from your instrument: while a song waits at its start, a
small **Press any key to start** shows where the count will appear, and any
key (on the drums any pad, on the saxophone any note) starts it, count-in and
all. A key pressed while the song is paused part-way through doesn't restart
it, so you can try a note freely — unless *Start mid-song from the
instrument* is on in the settings, when it says **Press any key to continue**
and does.

## Transport & controls

- **Tempo** — in the ⚙ settings, a slider from 20 to 240 BPM (quarter notes
  per minute), with ↑ / ↓ for steps of 5 as you play; everything (score scroll, practice pauses, hit windows)
  scales musically with it. If the score **states its own tempo** it opens at
  it, and the slider shows the marking — *score ♩ = 160* — with a way back to it
  once you have moved away. A score that changes tempo along the way is
  followed as it plays, and slowing it down keeps every section in proportion.
- **Seek** — drag the score itself, click/drag the minimap strip at the top
  (piano & saxo), or use the arrow keys. Dragging pauses the music; with
  *Pause while scrolling* off in the settings, it plays on from where you let
  go.
- **Hand selection (piano)** — L / R / both; the inactive staff dims and its
  notes stop being expected.
- **Stats** — precision, combos and history are kept per piece and per mode,
  on the device. The 📊 button in the header opens the history. The desktop
  app and your browser keep separate histories, since each stores its own —
  **Export / Import** there takes your progress from one to the other
  ([below](#moving-your-progress)).

## Practice that reacts

- **▤ Steps** (piano and saxophone) cuts the piece into steps of a few bars —
  never through a slur or a held note, so no phrase is broken. The first one
  loops; play it cleanly — every note, no wrong key — and the music stops, the
  next step is put in its place and counted in. After the last, the whole
  piece. **◀ ▶** move by hand, **✕** goes back to the whole piece. With
  *Start a step again at a mistake* on in the [settings](#settings), a wrong
  key or a missed note takes the step straight back to its first bar, counted
  in again, instead of letting it play on to its end.
- **↗ Tempo ramp**, while something loops in Rhythm: slow a passage down to
  learn it, and playing it well brings it back. A time through played cleanly
  and the tempo goes up 5, as far as the fastest the piece has been set to —
  the tempo it opened at, unless you have set a faster one; a rough time
  through — mistakes worth more than a quarter of its notes — and it comes
  down 5. A drum pattern loops by itself, so the ramp is there as soon as one
  is open.
- **⟲ Loop bars…** in the [results](#at-the-end-of-a-piece) puts the bars
  where your mistakes were thickest on a loop.

## At the end of a piece

When a piece plays to its end, its results open:

- **The numbers** — *precision* (the notes right the first time, out of the
  notes to play; a chord is one), *accuracy* (as the header shows it while you
  play), hits, wrong notes, missed notes, your longest combo, how early or late
  your keys were on average, and how long you played. Hover over one for what
  it counts. In Rhythm, three more that are shown without changing the score:
  **Perfect**, the share of your hits within 50 ms of their notes; **Held**
  (piano and saxophone), the share of notes you held for their length — notes
  written staccato left out; and **Dynamics**, where the score has markings,
  how many of its changes of level your playing followed.
- **Progress** — this session's precision against your earlier sessions of the
  same piece and mode, with the change since last time, or a new best.
- **Mistakes** — the whole piece as a strip, each bar marked, with a red line
  for each wrong note and an orange one for each note missed.
- **Timing** (Rhythm) — the visual metronome's wave for the whole piece, down
  on every beat and up between, with a dot for every key you played: white
  where it was perfect, yellow where good, amber where only just in time, red
  where it played nothing, an orange ring where a note went unplayed. A dot in
  a trough is on the beat; on the slope before it, early; after it, late.
  Scroll it, or click the strip above to go to a part.
- **Dynamics** (Rhythm and Practice) — how hard each key was struck, higher
  for louder, with a line through them that rises through a crescendo and
  falls through a diminuendo. After Rhythm it is under the wave, on the same
  bars; after Practice, on bars of its own, each key at the note it answered.
  Where the score has dynamics, what it asks is drawn behind as a dashed line
  — flat from marking to marking, sloping under a hairpin. Compare the shape,
  not the height: every keyboard is loud in its own way.
- **Breath** (saxophone, Rhythm and Practice) — with a wind controller that
  reports your breath, the strip is how hard you were blowing through the
  whole piece: the attack of each note, how evenly you held it, how you let it
  go. Practice waits for each note, and the waiting is left out. Without
  breath from the controller, it is the dots of *Dynamics*, as on the piano.
- **⟲ Loop bars…** goes back to where the mistakes were thickest, on a loop.
- **↺ Replay** plays the piece again, count-in and all; **Play next** opens the
  next piece of the collection and starts it once it has loaded. After a
  Practice session, **Rhythm** switches to Rhythm and plays the piece again,
  timed.
- On the piano, **L / L+R / R** stands beside ↺ Replay: choose the other hand,
  or both, and play again. It is the same choice as in the play controls.

A drum pattern loops on, so it has no end to show — each time round is kept as
a session of its own; *By ear* keeps its own results.

## Settings

The **⚙** button at the end of the play controls opens what you set once
rather than play with. Each setting is remembered on the device.

| Setting | On | Off |
|---|---|---|
| **Sound on** | The metronome's click and your instrument's sound. | Silent. |
| **Tempo** | The slider, with the score's own marking and a way back to it. | — |
| **Count in before play** *(on)* | A bar counted in before the music. | Play starts at once. |
| **Start mid-song from the instrument** *(off)* | A song paused part-way through starts again from any key, pad or note. | Only a song waiting at its start does. |
| **Pause while scrolling** *(on)* | Dragging the score or the minimap stops the music. | The music stops only while you drag, and plays on from where you let go. |
| **Start a step again at a mistake** *(off; piano and saxophone)* | Learning in Steps, a wrong key or a missed note takes the step back to its first bar, counted in again. | The step plays on to its end and comes round. |
| **Visual metronome** *(on)* | The arrow on the cursor and its wave. | Hidden. |

Four more are not switches:

- **Cursor follows** — what the page is placed by as it moves under the
  cursor: **bar lines** (as it comes) or **notes**. Either way the page
  crosses each bar at one speed. By the bar lines a bar starts at its line, so
  on its first beat the cursor is still just short of the note, and catches up
  through the bar. By the notes a bar starts halfway to its first note, which
  keeps the cursor nearer the notes — within about half a note's width where
  the notes of a bar are evenly spaced. Where a bar mixes long and short
  notes, as drum patterns and jazz licks do, it helps less, and in some
  pieces not at all.
- **Timing** — your setup's delay. Every setup takes a moment between a sound
  and your key for it: the speakers' or headphones' own delay — a wireless
  one's can be a fifth of a second — and the instrument's. **Measure** plays
  eight clicks; play a key on each, and that moment is taken off before your
  timing is judged. Measure again when you change how you listen. The
  [games](../games/) share it.
- **Keyboard** (piano) — the range you calibrated, with **Recalibrate**.
- **Controller plays** (saxophone) — which octave your controller sends for a
  note on the staff: **8vb** (a TravelSax, the default), **as written**, or
  **8va**.
- **Notation size** (saxophone) — **75 %**, as it comes, or **100 %**, which
  fills the score's band of the screen: larger notes, and about a third less
  music ahead of the cursor. You can change it part-way through a piece.

## Moving your progress

Everything you do stays on the device, so a new device starts from nothing.
**Export / Import** in the 📊 statistics panel carries it over: your
statistics and sessions, the games' best results and the theory course's
progress, as one file.

- **Export** — *Save as a file*, *Share the file…* on a phone, or *Copy as
  text* to paste into a note or a message to yourself.
- **Import** — choose the file or paste the text. What it holds is shown
  first; **Add to this device** adds it to what is there. Every session of
  either device is kept, and nothing on this one is lost. Importing the same
  file again changes nothing.

Settings stay where they are: a keyboard's range, a pad map and a measured
delay belong to the device they were made on.

## Hearing the score

The **🎧** button in the header, beside the 📊 stats, opens the playback panel
with three choices. The button lights up whenever the score is being played:

- **Playback off** — the score stays silent and only your own playing sounds, which is how the
  trainer has always worked.
- **Play in sound** — the score plays as it scrolls, on the same instrument you are practising:
  the piano samples, the saxo reed tone, or the drum kit.
- **MIDI → *your device*** — instead of sounding locally, playback sends note-on and note-off to
  that output, so your own synth, module or DAW plays the part. Drums go out as General MIDI
  pads on channel 10.

The setting is remembered, and the exercise builders share it: each has a **▶ Listen** button that
plays the exercise you just built before you commit to practising it.

## The visual metronome

On the cursor — the line that shows what to play now — a small arrow points
back over the music and swings with the tempo: down to the bottom on every
beat, up to the top between beats. As it goes, it draws its wave over the clef
and the key signature, and every key you press leaves a dot on the wave, where
the arrow was.

- A dot in a **trough** is a note on the beat.
- A dot on the **slope before** a trough came early; one on the **slope
  after**, late — the further up the slope, the further off.
- Notes between the beats sit higher up: an eighth halfway between two beats
  lands at the top.

![The visual metronome](/screenshots/visual-metronome.png)

The beat is the meter's — a quarter in 4/4, a dotted quarter in 6/8 — counted
from each bar line, and the arrow follows what you hear: it reaches the bottom
as the metronome clicks. On the drums, which have no clef strip, the wave runs
over the bar you have just played.

*Visual metronome* in the [settings](#settings) hides it, and brings it back;
the app remembers which.

Scores open without instrument names at the start of the staves, so the clef
strip stays clear for the wave.

## MIDI status

The pill in the top-right shows whether MIDI is live and how many input
devices are connected. All connected inputs are listened to at once — no
device picking needed.

In the desktop app the connection is native, so a device plugged in mid-session
appears on its own. In the browser the first session asks for the Web MIDI
permission, and the pill stays red until it is granted.
