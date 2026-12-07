# For Judges &amp; Automated Reviewers — ETCH v2 (Silicon Skyway)

**Live playable URL (logged-out, landscape-first):** https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech *(serves the self-contained static `dist/` DeWEB bundle)*  
**GitHub repository:** https://github.com/emmaGH1/etch  
**Hackathon:** OKX Build X Series × TapeOut Protocol (**X Layer TapeOut Accelerate**)

---

## 60-Second Verification Click-Path

1. **Open the live link logged-out** (desktop `16:9` or phone landscape `844×390`; portrait viewports receive a centered rotate-to-landscape card with an optional `PLAY IN PORTRAIT` fallback):
   - You open on the **SILICON SKYWAY** title view overlooking the 560m travertine skyway and **Fab X Core** monument, with `Processor loaded live from X Layer.` confirmed below the selector. Zero login, zero wallet popup, zero external asset fetches.
2. **Switch live processors on-chain (`#0–494`):**
   - Select **`My4004 · TapeOut #1`** from the dropdown (or enter any **`0–494`** chip ID and click **`LOAD CHIP`**).
   - ETCH calls `TAPEOUT_FACTORY.cpuAt(1)` (`0x1f09daefa827f02cbb40967cc91b259763760761` → `0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b`), `name()`, and `circuitInfo(1)` live on X Layer Mainnet (`#196`), updating the hardware badge to **`IN 0 | OUT 1 | LATCHES 2 | GATES 10`**.
3. **Hit `PLAY` and prove live X Layer `eval()` (Blocked `0x00` vs Pass `0x01`, `2/2` consensus):**
   - Stay in **`SIGNAL (1)`** and carve into **Gate 01 · Bus Terrace (`FABX #1 · NOT`)**:
     - The gate evaluates `eval(1, 0x01) → 0x00`, refuses to shatter, bounces your surfer back cleanly, and flashes top-center toast **`LOCKED · FABX #1 · eval(0x01) → 0x00`**.
   - Press **`2`** (or tap **`GROUND`**) and ride through **Gate 01**:
     - Top-center toast turns acid-lime **`2/2 CONSENSUS · FABX #1 → 0x01 · #...`**, shattering the hologram wall and lighting Golden Conduit 1 into **Fab X Core**.
4. **Clear Gate 02, Launch the `TapeRelay <| |>` Gap, and Execute Stateful `step()` on `My4004 #1`:**
   - **Gate 02 · Wafer Reef (`FABX #2 · NAND`):** Ride through in **`GROUND (2)`** (`eval(2, 0x01) → 0x01`).
   - Hit the full-width runway kicker (`250m`) across the lagoon jump gap through **`TapeRelay <| |>`.**
   - **Gate 03 · Copper Sails (`My4004 #1` LIVE):** Switch to **`CLOCK (3)`** (`3` key or tap **`CLOCK ||`**). Entering Gate 03 executes **`step(1, 0x, 0x)` (`0xe8281a1a`)** in **`2/2`** consensus against `0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b`, returning **`0x01`** and advancing on-chain latch state **`0x → 0x01`**.
5. **Multi-Bit Combinational Gates (`13`-Gate Adder &amp; `62`-Gate ALU) → Verifiable Run Card:**
   - **Gate 04 · X Yard (`FABX #18 · Full Adder`, 13 gates):** Enter in **`SIGNAL (1)`** or **`CLOCK (3)`** → **`eval(18, 0x07) → 0x03`** (`×3` score multiplier).
   - **Gate 05 · Fab X Core (`FABX #12 · 4-Bit ALU`, 62 gates):** With 4/4 conduits lit, glide into the Core arch → **`eval(12, 0x03 / 0x0a) → 0x08`** opens the golden doors, awakens the **TapeOut Wafer Globe**, and opens the **Verifiable Run Card** (`GRADE S/A/B`, exact calls, pinned blocks, `2/2` latencies, and the **`TapeKit §7 DeWEB · 100% ON-CHAIN · ZERO EXTERNAL ASSETS`** pill, plus optional EIP-1193 `personal_sign` stamp).
6. **Prove zero local faking (`RPC: CUT` Fail-Closed Test):**
   - Click **`RPC: LIVE`** in the top-right toolbar so it turns red **`RPC: CUT`** (or launch `?rpc=off`).
   - Ride into any locked gate: ETCH aborts in-flight jobs via its epoch token, issues **zero** network calls, keeps `0` conduits lit, and displays **`RPC CUT · FAIL-CLOSED · X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED`**.

---

## Claims, Source Code &amp; Reproducible Checks

| Claim | Source Code | Automated Check | Reproduce |
|---|---|---|---|
| Dynamic `#0–494` TapeOut chip loader (`cpuAt`, `name`, `circuitInfo`) + `2/2` dual-operator `eval(uint256,bytes)` (`0x934d06ea`) &amp; stateful `step(uint256,bytes,bytes)` (`0xe8281a1a`) at matching pinned blocks (`eth_chainId === 196`) | [`src/xlayer/tapeout.ts`](../src/xlayer/tapeout.ts) | `J2`, `J3` in [`checks/journey.mjs`](../checks/journey.mjs); full live run + `#173`/`#200` + `429→1/2` + consensus mismatch in [`checks/skyway.mjs`](../checks/skyway.mjs) | `node checks/journey.mjs && node checks/skyway.mjs` |
| Fail-closed on `RPC: CUT`, `?rpc=off`, or consensus mismatch (zero fallback, epoch abort cancels mid-flight 2-operator scans) | [`src/xlayer/tapeout.ts`](../src/xlayer/tapeout.ts), [`src/game.ts`](../src/game.ts) | `J3!` in [`checks/journey.mjs`](../checks/journey.mjs) &amp; fault suite in [`checks/skyway.mjs`](../checks/skyway.mjs) | `node checks/journey.mjs && node checks/skyway.mjs` |
| **TapeKit §7 DeWEB** compliance (`937,768 bytes` &lt; 1.5 MB, 11 files, `44` `SiteRegistry` chunks ≤ 24,000 B, `./` relative paths, zero external asset/font URLs, RPC allowlist only) | [`vite.config.ts`](../vite.config.ts), [`index.html`](../index.html), [`src/style.css`](../src/style.css) | [`scripts/deweb-check.mjs`](../scripts/deweb-check.mjs) | `node scripts/deweb-check.mjs` |
| Landscape-first 1-of-1 UI, non-overlapping touch controls, `W`/`A` carving, kicker jump across sky-gap, rotate-to-landscape gate | [`src/hud.ts`](../src/hud.ts), [`src/style.css`](../src/style.css), [`src/main.ts`](../src/main.ts) | `J1` in [`checks/journey.mjs`](../checks/journey.mjs) &amp; [`checks/skyway.mjs`](../checks/skyway.mjs) | `node checks/journey.mjs && node checks/skyway.mjs` |

> **Security note:** `window.__GAME_QA__` is excluded from normal end-user production sessions in [`src/main.ts`](../src/main.ts) and attaches only in Vite dev mode, `navigator.webdriver` automation, or explicit `?qa=1`.

---

## Live On-Chain Infrastructure (X Layer Mainnet `chainId: 196`)

- **Operator RPC 1:** `https://rpc.xlayer.tech` (CORS enabled; verified `eth_chainId === 0xc4`)
- **Operator RPC 2:** `https://xlayerrpc.okx.com` (queried concurrently at the shared pinned block for `2/2` consensus)
- **Fab X Factory:** `0x82935793a854fA2F2e8A9d2B3F17BbfBf81D6C05`
  - **`RefBench` (`cpuAt(0)`):** `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C`
  - Course circuits: `#1` (`NOT`, 3 gates), `#2` (`NAND`, 3 gates), `#18` (`Full Adder`, 13 gates), `#12` (`4-Bit ALU`, 62 gates)
- **TapeOut Factory:** `0x1f09daefa827f02cbb40967cc91b259763760761` (**495 processors**, `cpuAt(0..494)`)
  - **`OnlyTestXLayer` (`cpuAt(0)`):** `0x839bdD6fa7A66416A609A735e11DE5411B98574e` (`#1 XOR`)
  - **`My4004` (`cpuAt(1)`):** `0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b` (`#1`: `0 in, 1 out, 2 latches, 10 gates`, `step()`)
  - Additional featured chips: `Xehemoth #2` (`0xE0EF4FffD869cBD24b2F83E6d2d83109937E05ff`), `RTX #4` (`0x68f65046fDEab90d8dB376C27B5E6AE159d240cc`), `XDOG #10` (`0x5CA58d1ee9BABf7C716E55a37A6f2e780250a1ba`), `Afterlight #494` (`0xeb8fd696dB3659713FDfcd582D676ecFac688fc1`)

Independently verify **Gate 05 (`FABX #12` 62-Gate ALU)** and **Gate 03 (`My4004 #1` stateful `step()`)** from any terminal with Foundry:

```bash
# Gate 05 · Fab X Core (62-gate 4-bit ALU): eval(12, 0x03) -> 0x08
cast call 0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C \
  "eval(uint256,bytes)(bytes)" 12 0x03 \
  --rpc-url https://rpc.xlayer.tech

# Gate 03 · My4004 #1 (stateful latch oscillator): step(1, 0x, 0x) -> (0x01, 0x01)
cast call 0x0565EA48CA41Ae559d8d491dbb0a9ec945DB551b \
  "step(uint256,bytes,bytes)(bytes,bytes)" 1 0x 0x \
  --rpc-url https://xlayerrpc.okx.com
```

## Full Local Verification Suite

```bash
pnpm install
pnpm typecheck && pnpm build
pnpm qa:deweb
pnpm qa:journey
node checks/skyway.mjs
```
