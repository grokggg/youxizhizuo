/* social.js —— 实体间坑帮交互（纯逻辑，不依赖渲染引擎，可被 Node 测试直引）。
 * 规则对齐 16 号契约第 4 节：竞速互坑为主、生存互助为主；坑要轻、帮有奖。
 * 只消费/更新实体字段，不触碰 F 冻结公式与阈值。 */
import { F, SOCIAL, COOP, FEEDBACK, PLAZA } from "./config.js";
import { Tracker } from "./state.js";

/* 两实体碰撞互坑；返回事件对象或 null。
 * 主动方取纵向速度更大（前冲）的一方；被动方被推挤并下探稳度，不淘汰。 */
export function bumpBetween(a, b){
  if(!a || !b) return null;
  if(a.stab.locked || b.stab.locked) return null;
  if(a.bumpCd > 0 || b.bumpCd > 0) return null;
  const dx = b.x - a.x, dz = b.z - a.z;
  if(Math.abs(dx) > SOCIAL.BUMP_RANGE || Math.abs(dz) > SOCIAL.BUMP_RANGE) return null;

  const actor = (a.velZ >= b.velZ) ? a : b;
  const victim = actor === a ? b : a;
  const pushX = dx === 0 ? 0 : (dx / Math.abs(dx)) * SOCIAL.BUMP_PUSH;
  const pushZ = -SOCIAL.BUMP_PUSH * 0.6; // 略微顶退

  victim.velX += pushX;
  victim.velZ += pushZ;
  const hurt = SOCIAL.BUMP_STAB * SOCIAL.HURT_K[victim.charKey];
  victim.stab.apply(-hurt);

  actor.bumpCount++; victim.hateCount++;
  actor.score += PLAZA.SCORE.BUMP;
  victim.hurtFaceT = FEEDBACK.HURT_FACE_T; // 被坑错愕不服表情窗口（纯表现，非玩法数值）
  a.bumpCd = SOCIAL.BUMP_COOLDOWN; b.bumpCd = SOCIAL.BUMP_COOLDOWN;

  return { type:"bump", actor: actor.slot, victim: victim.slot, hurt: +hurt.toFixed(1) };
}

/* 扶起：helper 靠近倒地的 down 并停留满 HELP_HOLD 秒则扶起。返回事件或 null。 */
export function tryRescue(helper, down, dt){
  if(!helper || !down) return null;
  if(helper.stab.locked || !down.stab.locked) return null;
  const dx = helper.x - down.x, dz = helper.z - down.z;
  if(Math.abs(dx) > SOCIAL.HELP_RANGE || Math.abs(dz) > SOCIAL.HELP_RANGE){
    helper.helpHold = Math.max(0, helper.helpHold - dt * 2);
    return null;
  }
  helper.helpHold += dt;
  if(helper.helpHold < SOCIAL.HELP_HOLD) return null;

  // 起身口径沿用救回：稳度置 HELP_STAB，解除挣扎/摔倒锁定。
  down.stab.stability = SOCIAL.HELP_STAB;
  down.stab.struggleTimer = -1;
  down.stab.fallElapsed = 0;
  down.stab.refresh();
  helper.helpHold = 0;
  helper.helpCount++;
  helper.score += PLAZA.SCORE.RESCUE;
  helper.helpFaceT = FEEDBACK.HELP_FACE_T; // 救人热心得意表情窗口（纯表现，非玩法数值）
  down.helped = true;
  down.faceHappyT = FEEDBACK.RESCUED_FACE_T; // 被扶起安心表情窗口（纯表现计时，非玩法数值）
  return { type:"rescue", helper: helper.slot, down: down.slot };
}

/* 保温杯共享：持有方把保温杯分一半给身边未淘汰的队友，队友耐力按比例回补（不超上限）。返回事件或 null。 */
export function shareBottle(holder, mate){
  if(!holder || !mate) return null;
  if(mate.finished || mate.out) return null;
  const gain = F.BOTTLE_STAM * COOP.BOTTLE_SHARE_K;
  mate.stamina = Math.min(F.STAMINA_MAX, mate.stamina + gain);
  holder.score += PLAZA.SCORE.SHARE;
  return { type:"share", holder: holder.slot, mate: mate.slot, gain:+gain.toFixed(1) };
}

/* 掉队检查：生存/竞速双人局中，领先者与未完赛落后者拉开 LAG_GAP 以上则返回掉队事件；否则 null。 */
export function checkLag(players){
  if(!players || players.length < 2) return null;
  const alive = players.filter(p => !p.out);
  if(alive.length < 2) return null;
  const sorted = [...alive].sort((a,b)=>b.z-a.z);
  const lead=sorted[0], lag=sorted[sorted.length-1];
  if(lead.finished || lag.finished) return null;
  if(lead.z - lag.z >= COOP.LAG_GAP) return { lead:lead.slot, lag:lag.slot, gap:+(lead.z-lag.z).toFixed(1) };
  return null;
}

/* 小狗乱窜轻坑：蹭到附近老太造成小幅稳度下探（不淘汰、不撞倒）；返回事件或 null。
 * 小狗对同一老太有冷却，避免连续蹭蹭叠掉稳度。 */
export function dogBump(dogEnt, ents){
  if(!dogEnt || !dogEnt.hasDog) return null;
  for(const t of ents){
    if(!t || t===dogEnt || t.out) continue;
    if((dogEnt.dogCd[t.slot]||0) > 0) continue;
    const dx=t.x-dogEnt.dogX, dz=t.z-dogEnt.dogZ;
    if(Math.abs(dx)>PLAZA.DOG.RANGE || Math.abs(dz)>PLAZA.DOG.RANGE) continue;
    const hurt=PLAZA.DOG.STAB*(SOCIAL.HURT_K[t.charKey]??1);
    t.stab.apply(-hurt);
    t.hurtFaceT=FEEDBACK.HURT_FACE_T;
    dogEnt.dogCd[t.slot]=PLAZA.DOG.BUMP_CD;
    Tracker.track?.( "dog", { dog:dogEnt.slot, victim:t.slot });
    return { type:"dog", dog:dogEnt.slot, victim:t.slot, hurt:+hurt.toFixed(1) };
  }
  return null;
}

/* 护理工寻路：在寻路范围内找最近的倒地（locked）老太，返回其坐标目标点；无则 null。
 * 护工只扶人、不追击，符合 BAN-AI 边界（不做追击 AI / 大逃杀）。 */
export function caregiverSeek(care, ents){
  if(!care || !care.isCaregiver) return null;
  let best=null, bestD=PLAZA.CAREGIVER_SEEK;
  for(const t of ents){
    if(!t || t===care || !t.stab.locked) continue;
    const d=Math.hypot(t.x-care.x, t.z-care.z);
    if(d<bestD){ bestD=d; best=t; }
  }
  return best?{ x:best.x, z:best.z, target:best.slot }:null;
}

/* 结算称号（按局内统计）。返回 { title, tag }；无亮点返回 null。 */
export function resolveTitle(ent){
  if(ent.helpCount >= 2) return { title:"最佳搀扶", tag:"互助" };
  if(ent.bumpCount >= 3 && ent.hateCount <= 1) return { title:"最佳碰瓷", tag:"互坑" };
  if(ent.hateCount >= 3) return { title:"最坑队友", tag:"互坑" };
  return null;
}
