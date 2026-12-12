(() => {
  const bridge = window.pluginBridge;
  const $ = id => document.getElementById(id);
  const t = (key, values) => window.petI18n.t(key, values);

  const state = {
    tab: 'market',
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
  const activeSprites = new Map();
  const localThumbnails = new Map();
  let renderedActiveSpriteId = null;
  const MAX_ACTIVE_SPRITES_CACHE = 4;
  const MAX_LOCAL_THUMBS_CACHE = 48;
  const MAX_POSTERS_CACHE = 48;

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
      if (!posters.has(poster)) {
        if (posters.size >= MAX_POSTERS_CACHE) posters.delete(posters.keys().next().value);
        posters.set(
          poster,
          invoke('pet.site.poster', { id, url: poster }).catch(() => {
            posters.delete(poster);
            return null;
          })
        );
      }
      posters.get(poster).then(data => {
        if (!data || !target.isConnected) return;
        const image = document.createElement('img');
        image.alt = '';
        image.decoding = 'async';
        image.onload = () => target.replaceChildren(image);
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

  function syncScaleUI() {
    $('pet-scale').value = String(state.petScale);
    $('pet-scale-value').textContent = `${state.petScale.toFixed(2)}×`;
    $('pet-scale').style.setProperty('--range-progress', `${(state.petScale - .75) * 200}%`);
    $('active-sprite').style.transform = `scale(${state.petScale})`;
    $('active-fallback').style.transform = `scale(${state.petScale})`;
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
    if (!spriteData?.spritesheetBase64) {
      renderedActiveSpriteId = null;
      spriteEl.hidden = true;
      spriteEl.style.backgroundImage = '';
      fallbackEl.hidden = false;
      syncScaleUI();
      return;
    }
    renderedActiveSpriteId = spriteData.id || state.activeId;
    spriteEl.hidden = false;
    fallbackEl.hidden = true;
    stopActivePreview = startSpriteLoop(spriteEl, spriteData, 180);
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

    $('list-title').textContent = t(state.tab === 'market' ? 'manager.list.market' : 'manager.list.library');
    $('result-count').textContent = state.query
      ? t('manager.count.match', { count: pets.length })
      : t('manager.count.page', { count: pets.length });
    if (state.tab === 'library' && !state.query) {
      $('result-count').textContent = t('manager.count.total', { count: pets.length });
    }
    if (state.tab === 'market' && state.catalogError) $('result-count').textContent = pets.length ? t('manager.count.cached') : t('manager.count.failed');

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
  }

  function applyPreview(detail) {
    stopCurrentPreview();
    stopPreview = startSpriteLoop($('preview-sprite'), detail, 160);
  }

  function showDetails(detail, isLibrary = false) {
    stopCurrentPreview();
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

  async function switchTab(tab) {
    state.tab = tab;
    document.querySelectorAll('.tab').forEach(button => {
      button.classList.toggle('active', button.dataset.tab === tab);
      button.setAttribute('aria-pressed', String(button.dataset.tab === tab));
    });
    closeDetails();
    say('');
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
      const result = await invoke('pet.site.list', { query: state.query, page: nextPage });
      if (request !== catalogRequest) return;
      state.catalog = result.pets || [];
      state.catalogLoaded = true;
      page = result.page || 1;
      totalPages = result.totalPages || 0;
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
    renderList();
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
    stopCurrentPreview();
    stopActiveSpriteLoop();
    posterObserver.disconnect();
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
    if ($('detail-panel').hidden && event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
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
  window.addEventListener('pet-locale-changed', () => {
    for (const key of Object.keys(thinkingLabels)) thinkingLabels[key] = t(`thinking.${key}`);
    if (summarySettings) renderSummarySettings();
    renderList();
  });
  syncScaleUI();
  refreshLibrary({ silent: true });
  loadCatalog();
})();
