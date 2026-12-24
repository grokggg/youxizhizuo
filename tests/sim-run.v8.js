/**
 * 对局模拟：抽取 v7 状态机，按三种玩家策略跑完整 120m，量化用时/摔倒/救回/节奏。
 * 运行：node tests/sim-run.js
 */
const fs = require("fs");
const path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "granny-climb-v8.html"), "utf8");
const grab = re => { const m = html.match(re); if (!m) throw new Error("缺 " + re); return m[0]; };
const Fsrc = grab(/const F = \{[\s\S]*?\};/);
const TERsrc = grab(/const TERRAIN_SEGMENTS = \[[\s\S]*?\];/);
const SMsrc = grab(/class StabilityManager \{[\s\S]*?\n\}/);
const store = {};
global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
const sandbox = {};
eval("const FEATURE_HOOKS={onStabilityChanged:[],onStateChanged:[]};\n" + Fsrc + "\n" + TERsrc + "\n" + SMsrc +
  "\nsandbox.SM=StabilityManager;sandbox.F=F;sandbox.TERRAIN=TERRAIN_SEGMENTS;");
const SM = sandbox.SM, F = sandbox.F;

const WALK = F.WALK_SPEED, FAST = F.FAST_SPEED, CANE_K = 0.35;

function run(strategy) {
  const sm = new SM();
  let z = 0, t = 0, vel = 0;
  const dt = 1 / 60;
  const log = { strategy, time: 0, falls: 0, saves: 0, reached: false, minStab: 100, caneTime: 0, fastTime: 0 };
  for (let i = 0; i < 300 * 60; i++) {
    const s = strategy(sm, z);
    const moving = !sm.locked && !s.cane;
    let cap = s.fast ? FAST : WALK;
    if (s.cane) cap = WALK * CANE_K;
    if (sm.raiseTimer > 0) cap = 0; // 举拐定身
    vel += (cap - vel) * Math.min(1, dt * 6.5);
    if (sm.locked) vel = 0;
    z = Math.max(0, Math.min(F.TOTAL, z + vel * dt));
    t += dt;
    sm.updateTerrain(z);
    sm.simulate(dt, moving, s.fast, s.cane);
    if (s.cane) {
      sm.struggleTimer >= 0 && sm.rescueTap();
      log.caneTime += dt;
    }
    if (s.fast) log.fastTime += dt;
    log.minStab = Math.min(log.minStab, sm.stability);
    if (sm.fallFinished) { /* 起身 */ }
    if (z >= F.TOTAL) { log.reached = true; break; }
  }
  log.time = +t.toFixed(1);
  log.falls = sm.falls; log.saves = sm.saves;
  log.minStab = Math.round(log.minStab);
  log.caneTime = +log.caneTime.toFixed(1);
  log.fastTime = +log.fastTime.toFixed(1);
  return log;
}

// 1. 鲁莽快走：全程加速，绝不杵拐
const reckless = run(() => ({ fast: true, cane: false }));
// 2. 保守慢走：全程慢走，不主动加速
const conservative = run(() => ({ fast: false, cane: false }));
// 3. 平衡玩家：快走推进，低于 55 松加速，低于 32 杵拐回稳到 72 再走；趔趄救回
const balanced = run((sm) => {
  if (sm.stability < 32) return { fast: false, cane: true };
  if (sm.stability >= 72) return { fast: true, cane: false };
  return { fast: false, cane: false };
});

for (const r of [reckless, conservative, balanced]) {
  console.log(`\n【${r.strategyName || r.strategy}】`);
  console.log(`  到达终点: ${r.reached ? "是" : "否（中途耗尽）"}  用时: ${r.time}s`);
  console.log(`  摔倒: ${r.falls} 次  救回: ${r.saves} 次  最低稳度: ${r.minStab}`);
  console.log(`  快走时长: ${r.fastTime}s  杵拐时长: ${r.caneTime}s`);
}
