// 位面特性：世界分配、六種效果、自動派遣
import test from "node:test";
import assert from "node:assert/strict";
import { CONFIG, INJURIES } from "../src/data/config.js";
import { DUNGEONS, getDungeon } from "../src/data/dungeons.js";
import { PLANE_TRAITS, WORLD_TRAITS, WORLD_GENRES } from "../src/data/planeTraits.js";
import { createNewGame, createSamsarite } from "../src/engine/core.js";
import { partyPower, roomPassRate, rewardMultiplier, deathRisk, startRun, stepRun, runRoomTotal, settleRuns } from "../src/engine/dungeon.js";
import { traitState, traitPassBonus, traitMemberFit, traitVictim, slowestOf, traitRewardMult, traitEnemyClashMult } from "../src/engine/planeTraits.js";
import { addHate } from "../src/engine/relations.js";
import { planAutoDispatch } from "../src/engine/dispatch.js";

const P = CONFIG.planeTraits;

function party(n, stats = {}, seed = 3) {
  const state = createNewGame(seed);
  state.samsarites = [];
  for (let i = 0; i < n; i++) {
    const s = createSamsarite(state, "C");
    s.tags = [];
    Object.assign(s.stats, { power: 100, hp: 100, speed: 10, luck: 15, sanity: 100 }, stats);
    state.samsarites.push(s);
  }
  return { state, team: state.samsarites };
}

test("世界分配：30 個世界都有類型和特性；每章 6 種各一個，尾王一律凶險", () => {
  assert.equal(Object.keys(WORLD_TRAITS).length, 30);
  assert.equal(Object.keys(WORLD_GENRES).length, 30);
  for (let ch = 1; ch <= 5; ch++) {
    const list = DUNGEONS.filter((d) => d.chapter === ch);
    assert.equal(new Set(list.map((d) => d.planeTrait)).size, 6, `第 ${ch} 章`);
    assert.equal(list.find((d) => d.boss).planeTrait, "peril");
  }
  for (const d of DUNGEONS) assert.ok(PLANE_TRAITS[d.planeTrait] && d.genre, d.id);
  assert.equal(DUNGEONS.find((d) => d.name === "猛鬼宿舍").genre, "靈異");
  assert.equal(DUNGEONS.find((d) => d.name === "血族古堡").genre, "靈異");
});

test("陰氣重：理智 70 以上的人戰力 +10%", () => {
  const d = getDungeon("silent_ark");
  const { team } = party(2);
  team[1].stats.sanity = P.yin.sanityAt - 1;
  const plain = partyPower(team);
  assert.ok(partyPower(team, d) > plain);
  team[0].stats.sanity = team[1].stats.sanity;
  assert.equal(partyPower(team, d), partyPower(team));
});

test("機關密布：看平均運氣，高 +5%、低 -5%、中間不變", () => {
  const d = getDungeon("ghost_village");
  const bonus = (luck) => {
    const { state, team } = party(2, { luck });
    return traitPassBonus(state, team, d);
  };
  assert.equal(bonus(P.trap.high[0]), P.trap.passBonus);
  assert.equal(bonus(P.trap.low[0]), 0);
  assert.equal(bonus(P.trap.low[0] - 1), -P.trap.passPenalty);
});

test("追逐戰：平均速度高 +5%；失敗時可能改打中最慢的人", () => {
  const d = getDungeon("ch1_02");
  const { state, team } = party(3, { speed: P.chase.high[0] });
  assert.equal(traitPassBonus(state, team, d), P.chase.passBonus);
  team[2].stats.speed = 1;
  assert.equal(slowestOf(team), team[2]);
  assert.equal(traitVictim(team, d, () => 0), team[2]);
  assert.equal(traitVictim(team, d, () => 0.99), null);
  assert.equal(traitVictim(team, getDungeon("ghost_village"), () => assert.fail("別的特性不該擲骰")), null);
  assert.deepEqual(traitMemberFit(state, team[2], team, d), { tone: "bad", stat: "speed", value: 1, slowest: true });
});

test("人心試煉：平均好感高 +8%；仇人內鬥機率加倍", () => {
  const d = getDungeon("ch1_04");
  const { state, team } = party(2);
  assert.equal(traitPassBonus(state, team, d), 0);
  for (const [a, b] of [team, [...team].reverse()]) {
    (state.relations ??= {});
    addHate(state, a, b, 100);
  }
  assert.equal(traitState(state, team, d).bad, true);
  assert.equal(traitEnemyClashMult(d), P.heart.enemyClashMult);
  assert.equal(traitEnemyClashMult(getDungeon("ghost_village")), 1);
});

test("消耗戰：平均生命高 +5%；這場新受傷的多休 1 天", () => {
  const d = getDungeon("ember_war");
  const { state, team } = party(2, { hp: P.grind.high[0] });
  assert.equal(traitPassBonus(state, team, d), P.grind.passBonus);
  // 實際跑一場打不過的：這場受傷的人，休養天數 = 基本值 + 1
  const weak = party(4, { power: 1 }, 5);
  const { run } = startRun(weak.state, d.id, weak.team.map((s) => s.id));
  delete run.rogueId;
  while (run.roomIndex < runRoomTotal(run) && weak.state.samsarites.length > 0) stepRun(weak.state, run);
  weak.state.tick += 1000;
  settleRuns(weak.state);
  const hurtOnes = weak.state.samsarites.filter((s) => s.injury > 0);
  assert.ok(hurtOnes.length > 0);
  for (const s of hurtOnes) assert.equal(s.restDaysLeft, INJURIES[s.injury].restDays + P.grind.extraRestDays);
});

test("凶險：尾王獎勵 +20%，帶傷時死亡風險變高", () => {
  const boss = getDungeon("ch1_boss");
  const calm = { ...boss, planeTrait: undefined };
  const { state, team } = party(2);
  team[0].injury = 1;
  assert.equal(traitRewardMult(boss), 1 + P.peril.rewardPct);
  assert.ok(Math.abs(rewardMultiplier(state, boss, team) / rewardMultiplier(state, calm, team) - (1 + P.peril.rewardPct)) < 1e-9);
  assert.ok(deathRisk(state, team, boss) > deathRisk(state, team, calm));
  assert.equal(traitState(state, team, boss).bad, true);
});

test("沒有特性的副本（強制任務等）：完全沒有影響", () => {
  const d = { ...getDungeon("ghost_village"), planeTrait: undefined };
  const { state, team } = party(2, { luck: 0 });
  assert.equal(traitPassBonus(state, team, d), 0);
  assert.equal(partyPower(team, d), partyPower(team));
  assert.equal(traitMemberFit(state, team[0], team, d), null);
  assert.ok(roomPassRate(state, team, d) > 0);
});

test("自動派遣：同樣打得穩時，挑吃得到特性好處的隊伍，不是只挑戰力最低的", () => {
  const { state, team } = party(5, { power: 3000, luck: 15, speed: 10, hp: 100, sanity: 60 });
  state.autoStrategy = "off";
  team[4].stats.luck = 500; // 運氣特別好、戰力也最高
  team[4].stats.power = 3200;
  const plan = planAutoDispatch(state);
  assert.ok(plan);
  assert.ok(traitState(state, plan.party, plan.dungeon).bad === false);
  assert.equal(plan.fit, (traitState(state, plan.party, plan.dungeon).good ? 1 : 0));
});
