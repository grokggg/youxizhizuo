/* entity.js —— 实体玩法与姿态数据输出（从 v13 原样迁移；渲染层只读取输出，不反改数值）。 */
import { F, CHARACTERS, MOVEMENT, FEEDBACK, PLAZA, ANIM, groundY } from "./config.js";
import { StabilityManager, Tracker } from "./state.js";

export class Entity {
  constructor(slot, charKey){
    this.slot=slot; this.charKey=charKey; this.def=CHARACTERS[charKey]; this.mods=this.def.mods;
    this.stab=new StabilityManager(this.mods.maxStab);
    this.x=0; this.z=0; this.velX=0; this.velZ=0; this.elapsed=0; this.finished=false; this.out=false;
    this.stamina=F.STAMINA_MAX;
    this.input={axisX:0,axisY:0,fast:false,cane:false};
    this.sprainT=0; this.fraudT=0; this.fraudCd=0; this.danceT=0; this.shoeT=0; this.basketT=0;
    this.revT=0; this.revClock=Math.random()*F.REV_CYCLE; this.skillCd=0; this.chatT=0;
    // 坑帮社交统计与冷却（v14 新增，纯局内内存）
    this.bumpCd=0; this.helpHold=0; this.helpCount=0; this.hateCount=0; this.bumpCount=0; this.helped=false;
    this.pose={pitch:0,caneLift:0,caneSwing:0,sink:0,armL:0,armR:0,legL:0,legR:0,bob:0,caneOut:0,sway:0,twist:0,hipX:0,headNod:0};
    this.swingPose=0; this.raisePose=0; this.recoverPose=0;
    this.walkPhase=0; this.swayPhase=0; this.walkBlend=0; this.calmFactor=1; this.yawOffset=0; this.yaw=0;
    this._mark=0; this.shake=0; this.maxSpeed=0; this.faceHappyT=0; this.hurtFaceT=0; this.helpFaceT=0;
    // AI / 护理工 / 小狗 / 出片分（v14.9 广场乱斗；纯局内内存，不碰冻结公式）
    this.ai=false; this.aiKind="wander"; this.aiTx=0; this.aiTz=0; this.aiTimer=0;
    this.isCaregiver = charKey==="caregiver";
    this.hasDog = charKey==="doggy";
    this.dogX=0; this.dogZ=0; this.dogTx=0; this.dogTz=0; this.dogTimer=0; this.dogCd={};
    this.score=0;
    this._body=null;
  }
  get locked(){ return this.stab.locked; }
  get sprained(){ return this.sprainT>0; }
  get fraudActive(){ return this.fraudT>0; }
  get revActive(){ return this.revT>0; }
  get dancing(){ return this.danceT>0; }
  useSkill(){
    if(this.skillCd>0 || this.locked || this.fraudActive) return;
    const skill=this.def.skill;
    if(skill==="dash"){ this.basketT=Math.max(this.basketT,1.2); this.skillCd=4; Tracker.track("skill",{k:"dash",slot:this.slot}); }
    else if(skill==="dance"){ this.danceT=F.DANCE_TIME; this.skillCd=5; Tracker.track("skill",{k:"dance",slot:this.slot}); }
    else if(skill==="fraud"){ if(this.fraudCd<=0){ this.fraudT=F.FRAUD_TIME; this.fraudCd=F.FRAUD_CD; this.skillCd=1; Tracker.track("skill",{k:"fraud",slot:this.slot}); } }
  }
  update(dt, g){
    const sm=this.stab, m=this.mods;
    this.sprainT=Math.max(0,this.sprainT-dt); this.fraudT=Math.max(0,this.fraudT-dt);
    this.fraudCd=Math.max(0,this.fraudCd-dt); this.danceT=Math.max(0,this.danceT-dt);
    this.shoeT=Math.max(0,this.shoeT-dt); this.basketT=Math.max(0,this.basketT-dt);
    this.skillCd=Math.max(0,this.skillCd-dt); this.chatT=Math.max(0,this.chatT-dt);
    this.bumpCd=Math.max(0,this.bumpCd-dt);
    this.faceHappyT=Math.max(0,this.faceHappyT-dt);
    this.hurtFaceT=Math.max(0,this.hurtFaceT-dt);
    this.helpFaceT=Math.max(0,this.helpFaceT-dt);
    if(this.charKey==="reversed"){
      this.revClock+=dt;
      if(this.revClock>=F.REV_CYCLE){ this.revClock=0; this.revT=F.REV_WIN; }
      this.revT=Math.max(0,this.revT-dt);
    }
    const inp=this.input;
    let ax=inp.axisX, ay=inp.axisY;
    if(this.revActive){ ax=-ax; ay=-ay; }
    const mag=Math.hypot(ax,ay); if(mag>1){ax/=mag;ay/=mag;}
    if(Math.abs(ax)<MOVEMENT.DEADZONE) ax=0;
    if(Math.abs(ay)<MOVEMENT.DEADZONE) ay=0;
    const blocked=this.locked || this.fraudActive || this.chatT>0;
    let cap=(inp.fast?F.FAST_SPEED:F.WALK_SPEED)*m.speedK;
    if(this.revActive) cap*=F.REV_SPEED_K;
    if(this.basketT>0) cap*=1.15;
    if(this.sprained) cap*=F.SPRAIN_SPEED_K;
    if(inp.cane) cap=F.WALK_SPEED*MOVEMENT.CANE_MOVE_K;
    let tVX=0,tVZ=0;
    if(!blocked){ tVX=-ax*cap*MOVEMENT.LATERAL_K; tVZ=ay*cap; }
    const hasInput=!blocked && (Math.abs(ax)>0||Math.abs(ay)>0);
    const mK=Math.min(1,dt*(hasInput?MOVEMENT.ACCEL_ON:MOVEMENT.ACCEL_OFF));
    this.velX+=(tVX-this.velX)*mK; this.velZ+=(tVZ-this.velZ)*mK;
    const plaza = g.mode==="plaza";
    const bX=plaza?PLAZA.BOUND_X:2.5, bZmin=plaza?-PLAZA.BOUND_Z:0, bZmax=plaza?PLAZA.BOUND_Z:F.TOTAL;
    this.x=Math.max(-bX,Math.min(bX,this.x+this.velX*dt));
    this.z=Math.max(bZmin,Math.min(bZmax,this.z+this.velZ*dt));
    const curV=Math.hypot(this.velX,this.velZ);
    const moving=curV>0.06;
    if(curV>this.maxSpeed) this.maxSpeed=curV;

    const stamDrain = inp.fast?F.STAMINA_FAST:F.STAMINA_SLOW;
    const resting=!moving || this.locked || this.fraudActive || this.chatT>0;
    if(!resting) this.stamina=Math.max(0,this.stamina-stamDrain*dt);
    else if(!this.locked && !this.fraudActive && this.chatT<=0) this.stamina=Math.min(F.STAMINA_MAX,this.stamina+F.STAMINA_REGEN*dt);

    const drainK=m.drainK*(this.shoeT>0?0.5:1);
    const recoverK=m.recoverK;
    sm.updateTerrain(this.z);
    sm.simulate(dt, moving, inp.fast, inp.cane, drainK, recoverK);
    if(this.dancing){ sm.apply(6*dt*recoverK); }
    if(inp.cane && sm.state===3){ sm.rescueTap(); }
    if(sm.fallStarted){ this.shake=1; Tracker.track("fall",{falls:sm.falls,slot:this.slot}); }
    if(sm.savedEvent){ this.recoverPose=1; this.shake=0.45; }

    const MARKS=[30,60,90], MSG=["已走完四分之一，稳住！","过半程啦，接着爬！","最后三分之一，冲顶！"];
    if(this._mark<MARKS.length && this.z>=MARKS[this._mark]){ Tracker.track("milestone",{at:MARKS[this._mark],slot:this.slot}); this._mark++; }

    if(this.z>=F.TOTAL){ this.z=F.TOTAL; this.finished=true; }
    this.elapsed+=dt;
    if(g.mode==="hike" && this.stamina<=0 && !this.out){ this.out=true; }
  }
}

/* 小狗乱窜：围绕主人附近随机选点小跑，位置供渲染层套用；冲撞判定在 social.dogBump。
 * 纯走位逻辑，不改任何老太稳度/耐力口径。 */
export function updateDog(ent, dt){
  if(!ent.hasDog) return;
  ent.dogTimer=Math.max(0,ent.dogTimer-dt);
  const dx=ent.dogTx-ent.dogX, dz=ent.dogTz-ent.dogZ;
  const near=Math.hypot(dx,dz)<0.18;
  if(ent.dogTimer<=0 || near){
    ent.dogTimer=PLAZA.DOG.RETARGET*(0.7+Math.random()*0.6);
    const ang=Math.random()*Math.PI*2, rad=0.5+Math.random()*1.0;
    ent.dogTx=Math.max(-PLAZA.BOUND_X,Math.min(PLAZA.BOUND_X,ent.x+Math.cos(ang)*rad));
    ent.dogTz=Math.max(-PLAZA.BOUND_Z,Math.min(PLAZA.BOUND_Z,ent.z+Math.sin(ang)*rad));
  }
  const ddx=ent.dogTx-ent.dogX, ddz=ent.dogTz-ent.dogZ;
  const d=Math.hypot(ddx,ddz);
  if(d>0.02){
    const sp=PLAZA.DOG.SPEED*dt;
    ent.dogX+=ddx/d*sp; ent.dogZ+=ddz/d*sp;
  }
  for(const k in ent.dogCd) ent.dogCd[k]=Math.max(0,ent.dogCd[k]-dt);
}

/* 姿态计算：输出 ent._body（位置/倾角/起伏）与 ent.pose（关节摆动），供渲染层套用。 */
export function updatePose(ent, dt, moving, swayRows){
  const sm=ent.stab, pose=ent.pose;
  const cfg=swayRows[sm.state];
  ent.swayPhase+=dt*cfg.freqHz*Math.PI*2;
  const tilt=cfg.ampDeg*Math.PI/180*Math.sin(ent.swayPhase)*(ent.calmFactor);
  const curV=Math.hypot(ent.velX,ent.velZ);
  const vRatio=curV<=0.01?0:Math.max(0,Math.min(1,(curV-F.WALK_SPEED)/(F.FAST_SPEED-F.WALK_SPEED)));
  const stepFreq=ANIM.STEP_FREQ_MIN+vRatio*ANIM.STEP_FREQ_RANGE;
  const stepAmp=ANIM.STEP_AMP_MIN+vRatio*ANIM.STEP_AMP_RANGE;
  ent.walkPhase+=dt*stepFreq;
  // 步态幅度平滑趋近 0/1：启停不再硬切一顿；非移动时步态衰减、待机呼吸接管
  const targetBlend=moving?1:0;
  ent.walkBlend+=(targetBlend-ent.walkBlend)*Math.min(1,dt*ANIM.BLEND_K);
  const blend=ent.walkBlend;
  const imbalance=sm.state===3?1:sm.state===2?0.6:sm.state===1?0.18:0;
  const armAmp=stepAmp*(1+imbalance*1.1);
  const fragK=sm.state===3?0.5:1;
  const swing=Math.sin(ent.walkPhase), ws=Math.cos(ent.walkPhase);
  let legL=swing*stepAmp*fragK*blend, legR=-legL;
  let armL=-swing*armAmp*ANIM.ARM_K*blend, armR=-armL;
  // 重心左右转移 + 躯干扭转 + 胯部侧移 + 头点（随步态周期；占位骨架先把重心做顺）
  const weightShift=ws*ANIM.WEIGHT_SHIFT*blend;
  const twist=swing*ANIM.TWIST*blend;
  const hipX=ws*0.03*blend;
  const headNod=swing*0.02*blend;
  let tPitch=0,tSink=0,tCaneLift=0,tCaneSwing=0,tArmL=0,tArmR=0,tCaneOut=0;
  let pitch=0,sink=0,fallK=0;
  if(sm.state===4){
    const fp=Math.min(1,sm.fallElapsed/F.FALL_SLOWMO), e=1-Math.pow(1-fp,3);
    fallK=e; pitch=-1.35*e; sink=0.38*e;
  }
  ent.swingPose=Math.max(0,ent.swingPose-dt*3); ent.raisePose=Math.max(0,ent.raisePose-dt*3);
  ent.recoverPose=Math.max(0,ent.recoverPose-dt*2.2);
  const slopeLean=sm.terrain===1?0.06:0;
  const leanBase=0.03+vRatio*0.11+slopeLean+imbalance*0.13;
  const raiseHold=sm.raiseTimer>0;
  const inp=ent.input;
  if(sm.state===4){
    legL=0.34*fallK; legR=0.28*fallK;
    tArmL=-0.5*fallK; tArmR=-0.5*fallK; tCaneOut=0.7*fallK; tSink=0.38*fallK;
  }else if(ent.fraudActive){
    tSink=0.30*ent.fraudT/F.FRAUD_TIME; legL=0.2*ent.fraudT; legR=0.16*ent.fraudT; tArmL=tArmR=-0.4;
  }else if(ent.dancing){
    tArmL=tArmR=-0.6; tCaneSwing=Math.sin(ent.walkPhase*3)*0.2; tPitch=0.04;
  }else if(inp.cane){
    tSink=0.03+imbalance*0.03;
    legL=swing*stepAmp*0.4*fragK*blend; legR=-legL;
    tArmL=tArmR=-0.35-imbalance*0.2; tCaneLift=-0.03; tCaneSwing=swing*ANIM.CANE_SWING;
  }else if(raiseHold||ent.raisePose>0){ tPitch=0.05; legL=legR=0; tArmL=tArmR=-2.4; tCaneLift=1.10; tCaneSwing=0.18; }
  else if(ent.swingPose>0){ tPitch=-0.20; tArmR=0.9; tCaneSwing=0.18; }
  else if(moving){ tPitch=-leanBase; tArmL=armL; tArmR=armR; tCaneSwing=ANIM.CANE_SWING*(0.6+vRatio*0.4); }
  else if(imbalance>0){ tPitch=-leanBase; tArmL=tArmR=-0.5-imbalance*0.3; }
  const staggerSwing=sm.state===3?Math.sin(ent.walkPhase*2.2)*0.13:0;
  if(sm.state===3) tSink=Math.max(tSink,0.09);
  const sideLean=sm.state===3?0.10:sm.state===2?0.05:0;
  const leanWave=Math.sin(ent.walkPhase*1.7)*sideLean*ent.calmFactor;
  const recoverBob=ent.recoverPose*0.06;
  const k=Math.min(1,dt*10);
  pose.pitch+=(tPitch-pose.pitch)*k; pose.sink+=(tSink-pose.sink)*k;
  pose.caneLift+=(tCaneLift-pose.caneLift)*k; pose.caneSwing+=(tCaneSwing-pose.caneSwing)*k;
  pose.armL+=(tArmL-pose.armL)*k; pose.armR+=(tArmR-pose.armR)*k;
  pose.legL+=(legL-pose.legL)*k; pose.legR+=(legR-pose.legR)*k;
  pose.caneOut+=(tCaneOut-pose.caneOut)*k;
  pose.bob+=((Math.abs(ws)*(ANIM.BOB_MIN+vRatio*ANIM.BOB_RANGE)*blend+recoverBob)-pose.bob)*k;
  pose.sway+=(weightShift-pose.sway)*k;
  pose.twist+=(twist-pose.twist)*k;
  pose.hipX+=(hipX-pose.hipX)*k;
  pose.headNod+=(headNod-pose.headNod)*k;
  const roll=tilt+weightShift+ent.input.axisX*0.08+staggerSwing+leanWave;
  // 朝向：按水平移动方向平滑转身，静止时保持当前朝向，不再固定死朝向
  let targetYaw=ent.yaw;
  if(curV>0.05) targetYaw=Math.atan2(ent.velX,ent.velZ);
  let dy=targetYaw-ent.yaw; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
  ent.yaw+=dy*Math.min(1,dt*8);
  ent._body={x:ent.x,y:groundY(ent.z)-sink-pose.sink-pose.bob,z:ent.z,pitch:pitch+pose.pitch,roll,fallK,tilt,vRatio,curV,yaw:ent.yaw};
}
