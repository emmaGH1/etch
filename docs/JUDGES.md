# For Judges &amp; Automated Reviewers — ETCH v3

- **Live Playable Production URL (Vercel, logged-out, landscape-first):** https://etch-psi.vercel.app
- **GitHub Repository:** https://github.com/emmaGH1/etch
- **Hackathon:** OKX Build X Series × TapeOut Protocol (**X Layer TapeOut Accelerate**)
- **DeWEB Bundle Footprint (`pnpm run qa:deweb`):** `933,933` bytes (`11` local files, `45` `SiteRegistry` chunks `<= 24,000 B`, zero external asset URLs)

---

## 60-Second Verification Click-Path

1. **Open https://etch-psi.vercel.app logged-out** (desktop `16:9` or mobile landscape/portrait — zero rotate lock; tapping **`PLAY`** on mobile requests landscape fullscreen automatically):
   - Opens on the full-bleed Absolum-inspired Home Screen overlooking the sunlit **01 · The Inverter Reef** harbor with hero **PIP**, vertical menu (`◆ PLAY`, `◇ CHIPS`, `◇ HOW TO PLAY`, `◇ AUDIO: ON/OFF`), and bottom-left active processor badge (`RefBench · 62 GATES · WIDE BUS MAGNET`).
2. **Switch live TapeOut processors (`#0–494`) and see real hardware perks change:**
   - Click **`◇ CHIPS`** (or the bottom-left chip bar), pick **`My4004 · TapeOut #1`** (or enter any integer `0–494` and hit **`LOAD CHIP`**).
   - ETCH calls `TAPEOUT_FACTORY.cpuAt(1)` (`0x1f09daefa827f02cbb40967cc91b259763760761` → `0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b`), `name()`, and `circuitInfo(1)` live on X Layer Mainnet (`#196`), updating specs to **`IN 0 | OUT 1 | LATCH 2 | GATES 10`** and switching PIP's hardware perk to **`CLOCK OVERDRIVE · LATCH · +20% FLOAT`**.
3. **Hit `PLAY` and watch Live Circuit Lens + `2/2` Mainnet `eval()` in action:**
   - Adaptive procedural island music begins (toggle anytime with `M` or toolbar **`♪`**).
   - **Island 01 (`FABX #1 · NOT`, 3 gates):**
     - Move in free 360° 3D (`WASD` + `Space ×2` double-jump flip), press `Shift` to morph **`FLOW`** and slip under the low copper bar, press `2` (`DIE`) to smash amber glass and tilt the drawbridge lever.
     - Notice the top-left **Live Circuit Lens** dynamically updating with PIP's form (`eval(0x01) [TRY DIE 0]` → `eval(0x00) [READY ✓]`).
     - Enter Altar 01 as `SPARK (1)` → bounces cleanly (`LOCKED · FABX #1 · eval(0x01) → 0x00`). Switch to `DIE (2)` → **`2/2 CONSENSUS · FABX #1 → 0x01`**, opening Island 02!
4. **Island 02 → Island 03 Stateful `step()` on `My4004 #1`:**
   - **Island 02 (`FABX #2 · NAND`):** Clear in `DIE (2)` (`eval(2, 0x01) → 0x01`).
   - **Island 03 (`The Clockwork Windmill`):** Switch to **`CLOCK (3)`** (`3` key), ride the thermal jet boosted by `My4004 #1`'s `CLOCK OVERDRIVE`, and touch the Altar to execute live **`step(1, 0x, 0x)` (`0xe8281a1a`)** in **`2/2` consensus**, returning **`0x01`** and advancing on-chain latch state **`0x → 0x01`**.
5. **Island 04 (`13`-Gate Adder) &amp; Island 05 (`62`-Gate ALU) → Verifiable Run Card:**
   - **Island 04 (`FABX #18 · Full Adder`):** Clear in `SPARK (1)` / `CLOCK (3)` → **`eval(18, 0x07) → 0x03`** (`×3` score).
   - **Island 05 (`FABX #12 · 4-Bit ALU`):** Slam obsidian seal in `DIE`, soar in `CLOCK`, and awaken the **Fab X Core** → **`eval(12, 0x03 / 0x0a) → 0x08`** opens the **Verifiable Run Card** (`GRADE S/A/B`, exact calls, pinned blocks, `2/2` latencies, `CLOCK OVERDRIVE`, **`TapeKit §7 DeWEB`** badge, plus optional `personal_sign` stamp).
6. **Verify Fail-Closed Behavior (`RPC: CUT`):**
   - Click **`RPC: LIVE`** → red **`RPC: CUT`** (or launch `?rpc=off`). Attempting any locked gate issues **zero** outbound requests and shows **`RPC CUT · FAIL-CLOSED · X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED`**.

---

## Claims, Source Map &amp; Reproducible Automated Checks

| Judging Criterion / Technical Claim | Code Location | Automated Verification | Command |
|---|---|---|---|
| `#0–494` dynamic chip loader + `2/2` dual-operator `eval()` &amp; stateful `step()` on pinned blocks (`chainId === 196`) | [`src/xlayer/tapeout.ts`](../src/xlayer/tapeout.ts) | `J2`, `J3` in [`checks/journey.mjs`](../checks/journey.mjs); fault injection (`429→1/2`, mismatch) + Chip `#200` in [`checks/platformer.mjs`](../checks/platformer.mjs) | `pnpm run qa:journey && pnpm run qa:platformer` |
| Fail-closed `RPC: CUT` / `?rpc=off` with epoch abort &amp; zero fallback spoofing | [`src/xlayer/tapeout.ts`](../src/xlayer/tapeout.ts), [`src/game.ts`](../src/game.ts) | `J3!` in [`checks/journey.mjs`](../checks/journey.mjs) &amp; fault suite in [`checks/platformer.mjs`](../checks/platformer.mjs) | `pnpm run qa:journey` |
| Live hardware perks (`CLOCK OVERDRIVE`, `WIDE BUS MAGNET`, `TURBO TRACE`) + Interactive Circuit Lens + 7-theme adaptive music | [`src/types.ts`](../src/types.ts), [`src/physics.ts`](../src/physics.ts), [`src/hud.ts`](../src/hud.ts), [`src/audio.ts`](../src/audio.ts) | Verified in live Playwright 3D runs (`qa:journey`, `qa:platformer`, title &amp; receipt inspection) | `pnpm run qa:platformer` |
| **TapeKit §7 DeWEB** (`933,933` bytes `< 1.5 MB`, `45` chunks `<= 24,000 B`, `./` paths, zero external assets) | [`vite.config.ts`](../vite.config.ts), [`index.html`](../index.html), [`src/style.css`](../src/style.css) | [`scripts/deweb-check.mjs`](../scripts/deweb-check.mjs) | `pnpm run qa:deweb` |
| Full 3D movement (360° turn, double jump, `FLOW` slip, `DIE` slam/lever, moving carriages), mobile `844×390` touch UI &amp; portrait-playable home | [`src/physics.ts`](../src/physics.ts), [`src/hero.ts`](../src/hero.ts), [`src/hud.ts`](../src/hud.ts) | `J1` in [`checks/journey.mjs`](../checks/journey.mjs) &amp; Suite 1 in [`checks/platformer.mjs`](../checks/platformer.mjs) | `pnpm run qa:journey && pnpm run qa:platformer` |

> **Security note:** `window.__GAME_QA__` is excluded from normal end-user production sessions in [`src/main.ts`](../src/main.ts) and attaches only in Vite dev mode, `navigator.webdriver` automation, or explicit `?qa=1`.

---

## Live On-Chain Contracts (X Layer Mainnet `chainId: 196`)

- **Operator RPC 1:** `https://rpc.xlayer.tech` (`eth_chainId === 0xc4`)
- **Operator RPC 2:** `https://xlayerrpc.okx.com` (queried in parallel at pinned `min(headA, headB)` block)
- **Fab X Factory:** `0x82935793a854fA2F2e8A9d2B3F17BbfBf81D6C05`
  - **`RefBench` (`cpuAt(0)`):** `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C`
  - **Circuits Used:** `#1` (`NOT`, 3 gates), `#2` (`NAND`, 3 gates), `#18` (`Full Adder`, 13 gates), `#12` (`4-Bit ALU`, 62 gates)
- **TapeOut Factory:** `0x1f09daefa827f02cbb40967cc91b259763760761` (**495 processors**, `cpuAt(0..494)`)
  - **`OnlyTestXLayer` (`cpuAt(0)`):** `0x839bdD6fa7A66416A609A735e11DE5411B98574e` (`Circuit #1 XOR`)
  - **`My4004` (`cpuAt(1)`):** `0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b` (`Circuit #1`: `0 in, 1 out, 2 latches, 10 gates`, `step()`)
  - **Featured chips:** `Xehemoth #2` (`0xE0EF4FffD869cBD24b2F83E6d2d83109937E05ff`), `RTX #4` (`0x68f65046fDEab90d8dB376C27B5E6AE159d240cc`), `XDOG #10` (`0x5CA58d1ee9BABf7C716E55a37A6f2e780250a1ba`), `Afterlight #494` (`0xeb8fd696dB3659713FDfcd582D676ecFac688fc1`)

Verify independently from any terminal with Foundry:

```bash
# Island 05 · Fab X Core (62-gate 4-bit ALU): eval(12, 0x03) -> 0x08
cast call 0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C \
  "eval(uint256,bytes)(bytes)" 12 0x03 \
  --rpc-url https://rpc.xlayer.tech

# Island 03 · My4004 #1 (stateful latch oscillator): step(1, 0x, 0x) -> (0x01, 0x01)
cast call 0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b \
  "step(uint256,bytes,bytes)(bytes,bytes)" 1 0x 0x \
  --rpc-url https://xlayerrpc.okx.com
```
