/* main.js —— 组装引擎 / 场景 / 角色 / 输入 / UI，主循环与玩法编排（口径沿用 v13）。 */
import { Engine } from "./engine.js";
import { buildWorld, buildPlaza } from "./world.js";
import { loadCharacter, applyPose, buildDog } from "./avatar.js";
import { Entity, updatePose, updateDog } from "./entity.js";
import { bumpBetween, tryRescue, shareBottle, checkLag, dogBump, caregiverSeek } from "./social.js";
import { Input, pulse, installPressBridge } from "./input.js";
import { UI } from "./ui.js";
import { F, CHARACTERS, MODES, COMFORT_PRESETS, EVENTS, COOP, FEEDBACK, PLAZA } from "./config.js";
import { StabilityManager, Tracker } from "./state.js";

const canvas=document.getElementById("gl");
const engine=new Engine(canvas);
let world=null;

/* 联机预留：本地同屏 stub（真联机替换 WebRTC/WebSocket Provider）。 */
const NetProvider={ mode:"local", connected:false, connect(){ this.connected=true; }, send(){}, onRemote(){}, describe(){ return "本地同屏（真联机需后端信令，网络层接口已预留）"; } };

const game={
  started:false, over:false, mode:"race",
  players:[], stage:"mode", playersCount:1, selChar:["granny","granny"],
  time:0, items:[], event:null, eventT:0, eventCd:8, windDir:1, lagCd:0,
  camX:0, camZ:0, overReason:""
};

let comfortMode="soft";
let swayRows=COMFORT_PRESETS[comfortMode].rows;
game.setComfort=(mode)=>{ if(!COMFORT_PRESETS[mode])return; comfortMode=mode; swayRows=COMFORT_PRESETS[mode].rows;
  document.querySelectorAll(".cbtn").forEach(b=>b.classList.toggle("on",b.dataset.mode===mode)); };

installPressBridge();          // v14.15：webview 内点击改走 pointerup，菜单/按键不再依赖合成 click
const ui=new UI(game);
const input=new Input();

/* avatar 池：P0 占位几何体；P1 由 loadCharacter 接入精品 GLB。 */
const avatars=new Map();
const dogAvatars=new Map();
function spawnAvatar(ent){
  const def=CHARACTERS[ent.charKey];
  loadCharacter(ent.charKey, def,(res)=>{
    const av=res.placeholder||res.model;
    engine.scene.add(av.root);
    avatars.set(ent, av);
  });
  if(ent.hasDog){
    const dog=buildDog();
    engine.scene.add(dog.root);
    dogAvatars.set(ent, dog);
  }
}
function removeAvatar(ent){ const av=avatars.get(ent); if(av){ engine.scene.remove(av.root); avatars.delete(ent); }
  const dg=dogAvatars.get(ent); if(dg){ engine.scene.remove(dg.root); dogAvatars.delete(ent); } }

function startGame(){
  const plaza=game.mode==="plaza";
  world=plaza?buildPlaza(engine.scene):buildWorld(engine.scene);
  game.players=[];
  const humanCount=game.playersCount===2?2:1;
  for(let s=0;s<humanCount;s++) game.players.push(new Entity(s,game.selChar[s]));
  // 广场乱斗：玩家之外补 AI 老太（1 名护理工 + 若干闲逛老太），环形散开站位
  if(plaza){
    const pool=["granny","climber","dancer","fraud","reversed"];
    for(let i=0;i<PLAZA.NPC_COUNT;i++){
      const key=i===0?"caregiver":i===1?"doggy":pool[Math.floor(Math.random()*pool.length)];
      const e=new Entity(humanCount+i,key);
      e.ai=true; e.aiKind=key==="caregiver"?"caregiver":"wander";
      const ang=(i/PLAZA.NPC_COUNT)*Math.PI*2, r=2.4;
      e.x=Math.cos(ang)*r; e.z=Math.sin(ang)*r;
      e.aiTx=e.x; e.aiTz=e.z;
      game.players.push(e);
    }
  }
  game.items=(world.items||[]).map(s=>({...s, marker:s.marker}));
  game.items.forEach(it=>{ it.taken=false; if(it.marker) it.marker.visible=true; });
  game.time=0; game.over=false; game.event=null; game.eventT=0; game.eventCd=8;
  game.started=true; game.overReason="";
  document.getElementById("menu").style.display="none";
  game.players.forEach(spawnAvatar);
  Tracker.track("run_start",{mode:game.mode,chars:game.selChar.slice(0,humanCount),npcs:PLAZA.NPC_COUNT});
  ui.say(plaza?"广场里人齐了，整活互坑、搭把手！":game.mode==="race"?"沿山路冲线，看谁先登顶！":"省着点体力，关门时间内走到山顶！");
}
game.onStart=startGame;

/* AI 走位：护工优先寻路靠近倒地老太；其余 AI 在广场内随机闲逛。纯走位，不压核心速率公式。 */
function updateAI(ent, dt){
  if(!ent.ai) return;
  const seek=ent.isCaregiver?caregiverSeek(ent, game.players):null;
  if(seek){ ent.aiTx=seek.x; ent.aiTz=seek.z; }
  else{
    ent.aiTimer-=dt;
    if(ent.aiTimer<=0){
      ent.aiTimer=PLAZA.AI_WANDER_T*(0.7+Math.random()*0.6);
      ent.aiTx=(Math.random()*2-1)*PLAZA.BOUND_X*0.8;
      ent.aiTz=(Math.random()*2-1)*PLAZA.BOUND_Z*0.8;
    }
  }
  const dx=ent.aiTx-ent.x, dz=ent.aiTz-ent.z, d=Math.hypot(dx,dz);
  if(d>0.15){ ent.input.axisX=dx/d; ent.input.axisY=dz/d; }
  else{ ent.input.axisX=0; ent.input.axisY=0; }
  ent.input.fast=false; ent.input.cane=false;
}

/* 道具拾取（山路沿用 z 通道口径；广场按 x/z 平面欧氏距离） */
function pickItems(ent){
  const plaza=game.mode==="plaza";
  for(const it of game.items){
    if(it.taken) continue;
    const near = plaza
      ? Math.hypot(ent.x-it.x, ent.z-it.z) < PLAZA.ITEM_RADIUS
      : Math.abs(ent.z-it.z)<1.5 && Math.abs(ent.x-(it.x||0))<2.2;
    if(!near) continue;
    it.taken=true; if(it.marker) it.marker.visible=false;
    if(it.type==="bottle"){ ent.stamina=Math.min(F.STAMINA_MAX,ent.stamina+F.BOTTLE_STAM); ui.flashDelta("保温杯 · 体力 +"+F.BOTTLE_STAM,"#7be8a0");
      const mate=game.players.find(p=>p!==ent); if(mate){ const sh=shareBottle(ent,mate); if(sh){ ui.say("分了半杯保温杯给队友！"); Tracker.track("share",sh); } } }
    else if(it.type==="shoe"){ ent.shoeT=F.SHOE_TIME; ui.flashDelta("防滑鞋套 · 消耗减半","#9fd8ff"); }
    else if(it.type==="basket"){ ent.basketT=1.5; ent.stab.apply(8); ui.flashDelta("菜篮子 · 缓冲提速","#ffd75e"); }
    Tracker.track("item",{type:it.type,slot:ent.slot});
  }
}

/* 随机事件（沿用 v13 口径） */
function triggerEvent(){
  const ev=EVENTS[Math.floor(Math.random()*EVENTS.length)];
  game.event=ev;
  const alive=game.players.filter(p=>!p.out);
  if(ev==="wind"){ game.eventT=2; game.windDir=Math.random()>0.5?1:-1; ui.say("起风咧，扶稳拐杖！"); }
  else if(ev==="rock"){
    game.eventT=1.5;
    if(alive.length){ const t=alive[Math.floor(Math.random()*alive.length)]; t.stab.stability=10; t.stab.refresh(); t.sprainT=3; t.shake=1; ui.say("落石！崴了一下脚！"); }
  }
  else if(ev==="chat"){ game.eventT=1.2; game.players.forEach(p=>p.chatT=1.2); ui.say("撞见老熟人，唠两句……"); }
  Tracker.track("event",{type:ev});
}

function judge(){
  const ps=game.players;
  if(game.mode==="plaza"){
    if(game.time>=PLAZA.PLAZA_TIME){ game.over=true; game.overReason="广场时间到"; }
  }
  else if(game.mode==="race"){ if(ps.some(p=>p.finished)){ game.over=true; game.overReason="登顶"; } }
  else{
    if(ps.every(p=>p.out)){ game.over=true; game.overReason="全员被护工接走"; }
    else if(ps.some(p=>p.finished)){ game.over=true; game.overReason="抵达营地"; }
    else if(game.time>F.HIKE_LIMIT){ game.over=true; game.overReason="关门时间已到"; }
  }
  if(game.over) ui.showResult();
}

/* 输入绑定 */
input.bindJoystick(document.getElementById("joystick"), document.getElementById("knob"));
input.bindHold("bFast", "fast");
input.bindHold("bCane", "cane");
input.bindTap("bSwing", ()=>{ pulse(FEEDBACK.VIBE_TAP); game.players[0]&&game.players[0].stab.swing(); });
input.bindTap("bRaise", ()=>{ pulse(FEEDBACK.VIBE_TAP); game.players[0]&&game.players[0].stab.raise(); });

let last=performance.now();
function frame(now){
  const dt=Math.max(0,Math.min((now-last)/1000,0.05)); last=now;
  if(game.started && !game.over){
    game.time+=dt;
    input.poll(game, dt);
    game.eventCd-=dt;
    if(game.eventCd<=0 && !game.event){ triggerEvent();
      game.eventCd = game.mode==="plaza"
        ? PLAZA.EVENT_CD_MIN+Math.random()*(PLAZA.EVENT_CD_MAX-PLAZA.EVENT_CD_MIN)
        : 8+Math.random()*6; }
    if(game.event){ game.eventT-=dt; if(game.eventT<=0) game.event=null; }
    for(const ent of game.players){
      if(ent.out) continue;
      updateAI(ent, dt);
      ent.update(dt,game);
      updateDog(ent, dt);
      if(game.event==="wind") ent.velX+=game.windDir*0.9*dt;
      pickItems(ent);
    }
    // 群体坑帮：两两互坑 + 互相扶起 + 遛狗奶奶的小狗乱窜轻坑
    const ps=game.players;
    for(let i=0;i<ps.length;i++){
      for(let j=i+1;j<ps.length;j++){
        const ev=bumpBetween(ps[i],ps[j]);
        if(ev){
          ui.flashDelta(ev.actor===ps[i].slot?"撞了一下！":"被撞趔趄！","#f0a13c");
          Tracker.track("bump",ev);
          const victim=ps.find(p=>p.slot===ev.victim); if(victim) pulse(FEEDBACK.VIBE_HURT);
        }
      }
    }
    for(const helper of ps){
      if(helper.out) continue;
      for(const down of ps){
        if(down.out||down===helper) continue;
        const rs=tryRescue(helper,down,dt);
        if(rs){ ui.flashDelta("扶起队友 · 好感 +1","#7be8a0"); Tracker.track("rescue",rs); pulse(FEEDBACK.VIBE_RESCUE); }
      }
    }
    for(const ent of ps){
      if(!ent.hasDog||ent.out) continue;
      const de=dogBump(ent,ps);
      if(de){ ui.flashDelta("小狗乱窜蹭了一下！","#ffd75e"); Tracker.track("dog",de); }
    }
    // 掉队提示：拉开距离时提醒领先者等队友（纯反馈，不改速率；广场模式不提示）
    if(game.mode!=="plaza"){
      game.lagCd=Math.max(0,game.lagCd-dt);
      const lag=checkLag(game.players);
      if(lag && game.lagCd<=0){ ui.say("队友掉队啦，等等 TA！"); game.lagCd=COOP.LAG_CD; Tracker.track("lag",lag); }
    }
    judge();
  }
  const lead=game.mode==="plaza" ? game.players[0] : game.players.slice().sort((a,b)=>b.z-a.z)[0]||game.players[0];
  for(const ent of game.players){
    const moving=Math.hypot(ent.velX,ent.velZ)>0.06;
    updatePose(ent,dt,moving,swayRows);
    const av=avatars.get(ent);
    if(av&&ent._body) applyPose(av,ent._body,ent.pose,dt,ent);
    const dg=dogAvatars.get(ent);
    if(dg){ dg.root.position.set(ent.dogX,0,ent.dogZ); dg.root.rotation.y=Math.atan2(ent.dogX-ent.x,ent.dogZ-ent.z); }
  }
  engine.follow(lead, dt, game.mode==="plaza" ? { back:5.6, height:4.4 } : undefined);
  if(game.started) ui.updateHUD();
  engine.render();
  requestAnimationFrame(frame);
}

ui.renderMenu();
requestAnimationFrame(frame);

/* 调试 / 测试出口 */
window.__game={ game, Entity, NetProvider, characters:CHARACTERS, modes:MODES,
  Tracker, setComfort:game.setComfort, StabilityManager, input, engine, PLAZA, avatars, dogAvatars };
