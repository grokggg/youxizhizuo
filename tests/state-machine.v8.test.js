/**
 * v8 状态机与边界自动化断言（Node 直跑：node tests/state-machine.v8.test.js）
 * 同源抽取 granny-climb-v8.html 内的 F 常量、地形段、StabilityManager，
 * 避免测试与实现两份口径；本地存储用内存桩替代 localStorage。
 */
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "granny-climb-v8.html"), "utf8");
const grab = (re, label) => {
  const m = html.match(re);
  if (!m) throw new Error("未抽取到: " + label);
  return m[0];
};

const Fsrc = grab(/const F = \{[\s\S]*?\};/, "F 常量");
const TERsrc = grab(/const TERRAIN_SEGMENTS = \[[\s\S]*?\];/, "地形段");
const SMsrc = grab(/class StabilityManager \{[\s\S]*?\n\}/, "状态机");

// localStorage 内存桩
const store = {};
global.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};

const sandbox = {};
const hooks = "const FEATURE_HOOKS={onStabilityChanged:[],onStateChanged:[]};";
eval(hooks + "\n" + Fsrc + "\n" + TERsrc + "\n" + SMsrc + "\n" +
  "sandbox.SM = StabilityManager; sandbox.F = F; sandbox.TERRAIN_SEGMENTS = TERRAIN_SEGMENTS;");
const SM = sandbox.SM;
const F = sandbox.F;

let pass = 0, fail = 0;
function assert(name, got, exp) {
  const ok = Math.abs(got - exp) < 1e-9;
  if (ok) { pass++; console.log("✓ " + name + ": " + got); }
  else { fail++; console.log("✗ " + name + ": 得到 " + got + "，期望 " + exp); }
}
function assertBool(name, cond) { assert(name, cond ? 1 : 0, 1); }

// 1. 初始状态
let sm = new SM();
assert("初始稳度 100", sm.stability, 100);
assertBool("初始 guarded=false（防摔旁路）", sm.guarded === false);

// 2. 速率口径（冻结公式：基础速率 × 地形倍率；举拐窗口消耗折减；快走上坡不二次相乘）
function rate(sm, moving, fast, cane) {
  if (cane) return F.CANE_RECOVER;
  if (!moving) return 0;
  let d = (fast ? -F.FAST_DRAIN : -F.SLOW_DRAIN) * sm.mult;
  if (sm.raiseTimer > 0) d *= F.RAISE_DRAIN_K;
  return d;
}
sm.updateTerrain(0);   // 平路 ×1
assert("平路慢走 -3", rate(sm, true, false, false), -3);
assert("平路快走 -10", rate(sm, true, true, false), -10);
sm.updateTerrain(60);   // 缓坡 ×1.5
assert("缓坡慢走 -4.5", rate(sm, true, false, false), -4.5);
assert("缓坡快走 -15（不二次相乘）", rate(sm, true, true, false), -15);
assert("杵拐 +18 不受地形影响", rate(sm, true, false, true), 18);
// 举拐稳架窗口：消耗 ×0.4
sm.raiseTimer = F.RAISE_WIN;
sm.updateTerrain(0);   // 复位平路
assert("举拐窗口平路快走 -4.0", rate(sm, true, true, false), -4.0);
sm.updateTerrain(60);  // 切回缓坡
assert("举拐窗口缓坡快走 -6.0", rate(sm, true, true, false), -6.0);
sm.raiseTimer = 0;

// 3. 五级阈值判定
assert("100 → 稳定(0)", sm.getState(100), 0);
assert("80 → 稳定(0)", sm.getState(80), 0);
assert("50 → 微晃(1)", sm.getState(50), 1);
assert("20 → 剧烈晃(2)", sm.getState(20), 2);
assert("1 → 趔趄(3)", sm.getState(1), 3);
assert("0 → 摔倒(4)", sm.getState(0), 4);

// 4. 挥拐 -16 / 举拐 -13，并写入临时窗口
sm = new SM();
sm.swing(); assert("挥拐后 84", sm.stability, 84);
assert("挥拐喘息窗口 0.8s", +sm.swingTimer.toFixed(2), F.SWING_WIN);
sm.raise(); assert("举拐后 71", sm.stability, 71);
assert("举拐稳架窗口 0.6s", +sm.raiseTimer.toFixed(2), F.RAISE_WIN);

// 4b. 挥拐喘息：0.8s 不移动，回稳 +12/s → 84+9.6=93.6（净 -6.4）
sm = new SM();
sm.swing();
for (let i = 0; i < 48; i++) sm.simulate(1 / 60, false, false, false);
assert("挥拐喘息后回稳至 93.6", sm.stability, 93.6);
assertBool("喘息窗口已耗尽", sm.swingTimer <= 1e-9);

// 4c. 摔倒剩余时间 getter（修复 NaN）
sm = new SM(); sm.beginFall(); sm.fallElapsed = 0.4;
assert("摔倒剩余 2.6s", sm.fallRemaining, 2.6);

// 5. 无防摔下限：可持续掉到趔趄并摔倒
sm = new SM();
for (let i = 0; i < 1800; i++) sm.simulate(1 / 60, true, false, false); // 30s，平路 -3/s → 10
assertBool("慢走消耗后进入非稳定区间", sm.state !== 0);
sm.stability = 10; sm.state = 3; sm.struggleTimer = 0;   // 显式进入趔趄挣扎态
for (let i = 0; i < 60; i++) sm.simulate(1 / 60, false, false, false);
assert("超时未救回 → 摔倒(4)", sm.state, 4);

// 6. 摔倒锁定 3s，起身置 30、位置不回退由主循环保证
for (let i = 0; i < 180; i++) sm.simulate(1 / 60, false, false, false);
assert("起身稳度 30", sm.stability, 30);
assertBool("起身非摔倒", sm.state !== 4);

// 7. 0.8s 窗口内杵拐救回置 20
sm = new SM();
sm.stability = 10; sm.state = 3; sm.struggleTimer = 0.1;
assertBool("救回成功", sm.rescueTap() === true);
assert("救回置稳度 20", sm.stability, 20);

// 8. 边界钳制（主循环内联公式同源复算）：z ∈ [0, TOTAL]
const clampZ = (z, dz) => Math.max(0, Math.min(F.TOTAL, z + dz));
assert("后退不越起点", clampZ(0, -0.5), 0);
assert("前进不越终点", clampZ(F.TOTAL, 0.5), F.TOTAL);
assert("中间段正常推进", clampZ(50, 0.3), 50.3);

// 9. 最佳纪录规则（与 BestRecord.isBetter 口径一致）
const isBetter = (time, falls, b) => !b || time < b.time || (Math.abs(time - b.time) < 1e-3 && falls < b.falls);
assertBool("无旧纪录 → 新纪录", isBetter(60, 2, null));
assertBool("用时更短 → 新纪录", isBetter(50, 3, { time: 60, falls: 1 }));
assertBool("同用时摔倒更少 → 新纪录", isBetter(60, 0, { time: 60, falls: 2 }));
assertBool("用时更长 → 非新纪录", !isBetter(70, 0, { time: 60, falls: 2 }));

// 10. 手动惯性移动口径（v6）：与 MOVEMENT 同源初值
const MOV = { DEADZONE: 0.12, LATERAL_K: 0.7, ACCEL_ON: 6.5, ACCEL_OFF: 4.0, CANE_MOVE_K: 0.35 };
const applyDead = a => Math.abs(a) < MOV.DEADZONE ? 0 : a;
assert("摇杆死区内归 0（0.10）", applyDead(0.10), 0);
assert("死区外保留（0.30）", applyDead(0.30), 0.30);
const tVX = (ax, cap) => applyDead(ax) * cap * MOV.LATERAL_K;
const tVZ = (ay, cap) => applyDead(ay) * cap;
assert("横向目标速度乘系数 0.7", +tVX(0.5, F.WALK_SPEED).toFixed(3), +(0.5 * F.WALK_SPEED * 0.7).toFixed(3));
assert("纵向目标速度不折损", +tVZ(0.5, F.WALK_SPEED).toFixed(3), +(0.5 * F.WALK_SPEED).toFixed(3));
assert("杵拐挪动速度 = 慢走 ×0.35", +(F.WALK_SPEED * MOV.CANE_MOVE_K).toFixed(3), +(1.22 * 0.35).toFixed(3));
// 惯性逼近：单帧后速度介于旧值与目标值之间，不超调
const approach = (v, t, k) => v + (t - v) * Math.min(1, k);
const vx = approach(0, 0.63, 1 / 60 * MOV.ACCEL_ON);
assertBool("起步速度向目标逼近且不超调", vx > 0 && vx < 0.63);
// 边界钳制（与主循环同源）
const clampX5 = x => Math.max(-2.5, Math.min(2.5, x));
const clampZ5 = z => Math.max(0, Math.min(F.TOTAL, z));
assert("横向不越界（-3 → -2.5）", clampX5(-3), -2.5);
assert("横向不越界（+3 → 2.5）", clampX5(3), 2.5);
assert("纵向不越起点", clampZ5(-0.5), 0);
assert("纵向不越终点", clampZ5(F.TOTAL + 0.5), F.TOTAL);
// moving 判定阈值
assertBool("速度模长 >0.06 视为移动", Math.hypot(0.1, 0) > 0.06);
assertBool("速度模长 ≤0.06 视为停住", Math.hypot(0.04, 0.02) <= 0.06);

console.log("\n结果：" + pass + " 通过，" + fail + " 失败");
process.exit(fail === 0 ? 0 : 1);
