/**
 * v9 对局模拟：三策略 × 五角色 × 双模式，量化用时/摔倒/救回/耐力/节奏。
 * 运行：node tests/sim-run.v9.js
 */
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "granny-climb-v9.html"), "utf8");
const grab = re => { const m = html.match(re); if (!m) throw new Error("缺 " + re); return m[0]; };
const Fsrc=grab(/const F = \{[\s\S]*?\};/), TERsrc=grab(/const TERRAIN_SEGMENTS = \[[\s\S]*?\];/);
const SMsrc=grab(/class StabilityManager \{[\s\S]*?\n\}/), CHsrc=grab(/const CHARACTERS = \{[\s\S]*?\};/);
const store={}; global.localStorage={getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}};
const sb={};
eval("const FEATURE_HOOKS={onStabilityChanged:[],onStateChanged:[]};\n"+Fsrc+"\n"+TERsrc+"\n"+SMsrc+"\n"+CHsrc+
  "\nsb.SM=StabilityManager;sb.F=F;sb.TERRAIN=TERRAIN_SEGMENTS;sb.CH=CHARACTERS;");
const SM=sb.SM, F=sb.F, CH=sb.CH;

function run(charKey, mode, strategy){
  const def=CH[charKey], m=def.mods; const sm=new SM(m.maxStab);
  let z=0,t=0,vel=0,stam=F.STAMINA_MAX; const dt=1/60;
  const log={charKey,mode,time:0,falls:0,saves:0,reached:false,out:false,minStab:100,endStam:100};
  for(let i=0;i<300*60 && !log.reached && !log.out;i++){
    const s=strategy(sm,z);
    const moving=!sm.locked&&!s.cane;
    let cap=(s.fast?F.FAST_SPEED:F.WALK_SPEED)*m.speedK;
    if(s.cane) cap=F.WALK_SPEED*0.35;
    if(sm.raiseTimer>0) cap=0;
    vel+=(cap-vel)*Math.min(1,dt*6.5);
    if(sm.locked) vel=0;
    z=Math.max(0,Math.min(F.TOTAL,z+vel*dt)); t+=dt;
    sm.updateTerrain(z);
    const drainK=m.drainK, recK=m.recoverK;
    sm.simulate(dt,moving,s.fast,s.cane,drainK,recK);
    if(s.cane&&sm.struggleTimer>=0) sm.rescueTap();
    // 耐力
    const resting=!moving||sm.locked;
    if(!resting) stam=Math.max(0,stam-(s.fast?F.STAMINA_FAST:F.STAMINA_SLOW)*dt);
    else if(!sm.locked) stam=Math.min(F.STAMINA_MAX,stam+F.STAMINA_REGEN*dt);
    log.minStab=Math.min(log.minStab,sm.stability);
    if(mode==="hike"&&stam<=0){log.out=true;}
    if(z>=F.TOTAL) log.reached=true;
    if(t>F.HIKE_LIMIT) break;
  }
  log.time=+t.toFixed(1); log.falls=sm.falls; log.saves=sm.saves; log.endStam=Math.round(stam);
  log.minStab=Math.round(log.minStab);
  return log;
}
const reckless=()=>({fast:true,cane:false});
const conservative=()=>({fast:false,cane:false});
const balanced=sm=>sm.stability<32?{fast:false,cane:true}:sm.stability>=72?{fast:true,cane:false}:{fast:false,cane:false};

console.log("== race 竞速 · 平衡策略 · 五角色 ==");
for(const k of Object.keys(CH)){
  const r=run(k,"race",balanced);
  console.log(`  ${CH[k].name.padEnd(6)} 到达:${r.reached?"是":"否"} 用时:${r.time}s 摔:${r.falls} 救回:${r.saves} 末耐力:${r.endStam} 最低稳度:${r.minStab}`);
}
console.log("== race 三策略（邻家奶奶） ==");
for(const [nm,st] of [["鲁莽快走",reckless],["保守慢走",conservative],["平衡玩家",balanced]]){
  const r=run("granny","race",st);
  console.log(`  ${nm} 到达:${r.reached?"是":"否"} 用时:${r.time}s 摔:${r.falls} 救回:${r.saves} 末耐力:${r.endStam}`);
}
console.log("== hike 生存（邻家奶奶） ==");
for(const [nm,st] of [["慢走",conservative],["快走",reckless],["平衡",balanced]]){
  const r=run("granny","hike",st);
  console.log(`  ${nm} 到达:${r.reached?"是":"否"} 被接走:${r.out?"是":"否"} 用时:${r.time}s 摔:${r.falls} 末耐力:${r.endStam}`);
}
