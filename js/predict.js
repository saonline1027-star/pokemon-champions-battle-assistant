// 隊伍預測與選隊建議引擎
// 目標：看雙方各6隻，推測對方最可能派上場的4隻，並從我方6隻中推薦3隻應戰組合

function typeMultiplier(typeChart, moveType, defenderTypes) {
  let mult = 1;
  for (const t of defenderTypes) {
    const row = typeChart[moveType];
    if (row && row[t] !== undefined) mult *= row[t];
  }
  return mult;
}

// 用一隻寶可夢的種族值分佈粗略判斷角色定位（攻擊手/耐久/速攻等），用來評估牠會不會被優先派上場
function classifyRole(mon) {
  const { hp, atk, def, spa, spd, spe } = mon;
  const bulk = hp + def + spd;
  const offense = Math.max(atk, spa);
  const isFast = spe >= 100;
  const isBulky = bulk >= 300;
  const isOffensive = offense >= 110;
  if (isBulky && !isOffensive) return '耐久型';
  if (isOffensive && isFast) return '速攻型';
  if (isOffensive) return '重炮型';
  if (isFast) return '速度型';
  return '均衡型';
}

// 計算 attacker 對 defender 的最佳攻擊倍率（僅用屬性推算，忽略實際招式，因為預測階段通常不知道對方確切配招）
function bestOffenseMultiplier(typeChart, attackerTypes, defenderTypes) {
  let best = 0;
  for (const t of attackerTypes) {
    const m = typeMultiplier(typeChart, t, defenderTypes);
    if (m > best) best = m;
  }
  return best;
}

// 評估「我方一隻 vs 對方一隻」的單體對局分數：正值代表我方有利
function matchupScore(typeChart, mine, theirs) {
  const myOffense = bestOffenseMultiplier(typeChart, mine.types, theirs.types);
  const theirOffense = bestOffenseMultiplier(typeChart, theirs.types, mine.types);
  const speedEdge = mine.spe > theirs.spe ? 1 : (mine.spe < theirs.spe ? -1 : 0);
  const bulkRatio = (mine.hp + mine.def + mine.spd) / (theirs.hp + theirs.def + theirs.spd);

  let score = 0;
  score += (myOffense - theirOffense) * 2;   // 屬性相剋是主要權重
  score += speedEdge * 0.8;                  // 先攻優勢
  score += (bulkRatio - 1) * 0.5;            // 耐久對比
  return score;
}

// 預測對方6隻中最可能上場的4隻：依「對我方整隊的平均相剋優勢」與「自身角色泛用性」評分，取分數最高的4隻
function predictOpponentLead(typeChart, myTeam, theirTeam) {
  const scored = theirTeam.map(mon => {
    let sumAdv = 0;
    for (const mine of myTeam) {
      sumAdv += matchupScore(typeChart, mon, mine); // 從對方視角看，用負號表示對方優勢
    }
    const avgAdvAgainstMe = -sumAdv / myTeam.length; // 對方對我方的平均優勢
    const role = classifyRole(mon);
    const versatility = (role === '均衡型' || role === '耐久型') ? 0.5 : 0; // 泛用型較常被留在隊上
    return { mon, score: avgAdvAgainstMe + versatility, role };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 4);
}

// 從我方6隻中推薦3隻：目標是最大化對「預測對方會出的4隻」的整體相剋覆蓋
function recommendMyTeam(typeChart, myTeam, predictedOpponentLead) {
  const combos = [];
  for (let i = 0; i < myTeam.length; i++) {
    for (let j = i + 1; j < myTeam.length; j++) {
      for (let k = j + 1; k < myTeam.length; k++) {
        const trio = [myTeam[i], myTeam[j], myTeam[k]];
        let total = 0;
        for (const opp of predictedOpponentLead) {
          // 這個對手，我方三隻裡選最有利的一隻去對付它
          let best = -Infinity;
          for (const mine of trio) {
            const s = matchupScore(typeChart, mine, opp.mon);
            if (s > best) best = s;
          }
          total += best;
        }
        combos.push({ trio, score: total });
      }
    }
  }
  combos.sort((a, b) => b.score - a.score);
  return combos.slice(0, 3); // 回傳前三個候選組合，附分數供比較
}

if (typeof module !== 'undefined') {
  module.exports = { classifyRole, matchupScore, predictOpponentLead, recommendMyTeam, bestOffenseMultiplier };
}
