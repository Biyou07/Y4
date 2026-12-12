(() => {
  'use strict';

  // Player-supplied text (ids, names) must never be parsed as HTML on the admin page.
  function esc(v) {
    return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let lastLeaderboard = [];
  let lastSummary = null;

  // Sortable tables: click a column header to sort, click again to flip asc/desc.
  // contrib starts in server order (most digits first); lb starts at most digits.
  const sorts = { contrib: { key: null, dir: 1 }, lb: { key: 'total_score', dir: -1 } };
  function sortRows(rows, { key, dir }) {
    if (!key) return rows;
    return [...rows].sort((a, b) => {
      const x = a[key] ?? '';
      const y = b[key] ?? '';
      const cmp = typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x).localeCompare(String(y), undefined, { sensitivity: 'base', numeric: true });
      return cmp * dir;
    });
  }
  function markHeaders(table) {
    const body = document.querySelector(`tbody[data-table="${table}"]`);
    if (!body) return;
    const { key, dir } = sorts[table];
    body.closest('table').querySelectorAll('th[data-sort]').forEach((h) => {
      const btn = h.querySelector('.th-sort');
      btn.dataset.label ??= btn.textContent;
      const on = h.dataset.sort === key;
      btn.textContent = btn.dataset.label + (on ? (dir === 1 ? ' ▲' : ' ▼') : '');
      if (on) h.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
      else h.removeAttribute('aria-sort');
    });
  }
  function rerender(table) {
    markHeaders(table);
    if (table === 'lb') renderAdminLeaderboard();
    else if (lastSummary) renderSummary(lastSummary);
  }
  document.addEventListener('click', (e) => {
    const th = e.target.closest('th[data-sort]');
    const table = th?.closest('table')?.querySelector('tbody[data-table]')?.dataset.table;
    if (!table) return;
    const s = sorts[table];
    sorts[table] = { key: th.dataset.sort, dir: s.key === th.dataset.sort ? -s.dir : (th.dataset.sort === 'nickname' || th.dataset.sort === 'device' ? 1 : -1) };
    rerender(table);
  });

  function renderAdminLeaderboard() {
    const body = document.getElementById('adminLbBody');
    if (!body) return;
    markHeaders('lb');
    const rows = sortRows(lastLeaderboard.filter((r) => r.total_score > 0), sorts.lb);
    if (rows.length === 0) {
      body.innerHTML = '<tr><td colspan="6" class="muted">No scores yet.</td></tr>';
      return;
    }
    body.innerHTML = rows.map((r, i) => `
      <tr>
        <td><strong>${i === 0 ? '&#x1F947;' : i === 1 ? '&#x1F948;' : i === 2 ? '&#x1F949;' : '#' + (i + 1)}</strong></td>
        <td><strong>${esc(r.nickname)}</strong> <code class="muted">${esc(r.player_id)}</code></td>
        <td>${r.digit_drop || '-'}</td>
        <td>${r.mystery_ensia || '-'}</td>
        <td>${r.bomb_defusal || '-'}</td>
        <td><strong>${r.total_score}</strong></td>
      </tr>`).join('');
  }

  const KEY_STORAGE = 'arcade_admin_key';

  const els = {
    loginCard: document.getElementById('loginCard'),
    loginForm: document.getElementById('loginForm'),
    adminKeyInput: document.getElementById('adminKeyInput'),
    loginError: document.getElementById('loginError'),
    dashboard: document.getElementById('dashboard'),
    vaultDirPath: document.getElementById('vaultDirPath'),
    refreshBtn: document.getElementById('refreshBtn'),
    logoutBtn: document.getElementById('logoutBtn'),

    kpiTotal: document.getElementById('kpiTotal'),
    kpiSpan: document.getElementById('kpiSpan'),
    kpiTrain: document.getElementById('kpiTrain'),
    kpiTrainSub: document.getElementById('kpiTrainSub'),
    progSet1: document.getElementById('progSet1'),
    kpiTest: document.getElementById('kpiTest'),
    kpiTestSub: document.getElementById('kpiTestSub'),
    progSet2: document.getElementById('progSet2'),
    kpiRatio: document.getElementById('kpiRatio'),
    kpiSpread: document.getElementById('kpiSpread'),

    balanceGrid: document.getElementById('balanceGrid'),
    readinessBanner: document.getElementById('readinessBanner'),
    classTableBody: document.getElementById('classTableBody'),
    biasDevices: document.getElementById('biasDevices'),
    biasWriters: document.getElementById('biasWriters'),
    biasCapture: document.getElementById('biasCapture'),
    biasTimeline: document.getElementById('biasTimeline'),

    exportSplitSelect: document.getElementById('exportSplitSelect'),
    exportFmtSelect: document.getElementById('exportFmtSelect'),
    downloadZipBtn: document.getElementById('downloadZipBtn'),
    downloadReportBtn: document.getElementById('downloadReportBtn'),
    toggleGridBtn: document.getElementById('toggleGridBtn'),
    collageWrap: document.getElementById('collageWrap'),
    collageImg: document.getElementById('collageImg'),
    downloadCollageLink: document.getElementById('downloadCollageLink'),

    playersTableBody: document.getElementById('playersTableBody'),
    adminLbBody: document.getElementById('adminLbBody'),
    filterLabel: document.getElementById('filterLabel'),
    filterGame: document.getElementById('filterGame'),
    filterSplit: document.getElementById('filterSplit'),
    filterPlayer: document.getElementById('filterPlayer'),
    previewKind: document.getElementById('previewKind'),
    galleryCount: document.getElementById('galleryCount'),
    sortBy: document.getElementById('sortBy'),
    confMin: document.getElementById('confMin'),
    confMax: document.getElementById('confMax'),
    gallery: document.getElementById('gallery'),
  };

  let adminKey = '';
  try {
    adminKey = sessionStorage.getItem(KEY_STORAGE) || '';
  } catch (_) {
    adminKey = '';
  }

  async function apiFetch(url, options = {}) {
    const headers = { ...(options.headers || {}), 'X-Admin-Key': adminKey };
    const resp = await fetch(url, { ...options, headers });
    if (resp.status === 401) {
      lockDashboard('Invalid or expired Admin Key.');
      throw new Error('Unauthorized');
    }
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.error || `HTTP ${resp.status}`);
    }
    return resp.json();
  }

  function lockDashboard(errMsg = '') {
    adminKey = '';
    try { sessionStorage.removeItem(KEY_STORAGE); } catch (_) {}
    els.dashboard.classList.add('hidden');
    els.loginCard.classList.remove('hidden');
    if (errMsg) {
      els.loginError.textContent = errMsg;
      els.loginError.classList.remove('hidden');
    } else {
      els.loginError.classList.add('hidden');
    }
  }

  function showDashboard() {
    els.loginCard.classList.add('hidden');
    els.dashboard.classList.remove('hidden');
  }

  function statRow(label, value) {
    const div = document.createElement('div');
    div.className = 'stat-row';
    div.innerHTML = `<span>${esc(label)}</span><strong>${esc(value)}</strong>`;
    return div;
  }

  async function loadAll() {
    const summary = await apiFetch('/api/admin/summary');
    renderSummary(summary);
    await loadSamples();
    await loadQueue();
    if (!els.collageWrap.classList.contains('hidden')) {
      refreshCollagePreview();
    }
  }

  function renderSummary(data) {
    const total = data.total || 0;
    summaryTotal = total;
    const train = data.by_split?.train_set1 || 0;
    const test = data.by_split?.test_set2 || 0;
    const bm = data.balance_metrics || {};
    const bias = data.bias_metrics || {};

    els.vaultDirPath.textContent = data.vault_dir || '-';
    els.kpiTotal.textContent = String(total);
    els.kpiSpan.textContent = bias.unique_players
      ? `${bias.unique_players} unique contributor(s)`
      : 'No samples yet';

    els.kpiTrain.textContent = `${train} / 200`;
    els.progSet1.style.width = `${Math.min(100, Math.round((train / 200) * 100))}%`;
    els.kpiTrainSub.textContent = `${bm.set1_ready_classes || 0}/10 classes ≥ 20`;

    els.kpiTest.textContent = `${test} / 50`;
    els.progSet2.style.width = `${Math.min(100, Math.round((test / 50) * 100))}%`;
    els.kpiTestSub.textContent = `${bm.set2_ready_classes || 0}/10 classes ≥ 5`;

    const ratioTxt =
      bm.imbalance_ratio === null || bm.imbalance_ratio === undefined
        ? '-'
        : bm.imbalance_ratio === 'inf'
          ? '∞ (empty class)'
          : `${bm.imbalance_ratio}×`;
    els.kpiRatio.textContent = ratioTxt;
    els.kpiSpread.textContent = `min: ${bm.min_count ?? 0} · max: ${bm.max_count ?? 0} · σ: ${bm.std_dev ?? 0}`;

    // Balance bars
    const matrix = data.class_matrix || [];
    const maxVal = Math.max(1, ...matrix.map((m) => m.total));
    els.balanceGrid.innerHTML = '';
    for (const m of matrix) {
      const pct = Math.round((m.total / maxVal) * 100);
      const card = document.createElement('div');
      card.className = 'bal-card' + (m.train_set1 < 20 ? ' warn-low' : '');
      card.innerHTML = `
        <div class="bal-bar-wrap"><div class="bal-bar-fill" style="height:${pct}%"></div></div>
        <span class="bal-digit">${m.digit}</span>
        <span class="bal-cnt">${m.total} (${m.train_set1}/${m.test_set2})</span>
      `;
      els.balanceGrid.appendChild(card);
    }

    // Lab 8 Readiness banner
    const under1 = bm.underrepresented_set1 || [];
    const under2 = bm.underrepresented_set2 || [];
    if (total === 0) {
      els.readinessBanner.className = 'warn-box';
      els.readinessBanner.textContent = 'No digits collected yet. Share the game URL so people can start playing!';
    } else if (under1.length === 0 && under2.length === 0) {
      els.readinessBanner.className = 'ok-box';
      els.readinessBanner.textContent = 'Lab 8 Targets Met! Every class 0–9 has ≥20 Set 1 samples and ≥5 Set 2 independent test samples.';
    } else {
      els.readinessBanner.className = 'warn-box';
      const parts = [];
      if (under1.length > 0) parts.push(`Set 1 (<20 samples): digits [${under1.join(', ')}]`);
      if (under2.length > 0) parts.push(`Set 2 (<5 samples): digits [${under2.join(', ')}]`);
      els.readinessBanner.textContent = `Lab 8 Progress — Still needed: ${parts.join(' · ')}`;
    }

    // Per-Class Table
    els.classTableBody.innerHTML = '';
    for (const m of matrix) {
      const tr = document.createElement('tr');
      const statusHtml =
        m.train_set1 >= 20
          ? '<span class="badge-ok">Ready (≥20)</span>'
          : `<span class="badge-need">Need ${20 - m.train_set1} more</span>`;
      tr.innerHTML = `
        <td><strong>${m.digit}</strong></td>
        <td><strong>${m.total}</strong></td>
        <td>${m.train_set1}</td>
        <td>${m.test_set2}</td>
        <td>${m.share_pct}%</td>
        <td>${m.digit_drop}</td>
        <td>${m.mystery_ensia}</td>
        <td>${m.bomb_defusal}</td>
        <td>${m.avg_intensity}</td>
        <td>${m.avg_active_pct}%</td>
        <td>${statusHtml}</td>
      `;
      els.classTableBody.appendChild(tr);
    }

    // Bias Cards
    els.biasDevices.innerHTML = '';
    const devices = Object.entries(bias.by_device || {});
    if (devices.length === 0) {
      els.biasDevices.appendChild(statRow('No data yet', '-'));
    } else {
      for (const [dev, cnt] of devices) {
        const pct = total ? ((cnt / total) * 100).toFixed(1) : '0.0';
        els.biasDevices.appendChild(statRow(dev, `${cnt} (${pct}%)`));
      }
    }

    els.biasWriters.innerHTML = '';
    els.biasWriters.appendChild(statRow('Unique writers', String(bias.unique_players || 0)));
    els.biasWriters.appendChild(statRow('Median digits / writer', String(bias.median_per_player || 0)));
    els.biasWriters.appendChild(
      statRow(
        'Top writer share',
        bias.top_player_id
          ? `${((data.leaderboard || []).find((r) => r.player_id === bias.top_player_id) || {}).nickname || bias.top_player_id}: ${bias.top_player_count} (${bias.top_player_share_pct}%)`
          : '-'
      )
    );
    if ((bias.top_player_share_pct || 0) > 40 && (bias.unique_players || 0) > 1) {
      els.biasWriters.appendChild(statRow('Bias note', 'Single-writer dominance (>40%)'));
    }

    els.biasCapture.innerHTML = '';
    const gDrop = data.by_game?.digit_drop || 0;
    const gBomb = data.by_game?.bomb_defusal || 0;
    const gMyst = data.by_game?.mystery_ensia || 0;
    els.biasCapture.appendChild(statRow('Fast-pressure (Drop+Bomb)', `${gDrop + gBomb} (${total ? (((gDrop + gBomb) / total) * 100).toFixed(1) : '0.0'}%)`));
    els.biasCapture.appendChild(statRow('Calm drawing (Mystery)', `${gMyst} (${total ? ((gMyst / total) * 100).toFixed(1) : '0.0'}%)`));
    const strokes = Object.entries(bias.by_stroke_width || {})
      .map(([w, c]) => `${w}px:${c}`)
      .join(' · ');
    els.biasCapture.appendChild(statRow('Stroke widths', strokes || '-'));

    els.biasTimeline.innerHTML = '';
    els.biasTimeline.appendChild(statRow('First sample', (bias.first_timestamp || '-').replace('T', ' ').replace('Z', '')));
    els.biasTimeline.appendChild(statRow('Latest sample', (bias.last_timestamp || '-').replace('T', ' ').replace('Z', '')));
    els.biasTimeline.appendChild(statRow('Mean pixel brightness', `${bias.global_avg_intensity || 0} / 255`));
    els.biasTimeline.appendChild(statRow('Mean foreground ink', `${bias.global_avg_active_pct || 0}%`));

    const shareOf = (n) => (data.total ? Number(((100 * n) / data.total).toFixed(1)) : 0);
    lastLeaderboard = data.leaderboard || [];
    renderAdminLeaderboard();

    // Players table + player filter
    lastSummary = data;
    const prevPlayer = els.filterPlayer.value;
    els.filterPlayer.innerHTML = '<option value="all">All Players</option>';
    els.playersTableBody.innerHTML = '';

    const players = (data.players || []).map((p) => ({ ...p, share_pct: shareOf(p.count) }));
    for (const p of sortRows(players, sorts.contrib)) {
      const opt = document.createElement('option');
      opt.value = p.player_id;
      opt.textContent = `${p.nickname || p.player_id} (${p.device}, ${p.count})`;
      els.filterPlayer.appendChild(opt);

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><strong>${esc(p.nickname || '')}</strong> <code class="muted">${esc(p.player_id)}</code></td>
        <td>${esc(p.device)}</td>
        <td><strong>${p.count}</strong></td>
        <td>${p.share_pct}%</td>
        <td>${p.test_count || 0}</td>
        <td class="muted">${(p.last_seen || '').replace('T', ' ').replace('Z', '')}</td>
        <td style="display:flex;gap:6px;flex-wrap:wrap;"></td>
      `;
      const actionCell = tr.lastElementChild;

      const btnTrain = document.createElement('button');
      btnTrain.type = 'button';
      btnTrain.className = 'btn btn-secondary btn-sm';
      btnTrain.textContent = 'Set 1';
      btnTrain.addEventListener('click', async () => {
        await apiFetch('/api/admin/set-split', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ player_id: p.player_id, split: 'train_set1' }),
        });
        await loadAll();
      });

      const btnTest = document.createElement('button');
      btnTest.type = 'button';
      btnTest.className = 'btn btn-secondary btn-sm';
      btnTest.textContent = 'Set 2 (Test)';
      btnTest.addEventListener('click', async () => {
        await apiFetch('/api/admin/set-split', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ player_id: p.player_id, split: 'test_set2' }),
        });
        await loadAll();
      });

      actionCell.append(btnTrain, btnTest);
      els.playersTableBody.appendChild(tr);
    }

    if ([...els.filterPlayer.options].some((o) => o.value === prevPlayer)) {
      els.filterPlayer.value = prevPlayer;
    }
  }

  async function refreshCollagePreview() {
    const split = encodeURIComponent(els.exportSplitSelect.value);
    const url = `/api/admin/sample-grid.png?cols=8&split=${split}&key=${encodeURIComponent(adminKey)}&_t=${Date.now()}`;
    try {
      const resp = await fetch(url);
      if (resp.ok && (resp.headers.get('Content-Type') || '').includes('image/png')) {
        els.collageImg.src = url;
        els.downloadCollageLink.href = url;
        return;
      }
    } catch (_) {}

    // Client-side Canvas fallback (used on Cloudflare Workers)
    const cols = 8;
    const tileSz = 56;
    const pad = 6;
    const labelW = 34;
    const canvas = document.createElement('canvas');
    canvas.width = labelW + cols * (tileSz + pad) + pad;
    canvas.height = 10 * (tileSz + pad) + pad;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0b1120';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const data = await apiFetch(`/api/admin/samples?split=${split}&limit=300&offset=0`);
    const buckets = Array.from({ length: 10 }, () => []);
    for (const s of data.samples || []) {
      if (buckets[s.label] && buckets[s.label].length < cols) buckets[s.label].push(s);
    }

    ctx.font = 'bold 16px monospace';
    ctx.textBaseline = 'middle';
    for (let d = 0; d < 10; d++) {
      const y = pad + d * (tileSz + pad);
      ctx.fillStyle = '#38bdf8';
      ctx.fillText(String(d), 10, y + tileSz / 2);
      for (let c = 0; c < cols; c++) {
        const x = labelW + pad + c * (tileSz + pad);
        ctx.strokeStyle = '#2a3a5c';
        ctx.strokeRect(x - 0.5, y - 0.5, tileSz + 1, tileSz + 1);
        const sample = buckets[d][c];
        if (sample) {
          const im = new Image();
          im.src = `/api/admin/image/${sample.id}?kind=mnist28&key=${encodeURIComponent(adminKey)}`;
          await new Promise((res) => {
            im.onload = () => {
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(im, x, y, tileSz, tileSz);
              res();
            };
            im.onerror = res;
          });
        }
      }
    }

    const dataUrl = canvas.toDataURL('image/png');
    els.collageImg.src = dataUrl;
    els.downloadCollageLink.href = dataUrl;
  }

  // ---------- Review Queue ----------
  let rqKind = 'low';
  let rqShown = [];
  const RQ_HINTS = {
    low: 'In the dataset, but the model gave them under 50% for their label. Keep real-but-unusual handwriting, relabel wrong labels.',
    rejected: 'Rejected during play, so NOT in the dataset. Most likely-real first. Keep the real ones to add them.',
  };

  // Infinite scroll: cards stay put while you review; decided cards are removed in place and the
  // next page loads when the bottom sentinel comes into view. offset = cards still shown, because
  // reviewed samples drop out of the queue query.
  const RQ_PAGE = 60;
  let rqLoading = false;
  let rqDone = false;

  // No refetch per decision (the counts scan the whole table): adjust the tab count locally.
  // Statistics refresh on tab switch or the Refresh button.
  async function decided(s, card) {
    card.remove();
    rqShown = rqShown.filter((x) => x.id !== s.id);
    const span = document.querySelector(`.rq-tab[data-kind="${rqKind}"] span`);
    const n = Number((span.textContent.match(/\d+/) || ['0'])[0]);
    span.textContent = `(${Math.max(0, n - 1)})`;
    if (rqShown.length === 0 && rqDone) showQueueEmpty();
    maybeLoadMore();
  }

  function renderReviewStats(data) {
    const rows = data.review_stats || [];
    const cols = ['total', 'kept', 'relabelled', 'unreviewed_out', 'in_dataset'];
    const sum = Object.fromEntries(cols.map((k) => [k, rows.reduce((a, r) => a + (Number(r[k]) || 0), 0)]));
    const names = { accepted: 'Accepted by model', rejected: 'Rejected by model' };
    const body = document.getElementById('rsBody');
    body.innerHTML = '';
    for (const r of [...rows, { original_status: null, ...sum }]) {
      const tr = document.createElement('tr');
      const cells = [r.original_status ? names[r.original_status] || r.original_status : 'Total', ...cols.map((k) => Number(r[k]) || 0)];
      for (const v of cells) {
        const td = document.createElement('td');
        td.textContent = String(v);
        if (!r.original_status) td.style.fontWeight = '700';
        tr.appendChild(td);
      }
      body.appendChild(tr);
    }
    const pairs = data.relabel_pairs || [];
    document.getElementById('rsPairs').textContent = pairs.length
      ? 'Most common relabels (asked → actually drawn): ' + pairs.map((p) => `${p.from_label}→${p.to_label} ×${p.n}`).join(' · ')
      : 'No relabels yet.';
    document.getElementById('rsLast').textContent = data.last_reviewed_at
      ? `Last review: ${new Date(data.last_reviewed_at).toLocaleString()}`
      : '';
  }

  function renderQueueMeta(data) {
    const c = data.counts || {};
    document.querySelectorAll('.rq-tab').forEach((b) => {
      b.className = `btn ${b.dataset.kind === rqKind ? 'btn-primary' : 'btn-secondary'} btn-sm rq-tab`;
      b.querySelector('span').textContent = `(${c[b.dataset.kind] || 0})`;
    });
    document.getElementById('rqTally').textContent = `Reviewed so far: ${c.kept || 0} kept`;
    renderReviewStats(data);
  }

  function showQueueEmpty() {
    document.getElementById('rqGrid').innerHTML = '<div class="muted">Nothing to review here. 🎉</div>';
  }

  function queueCard(s) {
    const card = document.createElement('div');
    card.className = 'sample-card' + (s.status === 'rejected' ? ' rejected' : '');
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = `Digit ${s.label}`;
    img.src = `/api/admin/image/${s.id}?kind=${encodeURIComponent(els.previewKind.value)}&key=${encodeURIComponent(adminKey)}`;
    card.appendChild(img);

    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Label');
    for (let d = 0; d <= 9; d++) sel.add(new Option(`Label: ${d}`, String(d), false, d === s.label));
    sel.addEventListener('change', async () => {
      // A relabel is a decision: the digit is kept with its corrected label.
      await apiFetch('/api/admin/relabel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: s.id, new_label: Number(sel.value) }) });
      await decided(s, card);
    });
    card.appendChild(sel);

    const conf = document.createElement('div');
    const pct = Math.round((s.confidence || 0) * 100);
    conf.className = `sample-conf ${pct < 50 ? 'low' : pct < 80 ? 'mid' : 'high'}`;
    conf.textContent = `${pct}% sure` + (s.ai_top1 != null && s.ai_top1 !== s.label ? ` · looks like ${s.ai_top1}` : '');
    card.appendChild(conf);

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:4px;flex-wrap:wrap;justify-content:center;';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-primary btn-sm';
    b.textContent = 'Keep';
    b.title = 'Keep in the dataset';
    b.addEventListener('click', async () => {
      b.disabled = true;
      await apiFetch('/api/admin/review', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [s.id], action: 'keep' }) });
      await decided(s, card);
    });
    actions.appendChild(b);
    card.appendChild(actions);

    const sub = document.createElement('div');
    sub.className = 'sample-sub';
    sub.textContent = `${s.player_id} · ${s.game}`;
    card.appendChild(sub);
    return card;
  }

  async function loadQueue() {
    rqShown = [];
    rqDone = false;
    document.getElementById('rqGrid').innerHTML = '';
    document.getElementById('rqHint').textContent = RQ_HINTS[rqKind];
    await loadMoreQueue();
  }

  async function loadMoreQueue() {
    if (rqLoading || rqDone) return;
    rqLoading = true;
    try {
      const kindAtStart = rqKind;
      const first = rqShown.length === 0;
      const data = await apiFetch(`/api/admin/review-queue?kind=${rqKind}&limit=${RQ_PAGE}&offset=${rqShown.length}&meta=${first ? 1 : 0}`);
      if (kindAtStart !== rqKind) return; // tab switched while loading
      if (first) renderQueueMeta(data);
      const known = new Set(rqShown.map((x) => x.id));
      const fresh = (data.samples || []).filter((x) => !known.has(x.id));
      rqDone = (data.samples || []).length < RQ_PAGE;
      const grid = document.getElementById('rqGrid');
      for (const s of fresh) {
        rqShown.push(s);
        grid.appendChild(queueCard(s));
      }
      if (rqShown.length === 0) showQueueEmpty();
    } finally {
      rqLoading = false;
    }
    maybeLoadMore();
  }

  function maybeLoadMore() {
    const r = document.getElementById('rqSentinel').getBoundingClientRect();
    if (r.top < window.innerHeight + 600) loadMoreQueue().catch(() => {});
  }
  window.addEventListener('scroll', maybeLoadMore, { passive: true });

  document.addEventListener('click', async (e) => {
    const tab = e.target.closest('.rq-tab');
    if (tab) { rqKind = tab.dataset.kind; loadQueue().catch(() => {}); return; }
  });

  // Infinite scroll for the gallery: 120 cards per page, next page loads near the bottom.
  const GAL_PAGE = 120;
  let galShown = 0;
  let galTotal = 0;
  let summaryTotal = 0;
  let galLoading = false;
  let galDone = false;
  let galToken = 0; // bumps when filters change, so a slow old page can't append to the new list

  function galleryQuery(offset) {
    const qs = new URLSearchParams({
      label: els.filterLabel.value,
      game: els.filterGame.value,
      split: els.filterSplit.value,
      player: els.filterPlayer.value,
      sort: els.sortBy.value,
      limit: String(GAL_PAGE),
      offset: String(offset),
    });
    if (els.confMin.value !== '') qs.set('min', String(Number(els.confMin.value) / 100));
    if (els.confMax.value !== '') qs.set('max', String(Number(els.confMax.value) / 100));
    // Unfiltered total = summary's accepted total, so skip the server's full-table count.
    if (offset > 0 || galleryUnfiltered()) qs.set('count', '0');
    return qs;
  }

  function galleryUnfiltered() {
    return [els.filterLabel, els.filterGame, els.filterSplit, els.filterPlayer].every((el) => el.value === 'all')
      && els.confMin.value === '' && els.confMax.value === '';
  }

  async function loadSamples() {
    galToken++;
    galShown = 0;
    galDone = false;
    galLoading = false;
    els.gallery.innerHTML = '';
    await loadMoreSamples();
  }

  async function loadMoreSamples() {
    if (galLoading || galDone) return;
    galLoading = true;
    const token = galToken;
    let data;
    try {
      data = await apiFetch(`/api/admin/samples?${galleryQuery(galShown).toString()}`);
    } finally {
      if (token === galToken) galLoading = false;
    }
    if (token !== galToken) return;
    if (data.total !== null && data.total !== undefined) galTotal = data.total;
    else if (galShown === 0) galTotal = summaryTotal;
    galDone = data.samples.length < GAL_PAGE;
    galShown += data.samples.length;
    els.galleryCount.textContent = `${galShown} of ${galTotal} matching`;
    if (galShown === 0) {
      els.gallery.innerHTML = '<div class="muted" style="grid-column:1/-1;padding:24px;text-align:center;">No samples match this filter.</div>';
      return;
    }
    const kind = els.previewKind.value;
    for (const s of data.samples) {
      const card = document.createElement('div');
      card.className = 'sample-card' + (s.split === 'test_set2' ? ' split-test' : '');

      const img = document.createElement('img');
      img.src = `/api/admin/image/${s.id}?kind=${encodeURIComponent(kind)}&key=${encodeURIComponent(adminKey)}`;
      img.alt = `Digit ${s.label}`;
      img.loading = 'lazy';
      card.appendChild(img);

      const controls = document.createElement('div');
      controls.className = 'sample-controls';

      const sel = document.createElement('select');
      for (let d = 0; d <= 9; d++) {
        const opt = document.createElement('option');
        opt.value = d;
        opt.textContent = `Label: ${d}`;
        if (d === s.label) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', async () => {
        await apiFetch('/api/admin/relabel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: s.id, new_label: Number(sel.value) }),
        });
        s.label = Number(sel.value); // updated in place: a full reload re-scans the whole table
      });

      controls.append(sel);
      card.appendChild(controls);

      const splitBtn = document.createElement('button');
      splitBtn.type = 'button';
      splitBtn.className = 'split-pill' + (s.split === 'test_set2' ? ' test' : '');
      splitBtn.textContent = s.split === 'test_set2' ? 'Set 2 (Test)' : 'Set 1 (Train)';
      splitBtn.title = 'Click to toggle train_set1 / test_set2';
      splitBtn.addEventListener('click', async () => {
        const nextSplit = s.split === 'test_set2' ? 'train_set1' : 'test_set2';
        await apiFetch('/api/admin/set-split', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: [s.id], split: nextSplit }),
        });
        // Updated in place: a full reload re-scans the whole table.
        s.split = nextSplit;
        splitBtn.className = 'split-pill' + (s.split === 'test_set2' ? ' test' : '');
        splitBtn.textContent = s.split === 'test_set2' ? 'Set 2 (Test)' : 'Set 1 (Train)';
        card.classList.toggle('split-test', s.split === 'test_set2');
      });
      card.appendChild(splitBtn);

      // Verifier confidence for the current label (null = sample was never checked by the model)
      const conf = document.createElement('div');
      if (s.confidence == null) {
        conf.className = 'sample-conf mid';
        conf.textContent = 'not checked';
      } else {
        const pct = Math.round(s.confidence * 100);
        conf.className = `sample-conf ${pct < 50 ? 'low' : pct < 80 ? 'mid' : 'high'}`;
        conf.textContent = `${pct}% sure` + (s.ai_top1 != null && s.ai_top1 !== s.label ? ` · looks like ${s.ai_top1}` : '');
      }
      conf.title = 'Part-I LeNet-5 probability for this label';
      card.appendChild(conf);

      const sub = document.createElement('div');
      sub.className = 'sample-sub';
      sub.textContent = `${s.player_id} · ${s.game}`;
      card.appendChild(sub);

      els.gallery.appendChild(card);
    }
    maybeLoadMoreSamples(); // keep filling until the page is taller than the screen
  }

  function maybeLoadMoreSamples() {
    const r = document.getElementById('gallerySentinel').getBoundingClientRect();
    if (r.top < window.innerHeight + 800) loadMoreSamples().catch(() => {});
  }
  window.addEventListener('scroll', maybeLoadMoreSamples, { passive: true });

  // Events
  els.loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    adminKey = els.adminKeyInput.value.trim();
    if (!adminKey) return;
    try {
      await loadAll();
      try { sessionStorage.setItem(KEY_STORAGE, adminKey); } catch (_) {}
      els.loginError.classList.add('hidden');
      showDashboard();
    } catch (_) {
      // lockDashboard already handles message
    }
  });

  els.refreshBtn.addEventListener('click', () => loadAll().catch(() => {}));
  els.logoutBtn.addEventListener('click', () => lockDashboard());

  [els.filterLabel, els.filterGame, els.filterSplit, els.filterPlayer, els.previewKind, els.sortBy, els.confMin, els.confMax].forEach((el) => {
    el.addEventListener('change', () => loadSamples().catch(() => {}));
  });

  els.downloadZipBtn.addEventListener('click', () => {
    const fmt = encodeURIComponent(els.exportFmtSelect.value);
    const split = encodeURIComponent(els.exportSplitSelect.value);
    const key = encodeURIComponent(adminKey);
    window.location.href = `/api/admin/export.zip?format=${fmt}&split=${split}&key=${key}`;
  });

  els.downloadReportBtn.addEventListener('click', () => {
    window.location.href = `/api/admin/report.md?key=${encodeURIComponent(adminKey)}`;
  });

  els.toggleGridBtn.addEventListener('click', () => {
    const hidden = els.collageWrap.classList.toggle('hidden');
    els.toggleGridBtn.textContent = hidden ? 'Generate Sample Collage' : 'Hide Sample Collage';
    if (!hidden) refreshCollagePreview();
  });

  if (adminKey) {
    loadAll()
      .then(() => showDashboard())
      .catch(() => lockDashboard());
  }
})();
