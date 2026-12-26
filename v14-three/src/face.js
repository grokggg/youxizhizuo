/* face.js —— 局内状态 → 面部表情映射（纯逻辑，不依赖 Three，可被 Node 直测）。
 * 只读取实体既有标志位，不新增玩法数值；表情表现层在 avatar.js 落地。
 * 契约 3.3：待机 / 走路 / 趔趄 / 摔倒 / 碰瓷 / 被扶起 / 被坑 / 救人 / 领舞开心。 */

/**
 * 输入 flags：
 *  - state    稳度状态机档位 0稳定 1微晃 2剧烈 3趔趄 4摔倒
 *  - moving   是否在移动
 *  - fraud    是否处于碰瓷倒地
 *  - rescued  是否处于被扶起后的安心窗口
 *  - hurt     是否处于被坑错愕不服窗口
 *  - help     是否处于救人热心得意窗口
 *  - dancing  是否处于领舞状态
 * 返回表情 key（对应 avatar.js FACE 表）。
 */
export function resolveFace(f){
  if(!f) return "idle";
  if(f.state === 4) return "fall";
  if(f.fraud) return "fraud";
  if(f.state === 3) return "stagger";
  if(f.hurt) return "hurt";
  if(f.help) return "help";
  if(f.rescued) return "rescued";
  if(f.dancing) return "joy";
  if(f.moving) return "walk";
  return "idle";
}
