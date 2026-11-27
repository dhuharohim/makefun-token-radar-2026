// LaunchScope static dashboard: ranked pre-token board, filters, detail valuation view, and live-token comps.

(function () {
  const data = window.RADAR_DATA;
  const root = document.getElementById('app');
  const asof = document.getElementById('asof-badge');
  if (!data) {
    root.innerHTML = '<div class="card" style="margin-top:20px;">No snapshot data loaded.</div>';
    return;
  }
  asof.textContent = `Snapshot ${data.as_of} · ${data.rows.length} Pre-Token Protocols`;

  const state = { q: '', cat: 'all', chain: 'all', tier: 'all', sort: 'implied' };

  function fmtUsd(n) {
    if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
    return `$${n}`;
  }

  function esc(s) {
    return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }

  function filteredRows() {
    const q = state.q.trim().toLowerCase();
    const list = data.rows.filter((r) => {
      if (state.tier === 'watchlist' && !r.watchlist) return false;
      if (state.tier === 'early' && r.watchlist) return false;
      if (state.cat !== 'all' && r.category !== state.cat) return false;
      if (state.chain !== 'all' && !r.chains.includes(state.chain)) return false;
      if (q && !`${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase().includes(q)) return false;
      return true;
    });
    if (state.sort === 'tvl') list.sort((a, b) => b.tvl_usd - a.tvl_usd);
    else if (state.sort === 'growth') list.sort((a, b) => (b.change_7d ?? -999) - (a.change_7d ?? -999));
    else list.sort((a, b) => a.rank - b.rank);
    return list;
  }

  function renderBoard() {
    const rows = filteredRows();
    const cats = [...new Set(data.rows.map((r) => r.category))].sort();
    const chains = [...new Set(data.rows.flatMap((r) => r.chains))].sort();
    const totalImplied = rows.reduce((s, r) => s + r.implied_value_usd, 0);
    const totalTvl = rows.reduce((s, r) => s + r.tvl_usd, 0);

    const kpis = `
      <section class="kpis">
        <div class="card"><div class="kpi-label">Pre-Token Radar</div><div class="kpi-val">${rows.length} <span class="kpi-sub">of ${data.rows.length}</span></div><div class="kpi-sub">${data.watchlist_count} Watchlist ($50M+ TVL) covered</div></div>
        <div class="card"><div class="kpi-label">Combined Implied FDV</div><div class="kpi-val" style="color:var(--accent)">${fmtUsd(totalImplied)}</div><div class="kpi-sub">Comps-calibrated (median ${data.global_median_multiple}x TVL)</div></div>
        <div class="card"><div class="kpi-label">Tracked Pre-Token TVL</div><div class="kpi-val">${fmtUsd(totalTvl)}</div><div class="kpi-sub">Live-token protocols kept separate</div></div>
        <div class="card"><div class="kpi-label">Top Opportunity</div><div class="kpi-val">${rows[0] ? esc(rows[0].name) : '—'}</div><div class="kpi-sub">${rows[0] ? fmtUsd(rows[0].implied_value_usd) + ' implied' : ''}</div></div>
      </section>`;

    const controls = `
      <section class="controls">
        <input id="f-q" type="search" value="${esc(state.q)}" placeholder="Search protocol, category, chain…">
        <select id="f-tier">
          <option value="all"${state.tier === 'all' ? ' selected' : ''}>All Tiers (${data.rows.length})</option>
          <option value="watchlist"${state.tier === 'watchlist' ? ' selected' : ''}>Watchlist Only (${data.watchlist_count})</option>
          <option value="early"${state.tier === 'early' ? ' selected' : ''}>Early Radar (&lt;$50M TVL)</option>
        </select>
        <select id="f-cat">
          <option value="all">All Categories</option>
          ${cats.map((c) => `<option value="${esc(c)}"${state.cat === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <select id="f-chain">
          <option value="all">All Chains</option>
          ${chains.slice(0, 40).map((c) => `<option value="${esc(c)}"${state.chain === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <select id="f-sort">
          <option value="implied"${state.sort === 'implied' ? ' selected' : ''}>Sort: Implied Value</option>
          <option value="tvl"${state.sort === 'tvl' ? ' selected' : ''}>Sort: TVL</option>
          <option value="growth"${state.sort === 'growth' ? ' selected' : ''}>Sort: 7d Growth</option>
        </select>
      </section>`;

    const tableRows = rows.slice(0, 35).map((r) => `
      <tr class="row-click" data-slug="${esc(r.slug)}">
        <td><strong>#${r.rank}</strong></td>
        <td><strong>${esc(r.name)}</strong> <span class="badge ${r.watchlist ? 'b-wl' : 'b-early'}">${r.watchlist ? 'Watchlist' : 'Early'}</span></td>
        <td>${esc(r.category)}</td>
        <td>${esc(r.chains.slice(0, 2).join(', '))}${r.chains.length > 2 ? ` +${r.chains.length - 2}` : ''}</td>
        <td>${fmtUsd(r.tvl_usd)}</td>
        <td class="${(r.change_7d ?? 0) >= 0 ? 'pos' : 'neg'}">${r.change_7d === null ? '—' : `${r.change_7d > 0 ? '+' : ''}${r.change_7d.toFixed(1)}%`}</td>
        <td><strong>${fmtUsd(r.implied_value_usd)}</strong></td>
        <td style="color:var(--muted)">${r.category_multiple}x · ${r.age_days}d</td>
      </tr>`).join('');

    root.innerHTML = `${kpis}${controls}
      <div class="card" style="padding:0;overflow:hidden;margin-bottom:24px;">
        <table>
          <thead><tr><th>Rank</th><th>Protocol</th><th>Category</th><th>Chains</th><th>TVL</th><th>7d Δ</th><th>Implied Value</th><th>Model</th></tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>`;

    document.getElementById('f-q').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
    document.getElementById('f-tier').addEventListener('change', (e) => { state.tier = e.target.value; renderBoard(); });
    document.getElementById('f-cat').addEventListener('change', (e) => { state.cat = e.target.value; renderBoard(); });
    document.getElementById('f-chain').addEventListener('change', (e) => { state.chain = e.target.value; renderBoard(); });
    document.getElementById('f-sort').addEventListener('change', (e) => { state.sort = e.target.value; renderBoard(); });
    root.querySelectorAll('[data-slug]').forEach((tr) => {
      tr.addEventListener('click', () => { window.location.hash = `#/protocol/${tr.getAttribute('data-slug')}`; });
    });
  }

  function renderDetail(slug) {
    const r = data.rows.find((x) => x.slug === slug) || data.rows[0];
    const comps = data.live_comps.slice(0, 6).map((c) => `
      <tr><td>${esc(c.name)}</td><td>${esc(c.category)}</td><td>${fmtUsd(c.tvl_usd)}</td><td>${fmtUsd(c.mcap_usd)}</td><td>${c.ratio}x</td></tr>`).join('');

    root.innerHTML = `
      <a class="back-btn" href="#/">&larr; Back to Pre-Token Radar</a>
      <section class="detail-grid">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span class="badge ${r.watchlist ? 'b-wl' : 'b-early'}">Rank #${r.rank} · ${r.watchlist ? 'Watchlist ($50M+ TVL)' : 'Early Radar'}</span>
            <span style="font-size:12px;color:var(--muted)">Records no token on DefiLlama</span>
          </div>
          <h1 style="margin:10px 0 6px;font-size:30px;">${esc(r.name)}</h1>
          <div style="color:var(--muted);font-size:14px;margin-bottom:14px;">${esc(r.category)} · Chains: ${esc(r.chains.join(', '))}</div>

          <div class="kpis" style="grid-template-columns:repeat(3,1fr);margin:0 0 14px;">
            <div class="card" style="background:var(--panel-alt)"><div class="kpi-label">Implied Launch Value</div><div class="kpi-val" style="color:var(--accent)">${fmtUsd(r.implied_value_usd)}</div></div>
            <div class="card" style="background:var(--panel-alt)"><div class="kpi-label">Current TVL</div><div class="kpi-val">${fmtUsd(r.tvl_usd)}</div></div>
            <div class="card" style="background:var(--panel-alt)"><div class="kpi-label">7d TVL Change</div><div class="kpi-val ${(r.change_7d ?? 0) >= 0 ? 'pos' : 'neg'}">${r.change_7d === null ? '—' : `${r.change_7d > 0 ? '+' : ''}${r.change_7d.toFixed(1)}%`}</div></div>
          </div>

          <div class="formula-box">
            <strong>Comps-Calibrated Valuation Breakdown:</strong><br>
            TVL (${fmtUsd(r.tvl_usd)}) × Category Multiple (${r.category_multiple}x) × Momentum (${r.momentum_mult}x) × Maturity (${r.maturity_mult}x, ${r.age_days}d) × Multi-Chain (${r.chain_mult}x) = <strong>${fmtUsd(r.implied_value_usd)}</strong>
          </div>

          <h2 style="margin:18px 0 6px;font-size:16px;">Actionable Farm Plan (Cost &amp; Time Horizon)</h2>
          <ol class="step-list">${r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        </div>

        <aside class="card">
          <h2 style="margin:0 0 10px;font-size:16px;">Live-Token Market Comparables</h2>
          <p style="font-size:12px;color:var(--muted);margin:0 0 12px;">Kept strictly separate from the pre-token radar; used to calibrate empirical MCap / TVL multiples.</p>
          <table>
            <thead><tr><th>Protocol</th><th>Cat</th><th>TVL</th><th>MCap</th><th>Ratio</th></tr></thead>
            <tbody>${comps}</tbody>
          </table>
        </aside>
      </section>`;
  }

  function route() {
    const hash = window.location.hash || '#/';
    if (hash.startsWith('#/protocol/')) {
      renderDetail(decodeURIComponent(hash.slice(11)));
      return;
    }
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const p = new URLSearchParams(hash.slice(qIdx + 1));
      state.tier = p.get('tier') || 'all';
      state.cat = p.get('cat') || 'all';
      state.sort = p.get('sort') || 'implied';
    }
    renderBoard();
  }

  window.addEventListener('hashchange', route);
  route();
})();
