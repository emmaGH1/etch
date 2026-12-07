<p align="center">
  <img src="docs/media/01-title-valley.png" alt="ETCH — 3D Shapeshifting Physics Platformer on X Layer" width="100%">
</p>

<h3 align="center">5-Island Cel-Shaded 3D Shapeshifting Platformer Verified Live Across All 495 X Layer TapeOut Processors</h3>

<p align="center">
  <a href="https://etch-psi.vercel.app"><b>▶ Play ETCH Live on Vercel (Logged-Out, Landscape-First)</b></a> ·
  <a href="docs/JUDGES.md">Judges Start Here (60s Proof)</a> ·
  <a href="docs/SUBMISSION.md">Hackathon Submission Sheet</a> ·
  <a href="#target-users-go-to-market--revenue-model">Business Model</a>
</p>

> **Play in 15 seconds (zero login, zero wallet, `< 1 MB`):**  
> **①** Pick any featured chip (`RefBench`, `My4004 #1`, `RTX #4`, `XDOG #10`, `Xehemoth #2`, `Afterlight #494`) or load any **`#0–494`** TapeOut processor live from X Layer Mainnet · **②** Hit **`PLAY`** · **③** Move in full 3D (`WASD` turn 360°, `Space ×2` air jump / double-jump flip, Drag / `J` `L` orbit camera, Wheel / `C` zoom) and shapeshift **PIP** (`1 SPARK`, `2 DIE`, `Shift FLOW`, `3 CLOCK`) as the **Live Circuit Lens** streams your active calldata and island altars run real read-only **`eval()` / `step()`** calls in **`2/2` dual-operator X Layer RPC consensus**.  
> Toggle **`RPC: LIVE` → `RPC: CUT`** anytime to sever the chain and verify fail-closed security.

---

<p align="center">
  <img src="docs/media/02-desktop-gameplay.png" alt="Desktop 1280x720 3D platforming on Island 01 with Live Circuit Lens and 4-form dock" width="49%">
  <img src="docs/media/stage-03-windmill.png" alt="Island 03 The Clockwork Windmill powered by live TapeOut processor #1" width="49%">
  <br>
  <em>Left: Island 01 (The Inverter Reef) with free 360° 3D movement &amp; Live Circuit Lens · Right: Island 03 (The Clockwork Windmill) with moving orbital sail carriages &amp; TapeRelay updraft</em>
</p>

<p align="center">
  <img src="docs/media/03-mobile-landscape-gameplay.png" alt="Mobile landscape 844x390 layout with separated thumbstick, Jump, 4-form dock, and compact Live Circuit Lens" width="32.5%">
  <img src="docs/media/04-gate-shatter-proof.png" alt="Live 2/2 consensus FABX #1 eval(0x00) -> 0x01 stage clear proof" width="32.5%">
  <img src="docs/media/stage-05-ember-core.png" alt="Island 05 The Ember Core twilight 62-gate 4-bit ALU peak" width="32.5%">
  <br>
  <em>Left: 844×390 mobile landscape touch UI · Middle: Live <code>2/2</code> <code>FABX #1 → 0x01</code> proof · Right: Island 05 twilight peak (62-gate 4-Bit ALU)</em>
</p>

<p align="center">
  <img src="docs/media/05-mobile-victory-receipt.png" alt="Verifiable Run Card with My4004 stateful step() proof, CLOCK OVERDRIVE perk, and TapeKit DeWEB badge" width="49%">
  <img src="docs/media/06-fail-closed-rpc-cut.png" alt="Fail-closed RPC CUT blocking offline altar clears with zero outbound RPC requests" width="49%">
  <br>
  <em>Left: Verifiable Run Card showing <code>My4004</code> stateful <code>step(1, 0x, 0x) → 0x01 · state 0x01</code> &amp; <code>CLOCK OVERDRIVE</code> · Right: Fail-closed <code>RPC: CUT</code> blocking progression offline</em>
</p>

---

## What Makes ETCH Stand Out

- **Real 3D Shapeshifting Platformer Physics (Zero Wallet Walls):** Guides **PIP** across 5 handcrafted sunlit-to-twilight islands with free 360° camera-relative turning, mid-air double jumps & 360° flips, grounded `0.42m` step-up, `0.65m` auto ledge-mantle, full orbit/pitch/zoom camera, moving windmill sail carriages, rising balloon ferries, copper low bars, breakable amber glass, and drawbridge weight levers.
- **Every TapeOut Chip (`#0–494`) Reshapes Gameplay & Verifies On-Chain:**
  - Selecting a processor queries `TAPEOUT_FACTORY.cpuAt(id)`, `name()`, and `circuitInfo(1)` directly on **X Layer Mainnet (`#196`)**, binding its live Circuit `#1` into **Island 03** (`step()` for sequential latched chips, `eval()` for combinational CPUs, or live TapeOut `XOR` when `#1` is unprogrammed).
  - **TapeOut Chip Hardware Perks** translate each chip's real `circuitInfo(1)` hardware specs into tangible movement traits:
    - **Latched silicon (`latches > 0`, e.g. `My4004 #1`, `XDOG #10`):** `CLOCK OVERDRIVE` (`+20%` thermal updraft & CLOCK mid-air puff).
    - **High-gate ALUs (`gates >= 20`, e.g. `RefBench`):** `WIDE BUS MAGNET` (`2.4m` pull radius on unsealed Bit-Dew orbs).
    - **Compact fast traces (`gates < 20, latches === 0`, e.g. `RTX #4`, `Xehemoth #2`, `Afterlight #494`):** `TURBO TRACE` (`+12%` run & `FLOW` slip speed).
- **Live Interactive Circuit Lens (`hud.ts`):** Compact top-left schematic pill shows an inline IEEE gate diagram (`NOT`, `NAND`, `D-Latch`, `XOR`, `ADD`, `ALU`) tinted to PIP's active form color, live hex calldata (`eval(0x00)` / `step(0x, 0x)`), and instant readiness state (`READY ✓`, `TRY DIE 0`, `TRY CLOCK ||`, `NEED RELAY`, `OFFLINE`).
- **7-Theme Adaptive Procedural Web Audio Soundtrack (`audio.ts`):** Zero-dependency lookahead Web Audio synthesizer generating custom coastal marimba/kalimba, clockwork 3/4 celesta waltz, sunset Rhodes funk, twilight synthwave, and celebratory title/victory themes plus dynamic fanfare ducking (`M` / toolbar mute) — **0 KB external audio**.
- **TapeKit §7 DeWEB & `2/2` Fail-Closed RPC Consensus:** Self-contained **`933,933`-byte (`~912 KiB`)** bundle across `11` local files (`45` `SiteRegistry` chunks `<= 24,000 B`), `./` relative paths, zero external assets/CDNs, and pinned-block dual-operator consensus across `https://rpc.xlayer.tech` and `https://xlayerrpc.okx.com`.

---

## On-Chain Architecture vs Client Computation

In line with X Layer TapeOut Accelerate guidelines:
- **Client-side (`Three.js` + Web Audio):** 60/120 Hz fixed-step 3D platformer physics, stylized cel-shaded world rendering, Live Circuit Lens UI, and procedural soundtrack synthesis run locally in the browser for responsive gameplay and `< 1 MB` portability.
- **On-chain (`X Layer Mainnet #196`):** Chip discovery (`TAPEOUT_FACTORY.cpuAt`, `name`, `circuitInfo`), real-time perk derivation (`latches` / `gates`), every island altar logic proof (`eval(uint256,bytes)` & stateful `step(uint256,bytes,bytes)`), dual-RPC pinned-block verification, and optional `personal_sign` Run Card stamping execute live against X Layer contracts — with **fail-closed** gating if RPC is cut or mismatched.

---

## Five-Island Circuit Course (Live X Layer Mainnet `196`)

| Island | Circuit &amp; Gate Count | Mainnet Address (`chainId: 196`) | Verification Call &amp; Solution |
|---|---|---|---|
| **01 · The Inverter Reef** | `FABX #1 · NOT` (3 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | Slip in `FLOW` under the low bar, smash glass &amp; flip drawbridge in **`DIE (2)`** → **`eval(1, 0x00) → 0x01`** (`SPARK` sends `0x01 → 0x00`, locked) |
| **02 · The Terraced Sluice** | `FABX #2 · NAND` (3 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | Scale sluice terraces in `SPARK` + `FLOW`, lower sluice ramp in **`DIE (2)`** → **`eval(2, 0x01) → 0x01`** |
| **03 · The Clockwork Windmill** | **Selected Processor `#1`** *(live `#0–494` or `RefBench`)* | Selected via `TAPEOUT_FACTORY.cpuAt(id)` (`0x1f09daefa827f02cbb40967cc91b259763760761`) or `TAPEOUT #1 XOR` (`0x839bdD6fa7A66416A609A735e11DE5411B98574e`) | **Latched (`My4004 #1`, `XDOG #10`):** ride updraft into altar in **`CLOCK (3)`** → **`step(1, 0x, 0x) → 0x01 · state 0x01`**.<br>**Combinational / `RefBench`:** charge the **TapeRelay** ring in `CLOCK`, then verify live **`eval(1, …)`**. |
| **04 · The Balloon Foundry** | `FABX #18 · Full Adder` (13 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | Float balloon thermals in `CLOCK`, slam skylight in `DIE`, clear altar in **`SPARK (1)`** / **`CLOCK (3)`** → **`eval(18, 0x07) → 0x03`** (`×3` score) |
| **05 · The Ember Core** | `FABX #12 · 4-Bit ALU` (62 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | With Islands 1–4 awake, shatter obsidian seal in `DIE`, ride thermal into Core → **`eval(12, 0x03 / 0x0a) → 0x08`** &amp; **Verifiable Run Card** |

---

## Controls

| Action | Keyboard / Mouse | Mobile Landscape Touch |
|---|---|---|
| Move &amp; Turn 360° | `W` `A` `S` `D` / Arrow Keys | Left-thumb analogue joystick |
| Jump / Air Double-Jump Flip / `DIE` Slam | `Space` (`×2` mid-air) | Right-thumb `JUMP` / `SLAM` button |
| Shapeshift (`SPARK 1` / `DIE 0` / `FLOW ~` / `CLOCK \|\|`) | `1`, `2`/`Q`, `Shift`/`4`, `3`/`E` | Bottom 4-form comic dock |
| Camera Orbit / Pitch / Zoom / Center | Mouse Drag / `J` `L` / `[` `]` / Wheel / `C` | Touch drag viewport |
| Reset Island / Toggle Music &amp; SFX / Fail-Closed RPC | `R` / `M` / Top-right `RPC` toggle | Top-right toolbar (`♪`, `R`, `RPC`, `HOME`) |

---

## Target Users, Go-To-Market &amp; Revenue Model

1. **Target Users &amp; How We Reach Them:**
   - *Who:* Desktop &amp; mobile casual 3D platformer players (zero Web3 onboarding friction), OKX X Layer ecosystem players, and TapeOut circuit authors/educators.
   - *Acquisition:* Instant logged-out playable link (`https://etch-psi.vercel.app`) distributed via X, Telegram, OKX Wallet Discover, embedded inside **TapeKit DeWEB** capsules (`< 1 MB`), and shareable processor challenges across all `495` chips.
2. **Proposed Revenue Model &amp; Long-Term Retention:**
   - *Daily Block-Seeded Speedruns &amp; Entry Pools:* A deterministic X Layer block selects each day's featured TapeOut chip and target par, supporting lightweight seasonal/daily tournament entry pools (small OKB/USDT protocol take-rate) with verifiable `S`-Rank &amp; `max ×8` combo receipts.
   - *Creator-Sponsored Tape-Out Course Packs:* Circuit designers &amp; ecosystem projects sponsor featured chip challenges and curated worlds, sharing entry/sponsorship fees with creators.
   - *Non-P2W Cosmetic Chassis Skins &amp; Verifiable Run Stamps:* Optional PIP colorways, cel trails, and commemoratively minted Run Cards — zero pay-to-win so free-to-play viral discovery stays unobstructed.

---

## Reproducible Verification &amp; Local Dev

```bash
pnpm install
pnpm run typecheck && pnpm run build
pnpm run qa:deweb       # TapeKit §7 check (933,933 B < 1.5 MB, 45 chunks <= 24 KB, ./ paths, zero external asset URLs)
pnpm run qa:journey     # Playwright J1 (home/movement/touch/portrait-playable), J2 (My4004 2/2 step+eval), J3 (receipt), J3! (RPC cut)
pnpm run qa:platformer  # Real 3D turn/double-jump/mantle/FLOW/DIE/moving-carriage + 429->1/2 & mismatch faults + Chip #200
pnpm run dev            # Vite dev server on http://127.0.0.1:4177
```

See [docs/JUDGES.md](docs/JUDGES.md) for the 60-second judge click-path + Foundry `cast call` commands and [docs/SUBMISSION.md](docs/SUBMISSION.md) for hackathon submission details.

---

Built for **OKX X Layer × TapeOut Accelerate** · Verified live on **X Layer Mainnet (`196`)**.
