/**
 * 掷枪对决 (Spear Duel) — 全局共享配置 v19（格挡盾 / 12 关试炼 / 信息架构）
 * 回合制规则校准版（对齐《标枪王者》回合机制）：
 *   - 三局两胜：每局 1 条命，一方血量（MAX_HP 12）归零只丢这一局，双方回满进入下一局，整场不重开
 *   - 每局双方同时各自投掷（不轮流），滑动一次投 1 支；**单轮最多连发 3 支**，投空后缓冲 2 秒一次补满，整场无限补充
 *   - 有人倒下即重排高台：进入下一局时双方高台高度重新随机（可同高、高低方公平轮换），局内静止
 *   - 一次倒下后高台平滑抬/降到新高度（PLATFORM_LIFT_TIME），让“重启升降台”看得见
 * 平滑物理：固定 60Hz 步长模拟 + 渲染插值（60/90/120Hz 屏幕都顺滑）；轻量化渲染保帧率。
 * 逻辑画布 1334 x 750（约 16:9 横屏），运行时等比缩放适配手机/平板/桌面。
 */
window.GAME_CONFIG = {
  W: 1334,
  H: 750,

  // 物理参数（逻辑像素 / 60Hz 固定步长）
  GRAVITY: 0.62,
  POWER_SCALE: 0.26,
  MAX_DRAG: 300,
  MIN_DRAG: 12,
  AIR_DRAG: 0.9995,
  WIND_SCALE: 0.05,

  // 固定时间步模拟 + 渲染插值（v5 平滑核心）
  FIXED_STEP_MS: 1000 / 60,   // 每逻辑步时长（毫秒）
  MAX_STEPS_PER_FRAME: 5,     // 单帧最多追补步数（防卡顿后螺旋）
  MAX_FRAME_MS: 100,          // 单帧最大时间增量（毫秒，切后台回来不跳帧）

  // 场地（横屏）
  GROUND_Y: 690,
  P1_X: 210,
  P2_X: 1124,
  BODY_H: 150,
  HEAD_R: 30,
  BODY_R: 26,
  LEG_R: 20,
  LEG_Y_OFFSET: 22,       // 腿圆中心 = footY - LEG_Y_OFFSET
  THROW_Y_OFFSET: 108,    // 出手点 = footY - THROW_Y_OFFSET

  // 高台（v10：每小局结束/有人倒下后重新随机双方高度；允许同高；高低方尽量轮换保公平）
  PLATFORM_W: 150,
  PLATFORM_H: 44,          // 台体视觉厚度
  PLATFORM_TOP_MIN: 400,   // 平台顶面 y 上限（最高）
  PLATFORM_TOP_MAX: 600,   // 平台顶面 y 下限（最低）
  PLATFORM_BASE_MIN: 440,  // 每小局随机顶面 y 范围
  PLATFORM_BASE_MAX: 560,
  PLATFORM_SAME_CHANCE: 0.16, // 双方同高概率（v10：允许一样高）
  PLATFORM_DIFF_MIN: 24,      // 非同高时最小高度差（px，明显可辨）
  PLATFORM_DIFF_MAX: 110,     // 非同高时最大高度差（px）
  PLATFORM_FLIP_CHANCE: 0.8,  // 与上局同方站高台时，翻转高低方的概率（v10：公平轮换）
  PLATFORM_LIFT_TIME: 72,     // v12：换台时台体缓慢抬/降到新高度的过渡帧数（约 1.2s，LIFTING 阶段可见）
  PLATFORM_MIN_DIFF: 0,       // 兼容保留：v10 起允许同高，恒为 0
  // 兼容保留字段（v5 不再使用，恒为 0）
  PLATFORM_AMP: [0, 0, 0],
  PLATFORM_SPEED_MIN: 0,
  PLATFORM_SPEED_MAX: 0,

  // 战斗数值（默认，具体伤害由角色覆盖）
  MAX_HP: 12,                // v11：每局 1 条命 12 点血；死亡只丢这一局，下一局回满，三局两胜
  HEAD_DAMAGE: 2,
  BODY_DAMAGE: 1,
  LEG_DAMAGE: 1,
  SPEAR_RADIUS: 8,
  SPEAR_LENGTH: 70,

  // 标枪（v11）：整场无限补充；滑动一次投 1 支，**单轮最多连发 3 支**，投空后 2 秒缓冲补满
  MAG_SIZE: 3,               // 单轮最多连发支数（弹匣容量）
  RELOAD_TIME: 120,          // 投空后的整夹补充缓冲（帧，60Hz 下 2.0 秒，结束一次补满）
  REFILL_ONE_TIME: 0,        // v11 停用：不再“未打空也逐支回补”，保证严格“最多连发 3 支后缓冲”
  START_AMMO: 3,             // 每局开局满 3 支

  // 回合流程
  AIM_PREVIEW_POINTS: 88,    // v14：每 2 个物理步采样 1 点，落点预测更完整（手感更准）
  AIM_PREVIEW_GAP: 2,
  TRAIL_MAX: 14,             // 尾迹长度（性能优化）
  PARTICLE_MAX: 80,          // 粒子上限（性能优化）
  HIT_RING_LIFE: 22,         // v14：命中冲击环生命帧数（视觉反馈，单个轻量环）
  FLOATER_STACK_GAP: 30,     // v15：同部位连续命中飘字纵向错峰间距（避免重叠）
  FLOATER_STACK_WINDOW: 40,  // v15：在此帧龄内的飘字视为"同时"，参与错峰
  FLIGHT_TIMEOUT: 420,
  TURN_PAUSE: 36,            // 有人倒下后的定格停顿（帧，0.6s）
  ROUND_OVER_TIME: 66,       // 换局结算展示时长（帧，1.1s；期间高台已开始重启，可点击立即继续）

  // 三局两胜：每局 1 条命，先取 2 局者赢整场（最多 3 局）
  MATCH_WINS_NEEDED: 2,

  // 风力（v17：幅度略增，让风从「背景数字」变成可感知的战术条件；v16 精准预测仍完全补偿）
  WIND_MAX: 3.6,
  WIND_CHANGE: 1.2,

  // AI（v9：AI 每投 1 支思考一次；投空后等待装填再继续）
  // v14：思考节奏更自然（略微拉长间隔避免压迫感）；抖动收敛让命中率稳定在合理区间（不过强也不呆板）
  AI_THINK_MIN: 52,
  AI_THINK_MAX: 94,
  AI_ANGLE_JITTER: 0.13,     // v14：抖动略收窄（原 0.15），保证低打高等极端台位也不会乱丢
  AI_SPEED_JITTER: 0.26,     // v14：原 0.30
  AI_ANG_STEPS: 48,          // v14：保持搜索精度（偶发掉到 5% 命中率的根因是网格过粗）
  AI_SPD_STEPS: 26,

  // 在线匹配（体验版）：搜索动画时长（帧）
  MATCH_DURATION: 130,

  // v17 AI 性格：不同对手不同打法（不改变核心规则，仅节奏/精度/特技倾向）
  AI_STYLES: {
    steady: { id: 'steady', name: '稳健', angleJitter: 0.13, speedJitter: 0.26, thinkMin: 52, thinkMax: 94, specialChance: 0.45 },
    sniper: { id: 'sniper', name: '狙击', angleJitter: 0.07, speedJitter: 0.14, thinkMin: 78, thinkMax: 120, specialChance: 0.35 },
    rush:   { id: 'rush',   name: '狂攻', angleJitter: 0.20, speedJitter: 0.36, thinkMin: 34, thinkMax: 60, specialChance: 0.75 }
  },

  // 特殊技参数（v17 平衡重构：收敛四角色胜率）
  SLAM_IMPULSE: 6.0,       // 原 7.5，保留下砸追击爽感，伤害已平衡
  SPLIT_ANGLE: 0.15,       // 原 0.24，箭雨三箭更集中、覆盖更实用（收敛高玩胜率）
  SPLIT_SPEED_KEEP: 0.9,
  BOOM_RADIUS: 95,         // 原 120，爆破更需瞄准但仍保有范围优势
  BOOM_DAMAGE: 2,
  FOCUS_MAX_TURN: 0.11,    // v17 游侠「精准射击」最大角度修正（约 6.3°）
  FOCUS_SPEED_KEEP: 1.06,  // 微调后小幅提速

  // v19 核心新机制「格挡盾」：每小局每方 1 次，主动择时挡下 1 支来袭标枪
  GUARD_WINDOW: 45,          // 激活持续帧数（0.75s @60Hz）
  GUARD_COOLDOWN: 0,         // 每小局仅 1 次，无额外冷却
  GUARD_AI_CHANCE: { steady: 0.5, sniper: 0.62, rush: 0.28 }, // AI 按性格的择时格挡倾向

  // v14 局末评级：命中率 + 爆头 + 造成伤害（去掉连击/绝境机制）
  GRADE_S: 120,              // 分数阈值（命中率*100 + 爆头*8 + 造成伤害*2）
  GRADE_A: 85,
  GRADE_B: 50,

  // 奖励
  COIN_WIN: 100,
  COIN_STREAK_BONUS: 20,

  // 场景主题
  SCENES: [
    {
      id: 'night', name: '夜色擂台',
      skyTop: '#0f1729', skyBottom: '#3a4a7a', moon: '#fff3c4',
      mountain: '#1a2540', mountain2: '#243158',
      ground: '#1e2a20', groundTop: '#3a5a3a', accent: '#ffcc4d', accent2: '#ff6b5b'
    },
    {
      id: 'dusk', name: '黄昏荒野',
      skyTop: '#2b1b3d', skyBottom: '#e0743f', moon: '#ffd27a',
      mountain: '#4a2a3a', mountain2: '#6a3a44',
      ground: '#3a2a20', groundTop: '#6a4a30', accent: '#ffb347', accent2: '#ff5a4d'
    },
    {
      id: 'snow', name: '雪夜松林',
      skyTop: '#0d1b2a', skyBottom: '#4a6a8a', moon: '#e8f4ff',
      mountain: '#2a3f52', mountain2: '#36506a',
      ground: '#c9d8e2', groundTop: '#eef6fb', accent: '#7fd4ff', accent2: '#ff8a65'
    }
  ],

  // 默认调色板（兼容旧引用）
  PALETTE: {
    skyTop: '#0f1729',
    skyBottom: '#3a4a7a',
    accent: '#ffcc4d',
    accent2: '#ff6b5b',
    p1: '#5ad1e6',
    p2: '#ff8a65',
    ground: '#1e2a20',
    groundTop: '#3a5a3a',
    ink: '#12172a',
    paper: '#f5ecd7',
    moon: '#fff3c4'
  }
};

window.GameState = {
  MENU: 'MENU',           // 主页（角色卡片+模式）
  MATCHING: 'MATCHING',   // 在线匹配中
  PLAYING: 'PLAYING',
  ROUND_END: 'ROUND_END', // 每次投掷结束的短暂停顿
  ROUND_OVER: 'ROUND_OVER', // 小局结算（展示本局胜者与比分，倒计时/点击继续）
  LIFTING: 'LIFTING',   // v12：换台动画（保留兼容）；v13 改为零帧起手——不锁定投掷，台体在后台继续缓慢升降
  PAUSED: 'PAUSED',     // v15：对局暂停（冻结物理/AI/计时，展示继续/重开/返回主页）
  GAME_OVER: 'GAME_OVER',
  // v18：神射手之路（纯增量元玩法，核心对战规则不变）
  PROFILE: 'PROFILE',   // 战绩档案：段位 / 统计 / 成就墙 / 每日挑战
  TRIALS: 'TRIALS'      // 神射手试炼选关（12 关）
};

window.GameMode = {
  ONLINE: 'ONLINE',
  AI: 'AI',
  PVP: 'PVP'
};

// 按钮点击区域（逻辑坐标 1334x750，引擎与渲染共用）
window.UI_RECTS = {
  // 主页（横屏）v19：三模式 + 二元玩法统一为 2 列网格，入口层级清晰
  online:   { x: 467, y: 462, w: 400, h: 76 },   // 在线匹配（整行主入口）
  vsAI:     { x: 467, y: 550, w: 192, h: 68 },   // 人机对战
  vsPVP:    { x: 675, y: 550, w: 192, h: 68 },   // 双人对战
  // 角色卡片：i=0..3，{x:303+i*186, y:196, w:170, h:250}
  cardBaseX: 303,
  cardStepX: 186,
  cardY: 196,
  cardW: 170,
  cardH: 250,
  // 总结算
  again:    { x: 437, y: 520, w: 220, h: 84 },   // 再来一局
  menu:     { x: 677, y: 520, w: 220, h: 84 },   // 返回主页
  // 小局结算继续按钮
  roundContinue: { x: 517, y: 536, w: 300, h: 78 },
  // v15 对局内暂停按钮（战斗右上角，避开 DOM 静音/全屏按钮所在的页面右上角）
  pauseBtn: { x: 1080, y: 16, w: 52, h: 52 },
  // v15 暂停面板按钮
  pauseResume: { x: 467, y: 396, w: 400, h: 68 },
  pauseRestart: { x: 467, y: 478, w: 400, h: 68 },
  pauseMenu: { x: 467, y: 560, w: 400, h: 68 },
  // v19 主页「神射手之路」入口：与对战按钮同列同宽、加大点击区，与底部提示条留足呼吸
  trialBtn:   { x: 467, y: 630, w: 192, h: 58 },   // 神射手试炼
  profileBtn: { x: 675, y: 630, w: 192, h: 58 },   // 战绩与成就
  // v18 战绩档案页
  profileBack: { x: 542, y: 650, w: 250, h: 62 },
  dailyBtn:    { x: 1010, y: 556, w: 284, h: 74 }, // 进入今日挑战
  // v18 试炼选关页
  trialBack:  { x: 542, y: 650, w: 250, h: 62 },
  trialStart: { x: 1010, y: 556, w: 284, h: 74 },
  trialDaily: { x: 36, y: 606, w: 340, h: 62 },   // v19：试炼页直达每日挑战
  // v19 核心新机制「格挡」按钮（双方对称，弹药 HUD 下方、避开中央试炼条）
  guard0: { x: 18, y: 202, w: 140, h: 44 },
  guard1: { x: 1176, y: 202, w: 140, h: 44 },
  // v19：12 关 4×3 网格
  trialCardBaseX: 410,
  trialCardStepX: 132,
  trialCardY: 196,
  trialCardW: 120,
  trialCardH: 132,
  trialCardGapY: 12,
  // v18 试炼结算按钮（与总结算共用位置）
  trialRetry: { x: 437, y: 520, w: 220, h: 84 },
  trialNext:  { x: 437, y: 520, w: 220, h: 84 },
  trialMenu:  { x: 677, y: 520, w: 220, h: 84 }
};
