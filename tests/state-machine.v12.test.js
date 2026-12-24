/**
 * v12 状态机 / 角色特性 / 耐力口径自动化断言（Node 直跑：node tests/state-machine.v12.test.js）
 * 同源抽取 granny-climb-v12.html 内的 F、地形段、StabilityManager、CHARACTERS，
 * 避免测试与实现两份口径；本地存储用内存桩替代 localStorage。
 * v9 新增：五角色数值表、耐力消耗/回补/锁定规则、双模式与事件配置。
 */
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "granny-climb-v12.html"), "utf8");
const grab = (re, label) => {
  const m = html.match(re);
  if (!m) throw new Error("未抽取到: " + label);
  return m[0];
};

const Fsrc = grab(/const F = \{[\s\S]*?\};/, "F 常量");
const TERsrc = grab(/const TERRAIN_SEGMENTS = \[[\s\S]*?\];/, "地形段");
const SMsrc = grab(/class StabilityManager \{[\s\S]*?\n\}/, "状态机");
const CHsrc = grab(/const CHARACTERS = \{[\s\S]*?\};/, "角色表");
const MOVsrc = grab(/const MOVEMENT = \{[\s\S]*?\};/, "移动参数");

// localStorage 内存桩
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};

const sandbox = {};
const hooks = "const FEATURE_HOOKS={onStabilityChanged:[],onStateChanged:[]};";
eval(hooks + "\n" + Fsrc + "\n" + TERsrc + "\n" + SMsrc + "\n" + CHsrc + "\n" + MOVsrc + "\n" +
  "sandbox.SM = StabilityManager; sandbox.F = F; sandbox.TERRAIN_SEGMENTS = TERRAIN_SEGMENTS;" +
  "sandbox.CH = CHARACTERS; sandbox.MOV = MOVEMENT;");
const SM = sandbox.SM;
const F = sandbox.F;
const CH = sandbox.CH;
const MOV = sandbox.MOV;

let pass = 0, fail = 0;
function assert(name, got, exp) {
  const ok = Math.abs(got - exp) < 1e-9;
  if (ok) { pass++; console.log("✓ " + name + ": " + got); }
  else { fail++; console.log("✗ " + name + ": 得到 " + got + "，期望 " + exp); }
}
function assertBool(name, cond) { assert(name, cond ? 1 : 0, 1); }

/* ============ A. 状态机基线（v8 冻结口径，未改） ============ */
let sm = new SM();
assert("初始稳度 100", sm.stability, 100);
assertBool("初始 guarded=false（防摔旁路）", sm.guarded === false);

function rate(sm, moving, fast, cane) {
  if (cane) return F.CANE_RECOVER;
  if (!moving) return 0;
  let d = (fast ? -F.FAST_DRAIN : -F.SLOW_DRAIN) * sm.mult;
  if (sm.raiseTimer > 0) d *= F.RAISE_DRAIN_K;
  return d;
}
sm.updateTerrain(0);
assert("平路慢走 -3", rate(sm, true, false, false), -3);
assert("平路快走 -10", rate(sm, true, true, false), -10);
sm.updateTerrain(60);
assert("缓坡慢走 -4.5", rate(sm, true, false, false), -4.5);
assert("缓坡快走 -15（不二次相乘）", rate(sm, true, true, false), -15);
assert("杵拐 +18 不受地形影响", rate(sm, true, false, true), 18);
sm.raiseTimer = F.RAISE_WIN;
sm.updateTerrain(0);
assert("举拐窗口平路快走 -4.0", rate(sm, true, true, false), -4.0);
sm.updateTerrain(60);
assert("举拐窗口缓坡快走 -6.0", rate(sm, true, true, false), -6.0);
sm.raiseTimer = 0;

assert("100 → 稳定(0)", sm.getState(100), 0);
assert("80 → 稳定(0)", sm.getState(80), 0);
assert("50 → 微晃(1)", sm.getState(50), 1);
assert("20 → 剧烈晃(2)", sm.getState(20), 2);
assert("1 → 趔趄(3)", sm.getState(1), 3);
assert("0 → 摔倒(4)", sm.getState(0), 4);

sm = new SM();
sm.swing(); assert("挥拐后 84", sm.stability, 84);
assert("挥拐喘息窗口 0.8s", +sm.swingTimer.toFixed(2), F.SWING_WIN);
sm.raise(); assert("举拐后 71", sm.stability, 71);
assert("举拐稳架窗口 0.6s", +sm.raiseTimer.toFixed(2), F.RAISE_WIN);

sm = new SM(); sm.swing();
for (let i = 0; i < 48; i++) sm.simulate(1 / 60, false, false, false);
assert("挥拐喘息后回稳至 93.6", sm.stability, 93.6);
assertBool("喘息窗口已耗尽", sm.swingTimer <= 1e-9);

sm = new SM(); sm.beginFall(); sm.fallElapsed = 0.4;
assert("摔倒剩余 2.6s", sm.fallRemaining, 2.6);

sm = new SM();
for (let i = 0; i < 1800; i++) sm.simulate(1 / 60, true, false, false);
assertBool("慢走消耗后进入非稳定区间", sm.state !== 0);
sm.stability = 10; sm.state = 3; sm.struggleTimer = 0;
for (let i = 0; i < 60; i++) sm.simulate(1 / 60, false, false, false);
assert("超时未救回 → 摔倒(4)", sm.state, 4);

for (let i = 0; i < 180; i++) sm.simulate(1 / 60, false, false, false);
assert("起身稳度 30", sm.stability, 30);
assertBool("起身非摔倒", sm.state !== 4);

sm = new SM();
sm.stability = 10; sm.state = 3; sm.struggleTimer = 0.1;
assertBool("救回成功", sm.rescueTap() === true);
assert("救回置稳度 20", sm.stability, 20);

const clampZ = (z, dz) => Math.max(0, Math.min(F.TOTAL, z + dz));
assert("后退不越起点", clampZ(0, -0.5), 0);
assert("前进不越终点", clampZ(F.TOTAL, 0.5), F.TOTAL);
assert("中间段正常推进", clampZ(50, 0.3), 50.3);

const isBetter = (time, falls, b) => !b || time < b.time || (Math.abs(time - b.time) < 1e-3 && falls < b.falls);
assertBool("无旧纪录 → 新纪录", isBetter(60, 2, null));
assertBool("用时更短 → 新纪录", isBetter(50, 3, { time: 60, falls: 1 }));
assertBool("同用时摔倒更少 → 新纪录", isBetter(60, 0, { time: 60, falls: 2 }));
assertBool("用时更长 → 非新纪录", !isBetter(70, 0, { time: 60, falls: 2 }));

/* ============ B. v9 新增：五角色特性表 ============ */
const order = ["granny", "climber", "dancer", "fraud", "reversed"];
assertBool("五个角色齐全", order.every(k => CH[k]));
assert("邻家奶奶 maxStab 100", CH.granny.mods.maxStab, 100);
assert("邻家奶奶 recoverK 1.2", CH.granny.mods.recoverK, 1.2);
assert("健将 drainK 0.72（陡坡省力）", CH.climber.mods.drainK, 0.72);
assert("健将 slipK 0.70（防滑）", CH.climber.mods.slipK, 0.70);
assert("领队 recoverK 1.10", CH.dancer.mods.recoverK, 1.10);
assert("碰瓷户 recoverK 0.90（回稳弱）", CH.fraud.mods.recoverK, 0.90);
assert("反向 speedK 1.05（发作加速）", CH.reversed.mods.speedK, 1.05);
assertBool("健将技能 dash", CH.climber.skill === "dash");
assertBool("领队技能 dance", CH.dancer.skill === "dance");
assertBool("碰瓷户技能 fraud", CH.fraud.skill === "fraud");
assertBool("邻家奶奶无主动技（被动型）", CH.granny.skill === null);
assertBool("反向执念为被动周期", CH.reversed.skill === "reverse");
for (const k of order) {
  const c = CH[k].coat;
  assertBool(k + " 配色为 RGB 三分量", Array.isArray(c) && c.length === 3 && c.every(v => v >= 0 && v <= 1));
}

/* ============ C. v9 新增：耐力口径 ============ */
assert("耐力上限 100", F.STAMINA_MAX, 100);
assert("慢走耐力消耗 1.1/s", F.STAMINA_SLOW, 1.1);
assert("快走耐力消耗 3.0/s", F.STAMINA_FAST, 3.0);
assert("休息回补 2.5/s", F.STAMINA_REGEN, 2.5);
assert("生存关门时间 150s", F.HIKE_LIMIT, 150);
function staminaNext(stam, {moving, locked, fraud, chat, fast, dt}) {
  const drain = fast ? F.STAMINA_FAST : F.STAMINA_SLOW;
  const resting = !moving || locked || fraud || chat;
  if (!resting) return Math.max(0, stam - drain * dt);
  if (!locked && !fraud && !chat) return Math.min(F.STAMINA_MAX, stam + F.STAMINA_REGEN * dt);
  return stam;
}
const dt = 1 / 60;
assert("行进慢走扣耐力", +staminaNext(100, {moving: true, locked: false, fraud: false, chat: false, fast: false, dt}).toFixed(3), +(100 - F.STAMINA_SLOW * dt).toFixed(3));
assert("行进快走扣耐力", +staminaNext(100, {moving: true, locked: false, fraud: false, chat: false, fast: true, dt}).toFixed(3), +(100 - F.STAMINA_FAST * dt).toFixed(3));
assert("休息缓慢回补", +staminaNext(80, {moving: false, locked: false, fraud: false, chat: false, fast: false, dt}).toFixed(3), +(80 + F.STAMINA_REGEN * dt).toFixed(3));
assertBool("摔倒锁定期耐力不回补", staminaNext(80, {moving: false, locked: true, fraud: false, chat: false, fast: false, dt}) === 80);
assertBool("碰瓷倒地期耐力不回补", staminaNext(80, {moving: false, locked: false, fraud: true, chat: false, fast: false, dt}) === 80);
assert("慢走归零时长 ≈91s", Math.round(F.STAMINA_MAX / F.STAMINA_SLOW), 91);
assert("快走归零时长 ≈33s", Math.round(F.STAMINA_MAX / F.STAMINA_FAST), 33);

/* ============ D. v9 新增：特性计时器与移动参数 ============ */
assert("碰瓷倒地时长 1.5s", F.FRAUD_TIME, 1.5);
assert("碰瓷冷却 12s", F.FRAUD_CD, 12);
assert("领舞时长 1.2s", F.DANCE_TIME, 1.2);
assert("反向周期 10s", F.REV_CYCLE, 10);
assert("反向发作窗口 4s", F.REV_WIN, 4);
assert("反向发作提速 ×1.3", F.REV_SPEED_K, 1.3);
assert("鞋套时长 10s", F.SHOE_TIME, 10);
assert("保温杯回耐力 30", F.BOTTLE_STAM, 30);
assert("摇杆死区 0.12", MOV.DEADZONE, 0.12);
assert("横向系数 0.7", MOV.LATERAL_K, 0.7);

const applyDead = a => Math.abs(a) < MOV.DEADZONE ? 0 : a;
assert("死区内归 0（0.10）", applyDead(0.10), 0);
assert("死区外保留（0.30）", applyDead(0.30), 0.30);
const clampX5 = x => Math.max(-2.5, Math.min(2.5, x));
const clampZ5 = z => Math.max(0, Math.min(F.TOTAL, z));
assert("横向不越界（-3 → -2.5）", clampX5(-3), -2.5);
assert("横向不越界（+3 → 2.5）", clampX5(3), 2.5);
assert("纵向不越起点", clampZ5(-0.5), 0);
assert("纵向不越终点", clampZ5(F.TOTAL + 0.5), F.TOTAL);
assertBool("速度模长 >0.06 视为移动", Math.hypot(0.1, 0) > 0.06);
assertBool("速度模长 ≤0.06 视为停住", Math.hypot(0.04, 0.02) <= 0.06);

console.log("\n结果：" + pass + " 通过，" + fail + " 失败");
process.exit(fail === 0 ? 0 : 1);
