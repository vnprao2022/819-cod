/* Fixed current-match pairings; only the view selection is interactive. */
const KvK = (() => {
  const groups = [[307, 880], [819, 854], [216, 745], [399, 918]];
  const routes = [[1, 2], [0, 3]];
  const locale = { vi: 'vi-VN', en: 'en-US', ko: 'ko-KR' }[currentLang] || 'en-US';
  const copy = KVK_COPY[currentLang] || KVK_COPY.en;
  const tr = (key, values = {}) => copy[key].replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
  const n = (value, unit = '') => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value) + unit;
  const pct = (a, b) => n((a - b) / b * 100, '%');
  const metrics = [['power', 'power', 'B'], ['players', '≥40M', ''], ['over60', '≥60M', ''], ['over80', '≥80M', ''], ['p100', '>100M', ''], ['merit', 'merit', 'M'], ['kills', 'kills', 'M'], ['deaths', 'deaths', 'M'], ['healing', 'healing', 'B']];
  const columns = [['id', 'kingdom'], ['rank', 'rank'], ['power', 'POW (B)'], ['p40', '40–60M'], ['p60', '60–80M'], ['p80', '80–100M'], ['p100', '>100M'], ['players', '≥40M'], ['merit', 'merit'], ['kills', 'kills'], ['deaths', 'deaths'], ['healing', 'healing']];
  let rows = [], selected = 819, route = 0, sort = 'power', ascending = false;
  const byId = id => rows.find(r => r.id === Number(id));
  const teamName = team => tr(team);
  const sum = list => Object.fromEntries([...new Set([...metrics.map(([key]) => key), 'p40', 'p60', 'p80'])].map(key => [key, list.reduce((total, row) => total + row[key], 0)]));
  const groupStats = index => sum(groups[index].map(byId));
  const label = index => groups[index].map(id => `#${id}`).join(' + ');
  const metricLabel = key => key.includes('M') ? `${tr('players')} ${key}` : tr(key);
  const columnLabel = key => copy[key] || key;
  const legend = (left = tr('blue'), right = tr('red')) => `<div class="kvk-legend"><span class="blue-text">● ${left}</span><span class="red-text">◆ ${right}</span></div>`;
  const prose = (heading, text) => `<article class="kvk-analysis-card"><h4>${tr(heading)}</h4><p>${text}</p></article>`;

  document.documentElement.lang = currentLang;
  document.title = tr('titlePage');
  document.querySelector('.page-header').innerHTML = `<div class="kvk-eyebrow">${tr('eyebrow')}</div><h2>${tr('title')}</h2><p class="subtitle">${tr('subtitle')}</p>`;
  document.getElementById('sidebar').innerHTML = renderSidebar('kvk');
  document.getElementById('kvk-content').textContent = tr('loading');

  function comparison(a, b) {
    return metrics.map(([key, title, unit]) => {
      const total = a[key] + b[key], share = total ? a[key] / total * 100 : 50;
      const delta = a[key] - b[key];
      const difference = delta === 0 ? tr('equal') : tr('lead', { side: tr(delta > 0 ? 'left' : 'right'), delta: n(Math.abs(delta), unit), pct: Math.min(a[key], b[key]) > 0 ? ` (${n(Math.abs(delta) / Math.min(a[key], b[key]) * 100, '%')})` : '' });
      return `<div class="kvk-compare-row"><div class="kvk-compare-values"><strong class="blue-text">${n(a[key], unit)}</strong><span>${metricLabel(title)}</span><strong class="red-text">${n(b[key], unit)}</strong></div><div class="kvk-bar" aria-hidden="true"><span style="width:${share}%"></span></div><small>${difference}</small></div>`;
    }).join('');
  }

  function map() {
    const shapes = ['M80 65 L115 65 L145 85 L135 136 L86 157 L47 146 L24 121 L48 90 Z', 'M252 88 L282 93 L307 120 L288 176 L251 197 L218 165 L225 121 Z', 'M163 40 L205 23 L263 45 L252 88 L210 108 L160 92 L145 65 Z', 'M86 157 L135 153 L164 190 L209 200 L191 250 L174 265 L127 244 L72 250 L62 209 Z'];
    const positions = [[85, 104], [265, 129], [204, 52], [131, 204]];
    return `<svg viewBox="0 0 340 290" role="img" aria-label="${tr('mapLabel')}"><path d="M80 65 L115 32 L163 40 L205 23 L263 45 L282 93 L307 120 L288 176 L251 197 L229 250 L174 265 L127 244 L72 250 L35 207 L47 162 L24 121 Z" fill="#25382f" stroke="#59735b"/>${shapes.map((d, i) => `<g class="kvk-region ${i < 2 ? 'blue-region' : 'red-region'}" data-region="${i}"><path d="${d}"/><rect x="${positions[i][0] - 48}" y="${positions[i][1] - 13}" width="96" height="39" rx="5"/><text x="${positions[i][0]}" y="${positions[i][1] + 1}">${label(i)}</text><text x="${positions[i][0]}" y="${positions[i][1] + 17}">${n(groupStats(i).power, 'B')}</text></g>`).join('')}<path d="M145 85 L160 92 L210 108 L225 121 L218 165 L209 200 L164 190 L135 153 L135 136 Z" fill="#655126" stroke="#d6b866"/><text x="179" y="145" class="kvk-map-center">⚔</text><text x="179" y="164" class="kvk-map-caption">${tr('center')}</text></svg>`;
  }

  function render() {
    const blue = sum(rows.filter(r => r.team === 'blue')), red = sum(rows.filter(r => r.team === 'red'));
    const analysis = prose('power', tr('overviewText', { bp: n(blue.power, 'B'), rp: n(red.power, 'B'), gap: n((blue.power - red.power) * 1000, 'M'), pct: pct(blue.power, red.power) }))
      + prose('composition', tr('depthText', { bp: blue.players, rp: red.players, gap: blue.players - red.players, low: blue.p40 - red.p40, b60: blue.over60, r60: red.over60, b80: blue.over80, r80: red.over80 }))
      + prose('history', tr('historyText', { merit: pct(red.merit, blue.merit), kills: pct(red.kills, blue.kills), deaths: pct(blue.deaths, red.deaths), healing: pct(blue.healing, red.healing) }))
      + prose('focus', tr('focusText', { p100: byId(216).p100 }));
    document.getElementById('kvk-content').innerHTML = `
      <div class="kvk-summary">${['blue', 'red'].map(team => { const s = team === 'blue' ? blue : red; return `<article class="kvk-team ${team}-team"><div class="kvk-eyebrow">${tr(team === 'blue' ? 'allies' : 'enemies')}</div><h3>${teamName(team)}</h3><p>${rows.filter(r => r.team === team).sort((a, b) => a.id - b.id).map(r => `#${r.id}`).join(' · ')}</p><strong>${n(s.power, 'B')} <small>POW</small></strong><div>${n(s.players)} ${tr('players')} ≥40M <span>·</span> ${n(s.p100)} ${tr('players')} >100M</div></article>`; }).join('')}</div>
      <section class="kvk-panel"><h3>${tr('overview')}</h3><div class="kvk-analysis-grid">${analysis}</div><div class="kvk-verdict"><h4>${tr('conclusion')}</h4><p>${tr('conclusionText')}</p></div></section>
      <section class="kvk-panel"><div class="kvk-section-head"><div><h3>${tr('mapTitle')}</h3><p>${tr('mapHelp')}</p></div></div><div class="kvk-map-layout"><div id="kvk-map">${map()}</div><div class="kvk-pairs">${groups.map((g, i) => `<article class="kvk-pair ${i < 2 ? 'blue-team' : 'red-team'}"><button class="kvk-pair-title" data-region="${i}">${copy.regions[i]} · ${tr(i < 2 ? 'blueSide' : 'redSide')}<span>${n(groupStats(i).power, 'B')}</span></button><div class="kvk-fixed-pair">${label(i)}</div><p>${groupStats(i).players} ${tr('players')} ≥40M<br>${groupStats(i).p100} ${tr('players')} >100M</p></article>`).join('')}</div></div></section>
      <div class="kvk-two-col"><section class="kvk-panel"><h3>${tr('balance')}</h3>${legend()}${comparison(blue, red)}</section><section class="kvk-panel"><h3>${tr('distribution')}</h3><p class="kvk-note">${tr('distributionHelp')}</p>${legend()}${['p40', 'p60', 'p80', 'p100'].map((key, i) => { const max = Math.max(blue[key], red[key]); return `<div class="kvk-distribution"><h4>${['40–60M', '60–80M', '80–100M', '>100M'][i]}</h4>${['blue', 'red'].map(team => `<div class="kvk-distribution-row"><span class="${team}-text">${tr(team)}</span><div><i style="width:${(team === 'blue' ? blue : red)[key] / max * 100}%;background:${team === 'blue' ? '#549cdd' : '#ce6477'}"></i></div><strong>${(team === 'blue' ? blue : red)[key]}</strong></div>`).join('')}</div>`; }).join('')}</section></div>
      <section class="kvk-panel" id="matchup-panel"><h3>${tr('matchup')}</h3><div class="kvk-route-tabs" role="group" aria-label="${tr('matchup')}">${routes.map((_, i) => `<button class="btn btn-secondary" data-route="${i}">${tr(i ? 'west' : 'east')}</button>`).join('')}</div><div id="pair-analysis"></div></section>
      <section class="kvk-panel"><div class="kvk-section-head"><div><h3>${tr('stats')}</h3><p>${tr('statsHelp')}</p></div><button id="export-csv" class="btn btn-secondary">${tr('export')}</button></div><div class="kvk-filters"><label>${tr('search')}<input type="search" id="kingdom-search" placeholder="${tr('placeholder')}"></label><label>${tr('team')}<select id="team-filter"><option value="all">${tr('all')}</option><option value="blue">${tr('blueFilter')}</option><option value="red">${tr('redFilter')}</option></select></label><span id="row-count"></span></div><div class="table-wrapper"><table class="kvk-table"><caption>${tr('caption')}</caption><thead><tr>${columns.map(([key, title]) => `<th scope="col" data-sort="${key}"><button>${columnLabel(title)}${['merit', 'kills', 'deaths'].includes(key) ? ' (M)' : key === 'healing' ? ' (B)' : ''}<span class="sort-arrow"></span></button></th>`).join('')}</tr></thead><tbody id="kingdom-rows"></tbody></table></div><div id="kingdom-detail" class="kvk-detail" aria-live="polite"></div></section>
      <section class="kvk-panel"><h3>${tr('profiles')}</h3><p class="kvk-note">${tr('profilesHelp')}</p><div class="kvk-profile-grid">${[819, 854, 307, 880, 216, 745, 399, 918].map(id => { const r = byId(id); return `<details class="kvk-profile ${r.team}-team" ${id === 819 ? 'open' : ''}><summary><span class="${r.team}-text">#${id} · ${teamName(r.team)}</span><span>${n(r.power, 'B')}</span></summary><div>${profile(r)}</div></details>`; }).join('')}</div></section>`;
    document.querySelectorAll('[data-region]').forEach(el => el.onclick = () => {
      selectRoute([1, 2].includes(Number(el.dataset.region)) ? 0 : 1);
      document.getElementById('matchup-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    document.querySelectorAll('[data-route]').forEach(el => el.onclick = () => selectRoute(Number(el.dataset.route)));
    document.getElementById('kingdom-search').oninput = renderTable;
    document.getElementById('team-filter').onchange = renderTable;
    document.querySelectorAll('[data-sort]').forEach(el => el.querySelector('button').onclick = () => { ascending = sort === el.dataset.sort ? !ascending : ['id', 'rank'].includes(el.dataset.sort); sort = el.dataset.sort; renderTable(); });
    document.getElementById('export-csv').onclick = exportCSV;
    selectRoute(route); showDetail(selected); renderTable();
  }

  function profile(r) {
    return `<p>${tr('profilePower', { power: n(r.power, 'B'), players: n(r.players), p100: n(r.p100), share: n(r.p100 / r.players * 100, '%') })}</p><p>${tr('profileHistory', Object.fromEntries(['merit', 'kills', 'deaths', 'healing'].map(key => [key, n(r[key], key === 'healing' ? 'B' : 'M')])))}</p><p>${tr(`profile${r.id}`)}</p>`;
  }

  function selectRoute(index) {
    route = index;
    document.querySelectorAll('[data-route]').forEach(el => el.setAttribute('aria-pressed', String(Number(el.dataset.route) === route)));
    document.querySelectorAll('.kvk-pair-title').forEach(el => el.setAttribute('aria-pressed', String(routes[route].includes(Number(el.dataset.region)))));
    document.querySelectorAll('.kvk-region').forEach(el => el.setAttribute('data-active', String(routes[route].includes(Number(el.dataset.region)))));
    const [left, right] = routes[route], a = groupStats(left), b = groupStats(right);
    const current = route === 0 ? tr('eastText', { power: n(a.power, 'B'), b40: a.players, r40: b.players, b60: a.over60, r60: b.over60, b80: a.over80, r80: b.over80, b100: a.p100, r100: b.p100 }) : tr('westText', { bp: n(a.power, 'B'), rp: n(b.power, 'B'), p40: a.players - b.players, p60: a.over60 - b.over60, p100: a.p100 - b.p100 });
    const history = route === 0 ? tr('eastHistory', { merit: pct(b.merit, a.merit), healing: pct(a.healing, b.healing), deaths: pct(a.deaths, b.deaths) }) : tr('westHistory', { merit: pct(b.merit, a.merit), kills: pct(b.kills, a.kills), healing: pct(b.healing, a.healing) });
    document.getElementById('pair-analysis').innerHTML = `<h4 class="kvk-matchup-title"><span class="blue-text">${label(left)}</span> vs <span class="red-text">${label(right)}</span></h4><div class="kvk-two-col"><div>${legend(label(left), label(right))}${comparison(a, b)}</div><div class="kvk-route-analysis">${prose('current', current)}${prose('historical', history)}</div></div>`;
  }

  function filteredRows() {
    const search = document.getElementById('kingdom-search').value.replace('#', '').trim(), team = document.getElementById('team-filter').value;
    return rows.filter(r => String(r.id).includes(search) && (team === 'all' || r.team === team)).sort((a, b) => (a[sort] - b[sort]) * (ascending ? 1 : -1) || a.id - b.id);
  }

  function renderTable() {
    const visible = filteredRows();
    document.getElementById('row-count').textContent = `${visible.length} / 8 ${tr('kingdoms')}`;
    document.querySelectorAll('[data-sort]').forEach(el => { el.setAttribute('aria-sort', el.dataset.sort === sort ? (ascending ? 'ascending' : 'descending') : 'none'); el.querySelector('.sort-arrow').textContent = el.dataset.sort === sort ? (ascending ? ' ↑' : ' ↓') : ''; });
    document.getElementById('kingdom-rows').innerHTML = visible.length ? visible.map(r => `<tr class="${r.id === selected ? 'selected' : ''}"><td><button class="kvk-kingdom ${r.team}-text" data-id="${r.id}" aria-label="${tr('detail')} #${r.id}, ${teamName(r.team)}">${r.team === 'blue' ? '●' : '◆'} #${r.id}${r.id === 819 ? ' ★' : ''}</button></td>${columns.slice(1).map(([key]) => `<td class="number">${n(r[key])}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="12">${tr('empty')}</td></tr>`;
    document.querySelectorAll('[data-id]').forEach(el => el.onclick = () => { showDetail(Number(el.dataset.id)); renderTable(); });
  }

  function showDetail(id) {
    selected = id; const r = byId(id);
    document.getElementById('kingdom-detail').innerHTML = `<div><span class="${r.team}-text">${teamName(r.team)}</span><h4>${tr('kingdom')} #${r.id}${id === 819 ? ` · ${tr('own')}` : ''}</h4><p>${tr('rank')}: ${r.rank} · ${n(r.power, 'B')} POW</p></div><div class="kvk-detail-numbers"><span><strong>${r.over60}</strong>${metricLabel('≥60M')}</span><span><strong>${r.over80}</strong>${metricLabel('≥80M')}</span><span><strong>${n(r.p100 / r.players * 100, '%')}</strong>${tr('share')}</span><span><strong>${n(r.merit / (r.power * 1000) * 100, '%')}</strong>${tr('ratio')}</span></div><p class="kvk-note">${tr('ratioNote')}</p><p class="kvk-detail-analysis">${tr(`profile${id}`)}</p>`;
  }

  function exportCSV() {
    const keys = ['id', 'team', ...columns.slice(1).map(([key]) => key)];
    const headers = [tr('kingdom'), tr('team'), ...columns.slice(1).map(([key, title]) => `${columnLabel(title)}${['merit', 'kills', 'deaths'].includes(key) ? ' (M)' : key === 'healing' ? ' (B)' : ''}`)];
    const csv = [headers, ...filteredRows().map(r => keys.map(key => key === 'team' ? teamName(r[key]) : r[key]))].map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a'); link.href = url; link.download = `kvk-seed-b-${currentLang}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function init() {
    try {
      const response = await fetch('/data/kvk-current.json');
      if (!response.ok) throw new Error('Data request failed');
      const data = await response.json(); rows = data.kingdoms.map(r => ({ ...r, over60: r.p60 + r.p80 + r.p100, over80: r.p80 + r.p100 }));
      render();
    } catch (error) { console.error(error); document.getElementById('kvk-content').innerHTML = `<div class="alert alert-danger">${tr('error')}</div>`; }
  }
  return { init };
})();
KvK.init();
