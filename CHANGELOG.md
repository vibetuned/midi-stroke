# Changelog

The release record of Midi Stroke, newest first. Each entry lists what the
release ships, user-visible first, with the platform behaviours probed along
the way. Install channels and downloads:
[ms.vibetuned.com/desktop](https://ms.vibetuned.com/desktop/) ·
[GitHub releases](https://github.com/vibetuned/midi-stroke/releases).

## 1.2.0 — 2026-12-06

Rhythm mode now measures timing. A key counts when it is struck within 170 ms of its note, early or
late, at any tempo — on the time the player hears, less their setup's measured delay; every note of
a chord has to be played, and a key struck twice for one note is one too many. **Scores will be
lower than before, and the bests already stored were set under the old rules.** The results say how
close each hit was, how many notes were held, and whether the score's dynamics were followed.
Practice reacts to how a passage was played: a piece learned in steps that break no phrase, the bars
missed on a loop, a tempo that follows the playing. The piano and the saxophone take MusicXML,
progress can be taken to another device, the app remembers where it was left, and nothing is
published or released any more without the lint, the build and every check passing. The saxophone
reads almost twice as far ahead and its results draw the breath. Two albums join the library —
Schumann's *Album für die Jugend* for the piano, and Concone's fifty lessons as an alto-saxophone
part and a piano part — and two of the theory courses have a short video for every topic.

### Judging

- **Rhythm mode's judge is rewritten** as a module of its own
  ([src/utils/rhythmJudge.ts](src/utils/rhythmJudge.ts)), with one window: **170 ms either side of
  a note's start**, the same at every tempo and the same early as late — the games' own
  (`PRESS.ok`). It used to open 10 ticks before a note (26 ms at ♩ = 120, less the faster the
  piece) and stay open until the note ended, on a position the app took every 50 ms, a tenth of a
  second ahead of the sound: a quarter note could be struck almost half a second late, a sixteenth
  hardly at all, and rushing was rewarded.
  - **A chord counts when all its notes are played.** One key used to play the whole chord.
  - **A key struck again for the same note is wrong** — a note held and hit again, a pad that
    bounced. Each used to be another hit, and another step of the combo.
  - **A key for a note still sounding, after its window, is wrong once**; the note is not counted
    as missed too.
  - A key goes to the note of its pitch nearest in time, so fast repeated notes keep their order.
  - A key struck just before a loop comes round plays the loop's first note.
- **Keys are timed on the clock the player plays on** ([src/utils/playClock.ts](src/utils/playClock.ts)):
  what was heard as the key went down — the audio clock, less the output's delay where the browser
  reports it — less **the setup's measured delay**. ⚙ → *Timing* measures it by playing a key of
  the instrument on eight clicks; a wireless speaker's fifth of a second no longer reads as playing
  late. The games' calibration is the same measure
  ([src/games/latency.ts](src/games/latency.ts)): a delay measured on MIDI keys alone is kept apart
  from one measured by tapping, the instruments read the MIDI one, and each stands in for the other
  until it exists.
- **How close, how long, how loud** — three things the results now say, shown and kept with each
  session without changing precision or accuracy
  ([src/utils/sessionResults.ts](src/utils/sessionResults.ts)):
  - **Perfect / good / ok** for every hit, by the games' windows (50, 100, 170 ms); each dot on the
    results' wave is coloured by it.
  - **Held** (piano and saxophone): each note let go is timed against its written end. A note is
    held when let go no earlier than the games' window for a release and never more than half the
    note; notes written staccato are left out.
  - **Dynamics**, where the score engraves them ([src/utils/dynamics.ts](src/utils/dynamics.ts)):
    at each change of level the score asks for — *p* to *f*, an accent after a ghost note in a
    groove — did the playing go the same way? Judged against the player's own playing, never
    against a number. Under the wave, on the same bars, the results draw how hard each key was
    struck, with a line through the playing that rises through a crescendo and falls through a
    diminuendo, and what the score asks behind it, dashed: flat from marking to marking, sloping
    under a hairpin. (Hairpins are drawn, not yet counted: the judging goes by the markings.)
    - The strip is there after **Practice** too, on bars of its own: a Practice answer now says
      how hard it was struck — each key of a chord, one dot over another — and stands at the note
      it was waited for at, however long the wait. Nothing is judged from it: Practice asks for
      the notes, and its record is what it was. On any instrument whose velocities vary; one that
      says the same velocity for every key has no strip, as in Rhythm.
  - **Breath**, on the saxophone ([src/utils/breath.ts](src/utils/breath.ts)): with a controller
    that says how hard it is blown — CC 2, 7 or 11, or channel pressure — the strip under the wave
    is the breath through the whole piece, not a dot per key: the attack of each note, how evenly
    it was held, how it was let go, with what the score asks dashed behind. It is there after
    **Practice** too, on bars of its own. Practice waits for each note, and the waiting takes no
    room: what is drawn is the breath while the music moved, and at each note the level it moved
    on at.
    - The messages are steps — a level held sends nothing — so each stands until the next: a held
      level is a flat line and a change a step. They are kept at the tick the player was at, the
      one the judge puts their keys at; a seek, or a loop coming round, starts a new line.
    - Nothing is judged from it and nothing is stored: the *Dynamics* number still goes by the
      keys' velocities, and the breath belongs to the results of the session just played.
    - A controller that sends no breath keeps the strip of velocities, and so does a stray
      message or a few: a breath is a level that moves and keeps being said.
      The piano and the drums are as they were: a keyboard's aftertouch and its volume pedal are
      the same messages, and are not kept.
- **A pressed key is coloured by what the judge said of that press.** The keyboard used to colour
  it from the landing glow's own window, which could call a key right that the judge had found
  late.
- **The record of a session is made from its log of keys alone**
  ([src/utils/sessionLog.ts](src/utils/sessionLog.ts)), and a session ends at an exact place in
  the order things happen ([src/hooks/useFinishSession.ts](src/hooks/useFinishSession.ts)): the
  judge settles the notes nobody played, the log is set aside, the counters start again.
- **Fixed:** the last note of a piece, played by nobody, was not counted as missed — the piece
  ended before the judge was asked. A piece now ends when it has been heard to its end, not a
  look-ahead before.
- [docs/judging.md](docs/judging.md).

### Practice that reacts

- **The hands, beside ↺ Replay** (piano): the results at the end of a piece carry the same
  **L / L+R / R** as the play bar, directly left of ↺ Replay — the right hand done, the left is one
  press away, or both together. It is the one choice of hands, set as it is pressed and
  remembered; whatever the results start next plays with it: ↺ Replay, and Rhythm, ⟲ Loop and Play
  next beside it. The header keeps saying which hands the session shown was played with. One
  control now, in both places ([src/components/HandSelector.tsx](src/components/HandSelector.tsx)).
- **▤ Steps** (piano and saxophone): the piece cut into steps of about four bars, each looping
  until it is played cleanly — every note, no wrong key — then the music stops, the next step is
  put in its place and counted in; after the last, the whole piece. **A cut never falls inside a
  phrase**: not through a slur or a phrase mark, not through a note held over the bar line; a line
  where a long slur has just ended, or the music has breathed, is preferred
  ([src/utils/steps.ts](src/utils/steps.ts)). A score with no slurs is cut by its held notes
  alone. The timemap carries the score's slurs for it.
- ⚙ → **Start a step again at a mistake**: on, a wrong key or a note let go by takes the step
  straight back to its first bar, counted in again, rather than letting it play on to its end.
- **⟲ Loop the bars I missed**, in the results: where the wrong keys and missed notes were
  thickest, as one stretch of at most eight bars widened to where no phrase is broken, on a loop,
  counted in.
- **↗ Tempo ramp**, while something loops in Rhythm, for a passage slowed down to be learned: a
  time through played cleanly and the tempo goes up 5, as far as the fastest the piece has been
  set to — the tempo it opened at, until a faster one is set; a rough one — mistakes worth more
  than a quarter of its notes — and it comes down 5. A drum pattern loops by itself, so the ramp is there as soon as one
  is open. Not while a recording accompanies the piece.
- A key on the instrument **starts** the music and never stops a count
  ([src/hooks/usePlayToggle.ts](src/hooks/usePlayToggle.ts) `usePlayStart`): struck in the moment
  one step gives way to the next, it used to be able to cancel the count that had just begun.
- [docs/practice.md](docs/practice.md).

### Scores

- **MusicXML** on the piano and the saxophone — `.musicxml`, `.xml`, compressed `.mxl` — for a
  file opened for the session and inside a ZIP imported as a collection
  ([src/utils/scoreImport.ts](src/utils/scoreImport.ts)). It is converted by a Verovio toolkit of
  its own as it comes in, and **only the MEI is kept**. Of a score of several parts the piano gets
  the part with two staves and the saxophone the first saxophone part, and the picker says which
  it kept. A saxophone part is read as written: Verovio carries a transposing part's interval into
  the MEI (`@trans.semi`) and reads the written pitch all the same (6.2, held to it by the check);
  the mark is taken out. The drums take MEI only. A ZIP's scores that cannot be read are left out,
  and the picker says which and why.
- 📁 *Local MEI File* is **📁 Open a file**, and a file opened for the session is known by its own
  name ([src/utils/localScores.ts](src/utils/localScores.ts)): in the header, and in the
  statistics, where it adds to its own history. It was a random address each time — the header
  showed the id, and every opening started a new line of statistics under it.
- **Two albums, 143 scores**, typed through battuta from the printed editions and built by
  [scripts/build-album-scores.mjs](scripts/build-album-scores.mjs)
  (`npm run build:albums -- <folder>`):
  - **Schumann, *Album für die Jugend* op. 68**, the 43 pieces, for the piano
    (`public/piano/schumann_op68/`), from Carl Friedberg's edition (Bratfisch, 1922), each at the
    metronome mark the edition prints.
  - **Concone, *50 Leçons de chant* op. 9**, each lesson as two scores: the voice as an **alto
    saxophone** part (`public/saxo/concone_op9/`) and the accompaniment for the **piano**
    (`public/piano/concone_op9/`), from the Peters edition revised by Max Friedlaender. The alto
    part is the voice a major sixth up, as the saxophone's other scores are written: it sounds
    where the voice does, and lies between E4 and F6 (the F6 in lesson 29 only). Both halves
    have the same bars, so one can be played against a recording of the other.
  - What was decided on the way, the same for every piece: the repeats, voltas and da capos are
    written out (33 of the Schumann pieces, seven of the lessons); an ossia staff is left out;
    where the voice is given two notes to choose from, the lower, full-sized one is kept
    (thirteen lessons); the tremolos of lesson 30's accompaniment are written as the notes they
    are played as; lesson 31's repeats, which follow a final bar line with no start sign, go back
    to it and not to the top. Concone gives tempo words and no numbers: each lesson opens at a
    figure from a table of the words (♩ = 72 for *Andante*, 120 for *Allegro*; counted in dotted
    quarters in 6/8, in half notes in cut time), and the slider is there for the rest.
  - **The ties are written so that the app holds exactly the notes the page ties.** Nine scores
    are touched; in five of them the app and the page read a tie differently, and `check:ties`
    failed:
    a tie into a repeat, which names a beat and no note, is given the note it reaches once the
    repeat is written out (Schumann's 30, 34 and 39); where one voice has a note of the pitch
    another is holding on a tie, the tie is written between its own two notes, so that a note
    struck again is asked for (lesson 28's bass, twelve times, and Schumann's 34, twice; the
    same spelling in Schumann's 22, 23, 27 and 38, where nothing was read wrongly); a tie from
    one voice to another is written in the bar of its second note (Schumann's 39). One tie is
    left out: in Schumann's 26 an F held under an upbeat that its own voice goes on to play —
    its two notes do not meet, the app asks for the second, and the page now shows it struck.
  - Every note of every score is checked against its source as it is built — the same notes at
    the same moments, a major sixth higher in the alto part, each half as long as the whole —
    and the build fails if one is not.
  - **Known:** the alto parts of lessons 20 and 24 pass through seven sharps, where the voice is
    in E major. In a score of your own, the app can still take a note that one voice repeats for
    the end of another voice's tie, and move a tie between voices to a later note: the albums are
    written round both, the engine is as it was.

### Progress

- **Export / Import**, in the statistics panel
  ([src/components/ProgressTransfer.tsx](src/components/ProgressTransfer.tsx),
  [src/utils/progressFile.ts](src/utils/progressFile.ts)): the statistics and sessions, the games'
  bests and the theory course's progress as one versioned file — saved, shared on a phone, or
  copied as text, since not every web view saves a file. Android's refuses the page its clipboard
  too: there the text is copied the older way, or left selected to copy by hand. Importing shows what the file holds first
  and **adds** it: every session of either device once, the larger of each count, the better
  result of each level. The same file twice changes nothing.
- **Nothing read from storage is trusted to be what was written**: statistics, the games' bests and
  the theory course's progress each pass through a check as they load. **Fixed:** a statistics
  record that was not one took the song picker down.

### Remembered between visits

- **The keyboard's range** is asked once ([src/utils/remembered.ts](src/utils/remembered.ts)); ⚙ →
  *Keyboard* shows it, with **Recalibrate**. A key pressed during the setup no longer starts the
  song behind it.
- **Rhythm or Practice** per instrument, and the piano's **hands**. By ear, and the staff it
  picks, are not: an instrument opens where it was left, not in a session.
- **The piece last played** on each instrument: **▶ Continue** in the song picker, which opens on
  its collection with the piece marked. Not a file opened for the session or a score server's.
- **The octave a saxophone controller sends** — ⚙ → *Controller plays*: 8vb (a TravelSax, the
  default), as written, 8va. It was fixed at an octave below.

### Sound and time

- **The metronome's click follows the meter**, from each bar line, as the count-in and the visual
  metronome do ([src/utils/metronomeBeat.ts](src/utils/metronomeBeat.ts) `clickTicks`): a dotted
  quarter in a 6/8 jig, and on the beat after a pickup — it used to click every quarter from the
  start of the transport, which put it between the beats of a tune with an eighth-note pickup.
- **Fixed:** a looping drum pattern came round late — 634 to 682 ms from its last beat to its
  first where the beat was 500. It restarted from the app's 50 ms timer, a sixteenth before its
  first bar; it now loops on the transport's own loop, from its first bar, on the audio clock
  ([src/utils/drumGrid.ts](src/utils/drumGrid.ts) `drumLoopRange`), and comes round on the beat.
  Each time round is still a session of its own; a pad struck just ahead of the first beat counts
  for the time round it starts.
- The audio engine is built once per instrument, no longer on every change of mode — the piano's
  samples with it.

### The cursor and the notes

- ⚙ → **Cursor follows**: *bar lines*, as it was and as it comes, or *notes*. The page crosses
  each bar at one speed either way. By the bar lines a bar runs from its line to the next, which
  leaves the cursor a bar line's clearance — about four fifths of a notehead: 10.8 px of the
  piano's page, 25.2 of the saxophone's, 15.3 of the drums' — short of every bar's first note. By the notes each bar starts **halfway between its bar line and its
  first notehead**, so the clearance is shared out: half short of a bar's first note, half past its
  last ([src/utils/placeMeasures.ts](src/utils/placeMeasures.ts) `noteStarts`). Piano, saxophone
  and drums; remembered on the device; changed with a piece open, the page moves by those few
  pixels and nothing is loaded again.
  - Measured on the bundled scores — 468, two of them drum patterns with no note in them — laid
    out in a browser at each instrument's own size, and counted in notehead widths. On a bar's
    first beat the distance is halved in every collection: from about 0.8 of a notehead to 0.4 in
    most; from 1.63 to 0.81 in the piano's jazz licks and from 1.21 to 0.60 in the saxophone's two
    handwritten pieces, whose first notes stand further from their lines. Over whole pieces the
    mean distance from cursor to notehead goes from 0.50 to 0.23 on the piano exercises (Kunz
    0.58 → 0.22, Hanon 0.40 → 0.23, the saxophone's public-domain tunes 0.53 → 0.23), from 0.51
    to 0.32 on the English folk tunes, and over every note of every score from 0.67 to 0.40.
  - Where a bar mixes long and short notes its noteheads are not evenly spaced, and one speed per
    bar is far off whichever is chosen: the jazz licks (piano 1.16 → 0.70 of a notehead on
    average, saxophone 0.82 → 0.59) and the drum patterns (0.50–0.68 → 0.34–0.47). There *notes*
    brings less, and in 36 of the 468 scores it is worse than the bar lines on one count or the
    other — the mean in 24, by up to 0.6 of a notehead; the furthest note in 31, by up to 1.2.
    They are 27 drum patterns, 6 jazz licks and 3 English folk tunes.
  - The bar lines themselves are where they were, and the loop's signs go by them; the clef strip
    is the same under both. A loop's start sign, which waits by the cursor while the loop plays, waits on its own bar
    line: by the notes that is half the clearance before the cursor, not on the bar's first note
    ([src/hooks/useLoopMarks.ts](src/hooks/useLoopMarks.ts)).
- **The saxophone's clef strip is cut down to its clef and signatures**, and there is more music
  to read ahead of the cursor. The strip pinned at the left of the score was the whole count-in
  measure — the page's margin, the clef, key and time signature, the count-in's rest and the empty
  staff after it — and at the saxophone's size it left about one bar to read ahead on an iPad. It
  is now the page as far as its time signature, then three staff spaces of empty staff before the
  cursor ([src/utils/scoreRaster.ts](src/utils/scoreRaster.ts) `measureStaffHead`): 134 page px
  narrower on 72 of the 73 bundled scores (372 → 238 on most), 75 on the other. This leaves the
  size of the notes alone (that is the entry after this one); the piano and the drums are as they
  were.
  - *Pop Goes the Weasel* at five window sizes: the strip and the margin beside it were 45–56 % of
    the score's width and are 32–39 %. Bars ahead of the cursor, before and after: 1.04 → 1.43 at
    1366 × 1024 and 1.21 → 1.60 at 1194 × 834 (iPads), 1.56 → 1.95 at 1480 × 924, 1.62 → 2.01 at
    1600 × 1000, 1.55 → 1.94 on a phone at 844 × 390.
  - A score of wide bars still shows about one. The saxophone's Czerny Op. 824 No. 1 — three
    sharps, 4/4 — has 0.98 of a bar ahead at 1366 × 1024 and 1.10 at 1194 × 834; a jazz lick 1.40
    and 1.54. What is left is the size of the notation. (These figures are at 100 %.)
  - The empty staff is the room of a loop's start sign, which is kept inside it. By the notes the
    sign waits before the cursor by as much as its bar begins past its bar line — about a staff
    space at most in 1657 of the saxophone's 1659 bundled bars; the other two, in *British
    Grenadiers*, begin three spaces past, and would have put it on the time signature.
  - A score with no clef to find keeps the whole measure.
- **The saxophone's notation is drawn at three quarters of the size it was**, and ⚙ → **Notation
  size** chooses: *75 %*, as it comes, or *100 %*, as it was. The single staff used to be drawn
  to fill its band of the screen; at three quarters of that, about half as much music again fits
  ahead of the cursor. Bars ahead at 100 % and at 75 %, *Pop Goes the Weasel*: 1.43 → 2.18 at
  1366 × 1024, 1.60 → 2.40 at 1194 × 834, 2.01 → 2.95 at 1600 × 1000, 1.94 → 2.86 on a phone at
  844 × 390; the Czerny: 0.98 → 1.54 at 1366 × 1024, 1.10 → 1.72 at 1194 × 834. The choice is
  remembered on the device. Changed part-way through a piece, the page is laid out again where it
  stands: the music keeps its place — and plays on, if it was playing — and what was played is
  kept ([src/components/saxo/SaxoScoreView.tsx](src/components/saxo/SaxoScoreView.tsx)).

### Offline, and when something breaks

- **In the browser, offline**: the saxophone's scores and the theory course's worksheets are
  cached once opened, as the piano's and the drums' were; the licks' data, the games' sounds and
  the licence texts are kept from the first visit ([vite.config.ts](vite.config.ts)). A score
  never opened still needs the network.
- **An error screen** in place of a blank page
  ([src/components/ErrorBoundary.tsx](src/components/ErrorBoundary.tsx)): what went wrong, with
  Reload and Report it; the music stops.
- **The score server's field** in the song picker shows in a development build, on a device that
  has connected before, or with `?server` in the address ([server/README.md](server/README.md)) —
  it was in every player's picker.
- The statistics are written a moment after they change, at most every two seconds while keys are
  coming, and at once when a session ends or the page is left — not on every note.
- **Fixed:** React's warning about a border shorthand and one of its sides changed together, on
  every piano key that lit up.

### Theory

- **A video for every topic** in two courses. *Notation 1* goes from 15 videos to 56 and from 10
  exercises to 13; *Rudiments 1* from 13 videos to 27 and from 12 exercises to 22. Each topic
  of a module has a short video of its own, and the exercises are grouped by key and by kind.
  **The ticks of these two courses start again**: their exercises have new names, and so have
  all their videos but five of *Rudiments 1*'s; what was done under the old ones is not carried
  over. *Elementary 1* and *2* are as they were.
- **Any legal answer can be right**, where an exercise has more than one
  ([docs/theory-app.md](docs/theory-app.md)). A four-part exercise's key holds one voicing; a
  course can now ship an `accepted.json` beside it, listing for each chord every voicing its
  rules allow and which may follow which, and a chord is right when it matches any of them and
  its connection from the chord before is allowed. Without the file an exercise is checked as
  before, against the one answer. No exercise in the app ships one yet.

### A curriculum, as data

- **[extras/curriculum.json](extras/curriculum.json)**, a draft, built by
  `npm run build:curriculum`: every piece of the piano library measured from its score — how often
  the hands strike together, how far each reaches, how many notes one strikes at once, how fast
  they come — and put on one of six levels by rule; with each level, the scale exercises, Hanon
  studies, canons, theory modules and rhythm lessons the app has for it, a tempo and a mark to
  pass. Six more levels are the standard repertoire beyond the library — the 60 pieces of the
  earlier draft ([extras/cursus.json](extras/cursus.json)), looked up: 51 placed by the gradings
  found for them (the RCM's 2022 syllabus and Henle's levels of difficulty from their own pages;
  ABRSM grades partly from a third-party listing), each with the pages it was read on; nine left
  out, with why; the Minuet in G given back to Petzold. Nothing in the app reads it yet. [docs/curriculum.md](docs/curriculum.md) says what is
  measured, what is proposed, what is sourced, and that no teacher has reviewed it.

### Checks

- **Nothing ships unchecked.** [.github/workflows/ci.yml](.github/workflows/ci.yml) runs the lint,
  the build and every `check:*` script — and the build on Windows, where 1.1.0 lost its installer
  unseen — on pull requests; publishing the site and building a release both wait for it.
- **`npm run check`** runs every check, one after the other, and `npm run check -- judge tempo`
  only those named ([scripts/check-all.mjs](scripts/check-all.mjs)).
- New: `check:judge` (the judge's rules, on real scores), `check:engine` (the delay, dynamics,
  staccato and slurs in the timemap), `check:progress` (export, import, merging), `check:import`
  (MusicXML, `.mxl`, parts, a transposing part, ZIPs), `check:steps` (the cuts, the bars to go back
  to, the tempo ramp), `check:curriculum`, `check:scroll` (where the page stands under the cursor,
  by the bar lines and by the notes). `check:session` covers the record made from the log, what
  is remembered and the saxophone's breath; `check:metronome`, where the click falls.
- `esbuild` and `@xmldom/xmldom`, which the checks import, are declared; xmldom is 0.8.15, the
  0.8 line's current release — 0.8.11 to 0.8.14 are marked as having critical issues.
- `check:groove --quick` checks its one take in ten against a bound of its own (2% of strokes lost
  to the grid; 1.5% over all the takes): the sample sat at 1.54%.
- The rule that a library score has its repeats written out (`check:loop`) holds for the two
  albums too. The measures given above on the bundled scores — 468 of them, the saxophone's 73
  and their 1659 bars — were taken before the albums were added.
- Two tools that are not part of `npm run check`:
  [scripts/check-accepted.mjs](scripts/check-accepted.mjs), which plays a course's accepted
  answers through the theory app's own checker, and
  [scripts/decode-btsnoop.py](scripts/decode-btsnoop.py), which reads what a ROLI keyboard and
  its app say to each other over Bluetooth out of an Android capture.

### Docs

- [docs/architecture.md](docs/architecture.md) describes the engine as it is: five apps, the
  timemap, the clocks, what the device remembers, the checks.

### Building

- **Gradle 9.8 and the Android Gradle plugin 9.4** for the Android app
  ([src-tauri/gen/android](src-tauri/gen/android)), with the Kotlin Gradle plugin 2.4: Gradle 9.6
  and later no longer run the Android Gradle plugin 8. The Rust build step runs its command through
  Gradle's `ExecOperations` (`project.exec` is gone in Gradle 9). Tauri's own Android libraries
  still apply the `kotlin-android` plugin, so the plugin's built-in Kotlin and its new DSL are
  turned off in `gradle.properties` until they no longer do; the app and the MIDI plugin set their
  Kotlin target through `compilerOptions`, and the app stays on Java 8 (the plugin's default became
  11). The release lint crashed on the Tauri CLI's `tauri.build.gradle.kts`, applied from a plain
  string; the app applies it through `file(…)`, which lint does not follow. The Android project
  needs Android Studio 2026.2.1 or later.

### Releasing

- The release notes for Google Play and the App Store, 1.1.1's and this release's
  ([docs/store-listing.md](docs/store-listing.md#release-notes)).

## 1.1.1 — 2026-11-04

The score moves with the music as you hear it: in the piano, saxophone and drums apps the page
follows the sound at every frame, where it used to step a tenth of a second ahead of it, and in
Practice the cursor no longer jumps to the next note before it sounds. The cursor is a band as wide
as a notehead, the note to play inside it. After a piece played in Practice, Rhythm plays it again,
in time. The Windows installer is back — 1.1.0 shipped without one — and the site's home page links
the App Store, Google Play and the desktop downloads.

### Score views

- **The score scrolls with the music as it is heard**, in the piano, saxophone and drums apps:
  while it plays, the page follows the audio clock at every frame — the time the visual metronome
  and the judging already keep — rather than the position the app takes every 50 ms, which ran a
  tenth of a second ahead of the sound and moved in steps. Paused, waiting for your notes in
  Practice, or by ear, it follows the playhead as before. The piano's and the saxophone's minimap
  follow the same position.
- **Fixed:** in Practice, the cursor jumped ahead to each note it waits for a tenth of a second
  before the note sounded — the transport stops on the note a look-ahead early. It now plays on to
  the note with the music and stops there as it is heard (`cursorTicks`,
  [src/utils/visualMetronome.ts](src/utils/visualMetronome.ts)).
- **The cursor is a band a notehead wide** — the instrument's colour, translucent and outlined —
  rather than a 4-pixel line, so the note to play sits inside it. Its width is the score's own
  noteheads' at the score's scale (`measureNoteheadWidth`,
  [src/utils/scoreRaster.ts](src/utils/scoreRaster.ts)), and it moves without being redrawn.
- The three views share one mapping between a score's time and its place on the page — for the
  cursor and for dragging the page (`tickToGlobalX`, `globalXToTick`,
  [src/utils/placeMeasures.ts](src/utils/placeMeasures.ts)) — guarded against a measure of no
  length or width.

### Results

- **Rhythm, after a Practice session**: the results of a piece played in Practice have a
  **Rhythm** button left of ↺ Replay. It switches the mode to Rhythm and plays the piece again,
  count-in and all — the notes learnt, now in time
  ([src/components/SessionResults.tsx](src/components/SessionResults.tsx)).

### Site

- **Download buttons** on the home page of <https://ms.vibetuned.com>: the App Store, Google Play
  and GitHub Releases for the desktop builds, as on battuta's
  ([site/src/components/Downloads.astro](site/src/components/Downloads.astro)), with the
  stores' trademark credit at the foot of the page.

### Checks

- `npm run check:loop` counts the library as it is since the drum collections were cut to fifty
  patterns each (468 scores); it expected more than 500 and failed.

### Building

- **Fixed:** the Windows build stopped at the licences (`spawnSync npm ENOENT`): Node starts
  `npm` — `npm.cmd` on Windows — only through a shell, which
  [scripts/build-licenses.mjs](scripts/build-licenses.mjs) now uses. 1.1.0 shipped without its
  Windows installer.
- **Debug builds carry less debug info** (`[profile.dev]` in
  [src-tauri/Cargo.toml](src-tauri/Cargo.toml)): line tables only for the shell and the MIDI
  plugin — file and line in panics and backtraces, but no variables for a debugger — and none for
  the other dependencies, whose frames keep their names. A desktop debug build takes 1.1 GB instead
  of 1.9 GB, and its static library — the one the iOS app links — 101 MB instead of 275 MB.
- Android Studio's signed bundles and APKs, written to `src-tauri/gen/android/app/<flavour>/`, are
  git-ignored.

## 1.1.0 — 2026-10-21

Midi Stroke comes to Android and iOS — phones held sideways, and tablets — with the platform's own
MIDI: USB instruments as they are plugged in, Bluetooth instruments paired from the app, the score
played out to a synth or the key lights. The apps keep the screen on while you practise, and on
iOS they sound with the silent switch on. An About screen gives the app's licence and its source,
Verovio's credit, and every open-source package it is made with; a privacy page says what the app
collects: nothing. The drum pattern collections keep their fifty most common patterns each, as the
classic and the common machine drum patterns, your statistics following them. And on a phone or a
tablet the page no longer scrolls past the app.

### Android and iOS

- **Midi Stroke for Android and iOS**, in Tauri's mobile shell: the same app, with the phone
  layout on a phone held sideways and the desktop layout on a tablet; full screen, the screen
  kept on while you practise, and on iOS sound even with the silent switch on
  ([docs/mobile.md](docs/mobile.md)). Android: `com.vibetuned.midi_stroke`; iOS:
  `com.vibetuned.midi-stroke`.
- **MIDI from the platform** ([src-tauri/plugins/native-midi](src-tauri/plugins/native-midi)):
  CoreMIDI on iOS, `android.media.midi` on Android — USB instruments as they are plugged in, and
  **Bluetooth MIDI** paired from the ᛒ button beside the MIDI status (Apple's own Bluetooth MIDI
  view on iOS; on Android, the instruments in range). MIDI out too: score playback and the ROLI
  key lights. The web app reads it through the same events as on desktop.
- **The app icons**, from the new logo: full bleed on iOS, an adaptive icon on Android
  (`src-tauri/icons/source/`).
- Android: native libraries aligned for 16 KB pages, as Google Play requires.

### About, licences and privacy

- **About & licences**, from the instrument picker
  ([src/components/AboutDialog.tsx](src/components/AboutDialog.tsx)): the app's licence (AGPL v3)
  and its source, Verovio's credit and licence (LGPL v3, with the GPL v3), the sounds' and data's
  credits, and every open-source package the app is built from with its licence text
  (`npm run build:licenses`, part of `npm run build`). Links open in the system's browser.
- **A privacy page**, <https://ms.vibetuned.com/privacy/>: the app collects no personal data; linked
  from the About screen and the contact page.
- The site and the web app show the **new logo** as their favicon — and the site in its header —
  with a PNG for browsers without SVG favicons and an icon for a bookmark on a home screen.

### The drum library

- The **drum pattern collections** keep 50 patterns each: the most common styles and their basic
  patterns, and a fill for the most common. `200_machine_drum_patterns` and
  `260_machine_drum_patterns` are now **classic** and **common** machine drum patterns; the
  statistics and the Groove Builder's best results kept under the old names follow them
  ([src/utils/renamedCollections.ts](src/utils/renamedCollections.ts)).

### Fixes

- **Fixed:** on an iPad, a quick double tap in a game selected the text under it and turned the
  screen blue. iPadOS's WebKit — and the macOS app's — knows `user-select` only with its prefix;
  nothing in the app is selected or called up by a tap, a double tap or a long press now, and
  fields and the licence texts stay selectable.
- **Fixed:** on a phone or tablet, the page could be scrolled a little past the app — the controls
  bar was 4rem wider than the screen, and the webview zoomed the page out to fit it. It fits now,
  and the page never scrolls or bounces past its edges.
- The instrument picker keeps its five cards on one row on a tablet, and scrolls rather than
  cutting off its title when they do not fit.
- The offline cache (the service worker) is registered on the web only: the apps carry their
  files.

### Releasing

- The **store listings**, their **questionnaires answered** and their **keywords and tags**
  ([docs/store-questions.md](docs/store-questions.md)), and the **screenshots**:
  [docs/store-listing.md](docs/store-listing.md), and
  `npm run store:screenshots`, which makes every size the App Store and Google Play ask for, and
  Play's feature graphic, from the app itself.

## 1.0.1 — 2026-10-16

Play starts with a bar counted in — "4, 3, 2, Start" — or from the instrument itself: any key,
pad or note. What is set once has moved behind a ⚙ button: the sound, the tempo, the count-in,
starting mid-song, whether scrolling stops the music, the visual metronome. At the end of a
piece, its results: the numbers, your progress against earlier sessions, where the mistakes were,
and the visual metronome's wave for the whole piece with every key you played on it — then
Replay or Play next. And D.C. and D.S., al Fine and al Coda, are written out as a score loads,
like its repeats, so the page reads straight through.

### Count-in

- **Play starts with a bar counted in**, in the piano, saxophone and drums apps
  ([src/utils/countdown.ts](src/utils/countdown.ts)): large numbers over the score, a beat apart,
  with a click on each unless the sound is muted — "4, 3, 2, Start" in 4/4, "3, 2, Start" in 3/4,
  "2, Start" in 2/4. The score's count-in rest is the "1": the music comes in one beat after
  "Start". From a loop's start or a pause mid-piece, that beat is silent, so it comes in the same
  way. A quick 6/8 is counted in dotted quarters ("2, Start"), a slow one in eighths ("6, 5, 4, 3,
  2, Start") — the games' rule, which the visual metronome now follows too. The transport starts
  on the audio clock, so the count and the music are one pulse. Play, the space bar and the
  phone's ▶ all count in; pressed again while it counts, it stops.
- **Start from the instrument**: while a song waits at its start — its count-in, or a loop's
  first bar — any key, pad or note played starts it, count-in and all, and a small *Press any key
  to start* (*Hit any pad*, *Play any note*) says so where the count will show
  ([src/components/MidiStartHint.tsx](src/components/MidiStartHint.tsx)). Not while paused
  mid-piece, so trying a note never sets it going; not while a panel is open over the app (the pad
  map learning a pad, the statistics); a chord starts it once.
- `npm run check:countdown`: the count in every meter, and the music a beat after "Start" from
  the beginning, from a drum loop's wrap, and mid-piece.

### Settings

- **A ⚙ button at the end of the play controls** opens the settings — what is set once rather
  than played with ([src/components/SettingsDialog.tsx](src/components/SettingsDialog.tsx)). The
  sound, the tempo slider (its score marking and *use* button with it) and the visual metronome
  moved there from the bar, which keeps the mode, the hands, reset, play and the loop. Every
  setting is remembered on the device, the sound now too. On a phone the dialog lays out in two
  columns, to fit the screen held sideways.
- The first screen of the piano, saxophone, drums and theory apps says **Start Training** rather
  than *Start Game*.
- **The bar, mirrored**: the modes at the left, ↺ ▶ ⚙ in the middle, and the piano's hands —
  L, L+R, R — now at the right.
- **The ⚙ settings and the 🎧 playback panel look alike**
  ([src/components/dialogStyles.ts](src/components/dialogStyles.ts)): a card per option, its icon
  and its name, outlined when it is on or chosen. What each option does now shows on hover rather
  than under it, so the panels read at a glance.
- **Count in before play** — on by default; off, play starts at once.
- **Start mid-song from the instrument** — off by default; on, a song paused part-way through
  starts again from any key, pad or note, as it does at its start, with *Press any key to
  continue*.
- **Pause while scrolling** — on by default, as before; off, dragging the score or the minimap
  stops the music only while it moves, and it plays on from where it is let go
  ([src/hooks/useScrollPause.ts](src/hooks/useScrollPause.ts)).

### Results

- **The end of a piece shows how it went**, in the piano, saxophone and drums apps
  ([src/components/SessionResults.tsx](src/components/SessionResults.tsx)):
  - the session's numbers — precision, accuracy, hits, wrong notes, missed notes (Rhythm), the
    longest combo, how early or late your keys were on average (Rhythm), and the time played;
  - **Progress**: this session's precision against your earlier ones of the same piece and mode,
    with the change since last time or a new best;
  - **Mistakes**: the whole piece as a strip, its bars and where each wrong and missed note was;
  - **Timing** (Rhythm): the visual metronome's wave for the whole piece, with a dot for every key
    you played — white where it played a note, red where it played nothing, an orange ring where a
    note went unplayed. It scrolls; the strip above shows which part, and a click on the strip
    takes it there;
  - **↺ Replay** plays the piece again, count-in and all; **Play next** opens the next piece of
    the collection and starts it as soon as it has loaded.
  A drum pattern loops on, so it has no end to show; Learn by ear keeps its own results.
- Each song now keeps a record of every session, the last fifty per mode, beside its totals
  ([src/utils/sessionResults.ts](src/utils/sessionResults.ts)). The keys and missed notes of the
  session are logged as they happen ([src/utils/sessionLog.ts](src/utils/sessionLog.ts)).
- **Fixed:** played again from the start after it ended, a piece counted none of its notes as
  answered and none as missed — the judging kept the notes of the play before. A chord now counts
  once toward *n/total*, so precision can no longer pass 100%, and with one hand the total is that
  hand's notes.
- The space bar and the arrow keys leave the transport alone while a panel is open over the app.
- `npm run check:session`: the log, the record, the history, and the wave on a real score.

### Jumps

- **D.C. and D.S., with Fine and the coda, are written out** as a score loads, like its repeats
  ([src/utils/expandRepeats.ts](src/utils/expandRepeats.ts)), as battuta plays them: at the D.C.
  or D.S. the piece goes back to the start or the segno and is played through again without its
  repeats, each group of endings by its last; it stops at Fine, or leaves at To Coda for the coda
  sign (or, with none, for the bar after the jump); with neither, it ends at the D.C. or D.S. bar.
  Written out, each jump is a double bar, the D.C., D.S., To Coda, Fine and segno marks go, and
  the coda sign stays where the coda begins.
- Read from MEI's `repeatMark` (as battuta writes it), MuseScore's MEI marks, the words of a
  `dir` ("D.C. al Fine", "To Coda", "Fine"…), SMuFL segno and coda symbols — or, when the score
  states its own playing order in an `<expansion>` (as Verovio writes one when it reads
  MusicXML), that order, as Verovio plays it.
- Left as written: two jumps in one piece, a D.S. without a segno, a double segno or coda.
- `npm run expand-repeats` writes jumps out too, checked against Verovio playing the order made
  explicit. `npm run check:jumps`: every form — D.C., D.C. al Fine, D.C. al Coda, D.S., D.S. al
  Fine, D.S. al Coda, with repeats and endings before the jump — read from its marks and from
  Verovio's own reading of it as MusicXML, the same order three ways, and written out to play the
  same notes.

## 1.0.0 — 2026-10-05

Version 1. A visual metronome rides the cursor: a small arrow swinging with the beat, its wave
traced back over the clef and the key signature, and a dot on it for every key you press — in a
trough when it is on the beat, on the slope when it is early or late. The piano, drums and
saxophone come to the phone, held sideways: the score or your instrument across the whole screen,
the song and the controls tucked under two notches. Ties hold however a score writes them —
across bar lines, on chords, through repeats — and are drawn wherever they are held. And a
keyboard that sends the app's own notes back, as a ROLI Piano does, no longer plays itself.

### Visual metronome

- **A visual metronome on the cursor**, in the piano, saxophone and drums apps
  ([src/utils/visualMetronome.ts](src/utils/visualMetronome.ts)): a small arrow, pointing back
  over the music, swings with the tempo — down on every beat, up between — and draws its wave
  over the clef and the key signature, the last two to four beats of it sliding away to the
  left. Every key pressed leaves a dot on the wave: in a trough when it is on the beat, on the
  slope before or after when it is early or late. The beat is the meter's (a dotted quarter in
  6/8), counted from each bar line, and the arrow keeps the time that is heard, so it bottoms out
  as the metronome clicks. On the drums, with no clef strip, the wave runs fainter over the bar
  just played. The **∿** button by the mute button switches it off and on, remembered on the
  device.
- **Scores open without instrument names** — a score's `<label>`, `<labelAbbr>`, `@label`, which
  Verovio prints at the start of the staves where the wave goes, are left out as it loads
  (`removeInstrumentNames`, [src/utils/mei.ts](src/utils/mei.ts)); the file is not changed. No
  library score names one; imported and served scores often do.
- **The app's own notes are no longer taken for key presses.** A keyboard that is both the MIDI
  output and the input — a ROLI Piano, played to or lit by the app — sends the app's notes back,
  and they arrived as keys pressed: dots on the metronome, notes for the judging. A note-on that
  comes back with the key, the velocity and the moment of one the app just sent is now dropped as
  its echo ([src/utils/midiEcho.ts](src/utils/midiEcho.ts)); a key pressed by a hand still counts,
  and nothing changes on a keyboard that does not echo.
- `npm run check:metronome`: the beat of every meter, the arrow at the bottom on every beat of real
  scores (4/4, 3/4, the 6/8 folk tunes), the names gone and the notes untouched, the app's echoed
  notes dropped and a hand's kept.

### Phones

- **A phone layout** for the piano, drums and saxophone apps
  ([src/components/mobile/](src/components/mobile/)), held sideways: the score, or the virtual
  instrument — the keyboard, the drum grid, the fingering — across the whole screen, switched with
  a toggle; the header (back, the song navigator, stats, playback) under a **top notch** that
  shows the song's name, and the play controls under a **bottom notch** that has its own ▶/⏸.
  By ear, its panel stays on screen. The instruments are scaled to fit the phone, the keyboard's
  keys made longer.
- **Landscape only on a phone**: held upright, a notice asks to turn it (and offers full screen,
  locked sideways, where the browser allows it); installed, the app asks for landscape in its
  manifest. The splash fits its five cards in a row.
- A phone is a touch screen whose short side is at most 500 px: tablets and desktops keep the
  desktop layout, unchanged — on the desktop, the splash and the three apps render the same page
  as before. `?layout=mobile`, `?layout=desktop` and `?layout=auto` override the detection
  ([src/hooks/useMobileLayout.ts](src/hooks/useMobileLayout.ts)).

### Scores

- **A tied note is played once**, in practice mode and in rhythm mode, however the score writes
  the tie ([src/utils/timemap.ts](src/utils/timemap.ts)). Three kinds were asking for the note
  again, most often across a bar line:
  - a tie on a **chord** — `@tie` on the `<chord>`, or a `<tie>` between chords: the piano's
    jazz licks hold their left-hand shells across bar lines this way, and asked for every shell
    twice;
  - a tie in **repeated bars** that crosses into the next bar: writing the repeats out copied it
    still pointing at the first time through, so the second time asked for the note again (and
    Verovio drew the tie backwards). The copies now point within their own time through, slurs
    too, and ids written without a `#` are followed as well
    ([src/utils/expandRepeats.ts](src/utils/expandRepeats.ts));
  - a tie placed **by beat** (`@tstamp`, `@tstamp2`) instead of by note.
- **Every tie the app holds is drawn.** A `<tie>` with no end, or a `tie="i"` with nothing ending
  it, was held but not drawn — the page showed two notes and asked for one. As a score loads, each
  tie now gets its end, the next note of its pitch in the voice, and one pointing past it is put
  right (`completeTies`, [src/utils/mei.ts](src/utils/mei.ts)); 20 of the piano library's pieces
  draw ties they did not before. Only the copy of the score in memory changes, never the file.
- `npm run check:ties` ([scripts/check-ties.mjs](scripts/check-ties.mjs)): one tie across a bar
  line written every way MEI allows, plain and repeated; every piano and saxophone score in the
  library, and the generated licks and jazz exercises, struck exactly as Verovio plays them, with
  a tie drawn wherever one is held.

## 0.0.5 — 2026-09-27

Real drummers, and the masters' vocabulary. The drums app gains the 1,150 performances of Magenta's
Groove MIDI Dataset — ten drummers on an electronic kit, grooves of up to twenty minutes and fills
of a bar or two — each put on a grid the way a drummer would write it down, swung or straight as
played, with ghost notes and accents. Longer drum scores now play through, scrolling under the
cursor, and the step grid rolls: it never moves, and each column turns to the next bar as the
playhead leaves it. The saxophone and the piano get the Jazzomat's 653 jazz licks, each with its
usual rhythm and chords, in any key or round the circle. Rhythm echo becomes a musical Missile
Command with a good ending, the Groove Builder has 24 grooves, English folk tunes join the
Slingshot and the Conductor, and scores with repeats, uploaded ones included, read straight through.

### Drums

- **Grooves** ([docs/drums-grooves.md](docs/drums-grooves.md)): the 1,150 performances of
  Magenta's Groove MIDI Dataset — ten drummers on a Roland TD-11 playing to a click, 18 styles,
  13.6 hours: 503 grooves of up to twenty minutes, 647 fills of a bar or two — as drum scores to
  read and play. The MIDI files ship unchanged in `public/groove/` with an index
  (`npm run build:groove`, [scripts/build-groove.mjs](scripts/build-groove.mjs)), credited under
  CC BY 4.0 in [public/groove/CREDITS.md](public/groove/CREDITS.md), the index, every score and
  the browser.
  - **Put on a grid** as it loads ([src/utils/grooveMidi.ts](src/utils/grooveMidi.ts)): the
    drummer's own time against the click taken out (read from the hits around each beat, and the
    hi-hat foot's lead on its own), then each beat on the simplest grid that holds its hits —
    eighths, sixteenths, thirty-seconds, triplets, sextuplets — with the feel kept from beat to
    beat, so a shuffle stays in triplets and a funk groove in sixteenths. Soft strokes have less
    say, flams are one stroke, the barely touched are left out. Hits move 13 ms on average and
    0.09 % of loud strokes are lost; as played, or forced straight or triplets.
  - **Written as a drummer's chart**: hands up, feet down, beamed by the beat; ghost notes in
    brackets, accents marked; the ride on the top line and the hi-hat foot below the staff, which
    the pads sound (ride, pedal hi-hat) and score (with the cymbals, with the hi-hat). Every note
    keeps its velocity, and playback sounds it.
  - A **🥁 Grooves** entry in the Drums song picker
    ([src/components/drums/GrooveBrowser.tsx](src/components/drums/GrooveBrowser.tsx)): beats,
    fills or both, by style, tempo, length, feel or drummer; the grid; a long take in parts of 32
    bars (or whole, up to 128); a preview, ▶ Listen, Start. `npm run check:groove` writes out all
    1,150 and reads them back through Verovio hit for hit.
- **Longer drum scores play through.** A pattern of up to four bars loops as before; a groove, a
  part or a whole chart plays once and stops at the end, as a piece does on the piano
  ([src/hooks/useMidiFile.ts](src/hooks/useMidiFile.ts)). A loop range still loops a passage.
- **The drum score scrolls** when it is wider than the screen
  ([src/components/drums/DrumsScoreView.tsx](src/components/drums/DrumsScoreView.tsx)): the cursor
  stays put and the music comes to it, and dragging the page moves through it. A pattern that fits
  stays centred.
- **The step grid rolls, and never moves**
  ([src/utils/drumGrid.ts](src/utils/drumGrid.ts),
  [src/components/drums/VirtualDrums.tsx](src/components/drums/VirtualDrums.tsx)): it keeps its 16
  (or 12, or 8) columns, and as the playhead leaves a column, the column turns to the same step of
  the next bar — ahead of the cursor the rest of this bar, behind it the start of the next. It is
  read from the timemap now instead of re-parsing the score, so it follows repeats written out,
  generated patterns and uploaded scores, and picks 12 triplet columns by what is played rather
  than by any tuplet in the file; `npm run check:grid` has every library chart on the grid exactly
  as before. New rows for the ride (RD) and the hi-hat foot (HF).
- **Rhythm mode reads a written drum as the drum it stands for**, as practice mode waits
  ([src/utils/drumMap.ts](src/utils/drumMap.ts) `drumScorePosition`) — where the libraries write
  a drum, exactly as before.

### Jazz

- **Jazz licks** for the saxophone ([docs/jazz-licks.md](docs/jazz-licks.md)): the 653 most common
  patterns of eminent players, as measured by the Jazzomat Research Project's Pattern History
  Explorer in the Weimar Jazz Database. Every instance was found again in the database's solos,
  so each lick comes with its usual rhythm and place in the bar, its usual chords (a ii–V, say),
  who played it most and first ([scripts/build-jazz-licks.py](scripts/build-jazz-licks.py),
  [public/jazz/jazzomat-licks.json](public/jazz/jazzomat-licks.json), ODbL).
  - A **🎷 Jazz licks** entry in the Saxo song picker
    ([src/components/saxo/JazzLickBuilder.tsx](src/components/saxo/JazzLickBuilder.tsx)): filter by
    kind, shape, length or player; set the key (concert or written), horn and rhythm — as played,
    or even quarters, eighths, triplets or sixteenths — with or without chord symbols, in one key
    or round the circle of fourths. Spelled from the chords, in the horn's keyed range
    ([src/utils/jazzLicks.ts](src/utils/jazzLicks.ts)).
  - The same **🎷 Jazz licks** entry in the Piano song picker: the lick in the right hand at concert
    pitch, the chords in the left — held as shells (root, third, seventh) or broken in arpeggios,
    eighths up root, fifth, seventh and tenth.
  - The 50 most common in the saxophone and piano libraries as **jazz licks**, round the circle as
    played; the piano's with the chords as shells in the left hand.
  - Credited in [public/jazz/CREDITS.md](public/jazz/CREDITS.md), the data, the builder and the
    scores; `npm run check:licks` reads every lick back through Verovio in 25 keys.
- **The Weimar Jazz Database's 456 solos as scores** for local use (`npm run build:jazz-scores`,
  [scripts/build-jazz-scores.py](scripts/build-jazz-scores.py)): for the saxophone in alto written
  pitch, for the piano with the database's bass line (or the chord roots) in the left hand, both
  with chord symbols, packed as ZIPs the apps import. Kept out of the bundle: the solos are the
  players' improvisations.
- The database's chord symbols read as a chart writes them: `A79#` is A7♯9, `Db7913` D♭13,
  `6911#` 6/9♯11 ([scripts/wjazzd_chords.py](scripts/wjazzd_chords.py)).

### Games

- **Rhythm echo is now a musical Missile Command, with a good ending**
  ([src/components/games/EchoGame.tsx](src/components/games/EchoGame.tsx)). The star's notes
  fall as plasma bolts, each on the city of its pitch (one city per pitch of your voice). A
  satellite at the left watches the negative event horizon, which every bolt crosses just as your
  note should start: hold to fire the city's turret at it and let go as its tail crosses.
  - A bolt let go too soon, or never fired on, falls on its city, and flames rise from it.
  - One held on too long overheats the turret, and flames rise there.
  - A countdown runs to the shield dome, charged as your part ends; the star's last notes then
    burst harmlessly on it, the fires go out, the lights come on and fireworks go up.
  - The results log every bolt bar by bar: intercepted, reached a city, turret overheated
    ([src/components/games/DefenceLog.tsx](src/components/games/DefenceLog.tsx), replacing the
    message strip). The canons, their judging and the *Space Voices* sounds stay; the plasma
    lands with the meteoroid strike from the Groove's kit.
- **13 more grooves** in the Groove Builder, 24 in all, easiest first
  ([src/games/groove.ts](src/games/groove.ts)): ska, disco, hard rock, a pushed pop, rhythm &
  blues, a reggae lilt with the hi-hat in triplets, open-hat funk, kicks off the beat,
  syncopation, Afro-Cuban with toms, swing and a slow blues in 12/8, and a triplet funk on a
  24-step wheel.
- **English folk tunes** in the Slingshot and the Conductor, from the saxophone library's new
  `english_folk` collection: five in the Slingshot, the ones whose quickest note can still be held
  ([src/games/rhythm.ts](src/games/rhythm.ts)), and all ten in the Conductor, sung a cappella
  ([src/games/choir.ts](src/games/choir.ts)).
- **Counted as the metre counts** (`countingOf`, `pulseOf`): 6/8 in eighths, or in dotted quarters
  when the tune is quick. The beats are laid on the bar lines, a pickup counted back from the bar
  after it, and the count-in leads up to the pickup. The Conductor beats in six with its own
  baton pattern, and both games show the tempo as counted (♪ = 120, ♩. = 72).
- **Song levels follow the bars as written** (`writtenBars`): Verovio's timemap plays repeats a
  second time, so a level that crossed one ran on past the bars its notation showed.

### Scores

- **Repeats are written out as a score loads**
  ([src/utils/expandRepeats.ts](src/utils/expandRepeats.ts)), in the piano, saxophone and drums
  views and the games, so a score people bring reads straight through too: repeat bar lines, and
  first and second endings, each time through with its own ending. A copied bar gets its own ids,
  and repeat signs become double bars at the joins. D.C., D.S., segno and coda marks are left as
  written.
- **The library's scores read straight through again**: the English folk tunes and *Scarborough
  Fair* came in with their repeats, where the library writes them out. `npm run expand-repeats`
  ([scripts/expand-repeats.mjs](scripts/expand-repeats.mjs)) bakes the same step into the files,
  and checks each result against Verovio playing the original (the same notes at the same times)
  before saving it. The loop-range checks now fail while any score in `public/` has a repeat
  sign.
- **The scrolling score follows repeats**
  ([src/utils/placeMeasures.ts](src/utils/placeMeasures.ts)): at a repeat sign the page jumps
  back and plays the bars again, in the piano, saxophone and drums views. Each bar used to run to
  the next bar on the page, so the one before a repeat sign lasted the whole repeated section and
  the page crawled across it while the repeat played. Scores with repeats were rare in the
  library until the English folk tunes, which all have them.
- **A repeat back to the start no longer replays the count-in.** Verovio repeats from the very
  first measure, which is the count-in the viewers add, so playback sat through its rest again in
  the middle of the piece: seven of the ten new English folk tunes did. A score whose first repeat
  sign closes a repeat now gets a start-repeat bar line on its first bar of music
  ([src/utils/mei.ts](src/utils/mei.ts)).

### Docs

- **Fresh screenshots** in the README and the site, taken in the app as it is now: the splash
  with the Games card, every instrument, the pickers and generators, the grooves. New ones for
  the **jazz lick builder** (saxophone and piano) and for **every game** on the site's games
  page — the Slingshot, the Conductor, Rhythm echo with its shield dome, the Groove Builder.
- The splash's **New Features** pill is on Piano, Drums and Saxo (Saxo's *Experimental* gives way
  to it).

### Development

- **One manifest builder** for every library: `node scripts/build-manifest.mjs <piano|saxo|drums>`
  ([scripts/build-manifest.mjs](scripts/build-manifest.mjs)) keeps the manifest's order, drops
  files that are gone and adds new ones. It replaces the piano and saxophone builders; the
  saxophone one had stopped working when `@tonejs/midi` was removed. `npm run
  build:saxo-manifest` and `build:piano-manifest` call it.

## 0.0.4 — 2026-09-25

Games. A new tab of four short rhythm games that need no instrument — a key, a touch or a pad —
as a way in for people who don't play yet, and timing practice away from the instrument for those
who do. The Slingshot is about how long a note lasts. In the Conductor you conduct a choir a beat
at a time, and the song follows you. In Rhythm echo you relay the second voice of a canon through a
satellite, with the first of Kunz's canons now in the piano library. In the Groove Builder you build
a drum groove part by part, like a looper, on a kit cut from Perseverance's recordings on Mars. Each
game ends with the rhythm written out, and a way on to play the piece on an instrument.

### Games

- **A Games tab**, beside Theory: short rhythm games that need no instrument — a key, a tap or a
  drum pad. Meant as a way in for people who don't play yet, and as timing practice away from the
  instrument for those who do. Design record: [docs/games.md](docs/games.md).
- **The Slingshot** ([src/components/games/SlingshotGame.tsx](src/components/games/SlingshotGame.tsx)):
  hold while a note sounds and the probe orbits its anchor, a quarter turn a beat; let go at the
  mark and it is flung to the next. What is judged is the strike and, above all, the let-go — the
  length of each note, which also sounds for exactly as long as it is held. The course is the
  rhythm drawn as geometry: a half note half a circle, a rest the flight between
  ([src/games/slingshot/course.ts](src/games/slingshot/course.ts)).
- **Levels**: six lessons, one note value each (halves, quarters, wholes, a waltz, eighths, dotted
  rhythms), and songs — the melodies of well-known tunes from the library, taken from their scores
  ([src/games/rhythm.ts](src/games/rhythm.ts)). Relaxed or as-written tempo; best stars kept per
  level.
- **Fair timing**: everything runs on the audio clock as heard, and a ten-second calibration
  (tap along to eight clicks) takes the device's delay off before judging
  ([src/games/latency.ts](src/games/latency.ts), [src/games/clock.ts](src/games/clock.ts)).
- **Results in notation**: the level written out by Verovio — a song's own bars — with every note
  coloured by how it was played, a tip when there is a tendency (letting go early, rushing…), and
  for a song, **Play it on the saxophone →**, which opens the piece in the saxo app.
- **My pieces**: add any MEI score with 📁 *Add a piece*. Its top line becomes a level, and it is
  kept on the device as the piano library's *My pieces* collection, so it opens in the piano app
  too, where *Play it on the piano →* leads. It can be removed from either app.
- **Every anchor shows its note, written out**: an open whole, an open half with its stem, a filled
  quarter, flags for eighths and sixteenths, a dot for dotted values; tuplets show as the plain
  value they are written with.
- **The way to go glows**: the arc still to travel on the next orbit, up to the release mark, which
  glows too. It shrinks while the note is held, so it shows where to stop, not just which anchor.
  The three orbits after it stay visible, and the rest of the course, played or far ahead, fades
  back, so the way on reads even where the course crosses itself.
- **Lessons sound at C3** instead of C5.
- **Smoother in the desktop app.** Pop-up texts are no longer rebuilt every frame, React is only
  told when the count-in changes, and the trail draws in five strokes instead of forty. Script time
  while playing dropped from 66 to 52 ms a second in Chrome; the WebKit webview on macOS felt the
  old churn more.
- **The Conductor**: conduct the choir, a beat at a time
  ([src/components/games/ConductorGame.tsx](src/components/games/ConductorGame.tsx),
  [src/games/choir.ts](src/games/choir.ts)).
  - **One singer per pitch** of the tune, standing low to high. **Each hold of the button is one
    beat.** While you hold, the song moves on at the piece's tempo, whoever has a note in that
    beat sings it (a choir "aah" at the note's pitch), and a ring fills round the singer. Let go
    as it closes and press straight away for the next.
  - **The song follows you.** Let go early and the singer is cut off, surprised. Hold on and the
    song waits while the singer holds the note, reddening, until they run out of breath. Pause
    and the choir stops to wait for you.
  - **Judging:** each press against where the beat falls, one beat after the last, and each
    let-go against the ring, allowing a finger's lift. Two MIDI keys can alternate with no lift.
  - **The conductor's baton** moves with your beats through the real conducting pattern for 4/4
    and 3/4. The display shows the tempo you're conducting at next to the piece's.
  - **A piano plays along**, following the song: chords under the six lessons (the Slingshot's
    rhythms, each given a tune), and the left hand of six folk songs from the piano library
    (*Hänschen klein*, *Summ, summ, summ*, *Kuckuck*…).
  - **Results:** every beat's length as conducted, how much longer or shorter the song ran, a tip
    that names what went wrong (or the habit behind it), and the tune on a real staff with each
    note coloured by its beats.
- **Rhythm echo**: relay a canon
  ([src/components/games/EchoGame.tsx](src/components/games/EchoGame.tsx),
  [src/games/echo.ts](src/games/echo.ts)).
  - **You sing the second voice.** A star sings a line; every note it sends flies to a satellite
    halfway to Earth and arrives just as your voice, a bar or two behind, should sing it.
  - **Hold** as it arrives and **let go** as it ends: the satellite beams it down for as long as
    you hold, and your note sounds. Judged press and release, like the Slingshot.
  - **The message** along the bottom is what Earth receives: a green tremolo for a note that got
    through, a quarter rest for one let go too soon, a tofu box for one held too long.
  - **Empty circles** are the star's free ending, which needs no relay.
  - **Levels**: nine canon lessons, *Frère Jacques* among them, then the **Kunz canons**, read
    from the piano catalog so every one added becomes a level. My pieces are accepted when they
    are canons. Results show the message, the two voices with what you actually sent, and the
    canon written out with your voice coloured.
  - **Adding canons**: `npm run build:piano-manifest`
    ([scripts/build-piano-manifest.mjs](scripts/build-piano-manifest.mjs)) brings
    `piano_files.json` up to date with the folders. It keeps the existing order and adds new
    files in name order.
- **Groove Builder**: a drum groove from the drum library's charts, built one part at a time
  like a looper ([src/components/games/GrooveGame.tsx](src/components/games/GrooveGame.tsx),
  [src/games/groove.ts](src/games/groove.ts)).
  - **The turns**: a bar counted in, then you play each part once round the wheel: kick, snare,
    hi-hat, the rest.
  - **What you play is what it keeps**: each part plays as you played it from then on, every tap
    on the step it landed nearest, so a wrong step stays wrong and a missed one stays missing.
  - **The end**: after the last part, the whole groove plays twice, with no click.
  - **The wheel**: Simon-style pads, a ring per part and a pad per step, 16 a bar (12 in 12/8,
    32 for two bars). The step sounding lights its column, and each pad that plays flashes. The
    part being played has its steps outlined.
  - **Grooves**: eleven, from rock to a six-part samba, each at a tempo that suits it.
  - **Results**: each part as a row of the drums app's step grid, with wrong and missing steps
    marked, and a tip naming the part that went most wrong. **Play it on the drums →** opens the
    chart in the drums app, which can now be opened from a game.
- **Sampled sounds for the games** (`public/games/sounds/`, 476 KB), cut by
  [scripts/build-game-sounds.py](scripts/build-game-sounds.py) (`npm run build:game-sounds`)
  from sound libraries of 1.6 GB, with credits in `public/games/sounds/CREDITS.md`.
  - **The sounds:**
    - **Slingshot:** its held note is *Nasa Space Pad*'s sonar ping, pitched, over a take-off
      rumble.
    - **Conductor:** the choir sings with *The Spellsinger*.
    - **Rhythm echo:** the star is *Space Voices*' whistle, and Earth its hums.
    - **Groove Builder:** a drum kit cut from Perseverance and InSight on Mars: SuperCam's laser
      zapping rock for the hi-hats and rim, the rover's wheels for the kick and snare, MOXIE's hum
      for the cowbell, and a meteoroid strike for the toms.
  - **Every note speaks at once:**
    - sustained notes are cut from their steady part, not their slow swell, and tuned to within a
      few cents;
    - drum hits peak within a few milliseconds;
    - the MP3 padding is trimmed on load, so each sound starts within about 2 ms of its trigger.
  - **Always sound:** without its sounds, a game keeps its synthesized voice.
  - **Before a public release**, the three libraries' makers should give leave. The NASA
    recordings need only credit.
- **The Kunz canons in the piano library**: `piano/kunz_op14`, Konrad Max Kunz's short canons,
  Op. 14, Nos. 1–7.
- **Fix**: a text label made and dropped for every grade upset Pixi's texture pool as the
  Conductor's scene was torn down, and blanked the tab. It happened about one run in two when
  every note was pressed too early. Its names and grades are now plain DOM over the canvas, and
  the crash no longer reproduces.
- `npm run check:games` (371 checks) covers:
  - the lessons and their notation, and every song level and its note ids;
  - judging, including the new onset matcher;
  - the Slingshot's geometry, and calibration;
  - the Conductor's chords, tunes, singers and folk songs with their piano, the beats of each
    level (rests, long notes over several holds, two notes in one), each beat's judging, the
    song's stretch, and tips that tell an incident from a habit;
  - canons, from a line and from two-voice pieces: every Kunz canon in the piano catalog is
    checked strict (the seven so far: 96–100 % imitation), at the right distance, with the right
    voice answering, its signals on time and its hollow notes only in the free ending; what
    reaches Earth, and the tips;
  - every groove: the kick first, hits on the wheel's grid (12, 16, 24 or 32 steps), no part
    faster than about six taps a second; where a tap lands, a take's score, the run loop by loop,
    the summary and tips.
- **In the browser**, a bot on the games' own clock scored 100 % on:
  - a Slingshot lesson, and Ode to Joy (30 notes, all coloured in the notation);
  - a Conductor lesson (32 beats), and *Hänschen klein* with its piano (48 beats, all 38 notes
    green), each conducted beat by beat and ending "on time";
  - Rhythm echo's first lesson (10/10 messages through), and Kunz Canon 1 (13/13), its free
    ending flying past as empty circles.

  Other runs:
  - Rhythm echo, *One beat each*, relayed badly on purpose: the notes let go at half length came
    out as rests, the ones held on as tofu, and the message strip showed exactly that.
  - Conductor, *The basses*, with one beat held on, one cut short and a pause: exactly those came
    out as misses, the song ran 4 % long, and the tip named all three.
  - Slingshot: letting go 150 ms early brought the tip about holding on.
  - Groove Builder, Rock: played on every step, 100 %. Then with one kick a sixteenth late and
    one snare skipped: the late kick stayed red on the wrong step and both gaps stayed empty
    through the two final loops. It scored 82 %, and the tip named the kick.
- `npm run lint` ignores build output (Tauri's bundled assets, Astro's generated types), which it
  had started reading as source.

### Docs

- **Contact and feedback**: a [Contact page](site/src/content/docs/contact.md) in the user guide
  (under *More*), a feedback section and a *report an issue* link in the README, and the same in
  the game sounds' credits. Report issues on GitHub, or write to dev@vibetuned.com.

## 0.0.3 — 2026-09-23

Play along, and learn by ear. A piece can now have a recording that plays along
with it, lined up once on its waveform. A new By ear mode on the piano and the
saxophone teaches a melody by dictation, one more note each time. Two handles on
the minimap loop a passage, or choose it to learn. The drums gained a pad map for
any kit, and scores that state a tempo open at it. Under the hood, MIDI input is
one connection shared by the whole app, so fast playing no longer loses notes.

### Accompaniment

- **A recording to play along with**, attached to a piece (piano and saxo): a backing track, a
  band, a teacher. It is added from 🎧 → Accompaniment and played in Rhythm mode. Every format the
  browser decodes is accepted (WAV, MP3, AAC/M4A, FLAC, OGG, Opus...). It is decoded before it is
  stored, so a format that won't play is refused with a message. The design record is
  [docs/accompaniment.md](docs/accompaniment.md).
- **The sync view** ([src/components/AccompanimentPanel.tsx](src/components/AccompanimentPanel.tsx))
  shows the recording's waveform with the score laid over it as a band, bar lines numbered.
  - Drag the band to place bar 1 and drag its end to set the tempo. Zoom in on either end, nudge
    by 10 or 100 ms, or type the numbers in.
  - **▶ Check** plays the recording with a click on every beat of the score, accented at each bar.
  - The first guess puts bar 1 where the sound starts, at the score's own tempo.
  - The recording may be longer than the score at either end, or shorter.
- **Playback follows the transport**
  ([src/hooks/useAccompanimentPlayer.ts](src/hooks/useAccompanimentPlayer.ts)).
  - The recording starts at the place matching the playhead, on the audio clock, and is re-placed
    exactly when a loop wraps, or after a seek or a tempo change.
  - While it plays, the piece runs at the recording's tempo: the slider and ↑/↓ are locked,
    marked *🎶 set by the accompaniment*, and the metronome is quiet. Practice mode, By ear and
    drums are untouched.
- **Kept with the song**, on this device, for bundled, score-server and ZIP-collection pieces and
  generated exercises ([src/utils/accompaniment.ts](src/utils/accompaniment.ts)). Deleting an
  uploaded collection deletes its songs' accompaniments. A piece opened from a single local file
  keeps its accompaniment for the session only, and it is gone when another song replaces it.
  Pieces with one show 🎶🗑 in the song list, which deletes it, and the sync view has a Delete
  button.
- `npm run check:accompaniment` (34 checks) covers the sync maths, tempo changes, dragging the
  end, the first guess, the waveform peaks, which songs keep theirs, and a real piece. It caught
  59.96 s printing as "0:60".
- In the browser, with a generated click track:
  - **Placement:** bar 1 was found at 3.000 s, and dragging the end 1 s later gave the calculated
    ♩ = 116.36.
  - **Playback:** it followed a seek to the same 0.01 s, and restarted on each wrap of a one-bar
    loop.
  - **Storage:** it survived a reload, and deleting it left nothing behind in storage.

### Learn by ear

- **A third mode, By ear**, on the piano and the saxophone: additive melodic dictation. The instrument plays a phrase, the
  student plays it back from memory, and each correct response adds a note, until the whole melody
  comes back in one go. Built from a functional and pedagogical specification; the design record is
  [docs/learn-by-ear.md](docs/learn-by-ear.md).
- **One staff, one line**: the student picks treble or bass, and where notes start together the
  treble keeps the top one and the bass the bottom one.
- **Nothing gives the next note away.** The keyboard's expected-note glow, the ROLI key lights and
  the scale shading are all off. The other staff, and everything from the first unplayed note to
  the end, show as empty bars in the page colour, lined up with the real ones. Notes are revealed
  strictly in order, so what is visible is always a prefix of the melody, and one cut hides every
  later note completely, beam slopes included. A note appears in its real engraving once it has
  been played.
- **Input is locked while the call sounds**; a wrong note stops the response at once with a short
  dissonant cue and an assessment — pitch accuracy, audiation depth ("retained 7 notes by ear"),
  longest streak — and two ways on: *Retry from here* (same phrase, learned notes kept) or *Restart
  from beginning* (one note, everything veiled).
- **Settings**: rhythm as written (at the score's own tempo, changes included) or even pulses; exact
  octave or any octave. The call goes to the chosen MIDI output when there is one.
- **Notes without ids** in an imported file used to be filed under staff 1, which silently dropped
  the left hand from hand selection; the viewers now give every note an id before loading.
- **Drums practice mode** accepts either pad of an instrument (rim or snare, open or closed hi-hat),
  as rhythm mode already did. Id-less charts now reveal which pad is written, and without this they
  would have started refusing the alternate.
- **On the saxophone** the fingering chart never gives the next note away. It shows the fingering
  of the note just played right and a red "not that one" after a wrong note, and the controller's
  octave is handled as in the other modes. The saxo viewer shows the same empty bars
  ([src/hooks/useEarVeil.ts](src/hooks/useEarVeil.ts), shared by both viewers).
- **The page glides** from place to place instead of jumping: to each new note during a response,
  and back to the start for each call. It always heads for the latest place, so a quick player
  never waits for the scroll to catch up.
- **A passage instead of the whole piece**, chosen with the minimap's handles (below). The call
  starts from the passage's first note, so a long piece no longer means a 52-round session.
- `npm run check:ear` states the specification's acceptance criteria as 49 checks, and the mode was
  driven end to end in the browser with a simulated MIDI keyboard.

### Loop a passage

- **Two handles on the minimap** (piano and saxo) choose a stretch of bars. They snap to bar lines,
  keep at least one bar between them, and darken the rest of the minimap
  ([src/components/LoopRangeSelector.tsx](src/components/LoopRangeSelector.tsx)).
- **Rhythm and Practice loop it.** It is Tone's own transport loop, so the wrap happens on the
  audio clock, and the practice pauses and score playback (both scheduled on the transport) come
  round again on every pass. Choosing the bars moves the playhead into them, ↺ goes back to their
  start, and the transport shows *⟲ bars 5–8* with a ✕ for the whole piece again.
- **Repeat signs on the score** mark the range in the instrument's colour, blue on the piano and
  gold on the saxo: ‖: at its first bar line and :‖ at its last
  ([src/hooks/useLoopMarks.ts](src/hooks/useLoopMarks.ts)). Both sit in the space before their
  bar line, where they cover no note. Once the music scrolls past the start sign, it waits at the
  cursor over the clef strip, so a running loop always shows where it began.
- **By ear it is the passage to learn**, with the same chip and ✕ in the transport to go back to
  the whole piece. A new score clears it.
- `npm run check:loop` (21 checks) covers snapping, labels and passages. In the browser, a
  one-bar loop wrapped twice in five seconds without leaving the bar, and practice mode waited at
  the bar's notes, then wrapped and waited at the first again.

### Your drum kit's pad map

- **Every note from a drum controller now goes through one editable map** to the kit voice it
  plays ([src/utils/drumMap.ts](src/utils/drumMap.ts)). The kit sound, rhythm scoring and
  practice-mode waiting all use it. It starts as General MIDI, so a GM kit behaves exactly as
  before: all 17 pads of the old fixed table are checked one by one.
- **The 🥁 button** in the drums header opens the editor
  ([src/components/drums/DrumMapEditor.tsx](src/components/drums/DrumMapEditor.tsx)). Press
  **Learn** on a voice and hit the pads and zones that should play it, or type a note number. The
  panel shows what each hit sends and plays, and the kit sounds through the new map at once. A note
  plays one voice, so re-learning moves it. The map is saved on this device.
- **Clap, cowbell and tambourine now score.** The old table had no entry for them, so those
  generator voices could never be hit in rhythm mode.
- The pad tables moved to [src/utils/drumPads.ts](src/utils/drumPads.ts), free of Tone, so the
  checks can load them. `npm run check:pads` (43 checks) covers the default, a remapped kit,
  storage, and every drum in the 518 bundled charts (8,613 notes), all playable on a GM kit.

### Fixes and upkeep

- **The drum grid could misplace every bar after the first.** It stepped from bar to bar with the
  bar length of the chart shown before, so after a 12/8 or 3/4 chart, a multi-bar 4/4 pattern
  (any generated one with more than a bar) drew bar 2 onwards in the wrong place.
- The theory app reads the instrument when it plays a note instead of keeping the one from its
  last render, which would have gone silent had the audio engine been rebuilt.
- **Fast playing no longer loses notes.** MIDI input used to reach each part of the app as React
  state, and React merges state updates made in the same frame. So two note-ons in quick
  succession arrived as one: a chord, a fast run, or a By ear phrase played at speed. Against the
  previous build, two By ear notes sent together were judged as a single wrong note. A pad struck
  again the moment it was released made no sound either. There is now one MIDI connection for the
  app instead of one per consumer (ten). Every key reaches scoring, practice, By ear, calibration,
  the pad-map editor, theory input and the instrument sound as its own event
  ([utils/midiInput.ts](src/utils/midiInput.ts), `useMidiNotes` in
  [hooks/useMidi.ts](src/hooks/useMidi.ts)). The app no longer re-renders from the top for each
  key.
- Playback before the piano samples have arrived is silent instead of throwing inside its timer.
- **Lint is clean** (it was at 18 problems). `context/GameContext.tsx` and `context/StatsContext.tsx`
  now export only their providers, which Vite's hot reload needs. `useGame()` and `useStats()`
  moved to [context/game.ts](src/context/game.ts) and [context/stats.ts](src/context/stats.ts), and
  the playback-loop hooks moved to [hooks/useMidiFile.ts](src/hooks/useMidiFile.ts). Verovio's type
  declarations have real types instead of `any`.

### Playback moves to the header

- **The transport's playback selector is now a 🎧 button beside the stats**, opening a panel that
  lays the three choices out as cards — off, play in sound, send to MIDI — with what each one does,
  instead of a select squeezed into the transport. The MIDI card lists the output ports to pick
  from, says so plainly when there are none, and keeps showing a remembered port that is not
  plugged in, marked *not connected*, so it is clear why nothing sounds
  ([src/components/PlaybackPanel.tsx](src/components/PlaybackPanel.tsx)).
- The button lights up whenever the score is being played, and its tooltip names where.
- The exercise builders keep their compact selector beside ▶ Listen; both set the same remembered
  choice.

### The score's own tempo

- **A score that states its tempo now opens at it.** Every piece used to play at whatever the
  slider said, because the viewers keep time from the transport rather than from Verovio. The
  tempo is read from the MEI and handed to the transport; the slider moves to the marking and
  shows where it came from — *score ♩ = 160* — with a way back once you have moved off it
  ([src/utils/tempo.ts](src/utils/tempo.ts)).
- **Every MEI encoding**, in order of precedence: `@midi.bpm`, `@midi.mspb` (the literal MIDI
  set-tempo value, microseconds per quarter), `@mm` with `@mm.unit` and `@mm.dots`, and tempo
  text that spells a metronome mark ("♩ = 132", "♩. = 60", SMuFL glyphs in a `<rend>`). On
  `<scoreDef>` it is the opening tempo; a `<tempo>` element is a change at its note, its beat, or
  its measure.
- **Tempo changes are followed** as the piece plays, and seeking back across one restores the
  earlier tempo. The slider sets the opening tempo and every later section keeps its proportion,
  so half speed halves a faster middle section too. Auditions honour the same map.
- **One piece's marking never leaks into the next**: an unmarked score opens at the tempo you last
  chose for unmarked scores, not at whatever the previous piece was marked.
- **The slider now runs 20–240 in single steps**, instead of four positions from 30 to 120 —
  Bartók's Mikrokosmos marks ♩ = 160, which the old slider could not show at all.
- Verovio is not trusted for the values: it ignores `@midi.mspb`, reads a dotted metronome unit
  as 4/3 of the unit rather than 3/2 (dotted quarter = 60 plays at 80), and ignores tempo text.
  `npm run check:tempo` asserts both the right answers and those two Verovio behaviours, so a fix
  upstream is noticed. It still supplies where each mark falls.
- The timemap's DOM access is now DOM Level 2 only, so it also runs on xmldom in the node checks;
  verified byte-identical to the previous version on all 716 bundled scores.

Checked end to end with the Mikrokosmos files: the six that mark a tempo open at exactly their
`@midi.bpm` (96, 160, 104, 144, 160, 88), the playhead advances at 512 ticks a second at ♩ = 160
— which is 160 BPM — and the other 41 keep the tempo you chose.

## 0.0.2 — 2026-09-20

Generators for every instrument, and a way to hear them. The saxophone gained a
jazz scale generator and the drums a pattern generator, both built on the same
engraving engine as the piano's; drums stopped sounding like a piano; and any
piece or generated exercise can now be played back, as sound or out to a MIDI
device.

### Playback — in sound or in MIDI

- **Every generator can be auditioned.** Each exercise builder gained a **▶ Listen** button that
  plays what you just built, so a scale, a bebop pattern or a drum groove can be heard before you
  commit to practising it.
- **The transport can sound the score too**, on the instrument you are practising, following the
  tempo slider, seeking and the practice-mode pauses because it is scheduled on the same Tone
  transport as the scroll.
- **Or send it out as MIDI**: pick an output port and playback sends note-on/note-off there and
  sounds nothing locally — your synth, module or DAW plays the part. Drums go out as General MIDI
  pads on channel 10, everything else on channel 1.
- One remembered setting (off / sound / a port) shared by the transport and all three builders
  ([src/utils/playback.ts](src/utils/playback.ts), [src/utils/midiOut.ts](src/utils/midiOut.ts)).
- Notes are handed to the sink a quarter of a second ahead of the clock rather than all at once,
  which is what makes **Stop** stop: queue a whole exercise up front and everything already inside
  Web Audio or the MIDI port keeps playing after the button is pressed. MIDI ports are cleared as
  well as panicked, so nothing queued lands after the silence.
- Playback is driven from the **same timemap as the scrolling score**, so what you hear and what
  the page shows cannot drift apart, and it borrows the instrument `useAudio()` already built
  rather than loading a second copy of it.
- The timemap now carries each note's **notehead**, because drum voices share staff positions: a
  c5 with a slash head is a rim shot, a g5 with a "+" an open hi-hat. Generated drum scores carry
  note ids so that mapping survives into playback, and practice mode gained the same precision.
- The Tauri MIDI shim caches **one connection per port** instead of one overall, so the ROLI key
  lights and playback can be aimed at different devices without tearing a connection down on
  every note.
- [dev/playback-lab.html](dev/playback-lab.html) checks all of it without a MIDI device or a pair
  of ears: a spy instrument records what the audio sink would play and when, and the MIDI sink's
  bytes are built directly. 21 checks, including the scheduling, tempo scaling, every generator's
  output, the drum pad translation and a missing port.

### Drums finally sound like drums

- **Pads play a synthesized kit instead of the piano sampler.** A pad hit used to
  come out as a piano note at whatever pitch the pad mapped to; it now plays its
  own voice — twelve of them, covering kick, snare, rim, closed and open hi-hat,
  ride, crash, three toms, clap, cowbell and tambourine
  ([src/utils/drumKit.ts](src/utils/drumKit.ts)).
- **Synthesis, not samples, and deliberately**: the app notates twelve voices and
  the drum kits on the Tone.js CDN carry six (kick, snare, hi-hat, three toms), so
  half the kit would have been silent or wrong. The kit also needs no download and
  works offline in the desktop app — the Drums app now fetches **none** of the
  ~10 MB of piano samples it used to pull in.
- Membrane synths for kick and toms, filtered noise for the snare wash, hats, rim,
  clap and tambourine, an inharmonic oscillator bank for ride and crash, two
  squares through a band-pass for the cowbell. Velocity-sensitive throughout, a
  closed hi-hat chokes the open one, and the bus runs through a limiter because
  four full-velocity hits landing together summed past full scale.
- Tone's `MetalSynth` is avoided for the cymbals: in this version a bare
  `MetalSynth` stays silent for about a second after being triggered and then
  bursts, in every configuration including the default.
- **A way to check it without ears**: [dev/drum-kit-lab.html](dev/drum-kit-lab.html)
  auditions each voice and renders them offline to measure level, onset, ring time
  and spectral centroid against the range that makes each one that instrument,
  plus the no-clipping, choke and velocity checks. Every voice is in range; four
  at once peak at 0.82.

### The drums pattern generator

- **A 16-step sequencer that writes its own patterns.** Drums have no scales,
  so the song picker's **🎛 Pattern generator** entry asks for a kit and a
  density instead: pick the voices, say how many times each hits in the bar,
  and one of the classical rhythm algorithms places them. Every cell stays
  editable, 🎲 Propose rolls playable numbers *and* a new seed, and the result
  starts like any other piece through a synthetic `drums:` URL. Placement is
  deterministic, so the panel offers no "regenerate everything" button — with
  nothing changed it could only hand back the bar already on the grid; the per
  voice ↻ looks for a genuinely different bar and is disabled, with a reason,
  where the engine has only one way to place that voice. Design record
  in [docs/drums-patterns.md](docs/drums-patterns.md).
- **Five placement engines**, each answering the same question — given k hits,
  which of the 16 steps:
  - **Euclidean (Bjorklund)** — the even distribution behind most world
    ostinatos, with per-voice rotation so a snare lands on 2 and 4;
  - **Metric-weighted Bernoulli** — k steps sampled without replacement
    against the metric hierarchy of the bar;
  - **Shift register** — the Turing-machine write head: a locked loop that
    mutates as the variation rises;
  - **Time-dependent Markov** — a transition row per step, so the chain cannot
    drift off the downbeat;
  - **Cellular automata** — Wolfram rules 30, 90 and 110, one generation per
    bar, so patterns evolve instead of looping.
- **Two engines on top**: Bernoulli pulse jitter makes later bars drop or nudge
  the odd hit, so a repeat is a variation rather than a copy; and 1/f pink
  noise (Voss-McCartney) drives accents and velocities, which groups dynamics
  across a phrase the way a player's do.
- **Real percussion engraving**, in the dialect of the bundled charts: one
  perc-clef staff, two layers with the kick stems down, beat-local durations
  with `<space>` fills, chords for simultaneous voices, per-beat beaming,
  `<artic artic="acc"/>` accents and `@vel` dynamics. The app's own
  step-sequencer grid reads the generated score back with no special casing.
- **Seeded and self-contained**: the bar lives in the URL as a 16-bit mask per
  voice, so hand-edited cells survive exactly, and the seed regenerates later
  bars, accents and velocities identically every time.
- `npm run check:drums` sweeps every engine over every voice and hit count:
  the Euclidean reference rhythms, that **every engine places exactly the
  number of hits asked for**, that Verovio renders each score, that each note
  sounds the pitch the pad map targets and is identifiable by the drum map,
  that every layer adds up to four quarters, and that bar 1 of the score is
  the bar the sequencer shows.

### The saxo jazz scale generator

- **Jazz exercises engraved on demand**, the saxophone counterpart of the
  piano scale generator: the song picker's **🎼 Jazz generator** entry builds
  bebop scales, patterns and enclosures across the horn, started like any
  other piece through a synthetic `sax:` URL that doubles as its stats key.
  Full design record in [docs/saxo-scales.md](docs/saxo-scales.md).
- **Concert pitch and written pitch are separate.** Pick the key the band is
  playing and the part is engraved transposed for your horn — alto, tenor,
  soprano or baritone — with both keys shown as you work. Transposition keeps
  the spelling, and a written root that would need nine sharps is respelled
  (concert F♯ on alto reads E♭, not D♯).
- **Exercises are laid out on the real keyed range** (written B♭3–F6, or F♯6
  with the extra key), so the generator can never ask for a note the horn
  does not have. *Full horn* is the Bergonzi-style traversal — root to the
  top of the instrument, down to the bottom, back to the root — alongside the
  usual 1–3 octaves.
- **22 scales**: the four bebop scales plus a ♮7 bebop minor, the parent
  scales, the six melodic-minor modes, the symmetrical scales, and the
  pentatonic/blues family including the 9-note jazz blues.
- **8 patterns**: scalar, thirds, the digital cells (1-2-3-5, 3-5-7-9), triad
  pairs, and three chromatic approach/enclosure figures around every chord
  tone. Cells that would run off the end of the horn are skipped rather than
  clipped, so each keeps its shape.
- **Jazz articulation**: slurs each offbeat into the downbeat, accents the top
  note of every leap wider than a minor third. Playback stays straight —
  scoring follows the engraved rhythm, so swung eighths would be marked wrong.
- **Chord tones on the downbeats** is treated as a property to verify, not to
  assume: the builder badges only the scales where it actually holds, and it
  is preserved through the turnarounds at both ends of the horn and across
  repeats (a pass is an odd number of notes, so repeats drop the duplicated
  root at the seam).

### Notation engine

- **One engraving layer for both generators** — measure layout, durations,
  beaming, tuplets and the accidental rules moved out of the piano generator
  into `src/utils/meiNotation.ts`. Verified by generating 5632 piano exercise
  specs before and after: byte-identical output.
- Accidentals reset at every barline, and an alteration that sounds without a
  glyph is written `@accid.ges`, because Verovio's MIDI export resolves
  neither the key signature nor carried accidentals — without it the
  engraving and hit-detection would disagree.

### Corrections to the source brief

- Three of the drum engines were **adapted to honour a hit count**, which the
  brief's formulations cannot express: Bernoulli masking samples k steps
  without replacement instead of thresholding each step; the shift register
  gets one register per voice and ranks steps by its value instead of mapping
  single bits to single voices; and the Markov chain runs per voice, then
  corrects to k. Each keeps the character of the original, and
  [docs/drums-patterns.md](docs/drums-patterns.md) records why.
- The **bebop dorian** was specified with the ♮3 passing tone *and* with all
  four m7 chord tones on the downbeats; those cannot both hold, since the
  passing tone pushes the 5 and ♭7 onto odd scale steps. The scale is kept as
  written (it is the same collection as the bebop dominant a fourth below,
  whose chord tones are what land on the beat) and **bebop minor (♮7)**, the
  variant that does put all four on the beat, was added beside it.
- The **double chromatic above** was specified as ♭6 → ♮6 → 5, which steps up
  before descending; the standard figure descends chromatically onto the
  target and that is what is generated.

### Verification

- `npm run check:jazz` sweeps ~850 specs — every scale × pattern, every root ×
  horn × key domain, every rhythm × range × repeat count — checking that
  Verovio renders each one, that every note is inside the horn, that the
  exported MIDI sounds exactly what was engraved, that the timemap starts
  after the count-in and the last bar is complete, and that downbeat-aligned
  scales stay aligned.
- Driven end to end in a headless browser, splash through to the scrolling
  score view.

### Docs

- New [docs/saxo-scales.md](docs/saxo-scales.md) and
  [docs/drums-patterns.md](docs/drums-patterns.md); the user guide's saxo and
  drums pages gained generator sections with screenshots.
- **The guide now leads with the native app**: install moves to the top of
  the sidebar, the landing page's first action installs the desktop build with
  per-platform commands, and getting-started treats the browser as the
  alternative rather than the default.

## 0.0.1 — 2026-08-30

The first release: the complete four-instrument training suite as a web app
([ms.vibetuned.com/app](https://ms.vibetuned.com/app/)) and as a desktop app
for macOS, Windows and Linux. Validated on all three platforms before
tagging.

### The instruments

- **🎹 Piano** — grand-staff training with hand selection (L / R / both),
  key-range calibration (the virtual keyboard only draws keys you have), a
  sticky clef strip, a seekable minimap with wrong-note markers, and a full
  virtual keyboard that glows the expected keys per hand.
- **🥁 Drums** — finger-drumming patterns on a percussion staff, built for
  the Yamaha FGDP-50: looping playback, MEI-to-pad MIDI mapping, and a
  step-sequencer grid that tracks the playhead column by column.
- **🎷 Saxo** — single-voice melodic training for wind controllers (built
  for the TravelSax): the score engraved transposed for E♭ alto, a full-key
  fingering chart that glows keys to press and reddens keys to release, a
  live breath meter (CC 2/7/11 + channel pressure), and a mirror toggle.
- **🎼 Theory** — a course player pairing lesson videos with
  fill-in-the-blank worksheet exercises rendered as real engraved scores:
  you *write* music (from the clickable piano, the circle-of-fifths wheel,
  or a MIDI keyboard), then check, reveal, or listen. Ships with the
  Elementary rudiments and Notation courses; per-exercise progress and
  watched-video state persist locally.

### The engine

- **Verovio → Pixi.js score pipeline**: SMuFL-compliant engraving from MEI,
  rasterised into textures and scrolled on a WebGL canvas for
  frame-accurate playhead tracking. Tone.js drives the transport,
  metronome, and instrument synthesis (piano samples download on first
  use).
- **Two game modes on every piece** — *Rhythm* (play along in time, scored
  with hit/miss windows) and *Practice* (playback pauses on each note group
  and waits for the correct notes — chords included).
- **Tempo control and seeking** — slow-motion drills to full speed, with
  per-song accuracy, combos and history persisted locally.
- **Bring your own scores** — load a single MEI file, or import a ZIP of
  MEI scores as a permanent on-device collection (browser OPFS,
  offline-capable, deletable). A one-beat count-in measure is injected at
  load time when missing, so scores need no preparation.
- **Optional score server** — a small self-hosted Node companion
  (`server/`, Express + built-in `node:sqlite`, no build step) that stores
  MEI collections by instrument and category; the song selector connects,
  browses, caches for offline, and uploads into new or existing categories.
- **PWA** — the web app installs and auto-updates; scores, stats and
  imports live on-device.

### The scale generator (piano)

- Technique exercises in all 24 keys, engraved on demand — no score files:
  pick a key on the **circle of fifths** (natural / harmonic / melodic for
  minors) and one of **eleven forms**: parallel and contrary motion, scales
  in thirds / sixths / tenths, scale triads, triad inversions, broken
  triads, tonic and dominant-seventh arpeggios, and cadences (I–IV–V7–I) —
  in quarters, eighths, sixteenths or triplets, over 1–4 octaves, with
  optional repeats.
- **Conservatory fingering** engraved on the staff (toggleable) and a live
  preview before starting. The exercise URL is its stable identity, so
  precision history accumulates per key/form like any piece.
- As a practice guide, the virtual keyboard **grays out keys foreign to the
  exercise's key** (they stay playable).

### ROLI hardware light guide

- With a ROLI Piano / LUMI Keys connected, expected notes also light up on
  the **physical keys** (per key, octave-accurate, chords included), by
  mirroring the guide as note-on/off to the device — established with a
  hardware probe (`src-tauri/examples/lumi_probe.rs`) after the
  reverse-engineered SysEx protocol turned out to only move the root pitch
  class. Scale exercises additionally paint the exercise's **key across the
  whole keyboard** (SysEx root + scale).
- The device wipes a guide light itself when you press and release that
  key, so the guide re-sends the note-on after release — repeated notes and
  common tones between chords light up again instead of staying dark.

### The desktop app (Tauri)

- The same trainer with **native MIDI** (midir: CoreMIDI / WinMM / ALSA) —
  no Web MIDI needed, so it runs where browsers can't, and hot-plugging
  devices just works. Full 3-byte messages stream to the trainer: velocity
  for piano/drums, breath CCs and channel pressure for saxo.
- **Distribution**: signed + notarized macOS universal dmg
  (`brew install --cask vibetuned/tap/midi-stroke`), Windows NSIS installer
  (`winget install Vibetuned.MidiStroke`), Debian package via a signed
  [apt repository](https://ms.vibetuned.com/desktop/), and an AppImage —
  all built by CI from a version tag and attached to the
  [GitHub release](https://github.com/vibetuned/midi-stroke/releases).

### Platform behaviours probed for this release

- **Linux/WebKitGTK form controls**: the `<select>` popup is drawn on the
  GTK side (tauri#11755) — white default background plus the app's
  inherited white text. Fixed app-wide with `appearance:none` +
  `color-scheme:dark` + explicit option colors and an SVG chevron.
- **Linux/WebKitGTK SVG filters**: `filter: invert(1)` is not applied to
  SVG `<g>` elements, which left the circle-of-fifths hub engraving black
  on black; the engraving is now recolored with plain CSS `fill`/`color`.
- **ALSA MIDI loopback**: midir gives every output connection a *readable*
  client port, so a connect-everything input bridge reads its own key-light
  stream back as key presses (practice mode advanced by itself). The
  desktop shell now skips its own ports everywhere
  (`src-tauri/examples/loopback_probe.rs` demonstrates the loop); verified
  against the real device that the ROLI itself does not echo.
