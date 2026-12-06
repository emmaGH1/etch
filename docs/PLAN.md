# plan: ETCH

> the human's. agents never edit this file: they propose one exact change (old line, new line, why), the human says yes, then `node scripts/status.mjs --approve "<why>"`.

## north star

- **singularity:** when a player glides across the 5-zone sunlit Silicon Foundry Valley as the **Hooded Mini-Courier (Option C)** switching `HIGH (1)` / `LOW (0)` / `CLOCK (||)` states to solve logic locks, they get a tactile 60fps open-world 3D browser game playable logged-out on a phone, and **X Layer + TapeOut** gets every gate evaluated live via zero-gas `eval()` calls on frozen X Layer Mainnet (`196`) Fab X & TapeOut processor circuits plus a **100% on-chain DeWEB-ready (`TapeKit` §7)** `< 1.5 MB` game bundle.
- **the sponsor's job:** live `eth_call` `eval(circuitId, inputHex)` to Fab X `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` (`#1 NOT`, `#2 NAND`, `#3 AND`, `#4 OR`) and TapeOut `0x839bdD6fa7A66416A609A735e11DE5411B98574e` (`#1.2.0 XOR`) on X Layer Mainnet (`https://rpc.xlayer.tech`) decides whether each in-world bridge/gate unlocks; bundle meets `TapeKit` §7 100% on-chain DeWEB rules (zero external CDNs, relative paths only, self-hosted fonts).
- **locked creative & viewport spec:**
  - **hero:** **Option C** — Hooded Mini-Courier (`X ||` white hoodie, wind-animated acid-lime scarf, helmet) surfing a hovering brushed-copper & acid-lime Silicon Bus Disc, shifting disc aura & stance across `HIGH (1)` / `LOW (0)` / `CLOCK (||)`.
  - **orientation:** **Landscape-first** (`16:9` / `20:9` phone landscape with compact `@media (max-height: 520px)` HUD scaling & crisp touch controls); portrait phones show a clean **"Rotate to Landscape"** gate with a 1-tap `Enter Fullscreen Landscape` (`screen.orientation?.lock?.('landscape')`) button plus a graceful `"Play Portrait Anyway"` widened-FOV fallback.
- **main prize:** X Layer TapeOut Accelerate Main Prize (100,000 USDT pool: 1st 20,000 USDT, 5× 2nd 10,000 USDT, 5× 3rd 6,000 USDT) + Offline Demo Day shortlist.
- **not building:** no multiplayer/WebTransport servers, no 34 separate rooms, no external Blender `.glb` pipeline, no wallet-gated login walls, no off-chain analytics/CDNs (breaks DeWEB §7), no skateboard trick physics.

## the journey

each row has a check in `checks/journey.mjs`. `scripts/status.mjs` reads this table; keep the columns.

| id | step | done means (what a judge sees, on a phone, logged out) | sponsor |
|---|---|---|---|
| J1 | open the public link in landscape | the sunlit 5-zone Silicon Foundry Valley opens at 60fps with Option C Courier gliding on Bus Terrace, compact HUD + live X Layer Mainnet block badge, 0 console/404 errors | |
| J2 | flip a logic lock in any zone (`01 NOT`, `02 NAND`, `03 XOR`, `04 AND`) | game sends real `eth_call` `eval()` to X Layer Mainnet (`196`) Fab X / TapeOut processor contract, displays returned byte + circuit ID + block on HUD, and physically unlocks that zone's golden bus line / bridge | sponsor |
| J3 | wake all 4 bus lines and enter `05 Fab X Core` | colossal emerald-and-gold monolith ignites the pearlescent TapeOut Wafer Globe and shows a verifiable X Layer Circuit Run Receipt (with optional wallet stamp + `TapeKit` §7 100% on-chain DeWEB check) | |
| J3! | fail-closed check (toggle **"Cut X Layer RPC"** judge test switch) | triggering a gate visibly fails closed (`X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED`) and refuses to unlock — zero local faking | |

## winners-post lines

OKX X Layer & TapeOut Accelerate highlighted **ETCH** because it turned immutable on-chain logic circuits (`#1 NOT`, `#2 NAND`, `#3 AND`, `#1.2.0 XOR`) into the literal physics and locks of a sunlit 3D open-world browser game under 1.5 MB — proving **X Layer DeWEB** can host joyful, instant consumer games with zero centralized backend and zero wallet friction.

## proof frame

- the viewer's question: *"Wait — is this 3D game actually calling real on-chain TapeOut logic circuits in real time without a wallet?"*
- answers they might give: *"Maybe it's fake local JS math."* / *"How do I know it fits on DeWEB?"*
- the shot that settles it, with no voice or captions: Option C Courier banking through the TapeRelay `<| |>` gate as the HUD live-inspector flashes `FABX #2 NAND · eval(0x02) → 0x01 · X LAYER #77829521`, lighting the fourth golden bus line into the glowing Fab X monolith — immediately followed by toggling `Cut X Layer RPC` and watching the gate lock fail-closed.

## clock

`status` reads `start` and `deadline`.

| mark | date and time (UTC / WAT) | must be true |
|---|---|---|
| start | `2026-12-06T23:10+00:00` (`2026-12-07 00:10 WAT`) | hardest gate and riskiest sponsor call verified live (`eval()` on X Layer Mainnet `196`) |
| deadline | `2026-12-07T23:59+00:00` (`2026-12-08 00:59 WAT`) | official form submitted |
| 10% | `2026-12-07T01:40+00:00` (`02:40 WAT`) | `BRIEF.md` & `PLAN.md` approved; core 3D playable movement + landscape HUD wired |
| 25% | `2026-12-07T05:25+00:00` (`06:25 WAT`) | live X Layer `eval()` circuit verifier (`J2` + `J3!`) passing in deployed app |
| 50% | `2026-12-07T11:35+00:00` (`12:35 WAT`) | full 4-lock + Fab X Core journey (`J1`–`J3!`) passes in mobile landscape, logged out |
| 75% | `2026-12-07T17:45+00:00` (`18:45 WAT`) | **freeze:** `README.md`, ≤2m demo film, `TapeKit` DeWEB scan & judges file complete |
| 90% | `2026-12-07T21:30+00:00` (`22:30 WAT`) | final buffer, form checked & submitted early |

## riskiest assumption

Can an unauthenticated browser game evaluate real, non-trivial logic gates straight against frozen X Layer Mainnet (`196`) TapeOut & Fab X processor contracts at gameplay speed without wallet friction?
· hour-1 test: `cast call` `eval(uint256,bytes)(bytes)` on Fab X `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` and TapeOut `0x839bdD6fa7A66416A609A735e11DE5411B98574e` via `https://rpc.xlayer.tech`
· result: **PASSED** (`2026-12-06T23:10Z` at block `77829521`). Fab X `#1 NOT`, `#2 NAND`, `#3 AND`, `#4 OR`, `#5 NOR` and TapeOut `#1.2.0 XOR` all returned deterministic truth-table bytes with zero gas and zero wallet needed.

## long-term accelerate commercialization & retention model

1. **Daily On-Chain Circuit Seed:** Every 24h a deterministic X Layer block hash / TapeOut circuit combination reshapes the valley's gate locks and speedrun leaderboards — giving players daily replayability with zero central server cost.
2. **Creator Foundry Loops ("Playable Tape-Outs"):** Circuit designers on Fab X / TapeOut can bind custom NAND/LATCH circuits into community puzzle zones and share optional challenge entry pools / cosmetic disc mint fees (e.g. 80% creator / 20% protocol split).
3. **Sponsored Protocol Islands on DeWEB:** X Layer ecosystem protocols sponsor branded valley islands & quests inside the `< 1.5 MB` DeWEB-hosted world (following Shopify BFCM's diegetic quest model) driving organic wallet discovery without paywalls.

## ideas dropped (and why)

- **Pure water droplet / *EBB* clone** — dropped because visual + mechanic looked too close to `@Rubzem`'s clip; replaced with Option C Hooded Courier + X Layer state-disc mechanics.
- **Skateboard trick/grind physics** — dropped because 25h clock cannot sustain complex grind/trick IK without feeling janky vs. Shopify's 3-month 6-person team.
- **34 separate puzzle rooms** — dropped in favor of one seamless, landmark-driven 5-zone sunlit open valley visible from Frame 1.
