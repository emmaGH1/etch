# ETCH v3 — X Layer TapeOut Accelerate Submission Kit (Google Form Draft)

> **Google Form Link:** https://docs.google.com/forms/d/e/1FAIpQLScyVnDmyzxRyBxszLUWbwV5kVbpmZJ3JS6oyOxqjALRvhR1kg/viewform?pli=1  
> *(Note: The Google Form requires signing into a Google account, so automated browsers redirect to Google Sign-In. Paste the ready-to-submit answers below directly when logged in before **December 7, 2026 at 23:59 UTC**.)*

---

## 1. Project Name
`ETCH`

## 2. One-Line Tagline
A logged-out, `< 1 MB` cel-shaded 3D shapeshifting platformer powered live by all 495 X Layer TapeOut CPUs (`eval()` & stateful `step()`).

## 3. Track / Category
Games / Playable On-Chain Apps & Ecosystem Integration (X Layer + TapeOut + DeWEB)

## 4. Live Playable Access Link (Zero Wallet Required)
`https://etch-psi.vercel.app`

## 5. GitHub Repository
`https://github.com/emmaGH1/etch`

## 6. Demo Video (`<= 3 minutes`)
- Recorded MP4: `demo/etch-v3-demo.mp4` (covers: Problem -> Live Core Features Demo -> Ecosystem Integration -> Target Users & Business Model -> `https://etch-psi.vercel.app`)

## 7. On-Chain Contracts & Circuit IDs Used (X Layer Mainnet · `chainId: 196`)
- **TapeOut Factory (`495` processors `#0–494`):** `0x1f09daefa827f02cbb40967cc91b259763760761` (`cpuAt(0..494)`, `name()`, `circuitInfo(1)`)
- **Featured Playable TapeOut CPUs:**
  - `My4004 #1` (`0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b`, Circuit `#1` — `0 in / 1 out / 2 latches / 10 gates`, stateful `step()`)
  - `OnlyTestXLayer #0` (`0x839bdD6fa7A66416A609A735e11DE5411B98574e`, Circuit `#1` XOR `eval()`)
  - `Xehemoth #2` (`0xE0EF4FffD869cBD24b2F83E6d2d83109937E05ff`, Circuit `#1`)
  - `RTX #4` (`0x68f65046fDEab90d8dB376C27B5E6AE159d240cc`, Circuit `#1`)
  - `XDOG #10` (`0x5CA58d1ee9BABf7C716E55a37A6f2e780250a1ba`, Circuit `#1`)
  - `Afterlight #494` (`0xeb8fd696dB3659713FDfcd582D676ecFac688fc1`, Circuit `#1`)
- **Fab X Factory:** `0x82935793a854fA2F2e8A9d2B3F17BbfBf81D6C05`
- **Fab X `RefBench` (`cpuAt(0)`):** `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C`
  - **Circuits:** `#1` (NOT · 3 gates), `#2` (NAND · 3 gates), `#18` (Full Adder · 13 gates), `#12` (4-Bit ALU · 62 gates)

## 8. Product Description & How ETCH Uses TapeOut + X Layer Ecosystem
**What ETCH Solves:**  
On-chain computing protocols like TapeOut unlock verifiable hardware logic, yet most users only see raw `eth_call` hex strings — while typical Web3 games push wallet popups, gas prompts, and multi-MB downloads onto casual players.

**What We Built:**  
**ETCH** lets anyone click PLAY in one second (desktop or mobile landscape/portrait, zero login or wallet required) and guide hero **PIP** across 5 sunlit-to-twilight 3D islands, morphing across 4 tactile forms (`SPARK 1`, `DIE 0`, `FLOW ~`, `CLOCK ||`) to solve platforming puzzles paired with live X Layer logic circuits:
1. **Universal TapeOut Processor Explorer (`#0–494`):** Loading any processor queries `TAPEOUT_FACTORY.cpuAt(id)`, `name()`, and `circuitInfo(1)` live on X Layer Mainnet (`#196`) and binds its live Circuit `#1` directly into **Island 03 · The Clockwork Windmill** (`step()` for sequential latched CPUs like `My4004 #1`, `eval()` for combinational CPUs, and explicit `XOR BYPASS` when a chip lacks Circuit `#1`).
2. **Hardware-Driven Gameplay Perks:** Real `circuitInfo(1)` specs shape how PIP plays (`latches > 0` → `CLOCK OVERDRIVE` `+20%` thermal float; `gates >= 20` → `WIDE BUS MAGNET` `2.4m` orb pull; compact combinational CPUs → `TURBO TRACE` `+12%` move & slip speed).
3. **Live Interactive Circuit Lens:** An inline IEEE logic schematic HUD pill lights up with PIP's current shape, live calldata (`eval(0x00)` / `step(0x, 0x)`), and pass readiness in real time.
4. **Fail-Closed `2/2` Dual-Operator Consensus & `TapeKit §7` DeWEB:** Every altar queries `https://rpc.xlayer.tech` and `https://xlayerrpc.okx.com` in parallel at a pinned `min(headA, headB)` block tag; conflicting results throw mismatch errors and toggling `RPC: CUT` proves offline fail-closed safety. The complete 3D game + 7-theme adaptive procedural Web Audio soundtrack compiles into **`933,933 bytes` (`45` chunks `<= 24,000 B`)** with zero external asset URLs.

**Modular Client vs On-Chain Split (per FAQ):**  
Fixed-step 3D platformer physics, WebGL cel-shaded rendering, Live Circuit Lens UI, and procedural soundtrack synthesis run client-side for silky responsiveness under `< 1 MB`; chip discovery, hardware spec/perk resolution, every gate evaluation (`eval`/`step`), and optional `personal_sign` Run Card proofs run live on X Layer Mainnet.

## 9. Target Users, Go-To-Market & Revenue Model
- **Target Users:**  
  1. Web2 casual desktop & mobile action-platformer players (zero Web3 barrier to entry).  
  2. OKX / X Layer ecosystem gamers seeking fast, verifiable arcade mastery.  
  3. TapeOut hardware creators & educators wanting an interactive, shareable showcase for their circuits.
- **How We Reach Them (GTM):**  
  Zero-wallet instant URL distribution (`https://etch-psi.vercel.app`) across X, Telegram, and OKX Wallet Discover; sub-1 MB **TapeKit DeWEB** embedding; and shareable chip-ID challenge links (`#0–494`).
- **Revenue Model & Why Users Pay and Return:**  
  1. **Daily Block-Seeded Speedruns & Tournament Pools:** Deterministic X Layer block hashes feature a new TapeOut CPU each day (`S`-Rank par + `max ×8` combo), enabling small-stakes daily/seasonal tournament pools with a protocol take-rate and cryptographic Verifiable Run Card leaderboards.  
  2. **Creator-Sponsored Tape-Out Course Packs:** Hardware builders and ecosystem teams sponsor featured chips or branded island packs, sharing sponsorship/entry proceeds with circuit creators.  
  3. **Cosmetic PIP Skins & Commemorative Run Stamps:** Optional non-P2W chassis skins, cel trails, and on-chain Run Card trophy stamps — keeping core gameplay 100% free and viral.

## 10. Innovation & Differentiation
- **Playable Silicon Semantics (Not Dressed-Up DeFi):** Movement forms (`1`, `0`, `~`, `||`) ARE physical mechanics *and* digital circuit inputs simultaneously.
- **Universal `#0–494` CPU Compatibility:** Works live on arbitrary factory-registered TapeOut processors — combinational, sequential (`latches > 0`), and even unprogrammed slots via explicit fallback XOR verification.
- **Zero-Bloat `< 1 MB` DeWEB Packaging:** Full 3D Three.js WebGL world, custom cel shaders, procedural 7-track Web Audio synth soundtrack, and dual-RPC cryptographic verification inside 45 `SiteRegistry` chunks.

## 11. Official Judging Criteria Alignment Checklist
- [x] **User Value & Commercial Potential:** Clear target markets, zero-friction funnel, concrete 3-stream non-P2W monetization + daily block-hash retention loop.
- [x] **Innovation:** Original 3D shapeshift-as-logic gameplay + hardware-spec-driven perks + Live Circuit Lens + universal `#0–494` support.
- [x] **Ecosystem Integration:** Live X Layer Mainnet (`#196`) TapeOut Factory, Fab X RefBench 62-gate ALU, TapeKit §7 DeWEB bundle, `2/2` dual-RPC consensus.
- [x] **Product Readiness & UX:** Absolum-style Home Screen with procedural music intro, Mission-Complete Island Clear card, landscape-first mobile support without blocking portrait gate, automated `qa:deweb` + `qa:journey` + `qa:platformer` suites.
- [x] **Demo Video (`< 3 min`):** Covers problem, live gameplay & core features, ecosystem integration, and target users/business model (`demo/etch-v3-demo.mp4`).
