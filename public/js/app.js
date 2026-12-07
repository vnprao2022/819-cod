/** Shared API client for local and Vercel Flask deployments. */

const STATIC_MODE = false;

const StaticData = {
  async json(path) {
    const response = await fetch(path, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load ${path}`);
    return response.json();
  },
  async datasets(serverId) {
    return this.json(`/data/datasets/${serverId}/index.json`);
  },
  async dataset(serverId, key) {
    return this.json(`/data/datasets/${serverId}/${key}.json`);
  },
  async custom(serverId) {
    return this.json(`/data/custom/${serverId}.json`).catch(() => ({}));
  },
  async settings(serverId) {
    const custom = await this.custom(serverId);
    return { migration_page_visible: false, honors_visible: true, migration_deadline: '', ...(custom.__settings__ || {}) };
  },
  async mergedDataset(serverId, key) {
    const [dataset, custom, datasets] = await Promise.all([this.dataset(serverId, key), this.custom(serverId), this.datasets(serverId)]);
    const latest = datasets[datasets.length - 1];
    const latestDataset = latest ? await this.dataset(serverId, latest.key) : dataset;
    const latestIds = new Set((latestDataset.players || []).map(p => String(p.role_id)));
    const players = (dataset.players || []).map(p => ({ ...p, ...(custom[String(p.role_id)] || {}), migrated: !latestIds.has(String(p.role_id)) }));
    if (latest && key === latest.key) {
      const included = new Set(players.map(p => String(p.role_id)));
      for (const older of [...datasets].slice(0, -1).reverse()) {
        const oldDataset = await this.dataset(serverId, older.key);
        for (const p of oldDataset.players || []) {
          const id = String(p.role_id);
          if (!included.has(id)) { included.add(id); players.push({ ...p, ...(custom[id] || {}), migrated: true }); }
        }
      }
    }
    return { ...dataset, players };
  },
  stats(players) {
    const values = field => players.map(p => Number(p[field]) || 0);
    const powers = values('power');
    const sorted = [...powers].sort((a, b) => b - a);
    const bucket = (min, max = Infinity) => powers.filter(p => p >= min && p < max).length;
    const eligible = players.filter(p => (Number(p.power) || 0) > 20e6);
    const t5 = eligible.filter(p => String(p.tier || '').trim().toUpperCase() === 'T5').length;
    const truthy = value => typeof value === 'string'
      ? ['1', 'true', 'yes', 'y', 'có', 'co'].includes(value.trim().toLowerCase())
      : Boolean(value);
    return {
      total_players: players.length, total_power: powers.reduce((a, b) => a + b, 0),
      red_artifact_count: players.filter(p => truthy(p.red_artifact)).length,
      tier_counts: { t4: eligible.length - t5, t5, eligible: eligible.length },
      top_300_power: sorted.slice(0, 300).reduce((a, b) => a + b, 0), pairing_power: players.filter(p => (Number(p.power) || 0) > 15e6).reduce((sum, p) => sum + (Number(p.power) || 0), 0),
      average_power: powers.length ? Math.round(powers.reduce((a, b) => a + b, 0) / powers.length) : 0, highest_power: Math.max(0, ...powers),
      total_deaths: values('deaths').reduce((a, b) => a + b, 0), total_merit: values('merit').reduce((a, b) => a + b, 0),
      total_healing: values('healing').reduce((a, b) => a + b, 0), total_gathering: values('gathering').reduce((a, b) => a + b, 0),
      power_buckets: { power_0_20: bucket(0, 20e6), power_20_40: bucket(20e6, 40e6), power_40_60: bucket(40e6, 60e6), power_60_80: bucket(60e6, 80e6), power_80_100: bucket(80e6, 100e6), power_over_100: bucket(100e6) },
    };
  },
  async get(path) {
    if (path === '/api/servers') return this.json('/data/servers.json');
    let match = path.match(/^\/api\/servers\/([^/]+)\/datasets$/);
    if (match) return this.datasets(match[1]);
    match = path.match(/^\/api\/servers\/([^/]+)\/dataset\/([^/]+)$/);
    if (match) return this.mergedDataset(match[1], match[2]);
    match = path.match(/^\/api\/servers\/([^/]+)\/dashboard\/([^/]+)$/);
    if (match) { const data = await this.mergedDataset(match[1], match[2]); return { server_id: match[1], date_from: data.date_from, date_to: data.date_to, stats: this.stats((data.players || []).filter(p => !p.migrated)) }; }
    match = path.match(/^\/api\/servers\/([^/]+)\/custom$/);
    if (match) return this.custom(match[1]);
    match = path.match(/^\/api\/servers\/([^/]+)\/settings$/);
    if (match) return this.settings(match[1]);
    match = path.match(/^\/api\/servers\/([^/]+)\/player\/([^?]+)(?:\?dataset=([^&]+))?$/);
    if (match) { const data = await this.mergedDataset(match[1], decodeURIComponent(match[3] || Store.getDataset())); const player = data.players.find(p => String(p.role_id) === decodeURIComponent(match[2])); if (player) return { ...player, _custom: (await this.custom(match[1]))[String(player.role_id)] || {} }; throw new Error('Player not found'); }
    throw new Error('This action is available only on localhost.');
  },
};

const API = {
  base: '',

  getAdminToken() {
    return sessionStorage.getItem('cod_admin_token') || '';
  },

  setAdminToken(token) {
    if (token) sessionStorage.setItem('cod_admin_token', token);
    else sessionStorage.removeItem('cod_admin_token');
  },

  authHeaders(extra = {}) {
    const token = this.getAdminToken();
    return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
  },

  async get(path) {
    if (STATIC_MODE) return StaticData.get(path);
    const res = await fetch(`${this.base}${path}`, {
      cache: 'no-store',
      headers: this.authHeaders(),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || res.statusText);
    }
    return res.json();
  },

  async put(path, data) {
    const res = await fetch(`${this.base}${path}`, {
      method: 'PUT',
      headers: this.authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || res.statusText);
    }
    return res.json();
  },

  async delete(path) {
    const res = await fetch(`${this.base}${path}`, { method: 'DELETE', headers: this.authHeaders() });
    const data = await res.json().catch(() => ({ error: res.statusText }));
    if (!res.ok) throw new Error(data.error || res.statusText);
    return data;
  },

  async post(path, data) {
    const res = await fetch(`${this.base}${path}`, {
      method: 'POST',
      headers: this.authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(data),
    });
    const json = await res.json().catch(() => ({ error: res.statusText }));
    if (!res.ok) throw new Error(json.error || res.statusText);
    return json;
  },

  async upload(path, formData) {
    const res = await fetch(`${this.base}${path}`, {
      method: 'POST',
      headers: this.authHeaders(),
      body: formData,
    });
    const data = await res.json().catch(() => ({
      error: res.status === 413 ? 'Excel file is too large. Vercel accepts files up to 4 MB for this importer.' : res.statusText,
    }));
    if (!res.ok) throw new Error(data.error || res.statusText);
    return data;
  },

  async login(username, password) {
    const data = await this.post('/api/admin/login', { username, password });
    this.setAdminToken(data.token);
    return data;
  },

  async logout() {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: this.authHeaders(),
      });
    } catch (_) { /* ignore */ }
    this.setAdminToken('');
  },

  async checkAdmin() {
    const token = this.getAdminToken();
    if (!token) return false;
    try {
      const res = await fetch('/api/admin/check', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { this.setAdminToken(''); return false; }
      return true;
    } catch {
      return false;
    }
  },
};

const Store = {
  getServer() { return '819'; },
  setServer() { localStorage.setItem('cod_server', '819'); },
  getDataset() { return localStorage.getItem('cod_dataset') || ''; },
  setDataset(key) { localStorage.setItem('cod_dataset', key); },
  getColumns() {
    try { return JSON.parse(localStorage.getItem('cod_columns_v3') || 'null'); }
    catch { return null; }
  },
  setColumns(cols) { localStorage.setItem('cod_columns_v3', JSON.stringify(cols)); },
  getExcludeFarms() { return localStorage.getItem('cod_exclude_farms') === 'true'; },
  setExcludeFarms(value) { localStorage.setItem('cod_exclude_farms', String(Boolean(value))); },
};

function formatNumber(n) {
  if (n == null || n === '') return '-';
  n = Number(n);
  if (isNaN(n)) return n;
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return n.toLocaleString();
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;',
  }[char]));
}

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function formatDateRange(from, to) {
  return `${formatDate(from)} → ${formatDate(to)}`;
}

const DEFAULT_COLUMNS = [
  'rank', 'role_id', 'name', 'power', 'merit',
  'deco', 'red_artifact', 'main', 'tier',
];

const RANKING_COLUMNS = [
  'rank', 'role_id', 'name', 'power', 'highest_power',
  'deaths', 'deaths_t4', 'deaths_t5',
  'severely_wounded', 'severely_wounded_t4', 'severely_wounded_t5',
  'merit', 'enemy_merit', 'merit_infantry', 'merit_cavalry',
  'merit_archer', 'merit_mage', 'merit_other', 'gathering',
  'healing', 'healing_t4', 'healing_t5', 'alliance_donation',
  'build_time', 'destroy_time', 'resource_aid', 'behemoth_wins',
  'alliance_help', 'mp_ratio', 'deco', 'red_artifact', 'main',
  'tier', 'team', 'status', 'note',
];

const NUMERIC_FIELDS = new Set([
  'rank', 'power', 'highest_power', 'deaths', 'deaths_t4', 'deaths_t5',
  'severely_wounded', 'severely_wounded_t4', 'severely_wounded_t5',
  'merit', 'enemy_merit', 'gathering',
  'healing', 'healing_t4', 'healing_t5', 'alliance_donation', 'build_time', 'destroy_time',
  'resource_aid', 'behemoth_wins', 'alliance_help', 'mp_ratio',
  'merit_infantry', 'merit_cavalry', 'merit_archer', 'merit_mage', 'merit_other',
]);

const CUSTOM_FIELDS = ['deco', 'red_artifact', 'main', 'tier', 'note'];

function enrichPlayer(p) {
  return {
    ...p,
    status: getPlayerStatus(p),
    mp_ratio: calcMP(p.merit, p.power),
  };
}

const PLAYER_STATUSES = ['active', 'migrated', 'quit', 'rest_ticket'];

function getPlayerStatus(player) {
  // A player restored from the durable migrated store can still have an old
  // custom status such as "active". The dataset presence flag is authoritative
  // for automatic migration, so it must take precedence over custom status.
  if (player.migrated === true || String(player.migrated).toLowerCase() === 'true') return 'migrated';
  const status = String(player.status || '').trim().toLowerCase();
  if (PLAYER_STATUSES.includes(status)) return status;
  return player.migrated ? 'migrated' : 'active';
}

function getPlayerStatusLabel(playerOrStatus) {
  const status = typeof playerOrStatus === 'string'
    ? getPlayerStatus({ status: playerOrStatus })
    : getPlayerStatus(playerOrStatus);
  return t(`${status}_players`);
}

const ICON_POSITIONS = ['0%', '25%', '50%', '75%', '100%'];
const FOUR_ICON_POSITIONS = ['0%', '33.333%', '66.667%', '100%'];

function renderIcon(sprite, index, className = '') {
  const positions = sprite === 'rank-support' ? FOUR_ICON_POSITIONS : ICON_POSITIONS;
  const position = positions[index] || positions[0];
  return `<span class="sprite-icon ${sprite}-sprite ${className}" style="--icon-pos:${position}" aria-hidden="true"></span>`;
}

function renderTierIcon(value, className = '') {
  return renderIcon('rank-support', String(value || '').trim().toUpperCase() === 'T5' ? 1 : 0, className);
}

function renderFieldIcon(field, className = '') {
  const icons = {
    rank: ['nav', 1], power: ['stat', 0], highest_power: ['stat', 0],
    deaths: ['stat', 2], deaths_t4: ['stat', 2], deaths_t5: ['stat', 2],
    severely_wounded: ['stat', 2], severely_wounded_t4: ['stat', 2], severely_wounded_t5: ['stat', 2],
    merit: ['stat', 1], enemy_merit: ['stat', 1], mp_ratio: ['stat', 1],
    gathering: ['stat', 4], healing: ['rank-support', 2], healing_t4: ['rank-support', 2], healing_t5: ['rank-support', 2], alliance_donation: ['alliance', 0],
    build_time: ['alliance', 1], destroy_time: ['alliance', 2], resource_aid: ['alliance', 3],
    behemoth_wins: ['stat', 2], alliance_help: ['alliance', 4],
    merit_infantry: ['troop', 0], merit_cavalry: ['troop', 1],
    merit_archer: ['troop', 2], merit_mage: ['troop', 3], merit_other: ['troop', 4],
    deco: ['nav', 1], red_artifact: ['rank-support', 3], main: ['nav', 2],
    tier: ['rank-support', 0], note: ['nav', 4],
  };
  const [sprite, index] = icons[field] || ['nav', 0];
  return renderIcon(sprite, index, className);
}

function renderSidebar(activePage, settings = {}) {
  const server = Store.getServer();
  const pages = [
    { href: '/', icon: 0, label: t('nav_dashboard'), id: 'dashboard' },
    { href: '/players.html', icon: 1, label: t('nav_rankings'), id: 'players' },
    { href: '/player.html', icon: 2, label: t('nav_player'), id: 'player' },
    { href: '/rewards.html', icon: 3, label: t('nav_rewards'), id: 'rewards' },
    { href: '/kvk.html', icon: 0, label: t('nav_kvk'), id: 'kvk' },
    ...(settings.migration_page_visible ? [{ href: '/migration.html', icon: 4, label: t('nav_migration'), id: 'migration' }] : []),
    { href: '/settings.html', icon: 4, label: t('nav_settings'), id: 'settings' },
  ];

  return `
    <button class="mobile-toggle" aria-label="Open navigation" onclick="document.querySelector('.sidebar').classList.toggle('open')"><span></span><span></span><span></span></button>
    <aside class="sidebar">
      <div class="sidebar-logo">
        <h1>${t('app_title')}</h1>
        ${server ? `<span class="server-badge">SERVER ${server}</span>` : ''}
      </div>
      <nav class="sidebar-nav">
        ${pages.map(p => `
          <a href="${p.href}" class="${p.id === activePage ? 'active' : ''}">
            <span class="icon-frame">${renderIcon('nav', p.icon)}</span><span>${p.label}</span>
          </a>
        `).join('')}
      </nav>
      <div class="sidebar-footer">
        ${renderLanguageSelector()}
      </div>
    </aside>
  `;
}

async function initSidebar(activePage) {
  let settings = {};
  try { settings = await API.get(`/api/servers/${Store.getServer()}/settings`); }
  catch (_) { /* Keep the core navigation available. */ }
  document.getElementById('sidebar').innerHTML = renderSidebar(activePage, settings);
}

async function initServerSelector(containerId, onChange) {
  const container = document.getElementById(containerId);
  if (!container) return;
  Store.setServer('819');
  container.innerHTML = '';
}

async function initDatasetSelector(containerId, serverId, onChange) {
  const container = document.getElementById(containerId);
  if (!container || !serverId) {
    if (container) container.innerHTML = '';
    return;
  }

  const datasets = await API.get(`/api/servers/${serverId}/datasets`);
  const stored = Store.getDataset();
  const current = datasets.some(dataset => dataset.key === stored)
    ? stored
    : (datasets.length ? datasets[datasets.length - 1].key : '');

  container.innerHTML = `
    <div class="control-group">
      <label>${t('dataset')}</label>
      <select id="dataset-select">
        ${datasets.map(d => `
          <option value="${d.key}" ${d.key === current ? 'selected' : ''}>
            ${formatDateRange(d.date_from, d.date_to)} (${d.player_count})
          </option>
        `).join('')}
      </select>
    </div>
  `;

  if (current) Store.setDataset(current);

  document.getElementById('dataset-select').addEventListener('change', (e) => {
    Store.setDataset(e.target.value);
    if (onChange) onChange(e.target.value);
  });

  return current;
}

function showLoading(el) {
  el.innerHTML = `<div class="loading"><div class="spinner"></div>${t('loading')}</div>`;
}

function showError(el, msg) {
  el.innerHTML = `<div class="alert alert-danger">${msg}</div>`;
}

function showEmpty(el, msg) {
  el.innerHTML = `<div class="empty-state"><div class="empty-icon-frame">${renderIcon('nav', 0)}</div><p>${msg || t('no_data')}</p></div>`;
}

async function saveCustomData(serverId, roleId, fields) {
  return API.put(`/api/servers/${serverId}/custom/${roleId}`, fields);
}

function renderCustomCell(col, player) {
  const val = player[col];
  if (col === 'tier') return renderTier(val);
  if (col === 'red_artifact') {
    const yes = val === true || val === 'true' || val === 1;
    return `<span class="badge ${yes ? 'badge-yes' : 'badge-no'}">${yes ? t('yes') : t('no')}</span>`;
  }
  if (col === 'main') return getMainLabel(val);
  return val || '-';
}

function renderTier(value) {
  if (value === 'T4') return '<span class="badge tier-t4">T4</span>';
  if (value === 'T5') return '<span class="badge tier-t5">T5</span>';
  return '<span class="tier-none">-</span>';
}
