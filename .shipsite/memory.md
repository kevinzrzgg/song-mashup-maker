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
- 2026-12-02 · Maker chose build: On / the preview-mix tool passes the platform real-use script in Chromium and WebKit: (a) the transport is driven from the WebAudio playback clock, not the medi — why: QA run_eacfc7fa-a88 blocked on / with four findings, all frontend defects on the built page. The mix engine works (QA heard the level/tempo/pitch overlay from a WebAudio BufferSource), so the plan and copy are right; what fails is the built (from run_eacfc7fa-a88-infra-qa)
- 2026-12-02 · 网站域名定为 song-mashup-maker.com，站主已自行购买注册；接入流程：站主在注册商处把域名服务器指向 aleena.ns.cloudflare.com 和 alex.ns.cloudflare.com，平台自动完成绑定、HTTPS、域名邮箱和搜索引擎提交。 — why: 此前定的 songmashupmaker.app 已弃用，站主明确改用 song-mashup-maker.com（2026-12-02）。 (from dijiang:turn_18a426e4469848f79555)
- 2026-12-02 · Maker's intro price: first month $1, then $9/mo — shown as a badge on the Maker pricing card, in the plans body, in the pricing FAQ 'When does a paid plan start?', in its FAQPage schema entry, and as intro_amount_usd 1 / — why: Owner chat request (orq_r1jhtbfe12, 2026-12-02): 首月1美元，然后续费9美元; it supersedes the pricing contract's no-intro-price omission for Maker only. (from run_8d5e1352-e07)
- 2026-11-29 · Maker chose build: The home tool and the pricing page must do what the approved plan already says, and the Worker must sell the same numbers the pricing contract already sets. Hom — why: The approved plan already sells this. tool-specs.json requires a mode select (overlay/sequence) and the overlay-both sample sets mode=overlay; the built tool has no such input, so the e2e sample fails with tool_input_missing:mode and no bro (from run_0ec32fda-43f-infra-qa)

## Open issues
- 2026-12-02 · QA keeps finding: jtbd-e2e:no-tool-route-completed-a-real-browser-action — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_9f490724-153-infra-qa)
- 2026-12-02 · QA keeps finding: real-use-example:preview-mix:load-the-jahzzar-pair: 示例素材没有写明授权: the example "Load the Jahzzar pair"'s credit names no licence that allows commercial use and adaptation (CC0, CC BY, public domain): "Load — why: it blocked 3 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 3×] (from run_9f490724-153-infra-qa)
- 2026-12-02 · QA keeps finding [tool.preview-mix.example-credit]: qa-agent:/: [launch tool] [done D16] The sample has no readable attribution or source link: its marked credit only displays “Load the Jahzzar pair.” — evidence: The mar — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_eacfc7fa-a88-infra-qa)
- 2026-12-02 · Home tool playback: position stays 0:00 and seek is dead because mix() never sets audio.src on the <audio> element (BufferSource is the only sound; element currentSrc="" readyState=0). Fix shape: on ready set audio.src ( — why: run_qa_checks real-use on run_9be84bb0: PlayDuration 0:00, probe t2.57/t2.58 measured currentSrc:"" pos 0.00; the earlier-version playback-position fix was lost in a later restore. Next round must rebuild the element-clock playback, not re-diagnose. (from run_eacfc7fa-a88)

## Lessons
- 2026-12-02 · Example audio files on / must be licensed CC0, CC BY or public domain — never CC BY-SA — and the credit must render visibly (title, creator, licence, source anchor) inside the credit element, not only in a data attribute — why: QA blocked two consecutive rounds (tool.preview-mix.example-credit, real-use-example in Chromium and WebKit): the credit was attribute-only with zero anchors and CC BY-SA 3.0 is outside the allowed licence set, so real-use-example failed on licence in both bro (from run_eacfc7fa-a88-infra-qa)
- 2026-12-02 · A one-character syntax error in a content/*.json file (here: missing comma after the worked-pair title in content/home.json line 114) makes loadPageContent's JSON.parse fail and silently fall back to contentFromRoute: th — why: The comma was lost in the a27537a copy edit and no build noticed until the content ruler measured / at 106/1133 frozen words in run_8d5e1352; python -c json.load over content/*.json finds it in one second. (from run_8d5e1352-e07)
- 2026-12-02 · recipe.css (components/native/recipe-styles.ts, emitted as /__shipsite/static/recipe.<hash>.css) loads after globals.css and redefines ground tokens: its dark button ink must be named --on-accent, never --accent-ink or - — why: shipsite-check token-cascade blocked /pricing (badge text #f3efe6 on #1a1408 ≈ 1:1) until --ink:#1a1408 was renamed --on-accent in the 2026-12-02 run. (from run_8d5e1352-e07)
- 2026-11-29 · Do not write that Maker or Studio is not for sale, and do not send Download WAV to /checkout/ in a way that drops the mix. The contract sells Maker at $9 (15 saves, 30 WAV, batch 6) and Studio at $19 (60, 120, 20), with  — why: ver_0ec32fda-43f hid the buy buttons and navigated WAV away even though pricing.md and the approved copy already sold those plans, and the pitch slider of −12..12 was passed straight to detune. (from run_0ec32fda-43f-infra-qa)
- 2026-11-28 · Song Mashup Maker first screen is two file wells and one Hear it. Overlay, sequence, and which file is louder stay behind one More link. A playing mix shows Pause on the result control only; never hide every primary butt — why: Owner review and the first render: extra selects crowded the path, a success CSS rule hid Hear it and left no Pause, and nav { display: none } dropped the phone header. (from run_e39a22ad-5a0-design)
