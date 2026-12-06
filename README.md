# Midi Stroke
### Precision-Engineered MIDI Training for Piano, Finger Drums, Saxophone & Music Theory

**Midi Stroke** is a high-performance, web-based training suite designed to bridge the gap between technical execution and professional music notation.
By leveraging real-time MIDI data and industry-standard rendering engines, it provides a data-driven environment for mastering melodic keys, rhythmic percussion, wind-controller saxophone, and written theory.

**▶ Use it now: [ms.vibetuned.com/app](https://ms.vibetuned.com/app/)** · **User guide: [ms.vibetuned.com](https://ms.vibetuned.com/)** · **Desktop app: [install it natively](#install)** · [releases](https://github.com/vibetuned/midi-stroke/releases) · [changelog](CHANGELOG.md) · [report an issue](https://github.com/vibetuned/midi-stroke/issues)

![Instrument selection](docs/screenshots/splash.png)

---

## Install

Midi Stroke runs **in the browser** and as a **native desktop app** (Tauri) for
macOS, Windows and Linux. The desktop build is the same trainer with **native
MIDI** — the shell talks to CoreMIDI / WinMM / ALSA directly, so it needs no Web
MIDI support and hot-plugging devices just works. Everything else is identical
(same scores, modes, imports and stats — stored per app, so the desktop app and
your browser each keep their own).

| Platform | Install | Direct download |
|---|---|---|
| **macOS** | `brew install --cask vibetuned/tap/midi-stroke` | universal `.dmg`, signed + notarized |
| **Windows** | `winget install Vibetuned.MidiStroke` | `*-setup.exe` (NSIS) |
| **Debian / Ubuntu** | signed [apt repository](#debian--ubuntu--apt) | `.deb` |
| **Other Linux** | — | `.AppImage` |
| **Browser** | — | [ms.vibetuned.com/app](https://ms.vibetuned.com/app/) (PWA — installs and auto-updates) |

Every release attaches all four bundles to the
[GitHub releases](https://github.com/vibetuned/midi-stroke/releases) page (the
[latest release](https://github.com/vibetuned/midi-stroke/releases/latest) is
always the one to grab), and what each version ships is recorded in the
[changelog](CHANGELOG.md). The long version of this page, with screenshots, is
[ms.vibetuned.com/desktop](https://ms.vibetuned.com/desktop/).

### macOS — Homebrew

```sh
brew install --cask vibetuned/tap/midi-stroke
```

One universal build covering Apple Silicon and Intel, signed with Vibetuned's
Apple Developer ID and notarized by Apple — no Gatekeeper warning. `brew
upgrade` picks up new versions; the `.dmg` from the releases page installs the
same build by hand.

### Windows — winget

```sh
winget install Vibetuned.MidiStroke
```

Or run the `*-setup.exe` installer from the releases page — it bootstraps the
WebView2 runtime automatically if the machine doesn't have it. The installer is
not code-signed yet, so SmartScreen shows a warning on first run: *More info →
Run anyway*.

### Debian / Ubuntu — apt

The site hosts a signed apt repository, so releases arrive with the system's
regular updates:

```sh
sudo curl -fsSL https://ms.vibetuned.com/apt/midi-stroke.asc -o /etc/apt/keyrings/midi-stroke.asc
echo "deb [signed-by=/etc/apt/keyrings/midi-stroke.asc] https://ms.vibetuned.com/apt stable main" | sudo tee /etc/apt/sources.list.d/midi-stroke.list
sudo apt update && sudo apt install midi-stroke
```

(On a system without `/etc/apt/keyrings`, create it first:
`sudo install -m 0755 -d /etc/apt/keyrings`.) The `.deb` from the releases page
also installs standalone with `sudo apt install ./Midi.Stroke_<version>_amd64.deb`.

### Other Linux — AppImage

Grab the `.AppImage` from the releases page, make it executable, and run it:

```sh
chmod +x Midi.Stroke_*_amd64.AppImage
./Midi.Stroke_*_amd64.AppImage
```

### Browser

Nothing to install: open [ms.vibetuned.com/app](https://ms.vibetuned.com/app/)
in a browser with Web MIDI support (Chrome, Edge, Opera). It is a PWA, so it
installs to the desktop from the browser's own install button and auto-updates;
scores, stats and imports stay on-device.

---

## The Instruments

### 🎹 Piano — [docs/piano-app.md](docs/piano-app.md)

Grand-staff training with hand selection (L / R / L+R), key-range calibration, a sticky clef strip, a seekable minimap with wrong-note markers, and a full virtual keyboard that glows the expected keys per hand.

![Piano app](docs/screenshots/piano.png)

#### Scale generator

The song selector includes a technique-exercise generator: pick any major or minor key on a **circle of fifths** (natural, harmonic or melodic for minors) and it engraves the exercise on the fly — no score files involved. Eleven forms so far: parallel and contrary motion, scales in thirds/sixths/tenths, scale triads (harmonized scale), triad inversions, broken triads, tonic and dominant-seventh arpeggios, and cadences — each in quarters, eighths, sixteenths or triplets, over 1–4 octaves with optional repeats. Standard conservatory **fingering** is engraved on the staff (toggleable), and a live preview shows the exercise before you start.

![Scale generator](docs/screenshots/scale-generator.png)

Generated exercises play like any piece — same modes, tempo control and per-exercise stats (the exercise itself is the stable identity, so your precision history accumulates per key/form). As a practice guide, the virtual keyboard **grays out the keys that don't belong to the exercise's key** — below, E melodic minor leaves only F♮, G♯ and B♭ dimmed in every octave (they stay playable).

![Scale exercise in the score view with foreign keys grayed out](docs/screenshots/scale-game.png)

### 🥁 Drums — [docs/drums-app.md](docs/drums-app.md)

Finger-drumming training built for the **Yamaha FGDP-50**. Looping rhythm patterns on a percussion staff, and whole grooves that play through, with MEI-to-pad MIDI mapping and a step-sequencer grid that tracks the playhead column by column — never moving, each column turning to the next bar as the playhead leaves it. Pads play a **synthesized drum kit** — twelve one-shot voices, velocity-sensitive, with a hi-hat that chokes and a limiter on the bus — rather than the piano sampler.

![Drums app](docs/screenshots/drums.png)

#### Pattern generator — [docs/drums-patterns.md](docs/drums-patterns.md)

Drums have no scales, so what you choose here is a **kit and a density**: a **16-step sequencer** where you pick the voices and how many times each one should hit in the bar, and one of the classical rhythm algorithms decides where those hits land. Every cell is editable by hand, and 🎲 **Propose** rolls playable numbers for the kit you assembled.

![Pattern generator](docs/screenshots/drum-generator.png)

The engines are the standard ones, each answering *given k hits, which of the 16 steps*: **Euclidean** rhythms via Bjorklund's algorithm (the distribution behind most world ostinatos — E(5,8) is the Cuban cinquillo, E(4,16) four-on-the-floor), **metric-weighted Bernoulli** sampling against the hierarchy of the bar, a **shift-register Turing machine** that loops until you raise the variation, a **time-dependent Markov chain** that cannot lose the downbeat, and **cellular automata** (Wolfram rules 30, 90 and 110) that evolve one generation per bar. On top of those, later bars take **Bernoulli pulse jitter** so a repeat is a variation rather than a copy, and accents and velocities come from **1/f pink noise**, which makes dynamics group across a phrase the way a player's do.

The result is engraved as a real percussion score — two layers, kick stems down, beamed per beat, accents marked — and plays like any other piece, with the app's own step grid reading it back:

![A generated pattern in the score view](docs/screenshots/drum-pattern-play.png)

#### Grooves — [docs/drums-grooves.md](docs/drums-grooves.md)

Real drummers' playing to read and play along with: the **1,150 performances of Magenta's Groove MIDI Dataset** — ten drummers on an electronic kit, playing to a click in 18 styles, grooves of up to twenty minutes and fills of a bar or two. Each is put on a grid the way a drummer would write it down: the drummer's own time against the click taken out, then each beat on the simplest grid that holds its hits — eighths, sixteenths, triplets — and the groove's feel kept from beat to beat, so a shuffle stays in triplets and a funk groove in sixteenths. Ghost notes come out in brackets, accents marked, the ride on the top line and the hi-hat foot below the staff. Filter by style, tempo, length, feel or drummer; a long take comes in parts of 32 bars. A groove plays through and stops, the score scrolling under the cursor; a fill loops like a pattern.

![The Grooves browser](docs/screenshots/drum-grooves.png)

![A funk groove playing: ghost notes in brackets, the hi-hat foot below the staff, the step grid already showing the next bar behind the cursor](docs/screenshots/drum-groove-play.png)

### 🎷 Saxo — [docs/saxo-app.md](docs/saxo-app.md)

Single-voice melodic training for wind controllers (built for the TravelSax). The score — transposed for E♭ alto — scrolls on the right, while a minimalist full-key saxophone on the left shows the fingering for each note: glowing keys to press, red keys to release, plus a live breath meter and a mirror toggle for beginners.

![Saxo app](docs/screenshots/saxo.png)

#### Jazz scale generator — [docs/saxo-scales.md](docs/saxo-scales.md)

The saxophone counterpart of the piano scale generator, built for jazz practice rather than conservatory technique. Pick a key on the **circle of fifths** — in **concert pitch**, so you think in the key the band is playing, and the part is engraved transposed for your horn (alto, tenor, soprano or baritone) — then a scale, a pattern, and how much of the instrument to cover.

![Jazz scale generator](docs/screenshots/jazz-generator.png)

The scales are the jazz vocabulary: the **bebop** scales, whose added chromatic passing tone puts the chord tones on the downbeats; the **melodic minor modes** (lydian dominant, altered, locrian ♯2 …); the **symmetrical** scales; and the pentatonic/blues family. The patterns are what players actually practise: scales in thirds, the digital cells (1-2-3-5, 3-5-7-9), triad pairs, and three kinds of chromatic **enclosure** around every chord tone. **Jazz articulation** slurs each offbeat into the downbeat and accents the top of every leap wider than a minor third.

Exercises are laid out on the **real keyed range** of the horn (written B♭3–F6, optionally the high F♯), so "full range" means the Bergonzi-style traversal — root up to the top of the instrument, down to the bottom, back to the root — not an abstract octave count. Generated exercises then play like any other piece, with their own stats:

![Generated bebop exercise in the score view](docs/screenshots/jazz-exercise.png)

#### Jazz licks — [docs/jazz-licks.md](docs/jazz-licks.md)

The vocabulary of the masters, to practise: the **653 most common patterns** of eminent players, as measured by the Jazzomat Research Project in the Weimar Jazz Database. Each lick comes with how it is usually played — its most common rhythm and place in the bar, over its most common chords (lick #10 runs over Cm7 → F7 → B♭maj7) — and who played it most and first. Pick one, filter by kind, shape, length or player, set the key, horn and rhythm (as played, or even quarters, eighths, triplets, sixteenths), and play it in one key or **round the circle of fourths**, spelled from the chords, in your horn's range. The builder is on the piano too, with the lick in the right hand and the chords in the left, held as **shells** or broken in **arpeggios** (1-5-7-10 in eighths). The 50 most common are also in the saxophone and piano libraries.

![The jazz lick builder: lick #10 round the circle, with its usual chords](docs/screenshots/jazz-licks.png)

### 🎼 Theory — [docs/theory-app.md](docs/theory-app.md)

A **train & practice course player**: each course module pairs lesson videos with fill-in-the-blank worksheet exercises rendered as real engraved scores. Instead of playing along with a transport, you *write* music — entering notes from the clickable virtual piano, the circle-of-fifths wheel, or a MIDI keyboard — then check your work, reveal the model answer, or listen to either. Courses (Elementary rudiments, Notation, …) live as content under `public/courses/`, with per-exercise progress and watched-video tracking persisted locally. Exercise types cover interval ear-tests, primary triads and inversions, cadence writing, passing/auxiliary notes, dominant sevenths and more.

![Theory app](docs/screenshots/theory.png)

---

## Documentation

| Doc | What it covers |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | What each release ships — features, install channels, and the platform behaviours probed along the way. |
| [docs/architecture.md](docs/architecture.md) | The shared engine: routing, `GameContext`, hooks, the Verovio→Pixi score pipeline, tick model, assets, stats, theming — plus the checklist for adding a new instrument. |
| [docs/judging.md](docs/judging.md) | How a key is judged in Rhythm: the three clocks, the device's measured delay, the judge's rules, what a session records — grades, held notes, dynamics. |
| [docs/practice.md](docs/practice.md) | Practice that reacts: a piece cut into steps where no phrase is broken, the bars missed on a loop, the tempo ramp. |
| [docs/curriculum.md](docs/curriculum.md) | The piano curriculum (a draft): the library's pieces on six levels by what their scores ask of the hands, what goes with each level, and the repertoire beyond the library by published gradings. |
| [docs/piano-app.md](docs/piano-app.md) | The Piano app (reference implementation). |
| [docs/games.md](docs/games.md) | The Games tab: rhythm games that need no instrument — levels from lessons and library pieces, audio-clock timing and calibration, the Slingshot, the Conductor, Rhythm echo and its canons, the Groove Builder, results in notation. |
| [docs/accompaniment.md](docs/accompaniment.md) | Accompaniments: a recording synced to a piece and played along in Rhythm mode — the sync maths, the sync view, playback and storage. |
| [docs/learn-by-ear.md](docs/learn-by-ear.md) | The By ear mode (piano and saxo): additive call-and-response dictation, the veil, passages, the assessment, and the decisions behind it. |
| [docs/drums-app.md](docs/drums-app.md) | The Drums app and how it differs from Piano. |
| [docs/drums-patterns.md](docs/drums-patterns.md) | The Drums pattern generator: the 16-step sequencer, the Euclidean/Bernoulli/LFSR/Markov/automata engines, pink-noise dynamics, and the percussion engraving. |
| [docs/drums-grooves.md](docs/drums-grooves.md) | Grooves: the Groove MIDI Dataset's recordings, putting a human performance on a grid, the notation, playing through, the scrolling score and the rolling step grid. |
| [docs/saxo-app.md](docs/saxo-app.md) | The Saxo app: design, offline score pipeline, transposition, fingering chart, TravelSax input. |
| [docs/saxo-scales.md](docs/saxo-scales.md) | The Saxo jazz scale generator: transposition/tessitura, the bebop and modern-jazz scales, patterns and enclosures, engraving and enharmonics. |
| [docs/jazz-licks.md](docs/jazz-licks.md) | Jazz licks: the Jazzomat Research Project's 653 patterns, how each is usually played (rhythm, chords) from the Weimar Jazz Database, the lick builder and the library's lick scores. |
| [docs/theory-app.md](docs/theory-app.md) | The Theory app: course/module content model, worksheet exercise engine, video player, input instruments. |

---

## Feedback and contact

Found a bug, have an idea, or want to suggest a piece for the library?
[Open an issue](https://github.com/vibetuned/midi-stroke/issues) on GitHub, or write to
[dev@vibetuned.com](mailto:dev@vibetuned.com). For a bug, say which version of the app you
have (it is in the [changelog](CHANGELOG.md)), whether it is the desktop app or the browser,
your system, and your MIDI device if it is involved.

If you made something the app uses (a score, a sample, a sound) and would like it credited
differently or removed, write to the same address.

## Technical Architecture

The application is built on a web stack trying to be optimized for low-latency audio processing and high-fidelity visual rendering:

* **React (Frontend):** Manages a reactive UI state, ensuring seamless synchronization between MIDI input and visual feedback.
* **Verovio (Notation Engine):** Renders **SMuFL-compliant** sheet music in real-time. By utilizing the MEI (Music Encoding Initiative) format, Midi Stroke provides professional-grade engraving that scales perfectly across all resolutions.
* **Pixi.js (Score Canvas):** The rendered score is rasterised into textures and scrolled on a WebGL canvas for smooth, frame-accurate playhead tracking.
* **Tone.js (Audio Framework):** Handles the web audio pipeline, providing scheduling and synthesis for internal metronomes and practice cues with sample-accurate precision.
* **Web MIDI API:** Facilitates direct, low-latency communication with external hardware, allowing for real-time velocity, timing, and breath-control analysis.

---

## Core Features

* **Hybrid Input Processing:** Specialized handling per instrument —
  - **Piano:** polyphonic, per-hand track filtering
  - **Finger Drums:** rhythmic, notation-pitch ↔ drum-pad mapping
  - **Saxophone:** monophonic wind-controller input with written-pitch transposition and breath (CC) capture
* **Dynamic Notation Mapping:** Interactive sheet music that responds to MIDI input, providing instant visual confirmation of accuracy.
* **Game Modes:** *Rhythm* (play along in time: a key counts when it is struck within 170 ms of its note, early or late, at any tempo; every note of a chord has to be played; a key struck twice for one note is one too many), *Practice* (playback waits for the correct note), and on the piano and the saxophone *By ear*: hear a phrase, play it back from memory, and it grows by a note each time, with the score showing empty bars until each note has been played.
* **Games:** short rhythm games that need no instrument — a key, a tap or a pad. The *Slingshot*: hold to orbit, let go to fling, and how long you hold is the note. The *Conductor*: a singer for every pitch of the tune, conducted a beat at a time — hold each beat, and the song stretches or shortens with you, a piano playing along. *Rhythm echo*: a musical Missile Command — sing the second voice of a canon, the Kunz canons among them, by holding each city's turret on the star's plasma as it crosses the horizon, until the shield dome is charged. *Groove Builder*: a drum groove from the library, built one part at a time like a looper, on a Simon-style wheel of pads: what you play is what it keeps. Lessons teach one idea at a time, songs are real pieces from the library, and the results show the rhythm written out, each note coloured by how it was played, with a way on to play the piece on an instrument.
* **Accompaniment (piano, saxo):** attach a recording to a piece (a backing track, a band, a teacher). Line it up once on its waveform, and it plays along in Rhythm mode, loops included.
* **Loop a passage:** drag the two handles on the minimap to choose bars. They loop in Rhythm and Practice, and By ear they choose the passage to learn.
* **Practice that reacts:** *Steps* cuts a piece into stretches of a few bars — never through a slur or a held note — and loops each until you play it cleanly, then moves on (and, if you set it so, starts the step again at the first mistake). After a piece, the results offer the bars where the mistakes were thickest, on a loop. And with the *tempo ramp* on, a passage you have slowed down climbs back: a loop played cleanly comes round a little faster, as far as where the tempo was; played roughly, a little slower. Details: [docs/practice.md](docs/practice.md).
* **Fair timing on any setup:** every setup takes a moment between a sound and your key for it — wireless speakers and headphones the most. ⚙ → *Timing* measures it by playing along to a few clicks, and takes it off before your timing is judged.
* **Your kit's pad map (Drums):** each note a drum controller sends is assigned to a kit voice. The map starts as General MIDI and you can teach it any module's notes by hitting the pads.
* **Count-in:** play starts with a bar counted in, in large numbers over the score — "4, 3, 2, Start" in 4/4, "2, Start" in 2/4 — clicked on each beat; the score's own rest is the "1", so the music comes in on time. Any key on your instrument starts it too, while the song waits at its start.
* **Results:** at the end of a piece, how it went — precision, accuracy, hits, wrong and missed notes, the longest combo, your timing and how many hits were perfect, how many notes you held for their length, and, where the score has dynamics, how many of its changes you followed — your progress against earlier sessions of the piece, where the mistakes were across the whole piece, the visual metronome's wave for the whole piece with every key you played on it, coloured by how close it was, and under it how hard each key was struck against what the score asks. Then loop the bars you missed, ↺ Replay or Play next — or, after Practice, Rhythm: the same piece again, timed.
* **Settings (⚙):** what is set once, remembered on the device — the sound, the tempo, the count-in, starting mid-song from the instrument, whether dragging the score pauses the music or it plays on from where you let go, the visual metronome, your setup's delay, and each instrument's own: the piano's keyboard range, the octave a saxophone controller sends.
* **Picks up where you left off:** the keyboard's range is asked once; the mode, the hands and the piece last played on each instrument are remembered, and the song picker offers that piece again.
* **Visual metronome:** a small arrow on the cursor dips on every beat and rises between, tracing the wave of the tempo back over the clef and key signature; every key you press leaves a dot on it — in a trough when it is on the beat, on the slope when it is early or late. Piano, saxophone and drums; it can be switched off in the ⚙ settings.

  ![The visual metronome: the wave over the clef, a dot for each key pressed](docs/screenshots/visual-metronome.png)
* **On a phone:** held sideways, the piano, drums and saxophone show the score or the instrument across the screen, a toggle away from each other, with the song and the play controls under a top and a bottom notch. Tablets and desktops keep their layout.
* **Bring Your Own Scores:** open a single score, or **import a ZIP of scores** as a permanent on-device collection (stored in the browser's OPFS, offline-capable, delete anytime). MEI as it is; on the piano and the saxophone, **MusicXML** too (`.musicxml`, `.xml`, compressed `.mxl`), converted as it comes in so that what is kept is the MEI — the piano part of a score of several parts for the piano, the saxophone part, as written, for the saxophone. Scores need no special preparation — the one-beat count-in measure (`n="0"`) is injected automatically at load time if missing, and repeats (repeat bar lines, first and second endings) and jumps (D.C. and D.S., al Fine or al Coda) are written out as the score loads, so it reads straight through.

![Song picker with ZIP import](docs/screenshots/song-selector.png)
* **Scale Generator (Piano):** technique exercises in all 24 keys engraved on demand — scales, intervals, triads, arpeggios and cadences with conservatory fingering — plus key-aware graying of the virtual keyboard.
* **Pattern Generator (Drums):** a 16-step sequencer where you set how many hits each voice plays, and Euclidean, Bernoulli, shift-register, Markov or cellular-automaton engines place them — with pink-noise accents and bar-to-bar variation.
* **Grooves (Drums):** the 1,150 performances of Magenta's Groove MIDI Dataset (CC BY 4.0), put on a grid — straight or swung as played — and written out with ghost notes and accents; grooves play through, fills loop.
* **Jazz Scale Generator (Saxo):** bebop scales, melodic-minor modes, symmetrical and blues scales in any concert key, engraved in written pitch for your horn across its full keyed range — with digital patterns, triad pairs, chromatic enclosures and jazz articulation.
* **Jazz Licks (Saxo and Piano):** the 653 most common patterns of eminent players (Jazzomat Research Project, Weimar Jazz Database), each with its usual rhythm and chords, in any key or round the circle — on the piano with the chords as shells or arpeggios in the left hand.
* **Theory Courses:** video lessons paired with fill-in-the-blank score exercises, answered from piano, circle of fifths, or MIDI input.
* **Playback, in sound or in MIDI:** hear any piece or generated exercise — ▶ Listen in each builder auditions what you just built, and the transport can sound the score as it scrolls. Playback runs on the app's own instrument, or sends note-on/note-off to a MIDI output for your synth or DAW (drums go out as General MIDI pads on channel 10).
* **Instrument-appropriate sound:** the piano sampler for piano and theory, a reed synth for saxo, and a synthesized twelve-voice kit for drums — the drums app downloads nothing and works offline.
* **The score's own tempo:** a piece that states its tempo — `@midi.bpm`, the MIDI `@midi.mspb`, a metronome mark, or "♩ = 132" in the text — opens at it, follows its tempo changes as it plays, and keeps every section in proportion when you slow it down.
* **Precision Tempo Control:** A high-resolution transport system for granular practice, from slow-motion technical drills to full-speed performance.
* **Session Stats:** Per-song accuracy, combos, and history persisted locally — and **Export / Import** in the statistics panel takes your progress (statistics, the games' bests, the theory course) to another device as a file or as text; importing adds to what is there and loses nothing.

---

## Building from source

To *use* Midi Stroke, install a release — see [Install](#install) above. This
section is for hacking on it.

### Prerequisites
* A MIDI-compatible keyboard, pad controller (e.g. Yamaha FGDP-50), or wind controller (e.g. TravelSax).
* Node 22 (what CI builds with) for the web app; a browser with Web MIDI API support (Chrome, Edge, Opera) to run it — the desktop shell needs neither.
* For the desktop shell: the [Rust toolchain](https://rustup.rs/), plus `libwebkit2gtk-4.1-dev`, `libasound2-dev` and `librsvg2-dev` on Linux, Xcode command-line tools on macOS, or the Visual Studio Build Tools C++ workload on Windows.

### The web app
1.  Clone the repository: `git clone https://github.com/vibetuned/midi-stroke.git`
2.  Install dependencies: `npm install`
3.  Launch the development server: `npm run dev`

### The desktop app (Tauri)

```sh
npm run tauri dev      # native shell against the dev server, hot reload included
npm run tauri build    # release bundles for whichever OS you are on
```

Bundles land in `src-tauri/target/release/bundle/`. Tauri does not
cross-compile — the webview is the native one on each platform (WKWebView,
WebView2, WebKitGTK), so every OS builds its own artifact; on macOS,
`rustup target add aarch64-apple-darwin x86_64-apple-darwin` and
`npm run tauri build -- --target universal-apple-darwin` produce the one
universal binary the Homebrew cask points at.

Releases are built by CI instead: pushing a `v*` tag runs
[.github/workflows/release.yml](.github/workflows/release.yml), which bundles
all four artifacts (signing and notarizing the macOS one) and attaches them to
a **draft** release. Publishing that draft is what updates the Homebrew cask,
the winget manifest and the apt repository — see the exact dependency list and
the per-platform bundle flags in that workflow.

### Phones and tablets (Android, iOS)

The same app in Tauri's mobile shell, with the platform's own MIDI (USB and
Bluetooth, through `src-tauri/plugins/native-midi`):

```sh
npx tauri android build --debug --apk --target aarch64            # a debug APK for a device
npx tauri ios build --debug --target aarch64 --export-method debugging   # a debug build for an iPad or iPhone
npx tauri android build --aab                                      # Google Play
npx tauri ios build --export-method app-store-connect              # the App Store
```

The toolchain, what the native side does, signing, and the checklist before
a store release: [docs/mobile.md](docs/mobile.md); the store listings:
[docs/store-listing.md](docs/store-listing.md).

### Score asset scripts

Saxophone scores live in `public/saxo/` as single-staff, alto-transposed MEI files:

```bash
npm run build:saxo               # derive saxo scores from piano MEI (drop bass, flatten chords, transpose up M6)
npm run build:saxo-manifest      # bring public/saxo_files.json up to date with public/saxo/ (run after adding songs)
npm run build:course-manifest    # regenerate the theory course manifest from public/courses/
npm run build:piano-manifest     # bring public/piano_files.json up to date with public/piano/ (run after adding scores, e.g. Kunz canons)
npm run expand-repeats           # write out the repeats of every score under public/ that still has them (run after adding scores)
npm run build:albums -- <folder> # Schumann's op. 68 (piano) and Concone's op. 9 (alto saxophone part + piano part) from their battuta transcriptions, every note checked against its source; then the two manifests
npm run build:licenses           # the open-source licences of every package the app is built from → public/licenses.json (part of npm run build)
npm run store:screenshots        # the App Store and Google Play screenshots, every size, and Play's feature graphic → store/screenshots/
npm run build:game-sounds        # cut the games' sounds (public/games/sounds/) from the sample libraries in ../sounds (needs uv and ffmpeg)
npm run build:jazz-scores        # the Weimar Jazz Database's solos (jazztube/wjazzd.db) as saxophone and piano MEI, plus importable ZIPs, in jazztube/mei/ (needs uv)
npm run build:jazz-licks         # the Jazzomat's 653 patterns with their usual rhythm and chords, from jazztube/wjazzd.db → public/jazz/jazzomat-licks.json (needs uv)
npm run build:jazz-lick-scores   # the 50 most common licks as saxophone and piano scores (public/*/jazz_licks/), manifests updated
npm run build:groove             # the Groove MIDI Dataset (groove/, MIDI only) → public/groove/: its MIDI files and an index with each take's bars and swing
npm run build:curriculum         # the piano curriculum, extras/curriculum.json: every library piece measured and put on its level (run after adding piano scores)
node scripts/build-keysig-assets.mjs  # re-engrave the circle-of-fifths key-signature assets (src/assets/keySignatures.ts)
npm run lint                     # eslint
npm run check                    # every check below, one after the other — what CI runs before a deploy or a release (npm run check -- judge tempo: only those)
npm run check:jazz               # validate the saxo jazz generator (range, engraving vs MIDI, bebop downbeats)
npm run check:licks              # validate the jazz licks: every lick, every key, intervals, range, rhythm and chords read back through Verovio
npm run check:drums              # validate the drums pattern generator (hit counts, Euclidean references, engraving)
npm run check:tempo              # validate reading a score's tempo (every MEI encoding, change positions, the slider maths)
npm run check:ear                # validate Learn by ear against its acceptance criteria
npm run check:loop               # validate the minimap bar range (snapping, labels, by-ear passages)
npm run check:pads               # validate the drum pad map (GM default, remapping, every bundled chart)
npm run check:groove             # validate the grooves: every take on the grid, written out and read back through Verovio hit for hit
npm run check:grid               # validate the drums step grid (every bundled chart as before, the rolling columns, the grooves' grids)
npm run check:countdown          # validate the count-in (every meter, the music a beat after "Start" from the beginning and mid-piece)
npm run check:session            # validate the results at a piece's end (the session log, its record and history, the whole-piece wave)
npm run check:jumps              # validate D.C., D.S., Fine and the coda written out (every form, against Verovio's own reading of MusicXML)
npm run check:metronome          # validate the visual metronome's beat (every meter, real scores' bar lines) and the removal of instrument names
npm run check:ties               # validate ties: struck once and held, however they are written, across bar lines and repeats, and drawn on the page
npm run check:accompaniment      # validate lining a recording up with a score (offset, tempo, peaks, storage rules)
npm run check:games              # validate the rhythm games (lessons, song levels, judging, the Slingshot's course, the choir, canons, grooves, calibration)
npm run check:judge              # validate Rhythm mode's judge (the window at every tempo, chords, extra and late keys, missed notes, jumps, loops, real scores)
npm run check:engine             # validate the device's delay, the dynamics a score engraves and whether playing followed them, staccato and slurs in the timemap
npm run check:progress           # validate progress export and import (nothing read is trusted, merging loses nothing, the file's versions)
npm run check:import             # validate bringing scores in: MusicXML and .mxl converted to MEI, one part kept, a transposing part read as written, ZIPs
npm run check:steps              # validate cutting a piece into steps (never through a slur or a held note), the bars to go back to, the tempo ramp
npm run check:curriculum         # validate the piano curriculum: every library piece placed by its measures, everything proposed is in the app, sources for the rest
npm run check:scroll             # validate where the page stands under the cursor: by the bar lines, or by the notes (the ⚙ setting)
```

### Local Network Access

By default, the development server is only accessible on `localhost`. To allow access from other devices on your local network, you can use the `--host` flag:

```bash
npm run dev -- --host
```

This will make the development server accessible at `https://<your-ip>:5173` from other devices on your local network.

Since we are using webmidi that is gated behind "Secure Context" we need to use https, so we need to use a self-signed certificate.

In ubuntu you can generate a self-signed certificate using mkcert

First install mkcert and libnss3-tools:

```bash
sudo apt install mkcert libnss3-tools
```

Then generate the certificate:

```bash
mkdir certs
cd certs
mkcert -install
mkcert localhost 127.0.0.1 <your-ip>:
```
This will create a `localhost+2.pem` and `localhost+2-key.pem` file in the `certs` directory that are used by the vite.config.ts file.

As we are using self-signed certificates, you will need to add an exception in your browser to allow access to the development server.

If you are using the firewall ufw, you will need to allow the port 5173:

```bash
sudo ufw allow 5173
```

---

> **Note:** For the best experience, ensure your MIDI device is connected before launching the application to allow for automatic hardware detection.
