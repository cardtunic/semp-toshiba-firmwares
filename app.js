(() => {
  const searchInput = document.getElementById('search-input');
  const clearBtn = document.getElementById('clear-btn');
  const statusChips = document.getElementById('status-chips');
  const usbFilter = document.getElementById('usb-filter');
  const statsBar = document.getElementById('stats-bar');
  const resultsEl = document.getElementById('results');
  const emptyState = document.getElementById('empty-state');
  const metaLine = document.getElementById('meta-line');
  const toastEl = document.getElementById('toast');
  const themeToggle = document.getElementById('theme-toggle');

  let catalog = [];
  let activeFilter = 'all';
  let toastTimer = null;

  // Theme persistence
  const savedTheme = localStorage.getItem('st-theme');
  if (savedTheme === 'light' || savedTheme === 'dark') {
    document.documentElement.setAttribute('data-theme', savedTheme);
  }
  themeToggle.addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = cur ? cur === 'dark' : prefersDark;
    const next = isDark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('st-theme', next);
  });

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2200);
  }

  function norm(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let val = bytes;
    while (val >= 1024 && i < units.length - 1) { val /= 1024; i++; }
    return `${val.toFixed(val >= 100 || i === 0 ? 0 : 1).replace('.', ',')} ${units[i]}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isAvailable(item) {
    return Boolean(item.download_url || item.onedrive_available);
  }

  function matchesQuery(item, rawQuery) {
    if (!rawQuery) return { match: true, serialPrefix: false };
    const q = rawQuery.trim();
    const digits = q.replace(/\D/g, '');

    // If user typed a full serial number (6+ digits), match NE prefix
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

    const match = tokens.every((t) => haystack.includes(t));
    return { match, serialPrefix: false };
  }

  function render() {
    const query = searchInput.value.trim();
    const usb = usbFilter.value;
    clearBtn.hidden = !query && !usb && activeFilter === 'all';

    // Update URL query param for shareable searches
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (usb) params.set('usb', usb);
    const qs = params.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);

    const matched = [];
    for (const item of catalog) {
      if (activeFilter === 'available' && !isAvailable(item)) continue;
      if (activeFilter === 'unavailable' && isAvailable(item)) continue;
      if (usb && item.usb_filename !== usb) continue;
      const m = matchesQuery(item, query);
      if (m.match) matched.push({ item, serialPrefix: m.serialPrefix });
    }

    // Prioritize exact serial/NE prefix matches
    matched.sort((a, b) => Number(b.serialPrefix) - Number(a.serialPrefix));

    const total = catalog.length;
    statsBar.textContent = matched.length === total
      ? `Mostrando todos os ${total} registros.`
      : `${matched.length} de ${total} registros encontrados.`;

    if (matched.length === 0) {
      resultsEl.innerHTML = '';
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;
    resultsEl.innerHTML = matched.map(({ item, serialPrefix }) => {
      const avail = isAvailable(item);
      const primaryUrl = item.download_url || (item.onedrive_available ? item.onedrive_url : '');
      const primaryLabel = item.download_url
        ? `Baixar direto${item.size_bytes ? ` (${formatBytes(item.size_bytes)})` : ''}`
        : (item.onedrive_available ? 'Abrir no OneDrive' : 'Link indisponível');

      const sizeRow = item.size_bytes
        ? `<div class="meta-item"><span class="meta-label">Tamanho</span><span class="mono-val">${escapeHtml(formatBytes(item.size_bytes))}</span></div>`
        : '';

      const origFileRow = item.original_filename
        ? `<div class="meta-item"><span class="meta-label">Pacote</span><span class="mono-val" title="${escapeHtml(item.original_filename)}">${escapeHtml(item.original_filename)}</span></div>`
        : '';

      const shaRow = item.sha256
        ? `<div class="meta-item">
             <span class="meta-label">SHA-256</span>
             <span class="val-group">
               <span class="mono-val" title="${escapeHtml(item.sha256)}">${escapeHtml(item.sha256.slice(0, 14))}…</span>
               <button class="copy-mini" type="button" data-copy="${escapeHtml(item.sha256)}" data-label="SHA-256">Copiar</button>
             </span>
           </div>`
        : '';

      const fallbackBtn = (item.download_url && item.onedrive_url && item.onedrive_available)
        ? `<a class="btn-secondary" href="${escapeHtml(item.onedrive_url)}" target="_blank" rel="noopener noreferrer">OneDrive</a>`
        : '';

      const statusClass = avail ? 'status-ok' : 'status-err';
      const statusText = item.download_url ? 'Hospedado' : (avail ? 'OneDrive OK' : 'Indisponível');

      return `
        <article class="card${serialPrefix ? ' serial-match' : ''}">
          <div class="card-top">
            <div>
              <span class="ne-badge">NE ${escapeHtml(item.ne)}</span>
              ${serialPrefix ? '<span class="match-pill">Série compatível</span>' : ''}
              <h2 class="model-title">${escapeHtml(item.model)}</h2>
            </div>
            <span class="status-pill ${statusClass}">${statusText}</span>
          </div>

          <p class="desc">${escapeHtml(item.description)}</p>

          <div class="meta-list">
            <div class="meta-item">
              <span class="meta-label">Nome no pendrive</span>
              <span class="val-group">
                <span class="mono-val" title="${escapeHtml(item.usb_filename)}">${escapeHtml(item.usb_filename)}</span>
                <button class="copy-mini" type="button" data-copy="${escapeHtml(item.usb_filename)}" data-label="Nome do arquivo">Copiar</button>
              </span>
            </div>
            ${origFileRow}
            ${sizeRow}
            ${shaRow}
          </div>

          <div class="instructions">
            <strong>Como atualizar</strong>
            ${escapeHtml(item.instructions)}
          </div>

          <div class="card-actions">
            <a class="btn-primary${primaryUrl ? '' : ' disabled'}" ${primaryUrl ? `href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer"` : 'aria-disabled="true"'}>
              ${escapeHtml(primaryLabel)}
            </a>
            ${fallbackBtn}
          </div>
        </article>
      `;
    }).join('');
  }

  resultsEl.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-copy]');
    if (!btn) return;
    const val = btn.getAttribute('data-copy');
    const label = btn.getAttribute('data-label') || 'Texto';
    try {
      await navigator.clipboard.writeText(val);
      showToast(`${label} copiado!`);
    } catch {
      showToast('Não foi possível copiar automaticamente.');
    }
  });

  searchInput.addEventListener('input', render);
  usbFilter.addEventListener('change', render);
  clearBtn.addEventListener('click', () => {
    searchInput.value = '';
    usbFilter.value = '';
    activeFilter = 'all';
    statusChips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c.dataset.filter === 'all'));
    render();
    searchInput.focus();
  });

  statusChips.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.chip');
    if (!chip) return;
    activeFilter = chip.dataset.filter;
    statusChips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === chip));
    render();
  });

  fetch('data.json')
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((payload) => {
      catalog = payload.items || [];
      const usbNames = [...new Set(catalog.map((i) => i.usb_filename))].sort();
      usbNames.forEach((name) => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        usbFilter.appendChild(opt);
      });

      const meta = payload.meta || {};
      const parts = [];
      if (meta.generated_at) parts.push(`Atualizado em ${meta.generated_at}`);
      if (meta.hosted_count != null) parts.push(`${meta.hosted_count} pacotes únicos hospedados`);
      if (meta.total_size_bytes) parts.push(`Total: ${formatBytes(meta.total_size_bytes)}`);
      metaLine.textContent = parts.join(' · ');

      // Restore query params if present
      const params = new URLSearchParams(location.search);
      if (params.get('q')) searchInput.value = params.get('q');
      if (params.get('usb')) usbFilter.value = params.get('usb');
      render();
    })
    .catch((err) => {
      statsBar.textContent = `Erro ao carregar data.json: ${err.message}`;
    });
})();
