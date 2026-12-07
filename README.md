<p align="center">
  <img src="docs/media/01-desktop-terrace.png" alt="ETCH — Sunlit 5-Zone Silicon Foundry Valley on X Layer" width="100%">
</p>

<h3 align="center">Sunlit 3D Open-World Action-Logic Game Verified Live on X Layer Mainnet &amp; TapeOut Circuits</h3>

<p align="center">
  <a href="https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech"><b>▶ Play ETCH Live (Logged-Out, Landscape-First)</b></a> ·
  <a href="docs/JUDGES.md">Judges Start Here (60s Proof)</a> ·
  <a href="#long-term-commercialization--retention">Commercialization Model</a>
</p>

> **Play in 15 seconds (no login, no wallet):**  
> **①** Glide to the glowing pad on Bus Terrace · **②** Press **`2`** (or tap **`LOW`**) · **③** Press **`F`** (or tap **`ACT`**) → a live read-only **X Layer Mainnet (`#196`)** `eval()` call lights **Bus Line 1**.  
> Click **`RPC: LIVE` → `RPC: CUT`** anytime to sever the chain and watch verification fail closed.

---

**ETCH** puts you on a hovering copper-and-lime bus disc across a five-zone Mediterranean silicon foundry valley inside a **~897 KB `TapeKit §7` 100% on-chain DeWEB** bundle — zero backend server, zero wallet walls, and zero external assets. Every glowing pad executes live zero-gas `eval(uint256,bytes)` (`0x934d06ea`) calls against frozen **Fab X** and **TapeOut** processor contracts on **X Layer Mainnet (`chainId: 196`)**, verified with `eth_chainId` (`0xc4`) and pinned block numbers.

<p align="center">
  <img src="docs/media/03-proof-frame-eval.png" alt="Live FABX #1 NOT eval(0x00) -> 0x01 lighting Bus Line 1 on X Layer Mainnet" width="32.5%">
  <img src="docs/media/05-fail-closed-rpc-cut.png" alt="Fail-closed RPC CUT state refusing to unlock without X Layer RPC" width="32.5%">
  <img src="docs/media/04-mobile-landscape-receipt.png" alt="Mobile landscape Verifiable Run Receipt after awakening Fab X Core" width="32.5%">
  <br>
  <em>Left: Live X Layer <code>FABX #1 NOT · eval(0x00) → 0x01</code> lighting Bus Line 1 · Middle: <code>RPC: CUT</code> failing closed with zero network calls · Right: 844×390 mobile landscape Run Receipt</em>
</p>

---

## Why X Layer × TapeOut Needed This Game

- **Real on-chain truth tables drive gameplay:** Switching between **`HIGH (1)`**, **`LOW (0)`**, and **`CLOCK (||)`** changes both your hover-disc physics and the exact hex input byte sent to frozen **X Layer (`#196`)** logic gates. Wrong states return real on-chain `0x00` bytes and stay locked; solving the gate returns `0x01` and ignites a golden bus line into **05 · Fab X Core**.
- **Provably fail-closed (`RPC: CUT`):** Cutting RPC via the top-right toggle (or `?rpc=off`) aborts pending jobs, issues zero outbound calls, and refuses to unlock (`X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED`).
- **100% `TapeKit §7` DeWEB-ready:** Total `dist/` is **~897 KB** (~192 KB gzipped JS) across 11 files — relative `./` asset paths, self-hosted WOFF/WOFF2 fonts, inline SVG marks, procedural Three.js shaders/textures, and **zero external CDN or media URLs**.
- **Landscape-first phone & desktop ergonomics:** Opens playable immediately on desktop (`16:9`) or phone landscape (`844×390`) with compact HUD scaling, octagon thumbstick + `JUMP`/`SLAM` controls, and a smart rotate-to-landscape gate (with portrait fallback).

<p align="center">
  <img src="docs/media/02-mobile-landscape-terrace.png" alt="Mobile landscape layout at 844x390 with unobstructed center view and thumb controls" width="78%">
</p>

---

## Five-Zone Silicon Foundry Journey (Live X Layer Mainnet `196`)

| Zone | Landmark | Processor &amp; Circuit | Mainnet Contract (`chainId: 196`) | Truth-Table Unlock |
|---|---|---|---|---|
| **01** | **Bus Terrace** | `FABX #1 · NOT` | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | Glowing pad in **`LOW (0)`** → `eval(0x00) → 0x01` |
| **02** | **Wafer Reef** | `FABX #2 · NAND` | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | Cross copper causeway, glowing pad in **`LOW (0)`** → `eval(0x01) → 0x01` |
| **03** | **Copper Sails** | `TAPEOUT #1 · XOR` (`#1.2.0`) | `0x839bdD6fa7A66416A609A735e11DE5411B98574e` | `XOR` unlocks whenever bits differ: dash **`CLOCK (||)`** through **TapeRelay `<\| \|>`** &amp; solve in **`LOW (0)`** (`eval(0x02) → 0x01`), or glide direct &amp; solve in **`HIGH (1)`** (`eval(0x01) → 0x01`) |
| **04** | **X Yard** | `FABX #3 · AND` | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | Tag glowing **Terminal A**, carve the `X \|\|` bowl to **Terminal B** in **`HIGH (1)`** → `eval(0x03) → 0x01` |
| **05** | **Fab X Core** | `FABX #4 · OR` | `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C` | With 4/4 bus lines lit, glide into the archway → `eval(0x03) → 0x01` awakens the **TapeOut Wafer Globe** |

---

## Controls

| Action | Keyboard / Mouse | Mobile Landscape Touch |
|---|---|---|
| Move &amp; Carve | `WASD` / Arrow keys | Left-thumb octagon joystick |
| Jump / `LOW` Ground Slam | `Space` (twice or mid-air in `LOW`) | `JUMP` / `SLAM` button |
| Switch State (`HIGH 1` / `LOW 0` / `CLOCK \|\|`) | `1`, `2`, `3` or `Q` / `E` | Bottom tactile hardware dock |
| Trigger Pad / Verify On-Chain | `F` / `Enter` / `LOW` Slam impact | `ACT` / `SLAM` button |
| Orbit Camera | Drag right half of screen (or right-click drag) | Drag right half of screen |
| Respawn / Fail-Closed Cut Test | `R` / Top-right `RPC: LIVE` button | Top-right toolbar buttons |

---

## Long-Term Commercialization &amp; Retention

1. **Daily On-Chain Circuit Seed:** A daily deterministic seed derived from recent X Layer block hashes reconfigures which TapeOut circuits govern valley pads, turning static logic gates into fresh daily speedrun challenges hosted on DeWEB with zero backend infrastructure cost.
2. **Creator Foundry Loops ("Playable Tape-Outs"):** Circuit engineers publishing verified processors on Fab X &amp; TapeOut can bind custom logic puzzles into community island packs — pairing optional timed tournament entry pools and commemorative disc skin mints (e.g., 80% circuit creator / 20% protocol treasury split).
3. **Sponsored Protocol Islands on DeWEB:** X Layer DeFi and consumer protocols can commission self-contained branded islands inside the `< 1.5 MB` valley (with diegetic quests and optional wallet receipts), creating high-engagement logged-out onboarding funnels directly on DeWEB.

---

## Reproducible Verification &amp; Local Dev

```bash
pnpm install
pnpm typecheck && pnpm build
pnpm qa:deweb       # Verifies TapeKit §7 (< 1.5 MB, ./ relative paths, zero external asset/CSS URLs)
pnpm qa:journey     # Runs Playwright J1 (movement + layout), J2 (live mainnet), J3 (receipt), J3! (fail-closed RPC cut)
pnpm dev            # Local Vite dev server on http://127.0.0.1:4177
```

*(Note: `https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech` is served directly from the static DeWEB `dist/` output so you can play immediately or host `dist/` on any TapeKit DeWEB canister.)*

See [docs/JUDGES.md](docs/JUDGES.md) for the 60-second judge verification script and direct Foundry `cast call` commands.

---

Built for **OKX X Layer × TapeOut Accelerate** · Verified live on **X Layer Mainnet (`196`)**.
