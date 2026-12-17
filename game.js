/* Infinite Layers: procedural, unbounded layer progression. */
(() => {
  'use strict';
  const SAVE_KEY = 'infinite-layers-save-v1';
  const PAGE_SIZE = 24;
  const OFFLINE_CAP = 8 * 60 * 60;
  const $ = id => document.getElementById(id);
  const fresh = () => ({
    version: 1, layer: 1, essenceLog: 0, shards: 0, upgrades: {}, buyables: {},
    completed: {}, activeChallenge: null, totalAscensions: 0, lastTick: Date.now()
  });
  let player = fresh();
  let selectedTab = 'upgrades';
  let page = 0;
  let toastTimer;
  let lastRender = 0;

  function cleanSave(raw) {
    const base = fresh();
    if (!raw || typeof raw !== 'object') return base;
    base.layer = Number.isSafeInteger(+raw.layer) && +raw.layer >= 1 ? +raw.layer : 1;
    base.essenceLog = Number.isFinite(+raw.essenceLog) ? Math.max(0, +raw.essenceLog) : 0;
    base.shards = Number.isFinite(+raw.shards) ? Math.max(0, +raw.shards) : 0;
    base.totalAscensions = Number.isFinite(+raw.totalAscensions) ? Math.max(0, +raw.totalAscensions) : 0;
    base.upgrades = raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : {};
    base.buyables = raw.buyables && typeof raw.buyables === 'object' ? raw.buyables : {};
    base.completed = raw.completed && typeof raw.completed === 'object' ? raw.completed : {};
    base.activeChallenge = raw.activeChallenge == null ? null : Math.max(1, Math.min(base.layer, Math.floor(+raw.activeChallenge || 1)));
    base.lastTick = Number.isFinite(+raw.lastTick) ? +raw.lastTick : Date.now();
    return base;
  }
  try { player = cleanSave(JSON.parse(localStorage.getItem(SAVE_KEY))); } catch (_) { player = fresh(); }

  const keyFor = (layer, index) => `${layer}:${index}`;
  const upgradeOwned = i => !!player.upgrades[keyFor(player.layer, i)];
  const buyableCount = i => Math.max(0, Math.floor(+player.buyables[keyFor(player.layer, i)] || 0));
  const challengeDone = i => !!player.completed[keyFor(player.layer, i)];
  const milestoneCount = () => Math.max(0, Math.min(player.layer, Math.floor(player.essenceLog / ascensionGoal() * player.layer + 1e-10)));
  function ascensionGoal() { return 8 + player.layer * 2.4 + Math.sqrt(player.layer) * 1.5; }
  function shardMultiplier() { return 1 + Math.log10(player.shards + 1) * 0.45; }
  function completedChallengeCount() { return Object.keys(player.completed).reduce((n, k) => n + (player.completed[k] ? 1 : 0), 0); }
  function productionRate() {
    const prefix = `${player.layer}:`;
    const upgradePower = Object.keys(player.upgrades).filter(k => k.startsWith(prefix) && player.upgrades[k]).length;
    const buyableBoost = Object.entries(player.buyables).reduce((sum, [key, value]) => key.startsWith(prefix) ? sum + Math.sqrt(Math.max(0, +value || 0)) : sum, 0);
    const layer = player.layer;
    const upgradesMult = Math.pow(1.42, upgradePower);
    const buyablesMult = 1 + buyableBoost * 0.075;
    const milestoneMult = 1 + milestoneCount() * 0.035;
    const challengeMult = 1 + completedChallengeCount() * 0.14;
    const handicap = player.activeChallenge ? challengeModifier(player.activeChallenge) : 1;
    return Math.min(1e100, (0.14 + layer * 0.025) * shardMultiplier() * upgradesMult * buyablesMult * milestoneMult * challengeMult * handicap);
  }
  function logSubtract(totalLog, costLog) {
    if (costLog >= totalLog) return 0;
    const gap = costLog - totalLog;
    if (gap < -16) return totalLog;
    return Math.max(0, totalLog + Math.log10(1 - Math.pow(10, gap)));
  }
  function formatNumber(value, digits = 2) {
    if (!Number.isFinite(value)) return '∞';
    if (value < 1000) return value.toLocaleString('en-US', { maximumFractionDigits: digits });
    const units = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
    const tier = Math.floor(Math.log10(value) / 3);
    if (tier < units.length) return `${(value / Math.pow(1000, tier)).toFixed(digits)}${units[tier]}`;
    return `e${formatNumber(Math.log10(value), 1)}`;
  }
  function formatEssence(log) {
    if (log < 3) return formatNumber(Math.pow(10, log), log < 1 ? 2 : 1);
    if (log < 6) return `${formatNumber(Math.pow(10, log), 2)}`;
    return `10<sup>${formatNumber(log, 2)}</sup>`;
  }
  function formatCost(log) { return log < 6 ? formatNumber(Math.pow(10, log), 1) : `10^${formatNumber(log, 2)}`; }
  function upgradeCost(i) { return 0.65 + player.layer * 0.12 + i * 0.42 + Math.pow(i, 1.14) * 0.18; }
  function buyableCost(i) { return 0.35 + player.layer * 0.08 + i * 0.30 + buyableCount(i) * (0.55 + i * 0.025); }
  function challengeGoal(i) { return 2.4 + player.layer * 1.25 + i * 0.36; }
  function challengeModifier(i) { return 0.72 - ((i - 1) % 4) * 0.045; }

  function save() {
    player.lastTick = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(player)); } catch (_) { /* private browsing may block storage */ }
    const status = document.querySelector('.save-status');
    if (status) status.title = `Saved at ${new Date().toLocaleTimeString()}`;
  }
  function showToast(message) {
    const el = $('toast'); el.textContent = message; el.classList.add('visible');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('visible'), 2500);
  }
  function makeCard({ type, index, title, description, cost, status, action, accent = '' }) {
    const card = document.createElement('article');
    card.className = `item-card ${accent} ${status === 'complete' ? 'is-complete' : ''} ${status === 'locked' ? 'is-locked' : ''}`;
    const badge = type === 'upgrade' ? 'UPGRADE' : type === 'buyable' ? 'REPEATABLE' : type === 'milestone' ? 'MILESTONE' : 'CHALLENGE';
    card.innerHTML = `<div class="card-top"><span class="card-badge">${badge} <i>·</i> ${String(index).padStart(2, '0')}</span><span class="card-state">${status === 'complete' ? '✓ DONE' : status === 'locked' ? 'LOCKED' : type === 'buyable' ? `OWNED ×${buyableCount(index)}` : ''}</span></div><h3>${title}</h3><p>${description}</p>${cost ? `<div class="card-cost"><span>${type === 'challenge' ? 'GOAL' : 'COST'}</span><b>${formatCost(cost)} essence</b></div>` : ''}${action ? `<button class="card-button" ${status === 'locked' || status === 'complete' ? 'disabled' : ''}>${action}</button>` : ''}`;
    const button = card.querySelector('button'); if (button) button.addEventListener('click', () => type === 'upgrade' ? buyUpgrade(index) : type === 'buyable' ? buyBuyable(index) : type === 'challenge' ? (player.activeChallenge === index ? abandonChallenge() : startChallenge(index)) : null);
    return card;
  }
  function getItem(index) {
    const layer = player.layer;
    if (selectedTab === 'upgrades') {
      const owned = upgradeOwned(index), cost = upgradeCost(index);
      return makeCard({ type: 'upgrade', index, title: catalogName(upgradeNames, index), description: `Raises your essence production by <b>42%</b>. These effects compound as your layer grows.`, cost, status: owned ? 'complete' : 'available', action: owned ? '' : 'Purchase upgrade', accent: 'upgrade-card' });
    }
    if (selectedTab === 'buyables') {
      const count = buyableCount(index), cost = buyableCost(index);
      return makeCard({ type: 'buyable', index, title: catalogName(buyableNames, index), description: `A repeatable engine component. Each purchase boosts production; effects scale gently with your total owned.`, cost, status: 'available', action: 'Buy one', accent: 'buyable-card' });
    }
    if (selectedTab === 'milestones') {
      const threshold = ascensionGoal() * index / layer;
      const earned = player.essenceLog >= threshold;
      return makeCard({ type: 'milestone', index, title: catalogName(milestoneNames, index), description: `Reach ${formatCost(threshold)} essence this layer. Every earned milestone improves production by 3.5%.`, cost: threshold, status: earned ? 'complete' : 'locked', accent: 'milestone-card' });
    }
    const done = challengeDone(index), goal = challengeGoal(index), active = player.activeChallenge === index;
    const blocked = !!player.activeChallenge && !active;
    const handicap = Math.round(challengeModifier(index) * 100);
    return makeCard({ type: 'challenge', index, title: catalogName(challengeNames, index), description: `Reach the goal with production limited to ${handicap}%. Completion grants a permanent +14% production bonus.`, cost: goal, status: done ? 'complete' : blocked ? 'locked' : 'available', action: done ? '' : active ? 'Abandon challenge' : blocked ? 'Another challenge active' : 'Enter challenge', accent: 'challenge-card' });
  }
  const upgradeNames = ['Resonant Core', 'Prism Array', 'Echo Chamber', 'Starlight Lens', 'Gravity Well', 'Quantum Loom', 'Nova Engine', 'Aether Coil'];
  const buyableNames = ['Spark Generator', 'Flux Capacitor', 'Orbiting Dynamo', 'Lumen Reactor', 'Phase Condenser', 'Void Turbine'];
  const milestoneNames = ['First Light', 'Steady Orbit', 'Bright Horizon', 'Deep Space', 'Eventide', 'Beyond the Veil'];
  const challengeNames = ['Quiet Universe', 'Fading Signal', 'Heavy Gravity', 'Fractured Time', 'The Long Night', 'Unstable Matter'];
  const catalogName = (catalog, index) => `${catalog[(index - 1) % catalog.length]}${index > catalog.length ? ` · ${formatNumber(index, 0)}` : ''}`;

  function renderItems() {
    const total = player.layer, pages = Math.ceil(total / PAGE_SIZE);
    page = Math.max(0, Math.min(page, pages - 1));
    const start = page * PAGE_SIZE + 1, end = Math.min(total, start + PAGE_SIZE - 1);
    const grid = $('item-grid'); grid.replaceChildren();
    for (let i = start; i <= end; i++) grid.appendChild(getItem(i));
    const controls = $('page-controls'); controls.replaceChildren();
    if (pages > 1) {
      const prev = document.createElement('button'); prev.className = 'page-button'; prev.textContent = '←'; prev.disabled = page === 0; prev.onclick = () => { page--; render(); };
      const label = document.createElement('span'); label.textContent = `${start}–${end} OF ${formatNumber(total, 0)}`;
      const next = document.createElement('button'); next.className = 'page-button'; next.textContent = '→'; next.disabled = page >= pages - 1; next.onclick = () => { page++; render(); };
      controls.append(prev, label, next);
    } else controls.textContent = `${String(total).padStart(2, '0')} ITEMS`;
  }
  function render() {
    const layer = player.layer, goal = ascensionGoal(), rate = productionRate(), milestones = milestoneCount();
    $('essence').innerHTML = formatEssence(player.essenceLog);
    $('production').textContent = `+${rate.toFixed(rate < 10 ? 2 : 1)} log / sec`;
    $('shards').textContent = formatNumber(player.shards, 0);
    $('shard-effect').textContent = `×${shardMultiplier().toFixed(2)} permanent production`;
    $('layer-number').textContent = formatNumber(layer, 0); $('orb-layer').textContent = String(layer).padStart(2, '0');
    $('layer-next').textContent = `Next: Layer ${formatNumber(layer + 1, 0)}`;
    $('progress-layer').textContent = formatNumber(layer, 0); $('progress-next').textContent = formatNumber(layer + 1, 0);
    const pct = Math.min(100, player.essenceLog / goal * 100);
    $('progress-fill').style.width = `${pct}%`; $('progress-label').textContent = `${pct.toFixed(1)}%`;
    $('goal-value').innerHTML = formatEssence(goal); $('milestone-progress').textContent = `${milestones} / ${formatNumber(layer, 0)} milestones`;
    $('ascend-next').textContent = formatNumber(layer + 1, 0);
    const reward = 1 + Math.floor(layer / 3); $('ascend-reward').textContent = `+${formatNumber(reward, 0)} ${reward === 1 ? 'shard' : 'shards'}`;
    const button = $('ascend-button'); button.disabled = player.essenceLog < goal || !!player.activeChallenge;
    $('ascend-description').textContent = player.activeChallenge ? 'Finish or abandon your active challenge first' : player.essenceLog < goal ? `Reach ${formatCost(goal)} essence to break through` : 'Your next reality is ready to unfold';
    const layerPrefix = `${layer}:`;
    const boughtUpgradeCount = Object.keys(player.upgrades).filter(k => k.startsWith(layerPrefix) && player.upgrades[k]).length;
    const boughtItems = Object.entries(player.buyables).filter(([k]) => k.startsWith(layerPrefix)).reduce((sum, [, value]) => sum + Math.max(0, +value || 0), 0);
    const doneCount = Object.keys(player.completed).filter(k => k.startsWith(layerPrefix) && player.completed[k]).length;
    $('upgrade-count').textContent = `${formatNumber(boughtUpgradeCount, 0)}/${formatNumber(layer, 0)}`;
    $('buyable-count').textContent = `${formatNumber(boughtItems, 0)} owned · ${formatNumber(layer,0)}`;
    $('milestone-count').textContent = `${formatNumber(milestones, 0)}/${formatNumber(layer, 0)}`;
    $('challenge-count').textContent = `${formatNumber(doneCount, 0)}/${formatNumber(layer, 0)}`;
    document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab.dataset.tab === selectedTab));
    const data = {
      upgrades: ['UPGRADES · LAYER ' + formatNumber(layer, 0), 'Upgrades', 'Permanent boosts for this layer. Purchase each of the layer’s upgrades once.'],
      buyables: ['BUYABLES · LAYER ' + formatNumber(layer, 0), 'Buyables', 'Repeatable machines convert essence into a faster climb. Each layer adds another unique slot.'],
      milestones: ['MILESTONES · LAYER ' + formatNumber(layer, 0), 'Milestones', 'Milestones unlock automatically as your essence approaches the ascension threshold.'],
      challenges: ['CHALLENGES · LAYER ' + formatNumber(layer, 0), 'Challenges', 'Take on a production handicap for a permanent bonus. Challenges are optional, but the rewards stack forever.']
    }[selectedTab];
    $('system-kicker').textContent = data[0]; $('system-title').innerHTML = `${data[1]} <span class="heading-count">${String(layer).padStart(2,'0')}</span>`; $('system-description').textContent = data[2];
    renderItems();
  }
  function buyUpgrade(i) {
    if (upgradeOwned(i) || player.essenceLog < upgradeCost(i)) return;
    player.essenceLog = logSubtract(player.essenceLog, upgradeCost(i)); player.upgrades[keyFor(player.layer, i)] = true;
    showToast(`${upgradeNames[(i - 1) % upgradeNames.length]} acquired`); save(); render();
  }
  function buyBuyable(i) {
    const cost = buyableCost(i); if (player.essenceLog < cost) return;
    player.essenceLog = logSubtract(player.essenceLog, cost); player.buyables[keyFor(player.layer, i)] = buyableCount(i) + 1;
    showToast(`${buyableNames[(i - 1) % buyableNames.length]} upgraded`); save(); render();
  }
  function startChallenge(i) {
    if (player.activeChallenge || challengeDone(i)) return;
    player.activeChallenge = i; player.essenceLog = 0;
    showToast(`Challenge ${String(i).padStart(2, '0')} started — production is restricted`); save(); render();
  }
  function abandonChallenge() {
    if (!player.activeChallenge) return;
    player.activeChallenge = null; player.essenceLog = 0;
    showToast('Challenge abandoned · run reset'); save(); render();
  }
  function finishChallenge(i) {
    player.completed[keyFor(player.layer, i)] = true; player.activeChallenge = null;
    showToast('Challenge complete · permanent production increased'); save(); render();
  }
  function ascend() {
    const goal = ascensionGoal(); if (player.essenceLog < goal || player.activeChallenge || player.layer >= Number.MAX_SAFE_INTEGER) return;
    const reward = 1 + Math.floor(player.layer / 3), oldLayer = player.layer;
    player.shards += reward; player.totalAscensions++;
    player.layer++;
    player.essenceLog = 0; player.upgrades = {}; player.buyables = {}; player.activeChallenge = null;
    selectedTab = 'upgrades'; page = 0;
    showToast(`Layer ${oldLayer} cleared · +${reward} ${reward === 1 ? 'shard' : 'shards'}`); save(); render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function tick() {
    const now = Date.now();
    let dt = Math.max(0, Math.min((now - (player.lastTick || now)) / 1000, OFFLINE_CAP));
    player.lastTick = now;
    if (dt > 0) player.essenceLog += productionRate() * dt;
    if (player.activeChallenge && player.essenceLog >= challengeGoal(player.activeChallenge)) finishChallenge(player.activeChallenge);
    if (now - lastRender > 180) { render(); lastRender = now; }
  }
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => { selectedTab = tab.dataset.tab; page = 0; render(); }));
  $('ascend-button').addEventListener('click', ascend);
  $('settings-toggle').addEventListener('click', () => { $('settings-modal').hidden = false; $('save-text').value = ''; });
  $('settings-close').addEventListener('click', () => $('settings-modal').hidden = true);
  $('settings-modal').addEventListener('click', e => { if (e.target === $('settings-modal')) $('settings-modal').hidden = true; });
  $('export-save').addEventListener('click', () => { save(); $('save-text').value = btoa(unescape(encodeURIComponent(JSON.stringify(player)))); $('save-text').select(); showToast('Save copied into the box'); });
  $('import-save').addEventListener('click', () => {
    try { const text = $('save-text').value.trim(); const decoded = JSON.parse(text.startsWith('{') ? text : decodeURIComponent(escape(atob(text))));
      if (!confirm('Import this save and replace your current progress?')) return;
      player = cleanSave(decoded); save(); render(); $('settings-modal').hidden = true; showToast('Save imported successfully');
    } catch (_) { showToast('That save code could not be read'); }
  });
  $('reset-save').addEventListener('click', () => { if (!confirm('Start over from Layer 1? This erases the save in this browser.')) return; player = fresh(); save(); render(); $('settings-modal').hidden = true; showToast('A new journey begins'); });
  // Credit offline production before the first UI update.
  const away = Math.max(0, Math.min((Date.now() - player.lastTick) / 1000, OFFLINE_CAP));
  if (away > 2) player.essenceLog += productionRate() * away;
  player.lastTick = Date.now();
  render();
  setInterval(tick, 100);
  setInterval(save, 5000);
  window.addEventListener('beforeunload', save);
})();
