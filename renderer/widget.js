(() => {
  const bridge = window.pluginBridge;
  const $ = (id) => document.getElementById(id);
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
  const labels = {
    waiting: "需要你确认",
    error: "出错",
    completed: "已完成",
    summarizing: "摘要生成中",
    "summary-error": "摘要失败",
    working: "运行中",
    idle: "空闲",
    unknown: "未知",
  };
  const drafts = new Map();
  const messages = new Map();
  const acknowledged = new Map();
  let bubbleOpen = false;
  let expandedBubble = false;
  let fitFrame = 0;
  let resizeTimer = 0;
  let fitSettlesAt = 0;
  let viewportZoom = 1;
  let fitAnchor = null;
  let drag = null;
  let dragFrame = 0;
  let dragged = false;
  const defaults = {
    width: 420,
    height: 360,
    fontSize: 15,
    fontFamily: "sans",
  };
  let settings = { ...defaults };
  let savingSettings = false;
  let bubbleItems = [];
  let bubbleId = null;
  let bubbleKey = "";
  let messageSignatures = new Map();
  let data = { tasks: [], count: null };
  let visible = [];
  let spotlight = null;
  let selected = null;
  let renderKey = "";
  let petId;
  let atlasRows = 9;
  let scale = 1;
  let row = 0;
  let frame = 0;
  let stateAt = 0;
  let lastX = window.screenX;
  let lastY = window.screenY;
  let previousInsets = "";

  function fitToScreen() {
    // Screen work areas and native window coordinates are in DIPs; the panel uses CSS pixels.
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

  function applySettings(value) {
    root.style.setProperty("--panel-width", `${value.width}px`);
    root.style.setProperty("--panel-height", `${value.height}px`);
    root.style.setProperty("--ui-font-size", `${value.fontSize}px`);
    root.style.setProperty(
      "--ui-small-size",
      `${Math.max(13, value.fontSize - 2)}px`,
    );
    root.style.setProperty("--ui-heading-size", `${value.fontSize + 3}px`);
    root.style.setProperty(
      "--widget-font",
      {
        rounded: "var(--font-display)",
        sans: "var(--font-body)",
        system: "system-ui, sans-serif",
      }[value.fontFamily] || "var(--font-body)",
    );
    root.classList.toggle(
      "narrow-panel",
      Math.min(value.width, innerWidth) < 380,
    );
    $("font-size-value").textContent = `${value.fontSize} px`;
    scheduleWindowFit();
  }

  function scheduleWindowFit() {
    if (fitFrame) return;
    fitFrame = requestAnimationFrame(() => {
      fitFrame = 0;
      if (drag || disposed) return;
      const delay = fitSettlesAt - performance.now();
      if (delay > 0) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(scheduleWindowFit, delay);
        return;
      }
      // Windows can report outer and inner bounds a frame apart while resizing.
      // Ignore native rounding noise instead of mistaking it for a zoom change.
      const measuredZoom = window.outerWidth / window.innerWidth || 1;
      if (Math.abs(measuredZoom - viewportZoom) > 0.04)
        viewportZoom = Math.round(measuredZoom * 20) / 20;
      const zoom = viewportZoom;
      const availableWidth = (screen.availWidth || 1920) / zoom;
      const availableHeight = (screen.availHeight || 1080) / zoom;
      const pet = document.querySelector(".pet-stage");
      const bubble = $("bubble");
      const panelWidth =
        parseFloat(root.style.getPropertyValue("--panel-width")) ||
        settings.width;
      const panelHeight =
        parseFloat(root.style.getPropertyValue("--panel-height")) ||
        settings.height;
      const width = Math.min(
        availableWidth,
        Math.max(
          120 / zoom,
          pet.getBoundingClientRect().width + 8,
          panel.hidden ? 0 : panelWidth + 8,
          bubble.hidden ? 0 : (expandedBubble ? 340 : 260) + 8,
        ),
      );
      root.style.width = `${width}px`;
      const height = Math.min(
        availableHeight,
        Math.max(
          120 / zoom,
          document.querySelector(".companion").getBoundingClientRect().height +
            8 +
            (panel.hidden ? 0 : panelHeight + 10),
        ),
      );
      root.style.height = `${height}px`;
      const targetWidth = Math.ceil(width * zoom);
      const targetHeight = Math.ceil(height * zoom);
      if (
        Math.abs(outerWidth - targetWidth) <= 4 &&
        Math.abs(outerHeight - targetHeight) <= 4
      )
        return;
      // Keep the pet at the same bottom-right screen position while the content expands above it.
      fitAnchor ||= {
        right: screenX + outerWidth,
        bottom: screenY + outerHeight,
      };
      fitSettlesAt = performance.now() + 180;
      window.resizeTo(targetWidth, targetHeight);
      window.moveTo(
        Math.max(screen.availLeft || 0, fitAnchor.right - targetWidth),
        Math.max(screen.availTop || 0, fitAnchor.bottom - targetHeight),
      );
    });
  }

  function fillSettings() {
    $("panel-width").value = settings.width;
    $("panel-height").value = settings.height;
    $("panel-font-size").value = settings.fontSize;
    $("panel-font-family").value = settings.fontFamily;
    applySettings(settings);
  }

  function readSettingsForm() {
    return {
      width: Number($("panel-width").value),
      height: Number($("panel-height").value),
      fontSize: Number($("panel-font-size").value),
      fontFamily: $("panel-font-family").value,
    };
  }

  function showSettings(show) {
    $("display-settings").hidden = !show;
    panel.classList.toggle("settings-open", show);
    $("display-settings-toggle").setAttribute("aria-expanded", String(show));
    fillSettings();
  }

  function say(id, title, text = "", state = "idle", dismissible = true) {
    messages.set(id, {
      id: `message:${id}`,
      title,
      text,
      state,
      localId: id,
      dismissible,
    });
    // Feedback stays available until acknowledged; repeated operations replace their own status.
    bubbleId = `message:${id}`;
    acknowledged.delete(bubbleId);
    bubbleOpen = true;
    renderBubbles();
  }

  function taskMessage(task) {
    const descriptions = {
      working: "正在努力处理中，有新进展会在这里告诉你。",
      waiting: "需要你确认，请回到 PI-Desktop 的原会话处理。",
      summarizing: "任务已结束，正在整理这次的完成摘要…",
      completed: "这次任务已经完成啦。",
      error: "任务遇到问题，请到原会话查看详情。",
      "summary-error": "任务已结束，暂时没能生成摘要。",
    };
    return {
      id: task.key ? `result:${task.key}` : `task:${task.id}`,
      title: task.title,
      text:
        task.summary || task.summaryStatus || descriptions[task.state] || "",
      state: task.state,
      task,
      dismissible: true,
    };
  }

  function renderBubbles() {
    const tasks = data.tasks.filter(
      (task) =>
        task.key || task.state === "waiting" || task.state === "working",
    );
    const allItems = [...messages.values(), ...tasks.map(taskMessage)];
    if (data.available === false)
      allItems.push({
        id: "connection",
        title: "暂时读不到任务状态",
        text: "请检查 PI-Desktop 中的插件权限和连接，恢复后会继续更新。",
        state: "error",
      });
    const currentIds = new Set(allItems.map((item) => item.id));
    for (const id of acknowledged.keys()) {
      if (!currentIds.has(id)) acknowledged.delete(id);
    }
    bubbleItems = allItems.filter(
      (item) => acknowledged.get(item.id) !== JSON.stringify(item),
    );
    const changed = bubbleItems.filter(
      (item) => messageSignatures.get(item.id) !== JSON.stringify(item),
    );
    messageSignatures = new Map(
      allItems.map((item) => [item.id, JSON.stringify(item)]),
    );
    if (changed.length) {
      bubbleId = changed[0].id;
      bubbleOpen = true;
    }
    const wasHidden = $("bubble").hidden;
    $("bubble").hidden = !bubbleOpen || !bubbleItems.length;
    if (wasHidden !== $("bubble").hidden) scheduleWindowFit();
    if ($("bubble").hidden) {
      return;
    }
    if (!bubbleItems.some((item) => item.id === bubbleId))
      bubbleId = bubbleItems[0].id;
    const current = bubbleItems.find((item) => item.id === bubbleId);
    const key = JSON.stringify(current);
    $("bubble-count").textContent =
      data.count === null
        ? "状态待更新"
        : data.count > 0
          ? `${data.count} 个运行中`
          : "";
    $("bubble-pager").hidden = bubbleItems.length < 2;
    $("bubble-position").textContent =
      `${bubbleItems.indexOf(current) + 1} / ${bubbleItems.length}`;
    $("bubble-dismiss").hidden = false;
    if (key === bubbleKey) return;
    bubbleKey = key;
    expandedBubble = false;
    $("bubble").classList.remove("expanded");
    $("bubble-expand").textContent = "展开";
    $("bubble-expand").setAttribute("aria-expanded", "false");
    $("bubble-expand").hidden =
      current.text.length < 70 && current.title.length < 32;
    $("bubble").dataset.state = current.state;
    $("bubble-state").textContent =
      current.id === "idle" ? "陪着你" : labels[current.state] || "陪着你";
    $("bubble-title").textContent = current.title;
    $("bubble-text").textContent = current.text;
    $("bubble-text").hidden = !current.text;
    $("bubble-content").scrollTop = 0;
    scheduleWindowFit();
  }
  let moveAt = -Infinity;
  let direction = 0;
  let gesture = 3;
  let gestureUntil = performance.now() + 600;
  let completionKey;
  let inFlight = false;
  let polling = false;
  let disposed = false;

  function animate() {
    fitToScreen();
    const now = performance.now();
    const x = window.screenX;
    if ((x !== lastX || window.screenY !== lastY) && now > fitSettlesAt)
      fitAnchor = null;
    lastY = window.screenY;
    // Native drag regions don't deliver DOM pointer movement.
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
          : state === "completed" || state === "summarizing"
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
    root.dataset.state = states[row];
    sprite.style.backgroundPosition = `${(frame / 7) * 100}% ${(row / (atlasRows - 1)) * 100}%`;
    sprite.style.transform = fallback.style.transform = `scale(${scale})`;
  }

  function showPanel(show) {
    const opening = panel.hidden && show;
    panel.hidden = !show;
    root.classList.toggle("panel-open", show);
    petTarget.setAttribute("aria-expanded", String(show));
    scheduleWindowFit();
    if (show) refresh();
    if (opening) $("close-activity").focus({ preventScroll: true });
    if (!show) {
      showSettings(false);
      petTarget.focus({ preventScroll: true });
    }
  }

  function choose(task) {
    if (selected !== task.id) {
      selected = task.id;
      input.value = drafts.get(selected) || "";
      gesture = 3;
      gestureUntil = performance.now() + 650;
    }
    showPanel(true);
    showSettings(false);
    render();
    const message = taskMessage(task);
    if (task.key || task.state === "working" || task.state === "waiting") {
      acknowledged.delete(message.id);
      bubbleId = message.id;
      bubbleOpen = true;
      bubbleKey = "";
      renderBubbles();
    }
    input.focus();
  }

  function render() {
    spotlight = data.tasks.find(
      (task) =>
        task.state === "waiting" || task.key || task.state === "working",
    );
    const completed = data.tasks.find((task) => task.state === "completed");
    if (completed && completionKey !== completed.key) {
      completionKey = completed.key;
      gesture = 4;
      gestureUntil = performance.now() + 720;
    }
    const count = $("activity-count");
    count.textContent = data.count === null ? "状态不全" : `${data.count} 运行`;
    count.dataset.active = String(data.count > 0);
    renderBubbles();
    const target =
      data.tasks.find((task) => task.id === selected && !task.key) ||
      data.tasks.find((task) => task.id === selected);
    const form = $("quick-chat");
    form.hidden = !target;
    $("task-hint").hidden = Boolean(target) || !data.tasks.length;
    if (target) {
      $("chat-target").textContent = `发给 ${target.title}`;
      $("chat-target").title = target.title;
      input.setAttribute("aria-label", `发给 ${target.title}`);
      $("chat-send").disabled =
        inFlight || !input.value.trim() || !data.available;
    }
    const liveIds = new Set(
      data.tasks
        .filter(
          (task) =>
            task.key || task.state === "waiting" || task.state === "working",
        )
        .map((task) => task.id),
    );
    visible = data.tasks.filter(
      (task) =>
        task.key ||
        task.state === "waiting" ||
        task.state === "working" ||
        !liveIds.has(task.id),
    );
    const nextKey = JSON.stringify([visible, selected, data.available]);
    if (nextKey === renderKey) return;
    renderKey = nextKey;
    const list = $("task-list");
    const scroll = list.scrollTop;
    list.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement("div");
      empty.className = "task-empty";
      const title = document.createElement("strong");
      title.textContent = data.available ? "暂时没有任务" : "暂时读不到会话";
      const help = document.createElement("span");
      help.textContent = data.available
        ? "在 PI-Desktop 开始对话，小伙伴会在这里帮你留意进度。"
        : "请检查 PI-Desktop 中的插件权限。";
      empty.append(title, help);
      list.append(empty);
    }
    for (const [index, task] of visible.entries()) {
      const item = document.createElement("div");
      item.className = "task";
      item.dataset.state = task.state;
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.task = index;
      button.title = `${task.title} · ${labels[task.state]}`;
      button.setAttribute("aria-pressed", String(task.id === selected));
      const title = document.createElement("span");
      title.className = "task-title";
      title.textContent = task.title;
      const status = document.createElement("small");
      status.textContent = labels[task.state];
      button.append(title, status);
      item.append(button);
      if (task.key) {
        const dismiss = document.createElement("button");
        dismiss.type = "button";
        dismiss.className = "result-dismiss";
        dismiss.dataset.dismiss = task.key;
        dismiss.setAttribute("aria-label", `关闭「${task.title}」提示`);
        dismiss.textContent = "×";
        item.append(dismiss);
      }
      list.append(item);
    }
    list.scrollTop = scroll;
  }

  async function refresh() {
    if (disposed || polling || !bridge?.invoke) return;
    polling = true;
    try {
      const result = await bridge.invoke("pet.widget.state");
      if (disposed) return;
      data = result.activity;
      const previousScale = scale;
      scale = Number.isFinite(result.petScale)
        ? Math.min(1.25, Math.max(0.75, result.petScale))
        : 1;
      if (scale !== previousScale) {
        root.style.setProperty(
          "--pet-size",
          `${Math.max(128, Math.ceil(122 * scale + 6))}px`,
        );
        scheduleWindowFit();
      }
      render();
      const id = result.pet?.id || null;
      if (petId !== id) {
        petId = id;
        sprite.hidden = true;
        fallback.hidden = false;
        if (id) {
          const image = await bridge
            .invoke("pet.widget.sprite", { id })
            .catch(() => null);
          if (disposed) return;
          if (image) {
            atlasRows = image.version === 2 ? 11 : 9;
            sprite.style.backgroundImage = `url(data:image/webp;base64,${image.spritesheetBase64})`;
            sprite.style.backgroundSize = `800% ${atlasRows * 100}%`;
            sprite.hidden = false;
            fallback.hidden = true;
            messages.delete("sprite");
          } else {
            petId = undefined;
            if (!messages.has("sprite"))
              say(
                "sprite",
                "宠物图片暂时没加载出来",
                "先让小猫陪着你，我会再试一次。",
                "error",
              );
          }
        }
      }
    } catch {
      data = {
        tasks: data.tasks.filter((task) => task.key),
        count: null,
        available: false,
      };
      render();
      if (sprite.hidden) petId = undefined;
    } finally {
      polling = false;
    }
  }

  petTarget.addEventListener("click", (event) => {
    if (dragged && event.detail > 0) {
      dragged = false;
      return;
    }
    dragged = false;
    if (event.detail === 0) showPanel(true);
    else {
      gesture = 3;
      gestureUntil = performance.now() + 650;
    }
  });
  petTarget.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    dragged = false;
    drag = {
      id: event.pointerId,
      x: event.screenX,
      y: event.screenY,
      left: screenX,
      top: screenY,
      width: Math.max(
        120,
        Math.ceil(root.getBoundingClientRect().width * viewportZoom),
      ),
      height: Math.max(
        120,
        Math.ceil(root.getBoundingClientRect().height * viewportZoom),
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
    petTarget.classList.add("dragging");
    event.preventDefault();
  });
  petTarget.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.screenX - drag.x,
      dy = event.screenY - drag.y;
    if (!dragged && Math.abs(dx) + Math.abs(dy) < 3) return;
    dragged = true;
    drag.nextX = Math.round(drag.left + dx);
    drag.nextY = Math.round(drag.top + dy);
    if (!dragFrame) dragFrame = requestAnimationFrame(moveDraggedWindow);
  });
  function moveDraggedWindow() {
    dragFrame = 0;
    if (!drag || (drag.nextX === drag.lastX && drag.nextY === drag.lastY))
      return;
    // On Windows fractional scaling, moveTo also rounds the native size up.
    // Restore the starting dimensions in the same frame so errors cannot accumulate.
    window.moveTo(drag.nextX, drag.nextY);
    window.resizeTo(drag.width, drag.height);
    drag.lastX = drag.nextX;
    drag.lastY = drag.nextY;
  }
  function endDrag(event) {
    if (
      !drag ||
      (event?.pointerId !== undefined && event.pointerId !== drag.id)
    )
      return;
    if (dragged && event?.type === "pointerup") {
      drag.nextX = Math.round(drag.left + event.screenX - drag.x);
      drag.nextY = Math.round(drag.top + event.screenY - drag.y);
    }
    cancelAnimationFrame(dragFrame);
    moveDraggedWindow();
    const id = drag.id;
    const moved = dragged;
    const finalX = drag.lastX;
    const finalY = drag.lastY;
    drag = null;
    fitAnchor = moved
      ? { right: finalX + outerWidth, bottom: finalY + outerHeight }
      : null;
    fitSettlesAt = performance.now() + 180;
    if (petTarget.hasPointerCapture(id)) petTarget.releasePointerCapture(id);
    petTarget.classList.remove("dragging");
    scheduleWindowFit();
  }
  petTarget.addEventListener("pointerup", endDrag);
  petTarget.addEventListener("pointercancel", endDrag);
  petTarget.addEventListener("lostpointercapture", endDrag);
  window.addEventListener("blur", () => endDrag());
  petTarget.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    showPanel(true);
  });
  $("close-activity").addEventListener("click", () => showPanel(false));
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) {
      if (!$("display-settings").hidden) {
        showSettings(false);
        $("display-settings-toggle").focus();
      } else showPanel(false);
    }
  });
  $("dismiss-widget").addEventListener("click", () =>
    bridge
      ?.invoke("ui.closePanel")
      .catch(() => say("close", "暂时没能收起宠物", "请稍后再试。", "error")),
  );
  root.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const task = event.target.closest("[data-task]");
    if (task) choose(visible[task.dataset.task]);
  });
  async function dismissResult(key) {
    const result = await bridge
      .invoke("pet.widget.dismissResult", { key })
      .catch(() => null);
    if (!result?.dismissed) {
      say("dismiss", "暂时没能关闭这条提示", "请稍后再试。", "error");
      return;
    }
    data.tasks = data.tasks.filter((task) => task.key !== key);
    render();
    refresh();
  }
  for (const [id, offset] of [
    ["bubble-prev", -1],
    ["bubble-next", 1],
  ]) {
    $(id).addEventListener("click", () => {
      const index = bubbleItems.findIndex((item) => item.id === bubbleId);
      bubbleId =
        bubbleItems[(index + offset + bubbleItems.length) % bubbleItems.length]
          .id;
      renderBubbles();
    });
  }
  $("bubble-dismiss").addEventListener("click", () => {
    const item = bubbleItems.find((item) => item.id === bubbleId);
    if (item) acknowledged.set(item.id, JSON.stringify(item));
    bubbleOpen = false;
    renderBubbles();
  });
  $("bubble-expand").addEventListener("click", () => {
    expandedBubble = !expandedBubble;
    $("bubble").classList.toggle("expanded", expandedBubble);
    $("bubble-expand").textContent = expandedBubble ? "收起" : "展开";
    $("bubble-expand").setAttribute("aria-expanded", String(expandedBubble));
    scheduleWindowFit();
  });
  $("task-list").addEventListener("click", async (event) => {
    const dismiss = event.target.closest("[data-dismiss]");
    if (dismiss) {
      await dismissResult(dismiss.dataset.dismiss);
      return;
    }
    const task = event.target.closest("[data-task]");
    if (task) choose(visible[task.dataset.task]);
  });
  input.addEventListener("input", () => {
    drafts.set(selected, input.value);
    render();
  });
  $("quick-chat").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!selected || !input.value.trim() || inFlight || !data.available) return;
    const sessionId = selected;
    const text = input.value;
    inFlight = true;
    const targetName =
      data.tasks.find((task) => task.id === sessionId)?.title || "所选会话";
    say(`send:${sessionId}`, "正在发送…", targetName, "working", false);
    render();
    const result = await bridge
      .invoke("pet.widget.send", { sessionId, text })
      .catch(() => null);
    if (result?.status === "sent") {
      if (drafts.get(sessionId) === text) drafts.delete(sessionId);
      if (selected === sessionId && input.value === text) input.value = "";
    }
    say(
      `send:${sessionId}`,
      result?.status === "sent"
        ? "消息已经送到啦"
        : result?.status === "busy"
          ? "会话正在运行，草稿已保留"
          : "未确认送达，请先查看原会话",
      targetName,
      result?.status === "sent"
        ? "completed"
        : result?.status === "busy"
          ? "waiting"
          : "error",
    );
    inFlight = false;
    render();
    refresh();
  });
  $("display-settings-toggle").addEventListener("click", () =>
    showSettings($("display-settings").hidden),
  );
  $("display-settings").addEventListener("input", () => {
    if ($("display-settings").checkValidity())
      applySettings(readSettingsForm());
  });
  async function saveSettings(value) {
    if (savingSettings) return;
    savingSettings = true;
    $("save-display-settings").disabled = $("reset-display-settings").disabled =
      true;
    try {
      settings = await bridge.invoke("pet.widget.saveSettings", value);
      fillSettings();
      say(
        "settings",
        "小窗已经调好啦",
        `${settings.width} × ${settings.height} px · 文字 ${settings.fontSize} px，已保存。`,
        "completed",
      );
    } catch {
      say(
        "settings",
        "设置还没有保存",
        "请再点一次「保存设置」。关闭设置页会恢复上次保存的样子。",
        "error",
      );
    } finally {
      savingSettings = false;
      $("save-display-settings").disabled = $(
        "reset-display-settings",
      ).disabled = false;
    }
  }
  $("display-settings").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("display-settings").checkValidity())
      void saveSettings(readSettingsForm());
    else
      say(
        "settings",
        "这个尺寸还不能使用",
        "宽度请填 280–1200，高度请填 240–1000 的整数。",
        "error",
      );
  });
  $("reset-display-settings").addEventListener(
    "click",
    () => void saveSettings({ ...defaults }),
  );
  fillSettings();
  if (bridge?.invoke) {
    bridge
      .invoke("pet.widget.settings")
      .then((value) => {
        if (!disposed) {
          settings = value;
          fillSettings();
        }
      })
      .catch(() =>
        say(
          "settings",
          "暂时读不到小窗设置",
          "先使用默认样式。你可以在任务小窗的 Aa 中重新设置。",
          "error",
        ),
      );
  } else {
    say(
      "bridge",
      "请在 PI-Desktop 中打开宠物",
      "这里暂时无法连接任务和保存设置。",
      "error",
    );
  }
  const animation = setInterval(animate, 45);
  const poll = setInterval(refresh, 1300);
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(scheduleWindowFit, 120);
  });
  window.addEventListener(
    "pagehide",
    () => {
      disposed = true;
      clearInterval(animation);
      clearInterval(poll);
      cancelAnimationFrame(fitFrame);
      cancelAnimationFrame(dragFrame);
      clearTimeout(resizeTimer);
    },
    { once: true },
  );
  animate();
  refresh();
})();
