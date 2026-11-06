# Research: presentations by voice, and a model for the listener's logic

2026-11-06. Two questions about the listener ([listener.md](listener.md)):

1. Can it also move a presentation's slides, and would that be accurate?
2. Could a model, cheaply trained or used as is, replace the logic that
   turns heard words into what goes on the screen?

## The short answers

- **Presentations: yes, in two steps.**
  - **Voice commands** ("next slide", "previous slide") are cheap and safe if
    they need the whole phrase.
  - **Following the slides' words as the preacher says them** works as well as
    verse following for slides that are read out (scripture, lyrics, notes).
    For bullet-point slides it is unmeasured: we need one recorded sermon with
    its deck.
  - Moving the slides themselves is already solved: Next steps a presentation's
    clicks.
- **A model for the logic: not for the screen.**
  - On the same words, the current rules beat both a cloud model and a local
    one, in accuracy and in speed.
  - A model is good at what the rules leave out: verses quoted or alluded to in
    passing. That suits a side list or the sermon's notes, not the screen.
  - Training a small tagger is cheap, but the errors it would fix don't show up
    in the English data. Cebuano is the open question.

## How it was measured

```mermaid
flowchart LR
  rec["Recorded sermon<br/>(50 min, English)"] --> asr["Nemotron, as the app runs it<br/>(tools/dev/listen.mjs --stream --save)"]
  asr --> heard[("What it heard:<br/>851 finished pieces,<br/>every early reading")]
  heard --> rules["The app's rules<br/>(--events: Hearing, autopilot)"]
  heard --> cloud["Claude Haiku 5.5<br/>(claude -p, batched)"]
  heard --> local["Qwen2.5-1.5B int4<br/>(ONNX Runtime GenAI, CPU)"]
  rules --> score{{"Scored against the answer key<br/>found if suggested 45 s before to 90 s after"}}
  cloud --> score
  local --> score
```

- **Data.**
  - One English sermon of 50 minutes, with its answer key: every reference it
    makes, when, how (in full, in part, read, quoted, alluded to) and whether
    it belongs on the screen. There are 23 to show and 22 in passing.
  - Two readings with a verse-by-verse key, for following.
  - Everything stays in `.cache/eval` (sermons, transcripts and keys are never
    in git), with the experiment's scripts in `.cache/eval/research`.
- **Same words for everyone.** Nemotron (560 ms) heard the sermon once, as the
  app does. The rules and both models got exactly those words, so only the
  logic differs.
- **The models got a fair chance.** Each got the pieces in order, the pieces
  before as context, the passage on the screen, written instructions and
  worked examples. The cloud model saw only the current piece and the ones
  before it, as if live.
- **Caveats.**
  - The key was written by Claude Opus from Gemini's transcript, which favours
    a Claude model.
  - Where the key and a model disagreed, the disagreements were checked by
    hand. The key missed a verse read again, so one of the cloud model's three
    "wrong" verses was right.
  - It is one English sermon. Cebuano wasn't measured: its speech model isn't
    on this computer.

## A model for the logic

### Results

| | The rules (today) | Claude Haiku 5.5 (cloud) | Qwen2.5-1.5B (local) |
| - | - | - | - |
| Verses to show, put up | **22 of 23** | 18 of 23 | 8 of 23 |
| Wrong verses put up | **0** | 3 (1 by hand) | 523 |
| From the reference's start to the suggestion (median) | **4.4 s** | 6.5 s (+1 s per call assumed) | 8.3 s |
| On the screen before the speaker was done | 10 of 10 timed | — | — |
| Verses in passing noticed (quoted, alluded to) | 3 of 22 | **25 of the key's, and 20 more** | — |
| Works offline | yes | no | yes |
| Cost | — | about $0.02 a sermon | 948 MB download, 2.1 GB RAM, ~5 CPU cores |

- **The rules are faster** because they read each piece early, while it is
  still being said, every 1.5 s or 0.1 s. A model asked once per finished
  piece waits for the speaker to pause. Asking it on every early reading
  would multiply the calls ten times or more.
- **The cloud model found the same verses** (22 of 23 when what it chose to
  show is ignored). It decided differently about showing: it called two
  verses "quoted in passing" that the key wants on the screen.
- **The local model can't do the job.**
  - It took 2.9 s per piece (90% within 3.2 s) on an M4. A church's Windows
    laptop will be slower.
  - It repeated the passage on the screen for most later pieces.
  - It misread references that weren't spoken plainly, giving chapter 2 verse
    5 for "chapter two verse five two" (2:52).
- **Verse following** (which verse of the passage is being read) was measured
  on the two readings, with Nemotron and Omnilingual 1B. Every verse was on the
  screen between 1.8 s before it began and 0.7 s after, and none came out of
  order. A model that takes 1–3 s per call can't improve on that.

### What the errors say

The baseline missed one verse in 50 minutes: a verse quoted with no reference,
which autopilot leaves alone unless Quotes is on. It put up nothing wrong.
None of its errors were misheard book names or numbers, references that
needed context, or the repeat filter. Those are the ones a model or tagger
would fix, so on this English data there is nothing for training to fix.

### What a model costs

From the desk research ([sources](#sources)):

- **Cloud.** 400 calls a sermon cost about $0.01–$0.03 on Haiku 5.5, gpt-5-nano
  or gpt-6-luna, and up to $0.28 on Gemini 3.8 Flash from 2027. The money is
  negligible. What rules the cloud out for the screen is about a second per
  call and depending on the church's internet.
- **Local.** Qwen3 0.6B/1.7B is the one small model that is Apache-licensed,
  ships in ONNX Runtime GenAI's format, and lists Cebuano and Tagalog. Its
  answers would still take about a second each on a laptop CPU. Gemma 3 1B is
  effectively English-only, and Phi-4-mini (3.8B) is about 4 tokens a second
  on a laptop CPU.
- **Training.**
  - A token tagger: a small multilingual encoder (Multilingual-MiniLM,
    mmBERT-small) labels book, chapter and verse in noisy text. It trains on
    synthetic sentences with simulated mishearings in minutes to an hour on one
    GPU, and runs in milliseconds. It would feed the parser we have, not
    replace it.
  - LoRA on a 0.5–1.5B model: an hour or so on a free Colab GPU. It keeps the
    per-call latency above.
- **What others ship.** Church tools that detect verses from live speech
  (Pewbeam, Rhema, SmartVerses) use rules plus embedding search, not a
  generative model, for what goes on the screen. Their guards against a wrong
  verse are ours: hold back when unsure, a minimum time on the screen, or an
  operator's approval.

### Where a model would help

```mermaid
flowchart LR
  words["Words heard"] --> rules["The rules<br/>(Hearing, autopilot, Following)"]
  rules ==>|verses, within seconds| screen[("Output")]
  words -.-> model["A model, off the critical path<br/>(cloud when online, or later a small local one)"]
  model -.->|quoted, alluded to| side["“Mentioned in passing” list<br/>for the operator, and the sermon's notes"]
```

- **An "in passing" list.** It would hold the verses quoted or alluded to,
  which the rules don't look for. The operator picks one if the church wants
  it up. It isn't time-critical, so the cloud's second doesn't matter and it
  can be off without internet.
- **Cebuano and Tagalog.** Speech models mishear more there, and preachers mix
  languages. This is where a tagger might earn its place, but it needs
  measuring first (below).

## Presentations by the listener

What there is to build on:
- A PowerPoint import keeps each slide's text (`PresentationSlide.texts`).
  Speaker notes aren't imported yet; that is a small addition to
  `core/pptx.ts` (`ppt/notesSlides`).
- Following (`core/following.ts`) already takes any list of texts
  (`new Following(verses: string[][])`). A slide's text and notes can be one
  more such list.
- Next already steps a presentation's clicks when the output plays it, and
  the remote and autopilot can both send it.

```mermaid
flowchart LR
  heard["Words heard"] --> cmd{"“next slide”,<br/>“previous slide”…<br/>while a presentation is live"}
  cmd -->|said| step["Next or Previous<br/>(its clicks when the output plays it)"]
  heard --> follow["Following the slides' text and notes<br/>(one more list of texts for core's Following)"]
  follow -->|a slide's own words heard| move["To that slide"]
  step --> screen[("Output")]
  move --> screen
```

### Voice commands

- **Accidental triggers.** In the two sermons (8,668 and 5,143 words, neither
  using slides):
  - "next slide" was said 0 times;
  - a bare "next" 3 and 5 times, "back to" 3 and 2, "go to" 3, "previous" 1.

  Commands therefore need a whole phrase ("next slide", "previous slide",
  "go back a slide"), never a bare word. Preachers who use slides already say
  "next slide, please" to the operator, so the phrase is natural.
- **Guards.**
  - Only while a presentation is live.
  - One step per phrase.
  - A short cooldown.
  - The step shown in the Heard strip, so the operator sees why it moved.
  - A setting, off by default.
- **Speed.** Nemotron's words arrive within about a second, so a step lands
  about a second after the phrase.

### Following the slides' words

- **Slides that get read out** (scripture, lyrics, a quotation, notes read
  word for word) should behave like verse following, which put every verse up
  between 1.8 s early and 0.7 s late.
- **Bullet-point slides are the unknown.**
  - The preacher says the point in other words, and the slide's few words may
    never be said in a row.
  - Following needs three words in a row, or two long ones, so it would wait
    rather than move wrongly.
  - Speaker notes, where a deck has them, are much closer to what's said.
- **This can't be measured honestly without a real deck.** A deck written
  from the transcript would match it by construction. One recorded sermon with
  the deck it used would settle it, scored the way verse following is.

## What to do next

1. **Keep the rules for the screen.** No model replaces them: they are more
   accurate, faster and work offline.
2. **Voice commands for presentations.** They are small, measurable and
   guarded as above. Then import speaker notes and follow slides' text and
   notes, behind a setting.
3. **One recorded sermon with its deck** to measure following on real slides.
4. **The Cebuano sermon** (its key exists) with Omnilingual 1B, scored the same
   way. If misheard references dominate its errors, pilot the tagger.
5. **An "in passing" list** by a cloud model, if the church wants quotes and
   allusions offered. Off without internet, about two cents a sermon.

To run the comparison again:

```sh
node tools/dev/listen.mjs <sermon> --stream --model nemotron-en --bible <kjv.xml> \
  --save heard.jsonl --key <key.json> --autopilot   # the rules, and what was heard
node .cache/eval/research/run_cloud.mjs heard.jsonl cloud.jsonl claude-haiku-5-5
node .cache/eval/research/score.mjs cloud.jsonl <key.json> --latency 1
```

## Sources

The desk research was done on 2026-11-06. Vendors' claims are their own; none
was tested here.

- **Products:**
  - [Pewbeam](https://pewbeam.pages.dev/docs)
  - [SmartVerses](https://faith.tools/app/smartverses)
  - [Rhema](https://github.com/openbezal/rhema)
  - [PromptSmart VoiceTrack](https://www.promptsmart.com/how-it-works.html)
  - [Microsoft Research, self-managing PowerPoint](https://www.microsoft.com/en-us/research/project/self-managing-powerpoint-presentation/)
- **Runtime and models:**
  - [onnxruntime-genai releases](https://github.com/microsoft/onnxruntime-genai/releases)
  - [Qwen3](https://qwenlm.github.io/blog/qwen3/)
  - [Phi-4-mini ONNX](https://huggingface.co/microsoft/Phi-4-mini-instruct-onnx)
  - [Gemma 3 1B](https://docs.api.nvidia.com/nim/reference/google-gemma-3-1b-it)
  - [Multilingual-MiniLM](https://huggingface.co/microsoft/Multilingual-MiniLM-L12-H384)
  - [mmBERT-small](https://huggingface.co/jhu-clsp/mmBERT-small)
- **Entity recognition on speech transcripts:**
  - [ACL 2023](https://aclanthology.org/2023.acl-long.98)
  - [ACL 2024 Findings](https://aclanthology.org/2024.findings-acl.111)
  - [NAACL 2025](https://aclanthology.org/2025.naacl-industry.59)
- **Prices:**
  - [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing)
  - [Google](https://aistudio.google.com/docs/pricing)
  - [OpenAI](https://developers.openai.com/api/docs/pricing)
