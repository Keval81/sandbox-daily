---
title: AI cracked a 167-year-old maths problem — and no one can read the proof
slug: a-machine-just-solved-a-problem-older-than-the-lightbulb-nob
date: '2026-12-03'
word_count: 1376
position_origin: brief
tags:
  - riemann
  - mathematics
  - ai
  - claude
  - proof
category: tech
edited_at: '2026-12-03T19:36:25.622Z'
editor_notes: 'Fixed 1 over-explanation, 1 formulaic-header'
original_title: >-
  A Machine Just Solved a Problem Older Than the Lightbulb. Nobody Can Read the
  Answer.
standfirst: >-
  Levent Alpöge, a member of technical staff at Anthropic, says he and Claude have
  proved the Riemann hypothesis, unsolved since 1859. The proof is formally
  verified in Lean but not yet peer reviewed or explained in human-readable
  form. The real shock isn't the maths — it's how fast a machine-checked answer
  arrived ahead of human understanding.
social_post: >-
  A claimed proof of the Riemann hypothesis, found by an Anthropic
  mathematician working with Claude, has been formally verified in Lean — but
  not yet peer reviewed or understood by humans. The maths is the least
  interesting part. Which 'unsolvable' problem goes next?
packaged_at: '2026-12-03T19:36:09.090Z'
editorial_score:
  newsworthiness: 9
  traction: 9
  complexity: 8
  uniqueness: 7
  average: 8.3
quality_score:
  prose_voice: 8
  structure: 8
  clarity: 9
  originality: 8
  sourcing: 9
  fairness: 7
  overall: 8.2
  tier: Strong
  rationale:
    prose_voice: >-
      Muscular, distinctive rhythm and economy; one over-explanation flag
      (bridge analogy runs long) keeps it off top marks.
    structure: >-
      Strong lead, clear nut-graf pivot to proof-of-concept, ending lands;
      formulaic-header flag docks it slightly.
    clarity: >-
      Renders a famously opaque subject genuinely graspable via concrete analogy
      without dumbing down the stakes.
    originality: >-
      Reframes dry source as 'verified but not understood' and 'primes were
      never the point' — a genuinely non-obvious angle.
    sourcing: >-
      Claims attributed with named experts, institutions and dates; all 20
      fact-checks verified, no floating assertions.
    fairness: >-
      Represents human counterweight and dissent (Masullo, Chu, du Sautoy), but
      flourishes like 'memo from the future' edge into editorialising.
  scored_at: '2026-12-03T19:36:25.622Z'
hero_image: >-
  /images/articles/a-machine-just-solved-a-problem-older-than-the-lightbulb-nob-b27ac674.webp
hero_image_concept: >-
  A lone mathematician in a rumpled cardigan stands dwarfed before a towering
  wall of a chalkboard in a cramped university office, chalk dust hanging in the
  slanted window light, shelves of worn mathematics volumes and coffee mugs
  crowding the frame. He stares up, hand on his chin, baffled, at the huge
  glowing zeta symbol ζ scrawled at the board's centre, surrounded by dense
  cascading columns of tiny unreadable code that tumble down to the floor like a
  printout scroll.
status: published
homepage_lead: true
approved_at: '2026-12-03T20:28:44.625Z'
---

# A Machine Just Solved a Problem Older Than the Lightbulb. Nobody Can Read the Answer.

For 167 years, the Riemann hypothesis sat on a shelf marked "do not touch." Some of the sharpest minds in human history reached for it and pulled their hands back. Then, on 16 November 2026, Levent Alpöge — a member of technical staff at Anthropic, the company that makes Claude — says he finished a proof, and he did not do it alone. He did it with Claude, an AI. The proof exists as roughly 17 million lines of Lean, a language almost no human reads for pleasure. It has been formally verified by machine. It has not been peer reviewed, and no human-readable account has been published in a journal. The checking is done. The understanding has barely begun.

## The Problem, and How It Fell

The Riemann hypothesis was proposed by Bernhard Riemann in 1859. It concerns the distribution of prime numbers — the indivisible building blocks of arithmetic, the 2s and 3s and 7s that refuse to break down further. In plain terms, Riemann claimed that all the "non-trivial zeros" of a certain function sit neatly on a single vertical line. For more than a century and a half, that claim was almost certainly true and completely unproven.

It mattered enough that the Clay Mathematics Institute named it one of seven Millennium Prize Problems, each carrying a one-million-dollar reward. As Abhishek Saha of Queen Mary University of London put it, "The Riemann hypothesis is the most famous and important unsolved problem in mathematics." Of the claimed proof, he said: "This claimed proof, if correct, shatters my model of reality."

Then, in late 2026, came a claim that it had fallen. Alpöge, who works at Anthropic, posted on 20 November that, working with Claude, he had found a proof. The next day, Lean FRO and the Mathlib Initiative — the people who maintain the machinery for checking formal proofs — said they had "full confidence that Alpöge's proof of the Riemann Hypothesis is correct." That is a statement about formal verification: the code compiles and proves the standard Mathlib statement. It is not a peer-reviewed paper.

## Why the Primes Are the Least Interesting Part

Here is the uncomfortable truth: the primes do not care about your life, and your life does not much care about them. The Riemann hypothesis touches the average person roughly as directly as the breeding habits of deep-sea squid. It is beautiful, it is hard, and it is abstract to the point of invisibility.

The story worth your attention is not the math. It is the proof-of-concept.

If it holds up, a machine will have helped close an original piece of frontier research that humans chased, unsuccessfully, for 167 years. Not a homework problem. Not a known result dressed up in new clothes. A genuine unsolved question at the edge of what anyone knew. That is what reshapes everyone's future — not the location of some zeros on a line.

## The Breakdown: What "Verified but Not Understood" Actually Means

Imagine you hire a contractor to build a bridge. He hands you the finished bridge. You drive a tank over it, then a thousand tanks, then you get every structural engineer in the country to stress-test it, and they all agree: this bridge will never fall down. Total confidence. There is just one small catch. Nobody — including the contractor — can explain *how* it holds itself up. The blueprints are 17 million lines of symbols in a language you don't speak.

That is roughly where mathematics now stands.

The proof is written in Lean, an open-source "proof assistant" — software that checks every logical step with the patience of a machine and the mercy of none. If the proof compiles and the statement is the right one, it is correct — not "probably correct," but correct, in the way that 2 + 2 = 4 is correct. Lean's community checked exactly that: the theorem matches Mathlib's standard statement of the Riemann hypothesis, and the library passes several independent checkers. This is why the verification arrived so fast while human comprehension did not.

Kevin Buzzard of Imperial College London described the raw state of things with glorious bluntness: "At the minute, the proof is just millions of lines of gobbledygook written in a strange programming language." He thought translating it into something humans could follow would take "a week or two." As of 3 December 2026, no complete prose account of the proof has appeared in any journal. Alpöge's own suggestion that a prose version would run past 250,000 pages was, he said on 23 November, "a joke"; AI-assisted prose expositions of 698 and 665 pages have since been posted, but none is a peer-reviewed account.

So the proof is simultaneously the most certain thing in mathematics and one of the least understood. Terence Tao noted it "appears to use the full power of modern developments on the Langlands program and arithmetic geometry" — which is an expert's polite way of saying *this thing is drawing on nearly everything we've got, and we're still reading it.*

Then came the tidying. On 25 November Luke Sernau, an Anthropic researcher, released a "readable" version of about 300,000 lines — roughly 122,000 of them new argument, the rest a library of known results — and a "compact" version of about 76,000. Andrew Sutherland confirmed both on 26 November. The original 17-million-line export was never written for human eyes.

## The Warning Signs Everyone Is Politely Ignoring

Two details should unsettle you more than the triumph reassures.

First, the money. The Clay Institute has not decided how to apportion credit now that AI was heavily used; its president, Martin Bridson, says the prize rules "were drawn up in a pre-AI era." Alpöge's proof is formally verified by machine, collaborated on with an AI, and not yet written up for humans. By the letter of those rules, the thing that has been formally verified may not qualify for the reward designed to celebrate proving it.

Second, the gap. Andrew Granville and Maksym Radziwill have criticised the document's clarity and the lack of human understanding of it, and Peter Sarnak has stressed that human understanding still matters while raising concern about AI companies monopolising mathematical theorems. The machine is satisfied. The humans are not finished reading.

This is the shape of the thing coming: discovery outpacing comprehension. Answers arriving before understanding. And it is arriving fast: in October, a batch of results from OpenAI included a weaker "quasi-Riemann" result that made significant progress on the primes. Thomas Bloom of Manchester has noted that Alpöge's proof seems more algebraic than OpenAI's analytic one.

The goalposts aren't moving. They're evaporating.

## Humans Are Not Quite Dead Yet

For balance, and for a little dignity: Alessandro Masullo, a mathematician associated with Stanford, spent twelve years on a 940-page, all-human draft aimed at the generalized Riemann hypothesis, posted by Ravi Vakil on 20 November. A Lean project then found gaps in a central formula and counterexamples to some intermediate statements, so the draft establishes neither the original nor the generalized hypothesis. Masullo himself said it is "in no way in a state that is fit for submission."

Twelve years of a human life against a few weeks of machine collaboration, and the human draft has bugs while the machine's compiles. One of these is a love letter to human persistence. The other is a memo from the future.

Not everyone cheered. Gary Marcus and Yann LeCun have said the result required human guidance and dismissed claims of superintelligence as hype. Surprise is a reasonable response. So are unease and scepticism.

## The Takeaway

The primes will not change your morning. But if it holds, a machine has just helped reach into one of the hardest sealed rooms humans ever built, retrieve an answer we spent 167 years failing to retrieve, and hand it back in a form we cannot yet read. The prize rules have no answer for it. The experts can't yet explain it. What Lean has checked is the standard statement, and the proof compiles.

That is the world now: the answers are starting to arrive before we understand the questions well enough to have asked them. Alpöge said it plainly — he believes he discovered a proof of the Riemann hypothesis. He also made sure everyone knew he did not do it alone. Remember that sentence. It is the first of many, and the primes were never the point.
