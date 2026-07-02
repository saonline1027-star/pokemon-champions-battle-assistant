// 傷害計算引擎
// 公式已用 gamewith.ai 官方工具實測反推驗證（皮卡丘 vs 卡比獸 十萬伏特：算出45~54，官方顯示45~54，完全吻合）
// 固定 Level=50（等級不可調整，這款手遊沒有等級系統，用50是反推出的隱含常數）

const LEVEL_CONST = Math.floor((2 * 50) / 5 + 2); // 22

function computeStat(base, ap, nature, isHP) {
  ap = Math.min(32, Math.max(0, ap || 0));
  if (isHP) return base + 75 + ap;
  return Math.floor((base + 20 + ap) * nature);
}

function typeMultiplier(typeChart, moveType, defenderTypes) {
  let mult = 1;
  for (const t of defenderTypes) {
    const row = typeChart[moveType];
    if (row && row[t] !== undefined) mult *= row[t];
  }
  return mult;
}

// attacker: { atkStat, spaStat, types: [..], ability, item, burned, helping }
// defender: { defStat, spdStat, types: [..], ability, item, hp }
// move: { power, type, category } category: '物理'|'特殊'
function calcDamage({ attacker, defender, move, typeChart, weather, isCrit }) {
  if (move.category === '變化' || !move.power || isNaN(Number(move.power))) {
    return { nonDamaging: true };
  }
  const power = Number(move.power);
  const isPhysical = move.category === '物理';
  const A = isPhysical ? attacker.atkStat : attacker.spaStat;
  const D = isPhysical ? defender.defStat : defender.spdStat;

  let base = Math.floor(Math.floor(LEVEL_CONST * power * A / D) / 50) + 2;

  // STAB (屬性一致): 1.5倍，適應力特性2倍
  const stab = attacker.types.includes(move.type) ? (attacker.ability === '適應力' ? 2 : 1.5) : 1;
  base = Math.floor(base * stab);

  // 屬性相剋
  const eff = typeMultiplier(typeChart, move.type, defender.types);
  base = Math.floor(base * eff);

  // 灼傷：物理招式傷害減半（有蓄熱等特性例外，先不特別處理）
  if (attacker.burned && isPhysical) base = Math.floor(base * 0.5);
  // 幫助：×1.5
  if (attacker.helping) base = Math.floor(base * 1.5);

  if (isCrit) base = Math.floor(base * 1.5);

  const min = Math.floor(base * 0.85);
  const max = base;

  return {
    nonDamaging: false,
    min, max,
    minPct: defender.hp ? +(100 * min / defender.hp).toFixed(1) : null,
    maxPct: defender.hp ? +(100 * max / defender.hp).toFixed(1) : null,
    effectiveness: eff,
    stab: stab > 1,
  };
}

if (typeof module !== 'undefined') module.exports = { calcDamage, computeStat, typeMultiplier, LEVEL_CONST };
