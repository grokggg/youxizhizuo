/**
 * 掷枪对决 (Spear Duel) — 角色数据表 v19（平衡重构）
 * 职责：定义 4 名可选角色的展示信息、专属武器、头/身/腿部位伤害与特殊技配置。
 * 说明：只读数据模块，不含逻辑；字段名与 special 取值严格遵循契约，
 *       cost 全为 0（全部免费可选，金币仅作展示与连胜奖励）。
 *       伤害基准：MAX_HP = 12（v11 每局 12 血 · 单轮最多连发 3 支）；部位伤害 dmgHead / dmgBody / dmgLeg；
 *       special: none | focus | slam | split | boom（每方每局一次，轻点触发，作用于己方在飞标枪）。
 *       v17 平衡重构：四角色胜率由 25%~86% 收敛至 46%~53%（拟人精度），游侠补齐「精准射击」。
 */
window.CHARACTERS = [
  {
    id: 'ranger',
    name: '游侠·罗宾',
    title: '精准射手',
    weapon: '长弓',
    style: 'ranger',
    color: '#5ad1e6',
    dmgBody: 1,
    dmgHead: 2,
    dmgLeg: 1,
    special: 'focus',
    specialName: '精准射击',
    desc: '投出后点屏，标枪微调锁向要害',
    cost: 0
  },
  {
    id: 'thor',
    name: '雷神·托尔',
    title: '重锤战神',
    weapon: '雷神之锤',
    style: 'thor',
    color: '#ffd54f',
    dmgBody: 1,
    dmgHead: 2,
    dmgLeg: 1,
    special: 'slam',
    specialName: '雷霆下砸',
    desc: '投出后点屏，雷锤加速下坠',
    cost: 0
  },
  {
    id: 'archer',
    name: '箭雨·希尔',
    title: '连珠箭手',
    weapon: '三连箭',
    style: 'archer',
    color: '#a5d6a7',
    dmgBody: 1,
    dmgHead: 2,
    dmgLeg: 1,
    special: 'split',
    specialName: '箭雨分裂',
    desc: '投出后点屏，一箭裂三箭',
    cost: 0
  },
  {
    id: 'bomber',
    name: '爆破·巴特',
    title: '爆破专家',
    weapon: '炸弹',
    style: 'bomber',
    color: '#ff8a65',
    dmgBody: 1,
    dmgHead: 2,
    dmgLeg: 1,
    special: 'boom',
    specialName: '范围爆破',
    desc: '投出后点屏，原地范围爆炸',
    cost: 0
  }
];
