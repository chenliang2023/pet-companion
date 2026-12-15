# Pet Companion 2.7.3 Release Notes

## Bug Fix

- **Fixed truncated history & garbled `...transcrip` marker on "Show full"**:
  - Raised `session/get` `contentLimit` in `history()` from `1800` to `16000` characters and removed the matching `1800`-char second slice in `extractRecentTurns()` (now capped cleanly at `20000` characters on safe UTF-16 / whitespace boundaries), eliminating the broken half-cut `[truncated for display; the full content remains in the transcrip` text.
  - Stripped any host-appended `[truncated for display; ...]` marker (in both conversation history and live progress snippets), converting it to a clean `msg.truncated` flag and automatically closing any unclosed Markdown code fences (` ``` ` / ` ~~~ `) left open by upstream truncation.
  - When a very large message is genuinely truncated after expansion, the task detail view now displays a subtle localized hint and an **Open full in session ↗** (`打开原会话查看全文 ↗`) button.

## Verification

- `node --check` on `lib/activity.js`, `renderer/widget.js`, `renderer/i18n.js`, `main.js`
- `audit-2.6.3.js` & clean runtime `i18n-gate.py`: `0 fail`
- `node --test tests/*.test.js`: 62/62 tests passed
