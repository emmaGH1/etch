# For Judges & Automated Reviewers — ETCH

**Live playable URL (logged-out, landscape-first):** https://4177-agq3ndu665es5t4nn6gjyv7wca.instabox.tech *(sandbox port preview; build is self-contained static DeWEB assets)*  
**GitHub repository:** https://github.com/emmaGH1/etch  
**Hackathon:** OKX Build X Series × TapeOut Protocol (**X Layer TapeOut Accelerate**)

---

## 60-Second Verification Click-Path

1. **Open the live link logged-out** (desktop `16:9` or phone landscape — portrait phones receive a 1-tap `Enter Landscape Fullscreen` gate plus a portrait fallback):  
   You spawn on **01 · BUS TERRACE** overlooking all five sunlit landmarks across Silicon Foundry Valley with a live **X Layer Mainnet (`#196`)** block pill (`DeWEB · X LAYER #196 · #<block>`). Zero login, zero wallet popups, zero external asset fetches.
2. **Prove live X Layer Mainnet `eval()` (Negative → Positive):**  
   - Ride to the glowing pad in **01 · BUS TERRACE** while in `HIGH (1)` and press `F` (`ACT`/`SLAM` on touch).  
   - Top-center toast card renders cleanly:  
     - Badge: **`0x00 · LOCKED`**  
     - Gate & call: **`FABX #1 NOT`** · `0x265E…653C` · **`eval(0x01) → 0x00`**  
     - Hint: **`NOT(1)=0 · SWITCH TO LOW (0)`**  
   - Switch to **`LOW (0)`** (`2` key or tap `LOW`) and press `F` (`ACT`).  
   - Toast turns **acid-lime**:  
     - Badge: **`VERIFIED · BUS LINE LIT`**  
     - Gate & call: **`FABX #1 NOT`** · `eval(0x00) → 0x01` · `BLOCK #<live> · 0 GAS`  
     - Hint updates on the ground pad to **`✓ NOT GATE LIT · CROSS THE COPPER CAUSEWAY TO WAFER REEF`**, and Golden Bus Line 1 lights all the way into **05 · Fab X Core**.
3. **Prove zero local faking (Fail-Closed `RPC: CUT` test):**  
   - Click **`RPC: LIVE`** in the top-right toolbar so it flips to red **`RPC: CUT`** (or open `?rpc=off` directly).  
   - Ride to any locked glowing pad (e.g. **02 · WAFER REEF**) and press `F` (`ACT`).  
   - ETCH verifies `rpcCut` before calling any transport, issues **zero** network requests, keeps `0` lines lit, and shows:  
     - Badge: **`RPC CUT · FAIL-CLOSED`**  
     - Call & hint: **`eval(0x..) → ✕ NO CALL`** · **`X LAYER RPC OFFLINE · CIRCUIT UNVERIFIED`**.  
   - Click **`RPC: CUT`** again to reconnect cleanly (`RPC: LIVE` re-verifies `eth_chainId === 196`).
4. **Complete All 4 Bus Lines & Wake `05 · Fab X Core`:**  
   - **02 · WAFER REEF (`FABX #2 NAND`):** Cross the copper causeway onto Wafer Reef's glowing pad, switch **`LOW (0)`**, press `F` (`eval(0x01) → 0x01`).  
   - **03 · COPPER SAILS (`TAPEOUT #1 XOR` / `#1.2.0`):** `XOR` returns `0x01` whenever its two bits differ (`0x01` or `0x02`): either take the intended speed route by dashing **`CLOCK (||)`** through **TapeRelay `<| |>`** (`bitA = 1`) and solving at the glowing pad in **`LOW (0)`** (`eval(0x02) → 0x01`), or glide across directly and solve in **`HIGH (1)`** (`eval(0x01) → 0x01`).  
   - **04 · X YARD (`FABX #3 AND`):** Tag **Terminal A** at the `X ||` quarter-pipe apron (`bitA = 1`), then carve to **Terminal B** in **`HIGH (1)`** (`eval(0x03) → 0x01`).  
   - **05 · FAB X CORE (`FABX #4 OR`):** With 4/4 bus lines lit, glide into the emerald-and-gold archway (`eval(0x03) → 0x01`). The pearlescent **TapeOut Wafer Globe** awakens and opens the **Verifiable Run Receipt** modal showing all contract proofs, X Layer block numbers, latencies, and the **`TapeKit §7 DeWEB · 100% ON-CHAIN · ZERO EXTERNAL ASSETS`** pill (plus optional EIP-1193 `personal_sign` stamp).

---

## Claims, Source Code & Reproducible Checks

| Claim | Source Code | Automated Check | Reproduce |
|---|---|---|---|
| `eth_chainId === 196` check + live read-only `eval(uint256,bytes)` (`0x934d06ea`) against frozen **Fab X** & **TapeOut** contracts | [`src/xlayer/tapeout.ts`](../src/xlayer/tapeout.ts) | `J2`, `J3` (verifies `to` & `0x934d06ea`) in [`checks/journey.mjs`](../checks/journey.mjs) | `node checks/journey.mjs` |
| Fail-closed when RPC is cut or unreachable (zero local fallback, epoch generation aborts mid-flight) | [`src/xlayer/tapeout.ts`](../src/xlayer/tapeout.ts), [`src/game.ts`](../src/game.ts) | `J3!` (`?rpc=off` & UI toggle) | `node checks/journey.mjs` |
| **TapeKit §7 DeWEB** compliance: `< 1.5 MB` `dist/`, relative `./` asset paths, zero external asset/font URLs or CSS `/`-paths | [`vite.config.ts`](../vite.config.ts), [`index.html`](../index.html), [`src/style.css`](../src/style.css) | [`scripts/deweb-check.mjs`](../scripts/deweb-check.mjs) | `node scripts/deweb-check.mjs` |
| Landscape-first 1-of-1 UI + non-overlapping touch controls + manual movement traversal | [`src/hud.ts`](../src/hud.ts), [`src/style.css`](../src/style.css), [`src/main.ts`](../src/main.ts) | `J1` (`1280×720`, `844×390`, `390×844` + `KeyW` movement) | `node checks/journey.mjs` |

> **Security note:** `window.__GAME_QA__` is gated out of normal production sessions in [`src/main.ts`](../src/main.ts) and attaches only in Vite dev mode, WebDriver sessions, or explicit `?qa=1`.

---

## Live On-Chain Infrastructure (X Layer Mainnet `chainId: 196`)

- **Primary RPC:** `https://rpc.xlayer.tech` (CORS enabled; verified `eth_chainId === 0xc4`)
- **Fallback RPC:** `https://xlayerrpc.okx.com` (automatic failover only when RPC is live)
- **Fab X Factory:** `0x82935793a854fA2F2e8A9d2B3F17BbfBf81D6C05` (`cpuAt(0)` verified on-chain)
  - **Fab X Processor #0:** `0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C`
  - Circuits: `#1` (`NOT`), `#2` (`NAND`), `#3` (`AND`), `#4` (`OR`)
- **TapeOut Factory:** `0x1f09daefa827f02cbb40967cc91b259763760761` (`cpuAt(0)` verified on-chain)
  - **TapeOut Processor #0 (`#1.2.0`):** `0x839bdD6fa7A66416A609A735e11DE5411B98574e`
  - Circuit: `#1` (`XOR`)

Independently verify Zone 2 (`FABX #2 NAND`) from any terminal with Foundry:

```bash
cast call 0x265E2580cB9c3FC059f2AA3cf20ad30F3F0A653C \
  "eval(uint256,bytes)(bytes)" 2 0x01 \
  --rpc-url https://rpc.xlayer.tech
# Returns: 0x01
```

## Full Local Verification Suite

```bash
pnpm install
pnpm typecheck && pnpm build
pnpm qa:deweb
pnpm qa:journey
```
