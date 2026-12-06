# Practice that reacts — steps, the bars missed, the tempo ramp

Three things the piano, saxophone and drums apps do with how a passage was just played. All three
work on a **loop**: a stretch of whole bars the transport plays round
([loopRange.ts](../src/utils/loopRange.ts), `playLoop` in the game context).

---

## 1. How a time through a loop is judged

Each time a loop comes round, [useGameLogic.ts](../src/hooks/useGameLogic.ts) reports how that time
through went (`reportLoopPass`, `loopPass` in the game context):

```ts
{ id, clean, notes, mistakes }
```

- **clean** — every note of the loop was played and no key was wrong.
- A time through that began part-way (a seek into the loop) says nothing about the whole of it and
  is not reported.
- In **Rhythm** the judge says when the loop has come round, on the clock the player is timed on
  ([judging.md](judging.md)). In **Practice** nothing is timed: the transport's own wrap is the
  moment, and clean means no wrong key came before any answer.

[usePracticeFlow.ts](../src/hooks/usePracticeFlow.ts), mounted once with the controls, acts on it.

---

## 2. Steps — [steps.ts](../src/utils/steps.ts)

**▤ Steps** in the controls cuts the piece into steps to learn one at a time: each loops until it
is played cleanly, then the music stops, the next step is put in its place and counted in. After
the last, the whole piece. **◀ ▶** move by hand; **✕** leaves. Piano and saxophone.

### Where a piece may be cut

A step is whole bars, and a cut never falls inside a phrase. A bar line may be cut at when nothing
is carried over it:

- no **slur or phrase mark** that starts before it and ends on or after it — a legato is played in
  one gesture, and starting in its middle teaches the wrong one;
- no **note held across it** — a tie, or a long note written over the line.

Slurs come from the score (`<slur>`, `<phrase>`, by note id or by beat) as `timemap.slurs`, each
from the tick its first note starts to the tick its last note starts; held notes from the timemap's
note ends, where ties are already merged.

### How long a step is

Steps aim at **four bars** and take between **two and eight** to land on a good line
(`STEP_BARS`). Among the lines that may be cut, one is preferred where a phrase has just ended:

| | |
|---|---|
| a long slur — a bar or more — ends on the last note before the line | most |
| a shorter slur ends there | |
| the music breathes: a rest before the line, or a long last note | a little |

Being far from four bars costs; leaving a scrap of under two bars at the end costs most. Where no
line within eight bars may be cut — one slur over ten bars — the step is as long as it has to be.

- A piece of **five bars or fewer** is one step, and Steps is not offered.
- A score with **no slurs at all** (finger exercises) is cut by its held notes alone, which mostly
  means every four bars.

`scoreSteps(timemap)` is computed in the game context (`steps`); `stepping` says the loop is one of
them.

### Starting again at a mistake

⚙ → **Start a step again at a mistake** (`stepsRestart`, off as it comes, remembered on the
device). On, a mistake does not wait for the end of the step: the music stops there, goes back to
the step's first bar and is counted in again. A mistake is whatever the header counts as wrong — a
wrong key, a key too late for its note, a note let go by; in Practice, a wrong key. Off, the step
plays on to its end and comes round, and only a time through with no mistake moves on. It applies
to steps only, not to bars chosen by hand.

Between two steps the music stops and is started again, and a player in full flow is still
playing: a key struck in that moment would start the music too (it stands at a loop's first bar).
Both go through `usePlayStart()` ([usePlayToggle.ts](../src/hooks/usePlayToggle.ts)), which starts
and never stops — the play button's toggle stops a count that is running, so two of those arriving
together would undo each other and leave the music standing.

---

## 3. The bars I missed

At the end of a piece, the results offer **⟲ Loop bars 10–11**: where the mistakes were thickest,
on a loop, started after the count-in (`mistakesRange`).

- Wrong keys and missed notes are counted per bar.
- Bars with mistakes that lie together are one group — a single clean bar between two does not
  part them. The group with the most mistakes is taken; the earlier one when two are level.
- Never more than eight bars: of a longer group, its thickest eight.
- The stretch is widened, by up to two bars each way, to lines that break no phrase (§2).
- Nothing is offered when there were no mistakes, or when the stretch would be the whole piece.

---

## 4. The tempo ramp

**↗** in the controls, while something loops in Rhythm (`tempoRamp`, remembered on the device). A
drum pattern loops by itself, so the ramp is there as soon as one is open.

It is for the passage slowed down to be learned: slow it, and playing it well brings it back.

| The last time through was | The tempo |
|---|---|
| **clean** | goes up 5, as far as the **goal** |
| **rough** — mistakes worth more than a quarter of its notes | comes down 5 |
| anything between | stays |

- **The goal is the fastest the piece has been set to** (`rampGoal` in the game context): the tempo
  it opened at — its own where the score states one, else the player's usual — until the player
  sets a faster one. Slowing down leaves the goal where it was, so there is somewhere to climb back
  to. To climb further, set the tempo there once, then bring it down.
- Hardly any of the bundled scores state a tempo (ten of the saxophone's folk tunes do), which is
  why the goal is not "the piece's own tempo".
- At the goal or above, a clean time through changes nothing.
- Up and down, it settles between what can be played cleanly and what cannot.
- Not while a recording accompanies the piece — it plays at its own tempo — and not while learning
  in steps, where a clean time through moves on instead.

`rampedTempo` holds the rule.

---

`npm run check:steps` covers the cuts, the steps on real scores with and without slurs, the bars to
go back to and the ramp.
