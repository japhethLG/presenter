# How the listener decides what goes on the screen

As of 0.21.1. The details are in [architecture.md](architecture.md), under
"Listening for verses".
Whether a model could do better, and whether the listener could move a
presentation's slides, is measured in
[listener-research.md](listener-research.md).

The preacher's words take two paths:
- **Hearing** turns them into suggestions, and **autopilot** decides whether
  to show each one.
- **Following** matches the same words against the passage already up and
  moves the slide as each verse is read. It doesn't wait for a suggestion.

The screen feeds back into both paths. The passage on it is what "verse
twelve" alone refers to, and it is the passage that gets followed.

## The whole path

```mermaid
flowchart LR
  subgraph frame["Listening frame (page)"]
    mic["Microphone<br/>sound, 0.1 s at a time"]
    cut["Cutter<br/>Omnilingual: a piece cut at each pause,<br/>read early every 1.5 s<br/>Streaming: every 0.1 s"]
    mic -->|sound| cut
  end
  subgraph companion["Presenter Companion"]
    model["Speech model, native ONNX Runtime<br/>Omnilingual: a piece's text<br/>Nemotron, Light: words as said"]
  end
  subgraph operator["Operator window"]
    hearing["Hearing<br/>quotes, references<br/>(one per model with Together)"]
    strip["Heard strip<br/>with Together chosen: one chip,<br/>the first model to suggest it"]
    pilot["Autopilot<br/>waits, holds, then shows"]
    follow["Following<br/>which verse is being read"]
  end
  screen[("Output or Preview")]
  cut -->|sound| model
  model -->|text, as it grows| hearing
  model ==>|every reading's words| follow
  hearing -->|suggestions| strip
  strip -->|new chip| pilot
  pilot -->|shows| screen
  pilot -->|a verse of it said: to its slide| follow
  follow ==>|next slide, or the passage extended to it| screen
  screen -.->|the passage up: what “verse twelve” alone refers to| hearing
  screen -.->|the passage up is the one followed| follow
```

Sound is relayed through the operator window, which holds the one connection
to Presenter Companion per model. The thick arrows are the path that doesn't
wait for a suggestion: a verse being read moves the slide within a second or
two of starting.

## Hearing: words to suggestions

```mermaid
flowchart LR
  words["Words heard<br/>“…what he says in verse twelve<br/>of chapter two…”"]
  joined["Joined with the piece before<br/>if it ended under 30 s ago<br/>(a reference cut in two)"]
  quote["Quote finder<br/>runs of 3 words against every verse of every Bible;<br/>common runs skipped<br/>“having your conversation honest” → 1 Peter 2:12"]
  parser["Reference parser<br/>book, chapter and verse as said,<br/>misheard numbers too (“5ive”, “2w”)<br/>“verse eleven” · “verses 17” · “verse 12 of chapter 2”"]
  context["Passage being read<br/>the one up; else one named, for 20 min"]
  repeat["Repeat filter<br/>the same one held 30 s,<br/>and 2 min while it's still the latest"]
  out["Suggestions<br/>reference · verse · quote · chapter,<br/>in the order said"]
  words --> joined
  joined --> quote
  joined --> parser
  context -->|a verse said alone is of it| parser
  quote --> repeat
  parser --> repeat
  repeat --> out
```

- With Together chosen, each of the two models has its own Hearing, so a piece joins only with that model's
  pieces.
- A reference said, or a quote while nothing is up, sets the passage being
  read. A quote alone never replaces the passage on the screen.
- Early readings repeat what's said while the piece grows. The repeat filter
  keeps those repeats from becoming new suggestions.

## Autopilot: show it, or not

```mermaid
flowchart LR
  s(["New suggestion"]) --> kind{"Kind?"}
  kind -->|chapter, or a quote with Quotes off| no1["Not shown"]
  kind -->|reference or verse said; a quote with Quotes on| inside{"In the passage<br/>being followed?"}
  inside -->|yes| go["A verse said: to its slide at once<br/>A quote: left to Following"]
  inside -->|no| wait["Wait 0.5 s"]
  wait -->|a newer one heard| replaced["Replaced: the newer one waits instead"]
  wait --> up{"Already up?"}
  up -->|yes| drop1["Dropped"]
  up -->|no| other{"Song, slides or media<br/>on the output?"}
  other -->|yes| drop2["Dropped, unless Interrupt is on"]
  other -->|no| hold{"Verse up<br/>under 10 s?"}
  hold -->|yes| held["Waits out the hold<br/>(correcting its own within 8 s: at once)"]
  held --> shown
  hold -->|no| shown(["Shown on the output, or Preview"])
```

- Only the newest suggestion waits.
- The 8-second correction is for a reference fixed mid-sentence ("Proverbs
  twenty… twenty-eight, verse fourteen"). The fuller reference replaces
  autopilot's own hasty one without waiting out the hold.
- With Preview chosen instead of the output, there is no hold, and nothing is
  interrupted.

## Following: verse by verse, and reading on

```mermaid
flowchart LR
  subgraph up["The passage up (its slides)"]
    v1["1 Peter 3:8"] -->|its words, or ahead: 3:8's last words| v2["3:9"]
    v2 -->|its words, or ahead: 3:9's last words| v3["3:10<br/>last slide"]
  end
  subgraph next["The chapter's next 3 verses"]
    a1["3:11"] -->|its words only| a2["3:12"]
    a2 -->|its words only| a3["3:13"]
  end
  v3 ==>|its words only, never ahead| a1
  next -.- extend["Read on: the passage goes up again to that verse,<br/>“1 Peter 3:8-11”, on its last slide"]
```

- **Its words:** three words in a row, or two long ones, found in the next
  verse and in neither the verse being read nor the one before it.
  - Words one letter off still count.
  - Every Bible in the library is checked.
- **Ahead:** hearing a verse's last words moves on to the next one, but only
  inside the passage up. Past its end the preaching usually starts, so only
  the next verse's own words move it there.
- **A pause:** after 20 s with nothing of the verse being read heard,
  following stops. Only that verse heard again starts it up.
- **A verse number said** goes straight to its slide, backwards too.

## The numbers it runs on

| Rule | Value | Why | Where |
| - | - | - | - |
| A piece ends at a pause | 0.4 s; 4–12 s long | Omnilingual reads whole pieces; short pauses split the sermon into sentences | `speech.ts` |
| Early reading of the piece going on | every 1.5 s | a reference is found while it's being said, not at the next pause | `worker.ts` |
| A streaming sentence ends | 0.6 s quiet, 15 s, or `<EOU>` | the model keeps hearing across it; only its words start over | `transducer.ts` |
| Pieces joined | ≤ 30 s apart | "John chapter" … "three sixteen" across a cut | `hearing.ts` |
| A named passage counts for "verse N" | 20 min | a chapter named, its verse said much later | `hearing.ts` |
| Same suggestion held back | 30 s; 2 min while latest | no repeats from early readings or two models, but a verse comes back once another went up | `hearing.ts` |
| Together: both models suggest the same | first within 30 s | one chip: the faster model's | `useListening.ts` |
| Autopilot waits | 0.5 s | a fuller reference said right after replaces a hasty one | `autopilot.ts` |
| Hold on the output | 10 s | the church gets to read the verse | `autopilot.ts` |
| Own correction | 8 s | autopilot's own mistake is fixed at once | `autopilot.ts` |
| Following's words | 3 words, or 2 of 10+ letters | short runs ("and of the") match everywhere | `following.ts` |
| Following pauses | 20 s unheard | the sermon went on; a phrase in passing mustn't move the slide | `following.ts` |
| Reading on past the passage | next 3 verses, same chapter | preachers read on without naming verses | `scripture.ts` (`versesAfter`) |

To see these rules at work on a recorded sermon:
`node tools/dev/listen.mjs <recording> --stream --model <id> --bible <bible.xml> --autopilot`.
Add `--save <file.jsonl>` to keep what the model heard. `--events <file.jsonl>`
replays it with the current rules, without running the model.
