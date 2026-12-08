(() => {
  const bridge = window.pluginBridge;
  const $ = (id) => document.getElementById(id);
  const t = (key, values) => window.petI18n.t(key, values);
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
    waiting: t("widget.state.waiting"),
    error: t("widget.state.error"),
    completed: t("widget.state.completed"),
    summarizing: t("widget.state.summarizing"),
    "summary-error": t("widget.state.summaryError"),
    working: t("widget.state.working"),
    idle: t("widget.state.idle"),
    unknown: t("widget.state.unknown"),
  };
  const drafts = new Map();
  const messages = new Map();
  const acknowledged = new Map();
  const mutedProgress = new Set();
  let bubbleOpen = false;
  let expandedBubble = false;
  let fitFrame = 0;
  let resizeTimer = 0;
  let fitSettlesAt = 0;
  let viewportZoom = 1;
  let fitAnchor = null;
  let drag = null;
  let panelResize = null;
  let bubbleTimer = 0;
  let bubbleRemaining = 6000;
  let bubbleDeadline = 0;
  let expandedTask = null;
  let chatOpen = false;
  const groupOpen = new Map();
  const taskOrder = new Map();
  let orderCounter = 0;
  let dragFrame = 0;
  let dragged = false;
  const defaults = {
    width: 440,
    height: 380,
    fontSize: 15,
    fontFamily: "sans",
  };
  let settings = { ...defaults };
  let committedSettings = { ...defaults };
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
      const petBox = pet.getBoundingClientRect();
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
      const companionHeight = document
        .querySelector(".companion")
        .getBoundingClientRect().height;
      if (!panel.hidden) {
        const contentHeight = [...$("task-list").children].reduce(
          (total, element) =>
            total +
            element.getBoundingClientRect().height +
            (parseFloat(getComputedStyle(element).marginTop) || 0),
          0,
        );
        const naturalHeight =
          panel.classList.contains("settings-open") || panelResize
            ? panelHeight
            : panel.querySelector(".activity-header").getBoundingClientRect()
                .height +
              contentHeight +
              20;
        panel.style.height = `${Math.max(100, Math.min(panelHeight, naturalHeight, availableHeight - companionHeight - 18))}px`;
      }
      const height = Math.min(
        availableHeight,
        Math.max(
          120 / zoom,
          document.querySelector(".companion").getBoundingClientRect().height +
            8 +
            (panel.hidden ? 0 : panel.getBoundingClientRect().height + 10),
        ),
      );
      root.style.height = `${height}px`;
      const workLeft = screen.availLeft || 0,
        workTop = screen.availTop || 0;
      const petWidth = petBox.width,
        petHeight = petBox.height;
      const above = (fitAnchor.petY - workTop) / zoom;
      const below =
        (workTop + screen.availHeight - fitAnchor.petY) / zoom - petHeight;
      const extra = height - petHeight - 8;
      const placeBelow = extra > above && below > above;
      const placeRight =
        width - petWidth - 8 > (fitAnchor.petX - workLeft) / zoom;
      root.classList.toggle("content-below", placeBelow);
      root.classList.toggle("content-right", placeRight);
      const targetWidth = Math.ceil(width * zoom);
      const targetHeight = Math.ceil(height * zoom);
      const targetX = Math.max(
        workLeft,
        Math.min(
          workLeft + screen.availWidth - targetWidth,
          fitAnchor.petX - (placeRight ? 4 : width - petWidth - 4) * zoom,
        ),
      );
      const targetY = Math.max(
        workTop,
        Math.min(
          workTop + screen.availHeight - targetHeight,
          fitAnchor.petY - (placeBelow ? 4 : height - petHeight - 4) * zoom,
        ),
      );
      if (
        Math.abs(outerWidth - targetWidth) <= 4 &&
        Math.abs(outerHeight - targetHeight) <= 4 &&
        Math.abs(screenX - targetX) <= 2 &&
        Math.abs(screenY - targetY) <= 2
      )
        return;
      fitSettlesAt = performance.now() + 180;
      window.resizeTo(targetWidth, targetHeight);
      window.moveTo(targetX, targetY);
      // moveTo can round native bounds upwards at fractional Windows display scales.
      window.resizeTo(targetWidth, targetHeight);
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
      working: t("widget.task.working"),
      waiting: t("widget.task.waiting"),
      summarizing: t("widget.task.summarizing"),
      completed: t("widget.task.completed"),
      error: t("widget.task.error"),
      "summary-error": t("widget.task.summaryError"),
    };
    return {
      id: task.key
        ? `result:${task.key}`
        : `task:${task.id}:${task.turnId || ""}`,
      title: task.title,
      text:
        task.summary ||
        task.summaryStatus ||
        (task.state === "working" ? task.progress : "") ||
        descriptions[task.state] ||
        "",
      state: task.state,
      task,
      dismissible: true,
    };
  }

  const messageSignature = (item) =>
    JSON.stringify([item.state, item.title, item.text]);
  const notificationSignature = (item) =>
    item.task && item.state === "working" && item.task.steps?.length
      ? JSON.stringify([item.state, item.title, item.task.steps.at(-1).id])
      : messageSignature(item);
  // Acknowledging progress mutes its whole turn, independent of later wording.
  const acknowledgement = (item) =>
    item.task && item.state === "working" ? "working" : messageSignature(item);
  const importance = (item) =>
    ({
      waiting: 0,
      error: 1,
      "summary-error": 2,
      completed: 3,
      summarizing: 4,
      working: 5,
    })[item.state] ?? 6;
  function stopBubbleTimer() {
    clearTimeout(bubbleTimer);
    if (bubbleDeadline)
      bubbleRemaining = Math.max(0, bubbleDeadline - performance.now());
    bubbleDeadline = 0;
  }
  function startBubbleTimer() {
    stopBubbleTimer();
    const item = bubbleItems.find((value) => value.id === bubbleId);
    if (
      !bubbleOpen ||
      !item ||
      item.state !== "working" ||
      expandedBubble ||
      drag ||
      $("bubble").matches(":hover, :focus-within")
    )
      return;
    bubbleDeadline = performance.now() + bubbleRemaining;
    bubbleTimer = setTimeout(() => {
      bubbleOpen = false;
      stopBubbleTimer();
      renderBubbles();
    }, bubbleRemaining);
  }
  function dismissBubble() {
    const item = bubbleItems.find((value) => value.id === bubbleId);
    if (item) acknowledged.set(item.id, acknowledgement(item));
    if (item?.task && item.state === "working") mutedProgress.add(item.id);
    bubbleOpen = false;
    stopBubbleTimer();
    renderBubbles();
  }
  function renderBubbles() {
    if (drag || panelResize) return;
    const tasks = data.tasks.filter(
      (task) =>
        task.key || task.state === "waiting" || task.state === "working",
    );
    const allItems = [...messages.values(), ...tasks.map(taskMessage)];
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
    for (const id of mutedProgress) if (!ids.has(id)) mutedProgress.delete(id);
    bubbleItems = allItems
      .filter(
        (item) =>
          !(item.state === "working" && mutedProgress.has(item.id)) &&
          acknowledged.get(item.id) !== acknowledgement(item),
      )
      .sort((a, b) => importance(a) - importance(b));
    const changed = bubbleItems.filter(
      (item) => messageSignatures.get(item.id) !== notificationSignature(item),
    );
    messageSignatures = new Map(
      allItems.map((item) => [item.id, notificationSignature(item)]),
    );
    const previous = bubbleItems.find((item) => item.id === bubbleId);
    const candidate = changed[0];
    if (
      candidate &&
      (!bubbleOpen || !previous || importance(candidate) < importance(previous))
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
    $("bubble").dataset.message = identity;
    $("bubble-count").textContent =
      data.count > 1 ? t("widget.moreTasks", { count: data.count }) : "";
    $("bubble-count").hidden = !(data.count > 1);
    $("bubble-pager").hidden = true;
    $("bubble-task").hidden = !current.task;
    $("bubble-dismiss").hidden = current.state === "working";
    $("bubble-footer").hidden = current.state === "working" && !expandedBubble;
    if (key === bubbleKey && !newMessage) return;
    bubbleKey = key;
    if (newMessage) {
      expandedBubble = false;
      $("bubble").classList.remove("expanded");
      $("bubble-content").scrollTop = 0;
      bubbleRemaining = 6000;
      clearTimeout(bubbleTimer);
      bubbleDeadline = 0;
    }
    $("bubble-expand").textContent = expandedBubble
      ? t("widget.bubble.collapse")
      : t("widget.viewSummary");
    $("bubble-expand").setAttribute("aria-expanded", String(expandedBubble));
    $("bubble-expand").hidden =
      !["completed", "summary-error"].includes(current.state) ||
      current.text.length < 50;
    $("bubble").dataset.state = current.state;
    $("bubble-state").textContent =
      labels[current.state] || t("widget.bubble.idle");
    $("bubble-title").textContent = current.title;
    $("bubble-title").hidden = current.state === "working";
    $("bubble-text").textContent = current.text;
    $("bubble-text").hidden = !current.text;
    if (newMessage) startBubbleTimer();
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
    if (now - elapsedUpdatedAt > 10000) updateElapsed();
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

  const taskIdentity = (task) => task.key || `${task.id}:${task.turnId || ""}`;
  function choose(task, force = false) {
    if (!task) return;
    const id = taskIdentity(task);
    expandedTask = force || expandedTask !== id ? id : null;
    if (selected !== task.id) {
      selected = task.id;
      input.value = drafts.get(selected) || "";
      chatOpen = false;
    }
    showPanel(true);
    showSettings(false);
    renderKey = "";
    render();
    requestAnimationFrame(() =>
      document
        .querySelector(".task-detail")
        ?.scrollIntoView({ block: "nearest" }),
    );
  }
  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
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
    $("activity-count").textContent =
      data.count === null
        ? t("widget.count.incomplete")
        : t("widget.count.running", { count: data.count });
    $("activity-count").dataset.active = String(data.count > 0);
    renderBubbles();
    const activeIds = new Set(
      data.tasks
        .filter(
          (task) => task.key || ["working", "waiting"].includes(task.state),
        )
        .map((task) => task.id),
    );
    visible = data.tasks.filter(
      (task) =>
        task.key ||
        ["working", "waiting"].includes(task.state) ||
        !activeIds.has(task.id),
    );
    for (const task of visible)
      if (!taskOrder.has(taskIdentity(task)))
        taskOrder.set(taskIdentity(task), orderCounter++);
    for (const key of taskOrder.keys())
      if (!visible.some((task) => taskIdentity(task) === key))
        taskOrder.delete(key);
    const target = visible.find((task) => taskIdentity(task) === expandedTask);
    $("quick-chat").hidden = !target || !chatOpen;
    $("task-hint").hidden = true;
    if (target) {
      $("chat-target").textContent = t("widget.chat.target", {
        title: target.title,
      });
      input.setAttribute("aria-label", $("chat-target").textContent);
      $("chat-send").disabled =
        inFlight ||
        !input.value.trim() ||
        !data.available ||
        ["working", "waiting"].includes(target.state);
    }
    const nextKey = JSON.stringify([
      visible,
      expandedTask,
      data.available,
      [...groupOpen],
      chatOpen,
      window.petI18n.locale,
    ]);
    if (nextKey === renderKey) return;
    const selection = window.getSelection();
    if (
      selection &&
      !selection.isCollapsed &&
      $("task-list").contains(selection.anchorNode)
    )
      return;
    renderKey = nextKey;
    const list = $("task-list");
    const scroll = list.scrollTop;
    const focused = document.activeElement?.dataset.taskIdentity;
    const editing =
      document.activeElement === input
        ? [input.selectionStart, input.selectionEnd]
        : null;
    const form = $("quick-chat");
    // Keep the input node (and drafts/caret) while rebuilding only changed task content.
    panel.append(form);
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
    const groupFor = (task) =>
      ["waiting", "error", "summary-error"].includes(task.state)
        ? "attention"
        : ["working", "summarizing"].includes(task.state)
          ? "running"
          : task.key
            ? "recent"
            : "other";
    for (const group of ["attention", "running", "recent", "other"]) {
      const tasks = visible
        .filter((task) => groupFor(task) === group)
        .sort(
          (a, b) =>
            taskOrder.get(taskIdentity(a)) - taskOrder.get(taskIdentity(b)),
        );
      if (!tasks.length) continue;
      const section = node("section", "task-group");
      section.dataset.group = group;
      const isOpen =
        groupOpen.get(group) ?? ["attention", "running"].includes(group);
      const opened =
        isOpen || tasks.some((task) => taskIdentity(task) === expandedTask);
      const heading = node(
        "button",
        "group-heading",
        `${opened ? "⌄" : "›"}  ${t("widget.group." + group)} · ${tasks.length}`,
      );
      heading.type = "button";
      heading.dataset.groupToggle = group;
      heading.setAttribute("aria-expanded", String(opened));
      section.append(heading);
      if (opened)
        for (const task of tasks) {
          const id = taskIdentity(task),
            isExpanded = id === expandedTask;
          const item = node("article", "task");
          item.dataset.state = task.state;
          const button = node("button", "task-button");
          button.type = "button";
          button.dataset.task = visible.indexOf(task);
          button.dataset.taskIdentity = id;
          button.setAttribute("aria-expanded", String(isExpanded));
          const title = node("span", "task-title", task.title);
          const description = node(
            "span",
            "task-progress",
            taskMessage(task).text || labels[task.state],
          );
          const meta = node("small", "task-meta", labels[task.state]);
          if (task.observedAt && task.state === "working") {
            const elapsed = node("span", "task-elapsed");
            elapsed.dataset.since = task.observedAt;
            meta.append(elapsed);
          }
          button.append(title, description, meta);
          item.append(button);
          if (task.key) {
            const dismiss = node("button", "result-dismiss", "×");
            dismiss.type = "button";
            dismiss.dataset.dismiss = task.key;
            dismiss.setAttribute(
              "aria-label",
              t("widget.dismiss.task", { title: task.title }),
            );
            item.append(dismiss);
          }
          if (isExpanded) {
            const detail = node("div", "task-detail");
            if (task.steps?.length) {
              detail.append(node("h3", "", t("widget.steps")));
              const steps = node("ol", "step-list");
              for (const step of task.steps) {
                const row = node("li", "");
                const time = node(
                  "time",
                  "",
                  new Date(step.at).toLocaleTimeString(window.petI18n.locale, {
                    hour: "2-digit",
                    minute: "2-digit",
                  }),
                );
                row.append(time, node("span", "", step.text));
                steps.append(row);
              }
              detail.append(steps);
            }
            detail.append(
              node(
                "p",
                "task-description",
                taskMessage(task).text || labels[task.state],
              ),
            );
            if (task.state === "working")
              detail.append(
                node("p", "progress-note", t("widget.progressNote")),
              );
            const actions = node("div", "task-actions");
            const view = node(
              "button",
              "quiet-button",
              t("widget.openSession"),
            );
            view.type = "button";
            view.dataset.openSession = task.id;
            const chat = node("button", "quiet-button", t("widget.continue"));
            chat.type = "button";
            chat.dataset.chat = task.id;
            actions.append(view, chat);
            detail.append(actions);
            if (target && chatOpen) detail.append(form);
            item.append(detail);
          }
          section.append(item);
        }
      list.append(section);
    }
    updateElapsed();
    list.scrollTop = scroll;
    if (focused)
      [...list.querySelectorAll("[data-task-identity]")]
        .find((el) => el.dataset.taskIdentity === focused)
        ?.focus({ preventScroll: true });
    if (editing && !form.hidden) {
      input.focus({ preventScroll: true });
      input.setSelectionRange(...editing);
    }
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
    elapsedUpdatedAt = performance.now();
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
                t("widget.sprite.error.title"),
                t("widget.sprite.error.text"),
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
    stopBubbleTimer();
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
    const petBox = document.querySelector(".pet-stage").getBoundingClientRect();
    fitAnchor = moved
      ? {
          petX: finalX + petBox.left * viewportZoom,
          petY: finalY + petBox.top * viewportZoom,
        }
      : null;
    fitSettlesAt = performance.now() + 180;
    if (petTarget.hasPointerCapture(id)) petTarget.releasePointerCapture(id);
    petTarget.classList.remove("dragging");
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
      .catch(() =>
        say(
          "close",
          t("widget.close.error.title"),
          t("widget.close.error.text"),
          "error",
        ),
      ),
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
      say(
        "dismiss",
        t("widget.dismiss.error.title"),
        t("widget.dismiss.error.text"),
        "error",
      );
      return;
    }
    data.tasks = data.tasks.filter((task) => task.key !== key);
    render();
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
      dismissBubble();
      choose(item.task, true);
    }
  });
  $("bubble-expand").addEventListener("click", () => {
    expandedBubble = !expandedBubble;
    $("bubble").classList.toggle("expanded", expandedBubble);
    $("bubble-expand").textContent = expandedBubble
      ? t("widget.bubble.collapse")
      : t("widget.viewSummary");
    $("bubble-expand").setAttribute("aria-expanded", String(expandedBubble));
    stopBubbleTimer();
    scheduleWindowFit();
  });
  $("task-list").addEventListener("click", async (event) => {
    const group = event.target.closest("[data-group-toggle]");
    if (group) {
      groupOpen.set(
        group.dataset.groupToggle,
        group.getAttribute("aria-expanded") !== "true",
      );
      if (group.getAttribute("aria-expanded") === "true") expandedTask = null;
      render();
      return;
    }
    const dismiss = event.target.closest("[data-dismiss]");
    if (dismiss) {
      await dismissResult(dismiss.dataset.dismiss);
      return;
    }
    const chat = event.target.closest("[data-chat]");
    if (chat) {
      chatOpen = !chatOpen;
      render();
      if (chatOpen) input.focus();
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
      if (selected === sessionId && input.value === text) input.value = "";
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
      committedSettings = { ...settings };
      fillSettings();
      say(
        "settings",
        t("widget.settings.done.title"),
        t("widget.settings.done.text", settings),
        "completed",
      );
    } catch {
      settings = { ...committedSettings };
      fillSettings();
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
          document.querySelector(".pet-stage").getBoundingClientRect().left *
            viewportZoom,
        petY:
          screenY +
          document.querySelector(".pet-stage").getBoundingClientRect().top *
            viewportZoom,
      },
      settings: { ...settings },
    };
    event.currentTarget.setPointerCapture(event.pointerId);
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
    () => void saveSettings({ ...defaults }),
  );
  fillSettings();
  if (bridge?.invoke) {
    bridge
      .invoke("pet.widget.settings")
      .then((value) => {
        if (!disposed) {
          settings = value;
          committedSettings = { ...value };
          fillSettings();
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
  } else {
    say("bridge", t("widget.bridge.title"), t("widget.bridge.text"), "error");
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
      clearTimeout(bubbleTimer);
      clearTimeout(keyboardResizeTimer);
    },
    { once: true },
  );
  animate();
  refresh();

  window.addEventListener("pet-locale-changed", () => {
    Object.assign(labels, {
      waiting: t("widget.state.waiting"),
      error: t("widget.state.error"),
      completed: t("widget.state.completed"),
      summarizing: t("widget.state.summarizing"),
      "summary-error": t("widget.state.summaryError"),
      working: t("widget.state.working"),
      idle: t("widget.state.idle"),
      unknown: t("widget.state.unknown"),
    });
    $("bubble-title").textContent = "";
    bubbleKey = "";
    render();
    if (bubbleOpen) renderBubbles();
  });
})();
