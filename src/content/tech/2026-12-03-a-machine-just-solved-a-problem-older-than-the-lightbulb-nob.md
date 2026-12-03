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
  Mathematician Levent Alpöge and Claude proved the Riemann hypothesis, unsolved
  since 1859, with formal checkers confirming it. The real shock isn't the maths
  — it's that a machine closed genuine frontier research humans failed at for
  167 years.
social_post: >-
  The Riemann hypothesis just fell — and the maths is the least interesting
  part. A machine closed an original frontier problem humans chased for 167
  years and failed. That's what should rattle every researcher, not delight
  them. Which 'unsolvable' problem goes next?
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
  /images/articles/a-machine-just-solved-a-problem-older-than-the-lightbulb-nob-b27ac674.png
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

For 167 years, the Riemann hypothesis sat on a shelf marked "do not touch." Some of the sharpest minds in human history reached for it and pulled their hands back. Then, on 16 November 2026, a mathematician named Levent Alpöge finished a proof — and he did not do it alone. He did it with Claude, an AI. The answer runs to roughly 17 million lines of code in a language almost no human reads for pleasure. The problem is over. The understanding has barely begun.

## The Problem, and How It Fell

The Riemann hypothesis was proposed by Bernhard Riemann in 1859. It concerns the distribution of prime numbers — the indivisible building blocks of arithmetic, the 2s and 3s and 7s that refuse to break down further. In plain terms, Riemann claimed that all the "non-trivial zeros" of a certain function sit neatly on a single vertical line. For more than a century and a half, that claim was almost certainly true and completely unproven.

It mattered enough that the Clay Mathematics Institute named it one of seven Millennium Prize Problems, each carrying a one-million-dollar reward. As Abhishek Saha of Queen Mary University of London put it, "A proof would settle a question that has occupied some of the greatest mathematical minds for over 160 years."

Then, across a few weeks in late 2026, it fell. Alpöge announced on 20 November that, working with Claude, he had found a proof. The next day, Lean FRO and the Mathlib Initiative — the people who maintain the machinery for checking formal proofs — said they had "full confidence that Alpöge's proof of the Riemann Hypothesis is correct."

## Why the Primes Are the Least Interesting Part

Here is the uncomfortable truth: the primes do not care about your life, and your life does not much care about them. The Riemann hypothesis touches the average person roughly as directly as the breeding habits of deep-sea squid. It is beautiful, it is hard, and it is abstract to the point of invisibility.

The story worth your attention is not the math. It is the proof-of-concept.

A machine has now closed an original piece of frontier research that humans chased, unsuccessfully, for 167 years. Not a homework problem. Not a known result dressed up in new clothes. A genuine unsolved question at the edge of what anyone knew. Xin Zhang of the University of Hong Kong captured the mood with a line that should make you sit up: "If we can solve Riemann, what can't we do?"

That is the question that reshapes everyone's future — not the location of some zeros on a line.

## The Breakdown: What "Verified but Not Understood" Actually Means

Imagine you hire a contractor to build a bridge. He hands you the finished bridge. You drive a tank over it, then a thousand tanks, then you get every structural engineer in the country to stress-test it, and they all agree: this bridge will never fall down. Total confidence. There is just one small catch. Nobody — including the contractor — can explain *how* it holds itself up. The blueprints are 17 million lines of symbols in a language you don't speak.

That is roughly where mathematics now stands.

The proof is written in Lean, an open-source "proof assistant" — software that checks every logical step with the patience of a machine and the mercy of none. If the proof compiles, it is correct. Not "probably correct." Correct, in the way that 2 + 2 = 4 is correct. This is why the verification arrived so fast while human comprehension did not.

Kevin Buzzard of Imperial College London described the raw state of things with glorious bluntness: "At the minute, the proof is just millions of lines of gobbledygook written in a strange programming language." He thought translating it into something humans could follow would take "a week or two." As of 3 December 2026, no complete prose account of the proof has appeared in any journal.

So the proof is simultaneously the most certain thing in mathematics and one of the least understood. Terence Tao noted it "appears to use the full power of modern developments on the Langlands program and arithmetic geometry" — which is an expert's polite way of saying *this thing is drawing on nearly everything we've got, and we're still reading it.*

Then came the optimisation, which is where it gets slightly comic. The original 17-million-line monster was shrunk by an Anthropic researcher to about 300,000 readable lines, of which only around 122,000 were genuinely new — the rest was foundational plumbing. A proof that a machine apparently wrote too long, and then another machine effort tidied up.

## The Warning Signs Everyone Is Politely Ignoring

Two details should unsettle you more than the triumph reassures.

First, the money. The Clay Institute's million-dollar rules presuppose a human-authored, peer-reviewed, published proof. Alpöge's proof is formally verified by machine, collaborated on with an AI, and not yet written up for humans. By the letter of the prize, the thing that is provably true may not qualify for the reward designed to celebrate proving it. The institution built to honour the achievement cannot, as written, recognise the achievement.

Second, the gap. Will Sawin of Princeton suspects that even once mathematicians fully absorb the new methods, "we will still feel as far off from the full Riemann hypothesis" — a strange thing to say about a problem that has been solved, and a sign of how little the human side has caught up. Peter Sarnak had earlier refused to call a related weaker result "a Theorem" until humans verified every detail. The machine is satisfied. The humans are not finished reading.

This is the shape of the thing coming: discovery outpacing comprehension. Answers arriving before understanding. And it is arriving fast — recall that a weaker "quasi-Riemann" result had been called the most significant AI-for-math achievement "by quite a margin" only weeks earlier by Jared Duker Lichtman of Stanford. Thomas Bloom of Manchester said the full hypothesis still seemed unreachable, then added the line that ages fastest of all: "we would have said the same about quasi-RH a few weeks ago!"

He was right to worry. The goalposts aren't moving. They're evaporating.

## Humans Are Not Quite Dead Yet

For balance, and for a little dignity: a Stanford postdoc named Alessandro Masullo produced a proof of the generalized Riemann hypothesis the old-fashioned way — twelve years of human work, no AI, 940 pages. Reviewers found gaps and incorrect intermediate theorems needing major revisions, and it wasn't formalised in Lean. But Masullo's response deserves quoting: "we are still here. We are very much alive. We are not going anywhere."

Twelve years of a human life against a few weeks of machine collaboration, and the human draft has bugs while the machine's compiles. One of these is a love letter to human persistence. The other is a memo from the future.

Not everyone cheered. Tasmin Chu, a Caltech PhD student, called for pausing AI development and flagged what this does to early-career researchers — the people who spend a decade becoming world-class at something a machine now does over a long weekend. Marcus du Sautoy of Oxford admitted "a real mix of emotions... complete surprise that it ended up being proved this way." Surprise is the correct response. So is unease.

## The Takeaway

The primes will not change your morning. But a machine just reached into one of the hardest sealed rooms humans ever built, retrieved an answer we spent 167 years failing to retrieve, and handed it back in a form we cannot yet read. The prize can't pay out. The experts can't fully explain it. The thing is simply, verifiably *true*.

That is the world now: the answers are starting to arrive before we understand the questions well enough to have asked them. Alpöge said it plainly — he believes he discovered a proof of the Riemann hypothesis. He also made sure everyone knew he did not do it alone. Remember that sentence. It is the first of many, and the primes were never the point.
