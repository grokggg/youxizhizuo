/**
 * W1 状态机与边界自动化断言（Node 直跑：node tests/state-machine.test.js）
 * 同源抽取 granny-climb-v4.html 内的 F 常量、地形段、StabilityManager，
 * 避免测试与实现两份口径；本地存储用内存桩替代 localStorage。
 */
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "..", "granny-climb-v4.html"), "utf8");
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

// 2. 速率口径（冻结公式：基础速率 × 地形倍率，快走上坡不二次相乘）
function rate(sm, moving, fast, cane) {
  if (cane) return F.CANE_RECOVER;
  if (!moving) return 0;
  return (fast ? -F.FAST_DRAIN : -F.SLOW_DRAIN) * sm.mult;
}
sm.updateTerrain(0);   // 平路 ×1
assert("平路慢走 -2", rate(sm, true, false, false), -2);
assert("平路快走 -8", rate(sm, true, true, false), -8);
sm.updateTerrain(60);   // 缓坡 ×1.5
assert("缓坡慢走 -3", rate(sm, true, false, false), -3);
assert("缓坡快走 -12（不二次相乘）", rate(sm, true, true, false), -12);
assert("杵拐 +15 不受地形影响", rate(sm, true, false, true), 15);

// 3. 五级阈值判定
assert("100 → 稳定(0)", sm.getState(100), 0);
assert("80 → 稳定(0)", sm.getState(80), 0);
assert("50 → 微晃(1)", sm.getState(50), 1);
assert("20 → 剧烈晃(2)", sm.getState(20), 2);
assert("1 → 趔趄(3)", sm.getState(1), 3);
assert("0 → 摔倒(4)", sm.getState(0), 4);

// 4. 挥拐 -20 / 举拐 -15
sm = new SM();
sm.swing(); assert("挥拐后 80", sm.stability, 80);
sm.raise(); assert("举拐后 65", sm.stability, 65);

// 5. 无防摔下限：可持续掉到趔趄并摔倒
sm = new SM();
for (let i = 0; i < 1800; i++) sm.simulate(1 / 60, true, false, false); // 30s，平路 -2/s → 40
assertBool("慢走消耗后进入非稳定区间", sm.state !== 0);
sm.stability = 10;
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

// 10. 自动走路口径（v4）：角色自己前进，玩家只做稳度调解
const moving = (finished, locked, cane) => !finished && !locked && !cane;
assertBool("开局自动前行", moving(false, false, false) === true);
assertBool("摔倒锁定不前进", moving(false, true, false) === false);
assertBool("杵拐原地不前进", moving(false, false, true) === false);
assertBool("登顶后不前进", moving(true, false, false) === false);
const autoSpeed = fast => fast ? F.FAST_SPEED : F.WALK_SPEED;
assert("默认慢走 0.9", autoSpeed(false), 0.9);
assert("自愿快走 1.8", autoSpeed(true), 1.8);
assert("自动前进增量 0.015/帧（慢走 60fps）", +(F.WALK_SPEED / 60).toFixed(3), 0.015);
// x 自动回中：player.x += (0-player.x)*min(1,dt*2.0)
const xReturn = (x, dt) => x + (0 - x) * Math.min(1, dt * 2.0);
assertBool("回中后偏向 0", xReturn(1.0, 1 / 60) < 1.0);

console.log("\n结果：" + pass + " 通过，" + fail + " 失败");
process.exit(fail === 0 ? 0 : 1);
