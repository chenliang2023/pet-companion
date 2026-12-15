# Pet Companion 2.7.2 Release Notes

## Highlights

- **Unified「桌宠与气泡」Settings & 1:1 Live Pet Scale Preview**:
  - Consolidated the pet size (`0.75×–1.25×`) slider into **设置 → 桌宠与气泡** right alongside bubble width and height, removing the duplicate control from「我的宠物」.
  - Upgraded the live 1:1 preview stage in **桌宠与气泡** so the active pet sprite (or fallback cat) renders with exact desktop pixel bounds and live scale (`0.75×–1.25×`) in proportion to the bubble.
- **Clearer 3-Mode Bubble Rules**:
  - **只报结果 (`quiet`)**: Strictly pops only completion, waiting-for-input, or error bubbles; locks AI summary to key outcomes only and hides process/duration overrides and working summary model calls.
  - **阶段播报 (`summary`, recommended)**: Dedicated purely to batched AI stage summaries (without raw assistant progress text or raw tool bubbles), with an optional phase notice & duration fold (`4s`/`6s`/`10s`/`15s`/stay visible).
  - **实时播报 (`all`)**: Combines batched AI stage summaries with per-category selectable humanized tool actions (`read`, `edit`, `command`, `search`, `web`, `git`, `test`, `image`, `plan`, `other`) and a toggle for public progress text (`bubbleShowText`).
- **1–8 Step Batched AI Summary Slider**:
  - Replaced multi-mode dropdown clutter with a `1–8` step slider (`summaryBatchSize`) for **阶段播报** and **实时播报** (sliding to `1` summarizes on every step), while preserving backward compatibility for legacy settings.
- **Frosted Bubble Polish & Noise Reduction**:
  - Restyled `.bubble` and its 1:1 preview with translucent frosted glass, layered shadows, pill state tags, hover close button, and subtle working transparency (`0.94` at rest, `1.0` on hover/focus/expand).
  - Suppressed intermediate `waiting-model` and `summarizing` transition bubbles and fixed live `bubbleAutoHideSec` timer reset on settings sync.

## Verification

- `node --check` across all modified runtime scripts
- `audit-2.6.3.js` & clean runtime `i18n-gate.py`: `0 fail`
- `node --test tests/*.test.js`: 61/61 tests passed
- Packed cleanly via ZIP STORE (`method = 0`)
