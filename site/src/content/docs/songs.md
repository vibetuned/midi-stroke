---
title: Songs & importing
description: The bundled collections, offline caching, opening your own MEI and MusicXML scores, importing ZIP bundles as permanent collections, and the score server.
---

Every instrument ships with bundled collections (Czerny, Beyer, Hanon,
Schumann's *Album for the Young*, Concone's fifty lessons, machine drum
patterns, public-domain melodies…), and you can bring your own scores in
three ways — from a single file to a whole library.

Concone's lessons are in both libraries: the singer's line as an alto
saxophone part, and the accompaniment as a piano piece. The two have the same
bars, so a recording of one can be given to the other as its
[accompaniment](/instruments/saxo/#accompaniment).

## The song picker

Collections sit in the left rail; pieces on the right. Each piece row shows
your best recorded precision, and a 📥 chip to save it for **offline use**
(💾 = cached; click again to evict).

## Open a single score

**📁 Open a file** in the picker's footer opens one score straight from
disk. It plays like any bundled piece for the session, but isn't stored —
use a ZIP import for that. Its statistics are kept under the file's name, so
opening the same file another day adds to its history.

## Import a ZIP of scores

**📦 Import ZIP** takes a ZIP of scores and installs it as a new
collection named after the ZIP file — `My Songs.zip` becomes the collection
**My_Songs** under the current instrument. What you should know:

- **It's permanent and on-device.** The files are unpacked into the app's
  private storage (OPFS), so the collection survives restarts and works
  offline. It belongs to that app on that device — the desktop app and your
  browser each keep their own, and neither is synced anywhere.
- **Anything reasonable works**: nested folders inside the ZIP are
  flattened, files that are not scores and macOS metadata are ignored. A
  score that cannot be read is left out, and the picker says which and why.
- Imported collections show a 📦 marker in the rail and a 🗑 chip to delete
  them from the device.
- Importing a same-named ZIP again merges into the existing collection
  (same-named files are replaced) — handy for updating a set.
- Stats accumulate per piece exactly like bundled songs.

## MEI and MusicXML

The app plays **MEI**. On the piano and the saxophone it also takes
**MusicXML** — `.musicxml`, `.xml`, and compressed `.mxl`, as MuseScore,
Sibelius, Finale and Dorico export it — both for a single file and inside a
ZIP. It is converted as it comes in, by the same engraver that draws it, and
**what is kept is the MEI**: the MusicXML itself is not stored.

- **A score of several parts** gives one of them: the piano gets the part
  with two staves (else the first), the saxophone the first saxophone part
  (else the first). The picker says which part it kept.
- **A saxophone part is read as it is written.** MusicXML says how far a
  transposing instrument sounds from what is on the page; the saxophone app
  matches the written note, as its own scores are.
- **The drums take MEI only.** The drums app reads its own convention for
  which drum is which notehead on which line, and a MusicXML drum part does
  not follow it.

## Your MEI files need no special preparation

Earlier versions required every score to start with a special "measure zero"
(a one-beat rest used to place the clef, key and time signature and give a
count-in). **That's no longer needed**: if the first measure of an imported
score contains actual notes, the app injects the count-in measure
automatically at load time, for single files and ZIP imports alike. Scores
that already have a notes-free first measure keep it. If the first repeat of a
score goes back to the start, the app marks its first bar with a start-repeat
bar line, so a repeat never plays the count-in again.

Repeats are written out as a score loads, so the page reads straight through
and bars on the page are bars as played: repeat bar lines, and first and
second endings, each time through with its own ending.

The jumps too — **D.C.** and **D.S.**, with **Fine** and the **coda**. At the
D.C. or D.S. the piece goes back to the start or the segno and is played
through again without its repeats, each set of endings by its last one; it
stops at Fine, or leaves at *To Coda* for the coda. Written out, the jump is a
double bar, the D.C., D.S., Fine and segno are gone, and the coda sign stays
where the coda begins. A score that states its own playing order (as Verovio
writes one when it reads MusicXML) is played in that order. A score with more
than one D.C. or D.S., or a double segno or coda, keeps its marks as written.

Beyond that, any MEI that Verovio can render works. Ties, pickup measures, meter changes and
irregular bars are all handled by the synchronization engine.

## The score server (LAN)

For practicing from a shared library — say, a tablet at the piano and the
library on your desktop — the picker can connect to a small score server
(see `server/` in the repository). Once connected, the catalog and files
come from the server, and the footer gains an upload form to push MEI files
into server-side categories. Imported (📦) collections stay available while
connected; they're always local.

The field to connect is out of the way: it shows on a device that has
connected before, or when the app is opened with `?server` at the end of its
address (`…/app/?server`).

## Offline

The [desktop app](../desktop/) carries the app shell and the engraving engine
with it, so it starts with no network at all; only lesson videos and the piano
samples need to be fetched. In the browser the same holds through the PWA: the
shell, the engraving engine, the saxophone's licks and the games' sounds are
kept from the first visit, and so is every piece you have opened once — on the
piano, the saxophone and the drums, and the theory course's worksheets — or
cached (📥) or imported (📦). A piece you have never opened still needs the
network the first time.
