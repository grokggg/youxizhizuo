/**
 * v14 状态机 / 角色特性 / 耐力口径回归（Node 直跑：node tests/state-machine.v14.test.js）
 * 直接引用 src/config.js 与 src/state.js，保证玩法口径与 v13 冻结值一致。
 */
import { F, CHARACTERS, MOVEMENT, TERRAIN_SEGMENTS, COOP, FEEDBACK, PLAZA, ANIM, COMFORT_PRESETS, CHAR_PROFILE } from "../src/config.js";
import { StabilityManager } from "../src/state.js";
import { Entity, updatePose } from "../src/entity.js";
import { bumpBetween, tryRescue, resolveTitle, shareBottle, checkLag, dogBump, caregiverSeek } from "../src/social.js";
import { resolveFace } from "../src/face.js";

// localStorage 内存桩
const store = {};
globalThis.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};

let pass = 0, fail = 0;
function assert(name, got, exp) {
  const ok = Math.abs(got - exp) < 1e-9;
  if (ok) { pass++; console.log("✓ " + name + ": " + got); }
  else { fail++; console.log("✗ " + name + ": 得到 " + got + "，期望 " + exp); }
}
function assertBool(name, cond) { assert(name, cond ? 1 : 0, 1); }

/* A. 状态机基线（冻结口径，未改） */
let sm = new StabilityManager();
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

sm = new StabilityManager();
sm.swing(); assert("挥拐后 84", sm.stability, 84);
assert("挥拐喘息窗口 0.8s", +sm.swingTimer.toFixed(2), F.SWING_WIN);
sm.raise(); assert("举拐后 71", sm.stability, 71);
assert("举拐稳架窗口 0.6s", +sm.raiseTimer.toFixed(2), F.RAISE_WIN);

sm = new StabilityManager(); sm.swing();
for (let i = 0; i < 48; i++) sm.simulate(1 / 60, false, false, false);
assert("挥拐喘息后回稳至 93.6", sm.stability, 93.6);
assertBool("喘息窗口已耗尽", sm.swingTimer <= 1e-9);

sm = new StabilityManager(); sm.beginFall(); sm.fallElapsed = 0.4;
assert("摔倒剩余 2.6s", sm.fallRemaining, 2.6);

sm = new StabilityManager();
for (let i = 0; i < 1800; i++) sm.simulate(1 / 60, true, false, false);
assertBool("慢走消耗后进入非稳定区间", sm.state !== 0);
sm.stability = 10; sm.state = 3; sm.struggleTimer = 0;
for (let i = 0; i < 60; i++) sm.simulate(1 / 60, false, false, false);
assert("超时未救回 → 摔倒(4)", sm.state, 4);
for (let i = 0; i < 180; i++) sm.simulate(1 / 60, false, false, false);
assert("起身稳度 30", sm.stability, 30);
assertBool("起身非摔倒", sm.state !== 4);

sm = new StabilityManager();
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

/* B. 五角色特性表 */
const order = ["granny", "climber", "dancer", "fraud", "reversed"];
assertBool("五个角色齐全", order.every(k => CHARACTERS[k]));
assert("邻家奶奶 maxStab 100", CHARACTERS.granny.mods.maxStab, 100);
assert("邻家奶奶 recoverK 1.2", CHARACTERS.granny.mods.recoverK, 1.2);
assert("健将 drainK 0.72（陡坡省力）", CHARACTERS.climber.mods.drainK, 0.72);
assert("健将 slipK 0.70（防滑）", CHARACTERS.climber.mods.slipK, 0.70);
assert("领队 recoverK 1.10", CHARACTERS.dancer.mods.recoverK, 1.10);
assert("碰瓷户 recoverK 0.90（回稳弱）", CHARACTERS.fraud.mods.recoverK, 0.90);
assert("反向 speedK 1.05（发作加速）", CHARACTERS.reversed.mods.speedK, 1.05);
assertBool("健将技能 dash", CHARACTERS.climber.skill === "dash");
assertBool("领队技能 dance", CHARACTERS.dancer.skill === "dance");
assertBool("碰瓷户技能 fraud", CHARACTERS.fraud.skill === "fraud");
assertBool("邻家奶奶无主动技（被动型）", CHARACTERS.granny.skill === null);
assertBool("反向执念为被动周期", CHARACTERS.reversed.skill === "reverse");
for (const k of order) {
  const c = CHARACTERS[k].coat;
  assertBool(k + " 配色为 RGB 三分量", Array.isArray(c) && c.length === 3 && c.every(v => v >= 0 && v <= 1));
}

/* C. 耐力口径 */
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

/* D. 特性计时器与移动参数 */
assert("碰瓷倒地时长 1.5s", F.FRAUD_TIME, 1.5);
assert("碰瓷冷却 12s", F.FRAUD_CD, 12);
assert("领舞时长 1.2s", F.DANCE_TIME, 1.2);
assert("反向周期 10s", F.REV_CYCLE, 10);
assert("反向发作窗口 4s", F.REV_WIN, 4);
assert("反向发作提速 ×1.3", F.REV_SPEED_K, 1.3);
assert("鞋套时长 10s", F.SHOE_TIME, 10);
assert("保温杯回耐力 30", F.BOTTLE_STAM, 30);
assert("摇杆死区 0.10", MOVEMENT.DEADZONE, 0.10);
assert("横向系数 0.95", MOVEMENT.LATERAL_K, 0.95);

const applyDead = a => Math.abs(a) < MOVEMENT.DEADZONE ? 0 : a;
assert("死区内归 0（0.05）", applyDead(0.05), 0);
assert("死区外保留（0.30）", applyDead(0.30), 0.30);
const clampX5 = x => Math.max(-2.5, Math.min(2.5, x));
const clampZ5 = z => Math.max(0, Math.min(F.TOTAL, z));
assert("横向不越界（-3 → -2.5）", clampX5(-3), -2.5);
assert("横向不越界（+3 → 2.5）", clampX5(3), 2.5);

// 左右映射：相机为后视图，屏幕右对应世界 -x；推右(ax=+1) 位移世界 -x（velX<0）
const Ldir=new Entity(0,"granny"); Ldir.input.axisX=1; Ldir.input.axisY=0; Ldir.update(0.016,{mode:"race"});
assertBool("普通角色推右 → 屏幕右(velX<0)", Ldir.velX<0);
const Rdir=new Entity(0,"granny"); Rdir.input.axisX=-1; Rdir.input.axisY=0; Rdir.update(0.016,{mode:"race"});
assertBool("普通角色推左 → 屏幕左(velX>0)", Rdir.velX>0);
assertBool("普通角色不在反向发作期", !Ldir.revActive);
// 仅反向执念发作期整体反向：推右反而往屏幕左（velX>0）
const Rev=new Entity(0,"reversed"); Rev.revT=1; Rev.input.axisX=1; Rev.input.axisY=0; Rev.update(0.016,{mode:"race"});
assertBool("反向执念发作期推右 → 反向偏左(velX>0)", Rev.velX>0);
assert("纵向不越起点", clampZ5(-0.5), 0);
assert("纵向不越终点", clampZ5(F.TOTAL + 0.5), F.TOTAL);
assertBool("速度模长 >0.06 视为移动", Math.hypot(0.1, 0) > 0.06);
assertBool("速度模长 ≤0.06 视为停住", Math.hypot(0.04, 0.02) <= 0.06);

/* M2. 动画流畅度（v14.12：步态平滑 / 重心转移 / 关节阻尼，纯表现层） */
assertBool("动画步频/幅度/阻尼为正", ANIM.STEP_FREQ_MIN>0 && ANIM.STEP_AMP_MIN>0 && ANIM.JOINT_DAMP>0);
assertBool("臂摆系数为正", ANIM.ARM_K>0);
const animE=new Entity(0,"granny");
animE.input.axisY=1; animE.update(0.016,{mode:"race"});
updatePose(animE,0.016,true,COMFORT_PRESETS.soft.rows);
assertBool("起步步态混合未硬切到满幅", animE.walkBlend<1);
const animP=animE.pose;
assertBool("姿态含重心/扭转/胯移/头点字段", "sway" in animP && "twist" in animP && "hipX" in animP && "headNod" in animP);
animE.input.axisY=0; animE.velZ=0;
for(let i=0;i<40;i++) updatePose(animE,0.016,false,COMFORT_PRESETS.soft.rows);
assertBool("停步后步态混合衰减到近 0", animE.walkBlend<0.05);

/* M3. 角色造型比例（v14.13：纯表现参数，去大头臃肿/收细四肢，不碰玩法数值） */
assertBool("造型比例参数均为正",
  CHAR_PROFILE.headR>0 && CHAR_PROFILE.torsoR>0 && CHAR_PROFILE.legR>0 && CHAR_PROFILE.armR>0 && CHAR_PROFILE.shoeR>0);
assertBool("头部较旧版缩小（去大头感）", CHAR_PROFILE.headR<0.20);
assertBool("四肢较旧版收细（腿/臂半径）", CHAR_PROFILE.legR<0.072 && CHAR_PROFILE.armR<0.062);
assertBool("总高落在 1.15–1.30m 区间", CHAR_PROFILE.headY+CHAR_PROFILE.headR>1.15 && CHAR_PROFILE.headY+CHAR_PROFILE.headR<1.30);
assertBool("肩距/髋距为正且不外扩", CHAR_PROFILE.shoulderX>0.15 && CHAR_PROFILE.hipY>0.3 && CHAR_PROFILE.legLen>0.15);

/* N. 坑帮社交（v14 新增：碰撞互坑 / 扶起互助 / 称号） */
{
  const a=new Entity(0,"granny"), b=new Entity(1,"fraud");
  a.x=0; a.z=0; a.velZ=1.5; b.x=0.2; b.z=0.1; b.velZ=0;
  assertBool("距离远不触发碰撞", bumpBetween(a,{...b,x:0,z:5})===null);
  const ev=bumpBetween(a,b);
  assertBool("靠近触发碰撞", ev!==null);
  assert("前冲方为主动方", ev.actor, 0);
  assert("被动方为 fraud", ev.victim, 1);
  assert("主动方坑人次数 +1", a.bumpCount, 1);
  assert("被动方被坑次数 +1", b.hateCount, 1);
  assertBool("被动方稳度下探", b.stab.stability < 100);
  assertBool("被动方被坑表情窗口开启", b.hurtFaceT > 0);
  assertBool("碰撞后进入冷却", bumpBetween(a,b)===null);

  // 扶起：fraud 倒地，granny 靠近停留满 0.6s
  const down=new Entity(1,"fraud"), helper=new Entity(0,"granny");
  down.x=0; down.z=0; helper.x=0.3; helper.z=0.1;
  down.stab.beginFall();
  assertBool("倒地初始锁定", down.stab.locked===true);
  let res=null;
  for(let i=0;i<6;i++) res=tryRescue(helper,down,0.1);
  assertBool("停留满时长触发扶起", res!==null);
  assertBool("扶起后解除锁定", down.stab.locked===false);
  assert("扶起后稳度 20", down.stab.stability, 20);
  assert("扶起方好感 +1", helper.helpCount, 1);
  assertBool("被扶起标记", down.helped===true);
  assertBool("救人方得意表情窗口开启", helper.helpFaceT > 0);
  assertBool("被扶起方安心表情窗口开启", down.faceHappyT > 0);

  // 称号
  const t1=new Entity(0,"granny"); t1.helpCount=2;
  assertBool("称号·最佳搀扶", resolveTitle(t1).title==="最佳搀扶");
  const t2=new Entity(0,"fraud"); t2.bumpCount=3; t2.hateCount=0;
  assertBool("称号·最佳碰瓷", resolveTitle(t2).title==="最佳碰瓷");
  const t3=new Entity(0,"dancer"); t3.hateCount=3;
  assertBool("称号·最坑队友", resolveTitle(t3).title==="最坑队友");
  const t4=new Entity(0,"dancer");
  assertBool("无亮点称号为空", resolveTitle(t4)===null);

  // 保温杯共享：队友按 BOTTLE_STAM×K 回补，不超上限，淘汰者不分
  const s1=new Entity(0,"granny"), s2=new Entity(1,"dancer");
  s1.stamina=100; s2.stamina=50;
  const sh=shareBottle(s1,s2);
  assertBool("共享事件触发", sh!==null);
  assert("队友回补 15（30×0.5）", s2.stamina, 65);
  const s3=new Entity(0,"climber"); s3.stamina=95;
  shareBottle(s1,s3);
  assertBool("共享不超耐力上限", s3.stamina===100);
  const s4=new Entity(1,"fraud"); s4.out=true;
  assertBool("淘汰队友不共享", shareBottle(s1,s4)===null);

  // 掉队判定：拉开 LAG_GAP 触发，差距过小/领先者完赛不触发
  const l1=new Entity(0,"granny"), l2=new Entity(1,"dancer");
  l1.z=40; l2.z=20;
  assertBool("拉开 20m 触发掉队", checkLag([l1,l2])!==null);
  const l3=new Entity(0,"granny"), l4=new Entity(1,"dancer");
  l3.z=40; l4.z=32;
  assertBool("差距 8m 不触发掉队", checkLag([l3,l4])===null);
  l1.finished=true;
  assertBool("领先者完赛不再提示掉队", checkLag([l1,l2])===null);

  /* N2. 广场乱斗（v14.9：遛狗奶奶小狗 / 护理工寻路 / 出片分） */
  assert("广场 AI 老太数量 5", PLAZA.NPC_COUNT, 5);
  assertBool("广场横向边界为正", PLAZA.BOUND_X > 0);
  assertBool("小狗轻坑冲击为正", PLAZA.DOG.STAB > 0);
  assertBool("出片分权重为正", PLAZA.SCORE.BUMP > 0 && PLAZA.SCORE.RESCUE > 0 && PLAZA.SCORE.SHARE > 0);

  const dog=new Entity(0,"doggy"), by=new Entity(1,"fraud");
  assertBool("遛狗奶奶带小狗", dog.hasDog===true);
  assertBool("护理工标记为护工", (new Entity(2,"caregiver")).isCaregiver===true);
  dog.x=0; dog.z=0; dog.dogX=0; dog.dogZ=0;
  by.x=0.2; by.z=0.1;
  const dEv=dogBump(dog,[by]);
  assertBool("小狗蹭到老太触发事件", dEv!==null);
  assert("小狗蹭伤归到受害者", dEv.victim, 1);
  assertBool("被蹭老太稳度下探", by.stab.stability < 100);
  assertBool("小狗冷却内不再蹭同一人", dogBump(dog,[by])===null);

  // 护工寻路：找最近倒地者；非护工 / 无倒地均返回 null
  const care=new Entity(2,"caregiver"); care.x=0; care.z=0;
  const downA=new Entity(3,"granny"); downA.x=2; downA.z=0; downA.stab.beginFall();
  const downB=new Entity(4,"dancer"); downB.x=-1; downB.z=0; downB.stab.beginFall();
  const seek=caregiverSeek(care,[downA,downB]);
  assertBool("护工锁定最近倒地者", seek!==null && seek.target===4);
  assertBool("非护工不寻路", caregiverSeek(downA,[downB])===null);
  const stand=new Entity(5,"granny");
  assertBool("无倒地者护工不寻路", caregiverSeek(care,[stand])===null);

  // 出片分：互坑 / 扶起 / 共享分别累计权重
  const scA=new Entity(0,"granny"), scB=new Entity(1,"fraud");
  scA.x=0; scA.z=0; scA.velZ=1.5; scB.x=0.2; scB.z=0.1;
  bumpBetween(scA,scB);
  assert("互坑出片分 +2", scA.score, PLAZA.SCORE.BUMP);
  const scH=new Entity(0,"granny"), scD=new Entity(1,"fraud"); scD.stab.beginFall();
  for(let i=0;i<6;i++) tryRescue(scH,scD,0.1);
  assert("扶起出片分 +3", scH.score, PLAZA.SCORE.RESCUE);

  /* N3. 广场道具桩与事件节奏（v14.11） */
  assertBool("广场道具桩数量为正", PLAZA.ITEM_COUNT > 0);
  assertBool("广场拾取半径为正", PLAZA.ITEM_RADIUS > 0);
  assertBool("广场事件间隔区间合法", PLAZA.EVENT_CD_MIN > 0 && PLAZA.EVENT_CD_MIN < PLAZA.EVENT_CD_MAX);
  const pickNear = (ax,az,itx,itz)=>Math.hypot(ax-itx,az-itz) < PLAZA.ITEM_RADIUS;
  assertBool("半径内道具可拾取", pickNear(0,0,0.8,0)===true);
  assertBool("半径外道具不拾取", pickNear(0,0,1.5,0)===false);
}

/* O. 表情映射（契约 3.3：状态→面部表情） */
assertBool("摔倒表情最高优先", resolveFace({state:4, fraud:true, rescued:true})==="fall");
assertBool("碰瓷委屈表情", resolveFace({state:0, fraud:true})==="fraud");
assertBool("趔趄惊慌表情", resolveFace({state:3})==="stagger");
assertBool("被扶起安心表情", resolveFace({state:0, rescued:true, moving:true})==="rescued");
assertBool("领舞大笑表情", resolveFace({state:0, dancing:true, moving:true})==="joy");
assertBool("走路专注表情", resolveFace({state:0, moving:true})==="walk");
assertBool("被坑错愕不服表情", resolveFace({state:0, hurt:true})==="hurt");
assertBool("被坑表情优先于安心", resolveFace({state:0, hurt:true, rescued:true})==="hurt");
assertBool("救人热心得意表情", resolveFace({state:0, help:true})==="help");
assertBool("救人表情优先于安心", resolveFace({state:0, help:true, rescued:true})==="help");
assertBool("待坑与救人同时取被坑", resolveFace({state:0, hurt:true, help:true})==="hurt");
assertBool("待机放松表情", resolveFace({state:0})==="idle");
assertBool("空入参兜底待机", resolveFace(null)==="idle");

/* P. 触感 / 反馈参数（v14.6 新增，均为正值纯表现参数） */
assertBool("摇杆回中速率为正", FEEDBACK.JOY_RETURN_K > 0);
assertBool("点按震动时长为正", FEEDBACK.VIBE_TAP > 0);
assertBool("被坑震动时长为正", FEEDBACK.VIBE_HURT > 0);
assertBool("救人震动时长为正", FEEDBACK.VIBE_RESCUE > 0);
assertBool("被坑表情窗口为正", FEEDBACK.HURT_FACE_T > 0);
assertBool("救人表情窗口为正", FEEDBACK.HELP_FACE_T > 0);
assertBool("被扶起安心窗口为正", FEEDBACK.RESCUED_FACE_T > 0);
assertBool("动作键防抖间隔为正且不过长", FEEDBACK.TAP_CD > 0 && FEEDBACK.TAP_CD <= 0.5);

console.log("\n结果：" + pass + " 通过，" + fail + " 失败");
process.exit(fail === 0 ? 0 : 1);
