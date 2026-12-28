(() => {
  const searchInput = document.getElementById('search-input');
  const searchKbd = document.getElementById('search-kbd');
  const clearBtn = document.getElementById('clear-btn');
  const countEl = document.getElementById('count');
  const tableWrap = document.getElementById('table-wrap');
  const resultsEl = document.getElementById('results');
  const emptyState = document.getElementById('empty-state');
  const emptyTitle = document.getElementById('empty-title');
  const emptyClearBtn = document.getElementById('empty-clear-btn');
  const errorState = document.getElementById('error-state');
  const errorDesc = document.getElementById('error-desc');
  const retryBtn = document.getElementById('retry-btn');
  const toastEl = document.getElementById('toast');

  const ICON_COPY = '<svg class="usb-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
  const ICON_CHECK = '<svg class="usb-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>';
  const ICON_DOWNLOAD = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"></path><path d="m7 11 5 5 5-5"></path><path d="M5 20h14"></path></svg>';

  let catalog = [];
  let loaded = false;
  let toastTimer = null;
  const copyTimers = new WeakMap();

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, 1800);
  }

  function norm(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '—';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let val = bytes;
    while (val >= 1024 && i < units.length - 1) {
      val /= 1024;
      i++;
    }
    return `${val.toFixed(val >= 100 || i === 0 ? 0 : 1).replace('.', ',')} ${units[i]}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Extract only useful extra info from description (omit redundant "TV LED <MODEL>")
  function extraDesc(item) {
    const d = (item.description || '').trim();
    const m = (item.model || '').trim();
    if (!d) return '';
    if (d === `TV LED ${m}` || d === `TV LCD ${m}`) return '';
    return d.replace(m, '').replace(/^TV\s+(LED|LCD)\s+/i, '').trim();
  }

  function matchesQuery(item, rawQuery) {
    if (!rawQuery) return { match: true, serialPrefix: false };
    const q = rawQuery.trim();
    const digits = q.replace(/\D/g, '');

    if (digits.length >= 6 && digits.startsWith(item.ne)) {
      return { match: true, serialPrefix: true };
    }

    const tokens = q.split(/\s+/).filter(Boolean).map(norm).filter(Boolean);
    if (!tokens.length) return { match: true, serialPrefix: false };

    const haystack = norm([
      item.ne,
      item.model,
      item.description,
      item.usb_filename,
      item.original_filename,
    ].join(' '));

    return { match: tokens.every((t) => haystack.includes(t)), serialPrefix: false };
  }

  function syncSearchControls() {
    const hasQuery = searchInput.value.length > 0;
    clearBtn.hidden = !hasQuery;
    searchKbd.hidden = hasQuery;
  }

  function clearSearch() {
    searchInput.value = '';
    syncSearchControls();
    render();
    searchInput.focus();
  }

  function render() {
    syncSearchControls();
    if (!loaded) return;

    const query = searchInput.value.trim();
    const nextUrl = query ? `?q=${encodeURIComponent(query)}` : location.pathname;
    if (`${location.pathname}${location.search}` !== nextUrl) {
      history.replaceState(null, '', nextUrl);
    }

    const matched = [];
    for (const item of catalog) {
      const m = matchesQuery(item, query);
      if (m.match) matched.push({ item, serialPrefix: m.serialPrefix });
    }

    matched.sort((a, b) => Number(b.serialPrefix) - Number(a.serialPrefix));

    countEl.textContent = matched.length === catalog.length
      ? `${catalog.length} arquivos`
      : `${matched.length} de ${catalog.length}`;

    errorState.hidden = true;

    if (matched.length === 0) {
      resultsEl.innerHTML = '';
      tableWrap.hidden = true;
      emptyTitle.textContent = query
        ? `Nenhum firmware encontrado para “${query}”`
        : 'Nenhum resultado encontrado.';
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;
    tableWrap.hidden = false;
    resultsEl.setAttribute('aria-busy', 'false');

    resultsEl.innerHTML = matched.map(({ item, serialPrefix }) => {
      const extra = extraDesc(item);
      const sizeStr = formatBytes(item.size_bytes);
      const dlTitle = `${item.original_filename || item.asset_name}${item.sha256 ? ` · SHA-256: ${item.sha256}` : ''}`;
      const matchDot = serialPrefix ? '<span class="match-dot" aria-hidden="true"></span>' : '';

      return `
        <tr class="${serialPrefix ? 'serial-match' : ''}">
          <td class="td-ne">
            <span class="ne-wrap">${matchDot}<span class="ne-code">${escapeHtml(item.ne)}</span></span>
          </td>
          <td class="td-model">
            <div class="model-wrap">
              <span class="model-name">${escapeHtml(item.model)}</span>${extra ? `<span class="model-extra">${escapeHtml(extra)}</span>` : ''}
            </div>
            <div class="mobile-meta">
              ${matchDot}<span class="mobile-ne">NE ${escapeHtml(item.ne)}</span>
              <span class="mobile-sep" aria-hidden="true">·</span>
              <span>${escapeHtml(sizeStr)}</span>
            </div>
          </td>
          <td class="td-usb">
            <button
              type="button"
              class="usb-btn"
              data-copy="${escapeHtml(item.usb_filename)}"
              aria-label="Copiar nome do arquivo ${escapeHtml(item.usb_filename)}"
              title="Clique para copiar: ${escapeHtml(item.usb_filename)}"
            ><span class="usb-text">${escapeHtml(item.usb_filename)}</span>${ICON_COPY}</button>
          </td>
          <td class="td-size size">${escapeHtml(sizeStr)}</td>
          <td class="td-dl dl-cell">
            <a
              class="dl-link"
              href="${escapeHtml(item.download_url)}"
              aria-label="Baixar firmware para ${escapeHtml(item.model)}, NE ${escapeHtml(item.ne)}"
              title="${escapeHtml(dlTitle)}"
            >${ICON_DOWNLOAD}<span>Baixar</span></a>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function loadCatalog() {
    errorState.hidden = true;
    emptyState.hidden = true;
    tableWrap.hidden = false;
    resultsEl.setAttribute('aria-busy', 'true');
    countEl.textContent = 'Carregando…';

    try {
      const response = await fetch('data.json');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      catalog = (payload.items || []).filter((i) => Boolean(i.download_url));
      loaded = true;
      const q = new URLSearchParams(location.search).get('q');
      if (q) searchInput.value = q;
      render();
    } catch (err) {
      loaded = false;
      resultsEl.setAttribute('aria-busy', 'false');
      tableWrap.hidden = true;
      countEl.textContent = 'Erro ao carregar';
      errorDesc.textContent = `Não foi possível obter os dados (${err.message}). Tente novamente.`;
      errorState.hidden = false;
    }
  }

  resultsEl.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-copy]');
    if (!btn) return;
    const filename = btn.dataset.copy;

    try {
      await navigator.clipboard.writeText(filename);
      btn.classList.add('is-copied');
      const iconEl = btn.querySelector('.usb-icon');
      if (iconEl) iconEl.outerHTML = ICON_CHECK;

      clearTimeout(copyTimers.get(btn));
      copyTimers.set(btn, setTimeout(() => {
        btn.classList.remove('is-copied');
        const currentIcon = btn.querySelector('.usb-icon');
        if (currentIcon) currentIcon.outerHTML = ICON_COPY;
      }, 1600));

      showToast(`Copiado: ${filename}`);
    } catch {
      showToast('Não foi possível copiar o nome do arquivo.');
    }
  });

  searchInput.addEventListener('input', render);
  clearBtn.addEventListener('click', clearSearch);
  emptyClearBtn.addEventListener('click', clearSearch);
  retryBtn.addEventListener('click', loadCatalog);

  document.addEventListener('keydown', (ev) => {
    if (ev.key === '/' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      const tag = document.activeElement?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !document.activeElement?.isContentEditable) {
        ev.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    } else if (ev.key === 'Escape' && document.activeElement === searchInput) {
      if (searchInput.value) {
        ev.preventDefault();
        clearSearch();
      } else {
        searchInput.blur();
      }
    }
  });

  syncSearchControls();
  loadCatalog();
})();
