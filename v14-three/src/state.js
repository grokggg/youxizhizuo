/* state.js —— 稳度状态机 / 埋点 / 本地纪录（从 v13 原样迁移，口径零改动）。 */
import { F, TERRAIN_SEGMENTS, DASH_CONFIG, BEST_KEY } from "./config.js";

export const FEATURE_HOOKS = { onInput: [], onStabilityChanged: [], onStateChanged: [] };

/* 埋点骨架：MVP 仅写内存数组，预留后续替换为平台 SDK；不采集设备信息、不上传。 */
export const Tracker = {
  events: [],
  track(event, payload){ this.events.push({ event, t: performance.now(), payload: payload || {} }); }
};

/* 本地最高纪录：仅存 localStorage；最佳=用时最短，并列时摔倒更少者优；读取失败兜底为空。 */
export const BestRecord = {
  load(){ try{ return JSON.parse(localStorage.getItem(BEST_KEY)) || null; }catch(e){ return null; } },
  save(rec){ try{ localStorage.setItem(BEST_KEY, JSON.stringify(rec)); }catch(e){} },
  isBetter(time, falls){ const b=this.load(); if(!b) return true; return time<b.time || (Math.abs(time-b.time)<1e-3 && falls<b.falls); }
};

export class StabilityManager {
  constructor(maxStab){ this.maxStab=maxStab||F.MAX; this.reset(); }
  reset(){
    this.stability=this.maxStab; this.state=0; this.terrain=0; this.fallElapsed=0; this.struggleTimer=-1;
    this.falls=0; this.saves=0; this.fallStarted=false; this.fallFinished=false; this.savedEvent=false;
    this.swingTimer=0; this.raiseTimer=0;
    this.guarded=false;
  }
  setGuarded(on){ this.guarded=!!on; if(on) this.struggleTimer=-1; }
  get mult(){ return TERRAIN_SEGMENTS[this.terrain].mult; }
  get locked(){ return this.state === 4; }
  get slowMotion(){ return this.state === 4 && this.fallElapsed < F.FALL_SLOWMO; }
  get fallRemaining(){ return Math.max(0, F.FALL_LOCK - this.fallElapsed); }
  getState(v){
    if(v <= F.MIN + 0.0001) return 4;
    if(v >= F.TH_STABLE) return 0;
    if(v >= F.TH_SLIGHT) return 1;
    if(v >= F.TH_HEAVY) return 2;
    return 3;
  }
  updateTerrain(z){
    const i = TERRAIN_SEGMENTS.findIndex(s => z < s.untilZ);
    this.terrain = i < 0 ? TERRAIN_SEGMENTS.length - 1 : i;
  }
  rate(moving, fast, cane, drainK=1, recoverK=1){
    if(cane) return F.CANE_RECOVER*recoverK;
    if(!moving) return 0;
    let d=(fast ? -F.FAST_DRAIN : -F.SLOW_DRAIN) * this.mult * drainK;
    if(this.raiseTimer>0) d*=F.RAISE_DRAIN_K;
    return d;
  }
  simulate(dt, moving, fast, cane, drainK=1, recoverK=1){
    this.fallStarted=this.fallFinished=this.savedEvent=false;
    if(dt <= 0) return;
    if(this.state === 4){ this.advanceFall(dt); return; }
    const breathing=this.swingTimer>0, steadying=this.raiseTimer>0;
    if(this.swingTimer>0) this.swingTimer=Math.max(0,this.swingTimer-dt);
    if(this.raiseTimer>0) this.raiseTimer=Math.max(0,this.raiseTimer-dt);
    const effMoving = !cane && moving && !steadying;
    let rate=this.rate(effMoving, effMoving && fast, cane, drainK, recoverK);
    if(breathing && !cane) rate += F.SWING_REC*recoverK;
    this.apply(rate * dt);
    if(this.state === 4) return;
    if(this.state === 3){
      if(this.struggleTimer < 0) this.struggleTimer = 0;
      this.struggleTimer += dt;
      if(this.struggleTimer >= F.STRUGGLE) this.beginFall();
    } else this.struggleTimer = -1;
  }
  swing(){ if(!this.locked){ this.apply(-F.SWING_COST); this.swingTimer=F.SWING_WIN; } }
  raise(){ if(!this.locked){ this.apply(-F.RAISE_COST); this.raiseTimer=F.RAISE_WIN; } }
  rescueTap(){
    if(this.state !== 3 || this.struggleTimer < 0) return false;
    this.stability = F.RESCUED; this.struggleTimer = -1; this.refresh(); return true;
  }
  apply(d){
    this.stability = Math.max(F.MIN, Math.min(this.maxStab, this.stability + d));
    if(this.guarded){
      this.stability = Math.max(this.stability, DASH_CONFIG.SAFE_FLOOR);
      this.struggleTimer = -1;
    }
    if(this.stability <= F.MIN + 0.0001){ this.beginFall(); return; }
    for(const h of FEATURE_HOOKS.onStabilityChanged) h(this.stability, this);
    this.refresh();
  }
  refresh(){
    const p=this.state, n=this.getState(this.stability);
    if(n === p) return;
    this.state = n;
    if(p === 3 && n !== 4){ this.saves++; this.savedEvent=true; }
    for(const h of FEATURE_HOOKS.onStateChanged) h(p, n, this);
  }
  beginFall(){
    this.stability=0; this.state=4; this.fallElapsed=0; this.struggleTimer=-1;
    this.swingTimer=0; this.raiseTimer=0;
    this.falls++; this.fallStarted=true;
  }
  advanceFall(dt){
    this.fallElapsed += dt;
    if(this.fallElapsed < F.FALL_LOCK) return;
    this.fallElapsed = F.FALL_LOCK;
    this.stability = F.RECOVERED; this.state = this.getState(F.RECOVERED);
    this.struggleTimer = -1; this.fallFinished = true;
  }
}
