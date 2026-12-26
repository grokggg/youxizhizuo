/* input.js —— 键盘 / 触屏摇杆 / 动作按钮（沿用 v13 输入口径，不改动手感参数）。 */
import { F, FEEDBACK } from "./config.js";

/* 触屏震动反馈：无 vibrate API（桌面/不支持环境）安全跳过，不抛错。 */
export function pulse(ms){
  if(ms<=0) return;
  try{ if(navigator.vibrate) navigator.vibrate(ms); }catch(e){ /* 忽略 */ }
}

/* 指针点击桥：Android webview 内 onclick 依赖浏览器合成 click，常被全局 touch-action:none、
   首点 focus 抢占或手势判定吞掉，表现为"菜单/按键点不动"（桌面无头点击正常）。
   这里统一改为 pointerup 判定：位移 <=12px 且时长 <=900ms 视为 tap，直接调用元素 onclick；
   随后 600ms 内的同手势合成 click 在捕获阶段被吞掉，避免双触发；键盘回车（detail===0）仍走原生 onclick。 */
export function installPressBridge(root){
  const doc = root || (typeof document !== "undefined" ? document : null);
  if(!doc || doc.__pressBridgeInstalled) return;
  doc.__pressBridgeInstalled = true;
  const SEL = "[onclick],.opt,.mbtn,.cbtn,#again,#helpBtn";
  const hit = e => { const t = e.target; return (t && t.closest) ? t.closest(SEL) : null; };
  let pid = null, sx = 0, sy = 0, st = 0, el0 = null, suppressUntil = 0;
  doc.addEventListener("pointerdown", e => {
    const el = hit(e); if(!el) return;
    pid = e.pointerId; sx = e.clientX; sy = e.clientY; st = performance.now(); el0 = el;
    try{ if(el.focus) el.focus({ preventScroll: true }); }catch(_e){ /* 不可聚焦元素忽略 */ }
  }, true);
  const clear = () => { pid = null; el0 = null; };
  doc.addEventListener("pointerup", e => {
    if(pid === null || e.pointerId !== pid) return;
    const el = el0;
    const moved = Math.hypot(e.clientX - sx, e.clientY - sy) > 12;
    const slow = performance.now() - st > 900;
    clear();
    if(!el || moved || slow || typeof el.onclick !== "function") return;
    suppressUntil = performance.now() + 600;
    try{ el.onclick(e); }catch(err){ console.error("[pressBridge]", err); }
  }, true);
  doc.addEventListener("pointercancel", clear, true);
  doc.addEventListener("click", e => {
    if(performance.now() > suppressUntil) return;
    const el = hit(e); if(!el) return;
    e.stopPropagation(); e.preventDefault();
  }, true);
}

export class Input {
  constructor(){
    this.keys={};
    this.joyId=-1; this.ax=0; this.ay=0; this._knob=null;
    this._hold={ fast:false, cane:false };   // 触屏按住键状态（输入层维护，松开/丢捕获兜底复位）
    this._lastTap={};                          // 动作键节流时间戳
    this._keyActCd=0;                          // 桌面键盘动作键节流
    this._bindKeys();
  }
  _bindKeys(){
    const PREVENT=new Set(["arrowup","arrowdown","arrowleft","arrowright"," ","spacebar"]);
    window.addEventListener("keydown",e=>{
      const k=e.key.toLowerCase();
      if(PREVENT.has(k)) e.preventDefault();
      this.keys[k]=true;
    },{passive:false});
    window.addEventListener("keyup",e=>{ this.keys[e.key.toLowerCase()]=false; });
    window.addEventListener("blur",()=>{ for(const k in this.keys) this.keys[k]=false; });
  }
  /* 摇杆绑定（P1） */
  bindJoystick(joyEl, knobEl){
    this._knob=knobEl;
    const JR=66, KR=39;
    const move=(cx,cy)=>{
      const r=joyEl.getBoundingClientRect();
      let ax=(cx-(r.left+r.width/2))/JR, ay=-(cy-(r.top+r.height/2))/JR;
      const l=Math.hypot(ax,ay); if(l>1){ax/=l;ay/=l;}
      this.ax=ax; this.ay=ay;
      knobEl.style.transform=`translate(${ax*KR}px,${-ay*KR}px)`;
    };
    joyEl.addEventListener("pointerdown",e=>{ if(this.joyId!==-1)return; this.joyId=e.pointerId; joyEl.setPointerCapture(e.pointerId); move(e.clientX,e.clientY); });
    joyEl.addEventListener("pointermove",e=>{ if(e.pointerId===this.joyId) move(e.clientX,e.clientY); });
    const up=e=>{ if(e.pointerId===this.joyId) this.joyId=-1; };
    joyEl.addEventListener("pointerup",up); joyEl.addEventListener("pointercancel",up);
  }
  /* 松手后摇杆轴向平滑回中（输入层滤波，不改实体速率公式）。 */
  _joyReturn(dt){
    if(this.joyId!==-1) return;
    const k=Math.min(1, dt*FEEDBACK.JOY_RETURN_K);
    this.ax-=this.ax*k; this.ay-=this.ay*k;
    if(Math.abs(this.ax)<0.01) this.ax=0;
    if(Math.abs(this.ay)<0.01) this.ay=0;
    if(this._knob) this._knob.style.transform=`translate(${this.ax*39}px,${-this.ay*39}px)`;
  }
  bindHold(id, key){
    const el=document.getElementById(id), ids=new Set();
    const down=e=>{ ids.add(e.pointerId); try{ el.setPointerCapture(e.pointerId); }catch(_){} el.classList.add("down"); this._hold[key]=true; };
    const release=e=>{ if(e && !ids.delete(e.pointerId))return; if(ids.size===0){ el.classList.remove("down"); this._hold[key]=false; } };
    el.addEventListener("pointerdown",down);
    el.addEventListener("pointerup",e=>release(e));
    el.addEventListener("pointercancel",e=>release(e));
    // 指针捕获丢失/移出兜底：避免松手事件漏发导致按键状态卡住
    el.addEventListener("lostpointercapture",()=>{ ids.clear(); el.classList.remove("down"); this._hold[key]=false; });
  }
  bindTap(id, fn, cd=FEEDBACK.TAP_CD){
    const el=document.getElementById(id); let last=0;
    el.addEventListener("pointerdown",e=>{
      const now=performance.now();
      if(now-last < cd*1000) return;   // 防抖：间隔内的重复手势不重复扣稳度
      last=now; el.classList.add("down"); fn();
    });
    const up=()=>el.classList.remove("down");
    el.addEventListener("pointerup",up); el.addEventListener("pointercancel",up);
  }
  poll(game, dt=0.016){
    const p1=game.players[0];
    this._joyReturn(dt);
    if(p1){
      let ax=0,ay=0;
      const k=this.keys;
      if(k["a"])ax-=1; if(k["d"])ax+=1;
      if(k["w"])ay+=1; if(k["s"])ay-=1;
      // 摇杆叠加（触屏）
      ax+=this.ax; ay+=this.ay;
      const mag=Math.hypot(ax,ay); if(mag>1){ax/=mag;ay/=mag;}
      p1.input.axisX=ax; p1.input.axisY=ay;
      p1.input.fast=!!k["shift"]||this._hold.fast;
      p1.input.cane=!!k[" "]||this._hold.cane;
      this._keyActCd=Math.max(0,this._keyActCd-dt);
      if(k["j"] && this._keyActCd<=0){ p1.stab.swing(); this._keyActCd=FEEDBACK.TAP_CD; }
      else if(k["k"] && this._keyActCd<=0){ p1.stab.raise(); this._keyActCd=FEEDBACK.TAP_CD; }
      if(k["q"]) p1.useSkill();
    }
    const p2=game.players[1];
    if(p2){
      let ax=0,ay=0;
      const k=this.keys;
      if(k["arrowleft"])ax-=1; if(k["arrowright"])ax+=1;
      if(k["arrowup"])ay+=1; if(k["arrowdown"])ay-=1;
      p2.input.axisX=ax; p2.input.axisY=ay;
      p2.input.fast=false; p2.input.cane=(p2.stab.stability<30);
    }
  }
}
