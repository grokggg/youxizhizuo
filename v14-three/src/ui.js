/* ui.js —— 菜单 / HUD / 结算（沿用 v13 文案与口径；DOM 结构对齐 index.html）。 */
import { F, CHARACTERS, CHAR_ORDER, MODES, STATE_NAME, TERRAIN_SEGMENTS, groundY, PLAZA } from "./config.js";
import { BestRecord, Tracker } from "./state.js";
import { resolveTitle } from "./social.js";

const $=id=>document.getElementById(id);
function fmt(s){const m=Math.floor(s/60);return String(m).padStart(2,"0")+":"+(s-m*60).toFixed(1).padStart(4,"0");}
function gradeRun(time, falls){
  if(falls<=0 && time<=F.GRADE_S_T) return {label:"S", words:"如履平地，老太成精了！"};
  if(falls<=0 && time<=F.GRADE_A_T) return {label:"A", words:"稳当登顶，没摔一跤！"};
  if(falls<=1) return {label:"B", words:"踉踉跄跄，总算上来了。"};
  return {label:"C", words:"连滚带爬，下回慢点儿！"};
}

export class UI {
  constructor(game){
    this.game=game; this.selSlot=0;
    this.menuOptions=$("menuOptions"); this.menuStep=$("menuStep"); this.menuHint=$("menuHint");
    this.btnBack=$("menuBack"); this.btnStart=$("menuStart");
    this._bind();
  }
  say(t){ const el=$("bubble"); el.textContent=t; el.classList.add("show");
    clearTimeout(this._t); this._t=setTimeout(()=>el.classList.remove("show"),1800); }
  showAlert(t,color){ const el=$("alert"); if(!t){ el.style.display="none"; return; }
    el.textContent=t; el.style.background=color; el.style.display="block"; }
  flashDelta(text,color){ const el=$("delta"); el.textContent=text; el.style.color=color; el.style.opacity="1";
    clearTimeout(this._dt); this._dt=setTimeout(()=>el.style.opacity="0",900); }

  _optCard(key,name,desc,color,sel){
    const d=document.createElement("div"); d.className="opt"+(sel?" sel":"");
    const sw=color?`<div class="char-swatch" style="background:rgb(${color[0]*255|0},${color[1]*255|0},${color[2]*255|0})"></div>`:"";
    d.innerHTML=sw+`<div class="opt-name">${name}</div><div class="opt-desc">${desc}</div>`;
    return d;
  }

  renderMenu(){
    const g=this.game;
    this.menuOptions.innerHTML=""; this.selSlot=Math.min(this.selSlot,g.playersCount-1);
    if(g.stage==="mode"){
      this.menuStep.textContent="① 选择模式"; this.menuHint.textContent="竞速比冲线评级；生存比耐力与关门时间。";
      Object.values(MODES).forEach(m=>{
        const c=this._optCard(m.key,m.name,m.goal,null,g.mode===m.key);
        c.onclick=()=>{ g.mode=m.key; this.renderMenu(); };
        this.menuOptions.appendChild(c);
      });
      this.btnBack.style.display="none"; this.btnStart.disabled=false; this.btnStart.textContent="下一步";
    }else if(g.stage==="count"){
      this.menuStep.textContent="② 几个人玩（本地同屏）";
      this.menuHint.textContent=g.mode==="plaza"
        ? "本地 1–2 人同屏，其余 AI 老太会加入广场乱斗。"
        : "双人共用一台设备：P1 用 WASD+Shift+空格+Q，P2 用方向键+回车。";
      [["1","单人","一个人慢慢爬"],["2","双人本地","同屏互相比拼"]].forEach(([n,nm,ds])=>{
        const c=this._optCard(n,nm,ds,null,g.playersCount===+n);
        c.onclick=()=>{ g.playersCount=+n; this.renderMenu(); };
        this.menuOptions.appendChild(c);
      });
      this.btnBack.style.display=""; this.btnStart.disabled=false; this.btnStart.textContent="下一步";
    }else{
      this.menuStep.textContent=(this.selSlot===0?"③ 选 P1 老太":"④ 选 P2 老太");
      this.menuHint.textContent="特性影响平衡、速度、消耗与主动技；配色即外观。";
      CHAR_ORDER.forEach(k=>{
        const def=CHARACTERS[k];
        const c=this._optCard(k,def.name,def.title,def.coat,g.selChar[this.selSlot]===k);
        c.onclick=()=>{ g.selChar[this.selSlot]=k; this.renderMenu(); };
        this.menuOptions.appendChild(c);
      });
      this.btnBack.style.display=""; this.btnStart.disabled=false;
      this.btnStart.textContent=(g.playersCount===2 && this.selSlot===0)?"下一步 · 选 P2":"开始爬山";
    }
  }

  _bind(){
    this.btnBack.onclick=()=>{
      const g=this.game;
      if(g.stage==="char"){ if(this.selSlot===1){ this.selSlot=0; this.renderMenu(); } else g.stage="count"; }
      else if(g.stage==="count"){ g.stage="mode"; }
      this.renderMenu();
    };
    this.btnStart.onclick=()=>{
      const g=this.game;
      if(g.stage==="mode"){ g.stage="count"; this.renderMenu(); }
      else if(g.stage==="count"){ g.stage="char"; this.selSlot=0; this.renderMenu(); }
      else if(g.stage==="char"){
        if(g.playersCount===2 && this.selSlot===0){ this.selSlot=1; this.renderMenu(); }
        else this.game.onStart();
      }
    };
    $("helpBtn").onclick=()=>{ const b=$("helpBox"); b.style.display=b.style.display==="block"?"none":"block"; };
    $("again").onclick=()=>{
      const g=this.game;   // v14.15 修复：原实现引用未声明的 g，点击「再来一局」抛 ReferenceError 卡在结算页
      $("result").style.display="none"; $("menu").style.display="flex";
      g.started=false; g.players=[]; g.stage="mode"; this.renderMenu();
    };
    document.querySelectorAll(".cbtn").forEach(b=>b.onclick=()=>this.game.setComfort(b.dataset.mode));
  }

  showResult(){
    const g=this.game, ps=g.players.slice();
    $("rHead").textContent=g.mode==="plaza"?"广场散场 · 出片结算":"登顶完成";
    $("rSpeedLabel").textContent=g.mode==="plaza"?"出片分":"最快速度";
    // 名次：山路先看是否冲线再比里程；广场乱斗按出片分排名
    if(g.mode==="plaza") ps.sort((a,b)=>b.score-a.score);
    else ps.sort((a,b)=> (b.finished-a.finished) || (b.z-a.z));
    const winner=ps[0], p=ps[0];
    const time=p.elapsed, falls=p.stab.falls, saves=p.stab.saves;
    const multi=ps.length>1;
    const gr=g.mode==="race"?gradeRun(time,falls):{label:g.overReason==="抵达营地"?"A":"C",words:g.overReason};
    let isBest=false;
    if(!multi && g.mode==="race" && p.finished){ isBest=BestRecord.isBetter(time,falls); if(isBest) BestRecord.save({time,falls}); }
    const best=BestRecord.load();
    const title=resolveTitle(p);
    $("rTime").textContent=fmt(time);
    $("rFalls").textContent=falls;
    $("rSaves").textContent=saves;
    $("rHelp").textContent=p.helpCount+" / "+p.hateCount;
    $("rSpeed").textContent=g.mode==="plaza" ? ("出片分 "+p.score) : (p.maxSpeed||0).toFixed(1)+" m/s";
    $("rTitle").textContent=title?title.title:"平平无奇";
    $("rBest").textContent=best?fmt(best.time)+" · 倒"+best.falls+(isBest?" ★":""):"--";
    if(g.mode==="plaza"){
      const meIdx=ps.findIndex(e=>e.slot===0);
      $("rGrade").textContent="第 "+(meIdx+1)+" 名";
      $("rGradeWord").textContent=ps.map((e,i)=>{ const t=resolveTitle(e); return `#${i+1} ${CHARACTERS[e.charKey].name} · ${e.score}分${t?" · "+t.title:""}`; }).join("　");
    }else if(multi){
      const names=ps.map((e,i)=>{ const t=resolveTitle(e); return `P${e.slot+1} ${CHARACTERS[e.charKey].name}${e.finished?" · 到顶":" · "+e.z.toFixed(0)+"m"}${t?" · "+t.title:""}`; });
      $("rGrade").textContent="P"+(winner.slot+1)+" 胜";
      $("rGradeWord").textContent=names.join("　");
    }else{
      $("rGrade").textContent=gr.label; $("rGradeWord").textContent=gr.words;
    }
    $("rGrade").style.color=gr.label==="S"?"#ffd75e":gr.label==="A"?"#7be8a0":gr.label==="B"?"#f0a13c":"#9aa7b0";
    $("result").style.display="flex";
    Tracker.track("finish",{mode:g.mode,time:+time.toFixed(1),falls,reason:g.overReason,
      help:p.helpCount, hated:p.hateCount, bumped:p.bumpCount, score:p.score});
  }

  updateHUD(){
    const g=this.game, p=g.players[0]; if(!p) return;
    $("tTime").textContent=fmt(p.elapsed);
    $("tDist").textContent=p.z.toFixed(1)+" / 120 m";
    $("tRemain").textContent=Math.max(0,F.TOTAL-p.z).toFixed(1)+" m";
    $("tStamina").textContent=Math.round(p.stamina);
    $("tAlt").textContent=groundY(p.z).toFixed(1)+" m";
    $("tSpd").textContent=Math.hypot(p.velX,p.velZ).toFixed(1)+" m/s";
    $("tNext").textContent=p.z>=F.TOTAL?"山顶终点":TERRAIN_SEGMENTS[p.stab.terrain].name;
    const slopeDeg=p.stab.terrain===0?0:Math.atan(F.RISE/(F.TOTAL-F.FLAT_LEN))*180/Math.PI;
    $("tSlope").textContent=slopeDeg.toFixed(1)+"°";
    $("routeFill").style.width=(Math.max(0,Math.min(1,p.z/F.TOTAL))*100)+"%";
    $("barNum").textContent=Math.round(p.stab.stability);
    $("barState").textContent=STATE_NAME[p.stab.state];
    const fill=$("barFill"); fill.style.height=p.stab.stability+"%";
    fill.style.background=p.stab.stability>=80?"#5bd18a":p.stab.stability>=50?"#c9d95b":p.stab.stability>=20?"#f0a13c":"#e05252";
    const sm=p.stab, fast=p.input.fast, cane=p.input.cane;
    $("bSwing").classList.toggle("active",p.swingPose>0||sm.swingTimer>0);
    $("bRaise").classList.toggle("active",p.raisePose>0||sm.raiseTimer>0);
    $("bCane").classList.toggle("active",cane&&!sm.locked);
    $("bFast").classList.toggle("active",fast&&!cane&&!sm.locked&&sm.raiseTimer<=0);
    let hint;
    if(cane) hint="杵拐回稳中 · 稳度 +"+F.CANE_RECOVER+"/s，边撑边走";
    else if(sm.raiseTimer>0) hint="举拐稳架中 · 定身 "+sm.raiseTimer.toFixed(1)+"s，消耗减半";
    else if(sm.swingTimer>0) hint="挥拐喘息中 · 回稳 +"+F.SWING_REC+"/s";
    else if(fast) hint="快走中 · 速度 ×2，稳度持续下降";
    else if(sm.state>=1) hint=["","微晃 · 按住【杵拐】静下来","剧烈晃 · 按住【杵拐】收住摇摆","趔趄！0.8s 内点【杵拐】救回","坐屁墩 · 锁定 3s"][sm.state];
    else hint="行走中 · 身体稳定，稳住方向";
    $("hint").textContent=hint;
    if(sm.state===4) this.showAlert(sm.slowMotion?"坐屁墩！1.2s 慢动作…":"摔倒锁定，剩余 "+sm.fallRemaining.toFixed(1)+"s","rgba(180,48,48,.9)");
    else if(sm.state===3) this.showAlert("趔趄！快按住【杵拐】救回","rgba(224,131,62,.9)");
    else this.showAlert(null);
    const p2=g.players[1], tag=$("p2tag");
    const roster=$("roster");
    if(g.mode==="plaza"){
      tag.style.display="none";
      roster.style.display="block";
      roster.innerHTML=g.players.map((e,i)=>{
        const cls=i===0?"r-me":"r-npc";
        const nm=CHARACTERS[e.charKey].name+(e.isCaregiver?" · 护工":"")+(e.hasDog?" · 遛狗":"");
        return `<div class="r-row ${cls}"><span>${i===0?"你 · ":""}${nm}</span><span>${e.score} 分 · ${STATE_NAME[e.stab.state]}</span></div>`;
      }).join("");
      const remain=Math.max(0,PLAZA.PLAZA_TIME-p.elapsed);
      $("tDist").textContent="剩余 "+Math.floor(remain/60)+":"+String(Math.floor(remain%60)).padStart(2,"0");
      $("tRemain").textContent="在场 "+g.players.length+" 人";
      $("tAlt").textContent="--"; $("tSlope").textContent="--"; $("tNext").textContent="广场集市";
    }else{
      roster.style.display="none";
      if(p2){ tag.style.display="block"; tag.textContent="P2 "+CHARACTERS[p2.charKey].name+" · "+p2.z.toFixed(0)+"m · "+STATE_NAME[p2.stab.state]; }
      else tag.style.display="none";
    }
  }
}
