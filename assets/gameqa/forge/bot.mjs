// 강화 게임 자동 플레이 봇. 화면 없이 규칙만 불러와 한 판을 끝까지 한다.
// 판단은 "평범한 플레이어" 수준으로 고정했다. 최적의 플레이가 아니다.
// g = 게임 규칙 함수 모음, build = success | crack | any(유물을 가리지 않음)

/** 같은 씨앗이면 같은 판이 나온다. 문제를 찾았을 때 그대로 재현하기 위해서다. */
export function seeded(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 지금 화면에서 사람이 누를 행동 하나를 고른다. 화면 봇과 계산 봇이 같은 판단을 쓴다. */
export function decide(g, s, build) {
  const wanted = (id) => {
    const b = g.relicDef(id).build;
    return build === "any" ? 1 : b === build ? 2 : b === "any" ? 1 : 0;
  };
  const best = (ids) => ids.reduce((bi, id, i) => (wanted(id) > wanted(ids[bi]) ? i : bi), 0);

  if (s.phase === "weapon") return ["weapon", "k5"];
  if (s.phase === "relic") return ["relic", best(s.relicChoices)];
  if (s.phase === "reward") {
    const full = s.startPicks === 0 && s.chanceDeck.length >= g.chanceMax(s);
    return full ? ["skip"] : ["card", 0];
  }
  if (s.phase === "map") {
    const hp = s.hp / g.maxHp(s);
    const score = { rest: hp < 0.5 ? 9 : 1, treasure: 6, hard: hp > 0.75 ? 7 : 0, fight: 4 };
    const list = g.choices(s);
    return ["node", list.reduce((a, b) => (score[b.kind] > score[a.kind] ? b : a)).id];
  }
  if (s.phase === "battle") return s.battle.over ? ["continue"] : ["fight"];
  if (s.phase === "forge") {
    if (g.canEvolve(s)) {
      const c = g.evoChoices(s);
      return ["evolve", (c.find((e) => e.build === build) ?? c[0]).id];
    }
    if (s.hp < g.maxHp(s) * 0.5 && s.gold >= 15) return ["item", "bandage"];
    const shop = s.shopRelics.findIndex((id) => wanted(id) > 0 && s.gold >= g.relicDef(id).price);
    if (shop >= 0) return ["buyRelic", shop];
    // 균열 빌드는 유물이 하나라도 있으면 일부러 실패를 쌓는다. 비싸지면 멈춘다
    if (build === "crack" && g.mainBuild(s) === "crack" && g.canRough(s) && g.roughCost(s) <= Math.max(20, s.gold * 0.35)) return ["rough"];
    const weapon = (s.tier || 0) * 10 + s.weaponLv;
    const order = weapon <= s.armorLv * 1.5 ? ["weapon", "armor"] : ["armor", "weapon"];
    for (const slot of order) if (g.canEnhance(s, slot)) return ["enhance", slot];
    return ["leave"];
  }
  return null; // won 또는 lost
}

/** 한 판을 끝까지 하고 기록을 돌려준다. */
export function playRun(g, build) {
  const s = g.createState();
  const r = { build, fails: 0, maxFails: 0, turns: 0, battles: 0, maxTurns: 0, forgeVisits: 0, idleVisits: 0, bosses: 0, stuck: false };
  let acted = false, lastTries = 0;
  for (let n = 0; n < 20000; n++) {
    const a = decide(g, s, build);
    if (!a) break;
    const [kind, v] = a;
    if (kind === "weapon") g.chooseWeapon(s, v);
    else if (kind === "relic") g.chooseRelic(s, v);
    else if (kind === "card") g.takeChance(s, v);
    else if (kind === "skip") g.takeChance(s, null);
    else if (kind === "node") g.chooseNode(s, v);
    else if (kind === "evolve") { g.evolve(s, v); acted = true; }
    else if (kind === "item") { g.buyItem(s, v); acted = true; }
    else if (kind === "buyRelic") { g.buyRelic(s, v); acted = true; }
    else if (kind === "rough") { g.roughHit(s); acted = true; }
    else if (kind === "enhance") {
      const ok = g.enhance(s, v);
      acted = true;
      r.fails = ok ? 0 : r.fails + 1;
      r.maxFails = Math.max(r.maxFails, r.fails);
    } else if (kind === "leave") {
      r.forgeVisits++;
      if (!acted) r.idleVisits++;
      acted = false;
      g.leaveForge(s);
    } else if (kind === "fight") {
      const b = s.battle;
      while (!b.over && b.round < 200) { g.autoUse(s, b); if (!b.over) g.step(s, b); }
      if (!b.over) { r.stuck = true; break; }
      r.battles++;
      r.turns += b.round;
      r.maxTurns = Math.max(r.maxTurns, b.round);
      if (b.enemy.boss && b.over === "win") r.bosses++;
    } else if (kind === "continue") {
      if (s.battle.over === "lose") { r.killer = s.battle.enemy.name; r.killedByBoss = !!s.battle.enemy.boss; }
      g.afterBattle(s);
    }
  }
  if (s.phase !== "won" && s.phase !== "lost") r.stuck = true;
  return Object.assign(r, { won: s.phase === "won", floor: s.floor + 1, stage: s.stage + 1, weapon: (s.tier || 0) * 10 + s.weaponLv, armor: s.armorLv, cracks: s.cracks, tries: s.stats.tries, success: s.stats.success, drops: s.stats.drops, bestHit: s.stats.bestHit, bestHitBy: s.stats.bestHitBy });
}
