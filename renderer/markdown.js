((globalScope) => {
  function isSafeHttpUrl(url) {
    if (typeof url !== "string") return false;
    const trimmed = url.trim();
    if (!trimmed) return false;
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  function tokenizeInline(text) {
    const tokens = [];
    let i = 0;
    const len = text.length;
    const pushText = (str) => {
      if (!str) return;
      const last = tokens[tokens.length - 1];
      if (last && last.type === "text") last.value += str;
      else tokens.push({ type: "text", value: str });
    };

    while (i < len) {
      // Backslash escape for common Markdown punctuation
      if (text[i] === "\\" && i + 1 < len && /[\\`*_{}[\]()#+\-.!~|]/.test(text[i + 1])) {
        pushText(text[i + 1]);
        i += 2;
        continue;
      }

      // Inline code: `code`
      if (text[i] === "`") {
        let ticks = 1;
        while (i + ticks < len && text[i + ticks] === "`") ticks++;
        const delim = "`".repeat(ticks);
        const close = text.indexOf(delim, i + ticks);
        if (close !== -1) {
          let code = text.slice(i + ticks, close);
          if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ") && code.trim()) {
            code = code.slice(1, -1);
          }
          tokens.push({ type: "code", value: code });
          i = close + ticks;
          continue;
        }
      }

      // Links: [label](url)
      if (text[i] === "[") {
        const closeBracket = text.indexOf("]", i + 1);
        if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
          const closeParen = text.indexOf(")", closeBracket + 2);
          if (closeParen !== -1) {
            const label = text.slice(i + 1, closeBracket);
            const url = text.slice(closeBracket + 2, closeParen).trim();
            if (label && isSafeHttpUrl(url)) {
              tokens.push({ type: "link", label, url });
              i = closeParen + 1;
              continue;
            }
          }
        }
      }

      // Bold + italic: ***text***
      if (text.startsWith("***", i)) {
        const close = text.indexOf("***", i + 3);
        if (close > i + 3) {
          tokens.push({
            type: "strong-em",
            children: tokenizeInline(text.slice(i + 3, close)),
          });
          i = close + 3;
          continue;
        }
      }

      // Bold: **text** or __text__
      if (text.startsWith("**", i) || text.startsWith("__", i)) {
        const marker = text.slice(i, i + 2);
        const close = text.indexOf(marker, i + 2);
        if (close > i + 2) {
          tokens.push({
            type: "strong",
            children: tokenizeInline(text.slice(i + 2, close)),
          });
          i = close + 2;
          continue;
        }
      }

      // Strikethrough: ~~text~~
      if (text.startsWith("~~", i)) {
        const close = text.indexOf("~~", i + 2);
        if (close > i + 2) {
          tokens.push({
            type: "del",
            children: tokenizeInline(text.slice(i + 2, close)),
          });
          i = close + 2;
          continue;
        }
      }

      // Italic: *text* (avoid matching standalone * with spaces)
      if (text[i] === "*" && text[i + 1] && text[i + 1] !== " " && text[i + 1] !== "*") {
        const close = text.indexOf("*", i + 1);
        if (close > i + 1 && text[close - 1] !== " ") {
          tokens.push({
            type: "em",
            children: tokenizeInline(text.slice(i + 1, close)),
          });
          i = close + 1;
          continue;
        }
      }

      pushText(text[i]);
      i += 1;
    }

    return tokens;
  }

  function splitTableRow(line) {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map((cell) => cell.trim());
  }

  function isTableSeparator(line) {
    const trimmed = line.trim();
    if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
    return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(trimmed);
  }

  function parseMarkdown(source) {
    const text = String(source || "").replace(/\r\n?/g, "\n");
    const lines = text.split("\n");
    const blocks = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }

      // Fenced code block: ``` or ~~~
      const fenceMatch = line.match(/^\s*(`{3,}|~{3,})\s*([A-Za-z0-9_+#.-]*)\s*$/);
      if (fenceMatch) {
        const fenceChar = fenceMatch[1][0];
        const fenceLen = fenceMatch[1].length;
        const lang = fenceMatch[2] || "";
        const codeLines = [];
        i++;
        while (i < lines.length) {
          const closeRe = new RegExp(`^\\s*${fenceChar}{${fenceLen},}\\s*$`);
          if (closeRe.test(lines[i])) {
            i++;
            break;
          }
          codeLines.push(lines[i]);
          i++;
        }
        blocks.push({ type: "code", lang, content: codeLines.join("\n") });
        continue;
      }

      // Horizontal rule
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        blocks.push({ type: "hr" });
        i++;
        continue;
      }

      // Heading: # to ######
      const headingMatch = line.match(/^\s*(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (headingMatch) {
        blocks.push({
          type: "heading",
          level: Math.min(4, headingMatch[1].length),
          tokens: tokenizeInline(headingMatch[2]),
        });
        i++;
        continue;
      }

      // Table: header + separator + body rows
      if (
        line.includes("|") &&
        i + 1 < lines.length &&
        isTableSeparator(lines[i + 1])
      ) {
        const headers = splitTableRow(line).map((cell) => tokenizeInline(cell));
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
          rows.push(
            splitTableRow(lines[i]).map((cell) => tokenizeInline(cell)),
          );
          i++;
        }
        blocks.push({ type: "table", headers, rows });
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        blocks.push({
          type: "quote",
          blocks: parseMarkdown(quoteLines.join("\n")),
        });
        continue;
      }

      // Unordered list (including task checkboxes)
      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const raw = lines[i].replace(/^\s*[-*+]\s+/, "");
          const taskMatch = raw.match(/^\[([ xX])\]\s+(.*)$/);
          if (taskMatch) {
            items.push({
              checked: taskMatch[1].toLowerCase() === "x",
              tokens: tokenizeInline(taskMatch[2]),
            });
          } else {
            items.push({ checked: null, tokens: tokenizeInline(raw) });
          }
          i++;
        }
        blocks.push({ type: "list", ordered: false, items });
        continue;
      }

      // Ordered list
      if (/^\s*\d+[.)]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          const raw = lines[i].replace(/^\s*\d+[.)]\s+/, "");
          items.push({ checked: null, tokens: tokenizeInline(raw) });
          i++;
        }
        blocks.push({ type: "list", ordered: true, items });
        continue;
      }

      // Paragraph: gather plain lines until next block starter or blank line
      const paraLines = [line];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^\s*(`{3,}|~{3,})/.test(lines[i]) &&
        !/^\s*#{1,6}\s+/.test(lines[i]) &&
        !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i]) &&
        !/^\s*>\s?/.test(lines[i]) &&
        !/^\s*[-*+]\s+/.test(lines[i]) &&
        !/^\s*\d+[.)]\s+/.test(lines[i]) &&
        !(
          lines[i].includes("|") &&
          i + 1 < lines.length &&
          isTableSeparator(lines[i + 1])
        )
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      blocks.push({
        type: "paragraph",
        lines: paraLines.map((row) => tokenizeInline(row)),
      });
    }

    return blocks;
  }

  function appendInlineNodes(parent, tokens, doc) {
    for (const token of tokens) {
      if (token.type === "text") {
        parent.append(doc.createTextNode(token.value));
      } else if (token.type === "code") {
        const el = doc.createElement("code");
        el.className = "md-inline-code";
        el.textContent = token.value;
        parent.append(el);
      } else if (token.type === "link") {
        const a = doc.createElement("a");
        a.className = "md-link";
        a.href = token.url;
        a.target = "_blank";
        a.rel = "noreferrer";
        a.dataset.externalUrl = token.url;
        appendInlineNodes(a, tokenizeInline(token.label), doc);
        parent.append(a);
      } else if (token.type === "strong-em") {
        const strong = doc.createElement("strong");
        const em = doc.createElement("em");
        appendInlineNodes(em, token.children, doc);
        strong.append(em);
        parent.append(strong);
      } else if (token.type === "strong") {
        const el = doc.createElement("strong");
        appendInlineNodes(el, token.children, doc);
        parent.append(el);
      } else if (token.type === "em") {
        const el = doc.createElement("em");
        appendInlineNodes(el, token.children, doc);
        parent.append(el);
      } else if (token.type === "del") {
        const el = doc.createElement("del");
        appendInlineNodes(el, token.children, doc);
        parent.append(el);
      }
    }
  }

  function renderBlocks(container, blocks, doc, copyLabel = "复制") {
    for (const block of blocks) {
      if (block.type === "paragraph") {
        const p = doc.createElement("p");
        p.className = "md-p";
        block.lines.forEach((lineTokens, idx) => {
          if (idx > 0) p.append(doc.createElement("br"));
          appendInlineNodes(p, lineTokens, doc);
        });
        container.append(p);
      } else if (block.type === "heading") {
        const tag = `h${Math.min(6, Math.max(2, block.level + 2))}`;
        const h = doc.createElement(tag);
        h.className = `md-h md-h${block.level}`;
        appendInlineNodes(h, block.tokens, doc);
        container.append(h);
      } else if (block.type === "hr") {
        const hr = doc.createElement("hr");
        hr.className = "md-hr";
        container.append(hr);
      } else if (block.type === "quote") {
        const q = doc.createElement("blockquote");
        q.className = "md-quote";
        renderBlocks(q, block.blocks, doc, copyLabel);
        container.append(q);
      } else if (block.type === "list") {
        const list = doc.createElement(block.ordered ? "ol" : "ul");
        list.className = "md-list";
        for (const item of block.items) {
          const li = doc.createElement("li");
          if (item.checked !== null) {
            li.className = "md-task-item";
            const box = doc.createElement("span");
            box.className = item.checked ? "md-check checked" : "md-check";
            box.setAttribute("aria-hidden", "true");
            box.textContent = item.checked ? "✓" : "";
            li.append(box);
          }
          const span = doc.createElement("span");
          appendInlineNodes(span, item.tokens, doc);
          li.append(span);
          list.append(li);
        }
        container.append(list);
      } else if (block.type === "code") {
        const wrap = doc.createElement("div");
        wrap.className = "md-code-block";
        const head = doc.createElement("div");
        head.className = "md-code-head";
        const lang = doc.createElement("span");
        lang.className = "md-code-lang";
        lang.textContent = block.lang || "code";
        const copy = doc.createElement("button");
        copy.type = "button";
        copy.className = "md-copy";
        copy.textContent = copyLabel;
        copy.dataset.copyCode = block.content;
        head.append(lang, copy);
        const pre = doc.createElement("pre");
        const code = doc.createElement("code");
        code.textContent = block.content;
        pre.append(code);
        wrap.append(head, pre);
        container.append(wrap);
      } else if (block.type === "table") {
        const wrap = doc.createElement("div");
        wrap.className = "md-table-wrap";
        const table = doc.createElement("table");
        table.className = "md-table";
        const thead = doc.createElement("thead");
        const trHead = doc.createElement("tr");
        for (const cell of block.headers) {
          const th = doc.createElement("th");
          appendInlineNodes(th, cell, doc);
          trHead.append(th);
        }
        thead.append(trHead);
        table.append(thead);
        if (block.rows.length) {
          const tbody = doc.createElement("tbody");
          for (const row of block.rows) {
            const tr = doc.createElement("tr");
            for (let c = 0; c < block.headers.length; c++) {
              const td = doc.createElement("td");
              appendInlineNodes(td, row[c] || [], doc);
              tr.append(td);
            }
            tbody.append(tr);
          }
          table.append(tbody);
        }
        wrap.append(table);
        container.append(wrap);
      }
    }
  }

  function renderMarkdown(source, { doc = document, copyLabel = "复制" } = {}) {
    const fragment = doc.createDocumentFragment();
    const blocks = parseMarkdown(source);
    renderBlocks(fragment, blocks, doc, copyLabel);
    return fragment;
  }

  function renderInlineMarkdown(source, { doc = document } = {}) {
    const fragment = doc.createDocumentFragment();
    const flattened = String(source || "")
      .replace(/```[\s\S]*?```/g, " [code] ")
      .replace(/^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/gm, "")
      .replace(/\s+/g, " ")
      .trim();
    appendInlineNodes(fragment, tokenizeInline(flattened), doc);
    return fragment;
  }

  const api = {
    parseMarkdown,
    tokenizeInline,
    renderMarkdown,
    renderInlineMarkdown,
    isSafeHttpUrl,
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (globalScope && typeof globalScope === "object") {
    globalScope.petMarkdown = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
