# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-11-29 · Maker chose build: The home tool and the pricing page must do what the approved plan already says, and the Worker must sell the same numbers the pricing contract already sets. Hom — why: The approved plan already sells this. tool-specs.json requires a mode select (overlay/sequence) and the overlay-both sample sets mode=overlay; the built tool has no such input, so the e2e sample fails with tool_input_missing:mode and no bro (from run_0ec32fda-43f-infra-qa)

## Open issues
_(none yet)_

## Lessons
- 2026-11-29 · Do not write that Maker or Studio is not for sale, and do not send Download WAV to /checkout/ in a way that drops the mix. The contract sells Maker at $9 (15 saves, 30 WAV, batch 6) and Studio at $19 (60, 120, 20), with  — why: ver_0ec32fda-43f hid the buy buttons and navigated WAV away even though pricing.md and the approved copy already sold those plans, and the pitch slider of −12..12 was passed straight to detune. (from run_0ec32fda-43f-infra-qa)
- 2026-11-28 · Song Mashup Maker first screen is two file wells and one Hear it. Overlay, sequence, and which file is louder stay behind one More link. A playing mix shows Pause on the result control only; never hide every primary butt — why: Owner review and the first render: extra selects crowded the path, a success CSS rule hid Hear it and left no Pause, and nav { display: none } dropped the phone header. (from run_e39a22ad-5a0-design)
