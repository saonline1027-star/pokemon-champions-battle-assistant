// 主應用邏輯：載入資料、UI 綁定、串接 damage/predict/battle 模組
const TYPE_LIST = ['一般','火','水','草','電','冰','格鬥','毒','地面','飛行','超能力','蟲','岩石','幽靈','龍','惡','鋼','妖精']
  .sort((a, b) => b.length - a.length);

function splitTypes(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    const t = TYPE_LIST.find(t => s.startsWith(t, i));
    if (!t) { out.push(s.slice(i)); break; }
    out.push(t);
    i += t.length;
  }
  return out;
}

let DATA = { pokemon: [], moves: [], items: [], abilities: [], typeChart: {}, movepools: {} };
let pokemonByName = new Map();
let moveByName = new Map();
let moveById = new Map();

async function loadData() {
  const [pokemon, moves, items, abilities, typeChart, movepools] = await Promise.all([
    fetch('data/pokemon.json').then(r => r.json()),
    fetch('data/moves.json').then(r => r.json()),
    fetch('data/items.json').then(r => r.json()),
    fetch('data/abilities.json').then(r => r.json()),
    fetch('data/type-chart.json').then(r => r.json()),
    fetch('data/movepools.json').then(r => r.json()),
  ]);
  DATA.pokemon = pokemon.map(p => ({
    ...p,
    types: splitTypes(p.type),
    abilityList: p.ability.split('/'),
    hp: +p.hp, atk: +p.atk, def: +p.def, spa: +p.spa, spd: +p.spd, spe: +p.spe,
  }));
  DATA.moves = moves;
  DATA.items = items;
  DATA.abilities = abilities;
  DATA.typeChart = typeChart;
  DATA.movepools = movepools;
  DATA.pokemon.forEach(p => pokemonByName.set(p.name, p));
  DATA.moves.forEach(m => { moveByName.set(m.name, m); moveById.set(m.id, m); });
}

function movepoolFor(mon) {
  const ids = DATA.movepools[mon.id] || [];
  return ids.map(id => moveById.get(id)).filter(Boolean);
}

// ---- AP / 性格 分配器 ----
const STAT_KEYS = [
  { key: 'hp', label: 'HP', hasNature: false },
  { key: 'atk', label: '攻擊', hasNature: true },
  { key: 'def', label: '防禦', hasNature: true },
  { key: 'spa', label: '特攻', hasNature: true },
  { key: 'spd', label: '特防', hasNature: true },
  { key: 'spe', label: '速度', hasNature: true },
];
const AP_POOL_MAX = 66;
const AP_STAT_MAX = 32;

function makeApAllocator(container, mon, onChange) {
  const state = { ap: { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
                   nature: { atk: 1.0, def: 1.0, spa: 1.0, spd: 1.0, spe: 1.0 } };

  function computedStats() {
    const out = {};
    STAT_KEYS.forEach(({ key, hasNature }) => {
      out[key] = computeStat(mon[key], state.ap[key], hasNature ? state.nature[key] : null, key === 'hp');
    });
    return out;
  }

  function totalAp() {
    return Object.values(state.ap).reduce((a, b) => a + b, 0);
  }

  function render() {
    const total = totalAp();
    const rows = STAT_KEYS.map(({ key, label, hasNature }) => {
      const val = computeStat(mon[key], state.ap[key], hasNature ? state.nature[key] : null, key === 'hp');
      return `
        <div class="ap-row">
          <span class="stat-label">${label}</span>
          <input type="number" min="0" max="32" value="${state.ap[key]}" data-key="${key}" class="ap-input">
          ${hasNature ? `
            <select data-key="${key}" class="nature-select">
              <option value="0.9" ${state.nature[key]===0.9?'selected':''}>↓0.9</option>
              <option value="1.0" ${state.nature[key]===1.0?'selected':''}>1.0</option>
              <option value="1.1" ${state.nature[key]===1.1?'selected':''}>↑1.1</option>
            </select>` : '<span style="width:56px"></span>'}
          <span class="stat-value">${val}</span>
        </div>`;
    }).join('');
    container.innerHTML = `<div class="ap-allocator">
      <div class="ap-total ${total > AP_POOL_MAX ? 'over' : ''}">能力點數: ${total} / ${AP_POOL_MAX}</div>
      ${rows}
    </div>`;
    container.querySelectorAll('.ap-input').forEach(inp => {
      inp.addEventListener('input', () => {
        let v = Math.max(0, Math.min(AP_STAT_MAX, +inp.value || 0));
        state.ap[inp.dataset.key] = v;
        render();
        onChange(computedStats(), state);
      });
    });
    container.querySelectorAll('.nature-select').forEach(sel => {
      sel.addEventListener('change', () => {
        state.nature[sel.dataset.key] = +sel.value;
        render();
        onChange(computedStats(), state);
      });
    });
  }

  render();
  onChange(computedStats(), state);
  return { getStats: computedStats, getState: () => state };
}

// ---- Tabs ----
function setupTabs() {
  document.querySelectorAll('header button').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('header button').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('main section').forEach(s => s.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    });
  });
}

// ---- Generic autocomplete slot ----
function makeAutocompleteSlot(container, list, getLabel, onPick, placeholder) {
  container.innerHTML = `
    <input type="text" placeholder="${placeholder}">
    <div class="suggestions" style="display:none"></div>
    <div class="picked"></div>
  `;
  const input = container.querySelector('input');
  const suggest = container.querySelector('.suggestions');
  const picked = container.querySelector('.picked');
  let current = null;

  input.addEventListener('input', () => {
    const q = input.value.trim();
    if (!q) { suggest.style.display = 'none'; return; }
    const matches = list.filter(x => getLabel(x).includes(q)).slice(0, 15);
    suggest.innerHTML = matches.map((x, i) => `<div data-i="${i}">${getLabel(x)}</div>`).join('');
    suggest.style.display = matches.length ? 'block' : 'none';
    suggest.querySelectorAll('div').forEach((el, i) => {
      el.addEventListener('click', () => {
        current = matches[i];
        input.value = getLabel(current);
        suggest.style.display = 'none';
        onPick(current);
        renderPicked();
      });
    });
  });

  function renderPicked() {
    if (!current) { picked.innerHTML = ''; return; }
    if (current.types) {
      picked.innerHTML = `<span class="types">${current.types.map(t => `<span>${t}</span>`).join('')}</span> H${current.hp} A${current.atk} B${current.def} C${current.spa} D${current.spd} S${current.spe}`;
    } else if (current.power !== undefined) {
      picked.innerHTML = `${current.type} / ${current.category} / 威力${current.power || '-'} / 命中${current.accuracy || '-'}`;
    }
  }

  return { get: () => current, setValue: (mon) => { current = mon; input.value = mon ? getLabel(mon) : ''; renderPicked(); } };
}

// ---- Team predict tab ----
let myTeamSlots = [], theirTeamSlots = [];

function setupTeamGrids() {
  const myGrid = document.getElementById('myTeamGrid');
  const theirGrid = document.getElementById('theirTeamGrid');
  for (let i = 0; i < 6; i++) {
    const d1 = document.createElement('div'); d1.className = 'slot'; myGrid.appendChild(d1);
    myTeamSlots.push(makeAutocompleteSlot(d1, DATA.pokemon, p => p.name, () => {}, `我方 #${i+1}`));
    const d2 = document.createElement('div'); d2.className = 'slot'; theirGrid.appendChild(d2);
    theirTeamSlots.push(makeAutocompleteSlot(d2, DATA.pokemon, p => p.name, () => {}, `對方 #${i+1}`));
  }
}

function renderPredictResult(predictedLead, recommendedCombos) {
  const el = document.getElementById('predictResult');
  let html = '<h2>推測對方最可能派出（依相剋優勢＋泛用性評分）</h2>';
  predictedLead.forEach((p, i) => {
    html += `<div class="result-card"><h3>${i+1}. ${p.mon.name} <span class="pill">${p.role}</span></h3><div class="score">評分 ${p.score.toFixed(2)}</div></div>`;
  });
  html += '<h2>建議我方 6 選 3（前3組候選，分數越高越好）</h2>';
  recommendedCombos.forEach((c, i) => {
    html += `<div class="result-card ${i===0?'':'warn'}"><h3>方案 ${i+1}：${c.trio.map(t=>t.name).join('、')}</h3><div class="score">綜合評分 ${c.score.toFixed(2)}</div></div>`;
  });
  el.innerHTML = html;
}

function setupPredictButton() {
  document.getElementById('btnPredict').addEventListener('click', () => {
    const myTeam = myTeamSlots.map(s => s.get()).filter(Boolean);
    const theirTeam = theirTeamSlots.map(s => s.get()).filter(Boolean);
    if (myTeam.length < 1 || theirTeam.length < 1) {
      alert('請至少各選一隻寶可夢');
      return;
    }
    const predictedLead = predictOpponentLead(DATA.typeChart, myTeam, theirTeam);
    const recommendedCombos = recommendMyTeam(DATA.typeChart, myTeam, predictedLead);
    renderPredictResult(predictedLead, recommendedCombos);
  });
}

// ---- Battle tab ----
let myActive = null, oppActive = null;
let myCustomStats = null, oppCustomStats = null;
let selectedMoves = [];

function setupBattleTab() {
  const myApContainer = document.getElementById('myApAllocator');
  const oppApContainer = document.getElementById('oppApAllocator');

  const myActiveCtl = makeAutocompleteSlot(document.getElementById('myActiveSlot'), DATA.pokemon, p => p.name, (p) => {
    myActive = p;
    selectedMoves = [];
    renderMoveList();
    makeApAllocator(myApContainer, p, (stats) => { myCustomStats = stats; });
  }, '搜尋我方寶可夢...');

  const oppActiveCtl = makeAutocompleteSlot(document.getElementById('oppActiveSlot'), DATA.pokemon, p => p.name, (p) => {
    oppActive = p;
    makeApAllocator(oppApContainer, p, (stats) => { oppCustomStats = stats; });
  }, '搜尋對方寶可夢...');

  const moveInput = document.getElementById('moveInput');
  const moveSuggest = document.getElementById('moveSuggest');
  moveInput.addEventListener('input', () => {
    const q = moveInput.value.trim();
    if (!q) { moveSuggest.style.display = 'none'; return; }
    const pool = myActive ? movepoolFor(myActive) : DATA.moves;
    const matches = pool.filter(m => m.name.includes(q)).slice(0, 15);
    moveSuggest.innerHTML = matches.map((m, i) => `<div data-i="${i}">${m.name}（${m.type}/${m.category}/威力${m.power || '-'}）</div>`).join('');
    moveSuggest.style.display = matches.length ? 'block' : 'none';
    moveSuggest.querySelectorAll('div').forEach((el, i) => {
      el.addEventListener('click', () => {
        if (selectedMoves.length < 4 && !selectedMoves.find(m => m.name === matches[i].name)) {
          selectedMoves.push(matches[i]);
          renderMoveList();
        }
        moveInput.value = ''; moveSuggest.style.display = 'none';
      });
    });
  });

  function renderMoveList() {
    document.getElementById('moveList').innerHTML = selectedMoves.map((m, i) =>
      `<div class="move-row"><span>${m.name}（${m.type}/${m.category}）</span><span><button data-i="${i}" class="rm">移除</button></span></div>`
    ).join('');
    document.querySelectorAll('.rm').forEach(btn => btn.addEventListener('click', (e) => {
      selectedMoves.splice(+e.target.dataset.i, 1);
      renderMoveList();
    }));
  }

  document.getElementById('btnBattle').addEventListener('click', () => {
    if (!myActive || !oppActive || !selectedMoves.length) {
      alert('請選好雙方寶可夢與至少一個招式');
      return;
    }
    const myHpPct = +document.getElementById('myHpPct').value / 100;
    const oppHpPct = +document.getElementById('oppHpPct').value / 100;

    // 用 AP 分配器算出的實際數值（若使用者沒調整過，預設全 0 AP / 性格1.0）
    const mk = (p, custom) => ({
      atkStat: custom.atk, spaStat: custom.spa,
      defStat: custom.def, spdStat: custom.spd,
      speStat: custom.spe, hp: custom.hp,
      types: p.types,
    });
    const myMon = mk(myActive, myCustomStats);
    const oppMon = { ...mk(oppActive, oppCustomStats) };
    oppMon.currentHp = Math.max(1, Math.round(oppMon.hp * oppHpPct));
    myMon.currentHp = Math.max(1, Math.round(myMon.hp * myHpPct));

    // 粗估對方可能對我方造成的傷害比例：用對方屬性對我方屬性的最佳倍率 × 固定基準傷害比例估算
    const oppBestMult = bestOffenseMultiplier(DATA.typeChart, oppMon.types, myMon.types);
    oppMon.estIncomingDmgRatio = 0.3 * oppBestMult; // 粗略估計基準

    const result = recommendAction({
      myMon, moves: selectedMoves, oppMon, typeChart: DATA.typeChart, calcDamage,
      myTeamRemaining: myTeamSlots.map(s => s.get()).filter(p => p && p.name !== myActive.name),
    });

    renderBattleResult(result, oppMon);
  });
}

function renderBattleResult(result, oppMon) {
  const el = document.getElementById('battleResult');
  let html = `<h2>建議：${result.recommendation === 'switch' ? '換人！' : '出招攻擊'}</h2>`;
  if (result.recommendation === 'switch' && result.switchTarget) {
    html += `<div class="result-card danger"><h3>建議換上：${result.switchTarget.name}</h3><div class="score">目前這隻可能被一擊帶走，換人比較安全</div></div>`;
  }
  html += '<h2>各招式評估</h2>';
  result.allMoves.forEach(m => {
    if (m.nonDamaging) {
      html += `<div class="result-card"><h3>${m.move.name}</h3><div class="small">變化招式（未計算傷害）</div></div>`;
      return;
    }
    const cls = m.koChance >= 1 ? '' : (m.koChance > 0 ? 'warn' : 'danger');
    html += `<div class="result-card ${cls}">
      <h3>${m.move.name} <span class="dmg">${m.dmg.min}~${m.dmg.max} (${m.dmg.minPct}%~${m.dmg.maxPct}%)</span></h3>
      <div class="score">${m.koChance >= 1 ? '確定擊倒' : m.koChance > 0 ? '有機率擊倒' : '無法擊倒'}${m.dmg.effectiveness > 1 ? '・效果絕佳' : m.dmg.effectiveness < 1 && m.dmg.effectiveness > 0 ? '・效果不好' : m.dmg.effectiveness === 0 ? '・完全無效' : ''}</div>
    </div>`;
  });
  el.innerHTML = html;
}

// ---- Lookup tab ----
function setupLookupTab() {
  const sel = document.getElementById('lookupType');
  sel.innerHTML = TYPE_LIST.map(t => `<option>${t}</option>`).join('');
  function render() {
    const t = sel.value;
    const row = DATA.typeChart[t] || {};
    const groups = { '效果絕佳(2x)': [], '效果不好(0.5x)': [], '完全無效(0x)': [] };
    TYPE_LIST.forEach(def => {
      const m = row[def] !== undefined ? row[def] : 1;
      if (m === 2) groups['效果絕佳(2x)'].push(def);
      else if (m === 0.5) groups['效果不好(0.5x)'].push(def);
      else if (m === 0) groups['完全無效(0x)'].push(def);
    });
    document.getElementById('lookupResult').innerHTML = Object.entries(groups).map(([k, v]) =>
      `<div class="result-card"><h3>${k}</h3>${v.length ? v.map(x=>`<span class="pill">${x}</span>`).join('') : '<span class="small">無</span>'}</div>`
    ).join('');
  }
  sel.addEventListener('change', render);
  render();
}

(async function init() {
  setupTabs();
  await loadData();
  setupTeamGrids();
  setupPredictButton();
  setupBattleTab();
  setupLookupTab();
})();
