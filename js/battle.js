// 對戰中選招/切換建議引擎
// 輸入：我方場上寶可夢(含可用招式)、對方場上寶可夢、雙方剩餘隊伍，輸出：建議出招或替換

function evaluateMoveAgainstTarget({ myMon, move, oppMon, typeChart, calcDamage, computeStat }) {
  const attacker = {
    atkStat: myMon.atkStat, spaStat: myMon.spaStat,
    types: myMon.types, ability: myMon.ability,
    burned: myMon.burned, helping: myMon.helping,
  };
  const defender = {
    defStat: oppMon.defStat, spdStat: oppMon.spdStat,
    types: oppMon.types, hp: oppMon.hp,
  };
  const dmg = calcDamage({ attacker, defender, move, typeChart, isCrit: false });
  if (dmg.nonDamaging) return { move, nonDamaging: true, score: 0.1 };

  const koChance = dmg.min >= oppMon.currentHp ? 1 : (dmg.max >= oppMon.currentHp ? 0.5 : 0);
  const avgDmg = (dmg.min + dmg.max) / 2;
  const dmgRatio = avgDmg / oppMon.currentHp;

  let score = dmgRatio + koChance * 2;
  if (dmg.effectiveness === 0) score = -1; // 完全無效
  return { move, dmg, koChance, dmgRatio, score };
}

// 判斷先攻方（忽略特殊優先度招式，只比速度；若外部有標示招式優先度可自行擴充）
function determineFirstMover(myMon, oppMon, myMove, oppMove) {
  const myPriority = (myMove && myMove.priority) || 0;
  const oppPriority = (oppMove && oppMove.priority) || 0;
  if (myPriority !== oppPriority) return myPriority > oppPriority ? 'me' : 'opponent';
  if (myMon.speStat === oppMon.speStat) return 'speedTie';
  return myMon.speStat > oppMon.speStat ? 'me' : 'opponent';
}

// 綜合建議：每個可用招式評分 + 是否該換人
function recommendAction({ myMon, moves, oppMon, typeChart, calcDamage, myTeamRemaining }) {
  const moveEvals = moves.map(move => evaluateMoveAgainstTarget({ myMon, move, oppMon, typeChart, calcDamage }));
  moveEvals.sort((a, b) => b.score - a.score);
  const bestMove = moveEvals[0];

  // 我方是否即將被對手一擊帶走（用對手最強一招粗估，需外部提供 oppMon.bestMoveAgainstMe）
  const incomingDanger = oppMon.estIncomingDmgRatio || 0; // 0~1+，外部先算好對我方目前HP比例造成的傷害比例

  const shouldSwitch = incomingDanger >= 1 && bestMove.koChance < 1;
  let switchTarget = null;
  if (shouldSwitch && myTeamRemaining && myTeamRemaining.length) {
    // 選對戰局最有利的替補（用屬性相剋＋耐久粗估）
    const { matchupScore } = (typeof require !== 'undefined') ? require('./predict.js') : window.PredictModule;
    let best = null, bestScore = -Infinity;
    for (const cand of myTeamRemaining) {
      const s = matchupScore(typeChart, cand, oppMon);
      if (s > bestScore) { bestScore = s; best = cand; }
    }
    switchTarget = best;
  }

  return {
    recommendation: shouldSwitch ? 'switch' : 'attack',
    bestMove,
    allMoves: moveEvals,
    switchTarget,
    incomingDanger,
  };
}

if (typeof module !== 'undefined') {
  module.exports = { evaluateMoveAgainstTarget, determineFirstMover, recommendAction };
}
