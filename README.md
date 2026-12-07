<p align="center">
  <img src="docs/media/01-title-valley.png" alt="ETCH — Silicon Skyway overlooking Gate 05 and the sunlit Fab X Core on X Layer" width="100%">
</p>

<h3 align="center">560m 3D Hover-Surf Silicon Skyway Verified Live Across All 495 X Layer TapeOut Processors</h3>

<p align="center">
  <a href="https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech"><b>▶ Play ETCH Live (Logged-Out, Landscape-First)</b></a> ·
  <a href="docs/JUDGES.md">Judges Start Here (60s Proof)</a> ·
  <a href="#long-term-commercialization--retention">Commercialization Model</a>
</p>

> **Play in 15 seconds (no login, no wallet):**  
> **①** Pick any featured chip (`RefBench`, `My4004 #1`, `RTX #4`, `XDOG #10`, `Xehemoth #2`, `Afterlight #494`) or enter any **`#0–494`** TapeOut processor ID · **②** Hit **`PLAY`** · **③** Carve through the 560m Mediterranean skyway (`A`/`D` carve, `W` throttle, `Space` jump, `1`/`2`/`3` shift `SIGNAL`/`GROUND`/`CLOCK`) as every gate runs live read-only **X Layer Mainnet (`#196`)** `eval()` and `step()` calls checked by **`2/2` dual-operator RPC consensus**.  
> Click **`RPC: LIVE` → `RPC: CUT`** anytime to sever the chain and watch verification fail closed.

---

**ETCH (v2 — Silicon Skyway)** drops an athletic hover-surfer onto a 560-metre sweeping travertine-and-copper viaduct suspended above sunlit Mediterranean waters inside a **~938 KB `TapeKit §7` 100% on-chain DeWEB** build — zero backend server, zero wallet walls, and zero external asset URLs. Gate 03 dynamically binds to **any of the 495 live TapeOut processors** (`0x1f09daefa827f02cbb40967cc91b259763760761`) alongside **Fab X RefBench** (`0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C`), turning multi-bit combinational logic (`eval`) and stateful latch oscillators (`step`) on **X Layer Mainnet (`chainId: 196`)** into playable high-speed courses.

<p align="center">
  <img src="docs/media/02-desktop-gameplay.png" alt="Desktop hover-surf gameplay on Silicon Skyway approaching Gate 01" width="49%">
  <img src="docs/media/03-mobile-landscape-gameplay.png" alt="Mobile landscape 844x390 layout with unobstructed center viewport and thumb controls" width="49%">
  <br>
  <em>Top: Desktop 1280×720 skyway carving with phase dock &amp; live block indicator · Bottom: 844×390 mobile landscape with separated octagon thumbstick, phase dock, and Jump control</em>
</p>

<p align="center">
  <img src="docs/media/04-gate-shatter-proof.png" alt="Live 2/2 consensus Gate 01 FABX #1 NOT eval(0x00) -> 0x01 shatter proof" width="32.5%">
  <img src="docs/media/06-fail-closed-rpc-cut.png" alt="Fail-closed RPC CUT state refusing to open gates offline" width="32.5%">
  <img src="docs/media/05-mobile-victory-receipt.png" alt="Mobile landscape Verifiable Run Card with My4004 step() latch state and TapeKit DeWEB badge" width="32.5%">
  <br>
  <em>Left: Live <code>2/2</code> <code>FABX #1 → 0x01</code> shatter proof · Middle: <code>RPC: CUT</code> failing closed with zero network requests · Right: Mobile Verifiable Run Card showing <code>My4004</code> stateful <code>step(1, 0x, 0x) → 0x01 · state 0x01</code></em>
</p>

---

## Why X Layer × TapeOut Needed This Game

- **Every TapeOut chip (`#0–494`) is a playable level:** Loading a chip queries `cpuAt(uint256)` (`0x4bc7cbbd`), `name()` (`0x06fdde03`), and `circuitInfo(1)` (`0x084d60f1`) directly from X Layer Mainnet, shapes the track's subtle banking seed, and wires Circuit `#1` straight into **Gate 03 · Copper Sails**.
- **Real multi-bit `eval()` & stateful `step()` mechanics:**
  - Shifting between **`SIGNAL (1)`**, **`GROUND (2)`**, and **`CLOCK (3)`** changes both surfer physics (high jump + lighter gravity in `SIGNAL`, 4.8m orb magnet + air slam in `GROUND`, turbo 36 m/s + laser phase-dash in `CLOCK`) and the live calldata arguments sent to X Layer.
  - Stateless chips run `eval(uint256,bytes)` (`0x934d06ea`) up to 62-gate 4-bit ALUs; sequential chips with hardware latches like **`My4004 #1`** and **`XDOG #10`** execute **`step(uint256,bytes,bytes)` (`0xe8281a1a`)**, advancing their actual on-chain latch register (`state: 0x → 0x01`) mid-run.
- **TapeKit Dual-Operator `2/2` RPC Consensus (fail-closed):** Both `https://rpc.xlayer.tech` and `https://xlayerrpc.okx.com` are queried in parallel against the same pinned `eth_blockNumber` tag (`min(headA, headB)` after confirming `eth_chainId === 0xc4`). Rate-limit/transient faults degrade transparently to `1/2`, conflicting outputs throw `RPC CONSENSUS MISMATCH`, and **`RPC: CUT`** (`?rpc=off` or toolbar toggle) aborts in-flight jobs, issues **zero** outbound calls, and bounces closed gates shut.
- **100% `TapeKit §7` DeWEB-compliant (`937,768 bytes`, 44 chunks):** 11 local files (`204.76 KB` gzipped JS), relative `./` asset paths, self-hosted `Space Grotesk` + `JetBrains Mono` fonts, procedural Three.js stylized-PBR materials/shaders, zero external CDNs or runtime media fetches, and a reproducible SHA-256 + `SiteRegistry.putFile` / `appendChunk` (`<= 24,000 B`) chunk manifest.

---

## Five-Gate Silicon Skyway Course (Live X Layer Mainnet `196`)

| Station | Landmark &amp; Circuit | Mainnet Address (`chainId: 196`) | Verification Call &amp; Solution |
|---|---|---|---|
| **90m · Gate 01** | **Bus Terrace** · `FABX #1 · NOT` (3 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | **`GROUND (2)`** → `eval(1, 0x00) → 0x01` (`SIGNAL` sends `0x01 → 0x00`, blocked) |
| **195m · Gate 02** | **Wafer Reef** · `FABX #2 · NAND` (3 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | **`GROUND (2)`** → `eval(2, 0x01) → 0x01` (`SIGNAL`/`CLOCK` send `0x03 → 0x00`, blocked) |
| **250–274m** | **TapeRelay `<\| \|>` Sky-Gap** | — | Full-width launch kicker shoots rider through the relay ring (`BUS BIT A = 1`) |
| **310m · Gate 03** | **Copper Sails** · **Selected Processor `#1`** *(live `#0–494` or `RefBench`)* | Selected via `TAPEOUT_FACTORY.cpuAt(id)` (`0x1f09daefa827f02cbb40967cc91b259763760761`) or `TAPEOUT #1 XOR` (`0x839bdD6fa7A66416A609A735e11DE5411B98574e`) | **Latched chips (`My4004 #1`, `XDOG #10`):** enter in **`CLOCK (3)`** → `step(1, 0x, 0x) → 0x01` (`state 0x01`).<br>**Combinational (`RTX #4`, `Xehemoth #2`, `Afterlight #494`, custom `#id`):** live `eval(1, …)`.<br>**`RefBench` / `#0` / unprogrammed (`#173`):** live `TAPEOUT #1 XOR` (`eval(1, 0x02) → 0x01` in **`GROUND (2)`** after charging TapeRelay). |
| **425m · Gate 04** | **X Yard** · `FABX #18 · Full Adder` (13 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | **`SIGNAL (1)`** or **`CLOCK (3)`** → `eval(18, 0x07) → 0x03` (`×3` score multiplier; `GROUND` → `0x00`) |
| **535m · Gate 05** | **Fab X Core** · `FABX #12 · 4-Bit ALU` (62 gates) | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | With 4/4 bus conduits lit, glide in (any phase) → `eval(12, 0x03 / 0x0a) → 0x08` opens the gold doors, awakens the **TapeOut Wafer Globe**, and presents the **Verifiable Run Card** (`S/A/B` grade) |

---

## Controls

| Action | Keyboard | Mobile Landscape Touch |
|---|---|---|
| Carve Lanes &amp; Throttle / Brake | `A` / `D`, `W` / `S` (or Arrow keys) | Left-thumb octagon joystick |
| Jump / `GROUND` Air-Slam | `Space` | Right-thumb `JUMP` / `SLAM` button |
| Switch Phase (`SIGNAL 1` / `GROUND 0` / `CLOCK \|\|`) | `1`, `2`, `3` | Bottom tactile phase dock |
| Start Run / Restart | `Enter` (title) / `R` (in-run) | `PLAY` CTA / top-right `CHIPS` |
| Toggle Fail-Closed RPC Cut | Top-right `RPC: LIVE` / `RPC: CUT` button | Top-right `RPC` toggle |

---

## Long-Term Commercialization &amp; Retention

1. **Daily Block-Seeded Speedruns Across 495 Processors:** A deterministic X Layer block hash selects each day's featured TapeOut chip and target gate score (`S`-rank par + `max ×8` orb combo), refreshing playable on-chain puzzles daily at zero backend cost.
2. **Playable Tape-Out Packs &amp; Creator Splits:** Hardware designers deploying new TapeOut circuits on X Layer can sponsor custom course packs with optional commemorative board skins or leaderboard entry fees split between the circuit author and protocol treasury.
3. **Zero-Friction DeWEB Protocol Onboarding:** Because the full 3D WebGL experience fits under **~938 KB** (`44` `SiteRegistry` chunks) with instant logged-out play and optional `personal_sign` run cards, ecosystem dApps can host interactive circuit showcases directly inside TapeKit DeWEB capsules.

---

## Reproducible Verification &amp; Local Dev

```bash
pnpm install
pnpm typecheck && pnpm build
pnpm qa:deweb       # Verifies TapeKit §7 (< 1.5 MB, ./ relative paths, zero external URLs) + prints 44-chunk SHA-256 manifest
pnpm qa:journey     # Playwright J1 (title block + steering + touch + portrait), J2 (My4004 2/2 step+eval), J3 (receipt), J3! (fail-closed)
node checks/skyway.mjs   # Full uninterrupted run + 429->1/2 & mismatch fault tests + chips #173 / #200 + touch + rpc=off
pnpm dev            # Local Vite dev server on http://127.0.0.1:4177
```

*(Preview URL `https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech` serves the static `dist/` output directly. Run `pnpm qa:deweb --json` for a machine-readable `SiteRegistry.putFile` / `appendChunk` deployment manifest.)*

See [docs/JUDGES.md](docs/JUDGES.md) for the 60-second judge verification walk-through and Foundry `cast call` proof commands.

---

Built for **OKX X Layer × TapeOut Accelerate** · Verified live on **X Layer Mainnet (`196`)**.
