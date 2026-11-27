(function () {
  const data = window.RADAR_DATA;
  if (!data || !Array.isArray(data.rows)) return;

  const state = {
    search: '',
    tier: 'all',
    verdict: 'all',
    category: 'all',
    sortBy: 'rank',
    capital: 1000,
    selectedSlug: data.rows[0] ? data.rows[0].slug : null,
  };

  // Support URL query params for deterministic screenshot states
  const qs = new URLSearchParams(window.location.search);
  if (qs.get('tier')) state.tier = qs.get('tier');
  if (qs.get('verdict')) state.verdict = qs.get('verdict');
  if (qs.get('category')) state.category = qs.get('category');
  if (qs.get('sort')) state.sortBy = qs.get('sort');
  if (qs.get('capital')) state.capital = Number(qs.get('capital')) || 1000;
  if (qs.get('select')) state.selectedSlug = qs.get('select');

  function fmtUsd(n) {
    if (n == null || !Number.isFinite(n)) return '—';
    const abs = Math.abs(n);
    const sign = n < 0 ? '-' : '';
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
    return `${sign}$${abs.toFixed(2)}`;
  }

  function fmtPct(v) {
    if (v == null || !Number.isFinite(v)) return 'n/a';
    const sign = v > 0 ? '+' : '';
    return `${sign}${v.toFixed(1)}%`;
  }

  function scaleFarmForCapital(row, capitalUsd) {
    const f = row.farm;
    const share = capitalUsd / Math.max(row.tvl_usd, 5_000_000);
    const grossEv = row.implied_value_usd * f.airdrop_pool_pct * share * row.token_odds;
    const grossLow = row.value_low_usd * f.airdrop_pool_pct * share * row.token_odds;
    const grossHigh = row.value_high_usd * f.airdrop_pool_pct * share * row.token_odds;
    const netEv = grossEv - f.gas_cost_usd;
    const netHr = netEv / f.active_hours;
    const netHrLow = (grossLow - f.gas_cost_usd) / f.active_hours;
    const netHrHigh = (grossHigh - f.gas_cost_usd) / f.active_hours;
    let verdict = 'PASS';
    if (netHr >= 8) verdict = 'FARM';
    else if (netHr >= 2) verdict = 'SELECTIVE';
    else if (netHr >= 0) verdict = 'MONITOR';
    return { grossEv, netEv, netHr, netHrLow, netHrHigh, verdict };
  }

  function renderHeaderAndIntegrity() {
    const m = data.model;
    const i = data.integrity;

    document.getElementById('metaPills').innerHTML = [
      `<span class="meta-pill">Snapshot <strong>${data.as_of}</strong></span>`,
      `<span class="meta-pill">Value LOO <strong>×${m.loo_median_mult.toFixed(2)}</strong> · WF <strong>×${m.wf_median_mult.toFixed(2)}</strong></span>`,
      `<span class="meta-pill">Odds Brier LOO <strong>${m.odds_brier_model.toFixed(3)}</strong> · WF <strong>${m.odds_wf_model.toFixed(3)}</strong></span>`,
    ].join('');

    document.getElementById('integrityStrip').innerHTML = [
      { cls: 'highlight', lbl: 'Total Snapshot', val: i.total_protocols, sub: '100% accounted for' },
      { cls: '', lbl: 'Pre-Token Board', val: i.board_total, sub: `${i.board_watchlist} WL + ${i.board_early} Early + ${i.board_above_floor} Sub` },
      { cls: '', lbl: 'Watchlist Floor', val: `${i.board_watchlist}/40`, sub: `TVL ≥ ${fmtUsd(data.floor_usd)}` },
      { cls: '', lbl: 'Token Recorded', val: i.token_priced + i.token_unpriced, sub: `${i.token_priced} priced · ${i.token_unpriced} unpriced` },
      { cls: '', lbl: 'Excluded Deriv.', val: i.excluded_derivatives, sub: 'Bridges, LST, CEX, V2+' },
      { cls: '', lbl: 'Field Gaps', val: `${i.missing_listed_at}/${i.missing_change_7d}`, sub: 'missing listed_at / 7d' },
    ]
      .map(
        (c) =>
          `<div class="int-card ${c.cls}"><div class="int-label">${c.lbl}</div><div class="int-val">${c.val}</div><div class="int-sub">${c.sub}</div></div>`,
      )
      .join('');

    const chips = m.ablation
      .map(
        (a) =>
          `<div class="ab-chip ${a.kept ? 'kept' : 'dropped'}">
            <div class="ab-top"><span>${a.term}</span><span class="ab-tag">${a.kept ? 'KEPT' : 'DROPPED'}</span></div>
            <div class="ab-metrics">LOO ×${a.loo_mult.toFixed(2)} · WF ×${a.wf_mult.toFixed(2)}</div>
          </div>`,
      )
      .join('');

    document.getElementById('proofPanel').innerHTML = `
      <div class="proof-head">
        <h2>Two-Test Held-Out Value &amp; Odds Gate (${m.train_n} Clean Peers)</h2>
        <div class="proof-formula">log10(Val) = ${m.beta_intercept.toFixed(3)} + ${m.beta_log_tvl.toFixed(3)}·log10(TVL) − ${Math.abs(m.beta_log_chains).toFixed(3)}·log10(Chains) + ${m.beta_c7d.toFixed(3)}·c7d + Sector</div>
        <div class="proof-note">${m.method}. Value (LOO ×${m.loo_median_mult.toFixed(2)}, WF ×${m.wf_median_mult.toFixed(2)}) &amp; Odds (LOO ${m.odds_brier_model.toFixed(3)} vs ${m.odds_brier_base.toFixed(3)}, WF ${m.odds_wf_model.toFixed(3)} vs ${m.odds_wf_base.toFixed(3)}) keep terms only if they pass BOTH blind tests.</div>
      </div>
      <div class="ablation-chips">${chips}</div>
    `;

    document.getElementById('footSource').textContent = `Source: ${data.source}`;
  }

  function populateCategories() {
    const sel = document.getElementById('categoryFilter');
    const cats = Array.from(new Set(data.rows.map((r) => r.category))).sort();
    for (const c of cats) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      sel.appendChild(opt);
    }
    document.getElementById('tierFilter').value = state.tier;
    document.getElementById('verdictFilter').value = state.verdict;
    sel.value = state.category;
    document.getElementById('sortBy').value = state.sortBy;
    document.getElementById('capitalSelect').value = String(state.capital);
  }

  function getFilteredRows() {
    const q = state.search.trim().toLowerCase();
    const list = data.rows
      .map((r) => ({ row: r, scaled: scaleFarmForCapital(r, state.capital) }))
      .filter(({ row, scaled }) => {
        if (state.tier !== 'all' && row.tier !== state.tier) return false;
        if (state.verdict !== 'all' && scaled.verdict !== state.verdict) return false;
        if (state.category !== 'all' && row.category !== state.category) return false;
        if (q) {
          const hay = `${row.name} ${row.slug} ${row.category} ${row.chains.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

    list.sort((a, b) => {
      if (state.sortBy === 'net_hr') return b.scaled.netHr - a.scaled.netHr;
      if (state.sortBy === 'tvl') return b.row.tvl_usd - a.row.tvl_usd;
      if (state.sortBy === 'odds') return b.row.token_odds - a.row.token_odds;
      if (state.sortBy === 'c7d') return (b.row.change_7d ?? -999) - (a.row.change_7d ?? -999);
      return a.row.rank - b.row.rank;
    });
    return list;
  }

  function fmtSigned(v) {
    return `${v >= 0 ? '+' : ''}${v.toFixed(3)}`;
  }

  function buildScatterSvg(row) {
    const peers = data.traded_peers || [];
    const W = 490, H = 96, padL = 36, padR = 12, padT = 10, padB = 18;
    const minX = 6.5, maxX = 10.0, minY = 5.5, maxY = 9.8;
    const sx = (v) => padL + ((Math.max(minX, Math.min(maxX, v)) - minX) / (maxX - minX)) * (W - padL - padR);
    const sy = (v) => padT + (1 - (Math.max(minY, Math.min(maxY, v)) - minY) / (maxY - minY)) * (H - padT - padB);
    const m = data.model;
    const rx1 = sx(minX), ry1 = sy(m.beta_intercept + m.beta_log_tvl * minX);
    const rx2 = sx(maxX), ry2 = sy(m.beta_intercept + m.beta_log_tvl * maxX);
    const dots = peers
      .map((p) => `<circle cx="${sx(Math.log10(p.tvl_usd)).toFixed(1)}" cy="${sy(Math.log10(p.mcap_usd)).toFixed(1)}" r="2.2" fill="#8b96a6" opacity="0.55"/>`)
      .join('');
    const px = sx(Math.log10(row.tvl_usd));
    const py = sy(Math.log10(row.implied_value_usd));
    const pyLo = sy(Math.log10(row.value_low_usd));
    const pyHi = sy(Math.log10(row.value_high_usd));
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" aria-label="TVL vs Market Cap peer scatter">
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="#c9c2b5" stroke-width="1"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="#c9c2b5" stroke-width="1"/>
      <line x1="${rx1.toFixed(1)}" y1="${ry1.toFixed(1)}" x2="${rx2.toFixed(1)}" y2="${ry2.toFixed(1)}" stroke="#2b4560" stroke-width="1.3" stroke-dasharray="4 3"/>
      ${dots}
      <line x1="${px.toFixed(1)}" y1="${pyHi.toFixed(1)}" x2="${px.toFixed(1)}" y2="${pyLo.toFixed(1)}" stroke="#0f5132" stroke-width="2.2"/>
      <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="4.5" fill="#0f5132" stroke="#fff" stroke-width="1.4"/>
      <text x="${padL + 3}" y="${padT + 8}" font-size="9" fill="#5a606c" font-family="monospace">Mcap (log10) · 94 traded DeFi peers vs ${row.name} (P25–P75 bar)</text>
      <text x="${W - padR}" y="${H - 4}" text-anchor="end" font-size="9" fill="#5a606c" font-family="monospace">TVL: $5M → $10B</text>
    </svg>`;
  }

  function syncedFarmSteps(row, sc, capUsd) {
    const tvlM = (row.tvl_usd / 1e6).toFixed(1);
    const impM = (row.implied_value_usd / 1e6).toFixed(1);
    const step1 = row.farm_steps[0].replace(/\$[0-9,]+/, `$${capUsd.toLocaleString('en-US')}`);
    const step2 = row.farm_steps[1];
    const netStr = sc.netEv >= 0 ? `$${sc.netEv.toFixed(1)}` : `-$${Math.abs(sc.netEv).toFixed(1)}`;
    const hrStr = sc.netHr >= 0 ? `$${sc.netHr.toFixed(2)}/hr` : `-$${Math.abs(sc.netHr).toFixed(2)}/hr`;
    const step3 = `Dilution & EV check ($${capUsd.toLocaleString('en-US')} capital): at $${tvlM}M TVL and $${impM}M implied value (${Math.round(row.token_odds * 100)}% peer odds, ${(row.farm.airdrop_pool_pct * 100).toFixed(1)}% pool), net return is ${netStr} (${hrStr}) → ${sc.verdict}.`;
    const step4 = row.farm_steps[3];
    return [step1, step2, step3, step4];
  }

  function renderDetail(row) {
    const pane = document.getElementById('detailPane');
    if (!row) {
      pane.innerHTML = '<div class="subline">No protocol matches the active filters.</div>';
      return;
    }
    const sc = scaleFarmForCapital(row, state.capital);
    const tierCls = row.tier === 'Watchlist' ? 'tier-wl' : row.tier === 'Early ($5M-$50M)' ? 'tier-early' : 'tier-sub';
    const ageLabel = row.age_days ? `${Math.round(row.age_days / 30)}mo pre-token` : 'age n/a';
    const peersHtml = row.peers
      .map(
        (p) =>
          `<div class="peer-row"><span>${p.name} (${p.category})</span><span>TVL ${fmtUsd(p.tvl_usd)} → Mcap ${fmtUsd(p.mcap_usd)} (${p.mcap_tvl_ratio}×)</span></div>`,
      )
      .join('');
    const stepsHtml = syncedFarmSteps(row, sc, state.capital)
      .map((s, idx) => `<li><span class="step-num">0${idx + 1}</span><span>${s}</span></li>`)
      .join('');

    const sensRows = [1000, 5000, 25000]
      .map((cap) => {
        const s = scaleFarmForCapital(row, cap);
        const cls = cap === state.capital ? 'active-cap' : '';
        return `<tr class="${cls}">
          <td>$${cap.toLocaleString('en-US')}</td>
          <td>${fmtUsd(s.grossEv)}</td>
          <td>-$${row.farm.gas_cost_usd}</td>
          <td>${fmtUsd(s.netHr)}/hr</td>
          <td><span class="verdict-pill v-${s.verdict}">${s.verdict}</span></td>
        </tr>`;
      })
      .join('');

    pane.innerHTML = `
      <div class="detail-header">
        <div>
          <h2>#${row.rank} ${row.name}</h2>
          <div class="subline">${row.category} · ${row.chains.slice(0, 4).join(', ')}${row.chains.length > 4 ? ` +${row.chains.length - 4}` : ''} · ${ageLabel} (${row.listed_at ?? 'n/a'})</div>
        </div>
        <span class="tier-tag ${tierCls}">${row.tier}</span>
      </div>

      <div class="detail-kpis">
        <div class="kpi-box">
          <div class="lbl">Implied Value (P25–P75)</div>
          <div class="val">${fmtUsd(row.implied_value_usd)}</div>
          <div class="subline">${fmtUsd(row.value_low_usd)} – ${fmtUsd(row.value_high_usd)}</div>
        </div>
        <div class="kpi-box">
          <div class="lbl">Peer Token Odds</div>
          <div class="val">${Math.round(row.token_odds * 100)}%</div>
          <div class="subline">${row.odds_cohort}</div>
        </div>
        <div class="kpi-box">
          <div class="lbl">Net Farm (${fmtUsd(state.capital)})</div>
          <div class="val">${fmtUsd(sc.netHr)}/hr</div>
          <span class="verdict-pill v-${sc.verdict}">${sc.verdict} · ${row.farm.active_hours}h · $${row.farm.gas_cost_usd} gas</span>
        </div>
      </div>

      <div class="detail-section">
        <h3>Peer Regression &amp; Empirical P25–P75 Position</h3>
        <div class="scatter-box">${buildScatterSvg(row)}</div>
      </div>

      <div class="detail-section">
        <h3>Fitted Model Decomposition (log10 USD)</h3>
        <div class="decomp-grid">
          <div class="decomp-cell">β0: ${row.term_contributions.intercept.toFixed(2)}</div>
          <div class="decomp-cell">TVL: ${fmtSigned(row.term_contributions.tvl_term)}</div>
          <div class="decomp-cell">Ch/7d: ${fmtSigned(row.term_contributions.chains_term + row.term_contributions.c7d_term)}</div>
          <div class="decomp-cell">Sector: ${fmtSigned(row.term_contributions.sector_term)}</div>
        </div>
      </div>

      <div class="detail-section">
        <h3>Capital Sensitivity (${row.farm.active_hours}h / 90d on ${row.farm.primary_chain})</h3>
        <table class="sens-table">
          <thead><tr><th>Capital</th><th>Gross EV</th><th>Gas</th><th>Net $/hr</th><th>Verdict</th></tr></thead>
          <tbody>${sensRows}</tbody>
        </table>
      </div>

      <div class="detail-section">
        <h3>Nearest Priced DeFi Peers in Snapshot</h3>
        <div class="peer-list">${peersHtml}</div>
      </div>

      <div class="detail-section">
        <h3>Costed 90-Day Farm Plan (${fmtUsd(state.capital)} on ${row.farm.primary_chain})</h3>
        <ul class="steps-list">${stepsHtml}</ul>
      </div>
    `;
  }

  function renderBoard() {
    const tbody = document.getElementById('boardBody');
    if (state.tier === 'traded') {
      const q = state.search.trim().toLowerCase();
      const peers = (data.traded_peers || [])
        .filter((p) => (state.category === 'all' || p.category === state.category) && (!q || `${p.name} ${p.slug} ${p.category}`.toLowerCase().includes(q)))
        .sort((a, b) => b.mcap_usd - a.mcap_usd);
      document.getElementById('resultsBadge').textContent = `${peers.length} traded peers (training set)`;
      tbody.innerHTML = peers
        .slice(0, 14)
        .map(
          (p, idx) => `<tr>
            <td class="num">${idx + 1}</td>
            <td><div class="proto-name">${p.name}<span class="tier-tag tier-sub">TRADED</span></div><div class="subline">${p.slug}</div></td>
            <td><div>${p.category}</div><div class="subline">${p.chains_count} chains · ${p.listed_at ?? 'n/a'}</div></td>
            <td class="num">${fmtUsd(p.tvl_usd)}</td>
            <td class="num"><strong>${fmtUsd(p.mcap_usd)}</strong><div class="range-bar">Actual Mcap</div></td>
            <td class="num">100%<div class="subline">live token</div></td>
            <td class="num">${(p.mcap_usd / p.tvl_usd).toFixed(2)}×<div class="subline">Mcap/TVL</div></td>
          </tr>`,
        )
        .join('');
      return;
    }

    const filtered = getFilteredRows();
    const farmCount = filtered.filter((x) => x.scaled.verdict === 'FARM').length;
    document.getElementById('resultsBadge').textContent = `${filtered.length} rows · ${farmCount} FARM verdicts`;

    if (!filtered.some((x) => x.row.slug === state.selectedSlug)) {
      state.selectedSlug = filtered[0] ? filtered[0].row.slug : null;
    }

    const visible = filtered.slice(0, 14);
    tbody.innerHTML = visible
      .map(({ row, scaled }) => {
        const sel = row.slug === state.selectedSlug ? 'selected' : '';
        const tierCls = row.tier === 'Watchlist' ? 'tier-wl' : row.tier === 'Early ($5M-$50M)' ? 'tier-early' : 'tier-sub';
        const c7Cls = row.change_7d == null ? '' : row.change_7d >= 0 ? 'pos' : 'neg';
        return `<tr class="${sel}" data-slug="${row.slug}">
          <td class="num">${row.rank}</td>
          <td>
            <div class="proto-name">${row.name}<span class="tier-tag ${tierCls}">${row.tier === 'Watchlist' ? 'WL' : row.tier === 'Early ($5M-$50M)' ? 'Early' : 'Sub'}</span></div>
            <div class="subline">${row.slug}</div>
          </td>
          <td>
            <div>${row.category}</div>
            <div class="subline">${row.chains.slice(0, 2).join(', ')}${row.chains.length > 2 ? ` +${row.chains.length - 2}` : ''}</div>
          </td>
          <td class="num">
            <div>${fmtUsd(row.tvl_usd)}</div>
            <div class="subline ${c7Cls}">${fmtPct(row.change_7d)}</div>
          </td>
          <td class="num">
            <div><strong>${fmtUsd(row.implied_value_usd)}</strong></div>
            <div class="range-bar">${fmtUsd(row.value_low_usd)} – ${fmtUsd(row.value_high_usd)}</div>
          </td>
          <td class="num">
            <div>${Math.round(row.token_odds * 100)}%</div>
            <div class="subline">n=${row.odds_sample_n}</div>
          </td>
          <td class="num">
            <div>${fmtUsd(scaled.netHr)}/hr</div>
            <span class="verdict-pill v-${scaled.verdict}">${scaled.verdict}</span>
          </td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('tr').forEach((tr) => {
      tr.addEventListener('click', () => {
        state.selectedSlug = tr.getAttribute('data-slug');
        renderBoard();
      });
    });

    const active = filtered.find((x) => x.row.slug === state.selectedSlug);
    renderDetail(active ? active.row : null);
  }

  function wireControls() {
    document.getElementById('searchInput').addEventListener('input', (e) => {
      state.search = e.target.value;
      renderBoard();
    });
    document.getElementById('tierFilter').addEventListener('change', (e) => {
      state.tier = e.target.value;
      renderBoard();
    });
    document.getElementById('verdictFilter').addEventListener('change', (e) => {
      state.verdict = e.target.value;
      renderBoard();
    });
    document.getElementById('categoryFilter').addEventListener('change', (e) => {
      state.category = e.target.value;
      renderBoard();
    });
    document.getElementById('sortBy').addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderBoard();
    });
    document.getElementById('capitalSelect').addEventListener('change', (e) => {
      state.capital = Number(e.target.value) || 1000;
      renderBoard();
    });
  }

  renderHeaderAndIntegrity();
  populateCategories();
  wireControls();
  renderBoard();
})();
