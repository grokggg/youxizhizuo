/* config.js —— 冻结数值 / 角色 / 模式 / 地形 / 手感（从 v13 原样迁移，口径零改动）
 * 本模块不 import 渲染引擎，可被 Node 测试直接引用。 */

export const F = {
  MAX:100, MIN:0, TH_STABLE:80, TH_SLIGHT:50, TH_HEAVY:20, TH_STAGGER:1,
  SLOW_DRAIN:3, FAST_DRAIN:10, CANE_RECOVER:18, SWING_COST:16, RAISE_COST:13,
  SWING_REC:12, SWING_WIN:0.8, RAISE_WIN:0.6, RAISE_DRAIN_K:0.4,
  FLAT_MULT:1, SLOPE_MULT:1.5, STRUGGLE:0.8, RESCUED:20,
  FALL_LOCK:3.0, FALL_SLOWMO:1.2, RECOVERED:30, CANE_TAP_MIN:0.08,
  FLAT_LEN:20, TOTAL:120, RISE:12, WALK_SPEED:1.22, FAST_SPEED:2.55,
  GRADE_S_T:88, GRADE_A_T:108,
  STAMINA_MAX:100, STAMINA_SLOW:1.1, STAMINA_FAST:3.0, STAMINA_REGEN:2.5, HIKE_LIMIT:150,
  SPRAIN_TIME:10, SPRAIN_SPEED_K:0.5,
  FRAUD_TIME:1.5, FRAUD_CD:12, DANCE_TIME:1.2,
  REV_CYCLE:10, REV_WIN:4, REV_SPEED_K:1.3,
  SHOE_TIME:10, BOTTLE_STAM:30
};

export const STATE_NAME = ["稳定","微晃","剧烈晃","趔趄挣扎","坐屁墩摔倒"];
export const SPRAIN_NAME = "崴脚";

/* 角色特性表：mods 为数值倍率；skill 为主动技能（null=被动型）。
 * 配色按拆件槽位组织（0-1 浮点）：skin 肤色 / coat 上衣 / pants 裤 / shoe 鞋 / hair 发 /
 * glove 手 / pack 包·马甲 / roll 睡垫·帽饰 / scarf 围巾 / accent 配件强调色。
 * 换装/换皮只改本表对应槽位颜色，或在 avatar.js 整槽替换网格，不动骨架与姿态代码。 */
export const SKIN_DEFAULT = {
  skin:[0.96,0.83,0.74], coat:[0.90,0.38,0.34], pants:[0.36,0.32,0.34], shoe:[0.26,0.22,0.22],
  hair:[0.28,0.24,0.22], glove:[0.40,0.28,0.20], pack:[0.72,0.52,0.30], roll:[0.55,0.70,0.34],
  scarf:[0.90,0.38,0.34], accent:[0.96,0.96,0.92]
};
export const CHARACTERS = {
  granny: { key:"granny", name:"邻家奶奶", title:"新手向 · 平衡高、回稳快",
    coat:[0.90,0.38,0.34], pack:[0.72,0.52,0.30], roll:[0.55,0.70,0.34], skin:[0.96,0.83,0.74],
    pants:[0.36,0.32,0.34], shoe:[0.26,0.22,0.22], hair:[0.88,0.86,0.84], glove:[0.40,0.28,0.20], scarf:[0.90,0.38,0.34], accent:[0.96,0.96,0.92],
    mods:{ maxStab:100, recoverK:1.2, speedK:1.00, drainK:1.00, slipK:1.00 }, skill:null },
  climber:{ key:"climber", name:"爬山健将", title:"陡坡省力 · 撑杖冲刺",
    coat:[0.30,0.55,0.85], pack:[0.42,0.36,0.30], roll:[0.82,0.72,0.40], skin:[0.95,0.82,0.72],
    pants:[0.28,0.32,0.38], shoe:[0.26,0.22,0.22], hair:[0.24,0.22,0.22], glove:[0.40,0.28,0.20], scarf:[0.30,0.55,0.85], accent:[0.82,0.72,0.40],
    mods:{ maxStab:95, recoverK:1.00, speedK:1.03, drainK:0.72, slipK:0.70 }, skill:"dash" },
  dancer: { key:"dancer", name:"广场舞领队", title:"领舞回稳 · 自身强化",
    coat:[0.78,0.36,0.62], pack:[0.50,0.40,0.34], roll:[0.88,0.72,0.30], skin:[0.96,0.83,0.74],
    pants:[0.34,0.24,0.30], shoe:[0.26,0.22,0.22], hair:[0.30,0.20,0.18], glove:[0.40,0.28,0.20], scarf:[0.78,0.36,0.62], accent:[0.88,0.72,0.30],
    mods:{ maxStab:95, recoverK:1.10, speedK:0.97, drainK:1.00, slipK:1.00 }, skill:"dance" },
  fraud:  { key:"fraud", name:"碰瓷专业户", title:"主动假摔 · 倒地免坑",
    coat:[0.48,0.50,0.58], pack:[0.52,0.46,0.38], roll:[0.62,0.62,0.58], skin:[0.96,0.83,0.74],
    pants:[0.30,0.30,0.32], shoe:[0.26,0.22,0.22], hair:[0.16,0.16,0.18], glove:[0.40,0.28,0.20], scarf:[0.48,0.50,0.58], accent:[0.16,0.16,0.18],
    mods:{ maxStab:90, recoverK:0.90, speedK:1.00, drainK:1.00, slipK:1.00 }, skill:"fraud" },
  reversed:{key:"reversed", name:"反向执念", title:"周期反向 · 发作加速",
    coat:[0.30,0.58,0.42], pack:[0.42,0.36,0.30], roll:[0.72,0.42,0.34], skin:[0.95,0.82,0.72],
    pants:[0.24,0.32,0.26], shoe:[0.26,0.22,0.22], hair:[0.28,0.24,0.22], glove:[0.40,0.28,0.20], scarf:[0.30,0.58,0.42], accent:[0.72,0.42,0.34],
    mods:{ maxStab:92, recoverK:1.00, speedK:1.05, drainK:1.00, slipK:1.10 }, skill:"reverse" },
  doggy: { key:"doggy", name:"遛狗奶奶", title:"牵狗溜达 · 小狗乱窜",
    coat:[0.92,0.55,0.28], pack:[0.62,0.46,0.30], roll:[0.88,0.72,0.36], skin:[0.96,0.83,0.74],
    pants:[0.42,0.34,0.26], shoe:[0.26,0.22,0.22], hair:[0.88,0.86,0.84], glove:[0.40,0.28,0.20], scarf:[0.92,0.55,0.28], accent:[0.62,0.46,0.30],
    mods:{ maxStab:96, recoverK:1.05, speedK:0.98, drainK:1.00, slipK:0.90 }, skill:null },
  caregiver:{ key:"caregiver", name:"护理工", title:"专职扶人 · 不掺和互坑",
    coat:[0.28,0.62,0.52], pack:[0.52,0.50,0.46], roll:[0.86,0.78,0.55], skin:[0.95,0.82,0.72],
    pants:[0.26,0.34,0.32], shoe:[0.26,0.22,0.22], hair:[0.55,0.53,0.50], glove:[0.96,0.96,0.92], scarf:[0.28,0.62,0.52], accent:[0.96,0.96,0.92],
    mods:{ maxStab:100, recoverK:1.15, speedK:0.95, drainK:0.90, slipK:0.80 }, skill:null }
};
export const CHAR_ORDER = ["granny","climber","dancer","fraud","reversed","doggy","caregiver"];

export const MODES = {
  race:{ key:"race", name:"登山马拉松", goal:"沿山路冲线，按用时与摔倒评级" },
  hike:{ key:"hike", name:"徒步生存",   goal:"耐力归零前抵达终点，超时/被护工接走判负" },
  plaza:{ key:"plaza", name:"广场乱斗", goal:"集市里和一群老太整活互坑、搭把手，看谁最出片" }
};

export const ITEMS = {
  bottle:{ name:"保温杯", desc:"回耐力 +30" },
  shoe:  { name:"防滑鞋套", desc:"10s 内消耗与打滑减半" },
  basket:{ name:"菜篮子", desc:"掷出缓冲：短时回稳并小幅提速" }
};

export const EVENTS = ["wind","rock","chat"];

/* 手感移动参数（不改冻结速率/档位速度，只调平滑与映射） */
export const MOVEMENT = {
  DEADZONE: 0.10,
  LATERAL_K: 0.95,
  ACCEL_ON: 9.0,
  ACCEL_OFF: 7.0,
  CAM_FOLLOW: 4.5,
  CANE_MOVE_K: 0.35
};

/* 防晕摇摆：频率 <1.2Hz，幅度受限；摇摆只作用于角色身体，镜头稳定。 */
export const COMFORT_PRESETS = {
  soft:   { label:"柔和", rows:[
    { ampDeg:0, freqHz:0.00, yawDeg:0   },
    { ampDeg:3, freqHz:0.50, yawDeg:0   },
    { ampDeg:6, freqHz:0.70, yawDeg:1.5 },
    { ampDeg:9, freqHz:0.85, yawDeg:3   },
    { ampDeg:0, freqHz:0.00, yawDeg:0   }
  ]},
  normal: { label:"标准", rows:[
    { ampDeg:0,  freqHz:0.00, yawDeg:0 },
    { ampDeg:5,  freqHz:0.80, yawDeg:0 },
    { ampDeg:9,  freqHz:1.00, yawDeg:2 },
    { ampDeg:12, freqHz:1.20, yawDeg:4 },
    { ampDeg:0,  freqHz:0.00, yawDeg:0 }
  ]},
  off:    { label:"关闭", rows:[
    { ampDeg:0, freqHz:0, yawDeg:0 }, { ampDeg:0, freqHz:0, yawDeg:0 },
    { ampDeg:0, freqHz:0, yawDeg:0 }, { ampDeg:0, freqHz:0, yawDeg:0 },
    { ampDeg:0, freqHz:0, yawDeg:0 }
  ]}
};

/* 地形分段表（只增项，不碰核心公式） */
export const TERRAIN_SEGMENTS = [
  { untilZ: 20,  mult: 1.0, name: "山脚碎石坡" },
  { untilZ: 120, mult: 1.5, name: "高山岩坡" }
];

export const ENABLE_DASH = false;
export const DASH_CONFIG = {
  MAX_LEVEL: 3, SPEED: [0, 2.4, 3.0, 3.6], HOLD: 2.5, DECAY_STEP: 0.8,
  SAFE_FLOOR: 21, REVERSE_ON: 0.6, REVERSE_GAP: 0.6, GUARD_ON_RAISE: 1.5
};

export const BEST_KEY = "granny_climb_best_v1";

/* 坑帮社交规则（v14 新增；只加新参数，不碰 F 冻结公式与阈值）。
 * 坑要轻：碰撞只小幅推挤 + 稳度下探，不淘汰；帮有奖：扶起累计好感，结算加成与称号。 */
export const SOCIAL = {
  BUMP_RANGE: 0.55,        // 碰撞判定半径（x/z 平面）
  BUMP_COOLDOWN: 1.2,     // 同一对实体互坑冷却（s）
  BUMP_PUSH: 1.7,         // 被动方被推挤的横向/前向冲量
  BUMP_STAB: 7,           // 中性基准稳度冲击
  HELP_RANGE: 0.8,        // 扶起判定半径
  HELP_HOLD: 0.6,         // 扶起需停留时长（s）
  HELP_STAB: 20,          // 扶起后稳度（沿用救回口径 F.RESCUED）
  // 坑人冲击倾向倍率：偏帮受伤轻、偏坑出手重、中性居中
  HURT_K: { granny: 0.7, climber: 0.7, dancer: 1.0, fraud: 1.4, reversed: 1.4, doggy: 0.8, caregiver: 0.6 }
};

/* 协作互助参数（v14 新增；只加新参数，不碰 F 冻结公式与阈值）。
 * 分享物资 / 掉队提示均为纯增益反馈，不改变核心速率与档位。 */
export const COOP = {
  BOTTLE_SHARE_K: 0.5,   // 保温杯队友共享比例：队友按 BOTTLE_STAM×K 回补耐力，不超上限
  LAG_GAP: 15,           // 掉队判定纵向距离（m）
  LAG_CD: 6              // 掉队提示冷却（s）
};

/* 广场乱斗模式（v14.9 新增；只加新参数，不碰 F 冻结速率/阈值与山路路线口径）。
 * 玩家 + 若干 AI 老太在扁平集市同屏；AI 闲逛互坑、护工主动扶人、遛狗奶奶的小狗乱窜轻坑。 */
export const PLAZA = {
  NPC_COUNT: 5,          // 玩家之外的 AI 老太数量（含 1 名护理工）
  BOUND_X: 4.5,          // 广场活动横向边界（m）
  BOUND_Z: 7.0,          // 广场活动纵向边界（m）
  AI_SPEED_K: 0.85,      // AI 闲逛速度倍率（相对走路档，纯走位不压核心速率公式）
  AI_WANDER_T: 2.2,      // AI 随机重选闲逛目标间隔（s）
  CAREGIVER_SEEK: 4.5,   // 护理工主动寻路范围（m），优先靠近最近倒地老太
  PLAZA_TIME: 90,        // 单局限时（s），到点结算出片分
  DOG: {
    RANGE: 0.55,         // 小狗冲撞判定半径
    STAB: 5,             // 小狗蹭到造成的轻坑稳度冲击
    SPEED: 1.7,          // 小狗跑动速率
    RETARGET: 1.6,       // 小狗重选乱窜目标间隔（s）
    BUMP_CD: 0.9         // 小狗对同一老太冲撞冷却（s）
  },
  SCORE: { BUMP: 2, RESCUE: 3, SHARE: 1 },  // 出片分权重（坑/帮各计，纯结算项）
  ITEM_COUNT: 8,          // 广场道具桩数量（保温杯/防滑鞋套/菜篮子循环）
  ITEM_RADIUS: 1.1,       // 广场平面拾取半径（m，x/z 欧氏距离）
  EVENT_CD_MIN: 5.0,      // 广场随机事件间隔下限（s，比山路快，便于出片）
  EVENT_CD_MAX: 8.0       // 广场随机事件间隔上限（s）
};

/* 触感 / 表现反馈参数（v14.6 新增；只加新参数，不改 F 冻结速率、档位与状态机）。
 * 摇杆回中为输入层滤波；震动为移动端表现反馈；表情窗口为纯表现计时器。 */
export const FEEDBACK = {
  JOY_RETURN_K: 7.0,     // 松手后摇杆轴向指数回中速率（越大回中越快，不影响按下时手感）
  VIBE_TAP: 12,          // 点按动作键震动时长（ms，无 vibrate API 自动跳过）
  VIBE_HURT: 40,         // 被坑/摔倒短震时长（ms）
  VIBE_RESCUE: 25,       // 扶起队友轻震时长（ms）
  HURT_FACE_T: 1.4,      // 被坑错愕不服表情窗口（s，纯表现）
  HELP_FACE_T: 1.6,      // 救人热心得意表情窗口（s，纯表现）
  RESCUED_FACE_T: 1.5,   // 被扶起安心表情窗口（s，纯表现）
  TAP_CD: 0.22           // 动作键最小触发间隔（s，输入层防抖，防止连点/重复手势连扣稳度）
};

/* 动画表现参数（v14.12 新增；纯姿态表现层，不改玩法速率/档位/状态机）。
 * 控制步态启停平滑、重心转移、躯干扭转、臂摆与关节阻尼，让占位骨架走起来顺、不僵。 */
export const ANIM = {
  BLEND_K: 5.0,          // 步态幅度平滑趋近速率（越大启停过渡越快；避免 0/1 硬切一顿一顿）
  STEP_FREQ_MIN: 2.6,    // 慢步步频（Hz）
  STEP_FREQ_RANGE: 2.4,  // 步频随速度增量（Hz）
  STEP_AMP_MIN: 0.30,    // 起步腿摆幅度（rad）
  STEP_AMP_RANGE: 0.20,  // 腿摆幅度随速度增量（rad）
  ARM_K: 0.95,           // 手臂摆动相对腿摆系数（对侧反相）
  WEIGHT_SHIFT: 0.055,   // 重心左右转移的侧倾幅度（rad）
  TWIST: 0.06,           // 躯干相对髋部的扭转幅度（rad）
  BOB_MIN: 0.045,        // 身体上下起伏基准（m）
  BOB_RANGE: 0.035,      // 起伏随速度增量（m）
  JOINT_DAMP: 12.0,      // 关节角速度阻尼（avatar 层，限制瞬间猛甩）
  CANE_SWING: 0.16       // 拐杖随步摆动幅度（rad）
};

/* 角色造型比例（v14.13 新增；纯表现层，只控占位模型粗细/长短/分层，不改玩法数值与姿态骨架）。
 * 脚底为原点，Y 向上，总高约 1.25–1.3m；后续接入 GLB 后此段仅作占位比例参照。 */
export const CHAR_PROFILE = {
  headR: 0.165,          // 头骨半径（缩头，去大头臃肿感）
  headY: 1.00,           // 头中心高度
  torsoR: 0.125,         // 胸段半径
  torsoLen: 0.26,        // 胸段长度
  torsoY: 0.76,          // 胸段中心高度
  waistR: 0.102,         // 腰段半径（收腰）
  waistY: 0.56,          // 腰段中心高度
  hipY: 0.38,            // 髋部高度
  legR: 0.052,           // 腿半径（收细）
  legLen: 0.21,          // 腿长（拉长下肢）
  legY: -0.13,           // 腿相对髋中心
  armR: 0.046,           // 臂半径（收细）
  armLen: 0.16,          // 臂长
  shoulderX: 0.195,      // 肩距中线
  shoeR: 0.068,          // 鞋半径
  handR: 0.046           // 手半径
};

export function groundY(z){ return z <= F.FLAT_LEN ? 0 : (z - F.FLAT_LEN) * (F.RISE / (F.TOTAL - F.FLAT_LEN)); }
