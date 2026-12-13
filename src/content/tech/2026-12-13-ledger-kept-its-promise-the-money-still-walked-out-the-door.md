---
title: 'Ledger''s seed phrase held. 1,200 BTC walked out anyway'
slug: ledger-kept-its-promise-the-money-still-walked-out-the-door
date: '2026-12-13'
word_count: 1222
tags:
  - ledger
  - crypto
  - security
  - bitcoin
  - taproot
category: tech
edited_at: '2026-12-13T10:42:44.173Z'
editor_notes: >-
  Fixed 1 over-explanation, 1 formulaic-header, Cut 1 unverified quote (checked
  against source text)
sources:
  - title: Ledger tells Taproot users to move funds | The Verge
    url: >-
      https://www.theverge.com/tech/1055404/ledger-tells-taproot-users-to-move-funds
    publisher: theverge.com
quote_check: '2 checked, 1 cut, source-text'
original_title: Ledger Kept Its Promise. The Money Still Walked Out the Door.
packaged_at: '2026-12-13T10:42:23.589Z'
standfirst: >-
  A flaw in older Ledger Bitcoin apps let thieves drain Taproot (bc1p) addresses
  without ever touching the recovery phrase. Roughly 1,200 BTC was exposed, and
  Ledger is telling affected users to move their funds today.
social_post: >-
  Ledger's wallet did its one job perfectly — and 1,200 BTC still walked out.
  The seed phrase was never touched; the bug was in the app layer, and some
  Taproot wallets drained before the warning even landed. If the vault held but
  the money's gone, what did $100 buy?
editorial_score:
  newsworthiness: 8
  traction: 8
  complexity: 7
  uniqueness: 7
  average: 7.5
quality_score:
  prose_voice: 8
  structure: 8
  clarity: 9
  originality: 6
  sourcing: 8
  fairness: 6
  overall: 7.5
  tier: Strong
  rationale:
    prose_voice: >-
      Punchy, distinctive voice and controlled rhythm; one over-explanation flag
      keeps it off top marks.
    structure: >-
      Strong hook, clear nut graf, escalating build, ending lands; one
      formulaic-header flag pulls it slightly.
    clarity: >-
      The vault-and-clerk metaphor makes an app-layer Taproot bug genuinely
      understandable without dumbing it down.
    originality: >-
      Executes well but leans directly on the source's handed 'keys safe ≠ money
      safe' angle; the extended clerk metaphor is the main fresh addition.
    sourcing: >-
      Claims attributed to Galaxy Research and Ledger's X post with specific
      figures; all 10 fact-check claims verified, none removed.
    fairness: >-
      Ledger's truthful position is represented, but sustained crisis framing
      and 'harder story to spin' editorializing go beyond the evidence.
  scored_at: '2026-12-13T10:42:44.172Z'
hero_image: >-
  /images/articles/ledger-kept-its-promise-the-money-still-walked-out-the-door-09964c0a.webp
hero_image_concept: >-
  A small hardware wallet shaped like a USB stick sits shut and unbroken on a
  wooden desk, while golden bitcoin coins bearing ₿ stream out through an open
  window behind it into a rainy night city. A desk lamp, scattered handwritten
  recovery-word cards, a cold mug and billowing curtains surround it.
status: published
approved_at: '2026-12-13T13:17:25.390Z'
---

# Ledger Kept Its Promise. The Money Still Walked Out the Door.

Here is a sentence Ledger would very much like you not to think about too hard: your seed phrase was never touched, and your coins are gone anyway.

That is the whole story of December 2026 for a certain unlucky group of Ledger owners, and it is a far more interesting story than "hacker steals crypto." Because nobody broke the vault. The vault did its one job perfectly. The thieves simply walked in through a door nobody was guarding, took the money, and left the vault gleaming and intact behind them.

## What Actually Happened

On December 12, 2026, Ledger confirmed a flaw in older versions of its Bitcoin app. The problem hits a specific group: people using Taproot addresses — the ones that start with **bc1p**, a relatively newer Bitcoin address format — who had sent bitcoin from one of those addresses while running a Ledger Bitcoin app older than version 2.6.0.

The flaw was found by Galaxy Research, which estimated that roughly **1,200 BTC** was potentially exposed. In early December, 22 Taproot addresses matching the flaw's profile were confirmed emptied. Some users had reported their accounts drained *before* the disclosure even went out — which is a bit like getting the fire alarm after you've already smelled the smoke.

Ledger's own warning, posted on X, did not mince words: "If you use Bitcoin Taproot (bc1p) and have sent bitcoin from an address using a Ledger Bitcoin app older than 2.6.0, treat the whole account as potentially at risk and move your funds today."

*Today.* Not "at your earliest convenience." Today. When a hardware wallet company tells you to empty your wallet before dinner, the quiet part has become very loud.

## The Promise Nobody Read Carefully

Here is the thing the industry sold you, and the thing it actually delivered — and they are not the same thing.

Hardware wallets are sold on one promise above all others: your keys never touch an internet-connected surface. The secret recovery phrase — the string of words that *is*, in every meaningful sense, your money — lives on a chip that the internet cannot reach. That is the pitch. That is what the $100-odd device buys you.

And in December, that promise held. Ledger was explicit: the recovery phrase is **not** affected. The seed was never compromised. The vulnerability sat entirely in the app layer — the software interpreting how Taproot spends get signed — not in the underlying seed.

So Ledger can say, with a completely straight face, "your keys were safe." And they would be telling the truth. The keys were safe. The coins left anyway.

This is the gap the whole industry papered over. "Your keys are safe" was quietly sold to you as if it meant "your money is safe." Those are two different sentences. One of them is a technical fact about a chip. The other is the thing you actually cared about when you handed over your cash.

## Think of It Like a Bank Vault With a Very Honest Guard

Imagine the world's best bank vault. Three feet of steel. A lock no human has ever picked. The bank's entire marketing budget goes toward one message: **nobody gets into this vault.** And it's true. The vault is genuinely unbreakable.

Your seed phrase is what's inside the vault. The vault is the hardware wallet. So far, so good — this is exactly what Ledger sold, and in December the vault did not fail.

But a vault doesn't open itself. The clerk never sees inside the vault. He just reads the slip and relays the instruction.

The Taproot flaw is a flaw in the clerk.

The slip said *send 0.1 BTC to Alice*. The buggy clerk, reading an older and sloppier version of the rulebook, somehow authorized far more than the slip asked for — or authorized it to the wrong person entirely. The vault, trusting its clerk completely, handed over the money. The steel never cracked. The lock was never picked. The guard did his job flawlessly. The clerk just read the slip wrong, and the clerk had the vault's full confidence.

That's why the recovery phrase stayed clean while the account got emptied. You weren't robbed by someone breaking *in*. You were robbed by the system's own authorized instruction to pay *out*.

And here's the kicker for the Taproot crowd specifically: Taproot users are only a *subset* of Ledger's Bitcoin users. The newer, shinier address format — the one adopted by the people paying closest attention — turned out to be the one with the faulty clerk. The early adopters got the bug. There's a lesson in there about being first in line for anything.

## Twice in Two Months, From Opposite Ends

Now zoom out, because December wasn't the first time this autumn that Ledger customers lost money while the seed-phrase promise technically held.

This is the **second** major security incident for Ledger in roughly two months. In October, about **$86 million** was stolen from Ledger customers in a supply-chain attack. The mechanism was almost cartoonishly physical: hardware wallets sold through a third party had been tampered with *before they ever reached buyers*. The device was compromised on its way to you, in the box, like someone slipping a note into a sealed envelope before it hit your mailbox.

Sit with the shape of these two attacks, because it's the whole argument.

October's breach happened at the bottom of the stack — the physical device, corrupted before you touched it. December's happened at the top — the app software, misreading a spend. One was a hardware problem. One was a software problem. One arrived in the post; one arrived in an update. They have almost nothing in common technically.

And yet both ended identically: customers lost money, and in both cases you can tell a story where the sacred seed phrase wasn't the thing that failed. Two breaches, two months, opposite ends of the stack, same funeral.

When the money can leave from the top of the stack *and* the bottom of the stack, the thing in the middle you were told to worship — the keys, the seed, the holy recovery phrase — turns out to be guarding a single door in a building with a lot of doors.

## You Guarded the Wrong Thing

The hardware-wallet industry trained an entire generation of users to obsess over one threat: *someone getting your seed phrase.* Write it on steel. Hide it from cameras. Never type it anywhere. All good advice — and all of it protects the one thing that, in both of Ledger's recent disasters, was never actually the point of failure.

That's not a hack. That's a category error, sold as a feature. "Self-custody" was marketed as *you alone control your money.* What December proves is that you alone control your *keys* — and the software deciding what those keys sign is still a stranger you're trusting blindly, every single time you hit send.

The uncomfortable truth the 22 emptied addresses spell out is this: a safe that can only be opened by you is worthless if the instructions telling it to open can be forged by someone else. Ledger kept the promise it made. The problem was always the promise.
