# Store listing — App Store and Google Play

> Drafts for the listings of the Android and iOS apps ([mobile.md](mobile.md)). Verovio's licence
> (LGPL-3.0) asks for visible attribution in the stores' metadata: the credit line below goes in
> both full descriptions, and the app carries the full notices (About & licences).

## Names

| | App Store | Google Play |
|---|---|---|
| Name | Midi Stroke (30 max) | Midi Stroke (30 max) |
| Subtitle / short description | Piano, drums & sax trainer (30 max) | Learn piano, drums and saxophone with your MIDI instrument, free. (80 max) |
| Category | Education (secondary: Music) | Education |
| Price | Free, no in-app purchases | Free, no in-app purchases, no ads |

## Full description

> Midi Stroke is a free music trainer for piano, drums and saxophone. Connect your MIDI
> instrument — a keyboard, an electronic drum kit or pads, a wind controller — by USB or
> Bluetooth, and play along with a score that scrolls under a cursor.
>
> • Rhythm mode scores your timing note by note; Practice mode waits for the right notes.
> • A count-in, a visual metronome riding the cursor, and results at the end of every piece:
>   your precision, your timing, where the mistakes were, and your progress session by session.
> • A library of studies, folk tunes and exercises; a scale and arpeggio generator; the 653
>   most common jazz licks of the great improvisers; 1,150 real drummers' grooves; theory
>   lessons; and rhythm games that need no instrument.
> • Bring your own scores (MEI): repeats, D.C. and D.S. are written out so the page reads
>   straight through.
>
> Midi Stroke is made in the open by Vibetuned, a non-profit for music and arts education. It is
> free software (GNU AGPL v3): the source is at github.com/vibetuned/midi-stroke.
>
> **Music notation is engraved by Verovio (verovio.org), © RISM Digital Center, used under the
> GNU LGPL v3.** Grooves from the Groove MIDI Dataset (Magenta, Google; CC BY 4.0); jazz patterns
> from the Weimar Jazz Database (The Jazzomat Research Project; ODbL); piano samples from the
> Salamander Grand Piano (Alexander Holm; CC BY 3.0).

**App Store keywords** and **Google Play tags**, with every question the two stores' forms ask:
[store-questions.md](store-questions.md).

**URLs**: support `https://ms.vibetuned.com/contact/` · marketing `https://ms.vibetuned.com/` ·
privacy policy `https://ms.vibetuned.com/privacy/` (`site/src/content/docs/privacy.md`).

## Release notes

**Google Play** — the release's *Release notes* box (Play Console → the release → *Release
notes*), 500 characters per language, between language tags, pasted as is. **App Store** —
*What's New in This Version*, on the version's page in App Store Connect, 4,000 characters.

### 1.2.0

Google Play:

```
<en-US>
Rhythm mode now judges your timing: a key counts within 170 ms of its note, a chord needs all its notes, and the results show how close each hit was. Scores will be lower than before. Practice can teach a piece in steps, loop the bars you missed and follow your tempo. New scores: Schumann's Album for the Young for piano, and Concone's 50 lessons for alto saxophone and for piano. The app opens MusicXML, moves your progress to another device, and two theory courses have a video for every topic.
</en-US>
```

App Store:

> - Rhythm mode now judges your timing: a key counts when it is struck within 170 ms of its note,
>   early or late, at any tempo. A chord needs all its notes, and a key struck twice for one note
>   is one too many. Scores will be lower than before; the bests already stored were set under
>   the old rules.
> - The results show how close each hit was, how many notes you held for their length, whether
>   you followed the score's dynamics and, on the saxophone, your breath through the piece.
> - Practice reacts to how you play: learn a piece in steps of a few bars, loop the bars where
>   the mistakes were, and let the tempo follow you.
> - New in the library: Schumann's Album for the Young for piano, and Concone's 50 lessons, each
>   as an alto saxophone part and as a piano part.
> - The saxophone shows almost twice as much music ahead of the cursor: the clef strip is
>   narrower and the notation is drawn smaller (⚙ → Notation size puts it back).
> - Open MusicXML scores on the piano and the saxophone, and take your progress to another
>   device as a file.
> - Two theory courses have a short video for every topic.
> - The app picks up where you left off: the mode, the hands and the piece last played.

### 1.1.1

Google Play:

```
<en-US>
The score now moves with the music as you hear it, smoothly, where it used to step a little ahead of the sound. In Practice the cursor no longer jumps to the next note before it plays, and the cursor is now a band as wide as a note, with the note to play inside it. After a piece played in Practice, the new Rhythm button plays it again from the start, in time: from learning the notes to playing them in tempo.
</en-US>
```

App Store:

> - The score moves with the music as you hear it, smoothly, where it used to step a little ahead
>   of the sound.
> - In Practice, the cursor no longer jumps to the next note before it plays.
> - The cursor is a band as wide as a note, with the note to play inside it.
> - After a piece played in Practice, the new Rhythm button plays it again from the start, in
>   time: from learning the notes to playing them in tempo.

### 1.1.0 — the first release

Google Play:

```
<en-US>
Midi Stroke on Android: train piano, drums and saxophone on your own MIDI instrument, by USB or Bluetooth. The score scrolls under a cursor, with a count-in and a visual metronome, and the results after every piece show your precision, your timing and your progress. Rhythm games that need no instrument, theory lessons, jazz licks and 1,150 real drummers' grooves. Free and open source.
</en-US>
```

The App Store asks for no *What's New* for an app's first version.

## Privacy answers

What the app does: everything stays on the device — statistics, settings, imported scores
(the webview's storage). No account, no analytics, no advertising, no tracking. It reaches the
network for the piano samples (`tonejs.github.io`), for the theory lessons' videos (YouTube's
privacy-enhanced embeds, `youtube-nocookie.com`, through `ms.vibetuned.com/app/yt.html`), and when
a link is opened. Bluetooth is used only to connect a MIDI instrument the user picks.

- **App Store privacy label**: Data Not Collected.
- **Google Play data safety**: no data collected, no data shared; *Data is encrypted in transit*
  (HTTPS).
- **Permissions**: Bluetooth / nearby devices (Android 12+), the location on Android 8–11 (a
  Bluetooth scan needs it there, `maxSdkVersion 30`), internet.

The privacy policy is the site's [Privacy page](../site/src/content/docs/privacy.md), published at
`https://ms.vibetuned.com/privacy/`.

## Screenshots

`npm run store:screenshots` (`scripts/store-screenshots.mjs`) makes them from the app itself, into
`store/screenshots/` (not kept in git): the instruments, the piano played, the results at the end
of a piece, a drum groove, the saxophone played — played by a stand-in MIDI keyboard, the results
those of the piece played twice.

| Folder | Size | For |
|---|---|---|
| `ios-iphone-6.9/` | 2868 × 1320 | App Store, iPhone 6.9″ (the smaller iPhones are scaled from it) |
| `ios-ipad-13/` | 2752 × 2064 | App Store, iPad 13″ |
| `android-phone/` | 1920 × 1080 | Google Play, phone |
| `android-tablet/` | 2560 × 1440 | Google Play, 7″ and 10″ tablets |
| `google-play/feature-graphic.png` | 1024 × 500 | Google Play's feature graphic |

The app icon comes with the builds (`src-tauri/icons/source/`).

## Content ratings

No violence, no user-generated content shared with others, no purchases, no chat. Expected:
App Store 4+, Google Play *Everyone* (IARC). See [mobile.md](mobile.md) on declaring children as
the target audience.
