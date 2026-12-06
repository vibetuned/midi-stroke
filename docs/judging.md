# Judging — time, the judge, and what a session records

How the piano, saxophone and drums apps decide whether a key was right, in Rhythm mode: which
clock a key is timed on, the rules it is judged by, the device's delay, and what the results at the
end of a piece are made of. The rhythm games judge the same way with their own judge
([games.md](games.md)); the windows and the measured delay are shared.

Practice mode waits for the right notes and times nothing; By ear judges for itself
([learn-by-ear.md](learn-by-ear.md)).

---

## 1. Three clocks — [playClock.ts](../src/utils/playClock.ts)

The transport does not run on the time a player hears, and neither is the time a key is timed on.

| Clock | What it is | Used for |
|---|---|---|
| **scheduled** | `transport.ticks`: Tone schedules a look-ahead (0.1 s) in front of the sound. | Waking things up — the 50 ms poll that moves `playPosition`. Never for timing. |
| **heard** | `heardTicks()`: the tick sounding at the speakers now — the audio clock's present, less the output's delay where the browser reports it ([games/clock.ts](../src/games/clock.ts) `heardNow`). | The cursor, the scrolling page, the visual metronome's wave. |
| **played** | `playedTicks(perfMs)`: the tick heard when a key went down (`performance.now()` of the MIDI message), less the device's measured delay. | The judge, the end of a piece, the dots on the metronome's wave and in the results. |

`heardTicksPerSecond()` turns a stretch of time into ticks at the tempo of the moment.

### The device's delay — [games/latency.ts](../src/games/latency.ts)

Between a sound and the key played for it there is the output's delay — a wired speaker's is
small, a Bluetooth one's can be a fifth of a second and is often not reported to the browser — the
instrument's own, and a little of the player. It is measured once by playing along to eight clicks
([LatencyCalibration.tsx](../src/components/games/LatencyCalibration.tsx)): the median distance
from click to key is the delay, and it is taken off every key before it is judged.

- **Two numbers.** A MIDI key reaches the app sooner than a touch or the space bar, so a measure
  taken on MIDI keys alone is kept apart (`midi-stroke-latency-midi`) from the general one
  (`midi-stroke-games-latency`). The instruments read the MIDI one, `getLatency('midi')`, and fall
  back on the general one until it exists. Measured on MIDI keys first, it is the general one too.
- **Where.** ⚙ → *Timing* in each instrument (only the instrument's own keys are counted there),
  and the ⏱ chip in the games (anything may be tapped).
- **Bounds.** A stored value that is not a fraction of a second is ignored. A delay may be below
  zero: a player who anticipates the click.
- The value is read from storage once and kept (`forgetLatencyCache` after a change from outside).

`npm run check:engine` covers the store and the measure.

---

## 2. The judge — [rhythmJudge.ts](../src/utils/rhythmJudge.ts)

Pure: no transport, no React. [useGameLogic.ts](../src/hooks/useGameLogic.ts) builds one per score
(`judgeOnsets`: one onset per moment with a note on a staff in play, two notes of one pitch as one
key) and feeds it each key at the tick it was played.

| Rule | |
|---|---|
| **In time** | A key plays a note when struck within **170 ms** either side of the note's start (`HIT_WINDOW_SEC`, the games' `PRESS.ok`): the same stretch of time at every tempo, the same early as late. |
| **Which note** | A key goes to the note of its pitch nearest in time. Struck a second time for the same note — held and hit again, a pad that bounced — it is an extra key, and wrong. |
| **A chord** | counts once every one of its notes has been struck in time. Each key is a hit; the last one completes it (`completes`, the session's `scored`). |
| **Late** | A key for a note still sounding, after its window has closed, is wrong — once. The note is not also counted as missed. |
| **Missed** | A note nobody struck is missed when it ends, or when its window closes for a note shorter than the window. |
| **A loop** | A key struck just before the loop comes round plays the loop's first note for the next time through (`ahead`). |
| **The end** | When the piece ends, every note still open is settled: the last note, unplayed, is a missed note like any other. |

Drums are matched by where each voice is notated (`drumScorePosition`), through the pad map; a
controller note the map does not assign matches nothing. The saxophone's controller notes are
moved into the written octave first (`saxoInputTranspose`).

A strike's result also carries what the rest of the engine needs: where the note ends (`end`, to
time its release), the level the score asks for there (`want`), and whether it is written staccato
(`stacc`).

### Telling the judge the time

`syncJudge` runs on every key and on every poll, with `playedTicks()`. A tick that is not where the
last one leads — a seek, ↺, a loop coming round — is a jump: nothing behind it is counted as
missed. A loop coming round is told apart from a seek by how far the music can have moved since the
last tick; its last notes are settled before the judge starts again.

`npm run check:judge`.

---

## 3. A session — [sessionLog.ts](../src/utils/sessionLog.ts), [sessionResults.ts](../src/utils/sessionResults.ts)

Everything a session's record says is made from its **log** alone: every key judged, in order.

```ts
{ tick, kind: 'hit' | 'wrong' | 'miss', offset?, scored?, vel?, want? }
```

- `hit` — at the tick played; in rhythm, `offset` is the distance from the note's own tick (+ late);
  `scored` marks the hit that makes its note one of the notes right the first time.
- `wrong` — at the tick played. `miss` — at the note's tick.
- `vel` is the key's velocity; `want` the level the score asks for at that note. A practice
  answer is one hit for all its keys: `vel` is their mean, and for a chord `vels` each key's
  (`struck`). It is drawn (§4), and nothing is judged from it.
- Apart from those, each note let go (`logSessionRelease`): how far from its written end.
- And on the saxophone, the breath (`logSessionBreath`, [breath.ts](../src/utils/breath.ts)):
  `{ tick, level, fresh? }`, the level from that tick on. It is drawn, not judged (§4).

The counters in the header (`sessionStats`, [StatsContext.tsx](../src/context/StatsContext.tsx)) are
what is shown while playing; they are fed by the same call as the log (`count` in `useGameLogic`),
and nothing is computed from them.

### The end of a session — [useFinishSession.ts](../src/hooks/useFinishSession.ts)

A piece reaching its end, or a looping drum pattern coming round, ends a session **at an exact
place in the order things happen**: `settleSession()` asks the judge for the notes nobody played,
`finishSession()` sets the log aside and starts a new one, the header's counters start again, and
`songCompleted` tells [SessionResults](../src/components/SessionResults.tsx), which takes the
finished session (`takeFinishedSession`), makes its record and keeps it. A key that arrives next is
the next session's.

- **A piece ends when it has been heard to its end** — when the *played* clock reaches the last
  tick ([useMidiFile.ts](../src/hooks/useMidiFile.ts) `pieceEnded`), not when the transport does a
  look-ahead earlier. A key for the last note is still in time until then.
- **A drum pattern** of up to four bars loops on the transport's own loop
  ([GameContext.tsx](../src/context/GameContext.tsx) `playLoop`,
  [drumGrid.ts](../src/utils/drumGrid.ts) `drumLoopRange`), from its first bar to its end, so it
  comes round on the beat. In rhythm the judge says when a time through is over, on the played
  clock, with its last notes settled; a key struck ahead for the first beat is counted in the next
  one. In practice the transport's own wrap is the moment.

### The record

`summarizeSession` gives a `SessionRecord`; a song keeps its last fifty per mode.

| Field | From |
|---|---|
| `precision` | hits that are `scored`, out of the notes to play |
| `accuracy` | hits, out of hits, wrong keys and missed notes |
| `correct`, `wrongs`, `misses`, `maxCombo` | counted from the log (`countSession`) |
| `timing` | mean and spread of the hits' `offset`, in ms at the tempo of each hit |
| `grades` | each timed hit by the games' windows: **perfect** within 50 ms, **good** within 100, **ok** within 170 |
| `release` | piano and saxophone: the notes let go — how many were **held** for their length, and the mean distance from their ends. Held means let go no earlier than the games' window for a release (210 ms) and never more than half the note. Staccato notes are left out. |
| `dynamics` | where the score engraves dynamics: the changes of level the playing followed, out of those asked for (§4) |

`grades`, `release` and `dynamics` are shown and kept; they do not change precision or accuracy.

`npm run check:session`.

---

## 4. Dynamics — [dynamics.ts](../src/utils/dynamics.ts)

A keyboard, a pad and a player are each loud in their own way, so no velocity is compared with a
number. What is judged is the **contour**: where the score goes from one level to another, did the
playing go the same way?

- **What a score asks.** `<dynam>` markings (pp … ff, as velocities a step of about 16 apart; `fp`
  is soft from there on; an accent of one note — sf, sfz — sets no level), read into
  `timemap.dynamics` with the tick each takes effect. A marking under one staff speaks for all when
  only one staff ever carries them — a piano's *p* between the staves — and each staff keeps its
  own where both have them. A level on the note itself (`@vel`, as the drum grooves carry) comes
  first.
- **Did the playing follow?** The hits that carry both a velocity and a level, in the order
  played, fall into stretches of one level. At each change of at least most of a step, the playing
  followed when the median velocity of the stretch moved the same way by an amount that can be
  heard. A score that asks for no change is not judged.
- **In the results**, under the timing wave and on the same bars: a dot per key at its velocity,
  and a **line through the playing** (`velocityTrend`: the keys struck together as one moment, each
  point the mean of the moments within a beat either side), which rises through a crescendo and
  falls through a diminuendo where single notes jump about. Behind it, dashed, **what the score
  asks** (`askedContour`): flat from marking to marking, and under a hairpin a slope — towards the
  marking that follows it when that lies the way the hairpin goes, else one step — or a ring for a
  note's own level. Drawn only when the instrument sends velocities that vary. After Practice,
  which has no wave, the same strip is on bars of its own, numbered: each answer at the note it
  was waited for at, a chord's keys one over another (`keyVelocities`).
- **The saxophone's breath** ([breath.ts](../src/utils/breath.ts)) takes the place of the dots
  when the controller says how hard it is blown, in Rhythm under the wave and after Practice on
  bars of its own. A wind player's dynamics are in the air through a note, not in how its key
  went down.
  - *Kept* by [useBreathLog.ts](../src/hooks/useBreathLog.ts), mounted with the results, while a
    piece plays on the saxophone: every message (`subscribeMidiBreath`), at
    `playedTicks(arrival)` — the tick the judge puts keys at. The level is said once more as play
    starts, as it stops, and as the piece ends: a level held sends no message.
  - *Steps.* Each level stands until the next message. `breathLines` draws a point a pixel, the
    mean over it, so a held level is a flat line and a change a step.
  - *Practice.* The transport stands still at each note, so everything blown in a wait arrives
    at one tick; `addBreath` keeps the last: the level the music moved on at. A wait takes no
    room on the bars. (The transport runs a moment past the note before it is put back on it:
    a tick a little behind the last is the same line, and what was kept past it goes.)
  - *A new line* (`fresh`) where play starts, and where the music is not where the time since
    the last message could have taken it (`placeBreath`, as `syncJudge` reckons a jump): a seek,
    a loop coming round.
  - Not judged, not stored: `judgeDynamics` goes by velocities, and `SessionRecord` has no
    breath. A session keeps at most `BREATH_MAX` samples, the newest. The saxophone only — a
    keyboard's aftertouch and volume pedal are the same messages. Drawn when the level moved and
    kept being said (`hasBreath`: a stray message or a few is not a breath), up to the piece's
    end; else the velocities, as before.
- **Hairpins** (`<hairpin form="cres|dim">`, `timemap.hairpins`) are read and drawn; the judging
  still goes by the markings alone, so a crescendo that ends on no marking is seen, not counted.
  None of the bundled scores has one: they come with scores brought in.

Twelve of the bundled piano scores engrave dynamics, and the grooves carry a level on every note.
`npm run check:engine`; the breath, `npm run check:session`.

---

## 5. What the keyboard shows

The landing glow (`expectedNotes`) lights the keys to press from the polled position. It guides; it
judges nothing. A **pressed** key is coloured by what the judge said of that very press
(`verdicts`, by the note the controller sent): the accent when it played a note of the score in
time, red when it did not — so the key and the score always agree.
