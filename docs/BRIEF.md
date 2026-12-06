# brief: ETCH (X Layer TapeOut Accelerate)

## facts

- event page: https://www.okx.com/xlayer (OKX Build X Series × TapeOut Protocol) · rules & toolkit: https://github.com/TapeOutProtocol/TapeKit · https://fabx.tech/en/about
- window: 2026-10-16T00:00Z → 2026-12-07T23:59Z (provisional UTC; **confirm exact Google Form cutoff on event page**) = **2026-12-08 00:59 WAT**
- time left at triage: **~24.8 hours** of ~53 days (from `2026-12-06T23:10Z`) · plan size: **late start / one focused journey, high visual polish**
- judges: Official X Layer & TapeOut teams (shortlisted teams advance to offline Demo Day)
- paid prize slots: **11 paid slots totaling 100,000 USDT** — 1st: 20,000 USDT (1×), 2nd: 10,000 USDT each (5×), 3rd: 6,000 USDT each (5×)

## disqualifiers (each needs evidence before submitting)

- [ ] Uses real TapeOut circuits / processor contracts on X Layer (`chainId: 196`) and/or runs natively DeWEB-ready (`TapeKit` §7: zero off-chain URLs, relative paths only, `< 8.4 MB` per file) · evidence: live `eval()` RPC calls to Fab X (`0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C`) & TapeOut (`0x839bdD6fa7A66416A609A735e11DE5411B98574e`) + DeWEB static scan
- [ ] Working public live access/test link (landscape-first desktop + mobile, playable logged-out) · evidence: `game-qa` pass + real phone verification via published URL
- [ ] Substantial new work built inside the hackathon window with clean commit history · evidence: `git log` inside `/data/workspace/xlayer-tapeout-accelerate`
- [ ] Clear product description, target user base, user-acquisition & commercial/revenue model in official Google Form + `README.md` · evidence: `README.md` + submitted form text
- [ ] Crisp ≤2 min demo video showing real live play + on-chain TapeOut circuit proof · evidence: recorded & visually reviewed demo video

## judging (word for word from the event)

| criterion | weight | what a judge must see |
|---|---:|---|
| Product Value & Commercial Potential | core | Real user utility/replayability, clear target market, long-term growth & sustainable revenue model |
| User Experience & Polish | core | Frictionless logged-out entry, tactile 60fps controls, landscape-first mobile layout, cohesive 1-of-1 UI |
| Technical Implementation & TapeOut / X Layer Integration | core | Live TapeOut circuits / processor contracts on X Layer doing a visible irreplaceable job + DeWEB compatibility |

tie-breaks: Live working consumer feel + unmistakable TapeOut circuit & DeWEB architecture depth (shortlist leads to offline Demo Day).
special awards / bounties we qualify for: X Layer TapeOut Accelerate Main Prize Pool (100,000 USDT across 11 winners) + Offline Demo Day shortlist.

## what the sponsor wants more of

Consumer-grade, polished web apps & games that run natively on **X Layer DeWEB** and call real **TapeOut circuits (`#ID.processor`)** on-chain so everyday users experience TapeOut beyond dry circuit explorers.

## the bar

Typical entries include dry EDA circuit explorers, raw developer CLIs, or simple DeWEB text pages. To stand out immediately and clear the Demo Day bar: a compact (`< 1.5 MB` DeWEB-ready) sunlit 3D open-world game playable logged-out on a phone in 2 seconds, where every zone lock actually executes live against X Layer Mainnet (`196`) Fab X & TapeOut processor circuits, backed by a clear creator/daily-circuit commercialization model and a ≤2-minute proof video.

## hour-1 sponsor verification (already verified on X Layer Mainnet `196`, block `77829521`)

- **X Layer Mainnet RPC:** `https://rpc.xlayer.tech` (`chainId: 196`)
- **TapeOut Processor Factory:** `0x1f09daefa827f02cbb40967cc91b259763760761` (`495` processors)
  - `cpuAt(0)` = `0x839bdD6fa7A66416A609A735e11DE5411B98574e`
  - Circuit `#1` (`XOR` live via `eval`): `0x00=>0x00, 0x01=>0x01, 0x02=>0x01, 0x03=>0x00`
  - Circuits `#4`, `#5`: stateful `LATCH` (`reverts: has latch: use step`)
- **Fab X Processor Factory:** `0x82935793a854fA2F2e8A9d2B3F17BbfBf81D6C05` (`1` processor)
  - `cpuAt(0)` = `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C`
  - `#1` (`NOT`): `0x00=>0x01, 0x01=>0x00`
  - `#2` (`NAND`): `0x00=>0x01, 0x01=>0x01, 0x02=>0x01, 0x03=>0x00`
  - `#3` (`AND`): `0x00=>0x00, 0x01=>0x00, 0x02=>0x00, 0x03=>0x01`
  - `#4` (`OR`): `0x00=>0x00, 0x01=>0x01, 0x02=>0x01, 0x03=>0x01`
  - `#5` (`NOR`): `0x00=>0x01, 0x01=>0x00, 0x02=>0x00, 0x03=>0x00`
- **TapeKit DeWEB Contracts on X Layer (`196`):**
  - Container Opener: `0x536add8f30f03b69f6fbf29d425a816a0dc50106`
  - SiteRegistry (proxy): `0xd6efb7adcc9c83dc4924ad56f6a8e4e969b9adb6`
  - DomainBinding (proxy): `0x68809fd2fb343aa57d0aeb7f33defe477c9666f9`

## triage score

fit **5/6** (paid slots 2/2 + Hour-1 live sponsor proof 2/2 + studio/X Layer edge 1/1) · biggest risk: **~25h clock (mitigated by building straight on our already-verified 167 kB gzipped WebGL2 lookdev scene)** · clashes: **verify exact Google Form URL/cutoff on OKX event page before freeze** · human's decision: **enter (locked Option C + Landscape-first)**
