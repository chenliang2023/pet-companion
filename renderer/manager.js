(() => {
  const bridge = window.pluginBridge;
  const appearance = window.petAppearance;
  const personaCopy = window.petPersonaCopy;
  const $ = id => document.getElementById(id);
  const t = (key, values) => window.petI18n.t(key, values);

  const state = {
    tab: 'market',
    settingsTab: 'appearance',
    query: '',
    catalog: [],
    library: [],
    selectedId: null,
    activeId: null,
    detail: null,
    loading: false,
    catalogLoaded: false,
    catalogError: '',
    searchTimer: null,
    petScale: 1
  };

  const motionQuery = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  let reducedMotion = Boolean(motionQuery?.matches);

  const notice = $('notice');
  let stopPreview = null;
  let stopActivePreview = null;
  let previewRequest = 0;
  let activeSpriteRequest = 0;
  let catalogRequest = 0;
  let page = 1;
  let totalPages = 0;
  let detailOpener = null;

  const posters = new Map();
  const posterInFlight = new Map();
  const posterQueue = [];
  let posterActive = 0;
  const POSTER_CONCURRENCY = 4;
  const activeSprites = new Map();
  const localThumbnails = new Map();
  let activeSpriteBounds = null;
  let activeSpriteMeasureToken = 0;
  let renderedActiveSpriteId = null;
  let pageSize = 12;
  let bubblePreviewExpanded = false;
  let bubblePreviewScene = 'summary';
  let bubblePreviewRaf = 0;
  let bubbleResizeObserver = null;
  let appearanceAutoSaveTimer = 0;
  let appearanceEditRevision = 0;
  let appearanceSaveQueue = Promise.resolve();
  const feedbackTimers = new WeakMap();
  const MAX_ACTIVE_SPRITES_CACHE = 4;
  const MAX_LOCAL_THUMBS_CACHE = 48;
  const MAX_POSTERS_CACHE = 72;

  function pumpPosterQueue() {
    while (posterActive < POSTER_CONCURRENCY && posterQueue.length) {
      const job = posterQueue.shift();
      if (!job.target.isConnected) {
        job.resolve(null);
        continue;
      }
      if (posters.has(job.poster)) {
        job.resolve(posters.get(job.poster));
        continue;
      }
      if (posterInFlight.has(job.poster)) {
        posterInFlight.get(job.poster).then(job.resolve);
        continue;
      }
      posterActive++;
      const promise = invoke('pet.site.poster', { id: job.id, url: job.poster })
        .then(data => {
          if (data) {
            if (posters.size >= MAX_POSTERS_CACHE) {
              posters.delete(posters.keys().next().value);
            }
            posters.set(job.poster, data);
          }
          return data || null;
        })
        .catch(() => null)
        .finally(() => {
          posterInFlight.delete(job.poster);
          posterActive--;
          pumpPosterQueue();
        });
      posterInFlight.set(job.poster, promise);
      promise.then(job.resolve);
    }
  }

  function enqueuePoster(id, poster, target) {
    if (posters.has(poster)) return Promise.resolve(posters.get(poster));
    if (posterInFlight.has(poster)) return posterInFlight.get(poster);
    return new Promise(resolve => {
      posterQueue.push({ id, poster, target, resolve });
      pumpPosterQueue();
    });
  }

  function cacheActiveSprite(id, spriteData) {
    if (!id || !spriteData?.spritesheetBase64) return;
    activeSprites.delete(id);
    if (activeSprites.size >= MAX_ACTIVE_SPRITES_CACHE) {
      activeSprites.delete(activeSprites.keys().next().value);
    }
    activeSprites.set(id, spriteData);
  }

  function extractLocalThumbnail(spriteData) {
    return new Promise(resolve => {
      if (!spriteData?.spritesheetBase64) return resolve(null);
      const img = new Image();
      img.onload = () => {
        try {
          const rows = spriteData.version === 2 ? 11 : 9;
          const cellW = Math.floor(img.naturalWidth / 8);
          const cellH = Math.floor(img.naturalHeight / rows);
          if (!cellW || !cellH) return resolve(null);
          const canvas = document.createElement('canvas');
          canvas.width = 128;
          canvas.height = 128;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.imageSmoothingEnabled = false;
          const ratio = Math.min(128 / cellW, 128 / cellH);
          const drawW = Math.round(cellW * ratio);
          const drawH = Math.round(cellH * ratio);
          ctx.drawImage(
            img,
            0,
            0,
            cellW,
            cellH,
            Math.floor((128 - drawW) / 2),
            Math.floor((128 - drawH) / 2),
            drawW,
            drawH,
          );
          resolve(canvas.toDataURL('image/webp', 0.9));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = `data:image/webp;base64,${spriteData.spritesheetBase64}`;
    });
  }

  const posterObserver = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      posterObserver.unobserve(target);
      const { id, poster } = target.dataset;
      if (target.dataset.local === 'true') {
        const cachedThumb = localThumbnails.get(id);
        if (cachedThumb) {
          const image = document.createElement('img');
          image.alt = '';
          image.decoding = 'async';
          image.src = cachedThumb;
          target.replaceChildren(image);
          continue;
        }
        const request = activeSprites.has(id) ? Promise.resolve(activeSprites.get(id)) : fetchActiveSprite(id);
        request.then(async data => {
          if (!data?.spritesheetBase64 || !target.isConnected) return;
          const thumbUrl = await extractLocalThumbnail(data);
          if (!target.isConnected) return;
          if (thumbUrl) {
            if (localThumbnails.size >= MAX_LOCAL_THUMBS_CACHE) {
              localThumbnails.delete(localThumbnails.keys().next().value);
            }
            localThumbnails.set(id, thumbUrl);
            const image = document.createElement('img');
            image.alt = '';
            image.decoding = 'async';
            image.src = thumbUrl;
            target.replaceChildren(image);
          } else {
            const sprite = document.createElement('span');
            sprite.className = 'pet-thumbnail-sprite';
            sprite.style.backgroundImage = `url(data:image/webp;base64,${data.spritesheetBase64})`;
            sprite.style.backgroundSize = `800% ${data.version === 2 ? 1100 : 900}%`;
            target.replaceChildren(sprite);
          }
        }).catch(() => {});
        continue;
      }
      enqueuePoster(id, poster, target).then(data => {
        if (!data || !target.isConnected) return;
        const image = document.createElement('img');
        image.alt = '';
        image.decoding = 'async';
        image.onload = () => {
          if (target.isConnected) target.replaceChildren(image);
        };
        image.onerror = () => {};
        image.src = `data:image/webp;base64,${data}`;
      });
    }
  }, { rootMargin: '120px' });

  function invoke(channel, payload) {
    if (!bridge?.invoke) return Promise.reject(new Error(t('manager.host.required')));
    return bridge.invoke(channel, payload);
  }

  function clampScale(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 1;
    const stepped = Math.round(numeric * 100) / 100;
    return Math.min(1.25, Math.max(0.75, stepped));
  }

  function say(text, error = false) {
    notice.textContent = friendlyError(text);
    notice.classList.toggle('error', error);
  }

  function friendlyError(text) {
    const value = String(text || '');
    if (/ERR_CONNECTION_|ERR_NETWORK_|ERR_NAME_NOT_RESOLVED|fetch failed/i.test(value)) {
      return t('manager.network.error');
    }
    return value.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');
  }

  function measureSpriteBounds(dataUrl, rows) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        try {
          const cols = 8;
          const cellW = Math.floor(img.naturalWidth / cols);
          const cellH = Math.floor(img.naturalHeight / rows);
          if (!cellW || !cellH) return resolve(null);
          const canvas = document.createElement('canvas');
          canvas.width = cellW;
          canvas.height = cellH;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return resolve(null);
          let minX = cellW;
          let minY = cellH;
          let maxX = -1;
          let maxY = -1;
          const samples = [
            [0, 0],
            [0, 1],
            [0, 2],
            [0, 3],
            [0, 4],
            [0, 5],
            [7, 0]
          ];
          for (const [r, c] of samples) {
            if (r >= rows) continue;
            ctx.clearRect(0, 0, cellW, cellH);
            ctx.drawImage(img, c * cellW, r * cellH, cellW, cellH, 0, 0, cellW, cellH);
            const { data: pixels } = ctx.getImageData(0, 0, cellW, cellH);
            for (let y = 0; y < cellH; y++) {
              for (let x = 0; x < cellW; x++) {
                if (pixels[(y * cellW + x) * 4 + 3] > 24) {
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
            heightRatio: (maxY - minY + 1) / cellH
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    });
  }

  function syncBubblePreviewPet() {
    const wrap = $('mgr-bubble-pet-wrap');
    const spriteEl = $('mgr-bubble-preview-sprite');
    const fallbackEl = $('mgr-bubble-preview-fallback');
    const groundEl = $('mgr-bubble-pet-ground');
    const canvas = $('mgr-bubble-stage-canvas');
    if (!wrap || !spriteEl || !fallbackEl) return;

    const bubbleW = Number(widgetSettings?.bubbleWidth) || 200;
    const avail = canvas?.clientWidth ? Math.max(0, Math.round(canvas.clientWidth - 20)) : 0;
    const fitRatio = avail > 0 && bubbleW > avail ? Math.max(0.5, avail / bubbleW) : 1;
    const effectiveScale = state.petScale * fitRatio;

    if (!spriteEl.hidden) {
      const fullW = Math.round(112 * effectiveScale);
      const fullH = Math.round(122 * effectiveScale);
      const bounds = activeSpriteBounds || {
        leftRatio: 0.14,
        topRatio: 0.14,
        widthRatio: 0.72,
        heightRatio: 0.78
      };
      const pad = Math.max(2, Math.round(4 * fitRatio));
      const hitLeft = Math.max(0, Math.floor(bounds.leftRatio * fullW) - pad);
      const hitTop = Math.max(0, Math.floor(bounds.topRatio * fullH) - pad);
      const hitW = Math.max(40, Math.min(fullW, Math.ceil(bounds.widthRatio * fullW) + pad * 2));
      const hitH = Math.max(40, Math.min(fullH, Math.ceil(bounds.heightRatio * fullH) + pad * 2));
      wrap.style.width = `${hitW}px`;
      wrap.style.height = `${hitH}px`;
      spriteEl.style.width = `${fullW}px`;
      spriteEl.style.height = `${fullH}px`;
      spriteEl.style.left = `${-hitLeft}px`;
      spriteEl.style.top = `${-hitTop}px`;
    } else {
      const hitW = Math.max(44, Math.ceil(56 * effectiveScale) + 10);
      const hitH = Math.max(48, Math.ceil(62 * effectiveScale) + 10);
      wrap.style.width = `${hitW}px`;
      wrap.style.height = `${hitH}px`;
      fallbackEl.style.setProperty('--preview-pet-scale', effectiveScale.toFixed(3));
    }
    if (groundEl) {
      groundEl.style.width = `${Math.round(38 * effectiveScale)}px`;
      groundEl.style.height = `${Math.max(4, Math.round(6 * effectiveScale))}px`;
    }
  }

  function syncScaleUI() {
    $('pet-scale').value = String(state.petScale);
    $('pet-scale-value').textContent = `${state.petScale.toFixed(2)}×`;
    $('pet-scale').style.setProperty('--range-progress', `${(state.petScale - .75) * 200}%`);
    const previewScale = (0.9 + (state.petScale - 0.75) * 0.24).toFixed(3);
    $('active-sprite').style.transform = `translate(-50%, -52%) scale(${previewScale})`;
    $('active-fallback').style.transform = `translate(-50%, -44%) scale(${previewScale})`;
    syncBubblePreviewPet();
    if (typeof syncBubblePreviewOverflow === 'function') {
      syncBubblePreviewOverflow();
    }
  }

  function startSpriteLoop(element, spriteData, intervalMs) {
    const rows = spriteData.version === 2 ? 11 : 9;
    element.style.backgroundImage = `url(data:image/webp;base64,${spriteData.spritesheetBase64})`;
    element.style.backgroundSize = `800% ${rows * 100}%`;
    let frame = 0;
    const paint = () => {
      element.style.backgroundPosition = `${(frame / 7) * 100}% 0%`;
    };
    paint();
    if (reducedMotion) return () => {};
    const timer = setInterval(() => {
      if (document.hidden) return;
      frame = (frame + 1) % 6;
      paint();
    }, intervalMs);
    return () => clearInterval(timer);
  }

  function stopCurrentPreview() {
    stopPreview?.();
    stopPreview = null;
  }

  function stopActiveSpriteLoop() {
    stopActivePreview?.();
    stopActivePreview = null;
  }

  function renderActiveSprite(spriteData) {
    stopActiveSpriteLoop();
    const spriteEl = $('active-sprite');
    const fallbackEl = $('active-fallback');
    const bubbleSpriteEl = $('mgr-bubble-preview-sprite');
    const bubbleFallbackEl = $('mgr-bubble-preview-fallback');
    const measureToken = ++activeSpriteMeasureToken;
    activeSpriteBounds = null;
    if (!spriteData?.spritesheetBase64) {
      renderedActiveSpriteId = null;
      spriteEl.hidden = true;
      spriteEl.style.backgroundImage = '';
      fallbackEl.hidden = false;
      if (bubbleSpriteEl && bubbleFallbackEl) {
        bubbleSpriteEl.hidden = true;
        bubbleSpriteEl.style.backgroundImage = '';
        bubbleFallbackEl.hidden = false;
      }
      syncScaleUI();
      return;
    }
    renderedActiveSpriteId = spriteData.id || state.activeId;
    spriteEl.hidden = false;
    fallbackEl.hidden = true;
    stopActivePreview = startSpriteLoop(spriteEl, spriteData, 180);
    if (bubbleSpriteEl && bubbleFallbackEl) {
      const rows = spriteData.version === 2 ? 11 : 9;
      const dataUrl = `data:image/webp;base64,${spriteData.spritesheetBase64}`;
      bubbleSpriteEl.style.backgroundImage = `url(${dataUrl})`;
      bubbleSpriteEl.style.backgroundSize = `800% ${rows * 100}%`;
      bubbleSpriteEl.style.backgroundPosition = '0% 0%';
      bubbleSpriteEl.hidden = false;
      bubbleFallbackEl.hidden = true;
      void measureSpriteBounds(dataUrl, rows).then(bounds => {
        if (measureToken !== activeSpriteMeasureToken) return;
        if (bounds) {
          activeSpriteBounds = bounds;
          syncBubblePreviewPet();
        }
      });
    }
    syncScaleUI();
  }

  async function fetchActiveSprite(id) {
    try {
      const detail = await invoke('pet.library.get', { id });
      if (detail?.spritesheetBase64) {
        return { id, spritesheetBase64: detail.spritesheetBase64, version: detail.version };
      }
    } catch {
      // Fall back to lightweight widget sprite channel if available.
    }
    const image = await invoke('pet.widget.sprite', { id });
    return { id, spritesheetBase64: image?.spritesheetBase64, version: image?.version };
  }

  async function syncActiveCompanion() {
    const activePet = state.library.find(pet => pet.id === state.activeId) || null;
    const pill = $('active-status-pill');
    const nameEl = $('active-pet-name');
    const subEl = $('active-pet-sub');

    syncScaleUI();

    if (!activePet) {
      activeSpriteRequest++;
      pill.textContent = t('manager.pill.empty');
      pill.classList.add('is-empty');
      nameEl.textContent = t('manager.name.empty');
      nameEl.title = '';
      subEl.textContent = state.library.length
        ? t('manager.pick.pet')
        : t('manager.catalog.visit');
      renderActiveSprite(null);
      return;
    }

    pill.textContent = t('manager.pill.active');
    pill.classList.remove('is-empty');
    nameEl.textContent = activePet.name;
    nameEl.title = activePet.name;
    subEl.textContent = activePet.author ? t('manager.active.sub', { author: activePet.author }) : t('manager.active.sub.default');

    const cached = activeSprites.get(activePet.id);
    if (cached?.spritesheetBase64) {
      if (renderedActiveSpriteId !== activePet.id || !stopActivePreview) {
        renderActiveSprite(cached);
      }
      return;
    }

    const request = ++activeSpriteRequest;
    renderActiveSprite(null);
    try {
      const spriteData = await fetchActiveSprite(activePet.id);
      if (spriteData?.spritesheetBase64) {
        cacheActiveSprite(activePet.id, spriteData);
      }
      if (request !== activeSpriteRequest || state.activeId !== activePet.id) return;
      renderActiveSprite(spriteData);
    } catch {
      if (request === activeSpriteRequest && state.activeId === activePet.id) {
        renderActiveSprite(null);
      }
    }
  }

  function visiblePets() {
    const pets = state.tab === 'market' ? state.catalog : state.library;
    if (state.tab === 'market') return pets;
    const query = state.query.toLocaleLowerCase();
    return pets.filter(pet => !query || `${pet.name} ${pet.englishName || ''} ${pet.id} ${pet.author || ''}`.toLocaleLowerCase().includes(query));
  }

  function renderList() {
    const list = $('pet-list');
    posterObserver.disconnect();
    const pets = visiblePets();

    $('result-count').textContent = state.query
      ? t('manager.count.match', { count: pets.length })
      : t('manager.count.page', { count: pets.length });
    if (state.tab === 'library' && !state.query) {
      $('result-count').textContent = t('manager.count.total', { count: pets.length });
    }
    if (state.tab === 'market' && state.catalogError) $('result-count').textContent = pets.length ? t('manager.count.cached') : t('manager.count.failed');

    $('catalog-page-size').hidden = state.tab !== 'market';
    $('catalog-pages').hidden = state.tab !== 'market' || totalPages <= 1;
    $('page-label').textContent = `${page} / ${totalPages}`;
    $('page-prev').disabled = page <= 1 || state.loading;
    $('page-next').disabled = page >= totalPages || state.loading;
    syncScaleUI();

    if (!pets.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-list';
      if (state.tab === 'market' && state.loading && !state.catalogLoaded) {
        empty.textContent = t('manager.loading.catalog');
      } else if (state.tab === 'market' && state.catalogError) {
        const message = document.createElement('p');
        message.textContent = t('manager.connection.failed');
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'primary-button';
        retry.textContent = t('manager.retry');
        retry.addEventListener('click', () => loadCatalog(page));
        empty.append(message, retry);
      } else if (state.tab === 'library') {
        empty.textContent = state.query ? t('manager.library.no.match') : t('manager.library.empty');
      } else {
        empty.textContent = t('manager.no.match');
      }
      list.replaceChildren(empty);
      return;
    }

    list.replaceChildren(...pets.map(pet => {
      const isCurrent = pet.id === state.activeId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `pet-card${state.selectedId === pet.id ? ' selected' : ''}${isCurrent ? ' is-active' : ''}`;
      card.dataset.id = pet.id;

      const thumb = document.createElement('span');
      thumb.className = 'pet-thumb';
      thumb.textContent = pet.remote ? '✦' : '🐾';
      thumb.setAttribute('aria-hidden', 'true');
      if (pet.posterUrl) {
        thumb.dataset.id = pet.id;
        thumb.dataset.poster = pet.posterUrl;
        posterObserver.observe(thumb);
      } else if (!pet.remote) {
        thumb.dataset.id = pet.id;
        thumb.dataset.local = 'true';
        posterObserver.observe(thumb);
      }

      const info = document.createElement('span');
      info.className = 'pet-info';

      const name = document.createElement('span');
      name.className = 'pet-name';
      name.textContent = pet.name;
      name.title = pet.name;

      const sub = document.createElement('span');
      sub.className = 'pet-sub';
      const authorLabel = pet.author || pet.sourceName || pet.id.slice(pet.id.lastIndexOf('--') + 2);
      sub.textContent = authorLabel;
      sub.title = sub.textContent;

      info.append(name, sub);
      if (isCurrent) {
        const current = document.createElement('span');
        current.className = 'pet-current';
        current.textContent = t('manager.current');
        info.append(current);
      }
      card.append(thumb, info);
      return card;
    }));
  }

  function closeDetails() {
    const wasOpen = !$('detail-panel').hidden;
    const selectedCard = Array.from($('pet-list').children).find(card => card.dataset.id === state.selectedId);
    previewRequest++;
    state.selectedId = null;
    state.detail = null;
    stopCurrentPreview();
    $('detail-panel').classList.remove('open');
    $('detail-panel').hidden = true;
    $('remove-confirm-box').hidden = true;
    $('detail-backdrop').hidden = true;
    document.querySelector('.app-shell').inert = false;
    document.body.style.overflow = '';
    $('pet-list').querySelector('.selected')?.classList.remove('selected');
    if (wasOpen) (selectedCard || detailOpener)?.focus({ preventScroll: true });
    detailOpener = null;
    const activeCached = state.activeId ? activeSprites.get(state.activeId) : null;
    if (activeCached?.spritesheetBase64) renderActiveSprite(activeCached);
  }

  function applyPreview(detail) {
    stopCurrentPreview();
    stopPreview = startSpriteLoop($('preview-sprite'), detail, 160);
  }

  function showDetails(detail, isLibrary = false) {
    stopCurrentPreview();
    stopActiveSpriteLoop();
    state.detail = detail;
    const isCurrent = isLibrary && detail.id === state.activeId;

    $('detail-name').textContent = detail.name || detail.id;
    $('detail-description').textContent = detail.description || t('manager.detail.default');
    $('detail-author').textContent = detail.author || t('manager.author.missing');
    $('detail-license').textContent = detail.license || t('manager.license.local');
    $('detail-version').textContent = t('manager.version', { version: detail.version });
    $('detail-source').href = detail.sourceUrl || 'https://codex-pets.net';
    $('detail-category').textContent = t(isLibrary ? 'manager.category.local' : 'manager.market');

    const warning = $('license-warning');
    warning.hidden = isLibrary && !detail.localOnly;
    warning.textContent = t('manager.license.warning');

    $('active-indicator').hidden = !isCurrent;
    $('import-button').hidden = isLibrary;
    $('import-button').disabled = isLibrary || !detail.canImport;
    $('import-button').textContent = t('manager.import');
    $('remove-pet').hidden = !isLibrary;
    $('remove-confirm-box').hidden = true;
    $('select-button').hidden = !isLibrary || isCurrent;
    $('preview-sprite').closest('.preview-stage').hidden = !detail.spritesheetBase64;
    if (detail.spritesheetBase64) {
      applyPreview(detail);
      if (isLibrary) {
        cacheActiveSprite(detail.id, {
          id: detail.id,
          spritesheetBase64: detail.spritesheetBase64,
          version: detail.version
        });
      }
    }

    const panel = $('detail-panel');
    const opening = panel.hidden;
    panel.hidden = false;
    $('detail-backdrop').hidden = false;
    document.querySelector('.app-shell').inert = true;
    document.body.style.overflow = 'hidden';
    if (!panel.classList.contains('open')) panel.scrollTop = 0;
    panel.classList.add('open');
    if (opening) $('detail-close').focus({ preventScroll: true });
  }

  async function refreshLibrary({ silent = false } = {}) {
    try {
      const result = await invoke('pet.library.list');
      state.library = result.pets || [];
      state.activeId = result.selectedId || null;
      state.petScale = clampScale(result.petScale);
      $('library-count').textContent = String(state.library.length);
      syncActiveCompanion();
      if (state.tab === 'library') renderList();
    } catch (error) {
      if (!silent || state.tab === 'library') {
      say(error.message || t('manager.library.error'), true);
      }
    }
  }

  function switchSettingsTab(subtab) {
    state.settingsTab = subtab;
    document.querySelectorAll('.settings-subtab').forEach(button => {
      const active = button.dataset.settingsTab === subtab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    $('settings-panel-appearance').hidden = subtab !== 'appearance';
    $('settings-panel-alerts').hidden = subtab !== 'alerts';
    $('settings-panel-persona').hidden = subtab !== 'persona';
    if (subtab === 'alerts' && typeof renderBubblePreview === 'function') {
      renderBubblePreview();
    }
  }

  async function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tab').forEach(button => {
      button.classList.toggle('active', button.dataset.tab === tab);
      button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
    });
    const isSettings = tab === 'settings';
    $('catalog-view').hidden = isSettings;
    $('settings-view').hidden = !isSettings;
    closeDetails();
    say('');
    if (isSettings) {
      if (state.settingsTab === 'alerts' && typeof renderBubblePreview === 'function') {
        renderBubblePreview();
      }
      return;
    }
    if (tab === 'library') {
      await refreshLibrary();
    } else {
      await loadCatalog();
    }
  }

  async function loadCatalog(nextPage = 1) {
    const request = ++catalogRequest;
    state.loading = true;
    state.catalogError = '';
    $('refresh').disabled = true;
    $('page-prev').disabled = true;
    $('page-next').disabled = true;
    if (state.tab === 'market' && !state.catalogLoaded) renderList();
    try {
      const result = await invoke('pet.site.list', { query: state.query, page: nextPage, pageSize });
      if (request !== catalogRequest) return;
      state.catalog = result.pets || [];
      state.catalogLoaded = true;
      page = result.page || 1;
      totalPages = result.totalPages || 0;
      if (result.pageSize) {
        pageSize = result.pageSize;
        $('catalog-page-size').value = String(pageSize);
      }
      $('market-count').textContent = String(result.count ?? state.catalog.length);
      if (state.tab === 'market') say('');
    } catch (error) {
      if (request === catalogRequest) {
        state.catalogError = friendlyError(error.message || t('manager.catalog.error'));
        if (state.tab === 'market') say(state.catalogError, true);
      }
    } finally {
      if (request === catalogRequest) {
        state.loading = false;
        $('refresh').disabled = false;
        if (state.tab === 'market') renderList();
      }
    }
  }

  async function selectItem(id) {
    const request = ++previewRequest;
    const isLibrary = state.tab === 'library';
    state.selectedId = id;
    for (const card of $('pet-list').children) {
      if (card.classList?.contains('pet-card')) {
        card.classList.toggle('selected', card.dataset.id === id);
      }
    }
    detailOpener = Array.from($('pet-list').children).find(card => card.dataset.id === id) || null;
    say(isLibrary ? t('manager.read.local') : t('manager.preview.loading'));
    try {
      const detail = await invoke(isLibrary ? 'pet.library.get' : 'pet.site.preview', { id });
      if (request !== previewRequest) return;
      showDetails(detail, isLibrary);
      say(detail.spritesheetBase64 ? t('manager.preview.ready') : (isLibrary ? t('manager.preview.unavailable') : t('manager.preview.download')));
    } catch (error) {
      if (request === previewRequest) say(error.message || t('manager.preview.error'), true);
    }
  }

  function onMotionChange(event) {
    reducedMotion = Boolean(event.matches);
    if (state.detail?.spritesheetBase64) applyPreview(state.detail);
    const activeCached = state.activeId ? activeSprites.get(state.activeId) : null;
    if (activeCached?.spritesheetBase64) renderActiveSprite(activeCached);
  }

  function cleanup() {
    clearTimeout(state.searchTimer);
    clearTimeout(appearanceAutoSaveTimer);
    if (bubblePreviewRaf) {
      cancelAnimationFrame(bubblePreviewRaf);
      bubblePreviewRaf = 0;
    }
    bubbleResizeObserver?.disconnect();
    bubbleResizeObserver = null;
    stopCurrentPreview();
    stopActiveSpriteLoop();
    posterObserver.disconnect();
    posterQueue.length = 0;
    posterInFlight.clear();
    posters.clear();
    activeSprites.clear();
    localThumbnails.clear();
    if (motionQuery) {
      if (typeof motionQuery.removeEventListener === 'function') {
        motionQuery.removeEventListener('change', onMotionChange);
      } else if (typeof motionQuery.removeListener === 'function') {
        motionQuery.removeListener(onMotionChange);
      }
    }
  }

  $('pet-list').addEventListener('click', event => {
    const card = event.target.closest('.pet-card');
    if (card) selectItem(card.dataset.id);
  });

  $('search').addEventListener('input', event => {
    state.query = event.target.value;
    if (state.tab === 'market') {
      clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => loadCatalog(1), 250);
    } else {
      renderList();
    }
  });

  document.querySelectorAll('.tab').forEach(button => {
    button.addEventListener('click', () => switchTab(button.dataset.tab));
  });
  document.querySelectorAll('.settings-subtab').forEach(button => {
    button.addEventListener('click', () => switchSettingsTab(button.dataset.settingsTab));
  });

  for (const [id, offset] of [['page-prev', -1], ['page-next', 1]]) {
    $(id).addEventListener('click', () => {
      closeDetails();
      loadCatalog(page + offset);
    });
  }

  $('refresh').addEventListener('click', () => {
    if (state.tab === 'market') {
      loadCatalog(page);
    } else {
      refreshLibrary();
    }
  });

  $('open-widget').addEventListener('click', () => {
    invoke('pet.widget.open').catch(error => say(error.message || t('manager.widget.error'), true));
  });

  $('detail-close').addEventListener('click', closeDetails);

  document.addEventListener('click', event => {
    if (state.selectedId && !$('detail-panel').contains(event.target) && !event.target.closest('.pet-card')) {
      closeDetails();
    }
  });

  $('pet-scale').addEventListener('input', event => {
    state.petScale = clampScale(event.target.value);
    syncScaleUI();
  });

  $('pet-scale').addEventListener('change', async event => {
    const targetScale = clampScale(event.target.value);
    state.petScale = targetScale;
    syncScaleUI();
    try {
      const result = await invoke('pet.library.setScale', { scale: targetScale });
      if (result && Number.isFinite(result.petScale)) {
        state.petScale = clampScale(result.petScale);
        syncScaleUI();
      }
      setFeedback($('mgr-bubble-feedback'), t('theme.saved'), false);
    } catch (error) {
      say(t('manager.scale.error', { error: error.message }), true);
    }
  });

  $('import-button').addEventListener('click', async () => {
    const pet = state.detail;
    if (!pet?.canImport || $('import-button').disabled) return;
    $('import-button').disabled = true;
    $('import-button').textContent = t('manager.import.downloading');
    try {
      const result = await invoke('pet.library.import', { id: pet.id });
      state.library = result.pets || state.library;
      if (result.selectedId !== undefined) state.activeId = result.selectedId || null;
      if (result.petScale !== undefined) state.petScale = clampScale(result.petScale);
      $('library-count').textContent = String(state.library.length);
      syncActiveCompanion();
      if (state.detail === pet) {
        state.query = '';
        $('search').value = '';
        await switchTab('library');
        if (state.tab === 'library' && !state.selectedId) await selectItem(result.pet.id);
      }
      say(t('manager.downloaded', { name: result.pet.name }));
    } catch (error) {
      say(error.message || t('manager.download.error'), true);
      if (state.detail === pet) {
        $('import-button').disabled = false;
        $('import-button').textContent = t('manager.import');
      }
    }
  });

  $('select-button').addEventListener('click', async () => {
    const pet = state.detail;
    if (!pet) return;
    try {
      const result = await invoke('pet.library.select', { id: pet.id });
      state.library = result.pets || [];
      state.activeId = result.selectedId || null;
      if (result.petScale !== undefined) state.petScale = clampScale(result.petScale);
      if (pet.spritesheetBase64) {
        cacheActiveSprite(pet.id, {
          id: pet.id,
          spritesheetBase64: pet.spritesheetBase64,
          version: pet.version
        });
      }
      syncActiveCompanion();
      renderList();
      if (state.detail === pet) showDetails(pet, true);
      say(t('manager.pet.selected'));
    } catch (error) {
      say(error.message || t('manager.pet.select.error'), true);
    }
  });

  $('remove-pet').addEventListener('click', () => {
    const pet = state.detail;
    if (!pet) return;
    $('remove-confirm-text').textContent = t('manager.remove.confirm', { name: pet.name });
    $('remove-pet').hidden = true;
    $('remove-confirm-box').hidden = false;
    $('remove-cancel').focus();
  });

  $('remove-cancel').addEventListener('click', () => {
    $('remove-confirm-box').hidden = true;
    $('remove-pet').hidden = false;
    $('remove-pet').focus();
  });

  $('remove-confirm').addEventListener('click', async () => {
    const pet = state.detail;
    if (!pet) return;
    try {
      await invoke('pet.library.remove', { id: pet.id });
      activeSprites.delete(pet.id);
      localThumbnails.delete(pet.id);
      if (state.detail === pet) closeDetails();
      await refreshLibrary();
      say(t('manager.removed'));
    } catch (error) {
      $('remove-confirm-box').hidden = true;
      $('remove-pet').hidden = false;
      say(error.message || t('manager.remove.error'), true);
    }
  });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeDetails();
    if (!$('detail-panel').hidden && event.key === 'Tab') {
      const focusable = Array.from($('detail-panel').querySelectorAll('button, a[href]')).filter(el => !el.disabled && el.getClientRects().length);
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    if (state.tab !== 'settings' && $('detail-panel').hidden && event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      event.preventDefault();
      $('search').focus();
    }
  });

  if (motionQuery) {
    if (typeof motionQuery.addEventListener === 'function') {
      motionQuery.addEventListener('change', onMotionChange);
    } else if (typeof motionQuery.addListener === 'function') {
      motionQuery.addListener(onMotionChange);
    }
  }

  window.addEventListener('pagehide', cleanup, { once: true });
  window.addEventListener('beforeunload', cleanup, { once: true });

  const summaryEnabled = $('summary-enabled');
  const summaryModel = $('summary-model');
  const summaryThinking = $('summary-thinking');
  const summaryFeedback = $('summary-feedback');
  const thinkingLabels = Object.fromEntries(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].map(level => [level, t(`thinking.${level}`)]));
  let summarySettings;

  function renderSummarySettings(busy = false) {
    const { enabled, models, modelKey, thinkingLevel } = summarySettings;
    const fallback = models.find(model => model.isDefault) || models[0];
    const model = models.find(item => item.key === modelKey) || fallback;
    summaryEnabled.checked = enabled;
    $('summary-controls-body').hidden = !enabled;
    $('summary-disabled-hint').hidden = enabled;
    summaryModel.replaceChildren(new Option(fallback ? `${t('thinking.auto')} (${fallback.label})` : t('thinking.noModel'), ''),
      ...models.map(item => new Option(item.label, item.key)));
    summaryModel.value = modelKey;
    summaryThinking.replaceChildren(new Option(t('thinking.none'), ''),
      ...(model?.thinkingLevels || []).map(level => new Option(thinkingLabels[level], level)));
    summaryThinking.value = thinkingLevel;
    summaryEnabled.disabled = busy;
    summaryModel.disabled = busy || !enabled || !model;
    summaryThinking.disabled = busy || !enabled || !model?.thinkingLevels.length;
  }

  function showSummaryFeedback(message) {
    summaryFeedback.textContent = message;
    summaryFeedback.hidden = !message;
  }

  async function loadSummarySettings() {
    try {
      summarySettings = await invoke('pet.summary.settings');
      renderSummarySettings();
      showSummaryFeedback(summarySettings.modelsAvailable ? '' : t('manager.model.permission'));
    } catch {
      showSummaryFeedback(t('manager.summary.error'));
    }
  }

  async function updateSummarySettings(channel, payload, changes) {
    renderSummarySettings(true);
    try {
      await invoke(channel, payload);
      Object.assign(summarySettings, changes);
      showSummaryFeedback(summarySettings.modelsAvailable ? '' : t('manager.model.permission'));
    } catch {
      showSummaryFeedback(t('manager.summary.save.error'));
    } finally {
      renderSummarySettings();
    }
  }

  summaryEnabled.addEventListener('change', () => {
    const enabled = summaryEnabled.checked;
    updateSummarySettings('pet.summary.toggle', { enabled }, { enabled });
  });
  for (const select of [summaryModel, summaryThinking]) {
    select.addEventListener('change', () => {
      const payload = { modelKey: summaryModel.value, thinkingLevel: select === summaryModel ? '' : summaryThinking.value };
      updateSummarySettings('pet.summary.save', payload, payload);
    });
  }

  loadSummarySettings();
  /* Appearance, theme, typography & persona controls */
  const TOOL_CATEGORIES = appearance?.toolCategories || [
    'read',
    'edit',
    'command',
    'search',
    'web',
    'git',
    'test',
    'image',
    'plan',
    'other'
  ];

  const defaultAppearance = appearance?.defaults || {
    width: 440,
    height: 380,
    fontSize: 13,
    fontWeight: 400,
    lineHeight: 1.55,
    letterSpacing: 0,
    fontFamily: 'serif',
    customFontFamily: '',
    maxTasks: 5,
    bubbleScope: 'summary',
    bubbleSize: 3,
    bubbleWidth: 200,
    bubbleHeight: 108,
    bubbleShowTools: 'auto',
    bubbleShowPhases: 'auto',
    bubbleShowText: true,
    bubbleToolCategories: [...TOOL_CATEGORIES],
    bubbleAutoHideSec: 6,
    themePreset: 'claude',
    colorMode: 'auto',
    radiusStyle: 'auto',
    customColorsEnabled: false,
    customColors: { paper: '', surface: '', ink: '', muted: '', accent: '', line: '', accentSoft: '' }
  };
  const defaultPersona = personaCopy?.defaults || {
    preset: 'cute',
    callName: '主人',
    summaryStyle: 'brief',
    emojiMode: 'auto',
    customPrompt: '',
    summaryStates: 'batched',
    summaryBatchSize: 3
  };

  let widgetSettings = appearance ? appearance.normalize(defaultAppearance) : { ...defaultAppearance };
  let committedWidgetSettings = appearance ? appearance.normalize(defaultAppearance) : { ...defaultAppearance };
  let personaSettings = personaCopy ? personaCopy.normalize(defaultPersona) : { ...defaultPersona };
  let committedPersona = personaCopy ? personaCopy.normalize(defaultPersona) : { ...defaultPersona };
  let appearanceDirty = false;
  let personaDirty = false;
  let pendingAppearanceFeedbackEl = $('mgr-appearance-feedback');
  let pendingAppearanceMessageKey = 'theme.saved';
  let lastRunPreview = null;
  let previewInFlight = false;

  function normalizedBubbleScope(scope) {
    if (scope === 'milestones') return 'summary';
    return ['quiet', 'summary', 'all'].includes(scope) ? scope : 'summary';
  }

  function defaultSceneForScope(scope) {
    const s = normalizedBubbleScope(scope);
    if (s === 'quiet') return 'completed';
    if (s === 'all') return 'tool';
    return 'summary';
  }

  function durationLabelForSec(sec) {
    const n = Number(sec);
    if (n === 0) return t('manager.bubble.autoHide.sticky');
    const rounded = Number.isFinite(n) ? Math.round(n) : 6;
    if ([4, 6, 10, 15].includes(rounded)) return t(`manager.bubble.autoHide.${rounded}`);
    return t('manager.bubble.autoHide.custom', { sec: rounded });
  }

  function renderModeSummaryLine() {
    const el = $('mgr-mode-summary');
    if (!el) return;
    const scope = normalizedBubbleScope(widgetSettings.bubbleScope);
    const phases = widgetSettings.bubbleShowPhases === 'off' ? 'off' : 'auto';
    const parts = [t(`manager.bubble.mode.${scope}.summary`)];
    if (scope === 'all') {
      parts.push(t(widgetSettings.bubbleShowText === false ? 'manager.bubble.summaryTextOff' : 'manager.bubble.summaryTextOn'));
      const selectedCount = Array.isArray(widgetSettings.bubbleToolCategories)
        ? widgetSettings.bubbleToolCategories.length
        : TOOL_CATEGORIES.length;
      parts.push(t('manager.bubble.summaryToolsCount', { count: selectedCount, total: TOOL_CATEGORIES.length }));
    }
    if (scope !== 'quiet') {
      if (phases === 'off') {
        parts.push(t('manager.bubble.summaryPhasesOverride', { state: t('manager.bubble.phaseOff') }));
      }
      parts.push(t('manager.bubble.summaryDuration', { duration: durationLabelForSec(widgetSettings.bubbleAutoHideSec) }));
    }
    el.textContent = parts.join(' · ');
  }

  function setFeedback(el, message, isError = false, timeoutMs = 2400) {
    if (!el) return;
    const prev = feedbackTimers.get(el);
    if (prev) clearTimeout(prev);
    el.textContent = message;
    el.classList.toggle('is-error', isError);
    el.hidden = !message;
    if (message && timeoutMs > 0) {
      feedbackTimers.set(el, setTimeout(() => { el.hidden = true; }, timeoutMs));
    }
  }

  function setRangeProgress(input, value, min, max) {
    if (!input || max <= min) return;
    const pct = Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
    input.style.setProperty('--range-progress', `${pct}%`);
  }

  function formatFontWeight(weight) {
    const label = t(`widget.fontWeight.${weight}`);
    return label === `widget.fontWeight.${weight}` ? String(weight) : label;
  }

  function formatLetterSpacing(val) {
    if (!val) return '0.00 em';
    return `${val > 0 ? '+' : ''}${val.toFixed(2)} em`;
  }

  function syncColorInputsUI() {
    const resolved = appearance?.resolvePalette?.(widgetSettings);
    const palette = resolved?.palette || {};
    const custom = widgetSettings.customColors || {};
    const tokenDefaults = {
      paper: palette['--paper'] || '#F6F2EA',
      surface: palette['--surface'] || '#FCFBF7',
      ink: palette['--ink'] || '#2B2520',
      muted: palette['--muted'] || '#756B60',
      accent: palette['--accent'] || '#C96442',
      line: palette['--line'] || '#E5DDD0',
      accentSoft: palette['--accent-soft'] || '#F5E5DC'
    };
    const enabled = Boolean(widgetSettings.customColorsEnabled);
    $('mgr-custom-colors-enabled').checked = enabled;
    $('mgr-custom-colors-grid').hidden = !enabled;
    for (const key of Object.keys(tokenDefaults)) {
      const picker = document.querySelector(`[data-color-picker="${key}"]`);
      const hexInput = document.querySelector(`[data-color-hex="${key}"]`);
      const effective = (appearance?.isValidHexColor?.(custom[key]) ? custom[key] : tokenDefaults[key]) || '#888888';
      if (picker) picker.value = effective.toLowerCase();
      if (hexInput && document.activeElement !== hexInput) {
        hexInput.value = custom[key] || '';
        hexInput.placeholder = tokenDefaults[key];
      }
    }
  }

  function syncBubblePreviewOverflow() {
    const preview = $('mgr-bubble-preview');
    const contentEl = $('mgr-bubble-preview-content');
    const expandBtn = $('mgr-bubble-preview-expand');
    const canvas = $('mgr-bubble-stage-canvas');
    if (!preview || !contentEl || !expandBtn) return;
    preview.classList.toggle('expanded', bubblePreviewExpanded);
    const w = Number(widgetSettings.bubbleWidth) || 200;
    const h = Number(widgetSettings.bubbleHeight) || 108;
    const scaleText = state.petScale.toFixed(2);
    const avail = canvas?.clientWidth ? Math.max(0, Math.round(canvas.clientWidth - 20)) : 0;
    $('mgr-bubble-dims').textContent = avail > 0 && w > avail
      ? t('manager.bubble.scaledNote', { width: w, height: h, shown: avail, scale: scaleText })
      : t('manager.bubble.dims', { width: w, height: h, scale: scaleText });
    if ($('settings-view').hidden || $('settings-panel-alerts').hidden) return;
    const overflows = !bubblePreviewExpanded && contentEl.scrollHeight > contentEl.clientHeight + 2;
    contentEl.classList.toggle('is-clipped', overflows);
    expandBtn.hidden = !bubblePreviewExpanded && !overflows;
    expandBtn.textContent = bubblePreviewExpanded
      ? t('widget.bubble.collapse')
      : t('widget.bubble.expand');
  }

  function renderBubblePreview() {
    const preview = $('mgr-bubble-preview');
    if (!preview) return;
    const scene = ['completed', 'summary', 'tool', 'waiting'].includes(bubblePreviewScene)
      ? bubblePreviewScene
      : 'summary';
    const sampleKey = scene === 'completed' ? 'quiet' : scene;
    const previewState = scene === 'completed' ? 'completed' : scene === 'waiting' ? 'waiting' : 'working';
    document.querySelectorAll('#mgr-bubble-preview-scenes .preview-scene-pill').forEach(btn => {
      const active = btn.dataset.previewScene === scene;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const w = Number(widgetSettings.bubbleWidth) || 200;
    const h = Number(widgetSettings.bubbleHeight) || 108;
    const expandedW = Math.min(440, Math.max(w + 68, Math.round(w * 1.35)));
    const fontPx = (Number(widgetSettings.fontSize) || 13).toFixed(2);
    preview.style.setProperty('--preview-bubble-width', `${w}px`);
    preview.style.setProperty('--preview-bubble-expanded-width', `${expandedW}px`);
    preview.style.setProperty('--preview-bubble-height', `${h}px`);
    preview.style.setProperty('--preview-bubble-font-size', `${fontPx}px`);
    preview.dataset.state = previewState;
    $('mgr-bubble-preview-state').textContent = t(`manager.bubble.sample.${sampleKey}.state`);
    $('mgr-bubble-preview-title').textContent = t(`manager.bubble.sample.${sampleKey}.title`);
    $('mgr-bubble-preview-text').textContent = t(`manager.bubble.sample.${sampleKey}.text`);
    syncBubblePreviewPet();
    syncBubblePreviewOverflow();
    if (bubblePreviewRaf) cancelAnimationFrame(bubblePreviewRaf);
    bubblePreviewRaf = requestAnimationFrame(() => {
      bubblePreviewRaf = 0;
      syncBubblePreviewPet();
      syncBubblePreviewOverflow();
    });
  }

  function applyRecommendedTriggerForScope(scope) {
    const normalized = normalizedBubbleScope(scope);
    let nextState = personaSettings.summaryStates;
    let nextBatchSize = personaSettings.summaryBatchSize || 3;
    if (normalized === 'quiet') {
      nextState = 'important';
    } else {
      if (personaSettings.summaryStates === 'all') {
        nextBatchSize = 1;
      }
      nextState = 'batched';
    }
    if (nextState !== personaSettings.summaryStates || nextBatchSize !== personaSettings.summaryBatchSize) {
      personaSettings = { ...personaSettings, summaryStates: nextState, summaryBatchSize: nextBatchSize };
      void savePersonaConfig(
        { ...committedPersona, summaryStates: nextState, summaryBatchSize: nextBatchSize },
        { feedbackEl: null, preserveSummaryOnly: true }
      );
    }
  }

  function renderAppearanceControls() {
    appearance?.apply?.(widgetSettings);
    document.querySelectorAll('#mgr-theme-presets .theme-chip').forEach(btn => {
      const active = btn.dataset.preset === widgetSettings.themePreset;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    $('mgr-color-mode').value = widgetSettings.colorMode;
    $('mgr-radius-style').value = widgetSettings.radiusStyle;
    $('mgr-font-family').value = widgetSettings.fontFamily;
    $('mgr-custom-font-row').hidden = widgetSettings.fontFamily !== 'custom';
    if (document.activeElement !== $('mgr-custom-font')) {
      $('mgr-custom-font').value = widgetSettings.customFontFamily || '';
    }
    $('mgr-font-size').value = String(widgetSettings.fontSize);
    $('mgr-font-size-value').textContent = `${widgetSettings.fontSize} px`;
    setRangeProgress($('mgr-font-size'), widgetSettings.fontSize, 10, 20);
    $('mgr-font-weight').value = String(widgetSettings.fontWeight);
    $('mgr-font-weight-value').textContent = formatFontWeight(widgetSettings.fontWeight);
    setRangeProgress($('mgr-font-weight'), widgetSettings.fontWeight, 300, 700);
    $('mgr-line-height').value = String(widgetSettings.lineHeight);
    $('mgr-line-height-value').textContent = `${widgetSettings.lineHeight.toFixed(2)}×`;
    setRangeProgress($('mgr-line-height'), widgetSettings.lineHeight, 1.25, 1.95);
    $('mgr-letter-spacing').value = String(widgetSettings.letterSpacing);
    $('mgr-letter-spacing-value').textContent = formatLetterSpacing(widgetSettings.letterSpacing);
    setRangeProgress($('mgr-letter-spacing'), widgetSettings.letterSpacing, -0.02, 0.08);
    $('mgr-font-preview').style.fontSize = `${widgetSettings.fontSize}px`;
    const scope = normalizedBubbleScope(widgetSettings.bubbleScope);
    document.querySelectorAll('#mgr-bubble-modes .bubble-mode-card').forEach(btn => {
      const active = btn.dataset.bubbleMode === scope;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const realtimeBox = $('mgr-realtime-sources');
    if (realtimeBox) realtimeBox.hidden = scope !== 'all';
    const bubbleFold = $('mgr-bubble-custom-fold');
    if (bubbleFold) bubbleFold.hidden = scope === 'quiet';
    const showTextInput = $('mgr-bubble-show-text');
    if (showTextInput) showTextInput.checked = widgetSettings.bubbleShowText !== false;
    const selectedCats = Array.isArray(widgetSettings.bubbleToolCategories)
      ? widgetSettings.bubbleToolCategories
      : TOOL_CATEGORIES;
    document.querySelectorAll('#mgr-bubble-tool-categories .tool-cat-chip').forEach(btn => {
      const active = selectedCats.includes(btn.dataset.toolCat);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const toggleAllBtn = $('mgr-bubble-tools-toggle-all');
    if (toggleAllBtn) {
      toggleAllBtn.textContent = selectedCats.length === TOOL_CATEGORIES.length
        ? t('manager.bubble.toolsClearAll')
        : t('manager.bubble.toolsSelectAll');
    }
    $('mgr-bubble-show-phases').value = widgetSettings.bubbleShowPhases === 'off' ? 'off' : 'auto';
    const hideSec = String(widgetSettings.bubbleAutoHideSec ?? 6);
    const autoHideSel = $('mgr-bubble-autohide');
    if (autoHideSel) {
      if ([...autoHideSel.options].some(o => o.value === hideSec)) {
        autoHideSel.value = hideSec;
      } else {
        autoHideSel.value = '6';
      }
    }
    $('mgr-bubble-width').value = String(widgetSettings.bubbleWidth);
    $('mgr-bubble-width-value').textContent = `${widgetSettings.bubbleWidth} px`;
    setRangeProgress($('mgr-bubble-width'), widgetSettings.bubbleWidth, 140, 360);
    $('mgr-bubble-height').value = String(widgetSettings.bubbleHeight);
    $('mgr-bubble-height-value').textContent = `${widgetSettings.bubbleHeight} px`;
    setRangeProgress($('mgr-bubble-height'), widgetSettings.bubbleHeight, 56, 320);
    renderModeSummaryLine();
    syncColorInputsUI();
    renderBubblePreview();
  }

  function syncPageSizeOptions() {
    const sel = $('catalog-page-size');
    if (!sel) return;
    for (const opt of sel.options) {
      opt.textContent = t('manager.pageSize', { count: opt.value });
    }
  }

  function renderPersonaControls() {
    document.querySelectorAll('#mgr-persona-presets .choice-pill').forEach(btn => {
      const active = btn.dataset.personaPreset === personaSettings.preset;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    document.querySelectorAll('#mgr-summary-styles .choice-pill').forEach(btn => {
      const active = btn.dataset.summaryStyle === personaSettings.summaryStyle;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    if (document.activeElement !== $('mgr-call-name')) {
      $('mgr-call-name').value = personaSettings.callName || '';
    }
    $('mgr-emoji-mode').value = personaSettings.emojiMode;
    if (document.activeElement !== $('mgr-custom-prompt')) {
      $('mgr-custom-prompt').value = personaSettings.customPrompt || '';
    }
    const scope = normalizedBubbleScope(widgetSettings.bubbleScope);
    const isQuiet = scope === 'quiet';
    const lockHint = $('summary-quiet-lock-hint');
    if (lockHint) lockHint.hidden = !isQuiet;
    const batchBox = $('mgr-summary-batch-box');
    if (batchBox) batchBox.hidden = isQuiet;
    const rawBatch = personaSettings.summaryStates === 'all' ? 1 : Number(personaSettings.summaryBatchSize);
    const batchSize = Number.isFinite(rawBatch) ? Math.max(1, Math.min(8, Math.round(rawBatch))) : 3;
    const batchInput = $('summary-batch-size');
    if (batchInput) {
      batchInput.value = String(batchSize);
      setRangeProgress(batchInput, batchSize, 1, 8);
    }
    const batchValEl = $('summary-batch-size-value');
    if (batchValEl) {
      batchValEl.textContent = batchSize === 1
        ? t('manager.summary.batchEveryOne')
        : t('manager.summary.batchUnit', { count: batchSize });
    }
    const hintEl = $('summary-scope-hint');
    if (hintEl) {
      hintEl.textContent = t(`manager.summary.scopeHint.${scope}`);
    }

    const previewKind = $('mgr-preview-state').value || 'completed';
    const metaEl = $('mgr-preview-meta');
    if (lastRunPreview && lastRunPreview.kind === previewKind) {
      $('mgr-persona-preview').textContent = lastRunPreview.text;
      metaEl.textContent = t('persona.preview.meta', {
        model: lastRunPreview.modelLabel,
        ms: lastRunPreview.durationMs
      });
      metaEl.classList.remove('is-error');
    } else {
      const sampleValues =
        previewKind === 'waiting'
          ? { question: window.petI18n.locale === 'zh-CN' ? '导出报表要按部门拆分成多张表吗？' : 'Split the sales report by department?' }
          : {};
      const keyMap = {
        completed: 'completed',
        working: 'working',
        waiting: 'waiting.askQuestion',
        error: 'error'
      };
      const preview = personaCopy?.formatCopy?.(
        personaSettings,
        keyMap[previewKind] || 'completed',
        sampleValues,
        window.petI18n.locale
      ) || '';
      $('mgr-persona-preview').textContent = preview;
      if (!metaEl.classList.contains('is-error')) {
        metaEl.textContent = t('persona.preview.localHint');
      }
    }
  }

  async function saveWidgetAppearance(nextSettings, { feedbackEl = $('mgr-appearance-feedback'), messageKey = 'theme.saved', revision = appearanceEditRevision } = {}) {
    const targetSidebar = appearance ? appearance.normalize(nextSettings) : { ...nextSettings };
    const run = async () => {
      try {
        const latestRaw = await invoke('pet.widget.settings').catch(() => committedWidgetSettings);
        const latest = appearance ? appearance.normalize(latestRaw) : { ...committedWidgetSettings };
        const payload = {
          ...targetSidebar,
          width: latest.width,
          height: latest.height,
          maxTasks: latest.maxTasks
        };
        const savedRaw = await invoke('pet.widget.saveSettings', payload);
        const saved = appearance ? appearance.normalize(savedRaw) : payload;
        committedWidgetSettings = appearance ? appearance.normalize(saved) : { ...saved };
        if (revision !== appearanceEditRevision) return;
        widgetSettings = saved;
        appearanceDirty = false;
        renderAppearanceControls();
        if (feedbackEl) setFeedback(feedbackEl, t(messageKey), false);
      } catch {
        if (revision !== appearanceEditRevision) return;
        widgetSettings = appearance ? appearance.normalize(committedWidgetSettings) : { ...committedWidgetSettings };
        appearanceDirty = false;
        renderAppearanceControls();
        if (feedbackEl) setFeedback(feedbackEl, t('theme.save.error'), true, 3200);
      }
    };
    const chained = appearanceSaveQueue.then(run, run);
    appearanceSaveQueue = chained;
    return chained;
  }

  function scheduleWidgetAppearanceSave({ immediate = false, feedbackEl = $('mgr-appearance-feedback'), messageKey = 'theme.saved' } = {}) {
    const revision = ++appearanceEditRevision;
    if (feedbackEl !== undefined) pendingAppearanceFeedbackEl = feedbackEl;
    if (messageKey) pendingAppearanceMessageKey = messageKey;
    clearTimeout(appearanceAutoSaveTimer);
    appearanceAutoSaveTimer = 0;
    if (immediate) {
      void saveWidgetAppearance(
        { ...widgetSettings },
        { feedbackEl: pendingAppearanceFeedbackEl, messageKey: pendingAppearanceMessageKey, revision }
      );
      return;
    }
    appearanceAutoSaveTimer = setTimeout(() => {
      appearanceAutoSaveTimer = 0;
      void saveWidgetAppearance(
        { ...widgetSettings },
        { feedbackEl: pendingAppearanceFeedbackEl, messageKey: pendingAppearanceMessageKey, revision }
      );
    }, 220);
  }

  async function savePersonaConfig(nextPersona, { feedbackEl = $('mgr-persona-feedback'), messageKey = 'persona.saved', preserveSummaryOnly = false } = {}) {
    try {
      const saved = await invoke('pet.persona.save', nextPersona);
      const normalizedSaved = personaCopy ? personaCopy.normalize(saved) : { ...nextPersona };
      committedPersona = normalizedSaved;
      if (preserveSummaryOnly && personaDirty) {
        personaSettings = {
          ...personaSettings,
          summaryStates: normalizedSaved.summaryStates,
          summaryBatchSize: normalizedSaved.summaryBatchSize
        };
      } else {
        personaSettings = normalizedSaved;
        personaDirty = false;
      }
      renderPersonaControls();
      if (feedbackEl) setFeedback(feedbackEl, t(messageKey), false);
    } catch {
      if (!preserveSummaryOnly || !personaDirty) {
        personaSettings = personaCopy ? personaCopy.normalize(committedPersona) : { ...committedPersona };
      } else {
        personaSettings = {
          ...personaSettings,
          summaryStates: committedPersona.summaryStates,
          summaryBatchSize: committedPersona.summaryBatchSize
        };
      }
      renderPersonaControls();
      if (feedbackEl) setFeedback(feedbackEl, t('persona.save.error'), true, 3200);
    }
  }

  async function loadExternalSettings({ force = false } = {}) {
    try {
      const [ws, ps] = await Promise.all([
        invoke('pet.widget.settings'),
        invoke('pet.persona.settings')
      ]);
      if (force || (!appearanceDirty && !appearanceAutoSaveTimer)) {
        widgetSettings = appearance ? appearance.normalize(ws) : { ...defaultAppearance, ...ws };
        committedWidgetSettings = appearance ? appearance.normalize(ws) : { ...widgetSettings };
        if (force) bubblePreviewScene = defaultSceneForScope(widgetSettings.bubbleScope);
        renderAppearanceControls();
      }
      if (force || !personaDirty) {
        personaSettings = personaCopy ? personaCopy.normalize(ps) : { ...defaultPersona, ...ps };
        committedPersona = personaCopy ? personaCopy.normalize(ps) : { ...personaSettings };
        renderPersonaControls();
      }
    } catch {
      appearance?.apply?.(widgetSettings);
    }
  }

  if (typeof ResizeObserver === 'function' && $('mgr-bubble-stage-canvas')) {
    bubbleResizeObserver = new ResizeObserver(() => {
      syncBubblePreviewOverflow();
    });
    bubbleResizeObserver.observe($('mgr-bubble-stage-canvas'));
  }

  $('mgr-bubble-preview-expand')?.addEventListener('click', () => {
    bubblePreviewExpanded = !bubblePreviewExpanded;
    syncBubblePreviewOverflow();
  });

  syncPageSizeOptions();
  renderAppearanceControls();
  renderPersonaControls();
  void loadExternalSettings({ force: true });

  $('catalog-page-size').addEventListener('change', event => {
    pageSize = Number(event.target.value) || 12;
    closeDetails();
    loadCatalog(1);
  });

  $('mgr-theme-presets').addEventListener('click', event => {
    const btn = event.target.closest('[data-preset]');
    if (!btn) return;
    widgetSettings = { ...widgetSettings, themePreset: btn.dataset.preset };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-color-mode').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, colorMode: event.target.value };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-radius-style').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, radiusStyle: event.target.value };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-font-family').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, fontFamily: event.target.value };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-custom-font').addEventListener('input', event => {
    const clean = appearance?.sanitizeCustomFontFamily?.(event.target.value) ?? event.target.value.trim();
    widgetSettings = { ...widgetSettings, customFontFamily: clean };
    appearanceDirty = true;
    appearance?.apply?.(widgetSettings);
    renderBubblePreview();
    scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });
  $('mgr-custom-font').addEventListener('change', event => {
    const clean = appearance?.sanitizeCustomFontFamily?.(event.target.value) ?? event.target.value.trim();
    widgetSettings = { ...widgetSettings, customFontFamily: clean };
    appearanceDirty = true;
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-font-size').addEventListener('input', event => {
    widgetSettings = { ...widgetSettings, fontSize: Number(event.target.value) };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });
  $('mgr-font-size').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, fontSize: Number(event.target.value) };
    appearanceDirty = true;
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-font-weight').addEventListener('input', event => {
    widgetSettings = { ...widgetSettings, fontWeight: Number(event.target.value) };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });
  $('mgr-font-weight').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, fontWeight: Number(event.target.value) };
    appearanceDirty = true;
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-line-height').addEventListener('input', event => {
    widgetSettings = { ...widgetSettings, lineHeight: Number(event.target.value) };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });
  $('mgr-line-height').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, lineHeight: Number(event.target.value) };
    appearanceDirty = true;
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-letter-spacing').addEventListener('input', event => {
    widgetSettings = { ...widgetSettings, letterSpacing: Number(event.target.value) };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });
  $('mgr-letter-spacing').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, letterSpacing: Number(event.target.value) };
    appearanceDirty = true;
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-custom-colors-enabled').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, customColorsEnabled: event.target.checked };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-custom-colors-grid').addEventListener('input', event => {
    const picker = event.target.closest('[data-color-picker]');
    const hexEl = event.target.closest('[data-color-hex]');
    if (picker) {
      const key = picker.dataset.colorPicker;
      const hex = picker.value.toUpperCase();
      widgetSettings = {
        ...widgetSettings,
        customColors: { ...widgetSettings.customColors, [key]: hex }
      };
      const pair = document.querySelector(`[data-color-hex="${key}"]`);
      if (pair) pair.value = hex;
      appearanceDirty = true;
      appearance?.apply?.(widgetSettings);
      scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
    } else if (hexEl) {
      const key = hexEl.dataset.colorHex;
      const val = hexEl.value.trim().toUpperCase();
      if (!val || appearance?.isValidHexColor?.(val)) {
        widgetSettings = {
          ...widgetSettings,
          customColors: { ...widgetSettings.customColors, [key]: val }
        };
        appearanceDirty = true;
        appearance?.apply?.(widgetSettings);
        if (val) {
          const pair = document.querySelector(`[data-color-picker="${key}"]`);
          if (pair) pair.value = val.toLowerCase();
        }
        scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
      }
    }
  });

  $('mgr-reset-palette').addEventListener('click', () => {
    widgetSettings = {
      ...widgetSettings,
      customColors: { ...defaultAppearance.customColors }
    };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-reset-appearance').addEventListener('click', () => {
    clearTimeout(appearanceAutoSaveTimer);
    appearanceAutoSaveTimer = 0;
    widgetSettings = appearance ? appearance.normalize({
      ...defaultAppearance,
      width: widgetSettings.width,
      height: widgetSettings.height,
      maxTasks: widgetSettings.maxTasks,
      bubbleScope: widgetSettings.bubbleScope,
      bubbleSize: widgetSettings.bubbleSize,
      bubbleWidth: widgetSettings.bubbleWidth,
      bubbleHeight: widgetSettings.bubbleHeight,
      bubbleShowTools: widgetSettings.bubbleShowTools,
      bubbleShowPhases: widgetSettings.bubbleShowPhases,
      bubbleShowText: widgetSettings.bubbleShowText,
      bubbleToolCategories: widgetSettings.bubbleToolCategories,
      bubbleAutoHideSec: widgetSettings.bubbleAutoHideSec
    }) : { ...defaultAppearance };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-appearance-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-reset-bubble').addEventListener('click', () => {
    clearTimeout(appearanceAutoSaveTimer);
    appearanceAutoSaveTimer = 0;
    bubblePreviewExpanded = false;
    bubblePreviewScene = 'summary';
    widgetSettings = appearance ? appearance.normalize({
      ...widgetSettings,
      bubbleScope: defaultAppearance.bubbleScope,
      bubbleSize: defaultAppearance.bubbleSize,
      bubbleWidth: defaultAppearance.bubbleWidth,
      bubbleHeight: defaultAppearance.bubbleHeight,
      bubbleShowTools: defaultAppearance.bubbleShowTools,
      bubbleShowPhases: defaultAppearance.bubbleShowPhases,
      bubbleShowText: defaultAppearance.bubbleShowText,
      bubbleToolCategories: [...TOOL_CATEGORIES],
      bubbleAutoHideSec: defaultAppearance.bubbleAutoHideSec
    }) : {
      ...widgetSettings,
      bubbleScope: 'summary',
      bubbleWidth: 200,
      bubbleHeight: 108,
      bubbleShowTools: 'auto',
      bubbleShowPhases: 'auto',
      bubbleShowText: true,
      bubbleToolCategories: [...TOOL_CATEGORIES],
      bubbleAutoHideSec: 6
    };
    state.petScale = 1;
    syncScaleUI();
    void invoke('pet.library.setScale', { scale: 1 }).catch(() => {});
    appearanceDirty = true;
    renderAppearanceControls();
    personaSettings = { ...personaSettings, summaryStates: 'batched', summaryBatchSize: 3 };
    renderPersonaControls();
    void savePersonaConfig(
      { ...committedPersona, summaryStates: 'batched', summaryBatchSize: 3 },
      { feedbackEl: null, preserveSummaryOnly: true }
    );
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-persona-presets').addEventListener('click', event => {
    const btn = event.target.closest('[data-persona-preset]');
    if (!btn) return;
    const presetId = btn.dataset.personaPreset;
    const meta = personaCopy?.presets?.[presetId];
    personaSettings = {
      ...personaSettings,
      preset: presetId,
      callName: meta?.defaultCallName ?? '',
      summaryStyle: meta?.defaultStyle ?? 'brief',
      emojiMode: meta?.defaultEmoji ?? 'auto'
    };
    personaDirty = true;
    lastRunPreview = null;
    $('mgr-preview-meta').classList.remove('is-error');
    renderPersonaControls();
  });

  $('mgr-summary-styles').addEventListener('click', event => {
    const btn = event.target.closest('[data-summary-style]');
    if (!btn) return;
    personaSettings = { ...personaSettings, summaryStyle: btn.dataset.summaryStyle };
    personaDirty = true;
    lastRunPreview = null;
    $('mgr-preview-meta').classList.remove('is-error');
    renderPersonaControls();
  });

  $('mgr-call-name').addEventListener('input', event => {
    personaSettings = { ...personaSettings, callName: event.target.value };
    personaDirty = true;
    lastRunPreview = null;
    $('mgr-preview-meta').classList.remove('is-error');
    renderPersonaControls();
  });
  $('mgr-emoji-mode').addEventListener('change', event => {
    personaSettings = { ...personaSettings, emojiMode: event.target.value };
    personaDirty = true;
    lastRunPreview = null;
    $('mgr-preview-meta').classList.remove('is-error');
    renderPersonaControls();
  });
  $('mgr-custom-prompt').addEventListener('input', event => {
    personaSettings = { ...personaSettings, customPrompt: event.target.value };
    personaDirty = true;
    lastRunPreview = null;
    $('mgr-preview-meta').classList.remove('is-error');
    renderPersonaControls();
  });
  $('mgr-preview-state').addEventListener('change', () => {
    $('mgr-preview-meta').classList.remove('is-error');
    renderPersonaControls();
  });
  $('mgr-run-preview').addEventListener('click', async () => {
    if (previewInFlight) return;
    previewInFlight = true;
    const btn = $('mgr-run-preview');
    const metaEl = $('mgr-preview-meta');
    const kind = $('mgr-preview-state').value || 'completed';
    btn.disabled = true;
    btn.textContent = t('persona.preview.running');
    metaEl.classList.remove('is-error');
    try {
      const res = await invoke('pet.persona.preview', {
        persona: personaSettings,
        kind,
        locale: window.petI18n.locale
      });
      lastRunPreview = {
        kind: res.kind || kind,
        text: res.text,
        modelLabel: res.modelLabel || res.modelKey || '',
        durationMs: res.durationMs || 0
      };
      renderPersonaControls();
    } catch (error) {
      metaEl.textContent = t('persona.preview.error', {
        error: friendlyError(error.message)
      });
      metaEl.classList.add('is-error');
    } finally {
      previewInFlight = false;
      btn.disabled = false;
      btn.textContent = t('persona.preview.run');
    }
  });

  $('mgr-save-persona').addEventListener('click', () => {
    void savePersonaConfig({ ...personaSettings });
  });
  $('mgr-reset-persona').addEventListener('click', () => {
    lastRunPreview = null;
    $('mgr-preview-meta').classList.remove('is-error');
    void savePersonaConfig({
      ...defaultPersona,
      summaryStates: personaSettings.summaryStates,
      summaryBatchSize: personaSettings.summaryBatchSize
    });
  });

  $('summary-batch-size').addEventListener('input', event => {
    const raw = Number(event.target.value);
    const summaryBatchSize = Number.isFinite(raw) ? Math.max(1, Math.min(8, Math.round(raw))) : 3;
    personaSettings = { ...personaSettings, summaryStates: 'batched', summaryBatchSize };
    renderPersonaControls();
  });

  $('summary-batch-size').addEventListener('change', event => {
    const raw = Number(event.target.value);
    const summaryBatchSize = Number.isFinite(raw) ? Math.max(1, Math.min(8, Math.round(raw))) : 3;
    personaSettings = { ...personaSettings, summaryStates: 'batched', summaryBatchSize };
    renderPersonaControls();
    void savePersonaConfig({ ...committedPersona, summaryStates: 'batched', summaryBatchSize }, { feedbackEl: null, preserveSummaryOnly: true });
  });

  $('mgr-bubble-preview-scenes').addEventListener('click', event => {
    const btn = event.target.closest('[data-preview-scene]');
    if (!btn) return;
    bubblePreviewScene = btn.dataset.previewScene;
    bubblePreviewExpanded = false;
    renderBubblePreview();
  });

  $('mgr-bubble-modes').addEventListener('click', event => {
    const btn = event.target.closest('[data-bubble-mode]');
    if (!btn) return;
    const bubbleScope = btn.dataset.bubbleMode;
    bubblePreviewExpanded = false;
    bubblePreviewScene = defaultSceneForScope(bubbleScope);
    widgetSettings = { ...widgetSettings, bubbleScope };
    appearanceDirty = true;
    renderAppearanceControls();
    applyRecommendedTriggerForScope(bubbleScope);
    renderPersonaControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-bubble-show-text').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, bubbleShowText: event.target.checked };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-bubble-tool-categories').addEventListener('click', event => {
    const chip = event.target.closest('[data-tool-cat]');
    if (!chip) return;
    const cat = chip.dataset.toolCat;
    const current = Array.isArray(widgetSettings.bubbleToolCategories)
      ? widgetSettings.bubbleToolCategories
      : [...TOOL_CATEGORIES];
    const exists = current.includes(cat);
    const next = exists
      ? current.filter(item => item !== cat)
      : TOOL_CATEGORIES.filter(item => item === cat || current.includes(item));
    widgetSettings = { ...widgetSettings, bubbleToolCategories: next };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-bubble-tools-toggle-all').addEventListener('click', () => {
    const current = Array.isArray(widgetSettings.bubbleToolCategories)
      ? widgetSettings.bubbleToolCategories
      : [...TOOL_CATEGORIES];
    const next = current.length === TOOL_CATEGORIES.length ? [] : [...TOOL_CATEGORIES];
    widgetSettings = { ...widgetSettings, bubbleToolCategories: next };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-bubble-show-phases').addEventListener('change', event => {
    widgetSettings = { ...widgetSettings, bubbleShowPhases: event.target.value };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-bubble-autohide').addEventListener('change', event => {
    const val = Number(event.target.value);
    widgetSettings = { ...widgetSettings, bubbleAutoHideSec: Number.isFinite(val) ? val : 6 };
    appearanceDirty = true;
    renderAppearanceControls();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-bubble-width').addEventListener('input', event => {
    const bubbleWidth = Number(event.target.value) || 200;
    bubblePreviewExpanded = false;
    widgetSettings = { ...widgetSettings, bubbleWidth };
    appearanceDirty = true;
    $('mgr-bubble-width-value').textContent = `${bubbleWidth} px`;
    setRangeProgress($('mgr-bubble-width'), bubbleWidth, 140, 360);
    renderBubblePreview();
    scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });
  $('mgr-bubble-width').addEventListener('change', event => {
    const bubbleWidth = Number(event.target.value) || 200;
    bubblePreviewExpanded = false;
    widgetSettings = { ...widgetSettings, bubbleWidth };
    appearanceDirty = true;
    renderBubblePreview();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  $('mgr-bubble-height').addEventListener('input', event => {
    const bubbleHeight = Number(event.target.value) || 108;
    bubblePreviewExpanded = false;
    widgetSettings = { ...widgetSettings, bubbleHeight };
    appearanceDirty = true;
    $('mgr-bubble-height-value').textContent = `${bubbleHeight} px`;
    setRangeProgress($('mgr-bubble-height'), bubbleHeight, 56, 320);
    renderBubblePreview();
    scheduleWidgetAppearanceSave({ immediate: false, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });
  $('mgr-bubble-height').addEventListener('change', event => {
    const bubbleHeight = Number(event.target.value) || 108;
    bubblePreviewExpanded = false;
    widgetSettings = { ...widgetSettings, bubbleHeight };
    appearanceDirty = true;
    renderBubblePreview();
    scheduleWidgetAppearanceSave({ immediate: true, feedbackEl: $('mgr-bubble-feedback'), messageKey: 'theme.saved' });
  });

  window.addEventListener('focus', () => { void loadExternalSettings(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void loadExternalSettings();
  });

  window.addEventListener('pet-locale-changed', () => {
    for (const key of Object.keys(thinkingLabels)) thinkingLabels[key] = t(`thinking.${key}`);
    syncPageSizeOptions();
    if (summarySettings) renderSummarySettings();
    renderAppearanceControls();
    renderPersonaControls();
    renderList();
  });
  syncScaleUI();
  refreshLibrary({ silent: true });
  loadCatalog();
})();
