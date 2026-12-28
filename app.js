(() => {
  const searchInput = document.getElementById('search-input');
  const countEl = document.getElementById('count');
  const resultsEl = document.getElementById('results');
  const emptyState = document.getElementById('empty-state');
  const toastEl = document.getElementById('toast');

  let catalog = [];
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 1800);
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

  function render() {
    const query = searchInput.value.trim();
    const url = query ? `?q=${encodeURIComponent(query)}` : location.pathname;
    history.replaceState(null, '', url);

    const matched = [];
    for (const item of catalog) {
      const m = matchesQuery(item, query);
      if (m.match) matched.push({ item, serialPrefix: m.serialPrefix });
    }

    matched.sort((a, b) => Number(b.serialPrefix) - Number(a.serialPrefix));

    countEl.textContent = matched.length === catalog.length
      ? `${catalog.length} arquivos`
      : `${matched.length} de ${catalog.length}`;

    if (matched.length === 0) {
      resultsEl.innerHTML = '';
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;
    resultsEl.innerHTML = matched.map(({ item, serialPrefix }) => {
      const extra = extraDesc(item);
      return `
        <tr class="${serialPrefix ? 'serial-match' : ''}">
          <td class="td-ne ne">${escapeHtml(item.ne)}</td>
          <td class="td-model">
            <span class="model-name">${escapeHtml(item.model)}</span>${extra ? `<span class="model-extra">${escapeHtml(extra)}</span>` : ''}
          </td>
          <td class="td-usb">
            <button type="button" class="usb-btn" data-copy="${escapeHtml(item.usb_filename)}" title="Clique para copiar: ${escapeHtml(item.usb_filename)}">${escapeHtml(item.usb_filename)}</button>
          </td>
          <td class="td-size size">${escapeHtml(formatBytes(item.size_bytes))}</td>
          <td class="td-dl dl-cell">
            <a class="dl-link" href="${escapeHtml(item.download_url)}" title="${escapeHtml(item.original_filename || item.asset_name)}${item.sha256 ? ` · SHA-256: ${item.sha256}` : ''}">Baixar ↓</a>
          </td>
        </tr>
      `;
    }).join('');
  }

  resultsEl.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-copy]');
    if (!btn) return;
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      showToast(`Copiado: ${btn.dataset.copy}`);
    } catch {
      showToast('Não foi possível copiar.');
    }
  });

  searchInput.addEventListener('input', render);

  fetch('data.json')
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((payload) => {
      // Only show items with a hosted direct download
      catalog = (payload.items || []).filter((i) => Boolean(i.download_url));
      const q = new URLSearchParams(location.search).get('q');
      if (q) searchInput.value = q;
      render();
    })
    .catch((err) => {
      countEl.textContent = `Erro: ${err.message}`;
    });
})();
