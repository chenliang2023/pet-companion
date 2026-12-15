(() => {
  const bridge = window.pluginBridge;
  const appearance = window.petAppearance;
  const personaCopy = window.petPersonaCopy;
  const $ = (id) => document.getElementById(id);
  const t = (key, values) => window.petI18n.t(key, values);
  const md = window.petMarkdown;
  const root = $("pet-window");
  const sprite = $("sprite");
  const fallback = $("fallback");
  const panel = $("activity");
  const petTarget = $("pet-target");
  const input = $("chat-text");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const frames = [6, 8, 8, 4, 5, 8, 6, 6, 6];
  const states = [
    "idle",
    "running-right",
    "running-left",
    "waving",
    "jumping",
    "failed",
    "waiting",
    "working",
    "review",
  ];
  const buildLabels = () => ({
    waiting: t("widget.state.blocked"),
    error: t("widget.state.error"),
    completed: t("widget.state.done"),
    summarizing: t("widget.state.summarizing"),
    "summary-error": t("widget.state.done"),
    working: t("widget.state.working"),
    idle: t("widget.state.idle"),
    unknown: t("widget.state.unknown"),
  });
  const labels = buildLabels();
  const drafts = new Map();
  const askDrafts = new Map();
  const messages = new Map();
  const acknowledged = new Map();
  const arrivalSeq = new Map();
  let nextArrivalSeq = 0;
  const historyStore = new Map();
  const historySeq = new Map();
  const expandedMessages = new Set();
  const scrolledHistoryIds = new Set();
  const HISTORY_ROUNDS = 3;
  const LONG_MESSAGE_CHARS = 180;
  let bubbleOpen = false;
  let expandedBubble = false;
  let fitFrame = 0;
  let resizeTimer = 0;
  let fitSettlesAt = 0;
  let viewportZoom = 1;
  let fitAnchor = null;
  let hostMinWidth = 120;
  let hostMinHeight = 120;
  let lastRequestedSize = null;
  let drag = null;
  let panelResize = null;
  let bubbleTimer = 0;
  let bubbleRemaining = 6000;
  let bubbleDeadline = 0;
  let activeTaskId = null;
  let viewMode = "list"; // "list" | "detail" | "settings"
  let returnViewFromSettings = "list";
  let hidePetConfirmTimer = 0;
  let hidePetConfirming = false;
  let hiddenItems = [];
  let dragFrame = 0;
  let dragged = false;
  const defaults = appearance?.defaults
    ? {
        ...appearance.defaults,
        customColors: { ...appearance.defaults.customColors },
      }
    : {
        width: 440,
        height: 380,
        fontSize: 13,
        fontWeight: 400,
        lineHeight: 1.55,
        letterSpacing: 0,
        fontFamily: "serif",
        customFontFamily: "",
        maxTasks: 5,
        bubbleScope: "summary",
        bubbleSize: 3,
        bubbleWidth: 200,
        bubbleHeight: 108,
        bubbleShowTools: "auto",
        bubbleShowPhases: "auto",
        bubbleShowText: true,
        bubbleToolCategories: [
          "read",
          "edit",
          "command",
          "search",
          "web",
          "git",
          "test",
          "image",
          "plan",
          "other",
        ],
        bubbleAutoHideSec: 6,
        themePreset: "claude",
        colorMode: "auto",
        radiusStyle: "auto",
        customColorsEnabled: false,
        customColors: {
          paper: "",
          surface: "",
          ink: "",
          muted: "",
          accent: "",
          line: "",
          accentSoft: "",
        },
      };
  const BUBBLE_SCOPES = ["quiet", "summary", "all"];
  const TOOL_CATEGORIES = appearance?.toolCategories || [
    "read",
    "edit",
    "command",
    "search",
    "web",
    "git",
    "test",
    "image",
    "plan",
    "other",
  ];
  const NOTABLE_PHASES = new Set([
    "waiting-subagents",
    "compacting",
    "retrying",
    "recovering",
  ]);
  let settings = normalizeClientSettings(defaults);
  let committedSettings = normalizeClientSettings(defaults);
  let persona = personaCopy?.normalize
    ? personaCopy.normalize()
    : {
        preset: "cute",
        callName: "主人",
        summaryStyle: "brief",
        emojiMode: "auto",
        customPrompt: "",
        summaryStates: "batched",
        summaryBatchSize: 3,
      };
  let savingSettings = false;
  let summariesEnabled = true;
  let panelNoticeTimer = 0;
  let bubbleItems = [];
  let bubbleId = null;
  let bubbleKey = "";
  let messageSignatures = new Map();
  let data = { tasks: [], count: null };
  let visible = [];
  let spotlight = null;
  let renderKey = "";
  let askRenderKey = "";
  let petId;
  let currentSpriteObjectUrl = null;
  let atlasRows = 9;
  let spriteBounds = null;

  function revokeSpriteObjectUrl() {
    if (currentSpriteObjectUrl) {
      try {
        URL.revokeObjectURL(currentSpriteObjectUrl);
      } catch {
        /* ignore */
      }
      currentSpriteObjectUrl = null;
    }
  }

  function createSpriteUrl(base64) {
    if (
      typeof base64 === "string" &&
      typeof atob === "function" &&
      typeof Blob === "function" &&
      typeof URL !== "undefined" &&
      typeof URL.createObjectURL === "function"
    ) {
      try {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([bytes], { type: "image/webp" }));
        return { url, isObjectUrl: true };
      } catch {
        /* fall back to data URL */
      }
    }
    return { url: `data:image/webp;base64,${base64}`, isObjectUrl: false };
  }

  function pruneClientCaches() {
    if (historyStore.size > 20) {
      const candidates = [...historyStore.entries()]
        .filter(([id]) => id !== activeTaskId)
        .sort((a, b) => (a[1]?.fetchedAt || 0) - (b[1]?.fetchedAt || 0));
      while (historyStore.size > 16 && candidates.length) {
        const [evictId] = candidates.shift();
        historyStore.delete(evictId);
        historySeq.delete(evictId);
        scrolledHistoryIds.delete(evictId);
      }
    }
    if (drafts.size > 50) {
      for (const id of drafts.keys()) {
        if (id === activeTaskId) continue;
        drafts.delete(id);
        if (drafts.size <= 32) break;
      }
    }
    if (expandedMessages.size > 200) {
      for (const key of expandedMessages) {
        expandedMessages.delete(key);
        if (expandedMessages.size <= 120) break;
      }
    }
  }
  let scale = 1;
  let row = 0;
  let frame = 0;
  let stateAt = 0;
  let lastX = window.screenX;
  let lastY = window.screenY;
  let previousInsets = "";

  function measureSpriteBounds(dataUrl, rows) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const cols = 8;
          const cellW = Math.floor(img.naturalWidth / cols);
          const cellH = Math.floor(img.naturalHeight / rows);
          if (!cellW || !cellH) return resolve(null);
          const canvas = document.createElement("canvas");
          canvas.width = cellW;
          canvas.height = cellH;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) return resolve(null);
          let minX = cellW,
            minY = cellH,
            maxX = -1,
            maxY = -1;
          const samples = [
            [0, 0],
            [0, 1],
            [0, 2],
            [0, 3],
            [0, 4],
            [0, 5],
            [7, 0],
          ];
          for (const [r, c] of samples) {
            if (r >= rows) continue;
            ctx.clearRect(0, 0, cellW, cellH);
            ctx.drawImage(
              img,
              c * cellW,
              r * cellH,
              cellW,
              cellH,
              0,
              0,
              cellW,
              cellH,
            );
            const pixels = ctx.getImageData(0, 0, cellW, cellH).data;
            for (let y = 0; y < cellH; y++) {
              for (let x = 0; x < cellW; x++) {
                if (pixels[(y * cellW + x) * 4 + 3] > 16) {
                  if (x < minX) minX = x;
                  if (y < minY) minY = y;
                  if (x > maxX) maxX = x;
                  if (y > maxY) maxY = y;
                }
              }
            }
          }
          if (maxX < minX || maxY < minY) return resolve(null);
          resolve({
            leftRatio: minX / cellW,
            topRatio: minY / cellH,
            widthRatio: (maxX - minX + 1) / cellW,
            heightRatio: (maxY - minY + 1) / cellH,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function applyPetGeometry() {
    if (!sprite.hidden) {
      const fullW = Math.round(112 * scale);
      const fullH = Math.round(122 * scale);
      const bounds = spriteBounds || {
        leftRatio: 0.14,
        topRatio: 0.14,
        widthRatio: 0.72,
        heightRatio: 0.78,
      };
      const pad = 4;
      const hitLeft = Math.max(0, Math.floor(bounds.leftRatio * fullW) - pad);
      const hitTop = Math.max(0, Math.floor(bounds.topRatio * fullH) - pad);
      const hitW = Math.max(
        40,
        Math.min(fullW, Math.ceil(bounds.widthRatio * fullW) + pad * 2),
      );
      const hitH = Math.max(
        40,
        Math.min(fullH, Math.ceil(bounds.heightRatio * fullH) + pad * 2),
      );
      root.style.setProperty("--pet-width", `${hitW}px`);
      root.style.setProperty("--pet-height", `${hitH}px`);
      root.style.setProperty(
        "--pet-tail-offset",
        `${Math.max(16, Math.round(hitW / 2 - 5))}px`,
      );
      sprite.style.width = `${fullW}px`;
      sprite.style.height = `${fullH}px`;
      sprite.style.left = `${-hitLeft}px`;
      sprite.style.top = `${-hitTop}px`;
      sprite.style.transform = "";
    } else {
      const hitW = Math.max(44, Math.ceil(56 * scale) + 10);
      const hitH = Math.max(48, Math.ceil(62 * scale) + 10);
      root.style.setProperty("--pet-width", `${hitW}px`);
      root.style.setProperty("--pet-height", `${hitH}px`);
      root.style.setProperty(
        "--pet-tail-offset",
        `${Math.max(16, Math.round(hitW / 2 - 5))}px`,
      );
      fallback.style.transform = `scale(${scale})`;
    }
    scheduleWindowFit();
  }

  function fitToScreen() {
    const {
      availLeft: left,
      availTop: top,
      availWidth: width,
      availHeight: height,
    } = window.screen;
    const {
      screenX: x,
      screenY: y,
      outerWidth,
      outerHeight,
      innerWidth,
      innerHeight,
    } = window;
    if (
      ![left, top, width, height].every(Number.isFinite) ||
      !outerWidth ||
      !outerHeight
    )
      return;
    const startX = Math.max(0, left - x);
    const endX = Math.min(outerWidth, left + width - x);
    const startY = Math.max(0, top - y);
    const endY = Math.min(outerHeight, top + height - y);
    if (endX <= startX || endY <= startY) return;
    const insets = [
      (startY * innerHeight) / outerHeight,
      ((outerWidth - endX) * innerWidth) / outerWidth,
      ((outerHeight - endY) * innerHeight) / outerHeight,
      (startX * innerWidth) / outerWidth,
    ].map(Math.ceil);
    const layoutKey = [innerWidth, innerHeight, ...insets].join();
    if (layoutKey === previousInsets) return;
    previousInsets = layoutKey;
    ["top", "right", "bottom", "left"].forEach((edge, i) =>
      root.style.setProperty(`--clip-${edge}`, `${insets[i]}px`),
    );
    root.classList.toggle(
      "short-panel",
      (height * innerHeight) / outerHeight < 620,
    );
    root.classList.toggle(
      "narrow-panel",
      Math.min(settings.width, innerWidth - insets[1] - insets[3]) < 380,
    );
  }

  function getBubbleDimensions(target = settings) {
    const width =
      typeof target?.bubbleWidth === "number" && Number.isFinite(target.bubbleWidth)
        ? target.bubbleWidth
        : 200;
    const expandedWidth = Math.min(
      440,
      Math.max(width + 68, Math.round(width * 1.35)),
    );
    const maxHeight =
      typeof target?.bubbleHeight === "number" && Number.isFinite(target.bubbleHeight)
        ? target.bubbleHeight
        : 108;
    return { width, expandedWidth, maxHeight, scale: 1 };
  }

  function normalizeClientSettings(value) {
    if (appearance?.normalize) return appearance.normalize(value);
    const raw = value && typeof value === "object" ? value : {};
    const familyMap = {
      pixel: "hand",
      cute: "hand",
      rounded: "hand",
      sans: "system",
    };
    const fontFamily = familyMap[raw.fontFamily] || raw.fontFamily;
    const mappedScope =
      raw.bubbleScope === "milestones" ? "summary" : raw.bubbleScope;
    return {
      width:
        typeof raw.width === "number" && Number.isFinite(raw.width)
          ? Math.round(Math.max(280, Math.min(1200, raw.width)))
          : defaults.width,
      height:
        typeof raw.height === "number" && Number.isFinite(raw.height)
          ? Math.round(Math.max(240, Math.min(1000, raw.height)))
          : defaults.height,
      fontSize:
        typeof raw.fontSize === "number" && Number.isFinite(raw.fontSize)
          ? Number((Math.round(Math.max(10, Math.min(20, raw.fontSize)) * 2) / 2).toFixed(1))
          : defaults.fontSize,
      fontWeight:
        typeof raw.fontWeight === "number" && Number.isFinite(raw.fontWeight)
          ? Math.round(Math.max(300, Math.min(700, raw.fontWeight)) / 50) * 50
          : defaults.fontWeight,
      lineHeight:
        typeof raw.lineHeight === "number" && Number.isFinite(raw.lineHeight)
          ? Number((Math.round(Math.max(1.25, Math.min(1.95, raw.lineHeight)) * 20) / 20).toFixed(2))
          : defaults.lineHeight,
      letterSpacing:
        typeof raw.letterSpacing === "number" && Number.isFinite(raw.letterSpacing)
          ? Number((Math.round(Math.max(-0.02, Math.min(0.08, raw.letterSpacing)) * 100) / 100).toFixed(2)) || 0
          : defaults.letterSpacing,
      fontFamily: ["serif", "hand", "system", "custom"].includes(fontFamily)
        ? fontFamily
        : defaults.fontFamily,
      customFontFamily:
        typeof raw.customFontFamily === "string"
          ? raw.customFontFamily.trim().slice(0, 80)
          : "",
      maxTasks:
        typeof raw.maxTasks === "number" && Number.isFinite(raw.maxTasks)
          ? Math.round(Math.max(1, Math.min(20, raw.maxTasks)))
          : defaults.maxTasks,
      bubbleScope: BUBBLE_SCOPES.includes(mappedScope)
        ? mappedScope
        : defaults.bubbleScope,
      bubbleSize:
        typeof raw.bubbleSize === "number" && Number.isFinite(raw.bubbleSize)
          ? Math.round(Math.max(1, Math.min(5, raw.bubbleSize)))
          : defaults.bubbleSize,
      bubbleWidth:
        typeof raw.bubbleWidth === "number" && Number.isFinite(raw.bubbleWidth)
          ? Math.round(Math.max(140, Math.min(360, raw.bubbleWidth)) / 10) * 10
          : defaults.bubbleWidth,
      bubbleHeight:
        typeof raw.bubbleHeight === "number" && Number.isFinite(raw.bubbleHeight)
          ? Math.round(Math.max(56, Math.min(320, raw.bubbleHeight)) / 8) * 8
          : defaults.bubbleHeight,
      bubbleShowTools: ["auto", "on", "off"].includes(raw.bubbleShowTools)
        ? raw.bubbleShowTools
        : defaults.bubbleShowTools,
      bubbleShowPhases: ["auto", "on", "off"].includes(raw.bubbleShowPhases)
        ? raw.bubbleShowPhases
        : defaults.bubbleShowPhases,
      bubbleShowText:
        typeof raw.bubbleShowText === "boolean"
          ? raw.bubbleShowText
          : defaults.bubbleShowText,
      bubbleToolCategories: Array.isArray(raw.bubbleToolCategories)
        ? TOOL_CATEGORIES.filter((cat) =>
            raw.bubbleToolCategories.includes(cat),
          )
        : [...(defaults.bubbleToolCategories || TOOL_CATEGORIES)],
      bubbleAutoHideSec:
        typeof raw.bubbleAutoHideSec === "number" &&
        Number.isFinite(raw.bubbleAutoHideSec)
          ? raw.bubbleAutoHideSec <= 0
            ? 0
            : Math.round(Math.max(3, Math.min(30, raw.bubbleAutoHideSec)))
          : defaults.bubbleAutoHideSec,
      themePreset: ["claude", "cream", "codex", "lavender"].includes(
        raw.themePreset,
      )
        ? raw.themePreset
        : "claude",
      colorMode: ["auto", "light", "dark"].includes(raw.colorMode)
        ? raw.colorMode
        : "auto",
      radiusStyle: ["auto", "sharp", "soft", "round"].includes(raw.radiusStyle)
        ? raw.radiusStyle
        : "auto",
      customColorsEnabled: raw.customColorsEnabled === true,
      customColors: {
        paper: "",
        surface: "",
        ink: "",
        muted: "",
        accent: "",
        line: "",
        accentSoft: "",
      },
    };
  }

  function applySettings(value) {
    const safe = normalizeClientSettings(value);
    const bubbleDims = getBubbleDimensions(safe);
    appearance?.apply?.(safe);
    root.dataset.font = safe.fontFamily;
    root.style.setProperty("--panel-width", `${safe.width}px`);
    root.style.setProperty("--panel-height", `${safe.height}px`);
    root.style.setProperty("--ui-font-size", `${safe.fontSize}px`);
    root.style.setProperty(
      "--ui-small-size",
      `${Math.max(9, safe.fontSize - 2)}px`,
    );
    root.style.setProperty(
      "--ui-heading-size",
      `${Math.max(11, safe.fontSize + 1)}px`,
    );
    root.style.setProperty("--bubble-width", `${bubbleDims.width}px`);
    root.style.setProperty(
      "--bubble-expanded-width",
      `${bubbleDims.expandedWidth}px`,
    );
    root.style.setProperty("--bubble-max-height", `${bubbleDims.maxHeight}px`);
    root.style.setProperty("--bubble-font-scale", String(bubbleDims.scale));
    const fontStack = appearance?.buildFontStack
      ? appearance.buildFontStack(safe.fontFamily, safe.customFontFamily)
      : {
          serif: "var(--font-serif)",
          hand: "var(--font-hand)",
          system: "var(--font-system)",
          custom: "var(--font-system)",
        }[safe.fontFamily] || "var(--font-serif)";
    root.style.setProperty("--widget-font", fontStack);
    root.classList.toggle(
      "narrow-panel",
      Math.min(safe.width, innerWidth) < 380,
    );
    $("max-tasks-value").textContent = String(safe.maxTasks);
    if (bubbleOpen) {
      startBubbleTimer();
    }
    scheduleWindowFit();
  }

  function scheduleWindowFit() {
    if (fitFrame || disposed || document.hidden) return;
    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      if (drag || disposed || document.hidden) return;
      const delay = fitSettlesAt - performance.now();
      if (delay > 0) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(scheduleWindowFit, delay);
        return;
      }
      const rawZoom =
        window.innerWidth > 20 && window.outerWidth > 20
          ? window.outerWidth / window.innerWidth
          : NaN;
      if (
        Number.isFinite(rawZoom) &&
        rawZoom >= 0.5 &&
        rawZoom <= 4 &&
        Math.abs(rawZoom - viewportZoom) > 0.04
      ) {
        viewportZoom = Math.round(rawZoom * 20) / 20;
      }
      const zoom =
        Number.isFinite(viewportZoom) && viewportZoom >= 0.5 && viewportZoom <= 4
          ? viewportZoom
          : 1;
      // Learn OS / Electron minimum window clamp only from settled compact requests
      // (capped at 200px so a lagged panel collapse can never ratchet hostMinWidth).
      if (lastRequestedSize) {
        if (
          lastRequestedSize.width <= 180 &&
          window.outerWidth > lastRequestedSize.width + 2 &&
          window.outerWidth <= 200
        ) {
          hostMinWidth = Math.max(hostMinWidth, window.outerWidth);
        }
        if (
          lastRequestedSize.height <= 180 &&
          window.outerHeight > lastRequestedSize.height + 2 &&
          window.outerHeight <= 200
        ) {
          hostMinHeight = Math.max(hostMinHeight, window.outerHeight);
        }
        lastRequestedSize = null;
      }
      const availW = Number.isFinite(screen.availWidth) && screen.availWidth > 0 ? screen.availWidth : 1920;
      const availH = Number.isFinite(screen.availHeight) && screen.availHeight > 0 ? screen.availHeight : 1080;
      const availableWidth = availW / zoom;
      const availableHeight = availH / zoom;
      const pet = $("pet-stage");
      const bubble = $("bubble");
      const petBox = pet.getBoundingClientRect();
      if (!Number.isFinite(petBox.width) || !Number.isFinite(petBox.height) || petBox.width <= 0 || petBox.height <= 0) {
        return;
      }
      fitAnchor ||= {
        petX: screenX + petBox.left * zoom,
        petY: screenY + petBox.top * zoom,
      };
      const panelWidth =
        parseFloat(root.style.getPropertyValue("--panel-width")) ||
        settings.width;
      const panelHeight =
        parseFloat(root.style.getPropertyValue("--panel-height")) ||
        settings.height;
      const bubbleDims = getBubbleDimensions();
      const width = Math.min(
        availableWidth,
        Math.max(
          hostMinWidth / zoom,
          petBox.width + 8,
          panel.hidden ? 0 : panelWidth + 8,
          bubble.hidden
            ? 0
            : (expandedBubble ? bubbleDims.expandedWidth : bubbleDims.width) +
              8,
        ),
      );
      root.style.width = `${width}px`;
      if (!bubble.hidden) {
        const currentBubble = bubbleItems.find((item) => item.id === bubbleId);
        if (currentBubble) syncBubbleOverflow(currentBubble);
      }
      const companionHeight = document
        .querySelector(".companion")
        .getBoundingClientRect().height;
      if (!panel.hidden) {
        let naturalHeight = panelHeight;
        if (viewMode === "list" && !panelResize) {
          const listEl = $("task-list");
          const listStyle = getComputedStyle(listEl);
          const contentHeight =
            [...listEl.children].reduce((total, element) => {
              const st = getComputedStyle(element);
              return (
                total +
                element.getBoundingClientRect().height +
                (parseFloat(st.marginTop) || 0) +
                (parseFloat(st.marginBottom) || 0)
              );
            }, 0) +
            (parseFloat(listStyle.paddingTop) || 0) +
            (parseFloat(listStyle.paddingBottom) || 0);
          naturalHeight =
            panel.querySelector(".activity-header").getBoundingClientRect()
              .height +
            contentHeight +
            10;
        }
        panel.style.height = `${Math.max(100, Math.min(panelHeight, naturalHeight, availableHeight - companionHeight - 18))}px`;
      }
      const height = Math.min(
        availableHeight,
        Math.max(
          hostMinHeight / zoom,
          document.querySelector(".companion").getBoundingClientRect().height +
            8 +
            (panel.hidden ? 0 : panel.getBoundingClientRect().height + 8),
        ),
      );
      root.style.height = `${height}px`;
      const workLeft = Number.isFinite(screen.availLeft) ? screen.availLeft : 0,
        workTop = Number.isFinite(screen.availTop) ? screen.availTop : 0;
      const petWidth = petBox.width,
        petHeight = petBox.height;
      const above = (fitAnchor.petY - workTop) / zoom;
      const below = (workTop + availH - fitAnchor.petY) / zoom - petHeight;
      const extra = height - petHeight - 8;
      const placeBelow = extra > above && below > above;
      const placeRight =
        width - petWidth - 8 > (fitAnchor.petX - workLeft) / zoom;
      root.classList.toggle("content-below", placeBelow);
      root.classList.toggle("content-right", placeRight);
      const targetWidth = Math.ceil(width * zoom);
      const targetHeight = Math.ceil(height * zoom);
      const targetX = Math.round(
        Math.max(
          workLeft,
          Math.min(
            workLeft + availW - targetWidth,
            fitAnchor.petX - (placeRight ? 4 : width - petWidth - 4) * zoom,
          ),
        ),
      );
      const targetY = Math.round(
        Math.max(
          workTop,
          Math.min(
            workTop + availH - targetHeight,
            fitAnchor.petY - (placeBelow ? 4 : height - petHeight - 4) * zoom,
          ),
        ),
      );
      if (
        !Number.isFinite(targetWidth) ||
        !Number.isFinite(targetHeight) ||
        !Number.isFinite(targetX) ||
        !Number.isFinite(targetY) ||
        targetWidth < 60 ||
        targetHeight < 60
      ) {
        return;
      }
      const needResize =
        Math.abs(outerWidth - targetWidth) > 4 ||
        Math.abs(outerHeight - targetHeight) > 4;
      const needMove =
        Math.abs(screenX - targetX) > 2 || Math.abs(screenY - targetY) > 2;
      if (!needResize && !needMove) return;
      fitSettlesAt = performance.now() + 220;
      if (needResize) {
        lastRequestedSize = { width: targetWidth, height: targetHeight };
      }
      if (needResize && needMove) {
        const shrinking =
          targetWidth < outerWidth || targetHeight < outerHeight;
        if (shrinking) {
          window.resizeTo(targetWidth, targetHeight);
          window.moveTo(targetX, targetY);
        } else {
          window.moveTo(targetX, targetY);
          window.resizeTo(targetWidth, targetHeight);
        }
      } else if (needResize) {
        window.resizeTo(targetWidth, targetHeight);
      } else {
        window.moveTo(targetX, targetY);
      }
    });
  }

  function fillSettings() {
    settings = normalizeClientSettings(settings);
    $("panel-width").value = settings.width;
    $("panel-height").value = settings.height;
    $("panel-max-tasks").value = settings.maxTasks;
    applySettings(settings);
  }

  function readSettingsForm() {
    return {
      ...committedSettings,
      width: Number($("panel-width").value),
      height: Number($("panel-height").value),
      maxTasks: Number($("panel-max-tasks").value),
    };
  }

  function clearPanelNotice() {
    clearTimeout(panelNoticeTimer);
    panelNoticeTimer = 0;
    const notice = $("panel-notice");
    if (notice) {
      notice.hidden = true;
      notice.textContent = "";
    }
  }

  function showPanelNotice(text, tone = "ok", durationMs = 2600) {
    const notice = $("panel-notice");
    if (!notice || !text) return;
    clearTimeout(panelNoticeTimer);
    notice.textContent = text;
    notice.dataset.tone = tone;
    notice.hidden = false;
    if (durationMs > 0) {
      panelNoticeTimer = setTimeout(() => {
        notice.hidden = true;
        notice.textContent = "";
      }, durationMs);
    }
  }

  function resetHidePetConfirm() {
    clearTimeout(hidePetConfirmTimer);
    hidePetConfirming = false;
    const btn = $("hide-pet-button");
    btn.classList.remove("confirming");
    btn.textContent = t("widget.hidePet");
  }

  function renderHiddenSessions() {
    const box = $("hidden-sessions-box");
    const list = $("hidden-sessions-list");
    box.hidden = !hiddenItems.length;
    if (!hiddenItems.length) {
      list.replaceChildren();
      return;
    }
    $("hidden-sessions-title").textContent = t("widget.hidden.title", {
      count: hiddenItems.length,
    });
    list.replaceChildren(
      ...hiddenItems.map((item) => {
        const rowEl = node("div", "hidden-session-row");
        const titleEl = node("span", "", item.title);
        titleEl.title = item.title;
        const restore = node("button", "link-button", t("widget.hidden.restore"));
        restore.type = "button";
        restore.dataset.unhideSession = item.id;
        rowEl.append(titleEl, restore);
        return rowEl;
      }),
    );
  }

  async function loadHiddenSessions() {
    if (!bridge?.invoke) return;
    try {
      const res = await bridge.invoke("pet.widget.hiddenSessions");
      if (!disposed && Array.isArray(res?.items)) {
        hiddenItems = res.items;
        renderHiddenSessions();
      }
    } catch {
      /* optional host support */
    }
  }

  function setView(nextView) {
    if (nextView === "settings" && viewMode !== "settings") {
      returnViewFromSettings = viewMode;
      void loadHiddenSessions();
    }
    if (nextView !== "settings") {
      if (viewMode === "settings") {
        settings = normalizeClientSettings(committedSettings);
        applySettings(settings);
      }
      resetHidePetConfirm();
    }
    viewMode = nextView;
    panel.dataset.view = viewMode;
    $("display-settings").hidden = viewMode !== "settings";
    $("task-list").hidden = viewMode !== "list";
    $("task-detail-view").hidden = viewMode !== "detail";
    $("task-nav").hidden = viewMode !== "detail" || visible.length <= 1;
    $("nav-back").hidden = viewMode === "list";
    $("activity-mark").hidden = viewMode !== "list";
    $("display-settings-toggle").setAttribute(
      "aria-expanded",
      String(viewMode === "settings"),
    );
    if (viewMode === "settings") fillSettings();
    renderKey = "";
    render();
  }

  function say(
    id,
    title,
    text = "",
    state = "idle",
    dismissible = true,
    options = {},
  ) {
    const autoHideMs =
      typeof options.autoHideMs === "number" && options.autoHideMs > 0
        ? options.autoHideMs
        : 0;
    if (!panel.hidden) {
      const tone =
        state === "error"
          ? "error"
          : state === "waiting" || state === "working"
            ? "warn"
            : "ok";
      const line = text && text !== title ? `${title} · ${text}` : title;
      showPanelNotice(
        line,
        tone,
        state === "working" ? 0 : autoHideMs || 2800,
      );
      return;
    }
    messages.set(id, {
      id: `message:${id}`,
      title,
      text,
      state,
      localId: id,
      dismissible,
      autoHideMs,
    });
    bubbleId = `message:${id}`;
    acknowledged.delete(bubbleId);
    bubbleOpen = true;
    renderBubbles();
  }

  function pCopy(key, values = {}) {
    if (personaCopy?.formatCopy) {
      const formatted = personaCopy.formatCopy(
        persona,
        key,
        values,
        window.petI18n.locale,
      );
      if (formatted) return formatted;
    }
    const map = {
      working: "widget.task.working",
      waiting: "widget.task.waiting",
      "waiting.plan": "widget.waiting.plan",
      "waiting.permission": "widget.waiting.permission",
      "waiting.ask": "widget.waiting.ask",
      "waiting.askQuestion": "widget.waiting.askQuestion",
      "tool.done": "widget.tool.done",
      "tool.error": "widget.tool.error",
      summarizing: "widget.task.summarizing",
      completed: "widget.task.completed",
      error: "widget.task.error",
      summaryError: "widget.task.summaryError",
      "phase.waitingModel": "widget.phase.waitingModel",
      "phase.waitingSubagents": "widget.phase.waitingSubagents",
      "phase.compacting": "widget.phase.compacting",
      "phase.retrying": "widget.phase.retrying",
      "phase.recovering": "widget.phase.recovering",
    };
    return t(map[key] || key, values);
  }

  const TOOL_ACTION_MAP = {
    read_file: "read",
    view_file: "read",
    view_file_outline: "read",
    view_code_item: "read",
    open_file: "read",
    cat: "read",
    read: "read",
    list_resources: "read",
    read_resource: "read",
    edit_file: "edit",
    write_file: "edit",
    replace_file_content: "edit",
    multi_replace_file_content: "edit",
    apply_patch: "edit",
    str_replace: "edit",
    create_file: "edit",
    delete_file: "edit",
    write: "edit",
    edit: "edit",
    patch: "edit",
    run_command: "command",
    bash: "command",
    shell: "command",
    exec: "command",
    terminal: "command",
    powershell: "command",
    command: "command",
    command_status: "command",
    send_command_input: "command",
    grep_search: "search",
    find_by_name: "search",
    search_files: "search",
    list_dir: "search",
    glob: "search",
    grep: "search",
    rg: "search",
    ls: "search",
    find: "search",
    codegraph_explore: "search",
    search_code: "search",
    search_web: "web",
    web_search: "web",
    "tavily-search": "web",
    "tavily-extract": "web",
    browser_navigate: "web",
    browser_read: "web",
    web_fetch: "web",
    fetch: "web",
    curl: "web",
    test: "test",
    pytest: "test",
    jest: "test",
    vitest: "test",
    screenshot: "image",
    image: "image",
    generate_image: "image",
    enter_plan_mode: "plan",
    exit_plan_mode: "plan",
  };

  function classifyToolAction(toolName) {
    const trimmed = String(toolName || "").trim();
    if (!trimmed) return "other";
    const shortName = trimmed.split(/[:/\\]/).pop().split("__").pop().toLowerCase();
    let category = TOOL_ACTION_MAP[shortName] || "";
    if (!category) {
      if (/^(git_|github|create_pull_request|push_files|merge_pull_request)/.test(shortName)) {
        category = "git";
      } else if (/(?:^|_)(read|view)_/.test(shortName)) {
        category = "read";
      } else if (/(?:^|_)(edit|write|patch|replace)_/.test(shortName)) {
        category = "edit";
      } else if (/(?:^|_)(search|grep|find|list)_/.test(shortName)) {
        category = "search";
      } else if (/(?:^|_)(test|pytest|vitest)/.test(shortName)) {
        category = "test";
      } else if (/(?:^|[-_])(browser|web|fetch)/.test(shortName)) {
        category = "web";
      }
    }
    return TOOL_CATEGORIES.includes(category) ? category : "other";
  }

  function formatToolAction(toolName, status = "success") {
    const trimmed = String(toolName || "").trim();
    if (!trimmed) return "";
    const category = classifyToolAction(trimmed);
    if (category !== "other") {
      const action = t(`widget.tool.action.${category}`);
      if (action && action !== `widget.tool.action.${category}`) {
        return t(
          status === "error"
            ? "widget.tool.friendly.error"
            : "widget.tool.friendly.done",
          { action },
        );
      }
    }
    return pCopy(status === "error" ? "tool.error" : "tool.done", {
      tool: trimmed,
    });
  }

  function workingBubbleAutoHideMs() {
    const sec = Number(settings.bubbleAutoHideSec);
    if (!Number.isFinite(sec)) return 6000;
    if (sec <= 0) return 0;
    return Math.round(Math.max(3, Math.min(30, sec))) * 1000;
  }

  function workingBubbleText(task) {
    const phaseKey = {
      "waiting-model": "phase.waitingModel",
      "waiting-subagents": "phase.waitingSubagents",
      compacting: "phase.compacting",
      retrying: "phase.retrying",
      recovering: "phase.recovering",
    }[task.activityPhase];
    const toolText = task.lastTool?.name
      ? formatToolAction(task.lastTool.name, task.lastTool.status)
      : "";
    const candidates = [];
    if (task.progress) {
      candidates.push({
        at: task.progressAt || 1,
        priority: 3,
        text: task.progress,
      });
    }
    if (toolText) {
      candidates.push({
        at: task.lastToolAt || 0,
        priority: 2,
        text: toolText,
      });
    }
    if (
      phaseKey &&
      (task.activityPhase !== "waiting-model" || !task.progress)
    ) {
      candidates.push({
        at: task.activityAt || 0,
        priority: 1,
        text: pCopy(phaseKey),
      });
    }
    if (!candidates.length) return pCopy("working");
    candidates.sort((a, b) => b.at - a.at || b.priority - a.priority);
    return candidates[0].text;
  }

  function taskMessage(task) {
    let text = task.summary || task.summaryStatus || "";
    if (!text) {
      if (task.state === "working") {
        text = workingBubbleText(task);
      } else if (task.state === "waiting") {
        if (task.waitingSummary) {
          text = task.waitingSummary;
        } else {
          const firstQuestion = task.pendingAsks?.[0]?.questions?.[0]?.question;
          text =
            task.waitingKind === "plan"
              ? pCopy("waiting.plan")
              : task.waitingKind === "permission"
                ? pCopy("waiting.permission")
                : task.waitingKind === "ask"
                  ? firstQuestion
                    ? pCopy("waiting.askQuestion", {
                        question:
                          firstQuestion.length > 48
                            ? `${firstQuestion.slice(0, 48)}…`
                            : firstQuestion,
                      })
                    : pCopy("waiting.ask")
                  : pCopy("waiting");
        }
      } else if (task.state === "error") {
        text = task.errorSummary || pCopy("error");
      } else if (task.state === "completed") {
        text = pCopy("completed");
      } else if (task.state === "summarizing") {
        text = pCopy("summarizing");
      } else if (task.state === "summary-error") {
        text = pCopy("summaryError");
      }
    }
    return {
      id: task.key ? `result:${task.key}` : `task:${task.id}`,
      title: task.title,
      text,
      state: task.state,
      task,
      dismissible: true,
    };
  }

  function workingBubbleTextForScope(task, scope) {
    const normalizedScope = scope === "milestones" ? "summary" : scope;
    if (normalizedScope === "quiet") return null;
    const showPhases = settings.bubbleShowPhases !== "off";
    const phaseKey = NOTABLE_PHASES.has(task.activityPhase)
      ? {
          "waiting-subagents": "phase.waitingSubagents",
          compacting: "phase.compacting",
          retrying: "phase.retrying",
          recovering: "phase.recovering",
        }[task.activityPhase]
      : null;
    const candidates = [];
    if (normalizedScope === "summary") {
      if (summariesEnabled && task.summaryProgress) {
        candidates.push({
          at: task.summaryProgressAt || task.progressAt || 1,
          priority: 3,
          text: task.summaryProgress,
        });
      }
    } else if (normalizedScope === "all") {
      if (summariesEnabled && task.summaryProgress) {
        candidates.push({
          at: task.summaryProgressAt || task.progressAt || 1,
          priority: 4,
          text: task.summaryProgress,
        });
      }
      if (
        settings.bubbleShowText !== false &&
        task.progress &&
        task.progressSource !== "summary"
      ) {
        candidates.push({
          at: task.progressAt || 1,
          priority: 3,
          text: task.progress,
        });
      }
      if (settings.bubbleShowTools !== "off" && task.lastTool?.name) {
        const category = classifyToolAction(task.lastTool.name);
        const allowedTools = Array.isArray(settings.bubbleToolCategories)
          ? settings.bubbleToolCategories
          : TOOL_CATEGORIES;
        if (allowedTools.includes(category)) {
          candidates.push({
            at: task.lastToolAt || 0,
            priority: 2,
            text: formatToolAction(task.lastTool.name, task.lastTool.status),
          });
        }
      }
    }
    if (showPhases && phaseKey) {
      candidates.push({
        at: task.activityAt || 0,
        priority: 1,
        text: pCopy(phaseKey),
      });
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => b.at - a.at || b.priority - a.priority);
    return candidates[0].text;
  }

  function bubbleTaskMessage(task) {
    const scope =
      settings.bubbleScope === "milestones"
        ? "summary"
        : settings.bubbleScope || "summary";
    if (task.state === "working") {
      const text = workingBubbleTextForScope(task, scope);
      if (!text) return null;
      return {
        id: `task:${task.id}`,
        title: task.title,
        text,
        state: task.state,
        task,
        dismissible: true,
      };
    }
    if (task.state === "summarizing") {
      return null;
    }
    return taskMessage(task);
  }

  const messageSignature = (item) =>
    JSON.stringify([item.state, item.title, item.text]);
  const notificationSignature = (item) => messageSignature(item);
  const acknowledgement = (item) => messageSignature(item);
  const isTransientLocal = (item) => !item.task && item.autoHideMs > 0;
  const isUrgentState = (item) =>
    item.state === "waiting" || item.state === "error";
  const compareLiveOrder = (a, b) => {
    const transientDiff = Number(isTransientLocal(a)) - Number(isTransientLocal(b));
    if (transientDiff !== 0) return transientDiff;
    const activeDiff = (b.task?.lastActiveAt || 0) - (a.task?.lastActiveAt || 0);
    if (activeDiff !== 0) return activeDiff;
    const seqDiff = (b.task?.liveSeq || 0) - (a.task?.liveSeq || 0);
    if (seqDiff !== 0) return seqDiff;
    return (arrivalSeq.get(b.id) || 0) - (arrivalSeq.get(a.id) || 0);
  };
  const compareChangedOrder = (a, b) => {
    const transientDiff = Number(isTransientLocal(a)) - Number(isTransientLocal(b));
    if (transientDiff !== 0) return transientDiff;
    const urgentDiff = Number(isUrgentState(b)) - Number(isUrgentState(a));
    if (urgentDiff !== 0) return urgentDiff;
    return compareLiveOrder(a, b);
  };

  function syncBubbleOverflow(current) {
    const contentEl = $("bubble-content");
    const overflows =
      !expandedBubble &&
      contentEl.scrollHeight > contentEl.clientHeight + 2;
    contentEl.classList.toggle("is-clipped", overflows);
    $("bubble-expand").hidden = !expandedBubble && !overflows;
    $("bubble-footer").hidden =
      $("bubble-task").hidden &&
      $("bubble-expand").hidden &&
      $("bubble-dismiss").hidden;
  }

  function stopBubbleTimer() {
    clearTimeout(bubbleTimer);
    if (bubbleDeadline)
      bubbleRemaining = Math.max(0, bubbleDeadline - performance.now());
    bubbleDeadline = 0;
  }
  function startBubbleTimer() {
    stopBubbleTimer();
    const item = bubbleItems.find((value) => value.id === bubbleId);
    const workMs = workingBubbleAutoHideMs();
    const autoMs = item
      ? item.autoHideMs > 0
        ? item.autoHideMs
        : item.state === "working"
          ? workMs
          : 0
      : 0;
    if (
      !bubbleOpen ||
      !autoMs ||
      expandedBubble ||
      drag ||
      $("bubble").matches(":hover, :focus-within")
    ) {
      bubbleRemaining = autoMs || 0;
      return;
    }
    const duration = Math.max(100, bubbleRemaining || autoMs);
    bubbleDeadline = performance.now() + duration;
    bubbleTimer = setTimeout(() => {
      if (item.localId && item.autoHideMs > 0) {
        messages.delete(item.localId);
      }
      bubbleOpen = false;
      stopBubbleTimer();
      renderBubbles();
    }, duration);
  }
  function hideBubbleOnly() {
    const item = bubbleItems.find((value) => value.id === bubbleId);
    if (item) {
      acknowledged.set(item.id, acknowledgement(item));
    }
    if (item?.localId && item.autoHideMs > 0) {
      messages.delete(item.localId);
    }
    bubbleOpen = false;
    stopBubbleTimer();
    renderBubbles();
  }
  function dismissBubble() {
    const item = bubbleItems.find((value) => value.id === bubbleId);
    if (item) acknowledged.set(item.id, acknowledgement(item));
    if (item?.localId) {
      messages.delete(item.localId);
    }
    const resultKey = item?.task?.key;
    bubbleOpen = false;
    stopBubbleTimer();
    if (resultKey) {
      void dismissResult(resultKey);
    } else {
      renderBubbles();
    }
  }
  function renderBubbles() {
    if (drag || panelResize) return;
    const tasks = data.tasks.filter(
      (task) =>
        task.key || task.state === "waiting" || task.state === "working",
    );
    // Clear transient "sent" notices once that session is visibly running/waiting.
    for (const task of tasks) {
      if (task.state === "working" || task.state === "waiting") {
        messages.delete(`send:${task.id}`);
      }
    }
    const allItems = [
      ...messages.values(),
      ...tasks.map(bubbleTaskMessage).filter(Boolean),
    ];
    if (data.available === false)
      allItems.push({
        id: "connection",
        title: t("widget.connection.title"),
        text: t("widget.connection.text"),
        state: "error",
      });
    const ids = new Set(allItems.map((item) => item.id));
    for (const id of acknowledged.keys())
      if (!ids.has(id)) acknowledged.delete(id);
    for (const id of arrivalSeq.keys())
      if (!ids.has(id)) arrivalSeq.delete(id);
    // Keep bubbles strictly suppressed while the task panel is open, while still
    // recording seen signatures so already-viewed updates don't replay on close.
    if (!panel.hidden) {
      messageSignatures = new Map(
        allItems.map((item) => [item.id, notificationSignature(item)]),
      );
      bubbleItems = [];
      bubbleOpen = false;
      expandedBubble = false;
      $("bubble").classList.remove("expanded");
      const wasVisible = !$("bubble").hidden;
      $("bubble").hidden = true;
      stopBubbleTimer();
      if (wasVisible) scheduleWindowFit();
      return;
    }
    const activeUnacked = allItems.filter(
      (item) => acknowledged.get(item.id) !== acknowledgement(item),
    );
    const changed = activeUnacked.filter(
      (item) => messageSignatures.get(item.id) !== notificationSignature(item),
    );
    for (const item of changed) {
      arrivalSeq.set(item.id, ++nextArrivalSeq);
    }
    changed.sort(compareChangedOrder);
    bubbleItems = [...activeUnacked].sort(compareLiveOrder);
    messageSignatures = new Map(
      allItems.map((item) => [item.id, notificationSignature(item)]),
    );
    const previous = bubbleItems.find((item) => item.id === bubbleId);
    const candidate = changed[0];
    if (
      candidate &&
      (!bubbleOpen ||
        !previous ||
        !isTransientLocal(candidate) ||
        isTransientLocal(previous))
    ) {
      bubbleId = candidate.id;
      bubbleOpen = true;
    }
    const wasHidden = $("bubble").hidden;
    $("bubble").hidden = !bubbleOpen || !bubbleItems.length;
    if (wasHidden !== $("bubble").hidden) scheduleWindowFit();
    if ($("bubble").hidden) {
      stopBubbleTimer();
      return;
    }
    if (!bubbleItems.some((item) => item.id === bubbleId))
      bubbleId = bubbleItems[0].id;
    const current = bubbleItems.find((item) => item.id === bubbleId);
    const key = messageSignature(current);
    const identity = `${current.id}:${current.state}`;
    const newMessage = wasHidden || $("bubble").dataset.message !== identity;
    const contentChanged = key !== bubbleKey;
    $("bubble").dataset.message = identity;
    $("bubble-count").textContent =
      data.count > 1 ? t("widget.moreTasks", { count: data.count }) : "";
    $("bubble-count").hidden = !(data.count > 1);
    $("bubble-pager").hidden = true;
    $("bubble-task").hidden = !current.task;
    $("bubble-dismiss").hidden = current.state === "working";
    if (!contentChanged && !newMessage) return;
    bubbleKey = key;
    if (newMessage) {
      expandedBubble = false;
      $("bubble").classList.remove("expanded");
    }
    const isAutoHiding =
      current.autoHideMs > 0 ||
      (current.state === "working" && workingBubbleAutoHideMs() > 0);
    const shouldRenewTimer = newMessage || (contentChanged && isAutoHiding);
    if (shouldRenewTimer) {
      bubbleRemaining =
        current.autoHideMs > 0
          ? current.autoHideMs
          : current.state === "working"
            ? workingBubbleAutoHideMs()
            : 0;
      clearTimeout(bubbleTimer);
      bubbleDeadline = 0;
    }
    const bubbleDims = getBubbleDimensions();
    const minBubbleWidth =
      (expandedBubble ? bubbleDims.expandedWidth : bubbleDims.width) + 8;
    if ((parseFloat(root.style.width) || 0) < minBubbleWidth) {
      root.style.width = `${minBubbleWidth}px`;
    }
    $("bubble-expand").textContent = expandedBubble
      ? t("widget.bubble.collapse")
      : t("widget.viewSummary");
    $("bubble-expand").setAttribute("aria-expanded", String(expandedBubble));
    $("bubble").dataset.state = current.state;
    $("bubble-state").textContent =
      (!current.task && current.state === "completed"
        ? t("widget.state.completed")
        : labels[current.state]) || t("widget.bubble.idle");
    $("bubble-title").textContent = current.title;
    $("bubble-title").hidden = !current.title;
    const bubbleText = $("bubble-text");
    bubbleText.hidden = !current.text;
    if (current.text) {
      if (md?.renderMarkdown) {
        bubbleText.replaceChildren(
          md.renderMarkdown(current.text, { copyLabel: t("widget.md.copy") }),
        );
      } else {
        bubbleText.textContent = current.text;
      }
    } else {
      bubbleText.replaceChildren();
    }
    syncBubbleOverflow(current);
    if (shouldRenewTimer) startBubbleTimer();
    else if (!isAutoHiding) stopBubbleTimer();
    scheduleWindowFit();
  }

  let moveAt = -Infinity;
  let direction = 0;
  let gesture = 3;
  let gestureUntil = performance.now() + 600;
  let completionKey;
  let inFlight = false;
  let polling = false;
  let refreshQueued = false;
  let pollFailures = 0;
  let spriteRetryAfter = 0;
  let spriteFailures = 0;
  let disposed = false;
  let renderedRow = -1;
  let renderedFrame = -1;

  function animate() {
    if (disposed || document.hidden) return;
    if (!drag) fitToScreen();
    const now = performance.now();
    if (now - elapsedUpdatedAt > 10000) updateElapsed();
    const x = window.screenX;
    if ((x !== lastX || window.screenY !== lastY) && now > fitSettlesAt)
      fitAnchor = null;
    lastY = window.screenY;
    if (x !== lastX) {
      direction = x > lastX ? 1 : 2;
      moveAt = now;
      lastX = x;
    }
    const state = spotlight?.state;
    const base =
      state === "waiting"
        ? 6
        : state === "error"
          ? 5
          : state === "completed" ||
              state === "summarizing" ||
              state === "summary-error"
            ? 8
            : state === "working"
              ? 7
              : 0;
    const next =
      now - moveAt < 150
        ? direction
        : now < gestureUntil && base !== 6 && base !== 5
          ? gesture
          : base;
    if (row !== next) {
      row = next;
      stateAt = now;
    }
    frame = motion.matches
      ? 0
      : Math.floor((now - stateAt) / 135) % frames[row];
    const rowChanged = row !== renderedRow;
    if (rowChanged) {
      renderedRow = row;
      root.dataset.state = states[row];
    }
    if (rowChanged || frame !== renderedFrame || !sprite.style.backgroundPosition) {
      renderedFrame = frame;
      sprite.style.backgroundPosition = `${(frame / 7) * 100}% ${(row / (atlasRows - 1)) * 100}%`;
    }
  }

  function showPanel(show, options = {}) {
    const fromKeyboard = options.fromKeyboard === true;
    const opening = panel.hidden && show;
    panel.hidden = !show;
    root.classList.toggle("panel-open", show);
    petTarget.setAttribute("aria-expanded", String(show));
    if (show) {
      bubbleOpen = false;
      expandedBubble = false;
      $("bubble").classList.remove("expanded");
      $("bubble").hidden = true;
      stopBubbleTimer();
      for (const [localId, msg] of messages.entries()) {
        if (msg.autoHideMs > 0) messages.delete(localId);
      }
      root.style.width = `${Math.max(parseFloat(root.style.width) || 0, settings.width + 8)}px`;
      render();
      refresh();
    }
    scheduleWindowFit();
    if (opening && fromKeyboard) $("close-activity").focus({ preventScroll: true });
    if (!show) {
      clearPanelNotice();
      if (viewMode === "settings") setView(returnViewFromSettings);
      resetHidePetConfirm();
      if (fromKeyboard) {
        petTarget.focus({ preventScroll: true });
      } else if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    }
  }

  function taskHistoryStateKey(task) {
    return JSON.stringify([
      task.state,
      task.turnId || "",
      task.key || "",
      task.progress || "",
      task.lastActiveAt || 0,
    ]);
  }

  async function loadHistory(sessionId, stateKey, force = false) {
    if (!sessionId || !bridge?.invoke) return;
    const existing = historyStore.get(sessionId);
    const age = existing ? performance.now() - existing.fetchedAt : Infinity;
    if (
      !force &&
      existing &&
      (existing.status === "loading" ||
        (existing.stateKey === stateKey && age < 2500))
    )
      return;
    const seq = (historySeq.get(sessionId) || 0) + 1;
    historySeq.set(sessionId, seq);
    if (!existing) {
      historyStore.set(sessionId, {
        status: "loading",
        rounds: [],
        fetchedAt: performance.now(),
        stateKey,
      });
      render();
    } else {
      existing.fetchedAt = performance.now();
      existing.stateKey = stateKey;
    }
    try {
      const response = await bridge.invoke("pet.widget.history", {
        sessionId,
        rounds: HISTORY_ROUNDS,
      });
      if (disposed || historySeq.get(sessionId) !== seq) return;
      historyStore.set(sessionId, {
        status: response?.available ? "ready" : "error",
        rounds: Array.isArray(response?.rounds) ? response.rounds : [],
        reason: response?.reason || "error",
        fetchedAt: performance.now(),
        stateKey,
      });
      pruneClientCaches();
      render();
    } catch {
      if (disposed || historySeq.get(sessionId) !== seq) return;
      historyStore.set(sessionId, {
        status: "error",
        rounds: [],
        reason: "error",
        fetchedAt: performance.now(),
        stateKey,
      });
      render();
    }
  }

  function openTaskDetail(task) {
    if (!task) return;
    const changed = activeTaskId !== task.id;
    activeTaskId = task.id;
    if (changed) {
      scrolledHistoryIds.delete(task.id);
      input.value = drafts.get(activeTaskId) || "";
    }
    showPanel(true);
    setView("detail");
    void loadHistory(task.id, taskHistoryStateKey(task), true);
  }

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function formatRelativeTime(timestamp) {
    if (
      typeof timestamp !== "number" ||
      !Number.isFinite(timestamp) ||
      timestamp <= 0
    )
      return "";
    const diffMs = Math.max(0, Date.now() - timestamp);
    const minutes = Math.floor(diffMs / 60000);
    if (minutes < 1) return t("widget.time.now");
    if (minutes < 60) return t("widget.time.minutes", { count: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return t("widget.time.hours", { count: hours });
    const days = Math.floor(hours / 24);
    if (days < 7) return t("widget.time.days", { count: days });
    return new Date(timestamp).toLocaleDateString(window.petI18n.locale, {
      month: "numeric",
      day: "numeric",
    });
  }

  function askDraftKey(sessionId, requestId) {
    return `${sessionId}:${requestId}`;
  }

  function ensureAskDraft(sessionId, ask) {
    const key = askDraftKey(sessionId, ask.requestId);
    let draft = askDrafts.get(key);
    if (!draft || draft.selections.length !== ask.questions.length) {
      draft = {
        selections: ask.questions.map(() => new Set()),
        customTexts: ask.questions.map(() => ""),
        submitting: false,
      };
      askDrafts.set(key, draft);
    }
    return draft;
  }

  function buildAskAnswers(ask, draft) {
    return ask.questions.map((question, index) => {
      const picked = [...(draft.selections[index] || [])];
      const custom = String(draft.customTexts[index] || "").trim();
      if (question.multiSelect) {
        const combined = custom ? [...new Set([...picked, custom])] : picked;
        return combined.length ? combined : null;
      }
      if (custom) return [custom];
      if (picked.length) return [picked[0]];
      return null;
    });
  }

  function syncAskSlotUI(slot, ask, draft) {
    if (!slot || !ask || !draft) return;
    slot.querySelectorAll(".ask-option").forEach((btn) => {
      const qIndex = Number(btn.dataset.qIndex);
      const label = btn.dataset.optLabel || "";
      const selected = Boolean(draft.selections[qIndex]?.has(label));
      btn.classList.toggle("selected", selected);
      btn.setAttribute("aria-pressed", String(selected));
      btn.disabled = draft.submitting;
    });
    slot.querySelectorAll(".ask-other-input").forEach((inputEl) => {
      const qIndex = Number(inputEl.dataset.qIndex);
      if (document.activeElement !== inputEl) {
        inputEl.value = draft.customTexts[qIndex] || "";
      }
      inputEl.disabled = draft.submitting;
    });
    const answers = buildAskAnswers(ask, draft);
    const hasAnswer = answers.some((item) => Array.isArray(item) && item.length > 0);
    const submitBtn = slot.querySelector("[data-ask-submit]");
    if (submitBtn) {
      submitBtn.disabled = draft.submitting || !hasAnswer;
      submitBtn.textContent = draft.submitting
        ? t("widget.ask.submitting")
        : t("widget.ask.submit");
    }
    const skipBtn = slot.querySelector("[data-ask-skip]");
    if (skipBtn) skipBtn.disabled = draft.submitting;
  }

  function renderAskSlot(target) {
    const slot = $("task-ask-slot");
    // Drop drafts for asks that are no longer pending on any session.
    const activeKeys = new Set();
    for (const task of data.tasks) {
      for (const ask of task.pendingAsks || []) {
        activeKeys.add(askDraftKey(task.id, ask.requestId));
      }
    }
    for (const key of askDrafts.keys()) {
      if (!activeKeys.has(key)) askDrafts.delete(key);
    }
    const activeAsk =
      viewMode === "detail" && target?.pendingAsks?.length
        ? target.pendingAsks[0]
        : null;
    if (!activeAsk) {
      if (!slot.hidden || askRenderKey) {
        slot.hidden = true;
        slot.replaceChildren();
        askRenderKey = "";
      }
      return;
    }
    const nextAskKey = JSON.stringify([
      target.id,
      activeAsk,
      window.petI18n.locale,
    ]);
    const draft = ensureAskDraft(target.id, activeAsk);
    slot.hidden = false;
    if (nextAskKey === askRenderKey) {
      syncAskSlotUI(slot, activeAsk, draft);
      return;
    }
    askRenderKey = nextAskKey;
    slot.dataset.sessionId = target.id;
    slot.dataset.requestId = activeAsk.requestId;

    const card = node("div", "ask-card");
    const head = node("div", "ask-head");
    head.append(node("span", "ask-badge", t("widget.ask.badge")));
    if (activeAsk.questions.length > 1) {
      head.append(
        node(
          "span",
          "ask-count",
          t("widget.ask.count", { count: activeAsk.questions.length }),
        ),
      );
    }
    card.append(head);

    const questionsWrap = node("div", "ask-questions-scroll");
    activeAsk.questions.forEach((question, qIndex) => {
      const block = node("div", "ask-question-block");
      const titleRow = node("p", "ask-question-title");
      const prefix =
        activeAsk.questions.length > 1 ? `${qIndex + 1}. ` : "";
      titleRow.append(node("span", "", `${prefix}${question.question}`));
      titleRow.append(
        node(
          "span",
          "ask-mode-tag",
          question.multiSelect ? t("widget.ask.multi") : t("widget.ask.single"),
        ),
      );
      block.append(titleRow);

      const optionsWrap = node("div", "ask-options");
      for (const opt of question.options) {
        const btn = node("button", "ask-option");
        btn.type = "button";
        btn.dataset.qIndex = String(qIndex);
        btn.dataset.optLabel = opt.label;
        btn.dataset.multi = String(Boolean(question.multiSelect));
        btn.setAttribute("aria-pressed", "false");
        const indicator = node("span", "ask-indicator", "✓");
        indicator.setAttribute("aria-hidden", "true");
        const body = node("span", "ask-option-body");
        body.append(node("span", "ask-option-label", opt.label));
        if (opt.description) {
          body.append(node("span", "ask-option-desc", opt.description));
        }
        btn.append(indicator, body);
        optionsWrap.append(btn);
      }
      block.append(optionsWrap);

      const otherInput = document.createElement("input");
      otherInput.type = "text";
      otherInput.className = "ask-other-input";
      otherInput.maxLength = 1000;
      otherInput.autocomplete = "off";
      otherInput.dataset.qIndex = String(qIndex);
      otherInput.placeholder = t("widget.ask.otherPlaceholder");
      otherInput.value = draft.customTexts[qIndex] || "";
      block.append(otherInput);

      questionsWrap.append(block);
    });
    card.append(questionsWrap);

    const actions = node("div", "ask-actions");
    const skipBtn = node("button", "quiet-button", t("widget.ask.skip"));
    skipBtn.type = "button";
    skipBtn.dataset.askSkip = activeAsk.requestId;
    const submitBtn = node("button", "primary-button", t("widget.ask.submit"));
    submitBtn.type = "button";
    submitBtn.dataset.askSubmit = activeAsk.requestId;
    actions.append(skipBtn, submitBtn);
    card.append(actions);

    slot.replaceChildren(card);
    syncAskSlotUI(slot, activeAsk, draft);
  }

  function renderHistoryInto(container, task) {
    const entry = historyStore.get(task.id);
    if (!entry || entry.status === "loading") {
      container.append(node("p", "history-status", t("widget.history.loading")));
      return;
    }
    if (entry.status === "error") {
      container.append(
        node(
          "p",
          "history-status",
          entry.reason === "permission"
            ? t("widget.history.permission")
            : t("widget.history.error"),
        ),
      );
      return;
    }
    if (!entry.rounds.length) {
      container.append(node("p", "history-status", t("widget.history.empty")));
      return;
    }
    container.append(
      node(
        "h3",
        "",
        t("widget.history.heading", { count: entry.rounds.length }),
      ),
    );
    const historyList = node("div", "history-list");
    historyList.dataset.historyFor = task.id;
    for (const turn of entry.rounds) {
      const turnEl = node("div", "history-turn");
      for (const msg of turn.messages) {
        const msgEl = node("div", "history-msg");
        msgEl.dataset.role = msg.role;
        if (msg.isError) msgEl.classList.add("is-error");
        const head = node("div", "history-msg-head");
        head.append(
          node(
            "span",
            "history-role",
            msg.role === "user"
              ? t("widget.history.role.user")
              : t("widget.history.role.assistant"),
          ),
        );
        if (msg.at) {
          head.append(
            node(
              "time",
              "",
              new Date(msg.at).toLocaleTimeString(window.petI18n.locale, {
                hour: "2-digit",
                minute: "2-digit",
              }),
            ),
          );
        }
        if (msg.status === "streaming") {
          head.append(
            node("span", "history-streaming", t("widget.history.streaming")),
          );
        }
        const msgKey = `${task.id}:${msg.id}`;
        const isLong =
          msg.content.length > LONG_MESSAGE_CHARS ||
          msg.content.split("\n").length > 6;
        const isOpen = expandedMessages.has(msgKey);
        const bodyWrap = node(
          "div",
          isLong && !isOpen
            ? "md-body history-msg-body clamped"
            : "md-body history-msg-body",
        );
        if (md?.renderMarkdown) {
          bodyWrap.append(
            md.renderMarkdown(msg.content, { copyLabel: t("widget.md.copy") }),
          );
        } else {
          bodyWrap.textContent = msg.content;
        }
        msgEl.append(head, bodyWrap);
        if (isLong) {
          const toggle = node(
            "button",
            "history-toggle",
            isOpen ? t("widget.history.less") : t("widget.history.more"),
          );
          toggle.type = "button";
          toggle.dataset.toggleMessage = msgKey;
          msgEl.append(toggle);
        }
        if (msg.truncated && (!isLong || isOpen)) {
          const note = node("div", "history-truncated-note");
          note.append(node("span", "", t("widget.history.truncated")));
          const openBtn = node(
            "button",
            "history-open-full",
            t("widget.history.openFull"),
          );
          openBtn.type = "button";
          openBtn.dataset.openSession = task.id;
          note.append(openBtn);
          msgEl.append(note);
        }
        turnEl.append(msgEl);
      }
      historyList.append(turnEl);
    }
    container.append(historyList);
  }

  function render() {
    if (drag || panelResize) return;
    spotlight =
      data.tasks.find(
        (task) => task.state === "waiting" || task.state === "error",
      ) || data.tasks.find((task) => task.state === "working" || task.key);
    const completed = data.tasks.find((task) => task.state === "completed");
    if (completed && completionKey !== completed.key) {
      completionKey = completed.key;
      gesture = 4;
      gestureUntil = performance.now() + 720;
    }
    visible = data.tasks.slice(0, settings.maxTasks);
    let target =
      visible.find((task) => task.id === activeTaskId) ||
      data.tasks.find((task) => task.id === activeTaskId) ||
      null;
    if (viewMode === "detail" && !target && data.available !== false) {
      if (visible.length) {
        target = visible[0];
        activeTaskId = target.id;
        input.value = drafts.get(activeTaskId) || "";
      } else {
        activeTaskId = null;
        viewMode = "list";
        panel.dataset.view = "list";
      }
    }

    // Update header & view visibility
    panel.dataset.view = viewMode;
    $("display-settings").hidden = viewMode !== "settings";
    $("task-list").hidden = viewMode !== "list";
    $("task-detail-view").hidden = viewMode !== "detail";
    $("task-nav").hidden = viewMode !== "detail" || visible.length <= 1;
    $("nav-back").hidden = viewMode === "list";
    $("activity-mark").hidden = viewMode !== "list";
    const headerDot = $("detail-header-dot");
    if (viewMode === "detail" && target) {
      headerDot.hidden = target.state === "idle";
      headerDot.dataset.state = target.state;
      $("header-title").textContent = target.title;
      $("header-title").title = target.title;
    } else if (viewMode === "settings") {
      headerDot.hidden = true;
      $("header-title").textContent = t("widget.settings.title");
      $("header-title").title = "";
    } else {
      headerDot.hidden = true;
      $("header-title").textContent = t("widget.title");
      $("header-title").title = "";
    }

    $("activity-count").textContent =
      data.count === null
        ? t("widget.count.incomplete")
        : data.count > 0
          ? t("widget.count.running", { count: data.count })
          : t("widget.count.shown", { count: visible.length });
    $("activity-count").dataset.active = String(data.count > 0);
    renderBubbles();
    renderAskSlot(target);

    if (viewMode === "detail" && target && !panel.hidden) {
      const stateKey = taskHistoryStateKey(target);
      const cachedHistory = historyStore.get(target.id);
      if (
        !cachedHistory ||
        cachedHistory.stateKey !== stateKey ||
        (target.state === "working" &&
          performance.now() - cachedHistory.fetchedAt >= 1800)
      ) {
        void loadHistory(target.id, stateKey, false);
      }
    }

    if (target) {
      const busy = ["working", "waiting"].includes(target.state);
      $("chat-target").textContent = t("widget.chat.target", {
        title: target.title,
      });
      input.setAttribute("aria-label", $("chat-target").textContent);
      input.placeholder = busy
        ? t("widget.chat.busyPlaceholder")
        : t("widget.chat.placeholder");
      $("chat-send").disabled =
        inFlight || !input.value.trim() || !data.available || busy;
    }

    const activeHistory = target ? historyStore.get(target.id) : null;
    const nextKey = JSON.stringify([
      viewMode,
      visible,
      activeTaskId,
      activeHistory
        ? [
            activeHistory.status,
            activeHistory.reason || "",
            activeHistory.rounds,
          ]
        : null,
      [...expandedMessages],
      data.available,
      settings.maxTasks,
      persona.preset,
      persona.callName,
      persona.emojiMode,
      persona.summaryStates,
      window.petI18n.locale,
    ]);
    if (nextKey === renderKey) return;
    const selection = window.getSelection();
    if (
      selection &&
      !selection.isCollapsed &&
      ($("task-list").contains(selection.anchorNode) ||
        $("task-context").contains(selection.anchorNode))
    )
      return;
    renderKey = nextKey;

    if (viewMode === "list") {
      const list = $("task-list");
      const scroll = list.scrollTop;
      list.replaceChildren();
      if (!visible.length) {
        const empty = node("div", "task-empty");
        empty.append(
          node(
            "strong",
            "",
            data.available ? t("widget.empty.tasks") : t("widget.empty.sessions"),
          ),
          node(
            "span",
            "",
            data.available
              ? t("widget.empty.start")
              : t("widget.empty.permission"),
          ),
        );
        list.append(empty);
      }
      for (let index = 0; index < visible.length; index++) {
        const task = visible[index];
        const item = node("article", "task");
        item.dataset.state = task.state;
        const button = node("button", "task-button");
        button.type = "button";
        button.dataset.task = String(index);
        button.dataset.taskIdentity = task.id;
        const head = node("div", "task-head");
        const dot = node("span", "task-dot");
        dot.setAttribute("aria-hidden", "true");
        const title = node("span", "task-title", task.title);
        head.append(dot, title);
        if (task.lastActiveAt > 0) {
          const timeEl = node(
            "span",
            "task-time",
            formatRelativeTime(task.lastActiveAt),
          );
          timeEl.dataset.activeAt = String(task.lastActiveAt);
          head.append(timeEl);
        }
        button.append(head);
        const previewText = taskMessage(task).text;
        if (task.state !== "idle" && previewText) {
          const progressEl = node("span", "task-progress");
          if (md?.renderInlineMarkdown) {
            progressEl.append(md.renderInlineMarkdown(previewText));
          } else {
            progressEl.textContent = previewText;
          }
          button.append(progressEl);
        }
        if (task.state !== "idle") {
          const meta = node("small", "task-meta", labels[task.state]);
          if (task.observedAt && task.state === "working") {
            const elapsed = node("span", "task-elapsed");
            elapsed.dataset.since = String(task.observedAt);
            meta.append(elapsed);
          }
          button.append(meta);
        }
        item.append(button);
        if (task.key) {
          const dismiss = node(
            "button",
            "result-dismiss",
            t("widget.bubble.dismiss"),
          );
          dismiss.type = "button";
          dismiss.dataset.dismiss = task.key;
          dismiss.setAttribute(
            "aria-label",
            t("widget.dismiss.task", { title: task.title }),
          );
          item.append(dismiss);
        } else {
          const chevron = node("span", "task-chevron", "›");
          chevron.setAttribute("aria-hidden", "true");
          item.append(chevron);
        }
        list.append(item);
      }
      list.scrollTop = scroll;
    } else if (viewMode === "detail" && target) {
      // Render top navigation pills
      const nav = $("task-nav");
      nav.replaceChildren(
        ...visible.map((task) => {
          const pill = node(
            "button",
            task.id === target.id ? "nav-pill active" : "nav-pill",
          );
          pill.type = "button";
          pill.dataset.navTask = task.id;
          pill.dataset.state = task.state;
          pill.title = task.title;
          pill.setAttribute("aria-current", task.id === target.id ? "page" : "false");
          const pDot = node("span", "nav-pill-dot");
          pDot.setAttribute("aria-hidden", "true");
          const pLabel = node("span", "nav-pill-label", task.title);
          pill.append(pDot, pLabel);
          return pill;
        }),
      );
      nav.querySelector(".nav-pill.active")?.scrollIntoView({
        inline: "nearest",
        block: "nearest",
      });

      // Render task context area
      const ctx = $("task-context");
      const prevScrollId = ctx.dataset.contextFor;
      const prevScrollTop = ctx.scrollTop;
      ctx.dataset.contextFor = target.id;
      ctx.replaceChildren();
      if (target.summary || target.summaryStatus) {
        const callout = node("div", "summary-callout");
        callout.dataset.state = target.state;
        callout.append(
          node("span", "summary-callout-label", t("widget.summary.label")),
        );
        const sumBody = node("div", "md-body");
        const sumText = target.summary || target.summaryStatus;
        if (md?.renderMarkdown) {
          sumBody.append(
            md.renderMarkdown(sumText, { copyLabel: t("widget.md.copy") }),
          );
        } else {
          sumBody.textContent = sumText;
        }
        callout.append(sumBody);
        ctx.append(callout);
      }
      if (target.state === "working" && target.steps?.length) {
        ctx.append(node("h3", "", t("widget.steps")));
        const steps = node("ol", "step-list");
        for (const step of target.steps) {
          const stepRow = node("li", "");
          const time = node(
            "time",
            "",
            new Date(step.at).toLocaleTimeString(window.petI18n.locale, {
              hour: "2-digit",
              minute: "2-digit",
            }),
          );
          stepRow.append(time, node("span", "", step.text));
          steps.append(stepRow);
        }
        ctx.append(steps);
      }
      renderHistoryInto(ctx, target);
      if (target.state === "working") {
        ctx.append(node("p", "progress-note", t("widget.progressNote")));
      }

      // Restore or auto-scroll to newest round
      if (prevScrollId === target.id && scrolledHistoryIds.has(target.id)) {
        ctx.scrollTop = prevScrollTop;
      } else if (activeHistory?.status === "ready") {
        ctx.scrollTop = ctx.scrollHeight;
        scrolledHistoryIds.add(target.id);
      }

      // Render docked action buttons
      const actions = $("detail-actions");
      actions.replaceChildren();
      const openBtn = node("button", "quiet-button", t("widget.openSession"));
      openBtn.type = "button";
      openBtn.dataset.openSession = target.id;
      actions.append(openBtn);
      if (target.key) {
        const ackBtn = node("button", "quiet-button", t("widget.bubble.dismiss"));
        ackBtn.type = "button";
        ackBtn.dataset.dismiss = target.key;
        actions.append(ackBtn);
      }
      const hideBtn = node(
        "button",
        "quiet-button hide-session-btn",
        t("widget.hideSession"),
      );
      hideBtn.type = "button";
      hideBtn.dataset.hideSession = target.id;
      hideBtn.dataset.hideTitle = target.title;
      hideBtn.title = t("widget.hideSession.title");
      actions.append(hideBtn);
    }

    updateElapsed();
    scheduleWindowFit();
  }

  let elapsedUpdatedAt = 0;
  function updateElapsed() {
    document.querySelectorAll("[data-since]").forEach((el) => {
      const minutes = Math.max(
        0,
        Math.floor((Date.now() - Number(el.dataset.since)) / 60000),
      );
      el.textContent =
        " · " +
        (minutes
          ? t("widget.observedMinutes", { count: minutes })
          : t("widget.justStarted"));
    });
    document.querySelectorAll("[data-active-at]").forEach((el) => {
      el.textContent = formatRelativeTime(Number(el.dataset.activeAt));
    });
    elapsedUpdatedAt = performance.now();
  }

  async function refresh() {
    if (disposed || !bridge?.invoke) return;
    if (polling) {
      refreshQueued = true;
      return;
    }
    polling = true;
    try {
      const result = await bridge.invoke("pet.widget.state");
      if (disposed) return;
      if (!result || !result.activity || !Array.isArray(result.activity.tasks)) {
        throw new Error("Invalid widget state payload");
      }
      pollFailures = 0;
      data = result.activity;
      if (typeof result.summariesEnabled === "boolean") {
        summariesEnabled = result.summariesEnabled;
      }
      if (result.persona) {
        const nextPersona = personaCopy?.normalize
          ? personaCopy.normalize(result.persona)
          : result.persona;
        if (JSON.stringify(nextPersona) !== JSON.stringify(persona)) {
          persona = nextPersona;
          renderKey = "";
          bubbleKey = "";
        }
      }
      if (result.widgetSettings) {
        const nextWidgetSettings = normalizeClientSettings(
          result.widgetSettings,
        );
        if (
          JSON.stringify(nextWidgetSettings) !==
          JSON.stringify(committedSettings)
        ) {
          const autoHideChanged =
            nextWidgetSettings.bubbleAutoHideSec !==
            committedSettings.bubbleAutoHideSec;
          committedSettings = normalizeClientSettings(nextWidgetSettings);
          if (autoHideChanged && bubbleOpen) {
            const cur = bubbleItems.find((value) => value.id === bubbleId);
            if (cur?.state === "working" && !cur.autoHideMs) {
              clearTimeout(bubbleTimer);
              bubbleDeadline = 0;
              bubbleRemaining =
                nextWidgetSettings.bubbleAutoHideSec <= 0
                  ? 0
                  : nextWidgetSettings.bubbleAutoHideSec * 1000;
            }
          }
          if (viewMode === "settings") {
            settings = normalizeClientSettings({
              ...nextWidgetSettings,
              width: settings.width,
              height: settings.height,
              maxTasks: settings.maxTasks,
            });
            applySettings(settings);
          } else {
            settings = nextWidgetSettings;
            fillSettings();
          }
        }
      }
      const previousScale = scale;
      scale = Number.isFinite(result.petScale)
        ? Math.min(1.25, Math.max(0.75, result.petScale))
        : 1;
      if (scale !== previousScale) {
        applyPetGeometry();
      }
      render();
      const id = result.pet?.id || null;
      if (petId !== id && (!id || performance.now() >= spriteRetryAfter)) {
        petId = id;
        spriteBounds = null;
        sprite.hidden = true;
        sprite.style.backgroundImage = "";
        revokeSpriteObjectUrl();
        fallback.hidden = false;
        renderedRow = -1;
        renderedFrame = -1;
        applyPetGeometry();
        if (id) {
          const image = await bridge
            .invoke("pet.widget.sprite", { id })
            .catch(() => null);
          if (disposed || petId !== id) return;
          if (image?.spritesheetBase64) {
            spriteFailures = 0;
            spriteRetryAfter = 0;
            atlasRows = image.version === 2 ? 11 : 9;
            const spriteAsset = createSpriteUrl(image.spritesheetBase64);
            spriteBounds = await measureSpriteBounds(spriteAsset.url, atlasRows);
            if (disposed || petId !== id) {
              if (spriteAsset.isObjectUrl) {
                try {
                  URL.revokeObjectURL(spriteAsset.url);
                } catch {
                  /* ignore */
                }
              }
              return;
            }
            revokeSpriteObjectUrl();
            if (spriteAsset.isObjectUrl) currentSpriteObjectUrl = spriteAsset.url;
            sprite.style.backgroundImage = `url(${spriteAsset.url})`;
            sprite.style.backgroundSize = `800% ${atlasRows * 100}%`;
            sprite.hidden = false;
            fallback.hidden = true;
            renderedRow = -1;
            renderedFrame = -1;
            messages.delete("sprite");
            applyPetGeometry();
          } else {
            petId = undefined;
            spriteFailures = Math.min(spriteFailures + 1, 5);
            spriteRetryAfter =
              performance.now() +
              [3000, 8000, 20000, 40000, 60000][spriteFailures - 1];
            if (!messages.has("sprite"))
              say(
                "sprite",
                t("widget.sprite.error.title"),
                t("widget.sprite.error.text"),
                "error",
              );
          }
        } else {
          spriteFailures = 0;
          spriteRetryAfter = 0;
        }
      }
    } catch {
      pollFailures = Math.min(pollFailures + 1, 5);
      const prevTasks = Array.isArray(data?.tasks) ? data.tasks : [];
      data = {
        tasks: prevTasks.filter((task) => task?.key),
        count: null,
        available: false,
      };
      try {
        render();
      } catch {
        /* Isolate render failures so polling recovers on the next tick. */
      }
      if (sprite.hidden) petId = undefined;
    } finally {
      polling = false;
      if (refreshQueued && !disposed) {
        refreshQueued = false;
        queueMicrotask(() => void refresh());
      }
    }
  }

  petTarget.addEventListener("click", (event) => {
    if (dragged && event.detail > 0) {
      dragged = false;
      return;
    }
    dragged = false;
    if (event.detail === 0) showPanel(true, { fromKeyboard: true });
    else {
      if (document.activeElement === petTarget) petTarget.blur();
      gesture = 3;
      gestureUntil = performance.now() + 650;
    }
  });
  petTarget.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    if (document.activeElement === petTarget) petTarget.blur();
    dragged = false;
    drag = {
      id: event.pointerId,
      x: event.screenX,
      y: event.screenY,
      left: screenX,
      top: screenY,
      width: Math.max(
        hostMinWidth,
        outerWidth || Math.ceil(root.getBoundingClientRect().width * viewportZoom),
      ),
      height: Math.max(
        hostMinHeight,
        outerHeight || Math.ceil(root.getBoundingClientRect().height * viewportZoom),
      ),
      nextX: screenX,
      nextY: screenY,
      lastX: screenX,
      lastY: screenY,
    };
    try {
      petTarget.setPointerCapture(event.pointerId);
    } catch {
      /* Synthetic test events have no active pointer. */
    }
    stopBubbleTimer();
    petTarget.classList.add("dragging");
    event.preventDefault();
  });
  petTarget.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.screenX - drag.x,
      dy = event.screenY - drag.y;
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) > 10000 || Math.abs(dy) > 10000) return;
    if (!dragged && Math.abs(dx) + Math.abs(dy) < 3) return;
    dragged = true;
    drag.nextX = Math.round(drag.left + dx);
    drag.nextY = Math.round(drag.top + dy);
    if (!dragFrame) dragFrame = requestAnimationFrame(moveDraggedWindow);
  });
  function moveDraggedWindow(forceSizeRestore = false) {
    dragFrame = 0;
    if (!drag) return;
    const moved = drag.nextX !== drag.lastX || drag.nextY !== drag.lastY;
    if (!moved && !forceSizeRestore) return;
    if (moved) {
      window.moveTo(drag.nextX, drag.nextY);
      drag.lastX = drag.nextX;
      drag.lastY = drag.nextY;
    }
    if (
      forceSizeRestore ||
      Math.abs(window.outerWidth - drag.width) > 2 ||
      Math.abs(window.outerHeight - drag.height) > 2
    ) {
      window.resizeTo(drag.width, drag.height);
    }
  }
  function endDrag(event) {
    if (
      !drag ||
      (event?.pointerId !== undefined && event.pointerId !== drag.id)
    )
      return;
    const id = drag.id;
    const moved = dragged;
    if (moved && event?.type === "pointerup") {
      const dx = event.screenX - drag.x;
      const dy = event.screenY - drag.y;
      if (Number.isFinite(dx) && Number.isFinite(dy) && Math.abs(dx) <= 10000 && Math.abs(dy) <= 10000) {
        drag.nextX = Math.round(drag.left + dx);
        drag.nextY = Math.round(drag.top + dy);
      }
    }
    cancelAnimationFrame(dragFrame);
    dragFrame = 0;
    if (moved) moveDraggedWindow(true);
    const finalX = drag.lastX;
    const finalY = drag.lastY;
    drag = null;
    if (petTarget.hasPointerCapture(id)) petTarget.releasePointerCapture(id);
    petTarget.classList.remove("dragging");
    if (!moved) {
      startBubbleTimer();
      return;
    }
    const petBox = $("pet-stage").getBoundingClientRect();
    fitAnchor = {
      petX: finalX + petBox.left * viewportZoom,
      petY: finalY + petBox.top * viewportZoom,
    };
    fitSettlesAt = performance.now() + 180;
    render();
    startBubbleTimer();
    scheduleWindowFit();
  }
  petTarget.addEventListener("pointerup", endDrag);
  petTarget.addEventListener("pointercancel", endDrag);
  petTarget.addEventListener("lostpointercapture", endDrag);
  window.addEventListener("blur", () => endDrag());
  petTarget.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (document.activeElement === petTarget) petTarget.blur();
    showPanel(true, { fromKeyboard: false });
  });

  $("nav-back").addEventListener("click", () => {
    if (viewMode === "settings") setView(returnViewFromSettings);
    else setView("list");
  });
  $("close-activity").addEventListener("click", (event) =>
    showPanel(false, { fromKeyboard: event.detail === 0 }),
  );
  window.addEventListener("keydown", (event) => {
    // Guard against accidental Ctrl/Cmd+W or Alt+F4 closing the always-on-top widget
    // while it still holds OS window focus after interacting with the pet or bubbles.
    if (
      ((event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        String(event.key || "").toLowerCase() === "w") ||
      (event.altKey && event.key === "F4")
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (!panel.hidden) {
        showPanel(false, { fromKeyboard: true });
      }
      return;
    }
    if (event.key === "Escape" && !panel.hidden) {
      if (viewMode === "settings") {
        setView(returnViewFromSettings);
        $("display-settings-toggle").focus();
      } else if (viewMode === "detail") {
        setView("list");
      } else {
        showPanel(false, { fromKeyboard: true });
      }
    }
  });
  // Block accidental file/link drop navigation that would unload the widget document.
  window.addEventListener("dragover", (event) => event.preventDefault());
  window.addEventListener("drop", (event) => event.preventDefault());

  // Safe two-step pet hide inside Aa settings (eliminates accidental pet-hover close)
  $("hide-pet-button").addEventListener("click", () => {
    if (!hidePetConfirming) {
      hidePetConfirming = true;
      const btn = $("hide-pet-button");
      btn.classList.add("confirming");
      btn.textContent = t("widget.hidePet.confirm");
      clearTimeout(hidePetConfirmTimer);
      hidePetConfirmTimer = setTimeout(resetHidePetConfirm, 4000);
      return;
    }
    resetHidePetConfirm();
    bridge
      ?.invoke("ui.closePanel")
      .catch(() =>
        say(
          "close",
          t("widget.close.error.title"),
          t("widget.close.error.text"),
          "error",
        ),
      );
  });

  $("restore-all-hidden").addEventListener("click", async () => {
    try {
      const res = await bridge.invoke("pet.widget.clearHiddenSessions");
      hiddenItems = res?.items || [];
      renderHiddenSessions();
      refresh();
    } catch {
      say("hidden", t("widget.hidden.error"), "", "error");
    }
  });

  $("hidden-sessions-list").addEventListener("click", async (event) => {
    const btn = event.target.closest("[data-unhide-session]");
    if (!btn) return;
    try {
      const res = await bridge.invoke("pet.widget.unhideSession", {
        sessionId: btn.dataset.unhideSession,
      });
      hiddenItems = res?.items || [];
      renderHiddenSessions();
      refresh();
    } catch {
      say("hidden", t("widget.hidden.error"), "", "error");
    }
  });

  root.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const task = event.target.closest("[data-task]");
    if (task) openTaskDetail(visible[task.dataset.task]);
  });

  async function dismissResult(key) {
    if (!key) return;
    data.tasks = data.tasks.map((task) => {
      if (task.key !== key) return task;
      const {
        key: _k,
        summary: _s,
        summaryStatus: _ss,
        settledAt: _sa,
        ...rest
      } = task;
      return { ...rest, state: "idle" };
    });
    render();
    const result = await bridge
      ?.invoke("pet.widget.dismissResult", { key })
      .catch(() => null);
    if (!result?.dismissed) {
      say(
        "dismiss",
        t("widget.dismiss.error.title"),
        t("widget.dismiss.error.text"),
        "error",
      );
      refresh();
      return;
    }
    refresh();
  }

  $("bubble-dismiss").addEventListener("click", dismissBubble);
  $("bubble-close").addEventListener("click", dismissBubble);
  $("bubble").addEventListener("pointerenter", stopBubbleTimer);
  $("bubble").addEventListener("pointerleave", startBubbleTimer);
  $("bubble").addEventListener("focusin", stopBubbleTimer);
  $("bubble").addEventListener("focusout", () =>
    setTimeout(startBubbleTimer, 0),
  );
  $("bubble-count").addEventListener("click", () => showPanel(true));
  $("bubble-task").addEventListener("click", () => {
    const item = bubbleItems.find((item) => item.id === bubbleId);
    if (item?.task) {
      hideBubbleOnly();
      openTaskDetail(item.task);
    }
  });
  $("bubble-expand").addEventListener("click", () => {
    expandedBubble = !expandedBubble;
    $("bubble").classList.toggle("expanded", expandedBubble);
    if (expandedBubble) {
      const bubbleDims = getBubbleDimensions();
      root.style.width = `${Math.max(parseFloat(root.style.width) || 0, bubbleDims.expandedWidth + 8)}px`;
    }
    $("bubble-expand").textContent = expandedBubble
      ? t("widget.bubble.collapse")
      : t("widget.viewSummary");
    $("bubble-expand").setAttribute("aria-expanded", String(expandedBubble));
    const current = bubbleItems.find((item) => item.id === bubbleId);
    if (current) syncBubbleOverflow(current);
    if (expandedBubble) {
      stopBubbleTimer();
    } else if (current && (current.state === "working" || current.autoHideMs > 0)) {
      bubbleRemaining = current.autoHideMs || 6000;
      startBubbleTimer();
    }
    scheduleWindowFit();
  });

  // Navigation bar clicks
  $("task-nav").addEventListener("click", (event) => {
    const pill = event.target.closest("[data-nav-task]");
    if (!pill) return;
    const task = visible.find((item) => item.id === pill.dataset.navTask);
    if (task) openTaskDetail(task);
  });

  // List clicks -> Jump to detail view
  $("task-list").addEventListener("click", async (event) => {
    const dismiss = event.target.closest("[data-dismiss]");
    if (dismiss) {
      await dismissResult(dismiss.dataset.dismiss);
      return;
    }
    const task = event.target.closest("[data-task]");
    if (task) openTaskDetail(visible[task.dataset.task]);
  });

  // Shared Markdown link & code-copy delegation (works in both detail context and bubble)
  async function handleMarkdownClick(event) {
    const copyBtn = event.target.closest("[data-copy-code]");
    if (copyBtn) {
      const code = copyBtn.dataset.copyCode || "";
      let copied = false;
      try {
        if (bridge?.invoke) {
          await bridge.invoke("clipboard.writeText", code);
          copied = true;
        }
      } catch {
        /* fallback to navigator clipboard */
      }
      if (!copied) {
        try {
          await navigator.clipboard?.writeText(code);
          copied = true;
        } catch {
          /* ignore */
        }
      }
      if (copied) {
        copyBtn.textContent = t("widget.md.copied");
        setTimeout(() => {
          copyBtn.textContent = t("widget.md.copy");
        }, 1400);
      }
      return true;
    }
    const link = event.target.closest("[data-external-url]");
    if (link) {
      event.preventDefault();
      const url = link.dataset.externalUrl;
      if (url && bridge?.invoke) {
        bridge.invoke("shell.openExternal", { url }).catch(() => {});
      }
      return true;
    }
    return false;
  }

  $("bubble-content").addEventListener("click", (event) => {
    void handleMarkdownClick(event);
  });

  $("task-ask-slot").addEventListener("click", async (event) => {
    const slot = $("task-ask-slot");
    const sessionId = slot.dataset.sessionId;
    const requestId = slot.dataset.requestId;
    const task = data.tasks.find((item) => item.id === sessionId);
    const ask = task?.pendingAsks?.find((item) => item.requestId === requestId);
    if (!task || !ask) return;
    const draft = ensureAskDraft(sessionId, ask);
    if (draft.submitting) return;

    const optionBtn = event.target.closest(".ask-option");
    if (optionBtn) {
      const qIndex = Number(optionBtn.dataset.qIndex);
      const label = optionBtn.dataset.optLabel || "";
      const question = ask.questions[qIndex];
      if (!question) return;
      const set = draft.selections[qIndex];
      if (question.multiSelect) {
        if (set.has(label)) set.delete(label);
        else set.add(label);
      } else {
        const wasSelected = set.has(label);
        set.clear();
        if (!wasSelected) {
          set.add(label);
          draft.customTexts[qIndex] = "";
          const otherInput = slot.querySelector(
            `.ask-other-input[data-q-index="${qIndex}"]`,
          );
          if (otherInput) otherInput.value = "";
        }
      }
      syncAskSlotUI(slot, ask, draft);
      return;
    }

    const submitBtn = event.target.closest("[data-ask-submit]");
    const skipBtn = event.target.closest("[data-ask-skip]");
    if (!submitBtn && !skipBtn) return;

    const isSkip = Boolean(skipBtn);
    const answers = isSkip
      ? ask.questions.map(() => null)
      : buildAskAnswers(ask, draft);
    if (!isSkip && !answers.some((item) => Array.isArray(item) && item.length > 0))
      return;

    draft.submitting = true;
    syncAskSlotUI(slot, ask, draft);
    const res = await bridge
      ?.invoke("pet.widget.answerAsk", { sessionId, requestId, answers })
      .catch(() => ({ status: "error" }));
    if (disposed) return;

    if (res?.status === "answered") {
      askDrafts.delete(askDraftKey(sessionId, requestId));
      // Optimistically remove the answered ask from local state so the card closes smoothly.
      data.tasks = data.tasks.map((item) => {
        if (item.id !== sessionId) return item;
        const remaining = (item.pendingAsks || []).filter(
          (entry) => entry.requestId !== requestId,
        );
        return {
          ...item,
          pendingAsks: remaining.length ? remaining : undefined,
          ...(remaining.length ? {} : { state: "working", waitingKind: undefined }),
        };
      });
      render();
      showPanelNotice(
        isSkip ? t("widget.ask.skipped") : t("widget.ask.answered"),
        "ok",
        2600,
      );
      void refresh();
    } else if (res?.status === "expired") {
      askDrafts.delete(askDraftKey(sessionId, requestId));
      showPanelNotice(t("widget.ask.expired"), "warn", 2800);
      void refresh();
    } else if (res?.status === "denied") {
      draft.submitting = false;
      syncAskSlotUI(slot, ask, draft);
      showPanelNotice(t("widget.ask.denied"), "warn", 4200);
    } else {
      draft.submitting = false;
      syncAskSlotUI(slot, ask, draft);
      showPanelNotice(t("widget.ask.error"), "error", 3200);
    }
  });

  $("task-ask-slot").addEventListener("input", (event) => {
    const inputEl = event.target.closest(".ask-other-input");
    if (!inputEl) return;
    const slot = $("task-ask-slot");
    const sessionId = slot.dataset.sessionId;
    const requestId = slot.dataset.requestId;
    const task = data.tasks.find((item) => item.id === sessionId);
    const ask = task?.pendingAsks?.find((item) => item.requestId === requestId);
    if (!task || !ask) return;
    const draft = ensureAskDraft(sessionId, ask);
    const qIndex = Number(inputEl.dataset.qIndex);
    const question = ask.questions[qIndex];
    if (!question) return;
    draft.customTexts[qIndex] = inputEl.value;
    if (!question.multiSelect && inputEl.value.trim()) {
      draft.selections[qIndex].clear();
    }
    syncAskSlotUI(slot, ask, draft);
  });

  $("task-context").addEventListener("click", async (event) => {
    if (await handleMarkdownClick(event)) return;
    const toggleMsg = event.target.closest("[data-toggle-message]");
    if (toggleMsg) {
      const key = toggleMsg.dataset.toggleMessage;
      if (expandedMessages.has(key)) expandedMessages.delete(key);
      else expandedMessages.add(key);
      render();
      return;
    }
    const openFull = event.target.closest("[data-open-session]");
    if (openFull) {
      try {
        await bridge.invoke("pet.widget.openSession", {
          sessionId: openFull.dataset.openSession,
        });
      } catch {
        say("session", t("widget.openError"), "", "error");
      }
    }
  });

  $("detail-actions").addEventListener("click", async (event) => {
    const dismiss = event.target.closest("[data-dismiss]");
    if (dismiss) {
      await dismissResult(dismiss.dataset.dismiss);
      return;
    }
    const open = event.target.closest("[data-open-session]");
    if (open) {
      try {
        await bridge.invoke("pet.widget.openSession", {
          sessionId: open.dataset.openSession,
        });
      } catch {
        say("session", t("widget.openError"), "", "error");
      }
      return;
    }
    const hide = event.target.closest("[data-hide-session]");
    if (hide) {
      const sessionId = hide.dataset.hideSession;
      const title = hide.dataset.hideTitle || "";
      try {
        const res = await bridge.invoke("pet.widget.hideSession", {
          sessionId,
          title,
        });
        hiddenItems = res?.items || hiddenItems;
        data.tasks = data.tasks.filter((item) => item.id !== sessionId);
        activeTaskId = null;
        setView("list");
        say(
          "hidden",
          t("widget.hidden.done.title"),
          t("widget.hidden.done.text"),
          "completed",
          true,
          { autoHideMs: 2800 },
        );
        refresh();
      } catch {
        say("hidden", t("widget.hidden.error"), "", "error");
      }
    }
  });

  input.addEventListener("input", () => {
    if (activeTaskId) drafts.set(activeTaskId, input.value);
    render();
  });
  $("quick-chat").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeTaskId || !input.value.trim() || inFlight || !data.available)
      return;
    const sessionId = activeTaskId;
    const text = input.value;
    inFlight = true;
    const targetName =
      data.tasks.find((task) => task.id === sessionId)?.title ||
      t("widget.session.selected");
    say(
      `send:${sessionId}`,
      t("widget.send.progress"),
      targetName,
      "working",
      false,
    );
    render();
    const result = await bridge
      .invoke("pet.widget.send", { sessionId, text })
      .catch(() => null);
    if (result?.status === "sent") {
      if (drafts.get(sessionId) === text) drafts.delete(sessionId);
      if (activeTaskId === sessionId && input.value === text) input.value = "";
      historyStore.delete(sessionId);
      scrolledHistoryIds.delete(sessionId);
    }
    say(
      `send:${sessionId}`,
      result?.status === "sent"
        ? t("widget.send.done")
        : result?.status === "busy"
          ? t("widget.send.busy")
          : t("widget.send.unknown"),
      targetName,
      result?.status === "sent"
        ? "completed"
        : result?.status === "busy"
          ? "waiting"
          : "error",
      true,
      result?.status === "sent" ? { autoHideMs: 2200 } : {},
    );
    inFlight = false;
    render();
    refresh();
  });

  $("display-settings-toggle").addEventListener("click", () =>
    setView(viewMode === "settings" ? returnViewFromSettings : "settings"),
  );
  $("display-settings").addEventListener("input", () => {
    if ($("display-settings").checkValidity()) {
      settings = normalizeClientSettings(readSettingsForm());
      applySettings(settings);
    }
  });
  $("display-settings").addEventListener("change", () => {
    if ($("display-settings").checkValidity()) {
      settings = normalizeClientSettings(readSettingsForm());
      applySettings(settings);
    }
  });
  async function saveSettings(value) {
    if (savingSettings) return;
    savingSettings = true;
    $("save-display-settings").disabled = $("reset-display-settings").disabled =
      true;
    try {
      const latestRaw = await bridge
        .invoke("pet.widget.settings")
        .catch(() => committedSettings);
      const latest = normalizeClientSettings(latestRaw);
      const nextPayload = normalizeClientSettings({
        ...latest,
        width: value?.width ?? settings.width,
        height: value?.height ?? settings.height,
        maxTasks: value?.maxTasks ?? settings.maxTasks,
      });
      settings = normalizeClientSettings(
        await bridge.invoke("pet.widget.saveSettings", nextPayload),
      );
      committedSettings = normalizeClientSettings(settings);
      fillSettings();
      render();
      say(
        "settings",
        t("widget.settings.done.title"),
        t("widget.settings.done.text", settings),
        "completed",
        true,
        { autoHideMs: 2800 },
      );
    } catch {
      settings = normalizeClientSettings(committedSettings);
      fillSettings();
      render();
      say(
        "settings",
        t("widget.settings.error.title"),
        t("widget.settings.error.text"),
        "error",
      );
    } finally {
      savingSettings = false;
      $("save-display-settings").disabled = $(
        "reset-display-settings",
      ).disabled = false;
    }
  }
  const resizeHandle = $("panel-resize");
  function beginPanelResize(event) {
    if (event.button !== 0 || savingSettings) return;
    event.preventDefault();
    const box = panel.getBoundingClientRect();
    panelResize = {
      id: event.pointerId,
      target: event.currentTarget,
      axis: event.currentTarget.dataset.resize,
      x: event.screenX,
      y: event.screenY,
      width: box.width,
      height: box.height,
      right: screenX + outerWidth,
      bottom: screenY + outerHeight,
      anchor: {
        petX:
          screenX +
          $("pet-stage").getBoundingClientRect().left * viewportZoom,
        petY:
          screenY + $("pet-stage").getBoundingClientRect().top * viewportZoom,
      },
      settings: { ...settings },
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      /* Synthetic or already-ended pointers cannot be captured. */
    }
    stopBubbleTimer();
  }
  function movePanelResize(event) {
    if (!panelResize || panelResize.id !== event.pointerId) return;
    const width = Math.round(
      Math.min(
        1200,
        Math.max(
          280,
          panelResize.width +
            (panelResize.axis === "height"
              ? 0
              : event.screenX - panelResize.x) /
              viewportZoom,
        ),
      ),
    );
    const height = Math.round(
      Math.min(
        1000,
        Math.max(
          240,
          panelResize.height +
            (panelResize.axis === "width" ? 0 : event.screenY - panelResize.y) /
              viewportZoom,
        ),
      ),
    );
    settings = { ...settings, width, height };
    fitAnchor = {
      petX:
        panelResize.anchor.petX + (width - panelResize.width) * viewportZoom,
      petY:
        panelResize.anchor.petY + (height - panelResize.height) * viewportZoom,
    };
    applySettings(settings);
  }
  function endPanelResize(event) {
    if (
      !panelResize ||
      (event?.pointerId !== undefined && event.pointerId !== panelResize.id)
    )
      return;
    const previous = panelResize;
    panelResize = null;
    if (previous.target.hasPointerCapture(previous.id))
      previous.target.releasePointerCapture(previous.id);
    if (event?.type === "pointercancel" || event?.type === "blur")
      settings = previous.settings;
    else void saveSettings({ ...settings });
    fillSettings();
    render();
    startBubbleTimer();
    scheduleWindowFit();
  }
  for (const handle of [
    resizeHandle,
    ...panel.querySelectorAll("[data-resize]"),
  ]) {
    handle.addEventListener("pointerdown", beginPanelResize);
    handle.addEventListener("pointermove", movePanelResize);
    handle.addEventListener("pointerup", endPanelResize);
    handle.addEventListener("pointercancel", endPanelResize);
    handle.addEventListener("lostpointercapture", endPanelResize);
  }
  window.addEventListener("blur", endPanelResize);
  let keyboardResizeTimer;
  resizeHandle.addEventListener("keydown", (event) => {
    const direction = {
      ArrowLeft: [-10, 0],
      ArrowRight: [10, 0],
      ArrowUp: [0, -10],
      ArrowDown: [0, 10],
    }[event.key];
    if (!direction || savingSettings) return;
    event.preventDefault();
    settings = {
      ...settings,
      width: Math.min(1200, Math.max(280, settings.width + direction[0])),
      height: Math.min(1000, Math.max(240, settings.height + direction[1])),
    };
    applySettings(settings);
    clearTimeout(keyboardResizeTimer);
    keyboardResizeTimer = setTimeout(
      () => void saveSettings({ ...settings }),
      400,
    );
  });
  $("display-settings").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("display-settings").checkValidity())
      void saveSettings(readSettingsForm());
    else
      say(
        "settings",
        t("widget.settings.size.title"),
        t("widget.settings.size.text"),
        "error",
      );
  });
  $("reset-display-settings").addEventListener(
    "click",
    () =>
      void saveSettings({
        ...committedSettings,
        width: defaults.width,
        height: defaults.height,
        maxTasks: defaults.maxTasks,
      }),
  );
  fillSettings();
  applyPetGeometry();
  if (bridge?.invoke) {
    bridge
      .invoke("pet.widget.settings")
      .then((value) => {
        if (!disposed) {
          settings = normalizeClientSettings(value);
          committedSettings = normalizeClientSettings(settings);
          fillSettings();
          render();
        }
      })
      .catch(() =>
        say(
          "settings",
          t("widget.settings.load.title"),
          t("widget.settings.load.text"),
          "error",
        ),
      );
    bridge
      .invoke("pet.persona.settings")
      .then((value) => {
        if (!disposed && value && typeof value === "object") {
          persona = personaCopy?.normalize
            ? personaCopy.normalize(value)
            : value;
          renderKey = "";
          bubbleKey = "";
          render();
        }
      })
      .catch(() => {});
  } else {
    say("bridge", t("widget.bridge.title"), t("widget.bridge.text"), "error");
  }
  const animation = setInterval(animate, 65);
  let pollTimer = 0;
  function nextPollDelay() {
    if (pollFailures > 0) {
      return [2800, 4500, 7000, 10000, 12000][Math.min(pollFailures - 1, 4)];
    }
    const hasActive =
      Array.isArray(data?.tasks) &&
      data.tasks.some((task) =>
        ["working", "waiting", "summarizing"].includes(task.state),
      );
    return hasActive ? 1200 : 2800;
  }
  function schedulePoll() {
    if (disposed) return;
    clearTimeout(pollTimer);
    pollTimer = setTimeout(async () => {
      try {
        await refresh();
      } catch {
        /* Never allow an unhandled error to terminate the polling loop. */
      } finally {
        schedulePoll();
      }
    }, nextPollDelay());
  }
  const unsubTurnEnded = bridge?.on?.("session:turnEnded", () => {
    void refresh();
  });
  const unsubTurnStarted = bridge?.on?.("session:turnStarted", () => {
    void refresh();
  });
  window.addEventListener("resize", () => {
    if (drag || disposed || performance.now() < fitSettlesAt) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(scheduleWindowFit, 160);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !disposed) {
      animate();
      void refresh();
    }
  });
  window.addEventListener(
    "pagehide",
    () => {
      disposed = true;
      clearInterval(animation);
      clearTimeout(pollTimer);
      unsubTurnEnded?.();
      unsubTurnStarted?.();
      cancelAnimationFrame(fitFrame);
      cancelAnimationFrame(dragFrame);
      clearTimeout(resizeTimer);
      clearTimeout(bubbleTimer);
      clearTimeout(panelNoticeTimer);
      clearTimeout(keyboardResizeTimer);
      clearTimeout(hidePetConfirmTimer);
      revokeSpriteObjectUrl();
    },
    { once: true },
  );
  animate();
  void refresh().finally(schedulePoll);

  window.addEventListener("pet-locale-changed", () => {
    Object.assign(labels, buildLabels());
    $("bubble-title").textContent = "";
    bubbleKey = "";
    renderKey = "";
    askRenderKey = "";
    render();
    if (bubbleOpen) renderBubbles();
  });
})();
