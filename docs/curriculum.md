# The piano curriculum — a draft

[extras/curriculum.json](../extras/curriculum.json) is a path through the piano: twelve levels, the
first six made of what the app has, the last six of the standard repertoire beyond it.

**It is a draft, made without a teacher.** The first half is measured from the scores; the second
is placed by gradings found for each piece — some read from the publisher's or the board's own
pages, some from a third-party listing of syllabuses (§4 says which). What a teacher would
add — which piece suits which hand, what to hear for, when to move on — is not in it, and nobody
qualified has reviewed it.

**Nothing in the app reads it yet.** It is data, with a check that holds it to the library
(`npm run check:curriculum`). What it would take to make it a path in the app is in §6.

It replaces, as the working draft, the three files it grew from — `extras/cursus.json`,
`skills.json` and `theory.json` — which are left as they were.

---

## 1. How it is made

```bash
npm run build:curriculum     # measure every library piece, place it, write extras/curriculum.json
npm run check:curriculum     # everything in it resolves, follows its own rules, cites its sources
```

- [scripts/curriculum-lib.mjs](../scripts/curriculum-lib.mjs) — how a piece is measured, and the
  rule for each level.
- [scripts/build-curriculum.mjs](../scripts/build-curriculum.mjs) — what is proposed with each
  level, and the build.
- [extras/curriculum-repertoire.json](../extras/curriculum-repertoire.json) — the repertoire
  beyond the library, edited by hand, merged in as `beyond`.

Run the build after adding piano scores: the check fails while a piece of the collection is not
placed.

---

## 2. The library, measured

The levels are made of one collection, `piano/first_two_hand_exercises`: 168 short pieces by Czerny
(Op. 824, Op. 599), Beyer (Op. 101), Köhler, Gurlitt, Berens, Heller, Mathews and others, with a
dozen folk songs. Measuring them says what the collection is:

- **Every piece is in C major**, in 4/4 (126), 3/4 (33), 2/4 (7), 4/8 or 6/8 (one each).
- **Almost all of it is in the five-finger position**: in 139 of the 168 neither hand reaches
  past a fifth.
- Three pieces have sixteenth notes; four have a note outside the key; none states a tempo.
- 48 have slurs, 11 have dynamics.

So this is **one stage of learning the piano — the first — cut fine**. It is not six grades of an
examination board, and the curriculum says so in its own text.

The collection is numbered 001 to 169, and its numbering is roughly progressive — the pieces get
longer and busier — but not by any one measure: eighth notes, double notes and wider reaches come
and go along it. The levels below are made from the measures, not from the numbering.

### What is measured

From the score as the app plays it (repeats written out, ties held), by `measure()`:

| Measure | |
|---|---|
| `together` | the share of the piece's moments where both hands strike at once |
| `spanRight`, `spanLeft` | each hand's reach, lowest note to highest, in semitones — 7 is a fifth |
| `atOnce` | the most notes one hand strikes at once |
| `eighths`, `sixteenths` | the share of steps from one moment to the next that short or shorter |
| `bars`, `notes`, `density` | its length, its notes, and how many moments a quarter note |
| `meter`, `slurs`, `dynamics` | as engraved |

### The six levels

A piece is on the **highest level whose rule it meets**, so each level asks everything the ones
before it did, and one thing more.

| | Level | The rule | Pieces |
|---|---|---|---|
| 1 | **Hand to hand** | the rest: one note at a time, the hands seldom together | 38 |
| 2 | **Hands together** | both hands strike together in more than a third of the piece | 70 |
| 3 | **Eighth notes** | any step an eighth note or shorter | 14 |
| 4 | **Two notes in one hand** | a hand strikes two or more notes at once | 16 |
| 5 | **Beyond five fingers** | a hand reaches past a fifth | 16 |
| 6 | **All of it at once** | sixteenths — or sixteen bars or more that leave the position *and* play eighths or double notes | 14 |

Within a level the pieces are in order of how much there is to play, fewest notes first.

**The order of the levels is a judgement**, and the weakest part of this half: that taking turns
comes before playing together, and speed before double notes, is how the rules are written, not
something the scores say. Level 2 is large because it is the collection's heart: most of these
pieces are a tune over a held or moving left hand.

---

## 3. What is proposed with each level

Under `proposed` in each level: a suggestion, not a measurement. Every item is something the app
has, by the name it is opened with, and the check fails if one is not.

| Level | ♩ | Technique | Theory | Games |
|---|---|---|---|---|
| 1 | 60 | Kunz canons 1–2 | Notation 1: seeing music, time · Rudiments 1: time | Rhythm lessons *Hold on*, *One beat each*, *The long one* · Slingshot |
| 2 | 66 | Kunz canons 3–7 · C major, parallel and contrary, one octave | Notation 1: half steps and spelling · Rudiments 1: major scales | *Waltz* · Conductor · Rhythm echo |
| 3 | 72 | C, G and F major in eighths | Notation 1: scales and keys | *Twice as fast* |
| 4 | 76 | Broken triads in C · the cadence I–IV–V7–I in C, G and F | Intervals (both courses) · Rudiments 1: chords · Notation 1: chords and cadences | *The dot* |
| 5 | 84 | C, G, D and F major over two octaves · A harmonic minor · the C major arpeggio · Hanon 1–5 | Rudiments 1: minor scales · Notation 1: signs and expression | |
| 6 | 92 | C major in sixteenths · A, E and D harmonic minor · the dominant seventh of C · Hanon 6–20 | Notation 1: ornaments · Rudiments 1: sound and ear · Elementary 1: ear training intervals, primary triads | |

- **Tempo** is quarter notes a minute to reach before moving on. None of the pieces states one, so
  these are a ladder, not the pieces' own.
- **To pass**: in Rhythm, both hands, at the level's tempo, five pieces at 90% precision or
  better — from level 2 on, with four notes in five held for their length. Both are things the
  results already report ([judging.md](judging.md)).
- The **Kunz canons** in the library are two voices within a third, in half notes: they belong at
  the very start, and the levels put them there.
- **Hanon** moves the hand through two octaves in sixteenths, so it comes at levels 5 and 6, played
  slowly.
- The 50 jazz licks in the piano library are not placed.

---

## 4. Beyond the library

Levels 7 to 12 are the repertoire of the earlier draft, **looked up on 25 November 2026**: for
each of its 60 pieces, who wrote it, its catalogue number, and the gradings found for it in print,
each with the page it was read on. None of it is in the app's library.

Three gradings are used, where a piece has them — and they are not equally well founded:

- **RCM** (45 pieces) — the Royal Conservatory of Music's piano syllabus, 2022 edition
  (Preparatory, Levels 1 to 10, ARCT), read from the syllabus itself.
- **Henle** (38 pieces) — G. Henle Verlag's level of difficulty, 1 to 9, read from the piece's own
  page on henle.de.
- **ABRSM** (32 pieces) — the grade a syllabus has set it at. **None was read from ABRSM's own
  site**: eighteen come from pianosyllabus.com, a third-party index of syllabuses, and fourteen
  from other pages that list a named syllabus's pieces (a music shop's, a lesson site's), with its
  years. One grade found only on a teacher's blog is kept as a note and not used.

A piece is placed by its RCM level when it has one (45 of the 51); failing that by its ABRSM grade
(3); failing that by its Henle level (3). **The bands that turn a grading into a level are a
proposal**; the gradings are their sources'.

**How far it was checked.** The research was done by an assistant reading the pages and giving
each one's address; the addresses are in the file, piece by piece (`sources`). Of the 51, two were
read again independently — Henle's levels for *Für Elise* and K. 545 — and agreed. The rest stand
on the first reading: before any of this is relied on, a piece's sources are there to be opened.

| Level | | RCM | ABRSM | Henle | Pieces |
|---|---|---|---|---|---|
| 7 | First pieces | Preparatory to Level 2 | Grade 1 | 1 | 5 |
| 8 | Minuets and first sonatinas | Levels 3 and 4 | Grades 2 and 3 | 2 | 12 |
| 9 | Sonatinas and character pieces | Levels 5 and 6 | Grades 4 and 5 | 3 | 6 |
| 10 | Inventions and the first Romantic pieces | Levels 7 and 8 | Grades 6 and 7 | 4 | 12 |
| 11 | Sonatas, nocturnes, a prelude and fugue | Levels 9 and 10 | Grade 8 | 5 and 6 | 11 |
| 12 | Diploma repertoire | ARCT | ARSM, LRSM | 7 to 9 | 5 |

**The three do not agree piece by piece**, so each piece shows all that were found. *Für Elise* is
Henle 3 and RCM Level 7; the two Petzold minuets are Henle 1 and RCM Level 3; Mozart's K. 545 is
Henle 5, RCM Level 8 for its first movement, ABRSM Grade 6 for its first and third. Placing by one
board first makes the levels consistent with that board, not right.

**There is a gap between level 6 and level 7.** The library ends in the five-finger position in C
major; level 7's first pieces already move about the keyboard in other keys. The app has scale
exercises in every key for the gap, and no pieces.

### What changed from the draft

Each piece keeps where it stood (`inTheDraft`) and what was corrected (`correction`).

- **The Minuet in G, BWV Anh. 114, is by Christian Petzold**, as its G minor companion is. The
  **Musette in D**, BWV Anh. 126, from the same notebook, is anonymous.
- **Attwood's Sonatina No. 1 is in G major**; the one in C is No. 2.
- **Ellmenreich** is the spelling; the Spinning Song is Op. 14 No. 4.
- The **Sonatina in F** is only attributed to Beethoven (Anh. 5 No. 2). His **Écossaise in G**,
  WoO 23, survives only in Czerny's piano arrangement.
- Opus and catalogue numbers added throughout: Schumann Op. 68 Nos. 5 and 8, Burgmüller Op. 100
  Nos. 1 and 2, Chopin Op. 28 Nos. 4, 6 and 15, Field's Nocturne No. 5 (H 37), the second
  Venetian Boat Song as Op. 30 No. 6, and the rest.
- **Moved furthest by the gradings**: Mozart's Minuet K. 2 (the draft's level 5 — Henle 1, RCM
  Level 1), Burgmüller's *L'Arabesque* (level 6 — RCM Level 3), Scarlatti's K. 32 (level 8 — RCM
  Level 4), *Für Elise* (level 9 — RCM Level 7), and the Petzold minuets, which the draft put first
  of all and RCM puts beside Clementi's first sonatina.

### Left out

Nine of the sixty, listed in the file under `leftOut` with why:

- **No published grading found**: Reinagle's *Promenade*; Gurlitt's *The Rocking Horse* (not
  Op. 101 No. 11, which is a waltz — two sources give Op. 228); Kabalevsky's *A Little Joke*;
  Czerny's Op. 636 No. 1; Ellmenreich's *Spinning Song*; the third movement of the *Moonlight*
  sonata on its own.
- **Could not be found at all**: Reinagle's "Minuet, Op. 2 No. 4".
- **The title does not name one piece**: Türk's "Carefree" (two candidates, at different levels);
  Mendelssohn's "Romanze".

### Copyright

A title and a grading are facts and can be listed. A score is another matter, for the day any of
this is added to the library:

- **Kabalevsky** died in 1987: his *Toccatina* is in copyright everywhere, and is marked
  `inCopyright`.
- Everyone else placed here died before 1956, so their works are in the public domain where
  copyright lasts for the author's life and seventy years. **An edition can still be in
  copyright**: the notes are free, a publisher's engraving and fingering are not.

### Mikrokosmos

The draft named twenty numbers of Bartók's *Mikrokosmos* as drills. They are not in the
curriculum, for two reasons.

**It is still in copyright in the United States** — until 1 January 2036 by IMSLP's page for the
work, which fits its first publication in 1940; it is in the public domain in countries of life
plus seventy years (Bartók died in 1945).

**Four of the twenty numbers do not match their titles:**

| The draft | In the work |
|---|---|
| No. 12 "Parallel Motion" | No. 12 is *Reflection*; *Parallel Motion* is No. 11 |
| No. 82 "Staccato and Legato" | No. 82 is *Scherzo*; *Staccato and Legato* is No. 38, and again No. 123 |
| No. 146 "Six Dances in Bulgarian Rhythm No. 1" | No. 146 is *Ostinato*; the six dances are Nos. 148 to 153, the first No. 148 |
| No. 150 "…No. 5" | No. 150 is the third dance; the fifth is No. 152 |

The other sixteen match (No. 64 is *Line against Point* in some editions, *Line and Point* in
Henle's; No. 128 *Stamping Dance* or *Peasant Dance*).

---

## 5. What it does not cover

- **Saxophone and drums.** The earlier draft was a piano roadmap, and so is this.
- **Skills and ornaments, and a parallel theory syllabus** — the earlier drafts' `skills.json` and
  `theory.json`. The theory proposed here is what the app's courses teach, in the order they teach
  it; the rest of those drafts was not looked up and is not carried over.
- **Anything a teacher hears.** Precision at a tempo is what the app can measure.

---

## 6. Making it a path

Deferred, with the reason it was: a path needs to know what comes next for *this* player, and that
information has to come from somewhere. With this file it could come from three places the app
already has:

1. **The level of each piece** — in the file, by the song's own key (`song`), which is the key the
   statistics are kept under.
2. **What the player has done** — the statistics' sessions, which carry the precision, the tempo
   and the held notes the pass mark is written in.
3. **The pass mark** — five pieces of a level at 90% at its tempo.

So "what next" is computable: the first level whose mark is not met, and in it the pieces not yet
played at the mark, least to play first. The file would have to move from `extras/` to `public/`,
and the song picker would be where it shows. None of that is built.
