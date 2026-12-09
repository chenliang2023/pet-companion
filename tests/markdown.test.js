const test = require("node:test");
const assert = require("node:assert/strict");
const { parseMarkdown, tokenizeInline, isSafeHttpUrl } = require("../renderer/markdown");

test("parses headings, lists, task items, quotes, tables, and fenced code blocks", () => {
  const sample = [
    "# 标题一",
    "",
    "普通段落包含 **加粗**、*斜体*、~~删除~~ 和 `inline()`，以及 [文档](https://example.com/doc)。",
    "",
    "- [x] 已完成项",
    "- [ ] 待办项",
    "",
    "> 引用里的 **重点**",
    "",
    "| 项目 | 状态 |",
    "| --- | --- |",
    "| 渲染 | 正常 |",
    "",
    "```js",
    "const cute = true;",
    "```",
  ].join("\n");

  const blocks = parseMarkdown(sample);
  assert.equal(blocks[0].type, "heading");
  assert.equal(blocks[0].level, 1);

  assert.equal(blocks[1].type, "paragraph");
  const inlineTypes = blocks[1].lines[0].map((t) => t.type);
  assert.ok(inlineTypes.includes("strong"));
  assert.ok(inlineTypes.includes("em"));
  assert.ok(inlineTypes.includes("del"));
  assert.ok(inlineTypes.includes("code"));
  assert.ok(inlineTypes.includes("link"));

  assert.equal(blocks[2].type, "list");
  assert.equal(blocks[2].items[0].checked, true);
  assert.equal(blocks[2].items[1].checked, false);

  assert.equal(blocks[3].type, "quote");
  assert.equal(blocks[3].blocks[0].type, "paragraph");

  assert.equal(blocks[4].type, "table");
  assert.equal(blocks[4].headers.length, 2);
  assert.equal(blocks[4].rows.length, 1);

  assert.equal(blocks[5].type, "code");
  assert.equal(blocks[5].lang, "js");
  assert.equal(blocks[5].content, "const cute = true;");
});

test("neutralizes unsafe links and preserves raw HTML as plain text", () => {
  assert.equal(isSafeHttpUrl("https://example.com"), true);
  assert.equal(isSafeHttpUrl("http://localhost:3000"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("data:text/html,<script>alert(1)</script>"), false);

  const tokens = tokenizeInline(
    "[bad](javascript:alert(1)) <script>alert(1)</script> <img src=x onerror=alert(1)>",
  );
  assert.equal(tokens.some((t) => t.type === "link"), false);
  const combined = tokens.map((t) => t.value || "").join("");
  assert.ok(combined.includes("<script>alert(1)</script>"));
});
