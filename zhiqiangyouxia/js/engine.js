/**
 * 掷枪对决 (Spear Duel) — 对战引擎 v19（格挡盾 / 精准落点 / 试炼与段位）
 * 负责人：主程序 (Lead Programmer)
 *
 * v15 改造（截图审视三项修复）：
 * - D5 对局暂停：新增 PAUSED 状态与 pause/resume/quitToMenu，暂停时冻结物理/AI/计时，
 *   提供"继续/重新开始/返回主页"；战斗右上角暂停按钮；失焦自动暂停。
 * - D1 飘字错峰：同部位连续命中的伤害飘字按 FLOATER_STACK_GAP 纵向错峰堆叠，避免重叠糊字。
 * - D2 换台提示合并：换台升降期间只保留 drawLiftHint 一条轻量提示，抑制"开战！"大 toast。
 *
 * v14 改造（专注体验优化）：
 * - 删除 v13 的连击系统与绝境爆发（玩家反馈：不要堆规则，要优化体验）；
 *   保留局末评级并重构为三因子：命中率 + 爆头 + 造成伤害（不再依赖连击）。
 * - 零帧起手（v13）保留：换台动画后台平滑进行，玩家/AI 第一帧即可投掷。
 * - 体验优化：① 投掷手感——轨迹预演点更密、落点预测更完整；② AI——思考节奏更自然、
 *   抖动微调使命中率贴近人类，搜索网格轻量化降低卡顿；③ 视觉反馈——新增命中冲击环、
 *   飘字弹出缩放；④ 性能——粒子/尾迹上限保持，命中特效轻量单环。
 *
 * v13 改造（零帧起手 + 丰富对决，部分保留）：
 * - 换台动画“看得见但不等候”：保留缓慢平滑升降（PLATFORM_LIFT_TIME≈1.2s），
 *   结算面板消失后直接进入 PLAYING——台体在后台继续缓慢升降，玩家/AI 从第一帧即可投掷，
 *   无缝零帧起手；LIFTING 状态保留兼容但正常流程不再进入。
 *
 * v12 改造（换台动画可见化，v13 起仅保留兼容）：
 * - 换台动画从“结算面板背后播放”改为独立 LIFTING 阶段：倒下时只重排高度数据、
 *   台体停在旧高度（deferAnim）；结算面板消失后进入 LIFTING，台体以 PLATFORM_LIFT_TIME(72≈1.2s)
 *   缓慢抬/降到新高度，玩家随台同步；动画完成自动进入 PLAYING
 *
 * v11 改造（回合制规则校准，对齐《标枪王者》回合玩法）：
 * - 一场比赛 = 三局两胜（每局 1 条命）：一方血量（12）归零只输掉这一局，双方回满血、
 *   回满 3 支标枪进入下一局，整场比分保留、不重开整场
 * - 双方同时各自投掷（各自独立瞄准、不轮流）；滑动一次投 1 支；**单轮最多连续投 3 支**，
 *   投空（ammo<=0）后进入 RELOAD_TIME(2.0s) 补充缓冲，结束一次补满 3 支；整场无限补充
 *   （v11 停用“未打空逐支回补”，确保不会出现“一局投不完/一直连发”的错觉）
 * - 有人倒下即为下一局重新随机双方高台（v12 起台体先停在旧高度，动画延后到 LIFTING 阶段播放）；
 *   保留 v10 公平规则：可同高、高低方轮换
 * - 保留 v9：MAX_HP 12（每局一条命）、头/身/腿部位伤害、每方每局一次轻点特技、AI 同节奏、
 *   固定 60Hz 步长 + 渲染插值、风力、粒子/飘字/震屏/toast、音效名与 hooks
 *
 * 依赖：window.GAME_CONFIG / window.GameState / window.GameMode / window.UI_RECTS /
 *       window.CHARACTERS(可选) / window.Renderer(可选) / window.GameAudio(可选)
 */
(function (global) {
  'use strict';

  var CFG = global.GAME_CONFIG;
  var ST = global.GameState;
  var MODE = global.GameMode;
  var PROG = global.Progression || null;

  var COIN_KEY = 'spearDuelCoins';
  var STREAK_KEY = 'spearDuelStreak';
  var TRAIL_MAX = CFG.TRAIL_MAX || 14;
  var PARTICLE_MAX = CFG.PARTICLE_MAX || 80;

  // 按钮/卡片区域兜底（优先使用 window.UI_RECTS；横屏 1334x750）
  var UIR = global.UI_RECTS || {};
  var UI = {
    online: UIR.online || { x: 467, y: 472, w: 400, h: 84 },
    vsAI: UIR.vsAI || { x: 467, y: 570, w: 192, h: 78 },
    vsPVP: UIR.vsPVP || { x: 675, y: 570, w: 192, h: 78 },
    cardBaseX: typeof UIR.cardBaseX === 'number' ? UIR.cardBaseX : 303,
    cardStepX: typeof UIR.cardStepX === 'number' ? UIR.cardStepX : 186,
    cardY: typeof UIR.cardY === 'number' ? UIR.cardY : 196,
    cardW: typeof UIR.cardW === 'number' ? UIR.cardW : 170,
    cardH: typeof UIR.cardH === 'number' ? UIR.cardH : 250,
    again: UIR.again || { x: 437, y: 520, w: 220, h: 84 },
    menu: UIR.menu || { x: 677, y: 520, w: 220, h: 84 },
    roundContinue: UIR.roundContinue || { x: 517, y: 536, w: 300, h: 78 },
    pauseBtn: UIR.pauseBtn || { x: 1080, y: 16, w: 52, h: 52 },
    pauseResume: UIR.pauseResume || { x: 467, y: 396, w: 400, h: 68 },
    pauseRestart: UIR.pauseRestart || { x: 467, y: 478, w: 400, h: 68 },
    pauseMenu: UIR.pauseMenu || { x: 467, y: 560, w: 400, h: 68 },
    trialBtn: UIR.trialBtn || { x: 467, y: 656, w: 192, h: 40 },
    profileBtn: UIR.profileBtn || { x: 675, y: 656, w: 192, h: 40 },
    profileBack: UIR.profileBack || { x: 542, y: 650, w: 250, h: 62 },
    dailyBtn: UIR.dailyBtn || { x: 1010, y: 556, w: 284, h: 74 },
    trialBack: UIR.trialBack || { x: 542, y: 650, w: 250, h: 62 },
    trialStart: UIR.trialStart || { x: 1010, y: 556, w: 284, h: 74 },
    trialDaily: UIR.trialDaily || { x: 36, y: 606, w: 340, h: 62 },
    guard0: UIR.guard0 || { x: 18, y: 202, w: 140, h: 44 },
    guard1: UIR.guard1 || { x: 1176, y: 202, w: 140, h: 44 },
    trialRetry: UIR.trialRetry || { x: 437, y: 520, w: 220, h: 84 },
    trialNext: UIR.trialNext || { x: 437, y: 520, w: 220, h: 84 },
    trialMenu: UIR.trialMenu || { x: 677, y: 520, w: 220, h: 84 }
  };

  // 内置兜底角色（characters.js 未加载时使用，结构同契约第三节）
  var FALLBACK_CHARS = [
    { id: 'ranger', name: '游侠·罗宾', title: '均衡射手', weapon: '长弓', style: 'ranger',
      color: '#5ad1e6', dmgBody: 1, dmgHead: 2, dmgLeg: 1, special: 'none', specialName: '精准射击',
      desc: '弹道稳定，新手首选', cost: 0 },
    { id: 'thor', name: '雷神·托尔', title: '重锤战神', weapon: '雷神之锤', style: 'thor',
      color: '#ffd54f', dmgBody: 2, dmgHead: 3, dmgLeg: 1, special: 'slam', specialName: '雷霆下砸',
      desc: '投出后点击屏幕，巨锤加速下坠', cost: 0 },
    { id: 'archer', name: '箭雨·希尔', title: '连珠箭手', weapon: '三连箭', style: 'archer',
      color: '#a5d6a7', dmgBody: 1, dmgHead: 2, dmgLeg: 1, special: 'split', specialName: '箭雨分裂',
      desc: '投出后点击屏幕，一箭裂为三箭', cost: 0 },
    { id: 'bomber', name: '爆破·巴特', title: '爆破专家', weapon: '炸弹', style: 'bomber',
      color: '#ff8a65', dmgBody: 2, dmgHead: 2, dmgLeg: 1, special: 'boom', specialName: '范围爆破',
      desc: '投出后点击屏幕，原地范围爆炸', cost: 0 }
  ];

  // 在线匹配随机昵称池
  var NICKNAMES = [
    '标枪小王子', '夜行者77', '雷霆一击', '风中追影', '神射阿飞',
    '荒野镖客', '雪原孤狼', '落日游侠', '箭无虚发', '小锤锤80',
    '爆炸即艺术', '百步穿杨', '月下独投', '疾风剑豪', '不屈战神'
  ];

  // 引擎持有的唯一状态对象 G（渲染器每帧只读它）
  var G = null;

  /* ---------------- 工具函数 ---------------- */
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function randRange(a, b) { return a + Math.random() * (b - a); }
  function randInt(n) { return Math.floor(Math.random() * n); }
  function inRect(x, y, r) { return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
  function playSound(name) {
    if (global.GameAudio && typeof global.GameAudio.play === 'function') global.GameAudio.play(name);
  }

  // 读取当前角色表（延迟解析，characters.js 晚于本文件加载也可生效），缺字段补默认值
  function getChars() {
    var src = (Array.isArray(global.CHARACTERS) && global.CHARACTERS.length) ? global.CHARACTERS : FALLBACK_CHARS;
    var list = [];
    for (var i = 0; i < src.length; i++) {
      var c = src[i] || {};
      list.push({
        id: c.id || ('char' + i),
        name: c.name || ('角色' + (i + 1)),
        title: c.title || '',
        weapon: c.weapon || '',
        style: c.style || c.id || 'ranger',
        color: c.color || CFG.PALETTE.p1,
        dmgBody: typeof c.dmgBody === 'number' ? c.dmgBody : CFG.BODY_DAMAGE,
        dmgHead: typeof c.dmgHead === 'number' ? c.dmgHead : CFG.HEAD_DAMAGE,
        dmgLeg: typeof c.dmgLeg === 'number' ? c.dmgLeg : CFG.LEG_DAMAGE,
        special: c.special || 'none',
        specialName: c.specialName || '',
        desc: c.desc || '',
        cost: c.cost || 0,
        raw: src[i]
      });
    }
    return list;
  }

  // 线段 P0->P1 到点 C 的最短距离（连续碰撞检测，防高速穿透）
  function segDistPoint(x0, y0, x1, y1, cx, cy) {
    var dx = x1 - x0, dy = y1 - y0;
    var len2 = dx * dx + dy * dy;
    var t = len2 > 0 ? ((cx - x0) * dx + (cy - y0) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    var ex = x0 + t * dx - cx;
    var ey = y0 + t * dy - cy;
    return Math.sqrt(ex * ex + ey * ey);
  }

  // 统一物理步：真实飞行、轨迹预测、AI 数值搜索共用
  function stepSpear(s, wind) {
    s.vx = s.vx * CFG.AIR_DRAG + wind * CFG.WIND_SCALE;
    s.vy = s.vy * CFG.AIR_DRAG + CFG.GRAVITY;
    s.x += s.vx;
    s.y += s.vy;
  }

  function outOfBounds(x, y) {
    var buf = 80;
    return x > CFG.W + buf || x < -buf || y > CFG.H + buf;
  }

  // 平台顶面 y（v6 每回合随机静态平台：直接返回 topY，保留签名兼容）
  function platTopAt(plat, t) {
    return plat ? plat.topY : CFG.GROUND_Y;
  }

  // 单方瞄准状态（v9：P1 / P2 各一份，互不干扰）
  function makeAim(owner) {
    return {
      owner: owner,
      active: false,
      pid: -1,
      startX: 0, startY: 0,
      curX: 0, curY: 0,
      power: 0, angle: 0,
      trajectory: [],
      impact: null
    };
  }

  function makePlayer(x, color) {
    var footY = CFG.PLATFORM_BASE_MIN || CFG.GROUND_Y;
    return {
      x: x,
      footY: footY,
      headY: footY - CFG.BODY_H + CFG.HEAD_R,
      bodyY: footY - CFG.BODY_H * 0.5,
      legY: footY - CFG.LEG_Y_OFFSET,
      hp: CFG.MAX_HP,
      maxHp: CFG.MAX_HP,
      color: color,
      hitFlash: 0,
      ammo: CFG.MAG_SIZE || 3,   // v9 弹匣剩余标枪
      reloadT: 0,                // v9 补充倒计时（帧）
      // v14 对局统计（用于局末评级三因子：命中率 + 爆头 + 造成伤害）
      shots: 0,                  // 本局投掷数
      hits: 0,                   // 本局命中数
      headshots: 0,              // 本局爆头数
      damageDealt: 0,            // 本局造成的伤害总量
      grade: '-'                 // 局末评级 S/A/B/C
    };
  }

  function loadInt(key) {
    try {
      if (typeof global.localStorage === 'undefined') return 0;
      var v = parseInt(global.localStorage.getItem(key), 10);
      return isNaN(v) || v < 0 ? 0 : v;
    } catch (e) { return 0; }
  }
  function saveInt(key, val) {
    try {
      if (typeof global.localStorage !== 'undefined') global.localStorage.setItem(key, String(val));
    } catch (e) {}
  }

  /* ---------------- 引擎 ---------------- */
  function GameEngine(canvas, hooks) {
    this.canvas = canvas || null;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.hooks = hooks || {};
    this._running = false;
    this._raf = 0;
    this._alpha = 1;
    this._aiTimer = 0;
    this._aiSpecialDelay = 0;
    this._matchOppIdx = -1;
    this._thrown = false;
    this._pointerOwner = {};   // v9：pointerId -> owner（多点触控 / 鼠标独立追踪）

    var chars = getChars();
    var P = CFG.PALETTE;
    var c0 = chars[0];
    var c1 = chars[1 % chars.length];
    var scene = 0;
    var aim0 = makeAim(0), aim1 = makeAim(1);

    G = {
      state: ST.MENU,
      mode: MODE.AI,
      turn: 0,                      // v9 保留兼容字段（实时互投，不再轮换）
      players: [ makePlayer(CFG.P1_X, c0.color || P.p1), makePlayer(CFG.P2_X, c1.color || P.p2) ],
      platforms: [],
      platformLastHigh: -1,         // v10：上一局（非同高时）站高台的一方，用于高低轮换公平
      platformRel: 'same',          // v10：本局高度关系 'same' | 'p1High' | 'p2High'
      platformDiff: 0,              // v10：本局两平台高度差（px）
      wind: 0,
      spears: [],
      aiming: false,                // 兼容：任一方正在拖拽瞄准
      aim: aim0,                    // 兼容：指向 P1 的 aim
      aims: [aim0, aim1],           // v9：双方独立瞄准
      trajectory: aim0.trajectory,  // 兼容：指向 P1 的轨迹
      particles: [],
      floaters: [],
      hitRings: [],                 // v14：命中冲击环（轻量视觉反馈）
      shake: 0,
      time: 0,
      roundPause: 0,
      winner: -1,
      roundWinner: -1,
      firstDead: -1,                // v9：本局最先血量归零的一方（处理同帧互杀）
      matchScore: [0, 0],
      roundIndex: 0,
      roundOverTimer: 0,
      liftBanner: '',               // v12：换台动画阶段提示文字
      liftTotal: 72,                // v12：换台动画总帧数
      liftLeft: 0,                  // v12：换台动画剩余帧数
      toast: '',
      toastLife: 0,
      aiThinking: false,
      aiStyle: 'steady',            // v17：对手性格 steady / sniper / rush
      specialUsed: [false, false],  // v9：每方每局一次
      guardLeft: [1, 1],            // v19：每小局每方 1 次格挡盾
      guardActive: [0, 0],          // v19：格挡激活剩余帧数
      matchTimer: 0,
      opponentName: '',
      coins: loadInt(COIN_KEY),
      winStreak: loadInt(STREAK_KEY),
      selectedChar: 0,
      p1Char: c0.raw || c0,
      p2Char: c1.raw || c1,
      scene: scene,
      sceneName: (CFG.SCENES && CFG.SCENES[scene]) ? CFG.SCENES[scene].name : '',
      // v18：神射手之路（元玩法，不进入常规对战时为 null）
      challenge: null,
      rankResult: null,
      roundUnlocked: [],
      trialResult: null,
      trialIdx: 0,
      matchStats: [null, null]
    };

    this.G = G;
    this.setupPlatforms(0);
  }

  /* ---------------- 静态随机高台 ---------------- */
  // 由平台顶面同步玩家各部位坐标
  GameEngine.prototype.syncPlayerToPlatform = function (i) {
    var p = G.players[i], plat = G.platforms[i];
    if (!p || !plat) return;
    p.footY = plat.topY;
    p.headY = p.footY - CFG.BODY_H + CFG.HEAD_R;
    p.bodyY = p.footY - CFG.BODY_H * 0.5;
    p.legY = p.footY - CFG.LEG_Y_OFFSET;
  };

  // v10：每小局开始重新随机两侧静态台面高度（局内不再移动）
  // - 允许同高（PLAT_SAME_CHANCE），同高时两边完全一致
  // - 非同高时高度差在 [PLAT_DIFF_MIN, PLAT_DIFF_MAX] 内随机
  // - 公平轮换：若本局随机到的高方与上一局（非同高）相同，则以 PLAT_FLIP_CHANCE 翻转
  // v11：animate=true 时（有人倒下→换局）旧台体不瞬移，而是从旧高度平滑抬/降到新高度
  GameEngine.prototype.setupPlatforms = function (roundIdx, animate, deferAnim) {
    var oldTops = null;
    // 旧台面左右两端先各生成少量尘土，提示玩家台子换位/重启
    if (G.platforms && G.platforms.length) {
      oldTops = [];
      for (var oi = 0; oi < G.platforms.length; oi++) {
        var old = G.platforms[oi];
        if (!old) { oldTops.push(null); continue; }
        oldTops.push(old.topY);
        this.spawnParticles(old.x - old.w / 2, old.topY, CFG.PALETTE.groundTop, 6);
        this.spawnParticles(old.x + old.w / 2, old.topY, CFG.PALETTE.groundTop, 6);
      }
    }
    var baseMin = CFG.PLATFORM_BASE_MIN;
    var baseMax = CFG.PLATFORM_BASE_MAX;
    var topMin = CFG.PLATFORM_TOP_MIN;
    var topMax = CFG.PLATFORM_TOP_MAX;
    // 每次调用时读取，便于运行期调整/测试
    var sameChance = (typeof CFG.PLATFORM_SAME_CHANCE === 'number') ? CFG.PLATFORM_SAME_CHANCE : 0.16;
    var diffMin = Math.max(0, (typeof CFG.PLATFORM_DIFF_MIN === 'number') ? CFG.PLATFORM_DIFF_MIN : 24);
    var diffMaxRaw = (typeof CFG.PLATFORM_DIFF_MAX === 'number') ? CFG.PLATFORM_DIFF_MAX : 110;
    var flipChance = (typeof CFG.PLATFORM_FLIP_CHANCE === 'number') ? CFG.PLATFORM_FLIP_CHANCE : 0.8;
    var diffMax = Math.min(diffMaxRaw, baseMax - baseMin);
    if (diffMax < diffMin) diffMax = diffMin;

    var b0, b1, rel;
    if (Math.random() < sameChance) {
      // 同高：双方抽取同一个高度（完全对等）
      var sameY = Math.round(randRange(baseMin, baseMax));
      b0 = sameY; b1 = sameY;
      rel = 'same';
      // 同高不覆盖 platformLastHigh，下一局继续沿用上一次的高低轮换记忆
    } else {
      var diff = randRange(diffMin, diffMax);
      var highY = Math.round(randRange(baseMin, baseMax - diff)); // y 越小台面越高
      var lowY = highY + Math.round(diff);                        // y 越大台面越低
      var highSide = Math.random() < 0.5 ? 0 : 1;                // 本局初始高方（0=P1, 1=P2）
      var lastHigh = G.platformLastHigh;
      if (lastHigh >= 0 && lastHigh <= 1 && highSide === lastHigh && Math.random() < flipChance) {
        highSide = 1 - highSide; // 公平：尽量不让同一方连续站高台
      }
      if (highSide === 0) { b0 = highY; b1 = lowY; }
      else                { b0 = lowY;  b1 = highY; }
      G.platformLastHigh = highSide;
      rel = highSide === 0 ? 'p1High' : 'p2High';
    }
    b0 = clamp(b0, topMin, topMax);
    b1 = clamp(b1, topMin, topMax);

    G.platformRel = rel;
    G.platformDiff = Math.abs(b0 - b1);

    var xs = [CFG.P1_X, CFG.P2_X];
    var bases = [b0, b1];
    var plats = [];
    var liftFrames = Math.max(1, Math.round(CFG.PLATFORM_LIFT_TIME || 72));
    var doAnim = !!animate && !!oldTops;
    for (var i = 0; i < 2; i++) {
      var startY = (doAnim && oldTops[i] !== null && oldTops[i] !== undefined) ? oldTops[i] : bases[i];
      var animating = doAnim && oldTops[i] !== null && oldTops[i] !== undefined && Math.abs(startY - bases[i]) > 0.01;
      // v12：deferAnim 时本帧台体仍停在旧高度（结算面板背后不播放），把动画留到 LIFTING 阶段
      var hold = animating && !!deferAnim;
      plats.push({
        x: xs[i],
        w: CFG.PLATFORM_W,
        topY: animating ? startY : bases[i],   // 当前显示高度（动画中逐帧变化）
        baseY: animating ? startY : bases[i],
        fromTopY: startY,
        toTopY: bases[i],
        liftFrames: animating ? (hold ? 0 : liftFrames) : 0,  // v12：延后时在 LIFTING 启动时才置满
        liftTotal: liftFrames,
        liftPending: hold,                                    // v12：等待 LIFTING 阶段启动
        amp: 0,
        phase: 0,
        speed: 0,
        dir: 0
      });
    }
    G.platforms = plats;
    for (i = 0; i < 2; i++) this.syncPlayerToPlatform(i);
    if (!deferAnim) playSound('lift');
  };

  // v12：结算面板消失后启动换台动画——把 pending 的平台动画帧数置满
  GameEngine.prototype.startPlatformLift = function () {
    if (!G.platforms || !G.platforms.length) return;
    var any = false;
    for (var i = 0; i < G.platforms.length; i++) {
      var p = G.platforms[i];
      if (p && p.liftPending) {
        p.liftFrames = p.liftTotal;
        p.liftPending = false;
        any = true;
      }
    }
    if (any) playSound('lift');
  };

  // v11：换台过渡——台体从旧高度平滑抬/降到新高度（仅发生在倒下→下一局之间）
  GameEngine.prototype.updatePlatformLift = function () {
    if (!G.platforms || !G.platforms.length) return;
    var moved = false;
    for (var i = 0; i < G.platforms.length; i++) {
      var p = G.platforms[i];
      if (!p || !(p.liftFrames > 0)) continue;
      p.liftFrames--;
      var total = Math.max(1, p.liftTotal || 1);
      var k = clamp(1 - p.liftFrames / total, 0, 1);
      var e = k * k * (3 - 2 * k); // smoothstep 缓入缓出
      p.topY = p.fromTopY + (p.toTopY - p.fromTopY) * e;
      p.baseY = p.topY;
      if (p.liftFrames <= 0) { p.topY = p.toTopY; p.baseY = p.toTopY; }
      moved = true;
    }
    if (moved) {
      for (var j = 0; j < G.platforms.length && j < G.players.length; j++) this.syncPlayerToPlatform(j);
    }
  };

  // v11：立即完成换台落位（玩家点击跳过结算时调用）
  GameEngine.prototype.finishPlatformLift = function () {
    if (!G.platforms) return;
    for (var i = 0; i < G.platforms.length; i++) {
      var p = G.platforms[i];
      if (!p) continue;
      if (typeof p.toTopY === 'number') { p.topY = p.toTopY; p.baseY = p.toTopY; }
      p.liftFrames = 0;
    }
    for (var j = 0; j < G.platforms.length && j < G.players.length; j++) this.syncPlayerToPlatform(j);
  };

  // v10：本局高台关系文案（开局 toast / 渲染标签共用）
  GameEngine.prototype.platformRelText = function () {
    if (G.platformRel === 'same') return '同高台';
    var p2Name = (G.mode === MODE.PVP) ? '玩家2' : '对手';
    return G.platformRel === 'p1High' ? '玩家1 高台' : (p2Name + ' 高台');
  };

  // v5：平台静止，仅同步玩家（保留方法名兼容）
  GameEngine.prototype.updatePlatforms = function () {
    for (var i = 0; i < G.platforms.length && i < G.players.length; i++) {
      this.syncPlayerToPlatform(i);
    }
  };

  /* ---------------- 对外方法 ---------------- */
  GameEngine.prototype.start = function () {
    if (this._running) return;
    this._running = true;
    var self = this;
    var STEP = CFG.FIXED_STEP_MS || (1000 / 60);
    var MAX_STEPS = CFG.MAX_STEPS_PER_FRAME || 5;
    var MAX_DT = CFG.MAX_FRAME_MS || 100;
    var last = 0, acc = 0;
    var loop = function (ts) {
      self._raf = global.requestAnimationFrame(loop);
      if (global.document && global.document.hidden) { last = 0; return; }
      if (typeof ts !== 'number') ts = Date.now();
      if (!last) last = ts;
      var dt = ts - last; last = ts;
      if (dt < 0) dt = 0;
      if (dt > MAX_DT) dt = MAX_DT;
      acc += dt;
      var steps = 0;
      while (acc >= STEP && steps < MAX_STEPS) { self.update(); acc -= STEP; steps++; }
      if (steps >= MAX_STEPS) acc = 0;           // 严重卡顿后丢弃积压，避免螺旋
      self._alpha = acc / STEP;                  // 0..1 渲染插值系数
      self.render();
    };
    this._raf = global.requestAnimationFrame(loop);
  };

  GameEngine.prototype.setState = function (name) {
    G.state = name;
    if (this.hooks.onStateChange) this.hooks.onStateChange(G);
  };

  GameEngine.prototype.setMode = function (mode) {
    G.mode = mode;
  };

  // v15 D5：对局暂停/继续/重开/返回主页
  // 仅在对局进行中（PLAYING / ROUND_END）可暂停；记录来源状态以便精确恢复
  GameEngine.prototype.pause = function () {
    if (G.state !== ST.PLAYING && G.state !== ST.ROUND_END) return false;
    G._pausedFrom = G.state;
    // 收起所有瞄准态，避免恢复后出现半截瞄准线
    for (var i = 0; i < G.aims.length; i++) {
      G.aims[i].active = false;
      G.aims[i].trajectory = [];
      G.aims[i].power = 0;
    }
    this._pointerOwner = {};
    this.syncAimFlags();
    this.setState(ST.PAUSED);
    playSound('ui');
    return true;
  };

  GameEngine.prototype.resume = function () {
    if (G.state !== ST.PAUSED) return false;
    var back = G._pausedFrom === ST.ROUND_END ? ST.ROUND_END : ST.PLAYING;
    G._pausedFrom = '';
    this.setState(back);
    playSound('ui');
    return true;
  };

  GameEngine.prototype.restartMatch = function () {
    if (G.challenge && G.challenge.kind === 'trial') {
      this.startTrial(G.trialIdx);
    } else if (G.challenge && G.challenge.kind === 'daily') {
      this.startDaily();
    } else {
      this.initMatch();
      this.setState(ST.PLAYING);
    }
    playSound('ui');
    return true;
  };

  GameEngine.prototype.quitToMenu = function () {
    this.reset();
    playSound('ui');
    return true;
  };

  GameEngine.prototype.clearField = function () {
    var MAG = CFG.MAG_SIZE || 3;
    G.spears = [];
    G.particles = [];
    G.floaters = [];
    G.hitRings = [];
    G.shake = 0;
    G.roundPause = 0;
    G.aiThinking = false;
    G.specialUsed = [false, false];
    G.guardLeft = [1, 1];
    G.guardActive = [0, 0];
    this._aiTimer = 0;
    this._aiSpecialDelay = 0;
    this._thrown = false;
    this.resetAims();
    for (var i = 0; i < G.players.length; i++) {
      G.players[i].ammo = MAG;
      G.players[i].reloadT = 0;
      // v14：每小局重置统计（评级按单局计算）
      G.players[i].shots = 0;
      G.players[i].hits = 0;
      G.players[i].headshots = 0;
      G.players[i].damageDealt = 0;
      G.players[i].grade = '-';
    }
  };

  // v9：重置双方独立瞄准状态
  GameEngine.prototype.resetAims = function () {
    var a0 = makeAim(0), a1 = makeAim(1);
    G.aims = [a0, a1];
    G.aim = a0;
    G.aiming = false;
    G.trajectory = a0.trajectory;
    this._pointerOwner = {};
  };

  // 同步兼容字段 G.aim / G.aiming / G.trajectory（渲染主要读 G.aims）
  GameEngine.prototype.syncAimFlags = function () {
    var a0 = G.aims[0], a1 = G.aims[1];
    G.aiming = !!(a0.active || a1.active);
    if (a1.active && !a0.active) {
      G.aim = a1;
      G.trajectory = a1.trajectory;
    } else {
      G.aim = a0;
      G.trajectory = a0.trajectory;
    }
  };

  // 重置 BO3 比分/小局状态（不触发回调）
  GameEngine.prototype.resetMatchState = function () {
    G.matchScore = [0, 0];
    G.roundIndex = 0;
    G.roundWinner = -1;
    G.firstDead = -1;
    G.roundOverTimer = 0;
    G.platformLastHigh = -1;   // v10：新的一场对局重新开始高低轮换记忆
    G.rankResult = null;       // v18
    G.roundUnlocked = [];
    G.matchStats = [
      { shots: 0, hits: 0, headshots: 0, damageDealt: 0, damageTaken: 0 },
      { shots: 0, hits: 0, headshots: 0, damageDealt: 0, damageTaken: 0 }
    ];
    G.firstLostRound = false;  // v18：是否先输一局（绝地翻盘成就）
  };

  // 返回主页：保留 coins / selectedChar / winStreak
  GameEngine.prototype.reset = function () {
    var chars = getChars();
    var sel = clamp(G.selectedChar, 0, chars.length - 1);
    var p2Idx = (sel + 1) % chars.length;
    var c0 = chars[sel];
    var c1 = chars[p2Idx];
    G.state = ST.MENU;
    G.mode = MODE.AI;
    G.turn = 0;
    G.players[0] = makePlayer(CFG.P1_X, c0.color);
    G.players[1] = makePlayer(CFG.P2_X, c1.color);
    G.wind = 0;
    this.clearField();
    this.resetMatchState();
    G.winner = -1;
    this.setupPlatforms(0);
    G.time = 0;
    G.toast = '';
    G.toastLife = 0;
    G.matchTimer = 0;
    G.opponentName = '';
    G.selectedChar = sel;
    G.p1Char = c0.raw || c0;
    G.p2Char = c1.raw || c1;
    G.scene = 0;
    G.sceneName = (CFG.SCENES && CFG.SCENES[0]) ? CFG.SCENES[0].name : '';
    G.challenge = null;        // v18：返回主页清理挑战态
    G.trialResult = null;
    this._matchOppIdx = -1;
    if (this.hooks.onStateChange) this.hooks.onStateChange(G);
  };

  // 初始化整场对局：按模式选角色、重置 BO3、满血、P1 先手、随机风/场景、setupPlatforms(0)
  GameEngine.prototype.initMatch = function () {
    // v18：已结束的挑战不污染后续普通对局（结算页「再来一局」）
    if (G.challenge && G.challenge.finished) G.challenge = null;
    var chars = getChars();
    var sel = clamp(G.selectedChar, 0, chars.length - 1);
    G.selectedChar = sel;
    var c0 = chars[sel];

    var p2Idx;
    if (G.mode === MODE.ONLINE && this._matchOppIdx >= 0 && this._matchOppIdx < chars.length) {
      p2Idx = this._matchOppIdx;
    } else {
      p2Idx = randInt(chars.length);
      if (chars.length > 1 && p2Idx === sel) p2Idx = (p2Idx + 1) % chars.length;
    }
    var c1 = chars[p2Idx];

    G.p1Char = c0.raw || c0;
    G.p2Char = c1.raw || c1;
    G.players[0] = makePlayer(CFG.P1_X, c0.color);
    G.players[1] = makePlayer(CFG.P2_X, c1.color);

    G.turn = 0;
    G.wind = randRange(-CFG.WIND_MAX, CFG.WIND_MAX);
    var scenes = (CFG.SCENES && CFG.SCENES.length) ? CFG.SCENES : [{ name: '' }];
    G.scene = randInt(scenes.length);
    G.sceneName = scenes[G.scene].name || '';

    this.clearField();
    this.resetMatchState();
    G.winner = -1;
    this.setupPlatforms(0);
    // v17：每场随机一种对手性格，让每次匹配都有不同打法
    var styles = CFG.AI_STYLES || {};
    var styleKeys = Object.keys(styles);
    G.aiStyle = styleKeys.length ? styleKeys[randInt(styleKeys.length)] : 'steady';
    G.toast = '第 1 局 · ' + this.platformRelText() + ' · 同时互投，零帧起手无缝开打';
    G.toastLife = 110;
    this._aiTimer = Math.round(randRange(50, 90)); // 给玩家一点起手时间
    if (G.challenge && G.challenge.kind === 'daily') this.applyDailyToMatch();
    this._matchOppIdx = -1;
  };

  GameEngine.prototype.hasActiveSpears = function (owner) {
    for (var i = 0; i < G.spears.length; i++) {
      var s = G.spears[i];
      if (!s.active) continue;
      if (owner === undefined || s.owner === owner) return true;
    }
    return false;
  };

  GameEngine.prototype.setToast = function (text, life) {
    G.toast = text || '';
    G.toastLife = life || 80;
  };

  // v9：输入归属（PVP 左半屏=P1、右半屏=P2；人机/在线只有 P1 为人类）
  GameEngine.prototype.ownerForInput = function (x) {
    if (G.mode === MODE.PVP) return x < CFG.W * 0.5 ? 0 : 1;
    return 0;
  };

  GameEngine.prototype.aimOwnerByPid = function (pid) {
    var o = this._pointerOwner[pid];
    return (o === 0 || o === 1) ? o : -1;
  };

  GameEngine.prototype.handleInput = function (x, y, type, pid) {
    if (pid === undefined || pid === null) pid = 0;

    // 按钮点击在 'up' 阶段优先处理（MENU / GAME_OVER / ROUND_OVER）
    if (type === 'up' && this.handleButtonClick(x, y)) return;

    if (type === 'down') {
      if (G.state !== ST.PLAYING) return;
      var owner = this.ownerForInput(x);
      if (this.isAI(owner)) return; // AI 控制的角色忽略人类输入
      var p = G.players[owner];
      if (!p || p.hp <= 0) return;

      this._pointerOwner[pid] = owner;
      var a = G.aims[owner];
      a.pid = pid;
      a.startX = x; a.startY = y;
      a.curX = x; a.curY = y;
      a.power = 0; a.angle = 0;
      a.trajectory = [];
      if (p.ammo > 0) {
        // 有弹：进入拖拽瞄准（v9：松手只投 1 支）
        a.active = true;
        this.syncAimFlags();
        if (this.hooks.onAim) this.hooks.onAim(G);
        playSound('aim');
      } else {
        // 弹匣空、补充中：只记录按下点，松手可轻点触发特技
        a.active = false;
        this.syncAimFlags();
      }
    } else if (type === 'move') {
      var ownerM = this.aimOwnerByPid(pid);
      if (ownerM < 0) return;
      var aM = G.aims[ownerM];
      if (!aM.active) return;
      if (G.state !== ST.PLAYING) { aM.active = false; aM.trajectory = []; this.syncAimFlags(); return; }
      aM.curX = x; aM.curY = y;
      this.updateAim(ownerM);
    } else if (type === 'up') {
      var ownerU = this.aimOwnerByPid(pid);
      if (ownerU < 0) ownerU = this.ownerForInput(x);
      delete this._pointerOwner[pid];
      var aU = G.aims[ownerU];
      var pU = G.players[ownerU];
      if (G.state !== ST.PLAYING) { aU.active = false; aU.trajectory = []; this.syncAimFlags(); return; }
      if (this.isAI(ownerU) || !pU || pU.hp <= 0) { aU.active = false; aU.trajectory = []; this.syncAimFlags(); return; }
      aU.curX = x; aU.curY = y;
      if (aU.active) this.updateAim(ownerU);
      var v = this.computeVelocity(ownerU);
      if (aU.active && v.dist >= CFG.MIN_DRAG && pU.ammo > 0) {
        this.throwSpear(v.vx, v.vy, ownerU); // v9：一次滑动 = 一支标枪
      } else {
        aU.active = false;
        aU.trajectory = [];
        this.syncAimFlags();
        // 轻点（或补充中轻点）：己方有在飞标枪且本局未用特技 -> 触发特技
        if (this.hasActiveSpears(ownerU) && !G.specialUsed[ownerU]) {
          this.triggerSpecial(ownerU);
        }
      }
    } else if (type === 'cancel') {
      var ownerC = this.aimOwnerByPid(pid);
      delete this._pointerOwner[pid];
      if (ownerC >= 0) {
        var aC = G.aims[ownerC];
        aC.active = false; aC.trajectory = []; aC.power = 0;
        this.syncAimFlags();
      }
    }
  };

  /* ---------------- 主循环 ---------------- */
  GameEngine.prototype.update = function () {
    G.time++;

    // v15 D5：暂停态冻结物理/AI/计时/平台动画/特效衰减；仅 G.time 继续（渲染呼吸动画用）
    if (G.state === ST.PAUSED) return;

    if (G.toastLife > 0 && --G.toastLife === 0) G.toast = '';
    if (G.shake > 0) { G.shake *= 0.88; if (G.shake < 0.3) G.shake = 0; }

    for (var i = 0; i < G.players.length; i++) {
      var f = G.players[i].hitFlash;
      if (f > 0) G.players[i].hitFlash = Math.max(0, f - 0.06);
    }
    this.updateParticles();
    this.updateFloaters();
    this.updateHitRings();

    // 在线匹配倒计时
    if (G.state === ST.MATCHING) {
      if (--G.matchTimer <= 0) {
        G.matchTimer = 0;
        if (this.hooks.onMatchFound) this.hooks.onMatchFound(G);
        playSound('match');
        this.initMatch();
        this.setState(ST.PLAYING);
      }
      return;
    }

    // 平台每局静止（v6 起不再持续升降）；v11/v13 换局瞬间平滑抬/降落到新高度
    // v13：动画在 PLAYING 后台推进（零帧起手），完成后清理轻量提示
    this.updatePlatformLift();
    if (G.liftLeft > 0) {
      G.liftLeft--;
      if (G.liftLeft === 0) G.liftBanner = '';
    }

    if (G.state === ST.PLAYING) {
      for (var gi = 0; gi < 2; gi++) if (G.guardActive[gi] > 0) G.guardActive[gi]--;
      if (!(G.challenge && G.challenge.kind === 'trial')) this.updateGuardAI();
      this.updateAmmo();      // v9：弹匣自动补充 / 投空整夹装填
      this.updateSpears();

      // 瞄准轨迹每帧刷新（拖动跟手、始终与物理一致）
      for (var oi = 0; oi < 2; oi++) {
        if (G.aims[oi].active && !this.isAI(oi)) this.updateAim(oi);
      }

      // 一方血量归零 -> 本局结束（三局两胜在 advanceRound 判定）；试炼为静态靶不触发
      if (!(G.challenge && G.challenge.kind === 'trial') && (G.players[0].hp <= 0 || G.players[1].hp <= 0)) {
        this.endRound();
      } else if (G.challenge && G.challenge.kind === 'trial') {
        // v18 试炼：对手为静态靶不投掷；用尽限投且场上无在飞标枪 -> 未达标
        var ch = G.challenge;
        if (!ch.finished && ch.used >= ch.shotLimit && !this.hasActiveSpears()) this.finishTrial(false);
      } else if (this.isAI(1)) {
        this.updateAI();
      }
    }

    if (G.state === ST.ROUND_END) {
      if (--G.roundPause <= 0) this.advanceRound();
    } else if (G.state === ST.ROUND_OVER) {
      // 小局结算：倒计时到 0 自动进入下一局（进入 ROUND_OVER 的当帧不扣减）
      if (--G.roundOverTimer <= 0) {
        G.roundOverTimer = 0;
        this.startNextRound();
      }
    } else if (G.state === ST.LIFTING) {
      // v12 兼容分支：正常 v13 流程不会进入。若外部强制进入，则等动画完成精确落位并切回 PLAYING。
      // liftLeft 已在上方统一递减，此处不再重复递减。
      var stillLifting = false;
      for (var li = 0; li < G.platforms.length; li++) {
        if (G.platforms[li] && G.platforms[li].liftFrames > 0) { stillLifting = true; break; }
      }
      if (!stillLifting || G.liftLeft <= 0) this.finishLifting();
    }
  };

  // v11：标枪补充（整场无限，但严格“单轮最多连发 3 支”）
  // - 投空（ammo<=0）：进入整夹补充缓冲，RELOAD_TIME 帧后一次补满 MAG_SIZE
  // - 有剩余：不补充（不能靠等待凑出第 4 支连发）
  GameEngine.prototype.updateAmmo = function () {
    // v18 试炼：限投数即全部弹药，不自动补充
    if (G.challenge && G.challenge.kind === 'trial') return;
    var MAG = CFG.MAG_SIZE || 3;
    for (var i = 0; i < G.players.length; i++) {
      var p = G.players[i];
      if (!p) continue;
      if (p.ammo >= MAG) { p.ammo = MAG; p.reloadT = 0; continue; }
      if (p.ammo <= 0) {
        if (p.reloadT <= 0) p.reloadT = CFG.RELOAD_TIME || 120;
        if (--p.reloadT <= 0) { p.reloadT = 0; p.ammo = MAG; }
      } else {
        p.reloadT = 0;
      }
    }
  };

  // v9：AI 实时投掷节奏（每支一次思考 -> 投 1 支 -> 投空等装填）
  GameEngine.prototype.updateAI = function () {
    var ai = G.players[1];
    if (!ai || ai.hp <= 0 || G.players[0].hp <= 0) return;
    if (this._aiSpecialDelay > 0) {
      if (this.hasActiveSpears(1) && !G.specialUsed[1]) {
        if (--this._aiSpecialDelay <= 0) {
          this._aiSpecialDelay = 0;
          this.triggerSpecial(1);
        }
      } else {
        this._aiSpecialDelay = 0;
      }
    }
    if (this._aiTimer > 0) { this._aiTimer--; return; }
    if (ai.ammo > 0) this.doAIThrow();
  };

  GameEngine.prototype.render = function () {
    if (global.Renderer && typeof global.Renderer.render === 'function') {
      // 为所有标枪写入渲染插值坐标（无主循环时 alpha=1，直接取逻辑坐标）
      var a = (typeof this._alpha === 'number') ? this._alpha : 1;
      for (var i = 0; i < G.spears.length; i++) {
        var s = G.spears[i];
        var px = (typeof s.prevX === 'number') ? s.prevX : s.x;
        var py = (typeof s.prevY === 'number') ? s.prevY : s.y;
        s.rx = px + (s.x - px) * a;
        s.ry = py + (s.y - py) * a;
      }
      global.Renderer.render(this.ctx, G);
    }
  };

  // v9：P2 是否由 AI 控制（人机 / 在线匹配体验）
  GameEngine.prototype.isAI = function (owner) {
    return owner === 1 && (G.mode === MODE.AI || G.mode === MODE.ONLINE);
  };

  /* ---------------- 瞄准 / 投掷 ---------------- */
  GameEngine.prototype.computeVelocity = function (owner) {
    var a = (G.aims && G.aims[owner]) || G.aim;
    var dx = a.startX - a.curX;
    var dy = a.startY - a.curY;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var scale = 1;
    if (dist > CFG.MAX_DRAG) { scale = CFG.MAX_DRAG / dist; dist = CFG.MAX_DRAG; }
    return { vx: dx * scale * CFG.POWER_SCALE, vy: dy * scale * CFG.POWER_SCALE, dist: dist };
  };

  GameEngine.prototype.updateAim = function (owner) {
    var a = (G.aims && G.aims[owner]) || G.aim;
    var v = this.computeVelocity(owner);
    a.power = v.dist / CFG.MAX_DRAG;
    a.angle = Math.atan2(v.vy, v.vx);
    var pred = this.predictImpact(v.vx, v.vy, owner);
    a.trajectory = pred.pts;
    a.impact = pred.impact; // v16：与真实投掷同源的落点命中部位预测（null 表示未命中）
    if (a.active) this.syncAimFlags();
  };

  // v16：用与真实投掷完全一致的物理步 + 线段-球命中判定预演轨迹与落点部位
  // 返回 { pts, impact: null | { part:'head'|'body'|'leg', x, y } }
  GameEngine.prototype.predictImpact = function (vx, vy, owner) {
    var pts = [];
    var ownerP = G.players[owner];
    var oppIdx = 1 - owner;
    var opp = G.players[oppIdx];
    var maxPts = CFG.AIM_PREVIEW_POINTS || 150;
    var gap = Math.max(1, CFG.AIM_PREVIEW_GAP || 1);
    var s = { x: ownerP.x, y: ownerP.footY - CFG.THROW_Y_OFFSET, vx: vx, vy: vy };
    var r = CFG.SPEAR_RADIUS;
    var oppAlive = !!(opp && opp.hp > 0);
    var impact = null;
    for (var i = 0; i < maxPts; i++) {
      for (var k = 0; k < gap; k++) {
        var px = s.x, py = s.y;
        stepSpear(s, G.wind);
        if (oppAlive && !impact) {
          if (segDistPoint(px, py, s.x, s.y, opp.x, opp.headY) <= CFG.HEAD_R + r) {
            impact = { part: 'head', x: s.x, y: s.y };
          } else if (segDistPoint(px, py, s.x, s.y, opp.x, opp.bodyY) <= CFG.BODY_R + r) {
            impact = { part: 'body', x: s.x, y: s.y };
          } else if (segDistPoint(px, py, s.x, s.y, opp.x, opp.legY) <= CFG.LEG_R + r) {
            impact = { part: 'leg', x: s.x, y: s.y };
          }
        }
      }
      pts.push({ x: s.x, y: s.y });
      if (impact) break;
      var plat = G.platforms[oppIdx];
      if (plat && Math.abs(s.x - plat.x) <= plat.w / 2 && s.y >= plat.topY && py < plat.topY) break;
      if (s.y >= CFG.GROUND_Y || outOfBounds(s.x, s.y)) break;
    }
    return { pts: pts, impact: impact };
  };

  // 用统一物理步预演轨迹（供渲染器画平滑曲线）；出手点用投掷方实时 footY
  GameEngine.prototype.computeTrajectory = function (vx, vy, owner) {
    return this.predictImpact(vx, vy, owner).pts;
  };

  GameEngine.prototype.getTurnChar = function (owner) {
    return owner === 0 ? G.p1Char : G.p2Char;
  };

  // v11：投出 1 支标枪（一次滑动 = 一支）；单轮最多连发 3 支，第 3 支出手后立刻进入补充缓冲
  GameEngine.prototype.throwSpear = function (vx, vy, owner) {
    var ownerP = G.players[owner];
    var px = ownerP.x;
    var py = ownerP.footY - CFG.THROW_Y_OFFSET; // 出手点随平台高度
    var ch = this.getTurnChar(owner) || getChars()[0];
    G.spears.push({
      x: px, y: py, prevX: px, prevY: py, rx: px, ry: py, vx: vx, vy: vy,
      angle: Math.atan2(vy, vx),
      owner: owner, active: true, age: 0,
      trail: [ { x: px, y: py } ],
      charId: ch.id || '',
      special: ch.special || 'none'
    });
    this._thrown = true;
    ownerP.shots++;               // v13：投掷统计（局末评级用）
    if (G.challenge && G.challenge.kind === 'trial' && owner === 0) G.challenge.used++;

    // v11：连发消耗；第 3 支投空 -> 立刻进入 2 秒补充缓冲；有剩余时不回补
    ownerP.ammo = Math.max(0, ownerP.ammo - 1);
    if (ownerP.ammo <= 0) {
      ownerP.reloadT = CFG.RELOAD_TIME || 120;
    }

    var a = G.aims && G.aims[owner];
    if (a) { a.active = false; a.trajectory = []; a.power = 0; a.impact = null; }
    this.syncAimFlags();

    if (this.hooks.onThrow) this.hooks.onThrow(G);
    playSound('throw');
  };

  /* ---------------- 特殊技 ---------------- */
  GameEngine.prototype.triggerSpecial = function (owner) {
    if (G.state !== ST.PLAYING || G.specialUsed[owner]) return false;
    if (!this.hasActiveSpears(owner)) return false;
    var ch = this.getTurnChar(owner) || {};
    var kind = ch.special || 'none';
    if (kind === 'none') {
      this.setToast('该角色无特技', 70);
      return false;
    }

    var i, s, sp, a, self = G.spears;
    if (kind === 'slam') {
      for (i = 0; i < self.length; i++) {
        s = self[i];
        if (s.active && s.owner === owner) s.vy += CFG.SLAM_IMPULSE;
      }
    } else if (kind === 'split') {
      // v9：只让「最新投出的一支」在飞标枪分裂为三支，避免多发在飞时瞬间铺满
      var latest = null;
      for (i = 0; i < self.length; i++) {
        s = self[i];
        if (s.active && s.owner === owner) latest = s;
      }
      if (latest) {
        var baseA = Math.atan2(latest.vy, latest.vx);
        var baseSp = Math.sqrt(latest.vx * latest.vx + latest.vy * latest.vy) * CFG.SPLIT_SPEED_KEEP;
        for (var k = -1; k <= 1; k += 2) {
          a = baseA + k * CFG.SPLIT_ANGLE;
          sp = baseSp;
          self.push({
            x: latest.x, y: latest.y, prevX: latest.x, prevY: latest.y, rx: latest.x, ry: latest.y,
            vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
            angle: a, owner: latest.owner, active: true, age: latest.age || 0,
            trail: [ { x: latest.x, y: latest.y } ],
            charId: latest.charId, special: latest.special
          });
        }
      }
    } else if (kind === 'focus') {
      // v17：游侠「精准射击」——对最新在飞标枪做有限角度修正 + 小幅提速，需把握时机（非必中）
      var latestF = null;
      for (i = 0; i < self.length; i++) {
        s = self[i];
        if (s.active && s.owner === owner) latestF = s;
      }
      if (latestF) {
        var oppF = G.players[1 - owner];
        var curA = Math.atan2(latestF.vy, latestF.vx);
        var wantA = Math.atan2(oppF.headY - latestF.y, oppF.x - latestF.x);
        var diff = wantA - curA;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        var step = clamp(diff, -(CFG.FOCUS_MAX_TURN || 0.11), (CFG.FOCUS_MAX_TURN || 0.11));
        var spF = Math.sqrt(latestF.vx * latestF.vx + latestF.vy * latestF.vy) * (CFG.FOCUS_SPEED_KEEP || 1.06);
        var na = curA + step;
        latestF.vx = Math.cos(na) * spF;
        latestF.vy = Math.sin(na) * spF;
        latestF.angle = na;
        this.spawnParticles(latestF.x, latestF.y, ch.color || '#5ad1e6', 10);
      }
    } else if (kind === 'boom') {
      this.doBoom(owner);
    }

    G.specialUsed[owner] = true;
    this.setToast(ch.specialName || '特殊技!', 55);
    if (this.hooks.onSpecial) this.hooks.onSpecial(G);
    playSound('special');
    return true;
  };

  /* ---------------- v19 格挡盾（Guard）：每小局每方 1 次，主动择时挡 1 支 ---------------- */
  // 触发条件：PLAYING / 存活 / 非试炼静态靶 / 尚有次数 / 未处于激活窗口
  GameEngine.prototype.triggerGuard = function (owner) {
    if (G.state !== ST.PLAYING) return false;
    if (G.challenge && G.challenge.kind === 'trial') return false;
    var p = G.players[owner];
    if (!p || p.hp <= 0) return false;
    if (!(G.guardLeft[owner] > 0) || G.guardActive[owner] > 0) return false;
    G.guardLeft[owner] = 0;
    G.guardActive[owner] = Math.max(10, Math.round(CFG.GUARD_WINDOW || 45));
    this.setToast((owner === 0 ? '玩家1' : (this.isAI(1) ? '对手' : '玩家2')) + ' · 格挡！', 40);
    playSound('guard');
    if (this.hooks.onGuard) this.hooks.onGuard(G, owner);
    return true;
  };

  // 成功挡下 1 支来袭标枪：免伤、不计命中、冲击环与飘字反馈
  GameEngine.prototype.onGuardBlock = function (owner, x, y) {
    var p = G.players[owner];
    var cx = p ? p.x : x, cy = p ? p.bodyY : y;
    G.hitRings.push({ x: cx, y: cy, r: 12, life: 22, maxLife: 22, color: '#7fe6d2' });
    G.floaters.push({
      x: cx, y: cy - 46, text: '格挡!',
      color: '#7fe6d2', life: 62, maxLife: 62, pop: 1
    });
    this.spawnParticles(cx, cy, '#7fe6d2', 16);
    G.shake = Math.max(G.shake, 5);
    playSound('guardBlock');
    if (this.hooks.onGuardBlock) this.hooks.onGuardBlock(G, owner);
  };

  // AI 择时格挡：预测来袭标枪落点，在临近命中时按性格概率激活（每小局最多 1 次）
  GameEngine.prototype.updateGuardAI = function () {
    if (!this.isAI(1) || !(G.guardLeft[1] > 0)) return;
    var win = Math.max(10, Math.round(CFG.GUARD_WINDOW || 45));
    var opp = G.players[1];
    if (!opp || opp.hp <= 0) return;
    var style = (CFG.AI_STYLES && CFG.AI_STYLES[G.aiStyle]) || CFG.AI_STYLES.steady;
    var chance = typeof CFG.GUARD_AI_CHANCE === 'object' && CFG.GUARD_AI_CHANCE[G.aiStyle] !== undefined
      ? CFG.GUARD_AI_CHANCE[G.aiStyle] : 0.45;
    // 只在标枪即将命中（约 1 个格挡窗口内）时判定一次，避免过早激活或每帧重复 roll
    for (var i = 0; i < G.spears.length; i++) {
      var s = G.spears[i];
      if (!s.active || s.owner !== 0 || s._guardChecked) continue;
      s._guardChecked = true;
      var sim = { x: s.x, y: s.y, vx: s.vx, vy: s.vy };
      var hitIn = -1;
      for (var f = 1; f <= win; f++) {
        stepSpear(sim, G.wind);
        var partY = null;
        if (Math.abs(sim.x - opp.x) <= CFG.HEAD_R + CFG.SPEAR_RADIUS &&
            Math.abs(sim.y - opp.headY) <= CFG.HEAD_R + CFG.SPEAR_RADIUS) partY = opp.headY;
        else if (Math.abs(sim.x - opp.x) <= CFG.BODY_R + CFG.SPEAR_RADIUS &&
                 Math.abs(sim.y - opp.bodyY) <= CFG.BODY_R + CFG.SPEAR_RADIUS) partY = opp.bodyY;
        else if (Math.abs(sim.x - opp.x) <= CFG.LEG_R + CFG.SPEAR_RADIUS &&
                 Math.abs(sim.y - opp.legY) <= CFG.LEG_R + CFG.SPEAR_RADIUS) partY = opp.legY;
        if (partY !== null) { hitIn = f; break; }
        if (sim.y >= CFG.GROUND_Y || outOfBounds(sim.x, sim.y)) break;
      }
      if (hitIn > 0 && hitIn <= win && Math.random() < chance) {
        this.triggerGuard(1);
        return;
      }
    }
  };

  GameEngine.prototype.doBoom = function (owner) {
    var src = null;
    var i, s;
    for (i = 0; i < G.spears.length; i++) {
      s = G.spears[i];
      if (s.active && s.owner === owner) { src = s; break; }
    }
    if (!src) return;
    var bx = src.x, by = src.y;
    var oppIdx = 1 - owner;
    var opp = G.players[oppIdx];
    // 爆炸距离用对手平台高度推导出的 headY/bodyY
    var dHead = Math.sqrt((bx - opp.x) * (bx - opp.x) + (by - opp.headY) * (by - opp.headY));
    var dBody = Math.sqrt((bx - opp.x) * (bx - opp.x) + (by - opp.bodyY) * (by - opp.bodyY));
    var hit = Math.min(dHead, dBody) <= CFG.BOOM_RADIUS;

    // 结束己方所有仍在飞行的标枪
    for (i = 0; i < G.spears.length; i++) {
      s = G.spears[i];
      if (s.active && s.owner === owner) s.active = false;
    }

    this.spawnParticles(bx, by, CFG.PALETTE.accent2, 34);
    this.spawnParticles(bx, by, CFG.PALETTE.accent, 18);
    G.shake = 16;

    if (hit) {
      this.applyDamage(oppIdx, CFG.BOOM_DAMAGE, 'body', bx, by, true);
    } else {
      // 爆炸落空
      if (!this.hasActiveSpears()) {
        if (this.hooks.onMiss) this.hooks.onMiss(G);
        playSound('miss');
      }
    }
  };

  /* ---------------- 标枪物理与命中 ---------------- */
  GameEngine.prototype.updateSpears = function () {
    for (var i = 0; i < G.spears.length; i++) {
      var s = G.spears[i];
      if (!s.active) continue;
      this.updateSpear(s);
    }
  };

  GameEngine.prototype.updateSpear = function (s) {
    s.prevX = s.x;
    s.prevY = s.y;
    var px = s.x, py = s.y;
    stepSpear(s, G.wind);
    s.age++;
    s.angle = Math.atan2(s.vy, s.vx);
    s.trail.push({ x: s.x, y: s.y });
    if (s.trail.length > TRAIL_MAX) s.trail.shift();

    // 只对对手判定：头 → 身 → 腿，线段-球连续检测防高速穿透
    var oppIdx = 1 - s.owner;
    var opp = G.players[oppIdx];
    var r = CFG.SPEAR_RADIUS;

    var hitPart = null;
    if (segDistPoint(px, py, s.x, s.y, opp.x, opp.headY) <= CFG.HEAD_R + r) hitPart = 'head';
    else if (segDistPoint(px, py, s.x, s.y, opp.x, opp.bodyY) <= CFG.BODY_R + r) hitPart = 'body';
    else if (segDistPoint(px, py, s.x, s.y, opp.x, opp.legY) <= CFG.LEG_R + r) hitPart = 'leg';
    if (hitPart) {
      s.active = false;
      // v19 格挡盾：激活窗口内挡下这 1 支来袭标枪（不造成伤害、不计命中），随后窗口结束
      if (G.guardActive[oppIdx] > 0) {
        G.guardActive[oppIdx] = 0;
        this.onGuardBlock(oppIdx, s.x, s.y);
        return;
      }
      this.applyDamage(oppIdx, this.getDamage(s.owner, hitPart), hitPart, s.x, s.y, false);
      return;
    }

    // 落地：地面 或 落在对手平台台面（上一帧在台面之上）
    var plat = G.platforms[oppIdx];
    if (plat && Math.abs(s.x - plat.x) <= plat.w / 2 && s.y >= plat.topY && py < plat.topY) {
      this.missSpear(s, plat.topY);
      return;
    }
    if (s.y >= CFG.GROUND_Y) { this.missSpear(s, CFG.GROUND_Y); return; }
    if (outOfBounds(s.x, s.y)) { this.missSpear(s, s.y); return; }
    if (s.age >= CFG.FLIGHT_TIMEOUT) { this.missSpear(s, s.y); return; }
  };

  // part: 'head' | 'body' | 'leg'
  GameEngine.prototype.getDamage = function (owner, part) {
    var ch = this.getTurnChar(owner) || {};
    var d;
    if (part === 'head') {
      d = ch.dmgHead;
      if (typeof d !== 'number') d = CFG.HEAD_DAMAGE;
    } else if (part === 'leg') {
      d = ch.dmgLeg;
      if (typeof d !== 'number') d = CFG.LEG_DAMAGE;
    } else {
      d = ch.dmgBody;
      if (typeof d !== 'number') d = CFG.BODY_DAMAGE;
    }
    return d;
  };

  // 统一伤害结算（普通命中 / 爆炸）；part: 'head'|'body'|'leg'
  // v14：攻击方命中/爆头/造成伤害统计（评级三因子）+ 命中冲击环视觉反馈；无连击/绝境规则
  GameEngine.prototype.applyDamage = function (victimIdx, damage, part, hitX, hitY, isBoom) {
    var victim = G.players[victimIdx];
    var attackerIdx = 1 - victimIdx;
    var attacker = G.players[attackerIdx];
    var p = (part === 'head' || part === 'leg') ? part : 'body';
    var isHead = p === 'head';
    var isLeg = p === 'leg';
    var partY = isHead ? victim.headY : (isLeg ? victim.legY : victim.bodyY);

    var dealt = Math.min(damage, victim.hp);   // 实际造成伤害（不超出血量，评级更准确）
    victim.hp -= damage;
    if (victim.hp < 0) victim.hp = 0;
    // v18 试炼：静态靶不会被击倒，命中仅计入目标进度
    if (G.challenge && G.challenge.kind === 'trial' && victim.hp < 1) victim.hp = 1;
    victim.hitFlash = 1;
    if (victim.hp <= 0 && G.firstDead < 0) G.firstDead = victimIdx; // 同帧互杀时以先倒下者为准

    // v14 攻击方统计（命中率 / 爆头 / 造成伤害 -> 局末评级）
    if (attacker) {
      attacker.hits++;
      if (isHead) attacker.headshots++;
      attacker.damageDealt += dealt;
    }

    var text = isHead ? ('爆头! -' + damage) : (isLeg ? ('腿部 -' + damage) : ('-' + damage));
    var color = (isHead || isBoom) ? CFG.PALETTE.accent2 : (isLeg ? CFG.PALETTE.accent : CFG.PALETTE.paper);
    // v15 D1：同受害者、帧龄在窗口内的飘字做纵向错峰，避免连续命中时文字重叠糊成一团
    var stackCount = 0;
    var win = CFG.FLOATER_STACK_WINDOW || 40;
    for (var fi = 0; fi < G.floaters.length; fi++) {
      var of = G.floaters[fi];
      if (Math.abs(of.x - victim.x) < 44 && (of.maxLife - of.life) < win) stackCount++;
    }
    var gap = CFG.FLOATER_STACK_GAP || 30;
    var fy = partY - 34 - stackCount * gap;
    G.floaters.push({
      x: victim.x, y: fy,
      text: text,
      color: color,
      life: 70, maxLife: 70,
      pop: 1                                   // v14：飘字弹出缩放动画起点
    });
    this.spawnParticles(isBoom ? hitX : victim.x, isBoom ? hitY : partY,
      (isHead || isBoom) ? CFG.PALETTE.accent2 : CFG.PALETTE.accent, isHead ? 22 : 14);
    // v14：命中冲击环（爆头/爆炸更大更亮）
    G.hitRings.push({
      x: isBoom ? hitX : victim.x,
      y: isBoom ? hitY : partY,
      r: 6,
      maxR: isHead || isBoom ? 46 : 32,
      life: CFG.HIT_RING_LIFE || 22,
      maxLife: CFG.HIT_RING_LIFE || 22,
      color: (isHead || isBoom) ? CFG.PALETTE.accent2 : CFG.PALETTE.accent
    });
    if (G.hitRings.length > 6) G.hitRings.shift();   // 上限保护：同时最多 6 个环
    G.shake = Math.max(G.shake, isHead ? 14 : (isBoom ? 16 : 8));

    // v18 试炼：静态靶命中目标判定（按部位计数，达标即通关）
    if (G.challenge && G.challenge.kind === 'trial' && victimIdx === 1 &&
        attackerIdx === 0 && !G.challenge.finished) {
      var ch = G.challenge;
      if (ch.goal === 'hit' || isHead) ch.progress++;
      if (ch.progress >= ch.goalCount) this.finishTrial(true);
    }

    if (this.hooks.onHit) this.hooks.onHit(G, victimIdx, damage, isHead, isLeg);
    playSound(isHead ? 'headshot' : 'hit');
  };

  GameEngine.prototype.missSpear = function (s, y) {
    if (!s.active) return;
    s.active = false;
    var gy = Math.min(typeof y === 'number' ? y : s.y, CFG.GROUND_Y);
    this.spawnParticles(s.x, gy, CFG.PALETTE.groundTop, 8);
    // 仅当本回合所有标枪都结束（且不是命中收尾）时通知一次 miss
    if (!this.hasActiveSpears()) {
      if (this.hooks.onMiss) this.hooks.onMiss(G);
      playSound('miss');
    }
  };

  /* ---------------- 回合流转（v9：血量归零结束本局，三局两胜） ---------------- */
  GameEngine.prototype.endRound = function () {
    if (G.state !== ST.PLAYING) return;
    G.roundPause = CFG.TURN_PAUSE;
    for (var i = 0; i < 2; i++) {
      if (G.aims[i]) { G.aims[i].active = false; G.aims[i].trajectory = []; }
    }
    this._pointerOwner = {};
    this.syncAimFlags();
    // 清除仍在飞行的标枪（已命中的保留为定格画面）
    for (var si = G.spears.length - 1; si >= 0; si--) {
      if (G.spears[si].active) G.spears.splice(si, 1);
    }
    G.aiThinking = false;
    this._aiTimer = 0;
    this._aiSpecialDelay = 0;
    this.setState(ST.ROUND_END);
  };

  // v14：按本局命中率 + 爆头 + 造成伤害计算评级 S/A/B/C（去掉连击依赖）
  // score = 命中率*100 + 爆头*8 + 造成伤害*2；阈值 S≥120 / A≥85 / B≥50
  GameEngine.prototype.computeGrade = function (p) {
    if (!p || !p.shots) return 'C';
    var acc = Math.min(1, (p.hits || 0) / p.shots);
    var score = acc * 100 + (p.headshots || 0) * 8 + (p.damageDealt || 0) * 2;
    if (score >= (CFG.GRADE_S || 120)) return 'S';
    if (score >= (CFG.GRADE_A || 85)) return 'A';
    if (score >= (CFG.GRADE_B || 50)) return 'B';
    return 'C';
  };

  // 短暂停顿后：判定本局胜者 / BO3 晋级 / 进入小局结算
  GameEngine.prototype.advanceRound = function () {
    var p0Dead = G.players[0].hp <= 0;
    var p1Dead = G.players[1].hp <= 0;
    if (!p0Dead && !p1Dead) return;

    var rw;
    if (p0Dead && p1Dead) rw = G.firstDead === 0 ? 1 : 0;   // 同帧互杀：后倒下者胜
    else rw = p0Dead ? 1 : 0;

    // v14：本局评级结算（在 clearField 重置统计之前）
    for (var gi = 0; gi < G.players.length; gi++) {
      G.players[gi].grade = this.computeGrade(G.players[gi]);
    }

    // v18：累计整场统计（段位/成就用）+ 单局即时成就
    for (var si = 0; si < 2; si++) {
      var sp = G.players[si], sm = G.matchStats && G.matchStats[si];
      if (sp && sm) {
        sm.shots += sp.shots || 0;
        sm.hits += sp.hits || 0;
        sm.headshots += sp.headshots || 0;
        sm.damageDealt += sp.damageDealt || 0;
        sm.damageTaken += Math.max(0, (CFG.MAX_HP || 12) - Math.max(0, sp.hp));
      }
    }
    if (PROG) G.roundUnlocked = PROG.recordRound({
      headshots: G.players[0].headshots, grade: G.players[0].grade
    });
    if (rw === 1 && G.matchScore[1] === 0) G.firstLostRound = true; // 首局先失

    G.roundWinner = rw;
    G.matchScore[rw] = (G.matchScore[rw] || 0) + 1;
    G.aiThinking = false;
    this._aiTimer = 0;
    this._aiSpecialDelay = 0;

    if (G.matchScore[rw] >= CFG.MATCH_WINS_NEEDED) {
      // 整场结束
      G.winner = rw;
      G.roundOverTimer = 0;
      this.settleRewards();
      this.setState(ST.GAME_OVER);
      if (this.hooks.onWin) this.hooks.onWin(G, rw);
      playSound('win');
      playSound('coin');
      return;
    }

    // v12：有人倒下即为下一局重新随机双方高台，但台体先停在旧高度（deferAnim=true）；
    // 结算面板消失后进入 LIFTING 阶段，玩家才能看到台体缓慢抬/降到新高度
    this.setupPlatforms(G.roundIndex + 1, true, true);

    // 进入小局结算展示（台体保持旧高度，换台动画在面板消失后才播放）
    G.roundOverTimer = CFG.ROUND_OVER_TIME;
    this.setState(ST.ROUND_OVER);
    if (this.hooks.onRoundOver) this.hooks.onRoundOver(G, rw);
    playSound('round');
  };

  // ROUND_OVER -> 下一局（满血、满 3 支连发、重置特技）
  // v13：零帧起手——不再进入 LIFTING 锁定阶段。台体从旧高度缓慢抬/降到新高度的动画
  //      在后台继续播放（updatePlatformLift 每帧推进，玩家随台同步），但状态立即切到 PLAYING，
  //      玩家与 AI 从第一帧即可投掷，无缝衔接；升降进度用 G.liftLeft/liftTotal 供渲染层轻量提示。
  GameEngine.prototype.startNextRound = function () {
    if (G.state !== ST.ROUND_OVER) return;
    G.roundIndex++;
    var MAG = CFG.MAG_SIZE || 3;
    for (var i = 0; i < G.players.length; i++) {
      G.players[i].hp = G.players[i].maxHp || CFG.MAX_HP;
      G.players[i].hitFlash = 0;
      G.players[i].ammo = MAG;
      G.players[i].reloadT = 0;
    }
    G.roundWinner = -1;
    G.firstDead = -1;
    G.roundOverTimer = 0;
    G.turn = 0;                      // 同时各自投：无先手轮换
    this.clearField();
    G.wind = randRange(-CFG.WIND_MAX, CFG.WIND_MAX);
    // v13：启动后台台体升降动画（不锁定），随后立即进入 PLAYING 零帧起手
    this.startPlatformLift();
    G.liftBanner = '第 ' + (G.roundIndex + 1) + ' 局 · ' + this.platformRelText() + ' · 高台重排中';
    G.liftTotal = Math.max(1, Math.round(CFG.PLATFORM_LIFT_TIME || 72));
    G.liftLeft = G.liftTotal;
    this.setState(ST.PLAYING);       // v13：无缝零帧起手（v12 为 ST.LIFTING）
    // v15 D2：换台升降期间只保留 drawLiftHint 一条轻量提示，不再叠加"开战！"大 toast
    G.toast = '';
    G.toastLife = 0;
    // v13：零帧起手——AI 也几乎立即起手（不再等动画 1.2s），保留极短随机避免双方完全同步
    this._aiTimer = Math.round(randRange(6, 18));
    if (this.hooks.onRoundStart) this.hooks.onRoundStart(G);
  };

  // v12 兼容：换台动画完成回调。v13 起正常流程在 PLAYING 后台推进，此函数仅在强制进入 LIFTING 时用于落位切回。
  GameEngine.prototype.finishLifting = function () {
    if (G.state !== ST.LIFTING) { G.liftBanner = ''; G.liftLeft = 0; return; }
    this.finishPlatformLift();       // 确保精确落位
    G.liftBanner = '';
    G.liftLeft = 0;
    this.setState(ST.PLAYING);
    // v15 D2：兼容分支同样不叠加"开战！"大 toast
    G.toast = '';
    G.toastLife = 0;
    this._aiTimer = Math.round(randRange(6, 18));
  };

  // 金币/连胜结算并写回 localStorage
  GameEngine.prototype.settleRewards = function () {
    if (G.winner === 0) {
      G.coins += CFG.COIN_WIN + G.winStreak * CFG.COIN_STREAK_BONUS;
      G.winStreak += 1;
    } else {
      G.winStreak = 0;
    }
    saveInt(COIN_KEY, G.coins);
    saveInt(STREAK_KEY, G.winStreak);

    // v18：段位与成就结算（仅人机/匹配计入段位；本地双人不计入）
    if (PROG) {
      var ms = G.matchStats[0] || {};
      var acc = {
        win: G.winner === 0,
        graded: G.mode !== MODE.PVP && !G.challenge,
        grade: G.players[0].grade,
        shots: ms.shots || 0,
        hits: ms.hits || 0,
        headshots: ms.headshots || 0,
        streak: G.winStreak,
        flawless: G.winner === 0 && (ms.damageTaken || 0) === 0,
        comeback: G.winner === 0 && G.firstLostRound,
        daily: !!(G.challenge && G.challenge.kind === 'daily' && !G.challenge.dailyClaimed),
        coins: G.coins,
        heroId: (G.p1Char && G.p1Char.id) || '',
        heroPlayed: (G.p1Char && G.p1Char.id) || ''
      };
      G.rankResult = PROG.recordMatch(acc);
    }
  };

  /* ---------------- v18：神射手之路（试炼 / 每日挑战） ---------------- */
  // 默认选中第一关未通关的试炼；全通则回到第 1 关
  GameEngine.prototype.pickTrialIdx = function () {
    if (!PROG) return 0;
    var p = PROG.load();
    for (var i = 0; i < PROG.TRIALS.length; i++) {
      if (!(Number(p.trials[String(PROG.TRIALS[i].id)]) > 0)) return i;
    }
    return 0;
  };

  GameEngine.prototype.startTrial = function (idx) {
    if (!PROG) return false;
    var list = PROG.TRIALS || [];
    idx = clamp(Math.floor(idx), 0, list.length - 1);
    var t = list[idx];
    var oldChar = G.selectedChar;
    G.trialIdx = idx;
    if (t.charLock >= 0) G.selectedChar = clamp(t.charLock, 0, 3);
    G.challenge = {
      kind: 'trial', trialId: t.id, idx: idx, cfg: t,
      goal: t.goal, goalCount: t.goalCount, shotLimit: t.shotLimit,
      progress: 0, used: 0, finished: false
    };
    this.setMode(MODE.AI);
    this.initMatch();
    G.selectedChar = oldChar >= 0 ? oldChar : G.selectedChar;
    // 固定高低台与风力（y 越小越高），不随机，便于公平标定与复练
    G.platforms[0].topY = 480;
    G.platforms[1].topY = 480 - t.heightDiff;
    this.syncPlayerToPlatform(0);
    this.syncPlayerToPlatform(1);
    G.wind = t.wind;
    G.scene = 0;
    G.sceneName = (CFG.SCENES && CFG.SCENES[0]) ? CFG.SCENES[0].name : '';
    G.players[0].hp = CFG.MAX_HP || 12;
    G.players[1].hp = CFG.MAX_HP || 12;
    G.players[0].ammo = t.shotLimit;
    G.players[0].reloadT = 0;
    G.players[1].ammo = 0;
    this._aiTimer = 999999;
    G.aiStyle = 'steady';
    G.toast = '试炼 ' + t.id + ' · ' + t.name + ' · ' + t.tip;
    G.toastLife = 200;
    G.trialResult = null;
    this.setState(ST.PLAYING);
    return true;
  };

  GameEngine.prototype.startDaily = function () {
    if (!PROG) return false;
    var ds = PROG.dailyState();
    if (ds.cfg.charLock >= 0) G.selectedChar = clamp(ds.cfg.charLock, 0, 3);
    G.challenge = { kind: 'daily', date: ds.date, cfg: ds.cfg, finished: false, dailyClaimed: ds.done };
    this.startOnlineMatch();
    return true;
  };

  GameEngine.prototype.applyDailyToMatch = function () {
    if (!G.challenge || G.challenge.kind !== 'daily') return;
    var c = G.challenge.cfg;
    G.wind = c.wind;
    G.aiStyle = c.aiStyle;
    if (c.sameHeight) {
      G.platforms[1].topY = G.platforms[0].topY;
      this.syncPlayerToPlatform(1);
    } else if (c.minDiff) {
      var diff = Math.abs(G.platforms[1].topY - G.platforms[0].topY);
      if (diff < c.minDiff) {
        G.platforms[1].topY = G.platforms[0].topY - c.minDiff;
        this.syncPlayerToPlatform(1);
      }
    }
    G.toast = '每日挑战 · ' + c.title + ' · ' + c.desc;
    G.toastLife = 160;
  };

  GameEngine.prototype.finishTrial = function (passed) {
    if (!G.challenge || G.challenge.kind !== 'trial' || G.challenge.finished) return;
    G.challenge.finished = true;
    var t = G.challenge.cfg;
    var stars = passed ? PROG.trialStars(t, G.challenge.used) : 0;
    var res = passed ? PROG.recordTrial(t.id, stars) : null;
    G.trialResult = { passed: passed, stars: stars, trial: t, reward: res };
    G.winner = passed ? 0 : 1;
    if (passed) {
      G.coins += res.rewardCoins;
      saveInt(COIN_KEY, G.coins);
    }
    this.setState(ST.GAME_OVER);
    playSound(passed ? 'win' : 'miss');
    if (passed) playSound('coin');
  };

  /* ---------------- AI 对手（P2 在右侧，向左上投；静态平台目标） ---------------- */
  // 预计算对手静态平台上的头/身/腿位置（v5：局内不随时间变化）
  GameEngine.prototype.prepSimTargets = function (oppIdx) {
    var plat = G.platforms[oppIdx];
    var list = [];
    if (!plat) return list;
    var topY = plat.topY;
    var headY = topY - CFG.BODY_H + CFG.HEAD_R;
    var bodyY = topY - CFG.BODY_H * 0.5;
    var legY = topY - CFG.LEG_Y_OFFSET;
    for (var i = 1; i <= CFG.FLIGHT_TIMEOUT; i++) {
      list.push({
        platX: plat.x,
        platHalfW: plat.w / 2,
        topY: topY,
        headY: headY,
        bodyY: bodyY,
        legY: legY
      });
    }
    return list;
  };

  GameEngine.prototype.doAIThrow = function () {
    var ai = G.players[1];
    if (G.state !== ST.PLAYING || !ai || ai.ammo <= 0 || G.players[0].hp <= 0 || ai.hp <= 0) {
      this._aiTimer = 8;
      return;
    }
    var oppIdx = 0;
    var opp = G.players[oppIdx];
    var maxSpeed = CFG.MAX_DRAG * CFG.POWER_SCALE;
    var best = null;
    // v14：搜索网格轻量化（降低单次思考计算量，减少卡顿尖峰）；精度损失由抖动补偿保持命中率自然
    var ANG_STEPS = CFG.AI_ANG_STEPS || 40, SPD_STEPS = CFG.AI_SPD_STEPS || 20;
    var targets = this.prepSimTargets(oppIdx);

    // 角度 180°~270°：cos<0(向左)、sin<0(向上)；力度 5~maxSpeed
    for (var aiA = 0; aiA < ANG_STEPS; aiA++) {
      var a = Math.PI + (aiA / (ANG_STEPS - 1)) * (Math.PI * 0.5);
      for (var si = 0; si < SPD_STEPS; si++) {
        var sp = 5 + (si / (SPD_STEPS - 1)) * (maxSpeed - 5);
        var res = this.simulateShot(a, sp, G.wind, opp, targets);
        var headHit = res.head <= CFG.HEAD_R + CFG.SPEAR_RADIUS;
        var bodyHit = res.body <= CFG.BODY_R + CFG.SPEAR_RADIUS;
        var legHit = res.leg <= CFG.LEG_R + CFG.SPEAR_RADIUS;
        if (!headHit && !bodyHit && !legHit) continue;
        // 爆头优先；同类中取命中余量最大的轨迹
        var score;
        if (headHit) score = 1000 - res.head * 4;
        else if (bodyHit) score = 600 - res.body * 4;
        else score = 300 - res.leg * 4;
        if (!best || score > best.score) best = { a: a, sp: sp, score: score };
      }
    }

    if (!best) best = { a: Math.PI * 1.25, sp: maxSpeed * 0.55 };

    // v17：按对手性格取抖动/节奏/特技倾向（稳健 / 狙击 / 狂攻），核心规则不变
    var style = (CFG.AI_STYLES && CFG.AI_STYLES[G.aiStyle]) || CFG.AI_STYLES.steady;
    var ANG_J = typeof style.angleJitter === 'number' ? style.angleJitter : CFG.AI_ANGLE_JITTER;
    var SPD_J = typeof style.speedJitter === 'number' ? style.speedJitter : CFG.AI_SPEED_JITTER;
    var aJ = best.a + randRange(-ANG_J, ANG_J);
    var spJ = best.sp * (1 + randRange(-SPD_J, SPD_J));
    spJ = clamp(spJ, 5, maxSpeed);
    var vx0 = Math.cos(aJ) * spJ;
    var vy0 = Math.sin(aJ) * spJ;
    var aim2 = G.aims && G.aims[1];
    if (aim2) {
      aim2.power = spJ / maxSpeed;
      aim2.angle = aJ;
    }
    this.throwSpear(vx0, vy0, 1);   // v9：AI 一次思考也只投 1 支

    // 下一支的思考间隔（实时互投节奏，随性格变化）
    this._aiTimer = Math.round(randRange(style.thinkMin || CFG.AI_THINK_MIN, style.thinkMax || CFG.AI_THINK_MAX));

    // 按性格概率在投出后延迟触发特技（每局每方最多一次）
    var ch = G.p2Char || {};
    if (!G.specialUsed[1] &&
        (ch.special || 'none') !== 'none' && Math.random() < (typeof style.specialChance === 'number' ? style.specialChance : 0.45)) {
      this._aiSpecialDelay = Math.round(randRange(8, 26));
    }
  };

  // 与真实投掷一致的物理模拟，返回轨迹到对手头/身/腿中心的最近距离
  // targets 为 prepSimTargets 预计算的静态对手位置；缺省时按静态平台逐帧计算
  GameEngine.prototype.simulateShot = function (a, sp, wind, opp, targets) {
    var shooter = G.players[1];
    var s = {
      x: shooter.x,
      y: shooter.footY - CFG.THROW_Y_OFFSET,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp
    };
    var px = s.x, py = s.y;
    var minHead = Infinity, minBody = Infinity, minLeg = Infinity;
    var r = CFG.SPEAR_RADIUS;
    for (var i = 0; i < CFG.FLIGHT_TIMEOUT; i++) {
      stepSpear(s, wind);

      // 对手平台静态：footY/headY/bodyY/legY 恒定
      var tg;
      if (targets && targets[i]) {
        tg = targets[i];
      } else {
        var plat = G.platforms[0];
        var topY = plat ? platTopAt(plat, G.time + i + 1) : opp.footY;
        tg = {
          platX: plat ? plat.x : -9999,
          platHalfW: plat ? plat.w / 2 : 0,
          topY: topY,
          headY: topY - CFG.BODY_H + CFG.HEAD_R,
          bodyY: topY - CFG.BODY_H * 0.5,
          legY: topY - CFG.LEG_Y_OFFSET
        };
      }

      var dh = segDistPoint(px, py, s.x, s.y, opp.x, tg.headY);
      var db = segDistPoint(px, py, s.x, s.y, opp.x, tg.bodyY);
      var dl = segDistPoint(px, py, s.x, s.y, opp.x, tg.legY);
      if (dh < minHead) minHead = dh;
      if (db < minBody) minBody = db;
      if (dl < minLeg) minLeg = dl;
      px = s.x; py = s.y;

      // 命中即停（真实标枪命中后失效）：
      // 若该步已进入任一命中圆，结束模拟，保留已记录距离
      if (dh <= CFG.HEAD_R + r || db <= CFG.BODY_R + r || dl <= CFG.LEG_R + r) break;

      // 落在对手平台台面 / 地面 / 出界 -> 结束
      if (Math.abs(s.x - tg.platX) <= tg.platHalfW && s.y >= tg.topY && py < tg.topY) break;
      if (s.y >= CFG.GROUND_Y || outOfBounds(s.x, s.y)) break;
    }
    return { head: minHead, body: minBody, leg: minLeg };
  };

  /* ---------------- 粒子 / 飘字 ---------------- */
  GameEngine.prototype.spawnParticles = function (x, y, color, count) {
    // v7：遵守全局粒子上限（超出上限则截断本次生成数量）
    var room = PARTICLE_MAX - G.particles.length;
    if (room <= 0) return;
    if (count > room) count = room;
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 2 + Math.random() * 6;
      var life = 28 + Math.random() * 28;
      G.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2,
        life: life, maxLife: life,
        color: color, size: 3 + Math.random() * 4
      });
    }
  };

  GameEngine.prototype.updateParticles = function () {
    for (var i = G.particles.length - 1; i >= 0; i--) {
      var p = G.particles[i];
      p.vy += CFG.GRAVITY * 0.3;
      p.vx *= 0.98;
      p.x += p.vx; p.y += p.vy;
      if (--p.life <= 0) G.particles.splice(i, 1);
    }
  };

  GameEngine.prototype.updateFloaters = function () {
    for (var i = G.floaters.length - 1; i >= 0; i--) {
      var f = G.floaters[i];
      f.y -= 0.6;
      if (--f.life <= 0) G.floaters.splice(i, 1);
    }
  };

  // v14：命中冲击环更新（轻量：单环扩散 + 淡出）
  GameEngine.prototype.updateHitRings = function () {
    for (var i = G.hitRings.length - 1; i >= 0; i--) {
      var r = G.hitRings[i];
      if (--r.life <= 0) G.hitRings.splice(i, 1);
    }
  };

  /* ---------------- 按钮命中 ---------------- */
  GameEngine.prototype.cardRect = function (i) {
    return { x: UI.cardBaseX + i * UI.cardStepX, y: UI.cardY, w: UI.cardW, h: UI.cardH };
  };

  GameEngine.prototype.startOnlineMatch = function () {
    // 仅由 startDaily 预置的未完成每日挑战保留挑战态，其余匹配清除旧挑战
    if (!(G.challenge && G.challenge.kind === 'daily' && !G.challenge.finished)) G.challenge = null;
    var chars = getChars();
    this.setMode(MODE.ONLINE);
    G.matchTimer = CFG.MATCH_DURATION;
    G.opponentName = NICKNAMES[randInt(NICKNAMES.length)];
    this._matchOppIdx = randInt(chars.length);
    G.p2Char = chars[this._matchOppIdx].raw || chars[this._matchOppIdx];
    G.aiming = false;
    G.trajectory = [];
    this.setState(ST.MATCHING);
  };

  GameEngine.prototype.selectChar = function (i) {
    var chars = getChars();
    if (i < 0 || i >= chars.length) return false;
    G.selectedChar = i;
    var c = chars[i];
    G.p1Char = c.raw || c;
    // 主页预览同步玩家 1 配色
    if (G.players[0]) G.players[0].color = c.color;
    return true;
  };

  GameEngine.prototype.handleButtonClick = function (x, y) {
    var handled = false;
    if (G.state === ST.MENU) {
      var chars = getChars();
      // 角色卡片（先判定卡片，避免与下方按钮重叠时误触）
      for (var i = 0; i < chars.length && i < 4; i++) {
        if (inRect(x, y, this.cardRect(i))) {
          handled = this.selectChar(i);
          break;
        }
      }
      if (handled) {
        playSound('ui');
        return true;
      }
      if (inRect(x, y, UI.online)) {
        this.startOnlineMatch();
        handled = true;
      } else if (inRect(x, y, UI.vsAI)) {
        G.challenge = null;
        this.setMode(MODE.AI);
        this.initMatch();
        this.setState(ST.PLAYING);
        handled = true;
      } else if (inRect(x, y, UI.vsPVP)) {
        G.challenge = null;
        this.setMode(MODE.PVP);
        this.initMatch();
        this.setState(ST.PLAYING);
        handled = true;
      } else if (inRect(x, y, UI.trialBtn)) {
        G.trialIdx = this.pickTrialIdx();
        this.setState(ST.TRIALS);
        handled = true;
      } else if (inRect(x, y, UI.profileBtn)) {
        this.setState(ST.PROFILE);
        handled = true;
      }
    } else if (G.state === ST.PROFILE) {
      if (inRect(x, y, UI.profileBack)) {
        this.setState(ST.MENU);
        handled = true;
      } else if (inRect(x, y, UI.dailyBtn)) {
        this.startDaily();
        handled = true;
      }
    } else if (G.state === ST.TRIALS) {
      if (inRect(x, y, UI.trialBack)) {
        this.setState(ST.MENU);
        handled = true;
      } else if (inRect(x, y, UI.trialStart)) {
        this.startTrial(G.trialIdx);
        handled = true;
      } else if (inRect(x, y, UI.trialDaily)) {
        this.startDaily();
        handled = true;
      } else {
        var bx = UIR.trialCardBaseX || 410, sx = UIR.trialCardStepX || 132;
        var cy = UIR.trialCardY || 210, cw = UIR.trialCardW || 120;
        var chh = UIR.trialCardH || 178, gy = UIR.trialCardGapY || 22;
        var nT = PROG ? PROG.TRIALS.length : 8;
        for (var ti = 0; ti < nT; ti++) {
          var col = ti % 4, row = Math.floor(ti / 4);
          if (inRect(x, y, { x: bx + col * sx, y: cy + row * (chh + gy), w: cw, h: chh })) {
            G.trialIdx = ti;
            handled = true;
            break;
          }
        }
      }
    } else if (G.state === ST.PLAYING || G.state === ST.ROUND_END) {
      // v15 D5：战斗右上角暂停按钮（仅该矩形内响应，不影响投掷拖拽）
      if (inRect(x, y, UI.pauseBtn)) {
        this.pause();
        handled = true;
      } else if (G.state === ST.PLAYING && inRect(x, y, UI.guard0)) {
        this.triggerGuard(0);
        handled = true; // 点到格挡按钮即消费本次点击，不误触投掷
      } else if (G.state === ST.PLAYING && !this.isAI(1) && inRect(x, y, UI.guard1)) {
        this.triggerGuard(1);
        handled = true;
      }
    } else if (G.state === ST.PAUSED) {
      // v15 D5：暂停面板按钮
      if (inRect(x, y, UI.pauseResume)) {
        this.resume();
        handled = true;
      } else if (inRect(x, y, UI.pauseRestart)) {
        this.restartMatch();
        handled = true;
      } else if (inRect(x, y, UI.pauseMenu)) {
        this.quitToMenu();
        handled = true;
      }
    } else if (G.state === ST.ROUND_OVER) {
      // 小局结算：点击任意位置 / 继续按钮 -> 下一局
      this.startNextRound();
      handled = true;
    } else if (G.state === ST.GAME_OVER) {
      if (G.challenge && G.challenge.kind === 'trial') {
        var tr = G.trialResult;
        var hasNext = !!(tr && tr.passed && PROG && G.trialIdx + 1 < PROG.TRIALS.length);
        if (hasNext && inRect(x, y, UI.trialNext)) {
          this.startTrial(G.trialIdx + 1);
          handled = true;
        } else if (inRect(x, y, UI.trialRetry)) {
          this.startTrial(G.trialIdx);
          handled = true;
        } else if (inRect(x, y, UI.trialMenu)) {
          G.challenge = null;
          G.trialResult = null;
          this.setState(ST.TRIALS);
          handled = true;
        }
      } else if (inRect(x, y, UI.again)) {
        this.initMatch();
        this.setState(ST.PLAYING);
        handled = true;
      } else if (inRect(x, y, UI.menu)) {
        this.reset();
        handled = true;
      }
    }
    if (handled) playSound('ui');
    return handled;
  };

  global.GameEngine = GameEngine;
})(window);
