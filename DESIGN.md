# Sandbox Daily — DESIGN.md ("Ledger")

Visual contract for reader-facing pages. Operator pages (`/admin`, `/review`) and Planet Pulse internals are out of scope. Reference structure: Monocle (discipline), Miranda (section banners). Borrowed system, own brand.

## Tone
A printed paper with attitude: full, calm, illustrated. One paper, one ink, one accent.

## Colour
| Token | Day | Night | Use |
|---|---|---|---|
| `--color-cream` | `#F5EED8` | `#191512` | Page |
| `--paper` | `#F1E7CE` | (night stock) | Front-page stock |
| `--color-ink` | `#111111` | `#EDE4CD` | Type, rules, section banners |
| `--color-orange` | `#E75D31` | same | The only accent: kickers, ticks, one CTA band |
| `--color-accent` | `#56A077` | same | Live signals only |
| `--color-grey` | `#6E655B` | same | Meta |

Section identity is a 4px tick and a kicker, never a background fill.

## Type
- Headlines: Playfair Display (`font-display`), 700 to 900, on every page type.
- Reading: Source Serif 4 (`font-body`).
- Labels: IBM Plex Mono, uppercase, tracked, **12px minimum** on reader pages.
- Phone: lead headline 30 to 32px; article body 18px at 1.6; article headline 30 to 32px.
- Desktop: lead headline up to 50px; article headline up to 60px; body 17 to 19px at 1.8.

## Layout
- Max width 1440px; reading measure 75ch.
- Hairline rules (1px, ink at 20 to 30%) and column rules separate content. No cards, no shadows.
- Section break: full-width ink banner, oversized uppercase Playfair 900, 4px tick on top.
- Section list: four stories; first carries image and standfirst; on phone, rows with a square thumbnail.
- Radius 4px maximum. Images square-cornered with a hairline border.

## Phone rules
- Lead headline is on the first screen.
- Nameplate on one line; section rail is one scrollable row.
- Globe strip (globe left, live count and filters right) sits under the ticker; the lead headline still starts on the first screen.
- Every link and button is at least 44px tall.
- No horizontal scroll at 375px.

## Arrival
- Front page only, once per tab, never under reduced motion; a tap skips it.
- Ink curtain: the day's illustrations flick past (8 frames, 110ms each) above the nameplate, then the curtain lifts. Under 2.2s in total.
- CSS drives it, so the curtain lifts even if scripts fail.

## Do not
- No section background fills. No carousels on the front page.
- No second accent colour. No text under 12px on reader pages.
- No new fonts. No drop shadows.

*Last updated: 2026-12-04*
