/**
 * 掷枪对决 (Spear Duel) — 渲染器 v19 / 轻量流畅版
 * 唯一入口 window.Renderer.render(ctx, G)：严格只读 G，逻辑坐标 1334x750（横屏）。
 * v11：回合制校准——单轮最多连发 3 支（HUD 标签「连发」/「补充」）、
 *       有人倒下即重排高台（换局期间台体平滑抬/降到新高度）、三局两胜文案。
 * v12：换台动画独立为 LIFTING 阶段——结算面板消失后，台体缓慢抬/降（约 1.2s，玩家可见），
 *       drawLiftOverlay 绘制「高台重启中」横幅/进度条/升降方向箭头，玩家随台同步。
 * v13：零帧起手——不再进入 LIFTING 锁定；升降动画在 PLAYING 后台继续，drawLiftHint 用轻量
 *       顶部提示 + 两侧箭头标识「重排中·可投掷」（不压暗/不挡抛物线）；局末评级徽章。
 * v14：专注体验优化——删除连击 HUD / 绝境红光 / 连击短提示；新增命中冲击环（hitRings）、
 *       飘字弹出缩放；评级徽章保留（三因子：命中率+爆头+造成伤害）。
 * v15：截图审视三项修复——D5 战斗右上角暂停按钮 + PAUSED 暂停面板（继续/重开/返回主页）；
 *       D1 飘字纵向错峰（引擎层已处理）；D2 换台期间抑制大 toast，只留 drawLiftHint。
 * v10：每局重排高台，在台体上增加「高台 / 低台 / 同高」铭牌，开局 toast 提示高度关系。
 * 覆盖：MENU 横屏主页（左侧标题/金币连胜/出战角色，中间 4 张角色卡 + 模式按钮，右侧高台小剧场）、
 *       MATCHING 横屏雷达 + 左右卡片 VS + 进度条、PLAYING/ROUND_END 三主题场景 + 每局随机高台
 *       （台面厚板 / 支柱 / 底座 / 刻度指针）+ 简洁火柴人（ranger/thor/archer/bomber）
 *       + 顶部比分 HUD + 左右连发 HUD（3 支标枪图标 + x/3 + 补充倒计时/进度条）+ 瞄准轨迹/力度/弹弓皮筋
 *       + 多标枪 + 轻点特技胶囊提示、
 *       ROUND_OVER 小局结算（BO3 比分 + 倒计时 + 下一局）、GAME_OVER 总结算（胜者展示/金币/连胜/彩带）。
 * 约定：所有按钮/卡片矩形从 window.UI_RECTS 读取；场景配色取 GAME_CONFIG.SCENES[G.scene]；
 *       CHARACTERS 缺失时回退 G.p1Char/G.p2Char 与内置默认角色；右上角约 60x60 留给页面静音按钮。
 * 性能：静态背景按场景 id 缓存到离屏 canvas（首帧一次绘制，之后每帧仅 drawImage 一次 + 少量动态氛围）；
 *       火柴人与高台轻量化；战斗路径全部移除 shadowBlur/shadowColor；粒子仅纯色圆；尾迹单条平滑描边。
 */
(function () {
  'use strict';

  var C = window.GAME_CONFIG || {};
  var P = C.PALETTE || {};
  var W = finiteNum(C.W, 1334);
  var H = finiteNum(C.H, 750);
  var GY = finiteNum(C.GROUND_Y, 690);
  var PLAT_W = finiteNum(C.PLATFORM_W, 150);
  var PLAT_H = finiteNum(C.PLATFORM_H, 44);
  var PLAT_TOP_MIN = finiteNum(C.PLATFORM_TOP_MIN, 400);
  var PLAT_TOP_MAX = finiteNum(C.PLATFORM_TOP_MAX, 600);
  var BODY_H = finiteNum(C.BODY_H, 150);
  var HEAD_R = finiteNum(C.HEAD_R, 30);
  var LEG_Y_OFFSET = finiteNum(C.LEG_Y_OFFSET, 22);
  var THROW_OFF = finiteNum(C.THROW_Y_OFFSET, 108);

  var INK = '#12172a';
  var PAPER = '#f5ecd7';
  var GOLD = '#ffcc4d';
  var ORANGE = '#ff8a65';
  var CYAN = '#5ad1e6';
  var FONT = '"PingFang SC","Microsoft YaHei","Hiragino Sans GB","Heiti SC",sans-serif';

  var GS = window.GameState || {
    MENU: 'MENU', MATCHING: 'MATCHING', PLAYING: 'PLAYING', ROUND_END: 'ROUND_END',
    ROUND_OVER: 'ROUND_OVER', GAME_OVER: 'GAME_OVER'
  };
  var GM = window.GameMode || { ONLINE: 'ONLINE', AI: 'AI', PVP: 'PVP' };
  var P = window.Progression || null;   // v18：成长与玩法扩展模块

  function finiteNum(v, fb) { return (typeof v === 'number' && isFinite(v)) ? v : fb; }

  var SCENES_FALLBACK = [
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
  ];
  var SCENES = (C.SCENES && C.SCENES.length) ? C.SCENES : SCENES_FALLBACK;

  // 横屏按钮/卡片兜底矩形（与 config.js v4 UI_RECTS 保持一致）
  var UI_FALLBACK = {
    online: { x: 467, y: 472, w: 400, h: 84 },
    vsAI: { x: 467, y: 570, w: 192, h: 78 },
    vsPVP: { x: 675, y: 570, w: 192, h: 78 },
    cardBaseX: 303, cardStepX: 186, cardY: 196, cardW: 170, cardH: 250,
    again: { x: 437, y: 520, w: 220, h: 84 },
    menu: { x: 677, y: 520, w: 220, h: 84 },
    roundContinue: { x: 517, y: 536, w: 300, h: 78 }
  };

  var DEFAULT_CHARS = [
    { id: 'ranger', name: '游侠·罗宾', title: '均衡射手', weapon: '长弓', style: 'ranger', color: '#5ad1e6', dmgBody: 1, dmgHead: 2, dmgLeg: 1, special: 'none', specialName: '精准射击', desc: '弹道笔直，新手稳赢首选', cost: 0 },
    { id: 'thor', name: '雷神·托尔', title: '重锤战神', weapon: '雷神之锤', style: 'thor', color: '#ffd54f', dmgBody: 2, dmgHead: 3, dmgLeg: 1, special: 'slam', specialName: '雷霆下砸', desc: '轻点放特技，雷锤加速下坠', cost: 0 },
    { id: 'archer', name: '箭雨·希尔', title: '连珠箭手', weapon: '三连箭', style: 'archer', color: '#a5d6a7', dmgBody: 1, dmgHead: 2, dmgLeg: 1, special: 'split', specialName: '箭雨分裂', desc: '轻点放特技，一箭裂三箭', cost: 0 },
    { id: 'bomber', name: '爆破·巴特', title: '爆破专家', weapon: '炸弹', style: 'bomber', color: '#ff8a65', dmgBody: 2, dmgHead: 2, dmgLeg: 1, special: 'boom', specialName: '范围爆破', desc: '轻点放特技，原地范围爆炸', cost: 0 }
  ];

  // 仅用于装饰动画的内部帧计数与飞行物统计（不写 G）
  var frameTick = 0;
  var activeSpearCount = 0;
  var ownerHasSpear = [false, false];

  // ---------- 基础工具 ----------
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function finite(v, fb) { return (typeof v === 'number' && isFinite(v)) ? v : fb; }
  function timeOf(G) {
    return (typeof G.time === 'number' && isFinite(G.time) && G.time > 0) ? G.time : frameTick;
  }
  function uiRect(name) {
    var R = window.UI_RECTS;
    if (R && R[name] && typeof R[name].x === 'number') return R[name];
    return UI_FALLBACK[name];
  }
  function uiNum(name) {
    var R = window.UI_RECTS;
    if (R && typeof R[name] === 'number') return R[name];
    return UI_FALLBACK[name];
  }
  function sceneIdx(G) { return clamp(Math.floor(finite(G.scene, 0)), 0, SCENES.length - 1); }
  function sceneOf(G) { return SCENES[sceneIdx(G)] || SCENES_FALLBACK[0]; }

  function charsList() {
    var arr = window.CHARACTERS;
    return (arr && arr.length) ? arr : DEFAULT_CHARS;
  }
  function normChar(c, idx) {
    if (c && typeof c === 'object' && c.name) return c;
    return DEFAULT_CHARS[idx % 4];
  }
  function menuChar(i, G) {
    var list = charsList();
    var c = list[i] || DEFAULT_CHARS[i];
    return normChar(c, i);
  }
  function charOf(G, idx) {
    var c = idx === 0 ? G.p1Char : G.p2Char;
    if (c && typeof c === 'object' && c.name) return c;
    if (idx === 0) {
      var list = charsList();
      var sel = clamp(Math.floor(finite(G.selectedChar, 0)), 0, list.length - 1);
      return normChar(list[sel], sel);
    }
    var list2 = charsList();
    return normChar(list2[1] || list2[0], 1);
  }
  // 飞行物按 s.charId 优先匹配角色（特技分裂/在线对手）
  function spearChar(G, s, owner) {
    if (s && s.charId) {
      var list = charsList();
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].id === s.charId) return list[i];
      }
    }
    return charOf(G, clamp(finite(owner, 0), 0, 1));
  }
  function aiStyleName(G) {
    var st = C.AI_STYLES && C.AI_STYLES[G.aiStyle];
    return st ? st.name : '';
  }
  function roleName(G, idx) {
    if (idx === 0) return '玩家1';
    var sn = aiStyleName(G);
    if (G.mode === GM.AI) return sn ? ('电脑 · ' + sn) : '电脑';
    if (G.mode === GM.ONLINE) return (G.opponentName ? String(G.opponentName) : '对手') + (sn ? (' · ' + sn) : '');
    return '玩家2';
  }
  function shortName(str, maxChars) {
    var s = String(str || '');
    return s.length > maxChars ? s.slice(0, Math.max(1, maxChars - 1)) + '…' : s;
  }

  // ---------- 颜色工具（带缓存） ----------
  function hexToRgb(hex) {
    if (typeof hex !== 'string') return [255, 255, 255];
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    if (isNaN(n)) return [255, 255, 255];
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  var shadeCache = {};
  function shade(hex, f) {
    var key = hex + '|' + f;
    if (shadeCache[key]) return shadeCache[key];
    var c = hexToRgb(hex);
    var r, g, b;
    if (f >= 0) {
      r = c[0] + (255 - c[0]) * f; g = c[1] + (255 - c[1]) * f; b = c[2] + (255 - c[2]) * f;
    } else {
      r = c[0] * (1 + f); g = c[1] * (1 + f); b = c[2] * (1 + f);
    }
    var out = 'rgb(' + Math.round(clamp(r, 0, 255)) + ',' + Math.round(clamp(g, 0, 255)) + ',' + Math.round(clamp(b, 0, 255)) + ')';
    shadeCache[key] = out;
    return out;
  }
  var alphaCache = {};
  function rgba(hex, a) {
    var key = hex + '|' + a;
    if (alphaCache[key]) return alphaCache[key];
    var c = hexToRgb(hex);
    var out = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
    alphaCache[key] = out;
    return out;
  }

  // ---------- 路径 / 文本 ----------
  function roundRectPath(ctx, x, y, w, h, r) {
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function centeredText(ctx, text, x, y, font, color) {
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function outlinedText(ctx, text, x, y, font, color, strokeCol, strokeW) {
    ctx.save();
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = strokeCol || INK;
    ctx.lineWidth = strokeW || 6;
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color || PAPER;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  function fitFont(ctx, text, size, maxW, weight) {
    var wgt = weight || '900';
    ctx.save();
    ctx.font = wgt + ' ' + size + 'px ' + FONT;
    var tw = ctx.measureText(String(text)).width;
    ctx.restore();
    if (tw > maxW && tw > 0) size = Math.max(14, Math.floor(size * maxW / tw));
    return wgt + ' ' + size + 'px ' + FONT;
  }

  function limb(ctx, x1, y1, x2, y2, color, w, ow) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = w + ow;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  // 按最大宽度折行，返回行数组（toast 限宽 1200 内居中）
  function wrapText(ctx, text, maxW) {
    var lines = [], cur = '';
    var chars = String(text == null ? '' : text).split('');
    for (var i = 0; i < chars.length; i++) {
      if (chars[i] === '\n') { lines.push(cur); cur = ''; continue; }
      var test = cur + chars[i];
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur); cur = chars[i];
      } else {
        cur = test;
      }
    }
    if (cur || !lines.length) lines.push(cur);
    return lines;
  }

  // ---------- 预生成静态装饰（固定种子，确定性，横屏 1334x750） ----------
  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  var decor = {};
  var bokeh = [];
  var confetti = [];
  (function buildDecor() {
    var defs = [{ id: 'night', seed: 1201 }, { id: 'dusk', seed: 3407 }, { id: 'snow', seed: 5501 }];
    for (var d = 0; d < defs.length; d++) {
      var id = defs[d].id;
      var rnd = makeRng(defs[d].seed);
      var D = {
        stars: [], grass: [], rocks: [], pines: [], cacti: [], clouds: [],
        flakes: [], flies: [], motes: [], lights: [], ridges: []
      };
      var i;
      var starN = id === 'dusk' ? 26 : 88;
      for (i = 0; i < starN; i++) {
        D.stars.push({
          x: rnd() * W, y: rnd() * (id === 'dusk' ? 330 : 450),
          r: 0.9 + rnd() * 1.9, ph: rnd() * 6.283, sp: 0.6 + rnd() * 1.6
        });
      }
      for (i = 0; i < 96; i++) {
        D.grass.push({ x: rnd() * (W + 80) - 40, y: GY + 3 + rnd() * 20, h: 10 + rnd() * 19, lean: (rnd() - 0.5) * 11 });
      }
      for (i = 0; i < 18; i++) {
        D.rocks.push({ x: rnd() * W, y: GY + 24 + rnd() * 32, rx: 9 + rnd() * 20, ry: 4 + rnd() * 6, a: 0.16 + rnd() * 0.18 });
      }
      if (id === 'snow') {
        for (i = 0; i < 16; i++) {
          var px = 20 + rnd() * (W - 40);
          if (Math.abs(px - C.P1_X) < 150 || Math.abs(px - C.P2_X) < 150) continue;
          D.pines.push({ x: px, y: GY + 8 + rnd() * 10, h: 64 + rnd() * 66, w: 28 + rnd() * 20 });
        }
        for (i = 0; i < 72; i++) {
          D.flakes.push({ x: rnd() * W, y: rnd() * (H + 40), r: 1.4 + rnd() * 2.3, ph: rnd() * 6.283, sp: 0.8 + rnd() * 1.6, drift: 14 + rnd() * 26 });
        }
        for (i = 0; i < 5; i++) D.clouds.push({ x: rnd() * W, y: 130 + rnd() * 230, w: 200 + rnd() * 160, h: 20 + rnd() * 14, a: 0.07 + rnd() * 0.06, sp: 0.12 + rnd() * 0.14 });
      }
      if (id === 'dusk') {
        for (i = 0; i < 7; i++) {
          var cx = 40 + rnd() * (W - 80);
          if (Math.abs(cx - C.P1_X) < 130 || Math.abs(cx - C.P2_X) < 130) continue;
          D.cacti.push({ x: cx, y: GY + 10 + rnd() * 8, h: 42 + rnd() * 34 });
        }
        for (i = 0; i < 26; i++) {
          D.motes.push({ x: rnd() * W, y: 300 + rnd() * 390, r: 1.2 + rnd() * 2.2, ph: rnd() * 6.283, sp: 0.3 + rnd() * 0.7 });
        }
        for (i = 0; i < 6; i++) D.clouds.push({ x: rnd() * W, y: 150 + rnd() * 210, w: 190 + rnd() * 160, h: 22 + rnd() * 16, a: 0.14 + rnd() * 0.11, sp: 0.16 + rnd() * 0.22 });
      }
      if (id === 'night') {
        for (i = 0; i < 18; i++) D.flies.push({ x: 30 + rnd() * (W - 60), y: GY - 132 + rnd() * 120, r: 1.6 + rnd() * 1.6, ph: rnd() * 6.283, sp: 0.4 + rnd() * 0.7 });
        for (i = 0; i < 14; i++) D.lights.push({ x: rnd() * W, y: GY + rnd() * 52, r: 1.6 + rnd() * 1.4, ph: rnd() * 6.283 });
        for (i = 0; i < 4; i++) D.clouds.push({ x: rnd() * W, y: 120 + rnd() * 220, w: 210 + rnd() * 150, h: 20 + rnd() * 13, a: 0.05 + rnd() * 0.05, sp: 0.1 + rnd() * 0.12 });
      }
      // 横屏远山：baseY 贴近地平线，三层叠嶂
      var cfg = [[472, 46, 82], [508, 62, 102], [548, 72, 122]];
      for (var l = 0; l < 3; l++) {
        var pts = [];
        var x = -100;
        var baseY = cfg[l][0], amp = cfg[l][1], step = cfg[l][2];
        while (x < W + 150) {
          var py = baseY - (0.18 + rnd() * 0.82) * amp;
          pts.push({ x: x, y: py, cap: py < baseY - amp * 0.55 });
          x += step * (0.72 + rnd() * 0.5);
        }
        D.ridges.push({ baseY: baseY, pts: pts });
      }
      decor[id] = D;
    }

    var rb = makeRng(9091);
    var bcols = ['#ffd95e', '#ffcc4d', '#fff3c4', '#ffb347'];
    for (var b = 0; b < 30; b++) {
      bokeh.push({
        x: rb() * W, y: rb() * (H + 80), r: 2 + rb() * 4.2,
        ph: rb() * 6.283, sp: 0.25 + rb() * 0.6, c: bcols[Math.floor(rb() * bcols.length)]
      });
    }
    var rc = makeRng(777);
    var ccols = ['#ffcc4d', '#ff6b5b', '#5ad1e6', '#a5d6a7', '#f5ecd7', '#ff8a65', '#c084fc'];
    for (var q = 0; q < 84; q++) {
      confetti.push({
        x: rc() * W, y0: rc() * (H + 120), w: 8 + rc() * 10, h: 5 + rc() * 7,
        c: ccols[Math.floor(rc() * ccols.length)], sp: 2.0 + rc() * 3.0,
        sway: 16 + rc() * 34, ph: rc() * 6.283, rot: (rc() - 0.5) * 0.16
      });
    }
  })();

  // ---------- 渐变缓存（按 ctx 复用） ----------
  var gc = { ctx: null };
  function ensureG(ctx) {
    if (gc.ctx === ctx) return gc;
    gc = { ctx: ctx, sky: [], ground: [], btns: {}, text: {}, plat: {}, sweep: null, power: null, pbar: null, vig: null, panelGlow: null };
    return gc;
  }
  function skyGrad(ctx, si) {
    var c = ensureG(ctx);
    if (c.sky[si]) return c.sky[si];
    var S = SCENES[si] || SCENES_FALLBACK[0];
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, S.skyTop);
    g.addColorStop(0.5, shade(S.skyBottom, -0.16));
    g.addColorStop(0.78, S.skyBottom);
    g.addColorStop(1, shade(S.skyBottom, -0.12));
    c.sky[si] = g;
    return g;
  }
  function groundGrad(ctx, si) {
    var c = ensureG(ctx);
    if (c.ground[si]) return c.ground[si];
    var S = SCENES[si] || SCENES_FALLBACK[0];
    var g = ctx.createLinearGradient(0, GY, 0, H);
    g.addColorStop(0, S.groundTop);
    g.addColorStop(0.2, S.groundTop);
    g.addColorStop(1, S.ground);
    c.ground[si] = g;
    return g;
  }
  function btnGrad(ctx, key, x, y, w, h, top, mid, bot) {
    var c = ensureG(ctx);
    if (c.btns[key]) return c.btns[key];
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, top);
    g.addColorStop(0.5, mid);
    g.addColorStop(1, bot);
    c.btns[key] = g;
    return g;
  }
  function powerGrad(ctx) {
    var c = ensureG(ctx);
    if (c.power) return c.power;
    var g = ctx.createLinearGradient(447, 0, 887, 0);
    g.addColorStop(0, '#ffe066');
    g.addColorStop(0.55, '#ffb347');
    g.addColorStop(1, '#ff5a4d');
    c.power = g;
    return g;
  }
  function pbarGrad(ctx) {
    var c = ensureG(ctx);
    if (c.pbar) return c.pbar;
    var g = ctx.createLinearGradient(357, 0, 977, 0);
    g.addColorStop(0, '#7fd4ff');
    g.addColorStop(0.5, '#ffcc4d');
    g.addColorStop(1, '#ff8a65');
    c.pbar = g;
    return g;
  }
  // 标题/结算大字渐变（按 y 区间缓存）
  function textGrad(ctx, key, y0, y1, silver) {
    var c = ensureG(ctx);
    if (c.text[key]) return c.text[key];
    var g = ctx.createLinearGradient(0, y0, 0, y1);
    if (silver) {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#c9d6e2');
      g.addColorStop(1, '#8fa3b8');
    } else {
      g.addColorStop(0, '#fff4b8');
      g.addColorStop(0.38, '#ffcf3a');
      g.addColorStop(0.76, '#ff9d2e');
      g.addColorStop(1, '#ff7a1f');
    }
    c.text[key] = g;
    return g;
  }
  // 平台台体渐变（局部坐标 0..PLAT_H，随 ctx.translate 变换）
  function platGrads(ctx, si) {
    var c = ensureG(ctx);
    var key = 'p' + si;
    if (c.plat[key]) return c.plat[key];
    var S = SCENES[si] || SCENES_FALLBACK[0];
    var cap = ctx.createLinearGradient(0, 0, 0, 16);
    cap.addColorStop(0, shade(S.groundTop, 0.42));
    cap.addColorStop(1, shade(S.groundTop, 0.04));
    var body = ctx.createLinearGradient(0, 12, 0, PLAT_H);
    body.addColorStop(0, shade(S.mountain2, -0.02));
    body.addColorStop(1, shade(S.mountain, -0.34));
    var out = { cap: cap, body: body };
    c.plat[key] = out;
    return out;
  }
  function vignette(ctx) {
    var c = ensureG(ctx);
    if (c.vig) return c.vig;
    var g = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.34, W / 2, H * 0.5, H * 1.02);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.42)');
    c.vig = g;
    return g;
  }

  // ---------- 矢量图标 ----------
  function drawStar4(ctx, x, y, r, color, alpha, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot || 0);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    for (var i = 0; i < 8; i++) {
      var rr = i % 2 === 0 ? r : r * 0.34;
      var a = i * Math.PI / 4 - Math.PI / 2;
      var px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function iconCoin(ctx, x, y, r, t) {
    ctx.save();
    ctx.translate(x, y);
    var bob = Math.sin((t || 0) * 0.07) * r * 0.06;
    ctx.translate(0, bob);
    ctx.fillStyle = '#a8730f';
    ctx.beginPath(); ctx.arc(0, r * 0.12, r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#ffd24d';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.fill();
    ctx.lineWidth = Math.max(2, r * 0.16);
    ctx.strokeStyle = '#7a4a10';
    ctx.stroke();
    ctx.strokeStyle = '#fff1b0';
    ctx.lineWidth = Math.max(1.5, r * 0.14);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.66, 0, 6.2832); ctx.stroke();
    drawStar4(ctx, 0, 0, r * 0.46, '#fff8d8', 1, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(1.5, r * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 0.8, Math.PI * 1.05, Math.PI * 1.4); ctx.stroke();
    ctx.restore();
  }

  function iconFlame(ctx, x, y, s, t) {
    var wob = Math.sin((t || 0) * 0.12) * s * 0.06;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#ff7a3d';
    ctx.beginPath();
    ctx.moveTo(0, s);
    ctx.bezierCurveTo(-s * 0.92, s * 0.55, -s * 0.78, -s * 0.12, -s * 0.08 + wob, -s);
    ctx.bezierCurveTo(-s * 0.16, -s * 0.36, s * 0.26, -s * 0.36, s * 0.2 + wob, -s * 0.64);
    ctx.bezierCurveTo(s * 0.86, -s * 0.1, s * 0.92, s * 0.5, 0, s);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = Math.max(2, s * 0.14);
    ctx.strokeStyle = '#7a2a10';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.fillStyle = '#ffd54f';
    ctx.beginPath();
    ctx.moveTo(0, s * 0.62);
    ctx.bezierCurveTo(-s * 0.46, s * 0.4, -s * 0.3, 0, 0, -s * 0.3);
    ctx.bezierCurveTo(s * 0.3, 0, s * 0.46, s * 0.4, 0, s * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function iconGlobe(ctx, x, y, r, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#173a66';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#2b6cb0';
    ctx.beginPath(); ctx.arc(-r * 0.18, -r * 0.2, r * 0.62, 0, 6.2832); ctx.fill();
    ctx.lineWidth = Math.max(3, r * 0.14);
    ctx.strokeStyle = '#0e1a2e';
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = '#7fd4ff';
    ctx.lineWidth = Math.max(1.8, r * 0.09);
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.44, r * 0.94, 0, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.94, 0); ctx.lineTo(r * 0.94, 0); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, r * 0.92, r * 0.38, 0, 0, 6.2832); ctx.stroke();
    var a = (t || 0) * 0.05;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, r * 1.24, r * 0.6, -0.5, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(Math.cos(a - 0.5) * r * 1.24, Math.sin(a - 0.5) * r * 0.6, r * 0.17, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2; ctx.stroke();
    ctx.restore();
  }

  function iconBolt(ctx, x, y, s, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, s * 0.22);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(s * 0.15, -s);
    ctx.lineTo(-s * 0.6, s * 0.12);
    ctx.lineTo(-s * 0.08, s * 0.12);
    ctx.lineTo(-s * 0.25, s);
    ctx.lineTo(s * 0.62, -s * 0.16);
    ctx.lineTo(s * 0.08, -s * 0.16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function iconTarget(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, 6.2832); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 6.2832); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, 6.2832); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-r - 5, 0); ctx.lineTo(-r + 3, 0);
    ctx.moveTo(r - 3, 0); ctx.lineTo(r + 5, 0);
    ctx.moveTo(0, -r - 5); ctx.lineTo(0, -r + 3);
    ctx.moveTo(0, r - 3); ctx.lineTo(0, r + 5);
    ctx.stroke();
    ctx.restore();
  }

  function iconRobot(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = s * 0.14;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -s * 0.55); ctx.lineTo(0, -s * 0.92); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(0, -s * 0.98, s * 0.16, 0, 6.2832); ctx.fill();
    ctx.lineWidth = s * 0.09; ctx.stroke();
    ctx.fillStyle = '#e8f6ff';
    ctx.lineWidth = s * 0.13;
    roundRectPath(ctx, -s * 0.96, -s * 0.28, s * 0.22, s * 0.5, s * 0.08); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, s * 0.74, -s * 0.28, s * 0.22, s * 0.5, s * 0.08); ctx.fill(); ctx.stroke();
    roundRectPath(ctx, -s * 0.72, -s * 0.62, s * 1.44, s * 1.14, s * 0.28); ctx.fill(); ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(-s * 0.3, -s * 0.12, s * 0.14, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.3, -s * 0.12, s * 0.14, 0, 6.2832); ctx.fill();
    ctx.lineWidth = s * 0.12;
    ctx.beginPath(); ctx.moveTo(-s * 0.28, s * 0.24); ctx.lineTo(s * 0.28, s * 0.24); ctx.stroke();
    ctx.restore();
  }

  function iconPeople(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = INK;
    ctx.lineWidth = s * 0.12;
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#ffe1c9';
    ctx.beginPath(); ctx.arc(s * 0.42, -s * 0.44, s * 0.3, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd9a8';
    roundRectPath(ctx, s * 0.02, s * 0.02, s * 0.82, s * 0.62, s * 0.26); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff3e0';
    ctx.beginPath(); ctx.arc(-s * 0.3, -s * 0.34, s * 0.34, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f5ecd7';
    roundRectPath(ctx, -s * 0.8, s * 0.1, s * 0.94, s * 0.66, s * 0.28); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function iconRefresh(ctx, x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color || PAPER;
    ctx.lineWidth = s * 0.22;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, s * 0.68, -0.45, Math.PI * 1.32); ctx.stroke();
    var a = Math.PI * 1.32;
    var ex = Math.cos(a) * s * 0.68, ey = Math.sin(a) * s * 0.68;
    ctx.fillStyle = color || PAPER;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(0, -s * 0.44); ctx.lineTo(-s * 0.38, s * 0.26); ctx.lineTo(s * 0.38, s * 0.26); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function iconHome(ctx, x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color || PAPER;
    ctx.strokeStyle = color || PAPER;
    ctx.lineWidth = s * 0.16;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.9);
    ctx.lineTo(s * 0.86, -s * 0.04);
    ctx.lineTo(s * 0.6, -s * 0.04);
    ctx.lineTo(s * 0.6, s * 0.76);
    ctx.lineTo(-s * 0.6, s * 0.76);
    ctx.lineTo(-s * 0.6, -s * 0.04);
    ctx.lineTo(-s * 0.86, -s * 0.04);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(10,16,30,0.82)';
    roundRectPath(ctx, -s * 0.2, s * 0.2, s * 0.4, s * 0.56, s * 0.07); ctx.fill();
    ctx.restore();
  }

  function iconCrown(ctx, x, y, w, h, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(3, h * 0.13);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-w / 2, h / 2);
    ctx.lineTo(-w / 2 - w * 0.06, -h * 0.3);
    ctx.lineTo(-w * 0.26, h * 0.06);
    ctx.lineTo(0, -h / 2);
    ctx.lineTo(w * 0.26, h * 0.06);
    ctx.lineTo(w / 2 + w * 0.06, -h * 0.3);
    ctx.lineTo(w / 2, h / 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff6b5b';
    ctx.beginPath(); ctx.arc(0, h * 0.18, h * 0.12, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#7fd4ff';
    ctx.beginPath(); ctx.arc(-w * 0.27, h * 0.18, h * 0.09, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(w * 0.27, h * 0.18, h * 0.09, 0, 6.2832); ctx.fill();
    ctx.restore();
  }

  // 升降台小图标（▴ + 台体 + 支柱）
  function iconLift(ctx, x, y, s, color) {
    var col = color || GOLD;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = col;
    ctx.strokeStyle = col;
    ctx.lineJoin = 'round';
    // 上箭头
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(-s * 0.5, -s * 0.46);
    ctx.lineTo(-s * 0.2, -s * 0.46);
    ctx.lineTo(-s * 0.2, -s * 0.12);
    ctx.lineTo(s * 0.2, -s * 0.12);
    ctx.lineTo(s * 0.2, -s * 0.46);
    ctx.lineTo(s * 0.5, -s * 0.46);
    ctx.closePath();
    ctx.fill();
    // 台面
    roundRectPath(ctx, -s, 0, s * 2, s * 0.34, s * 0.1); ctx.fill();
    // 支柱
    roundRectPath(ctx, -s * 0.14, s * 0.34, s * 0.28, s * 0.64, s * 0.08); ctx.fill();
    ctx.restore();
  }

  function drawBtnIcon(ctx, name, x, y, s, col) {
    if (name === 'robot') iconRobot(ctx, x, y, s);
    else if (name === 'people') iconPeople(ctx, x, y, s);
    else if (name === 'refresh') iconRefresh(ctx, x, y, s, col);
    else if (name === 'home') iconHome(ctx, x, y, s, col);
    else if (name === 'lift') iconLift(ctx, x, y, s, col);
    else if (name === 'target') iconTarget(ctx, x, y, s * 0.72);
    else if (name === 'crown') iconCrown(ctx, x, y, s * 1.5, s * 1.05, col);
  }

  // ---------- 场景绘制（横屏） ----------
  // 静态图层（仅离屏缓存初始化时绘制一次；不依赖主 ctx 的 transform/状态）
  function drawStarsStatic(ctx, D, S) {
    var sid = S.id || 'night';
    var n = D.stars.length;
    ctx.save();
    ctx.fillStyle = sid === 'dusk' ? '#fff1d6' : '#f4f8ff';
    var fade = sid === 'dusk' ? 300 : 420;
    for (var i = 0; i < n; i++) {
      var s = D.stars[i];
      var a = (1 - clamp((s.y - (fade - 120)) / 120, 0, 0.85)) * (0.42 + 0.34 * ((i % 5) / 4));
      if (a <= 0.04) continue;
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  function drawMoonAt(ctx, S, mx, my, mr) {
    ctx.save();
    ctx.fillStyle = rgba(S.moon, 0.05);
    ctx.beginPath(); ctx.arc(mx, my, mr * 3.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = rgba(S.moon, 0.08);
    ctx.beginPath(); ctx.arc(mx, my, mr * 2.25, 0, 6.2832); ctx.fill();
    ctx.fillStyle = rgba(S.moon, 0.13);
    ctx.beginPath(); ctx.arc(mx, my, mr * 1.5, 0, 6.2832); ctx.fill();
    ctx.fillStyle = S.moon;
    ctx.beginPath(); ctx.arc(mx, my, mr, 0, 6.2832); ctx.fill();
    ctx.fillStyle = shade(S.moon, -0.11);
    ctx.beginPath(); ctx.arc(mx - mr * 0.28, my - mr * 0.22, mr * 0.19, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.3, my + mr * 0.18, mr * 0.15, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + mr * 0.05, my - mr * 0.42, mr * 0.1, 0, 6.2832); ctx.fill();
    ctx.beginPath(); ctx.arc(mx - mr * 0.22, my + mr * 0.36, mr * 0.12, 0, 6.2832); ctx.fill();
    ctx.restore();
  }

  function drawSunAt(ctx, S, sx, sy, r) {
    ctx.save();
    ctx.fillStyle = rgba(S.moon, 0.07);
    ctx.beginPath(); ctx.arc(sx, sy, r * 2.2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = rgba(S.moon, 0.12);
    ctx.beginPath(); ctx.arc(sx, sy, r * 1.5, 0, 6.2832); ctx.fill();
    ctx.fillStyle = S.moon;
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.2832); ctx.fill();
    ctx.fillStyle = rgba(S.skyBottom, 0.85);
    for (var i = 0; i < 5; i++) {
      var yy = sy + 12 + i * 20;
      ctx.fillRect(sx - r - 4, yy, r * 2 + 8, 5 + i * 3);
    }
    ctx.restore();
  }

  function drawCloudsStatic(ctx, D, S) {
    if (!D.clouds.length) return;
    var sid = S.id || 'night';
    var col = sid === 'dusk' ? '#ffd2a1' : (sid === 'snow' ? '#cfe2f0' : '#8fa3d8');
    ctx.save();
    ctx.fillStyle = col;
    for (var i = 0; i < D.clouds.length; i++) {
      var cl = D.clouds[i];
      var x = ((cl.x % (W + 460)) + (W + 460)) % (W + 460) - 230;
      ctx.globalAlpha = cl.a;
      ctx.beginPath();
      ctx.ellipse(x, cl.y, cl.w * 0.5, cl.h * 0.5, 0, 0, 6.2832);
      ctx.ellipse(x - cl.w * 0.22, cl.y + cl.h * 0.18, cl.w * 0.3, cl.h * 0.36, 0, 0, 6.2832);
      ctx.ellipse(x + cl.w * 0.24, cl.y + cl.h * 0.16, cl.w * 0.34, cl.h * 0.4, 0, 0, 6.2832);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawRidges(ctx, D, S) {
    var sid = S.id || 'night';
    var cols = [shade(S.mountain, 0.18), S.mountain, shade(S.mountain2, -0.22)];
    ctx.save();
    for (var l = 0; l < 3; l++) {
      var pts = D.ridges[l].pts;
      if (!pts || !pts.length) continue;
      ctx.globalAlpha = l === 0 ? 0.82 : (l === 1 ? 0.94 : 1);
      ctx.fillStyle = cols[l];
      ctx.beginPath();
      ctx.moveTo(-110, GY + 6);
      ctx.lineTo(-110, pts[0].y);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.lineTo(W + 160, pts[pts.length - 1].y);
      ctx.lineTo(W + 160, GY + 6);
      ctx.closePath();
      ctx.fill();
      if (sid === 'snow') {
        ctx.fillStyle = 'rgba(238,246,252,0.85)';
        for (var j = 0; j < pts.length; j++) {
          var p = pts[j];
          if (!p.cap) continue;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + 18, p.y + 22);
          ctx.lineTo(p.x + 7, p.y + 18);
          ctx.lineTo(p.x, p.y + 27);
          ctx.lineTo(p.x - 8, p.y + 17);
          ctx.lineTo(p.x - 18, p.y + 22);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function drawPines(ctx, D) {
    for (var i = 0; i < D.pines.length; i++) {
      var p = D.pines[i];
      ctx.fillStyle = '#2a2118';
      ctx.fillRect(p.x - p.w * 0.08, p.y - p.h * 0.16, p.w * 0.16, p.h * 0.2);
      for (var k = 0; k < 3; k++) {
        var ty = p.y - p.h * (0.12 + k * 0.26);
        var tw = p.w * (1 - k * 0.2);
        var th = p.h * 0.42;
        ctx.fillStyle = k === 0 ? '#1d3b40' : (k === 1 ? '#22474a' : '#285456');
        ctx.beginPath();
        ctx.moveTo(p.x, ty - th);
        ctx.lineTo(p.x + tw / 2, ty);
        ctx.lineTo(p.x - tw / 2, ty);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(238,246,251,0.9)';
        ctx.beginPath();
        ctx.moveTo(p.x, ty - th);
        ctx.lineTo(p.x + tw * 0.28, ty - th * 0.36);
        ctx.lineTo(p.x + tw * 0.08, ty - th * 0.46);
        ctx.lineTo(p.x - tw * 0.12, ty - th * 0.3);
        ctx.lineTo(p.x - tw * 0.3, ty - th * 0.4);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  function drawCacti(ctx, D) {
    ctx.save();
    ctx.lineCap = 'round';
    for (var i = 0; i < D.cacti.length; i++) {
      var c = D.cacti[i];
      ctx.strokeStyle = '#3a2230';
      ctx.lineWidth = 13;
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x, c.y - c.h); ctx.stroke();
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - c.h * 0.45); ctx.lineTo(c.x - 16, c.y - c.h * 0.45); ctx.lineTo(c.x - 16, c.y - c.h * 0.75);
      ctx.moveTo(c.x, c.y - c.h * 0.6); ctx.lineTo(c.x + 15, c.y - c.h * 0.6); ctx.lineTo(c.x + 15, c.y - c.h * 0.85);
      ctx.stroke();
      ctx.strokeStyle = rgba('#ffb347', 0.32);
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(c.x - 3, c.y - c.h * 0.15); ctx.lineTo(c.x - 3, c.y - c.h * 0.95); ctx.stroke();
    }
    ctx.restore();
  }

  function drawLanternPolesStatic(ctx) {
    var xs = [40, W - 40];
    for (var i = 0; i < 2; i++) {
      var px = xs[i];
      var dir = i === 0 ? 1 : -1;
      var topY = GY - 172;
      ctx.save();
      ctx.strokeStyle = '#2a2238';
      ctx.lineCap = 'round';
      ctx.lineWidth = 10;
      ctx.beginPath(); ctx.moveTo(px, GY + 10); ctx.lineTo(px, topY); ctx.stroke();
      ctx.strokeStyle = '#4a3a5c';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(px, GY + 10); ctx.lineTo(px, topY); ctx.stroke();
      ctx.strokeStyle = '#2a2238';
      ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(px, topY + 8); ctx.lineTo(px + dir * 32, topY + 2); ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(px, topY - 4, 7, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
      var lx = px + dir * 32, ly = topY + 26;
      ctx.fillStyle = rgba('#ffb347', 0.10);
      ctx.beginPath(); ctx.arc(lx, ly, 46, 0, 6.2832); ctx.fill();
      ctx.fillStyle = rgba('#ffb347', 0.16);
      ctx.beginPath(); ctx.arc(lx, ly, 27, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#ff9a4d';
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      roundRectPath(ctx, lx - 12, ly - 15, 24, 30, 9); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe27a';
      roundRectPath(ctx, lx - 7, ly - 9, 14, 18, 6); ctx.fill();
      ctx.fillStyle = GOLD; ctx.strokeStyle = INK; ctx.lineWidth = 2;
      roundRectPath(ctx, lx - 14, ly - 20, 28, 7, 3); ctx.fill(); ctx.stroke();
      roundRectPath(ctx, lx - 12, ly + 13, 24, 6, 3); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  function drawGroundStatic(ctx, S, si, D) {
    var sid = S.id || 'night';
    ctx.fillStyle = groundGrad(ctx, si);
    ctx.fillRect(-20, GY, W + 40, H - GY + 20);

    // 地面脊线
    ctx.save();
    ctx.strokeStyle = shade(S.groundTop, 0.35);
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (var x = -20; x <= W + 20; x += 32) {
      var yy = GY + 2.5 + Math.sin(x * 0.016) * 3;
      if (x === -20) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
    ctx.restore();

    // 石块
    for (var r = 0; r < D.rocks.length; r++) {
      var rk = D.rocks[r];
      ctx.save();
      ctx.globalAlpha = rk.a + 0.12;
      ctx.fillStyle = sid === 'snow' ? '#aebfcc' : shade(S.ground, -0.3);
      ctx.beginPath(); ctx.ellipse(rk.x, rk.y, rk.rx, rk.ry, 0, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.ellipse(rk.x - rk.rx * 0.25, rk.y - rk.ry * 0.35, rk.rx * 0.5, rk.ry * 0.4, 0, 0, 6.2832); ctx.fill();
      ctx.restore();
    }

    if (sid === 'snow') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      for (var d = 0; d < D.grass.length; d += 6) {
        var gd = D.grass[d];
        ctx.beginPath(); ctx.ellipse(gd.x, gd.y + 6, 44, 8, 0, 0, 6.2832); ctx.fill();
      }
      ctx.restore();
    }

    // 草丛 / 雪地草茎（静态，不做摆动）
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = sid === 'snow' ? '#9db6c6' : shade(S.groundTop, 0.14);
    ctx.globalAlpha = sid === 'snow' ? 0.6 : 0.85;
    ctx.lineWidth = sid === 'snow' ? 2.2 : 2.8;
    ctx.beginPath();
    for (var i = 0; i < D.grass.length; i++) {
      var gr = D.grass[i];
      var hh = sid === 'snow' ? gr.h * 0.5 : gr.h;
      ctx.moveTo(gr.x, gr.y);
      ctx.lineTo(gr.x + gr.lean, gr.y - hh);
      ctx.moveTo(gr.x + 4, gr.y);
      ctx.lineTo(gr.x + 5 + gr.lean * 0.4, gr.y - hh * 0.72);
      ctx.moveTo(gr.x - 4, gr.y);
      ctx.lineTo(gr.x - 6 + gr.lean * 0.6, gr.y - hh * 0.55);
    }
    ctx.stroke();
    ctx.restore();
  }

  // ---------- 静态背景离屏缓存（按场景 id 存于模块变量，每帧仅 drawImage 一次） ----------
  var bgCache = {};
  var BG_MOON_X = W / 2, BG_MOON_Y = 256, BG_MOON_R = 56;

  function paintStaticBackdrop(c, si, S, sid, D) {
    c.save();
    c.fillStyle = skyGrad(c, si);
    c.fillRect(0, 0, W, H);

    drawStarsStatic(c, D, S);
    if (sid === 'dusk') drawSunAt(c, S, BG_MOON_X, BG_MOON_Y + 186, BG_MOON_R * 1.55);
    else drawMoonAt(c, S, BG_MOON_X, BG_MOON_Y, BG_MOON_R);

    drawCloudsStatic(c, D, S);
    drawRidges(c, D, S);

    if (sid === 'snow') drawPines(c, D);
    else if (sid === 'dusk') drawCacti(c, D);
    drawLanternPolesStatic(c);

    drawGroundStatic(c, S, si, D);

    c.fillStyle = vignette(c);
    c.fillRect(0, 0, W, H);
    c.restore();
  }

  function getBackdropCache(si, sid, S, D) {
    if (typeof document === 'undefined' || !document || typeof document.createElement !== 'function') return null;
    var hit = bgCache[sid];
    if (hit !== undefined) return hit;
    try {
      var cv = document.createElement('canvas');
      cv.width = W;
      cv.height = H;
      var c = cv.getContext && cv.getContext('2d');
      if (!c) { bgCache[sid] = null; return null; }
      paintStaticBackdrop(c, si, S, sid, D);
      bgCache[sid] = cv;
      return cv;
    } catch (e) {
      bgCache[sid] = null;
      return null;
    }
  }

  // ---------- 动态氛围（极少量） ----------
  function drawAmbient(ctx, sid, D, t) {
    ctx.save();
    if (sid === 'night') {
      // 8 个萤火虫
      var nf = Math.min(8, D.flies.length);
      for (var i = 0; i < nf; i++) {
        var fl = D.flies[i];
        var fx = fl.x + Math.sin(t * 0.02 * fl.sp + fl.ph) * 24;
        var fy = fl.y + Math.cos(t * 0.017 * fl.sp + fl.ph * 1.7) * 14;
        var a = 0.35 + 0.5 * (0.5 + 0.5 * Math.sin(t * 0.07 * fl.sp + fl.ph));
        ctx.fillStyle = rgba('#ffe27a', (0.14 * a).toFixed(3));
        ctx.beginPath(); ctx.arc(fx, fy, fl.r * 2.6, 0, 6.2832); ctx.fill();
        ctx.fillStyle = rgba('#fff3b0', a.toFixed(3));
        ctx.beginPath(); ctx.arc(fx, fy, fl.r, 0, 6.2832); ctx.fill();
      }
      // 少量远处光点闪烁（6 个）
      var nl = Math.min(6, D.lights.length);
      for (var j = 0; j < nl; j++) {
        var l = D.lights[j];
        var la = 0.3 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.04 + l.ph));
        ctx.fillStyle = rgba('#ffcf7a', la.toFixed(3));
        ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, 6.2832); ctx.fill();
      }
    } else if (sid === 'dusk') {
      // 10 个光点
      var nm = Math.min(10, D.motes.length);
      for (var k = 0; k < nm; k++) {
        var m = D.motes[k];
        var yy = GY - 90 - (((m.y - 300 + t * m.sp * 1.4) % 420) + 420) % 420;
        var xx = m.x + Math.sin(t * 0.02 + m.ph) * 20;
        var ma = 0.16 + 0.22 * (0.5 + 0.5 * Math.sin(t * 0.05 + m.ph));
        ctx.fillStyle = rgba('#ffd9a0', ma.toFixed(3));
        ctx.beginPath(); ctx.arc(xx, yy, m.r, 0, 6.2832); ctx.fill();
      }
    } else {
      // 18 片雪花（12 后景小 + 6 前景大）
      var nk = Math.min(18, D.flakes.length);
      ctx.fillStyle = '#ffffff';
      for (var q = 0; q < nk; q++) {
        var f = D.flakes[q];
        var fy2 = ((f.y + t * f.sp) % (H + 60)) - 30;
        var fx2 = f.x + Math.sin(t * 0.022 + f.ph) * f.drift;
        var front = q >= 12;
        ctx.globalAlpha = (front ? 0.78 : 0.58) * (0.55 + 0.42 * (0.5 + 0.5 * Math.sin(f.ph + t * 0.03)));
        ctx.beginPath(); ctx.arc(fx2, fy2, front ? f.r * 1.5 : f.r * 0.9, 0, 6.2832); ctx.fill();
      }
    }
    ctx.restore();
  }

  // 场景背景（横屏）：缓存路径每帧仅 drawImage(cache, 0, 0) 一次
  function drawBackdrop(ctx, si, t, o) {
    o = o || {};
    var S = SCENES[si] || SCENES_FALLBACK[0];
    var sid = S.id || 'night';
    var D = decor[sid] || decor.night;
    var cv = getBackdropCache(si, sid, S, D);
    if (cv) {
      ctx.drawImage(cv, 0, 0);
    } else {
      // 无 document 环境（Node 测试）或创建失败：直接绘制静态图层
      paintStaticBackdrop(ctx, si, S, sid, D);
    }
    drawAmbient(ctx, sid, D, t);
  }

  function drawWindScenery(ctx, wind, t) {
    var w = finite(wind, 0);
    if (Math.abs(w) < 0.08) return;
    var dir = w >= 0 ? 1 : -1;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.06 + 0.045 * Math.abs(w);
    for (var i = 0; i < 7; i++) {
      var yy = 230 + i * 66;
      var raw = (i * 290 + dir * t * (1.6 + Math.abs(w))) % (W + 300);
      if (raw < 0) raw += (W + 300);
      var xx = raw - 150;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.quadraticCurveTo(xx + 48 * dir, yy - 9, xx + 96 * dir, yy);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRays(ctx, cx, cy, t, color, alpha, n, len, speed) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * speed);
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    var step = Math.PI * 2 / n;
    for (var i = 0; i < n; i++) {
      var a = i * step;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - 0.1) * len, Math.sin(a - 0.1) * len);
      ctx.lineTo(Math.cos(a + 0.1) * len, Math.sin(a + 0.1) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- 武器 / 弹药形状（轻量简化；局部坐标：原点为握点，+x 为朝向） ----------
  function spearShape(ctx, len, col) {
    var half = len / 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(-half + 10, 0); ctx.lineTo(half - 14, 0); ctx.stroke();
    ctx.strokeStyle = '#d9b382';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(-half + 10, 0); ctx.lineTo(half - 14, 0); ctx.stroke();
    ctx.fillStyle = '#f5ecd7';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(half + 2, 0); ctx.lineTo(half - 20, -8); ctx.lineTo(half - 20, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col || GOLD;
    ctx.beginPath(); ctx.moveTo(half - 2, 0); ctx.lineTo(half - 12, -3.6); ctx.lineTo(half - 12, 3.6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff6b5b';
    ctx.beginPath(); ctx.moveTo(-half + 10, 0); ctx.lineTo(-half + 24, -8); ctx.lineTo(-half + 29, 0); ctx.lineTo(-half + 24, 8); ctx.closePath(); ctx.fill();
  }

  function arrowShape(ctx, accent, fletch) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-32, 0); ctx.lineTo(24, 0); ctx.stroke();
    ctx.strokeStyle = '#f5ecd7';
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(-32, 0); ctx.lineTo(24, 0); ctx.stroke();
    ctx.fillStyle = accent;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(44, 0); ctx.lineTo(20, -10); ctx.lineTo(20, 10); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = fletch;
    ctx.beginPath(); ctx.moveTo(-32, 0); ctx.lineTo(-20, -9); ctx.lineTo(-12, -9); ctx.lineTo(-20, 0); ctx.lineTo(-12, 9); ctx.lineTo(-20, 9); ctx.closePath(); ctx.fill();
  }

  function bowShape(ctx, wood, arrowAccent, fletch, arrowCount) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(-4, -40); ctx.quadraticCurveTo(34, 0, -4, 40); ctx.stroke();
    ctx.strokeStyle = wood;
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-4, -40); ctx.quadraticCurveTo(34, 0, -4, 40); ctx.stroke();
    ctx.strokeStyle = 'rgba(245,236,215,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-4, -40); ctx.lineTo(-4, 40); ctx.stroke();
    if (arrowCount >= 3) {
      for (var i = -1; i <= 1; i++) {
        ctx.save();
        ctx.translate(-12, 0);
        ctx.rotate(i * 0.17);
        arrowShape(ctx, arrowAccent, fletch);
        ctx.restore();
      }
    } else {
      arrowShape(ctx, arrowAccent, fletch);
    }
  }

  function hammerShape(ctx, t, charged) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 12;
    ctx.beginPath(); ctx.moveTo(-24, 0); ctx.lineTo(16, 0); ctx.stroke();
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-24, 0); ctx.lineTo(16, 0); ctx.stroke();
    ctx.fillStyle = '#cfd8e3';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    roundRectPath(ctx, 12, -24, 42, 48, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = GOLD;
    roundRectPath(ctx, 27, -22, 10, 44, 3); ctx.fill();
    if (charged) {
      ctx.strokeStyle = '#bfe9ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(58, -10); ctx.lineTo(66, 0); ctx.lineTo(58, 8); ctx.stroke();
    }
    ctx.restore();
  }

  function bombShape(ctx, t) {
    ctx.save();
    ctx.fillStyle = '#2c3342';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(4, 0, 23, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#8a5a2b';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-16, -8); ctx.quadraticCurveTo(-30, -18, -26, -28); ctx.stroke();
    var sp = 0.7 + 0.3 * Math.sin(t * 0.4);
    ctx.fillStyle = '#ffcc4d';
    ctx.beginPath(); ctx.arc(-26, -29, 6 * sp + 2, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.arc(-26, -29, 3 * sp + 1, 0, 6.2832); ctx.fill();
    ctx.restore();
  }

  function drawWeapon(ctx, style, col, t) {
    if (style === 'thor') hammerShape(ctx, t, false);
    else if (style === 'bomber') bombShape(ctx, t);
    else if (style === 'archer') bowShape(ctx, '#3f7d4f', '#ffd95e', '#ff8a65', 3);
    else bowShape(ctx, '#9a6a3a', '#ffd95e', '#ff6b5b', 1);
  }

  function drawShot(ctx, ch, col, t) {
    var style = (ch && ch.style) || 'ranger';
    if (style === 'thor') {
      ctx.save(); ctx.translate(-10, 0); hammerShape(ctx, t, true); ctx.restore();
    } else if (style === 'bomber') {
      ctx.save(); ctx.translate(4, 0); bombShape(ctx, t); ctx.restore();
    } else if (style === 'archer') {
      arrowShape(ctx, '#ffd95e', '#ff8a65');
    } else {
      spearShape(ctx, finite(C.SPEAR_LENGTH, 70), col);
    }
  }

  function drawSpearMini(ctx, ch, col, style, t, len) {
    if (style === 'thor') hammerShape(ctx, t, true);
    else if (style === 'bomber') bombShape(ctx, t);
    else if (style === 'archer') arrowShape(ctx, '#ffd95e', '#ff8a65');
    else spearShape(ctx, len, col);
  }

  // ---------- 简洁火柴人（轻量线条；保留原签名与 o 参数） ----------
  function drawFighter(ctx, x, footY, facing, ch, color, o) {
    o = o || {};
    var sc = finite(o.scale, 1);
    var t = finite(o.t, 0);
    var turn = !!o.turn;
    var style = (ch && ch.style) || 'ranger';
    var col = color || (ch && ch.color) || CYAN;
    var f = facing >= 0 ? 1 : -1;
    var headR = HEAD_R * sc;
    // 几何：战斗态用 G.players 的 headY/bodyY/legY（与平台同步），卡片/头像按比例推算
    var headY = finite(o.headY, footY - 120 * sc);
    var bodyY = finite(o.bodyY, footY - 87 * sc);
    var legYC = finite(o.legY, footY - LEG_Y_OFFSET * sc);
    var neckY = headY + headR * 0.82;
    var shoulderY = neckY + 6 * sc;
    var hipY = footY - 58 * sc;
    var ow = 4 * sc;
    var lw = 8 * sc;

    ctx.save();
    ctx.lineJoin = 'round';

    // 当前回合高亮光环：1 椭圆填充 + 1 椭圆描边
    if (turn) {
      var pulse = 0.5 + 0.5 * Math.sin(t * 0.1);
      ctx.fillStyle = rgba(col, (0.16 + 0.10 * pulse).toFixed(3));
      ctx.beginPath(); ctx.ellipse(x, footY + 4 * sc, 76 * sc, 15 * sc, 0, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = rgba(col, (0.55 + 0.3 * pulse).toFixed(3));
      ctx.lineWidth = 3 * sc;
      ctx.beginPath(); ctx.ellipse(x, footY + 4 * sc, 64 * sc, 11 * sc, 0, 0, 6.2832); ctx.stroke();
    }

    // 后臂
    limb(ctx, x, shoulderY, x - 20 * f * sc, shoulderY + 32 * sc, shade(col, -0.18), lw, ow);
    // 两条腿
    limb(ctx, x, hipY, x - 18 * f * sc, footY - 2 * sc, shade(col, -0.12), lw, ow);
    limb(ctx, x, hipY, x + 18 * f * sc, footY - 2 * sc, col, lw, ow);
    // 直线躯干
    limb(ctx, x, neckY, x, hipY, col, 10 * sc, ow);

    // 圆头：墨线描边 + 角色色填充
    ctx.lineWidth = 4 * sc;
    ctx.strokeStyle = INK;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, headY, headR, 0, 6.2832); ctx.fill(); ctx.stroke();

    // 每个 style 仅保留一个简单辨识元素
    if (style === 'ranger') {
      // 简易帽 + 小羽饰
      ctx.fillStyle = shade(col, -0.42);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3 * sc;
      ctx.beginPath();
      ctx.moveTo(x - headR * 0.95, headY - headR * 0.35);
      ctx.lineTo(x - headR * 0.2, headY - headR * 1.35);
      ctx.lineTo(x + headR * 0.78, headY - headR * 0.3);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      var fw = Math.sin(t * 0.1) * 2 * sc;
      ctx.fillStyle = '#ff6b5b';
      ctx.beginPath();
      ctx.moveTo(x - headR * 0.2, headY - headR * 1.35);
      ctx.lineTo(x - f * headR * 1.5, headY - headR * 1.55 + fw);
      ctx.lineTo(x - f * headR * 0.35, headY - headR * 0.95);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (style === 'thor') {
      // 简易双角盔
      ctx.fillStyle = '#dbe4ee';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3 * sc;
      ctx.beginPath(); ctx.arc(x, headY - 2 * sc, headR + 1 * sc, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.beginPath();
      ctx.moveTo(x - headR * 0.75, headY - 14 * sc);
      ctx.lineTo(x - headR * 1.45, headY - 44 * sc);
      ctx.lineTo(x - headR * 0.32, headY - 24 * sc);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + headR * 0.75, headY - 14 * sc);
      ctx.lineTo(x + headR * 1.45, headY - 44 * sc);
      ctx.lineTo(x + headR * 0.32, headY - 24 * sc);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (style === 'archer') {
      // 头带
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 8 * sc;
      ctx.beginPath(); ctx.moveTo(x - headR * 0.94, headY - 8 * sc); ctx.lineTo(x + headR * 0.94, headY - 10 * sc); ctx.stroke();
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 4 * sc;
      ctx.beginPath(); ctx.moveTo(x - headR * 0.94, headY - 8 * sc); ctx.lineTo(x + headR * 0.94, headY - 10 * sc); ctx.stroke();
    } else {
      // 护目镜
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5 * sc;
      ctx.beginPath(); ctx.moveTo(x - headR * 0.92, headY - 3 * sc); ctx.lineTo(x + headR * 0.92, headY - 3 * sc); ctx.stroke();
      ctx.fillStyle = '#7fd4ff';
      ctx.lineWidth = 3 * sc;
      ctx.beginPath(); ctx.arc(x - headR * 0.36, headY - 3 * sc, 8 * sc, 0, 6.2832); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + headR * 0.36, headY - 3 * sc, 8 * sc, 0, 6.2832); ctx.fill(); ctx.stroke();
    }

    // 前臂 + 简单武器
    var aiming = !!o.aiming && isFinite(o.aimAngle);
    var hx, hy, wang;
    if (aiming) {
      hx = x + 16 * f * sc;
      hy = footY - THROW_OFF * sc;
      wang = finite(o.aimAngle, 0);
    } else {
      hx = x + 27 * f * sc;
      hy = neckY + 13 * sc;
      wang = f === 1 ? -0.55 : -(Math.PI - 0.55);
    }
    limb(ctx, x, shoulderY, hx, hy, col, 8 * sc, ow);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(wang);
    ctx.scale(sc, sc);
    drawWeapon(ctx, style, col, t);
    ctx.restore();

    // 受击闪白：3 个简单形状覆盖头 / 身 / 腿
    if (o.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (clamp(o.hitFlash, 0, 1) * 0.85).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(x, headY, headR + 2 * sc, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, bodyY, 26 * sc, 30 * sc, 0, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, legYC, 22 * sc, 14 * sc, 0, 0, 6.2832); ctx.fill();
    }

    ctx.restore();
  }

  // ---------- 战斗视图数据 ----------
  function playerView(G, idx, ch) {
    var p = G.players && G.players[idx];
    var defX = idx === 0 ? finiteNum(C.P1_X, 210) : finiteNum(C.P2_X, 1124);
    var footY = finite(p && p.footY, GY);
    return {
      x: finite(p && p.x, defX),
      footY: footY,
      headY: finite(p && p.headY, footY - BODY_H + HEAD_R),
      bodyY: finite(p && p.bodyY, footY - BODY_H * 0.58),
      legY: finite(p && p.legY, footY - LEG_Y_OFFSET),
      hp: finite(p && p.hp, finiteNum(C.MAX_HP, 5)),
      maxHp: Math.max(1, finite(p && p.maxHp, finiteNum(C.MAX_HP, 5))),
      color: (p && p.color) || (ch && ch.color) || (idx === 0 ? (P.p1 || CYAN) : (P.p2 || ORANGE)),
      hitFlash: finite(p && p.hitFlash, 0)
    };
  }

  function platformView(G, idx, v) {
    var p = G.platforms && G.platforms[idx];
    var topY = p ? finite(p.topY, v.footY) : v.footY;
    return {
      x: finite(p && p.x, v.x),
      w: finite(p && p.w, PLAT_W),
      topY: topY,
      baseY: finite(p && p.baseY, topY),
      amp: finite(p && p.amp, 0),
      phase: finite(p && p.phase, 0),
      speed: finite(p && p.speed, 0),
      dir: finite(p && p.dir, 0)
    };
  }

  function handPoint(v, idx) {
    var f = idx === 0 ? 1 : -1;
    return { x: v.x + 16 * f, y: v.footY - THROW_OFF };
  }

  function drawTurnArrow(ctx, v, t) {
    var top = v.headY - HEAD_R - 54;
    var bob = Math.sin(t * 0.12) * 7;
    ctx.save();
    ctx.translate(v.x, top + bob);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.moveTo(0, 24); ctx.lineTo(-17, -5); ctx.lineTo(17, -5); ctx.closePath(); ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // ---------- 高台（轻量：台面厚板 + 支柱 + 底座 + 刻度/指针） ----------
  function drawLiftPlatform(ctx, pl, v, S, idx, G, t) {
    var cx = pl.x, w = pl.w, topY = pl.topY, h = PLAT_H;
    var x0 = cx - w / 2;
    var col = v.color;
    var lift01 = clamp((PLAT_TOP_MAX - topY) / Math.max(1, PLAT_TOP_MAX - PLAT_TOP_MIN), 0, 1);
    var side = idx === 0 ? 1 : -1;

    // 1. 地面投影
    ctx.fillStyle = 'rgba(0,0,0,' + (0.30 - 0.12 * lift01).toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(cx, GY + 17, 86 - 20 * lift01, 12 - 4 * lift01, 0, 0, 6.2832); ctx.fill();

    // 2. 刻度轨 + 刻度指针（体现本局左右随机高度）
    var rx = cx + side * (w / 2 + 26);
    ctx.save();
    ctx.strokeStyle = rgba(PAPER, 0.16);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(rx, PLAT_TOP_MIN - 18); ctx.lineTo(rx, GY - 10); ctx.stroke();
    ctx.beginPath();
    for (var ym = PLAT_TOP_MIN; ym <= PLAT_TOP_MAX; ym += 20) {
      if (((ym - PLAT_TOP_MIN) % 100) === 0) continue;
      ctx.moveTo(rx, ym); ctx.lineTo(rx + side * 7, ym);
    }
    ctx.strokeStyle = rgba(PAPER, 0.20);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    for (var yj = PLAT_TOP_MIN; yj <= PLAT_TOP_MAX; yj += 100) {
      ctx.moveTo(rx, yj); ctx.lineTo(rx + side * 12, yj);
    }
    ctx.strokeStyle = rgba(PAPER, 0.34);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    var py = clamp(topY, PLAT_TOP_MIN, PLAT_TOP_MAX);
    ctx.fillStyle = col;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(rx - side * 3, py);
    ctx.lineTo(rx - side * 12, py - 6);
    ctx.lineTo(rx - side * 12, py + 6);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();

    // 3. 支柱 + 底座
    ctx.save();
    ctx.lineCap = 'round';
    var rodTop = topY + h - 2, rodBot = GY - 38;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.beginPath(); ctx.moveTo(cx, rodTop); ctx.lineTo(cx, rodBot); ctx.stroke();
    if (rodBot > rodTop + 2) {
      ctx.strokeStyle = shade(S.mountain2, 0.45);
      ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(cx, rodTop); ctx.lineTo(cx, rodBot); ctx.stroke();
    }
    // 缸套
    ctx.fillStyle = shade(S.mountain, -0.12);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, cx - 18, GY - 56, 36, 58, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    roundRectPath(ctx, cx - 18, GY - 34, 36, 6, 3); ctx.fill();
    // 地面底座
    ctx.fillStyle = shade(S.mountain, -0.32);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    roundRectPath(ctx, cx - 46, GY - 4, 92, 18, 7); ctx.fill(); ctx.stroke();
    ctx.restore();

    // 4. 台体：台身 + 台面厚板 + 角色色细线（无阴影/无箭头）
    var pg = platGrads(ctx, sceneIdx(G));
    ctx.save();
    ctx.translate(0, topY);
    ctx.beginPath();
    ctx.moveTo(x0 + 5, 10);
    ctx.lineTo(x0 + w - 5, 10);
    ctx.lineTo(x0 + w - 12, h - 2);
    ctx.lineTo(x0 + 12, h - 2);
    ctx.closePath();
    ctx.fillStyle = pg.body;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    roundRectPath(ctx, x0, 0, w, 16, 7);
    ctx.fillStyle = pg.cap;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.strokeStyle = rgba(col, 0.78);
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x0 + 14, 13.5); ctx.lineTo(x0 + w - 14, 13.5); ctx.stroke();
    ctx.restore();

    // 5. v10：本局高度关系铭牌（高台 / 低台 / 同高），让每局重排一眼可辨
    var rel = G && G.platformRel;
    var relText = '';
    if (rel === 'same') relText = '同高';
    else if (rel === 'p1High') relText = idx === 0 ? '高台' : '低台';
    else if (rel === 'p2High') relText = idx === 1 ? '高台' : '低台';
    if (relText) {
      var tagW = 52, tagH = 20;
      var tagX = cx - tagW / 2, tagY = topY + 19;
      var isLow = relText === '低台';
      ctx.save();
      ctx.fillStyle = 'rgba(8,13,26,0.84)';
      roundRectPath(ctx, tagX, tagY, tagW, tagH, 10); ctx.fill();
      ctx.strokeStyle = rgba(col, isLow ? 0.45 : 0.92);
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, tagX, tagY, tagW, tagH, 10); ctx.stroke();
      centeredText(ctx, relText, cx, tagY + tagH / 2 + 1, 'bold 13px ' + FONT,
                   isLow ? 'rgba(245,236,215,0.78)' : col);
      ctx.restore();
    }
  }

  // 简化静态高台（菜单小剧场 / 展示用；带支柱直到地面）
  function drawMiniLift(ctx, cx, topY, w, h, col, S, t, idx) {
    var x0 = cx - w / 2;
    ctx.save();
    // 地面投影
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(cx, GY + 17, 68, 10, 0, 0, 6.2832); ctx.fill();
    // 支柱
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(cx, topY + h - 2); ctx.lineTo(cx, GY - 4); ctx.stroke();
    ctx.strokeStyle = shade(S.mountain2, 0.45); ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(cx, topY + h - 2); ctx.lineTo(cx, GY - 4); ctx.stroke();
    // 缸套 + 底座
    ctx.fillStyle = shade(S.mountain, -0.14);
    ctx.strokeStyle = INK; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
    roundRectPath(ctx, cx - 14, GY - 48, 28, 48, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col;
    roundRectPath(ctx, cx - 14, GY - 32, 28, 5, 2.5); ctx.fill();
    ctx.fillStyle = shade(S.mountain, -0.32);
    roundRectPath(ctx, cx - 36, GY - 4, 72, 16, 6); ctx.fill(); ctx.stroke();
    // 台身
    ctx.fillStyle = shade(S.mountain2, -0.04);
    ctx.beginPath();
    ctx.moveTo(x0 + 5, topY + 10); ctx.lineTo(x0 + w - 5, topY + 10);
    ctx.lineTo(x0 + w - 12, topY + h - 2); ctx.lineTo(x0 + 12, topY + h - 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // 台面厚板
    ctx.fillStyle = shade(S.groundTop, 0.34);
    roundRectPath(ctx, x0, topY, w, 15, 7); ctx.fill(); ctx.stroke();
    // 角色色细线（无阴影）
    ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(x0 + 10, topY + 12); ctx.lineTo(x0 + w - 10, topY + 12); ctx.stroke();
    ctx.restore();
  }

  // 领奖台（结算展示用，无支柱）
  function drawPodium(ctx, cx, topY, w, h, col, S, t) {
    var x0 = cx - w / 2;
    ctx.save();
    // 底部光环
    ctx.fillStyle = rgba(col, 0.16);
    ctx.beginPath(); ctx.ellipse(cx, topY + h + 6, w * 0.62, 16, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(8,13,26,0.5)';
    ctx.beginPath(); ctx.ellipse(cx, topY + h + 10, w * 0.48, 11, 0, 0, 6.2832); ctx.fill();
    // 台体
    ctx.fillStyle = shade(S.mountain2, -0.02);
    ctx.strokeStyle = INK; ctx.lineWidth = 4.5; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x0 + 6, topY + 12); ctx.lineTo(x0 + w - 6, topY + 12);
    ctx.lineTo(x0 + w - 14, topY + h); ctx.lineTo(x0 + 14, topY + h);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // 台面
    ctx.fillStyle = shade(S.groundTop, 0.36);
    roundRectPath(ctx, x0, topY, w, 15, 7); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(x0 + 12, topY + 4.5); ctx.lineTo(x0 + w - 12, topY + 4.5); ctx.stroke();
    // 灯带（无阴影）
    var pulse = 0.7 + 0.3 * Math.sin(t * 0.09);
    ctx.strokeStyle = rgba(col, (0.8 * pulse).toFixed(3));
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x0 + 10, topY + 11); ctx.lineTo(x0 + w - 10, topY + 11); ctx.stroke();
    // 金色五角星装饰
    drawStar4(ctx, cx, topY + 27, 8, GOLD, 0.9, 0);
    drawStar4(ctx, x0 + 26, topY + 27, 5, GOLD, 0.6, 0);
    drawStar4(ctx, x0 + w - 26, topY + 27, 5, GOLD, 0.6, 0);
    ctx.restore();
  }

  // ---------- 顶部 HUD ----------
  function drawPlayerPlate(ctx, x, y, w, h, side, v, ch, name, active, t) {
    var col = v.color;
    var ax = side === 0 ? x + 42 : x + w - 42;
    var ay = y + 42;
    ctx.save();
    ctx.fillStyle = active ? 'rgba(18,28,52,0.92)' : 'rgba(10,16,30,0.72)';
    roundRectPath(ctx, x, y, w, h, 20); ctx.fill();
    ctx.lineWidth = active ? 3.5 : 2;
    ctx.strokeStyle = active ? col : 'rgba(255,255,255,0.18)';
    roundRectPath(ctx, x, y, w, h, 20); ctx.stroke();

    // 头像
    ctx.fillStyle = shade(col, -0.55);
    ctx.beginPath(); ctx.arc(ax, ay, 30, 0, 6.2832); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, 28, 0, 6.2832); ctx.clip();
    drawFighter(ctx, ax, ay + 30, 1, ch, col, { scale: 0.36, t: t + (side ? 50 : 0), turn: false });
    ctx.restore();
    ctx.lineWidth = 3.2; ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(ax, ay, 30, 0, 6.2832); ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.arc(ax, ay, 32.5, 0, 6.2832); ctx.stroke();

    // 名字 / 角色名 / 血量数字
    var tx = side === 0 ? x + 80 : x + w - 80;
    ctx.textBaseline = 'middle';
    ctx.textAlign = side === 0 ? 'left' : 'right';
    ctx.font = fitFont(ctx, name, 21, 150, 'bold');
    ctx.fillStyle = PAPER;
    ctx.fillText(name, tx, y + 25);

    ctx.font = 'bold 13px ' + FONT;
    ctx.fillStyle = shade(col, 0.35);
    ctx.fillText((ch && ch.name) || '', tx, y + 45);
    ctx.textAlign = side === 0 ? 'right' : 'left';
    ctx.fillStyle = 'rgba(245,236,215,0.7)';
    ctx.fillText(Math.max(0, Math.round(v.hp)) + '/' + Math.round(v.maxHp), side === 0 ? x + w - 14 : x + 14, y + 45);

    // 血格
    var bw = 210, bh = 15;
    var bx = side === 0 ? x + 80 : x + w - 80 - bw;
    var by = y + 55;
    var n = Math.max(1, Math.round(v.maxHp));
    var gap = 3;
    var cw = (bw - gap * (n - 1)) / n;
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    roundRectPath(ctx, bx - 3, by - 3, bw + 6, bh + 6, 8); ctx.fill();
    for (var i = 0; i < n; i++) {
      var cxx = bx + i * (cw + gap);
      if (i < v.hp) {
        ctx.fillStyle = col;
        roundRectPath(ctx, cxx, by, cw, bh, 4.5); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        roundRectPath(ctx, cxx + 2, by + 2, Math.max(2, cw - 4), 4, 2); ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        roundRectPath(ctx, cxx, by, cw, bh, 4.5); ctx.fill();
      }
    }

    // 当前回合指针
    if (active) {
      var bob = Math.sin(t * 0.12) * 3;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x + w / 2, y - 8 + bob);
      ctx.lineTo(x + w / 2 - 11, y - 21 + bob);
      ctx.lineTo(x + w / 2 + 11, y - 21 + bob);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke();
    }
    ctx.restore();
  }

  function drawWindWidget(ctx, G, t, cx, cy) {
    var w = finite(G.wind, 0);
    var maxW = finiteNum(C.WIND_MAX, 3.6);
    var w2 = clamp(w, -maxW, maxW);
    ctx.save();
    ctx.fillStyle = 'rgba(8,13,26,0.64)';
    roundRectPath(ctx, cx - 125, cy - 21, 250, 42, 21); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 2;
    ctx.stroke();
    centeredText(ctx, '风', cx - 100, cy + 1, 'bold 18px ' + FONT, GOLD);
    if (Math.abs(w2) < 0.06) {
      centeredText(ctx, '无风', cx + 14, cy + 1, 'bold 18px ' + FONT, 'rgba(245,236,215,0.8)');
    } else {
      var dir = w2 > 0 ? 1 : -1;
      var mag = Math.abs(w2);
      var len = 30 + (mag / maxW) * 34;
      var ax = cx - 34;
      var wob = Math.sin(t * 0.1) * 2;
      ctx.strokeStyle = '#ffd95e';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax - dir * len / 2, cy + wob);
      ctx.lineTo(ax + dir * len / 2, cy + wob);
      ctx.stroke();
      ctx.fillStyle = '#ffd95e';
      ctx.beginPath();
      ctx.moveTo(ax + dir * (len / 2 + 10), cy + wob);
      ctx.lineTo(ax + dir * (len / 2 - 4), cy + wob - 8);
      ctx.lineTo(ax + dir * (len / 2 - 4), cy + wob + 8);
      ctx.closePath(); ctx.fill();
      centeredText(ctx, mag.toFixed(1), cx + 28, cy + 1, 'bold 18px ' + FONT, PAPER);
      // v17：强度分级 + 对 P1 的顺/逆风提示，把风变成可感知的战术信息
      var level = mag < 1.2 ? '微风' : (mag < 2.4 ? '劲风' : '疾风');
      centeredText(ctx, level, cx + 82, cy - 8, 'bold 12px ' + FONT, 'rgba(245,236,215,0.75)');
      centeredText(ctx, dir > 0 ? '顺风' : '逆风', cx + 82, cy + 10, 'bold 12px ' + FONT, dir > 0 ? '#9df0bb' : '#ffab91');
    }
    ctx.restore();
  }

  // 小局比分圆点（先到 2 胜）：k=0 近中心，k=1 远中心
  function drawScoreDot(ctx, x, y, r, filled, col) {
    if (filled) {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.36, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.stroke();
    }
  }

  function drawScoreboard(ctx, G, t, v0, v1, turn) {
    var cx = W / 2;
    var px = cx - 180, py = 12, pw = 360, ph = 122;
    var sc = G.matchScore || [0, 0];
    var s0 = finite(sc[0], 0), s1 = finite(sc[1], 0);
    var ri = clamp(Math.floor(finite(G.roundIndex, 0)), 0, 2);

    ctx.save();
    // 面板（无阴影，轻量）
    ctx.fillStyle = 'rgba(8,13,26,0.80)';
    roundRectPath(ctx, px, py, pw, ph, 22); ctx.fill();
    ctx.strokeStyle = rgba(GOLD, 0.45);
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, px, py, pw, ph, 22); ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(ctx, px + 5, py + 5, pw - 10, ph - 10, 18); ctx.stroke();

    // 第 X 局
    drawStar4(ctx, cx - 68, py + 23, 6, GOLD, 0.9, 0);
    drawStar4(ctx, cx + 68, py + 23, 6, GOLD, 0.9, 0);
    centeredText(ctx, '第 ' + (ri + 1) + ' 局', cx, py + 24, 'bold 21px ' + FONT, GOLD);
    ctx.strokeStyle = rgba(GOLD, 0.45);
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx - 46, py + 23); ctx.lineTo(cx - 28, py + 23); ctx.moveTo(cx + 28, py + 23); ctx.lineTo(cx + 46, py + 23); ctx.stroke();

    // 比分：圆点 + 数字
    var sy = py + 53;
    drawScoreDot(ctx, cx - 112, sy, 8.5, s0 >= 1, v0.color);
    drawScoreDot(ctx, cx - 86, sy, 8.5, s0 >= 2, v0.color);
    drawScoreDot(ctx, cx + 86, sy, 8.5, s1 >= 2, v1.color);
    drawScoreDot(ctx, cx + 112, sy, 8.5, s1 >= 1, v1.color);
    centeredText(ctx, s0 + ' : ' + s1, cx, sy - 1, '900 26px ' + FONT, PAPER);

    // v11 同时互投状态胶囊：双方都在补充 / 一方补充 / 对战中
    var stText = '同时互投中';
    var pp0 = G.players && G.players[0], pp1 = G.players && G.players[1];
    var am0 = pp0 ? finite(pp0.ammo, 1) : 1, am1 = pp1 ? finite(pp1.ammo, 1) : 1;
    if (G.challenge && G.challenge.kind === 'trial') stText = '试炼 · 限投挑战';
    else if (am0 <= 0 && am1 <= 0) stText = '双方补充中';
    else if (am0 <= 0) stText = '玩家1 补充中';
    else if (am1 <= 0) stText = G.mode === GM.PVP ? '玩家2 补充中' : '对手补充中';
    var acol = GOLD;
    ctx.font = 'bold 15px ' + FONT;
    var tw = ctx.measureText(stText).width;
    var pillW = Math.max(104, tw + 34);
    var pillX = cx - pillW / 2, pillY = py + 72, pillH = 28;
    ctx.fillStyle = acol;
    roundRectPath(ctx, pillX, pillY, pillW, pillH, 14); ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 2.5; ctx.stroke();
    centeredText(ctx, stText, cx, pillY + pillH / 2 + 1, 'bold 15px ' + FONT, INK);
    ctx.restore();
  }

  // 连发标枪小图标：lit=剩余待发射（亮色实心），否则已发射（暗色空心）；无阴影
  function drawVolleySpear(ctx, x, y, col, lit) {
    var half = 12;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.72);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (lit) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5.2;
      ctx.beginPath(); ctx.moveTo(-half + 4, 0); ctx.lineTo(half - 8, 0); ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-half + 4, 0); ctx.lineTo(half - 8, 0); ctx.stroke();
      // 枪头
      ctx.fillStyle = '#fff3c4';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(half + 2, 0);
      ctx.lineTo(half - 10, -5.2);
      ctx.lineTo(half - 10, 5.2);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      // 枪尾羽
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(-half + 1, 0);
      ctx.lineTo(-half + 8, -5);
      ctx.lineTo(-half + 12, 0);
      ctx.lineTo(-half + 8, 5);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-half + 4, 0); ctx.lineTo(half - 8, 0); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.moveTo(half + 2, 0);
      ctx.lineTo(half - 10, -5);
      ctx.lineTo(half - 10, 5);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // v11 连发 HUD（每方一个）：剩余可连发标枪图标 + x/3 + 补充倒计时/进度条；贴各自血条下方
  function drawAmmoHUD(ctx, G, t, owner, col) {
    var p = G.players && G.players[owner];
    var MAG = Math.max(1, Math.round(finiteNum(C.MAG_SIZE, 3)));
    var ammo = clamp(Math.round(finite(p && p.ammo, MAG)), 0, MAG);
    var reloadT = Math.max(0, finite(p && p.reloadT, 0));
    var reloading = ammo <= 0 && reloadT > 0;
    var total = finiteNum(C.RELOAD_TIME, 120);   // v11：只有投空后才会补充，进度按整夹补充时间算
    var w = 172, h = 38;
    var x = owner === 0 ? 18 : W - 18 - w;
    var y = 154;
    var c = col || GOLD;
    var hasLeft = ammo > 0;
    ctx.save();
    ctx.fillStyle = 'rgba(8,13,26,0.82)';
    roundRectPath(ctx, x, y, w, h, 19); ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = rgba(c, hasLeft ? 0.78 : 0.42);
    roundRectPath(ctx, x, y, w, h, 19); ctx.stroke();

    // 标签：连发（本单轮剩余）/ 补充（投空后 2 秒补齐）
    ctx.font = 'bold 13px ' + FONT;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = hasLeft ? 'rgba(245,236,215,0.90)' : rgba(GOLD, 0.95);
    ctx.fillText(reloading ? '补充' : '连发', x + 12, y + 14);

    // 标枪图标：亮=剩余，暗=已投出
    for (var i = 0; i < MAG; i++) {
      var lit = i < ammo;
      var bob = lit ? Math.sin(t * 0.14 + i * 0.9) * 1.2 : 0;
      drawVolleySpear(ctx, x + 78 + i * 21, y + 14 + bob, c, lit);
    }

    // 右侧：补充倒计时 / x/3 计数
    ctx.font = 'bold 14px ' + FONT;
    ctx.textAlign = 'right';
    if (reloadT > 0) {
      ctx.fillStyle = reloading ? GOLD : 'rgba(245,236,215,0.62)';
      ctx.fillText((reloadT / 60).toFixed(1) + 's', x + w - 12, y + 14);
    } else {
      ctx.fillStyle = hasLeft ? c : 'rgba(245,236,215,0.45)';
      ctx.fillText(ammo + '/' + MAG, x + w - 12, y + 14);
    }

    // 补充进度条（贴底）
    if (ammo < MAG) {
      var px = x + 12, pw = w - 24, py = y + h - 9, ph = 4;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      roundRectPath(ctx, px, py, pw, ph, 2); ctx.fill();
      var ratio = (reloadT > 0 && total > 0) ? clamp(1 - reloadT / total, 0, 1) : 0;
      if (ratio > 0.02) {
        ctx.fillStyle = reloading ? GOLD : rgba(c, 0.75);
        roundRectPath(ctx, px, py, Math.max(3, pw * ratio), ph, 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // v19 格挡盾按钮：盾形图标 + 可用/激活/已用三态；AI 侧灰显为状态提示
  function drawGuardButton(ctx, G, t, owner, aiOnly) {
    var r = uiRect(owner === 0 ? 'guard0' : 'guard1');
    if (!r) return;
    var left = Math.max(0, Math.round(finite(G.guardLeft && G.guardLeft[owner], 0)));
    var active = Math.max(0, Math.round(finite(G.guardActive && G.guardActive[owner], 0)));
    var ready = left > 0 && active <= 0 && !aiOnly;
    var col = active > 0 ? '#7fe6d2' : (ready ? GOLD : 'rgba(245,236,215,0.35)');
    ctx.save();
    ctx.globalAlpha = active > 0 ? (0.85 + 0.15 * Math.sin(t * 0.5)) : (ready ? 1 : 0.62);
    ctx.fillStyle = active > 0 ? 'rgba(56,190,175,0.30)' : (ready ? 'rgba(8,13,26,0.82)' : 'rgba(8,13,26,0.56)');
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 16); ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = active > 0 ? 3 : 2;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 16); ctx.stroke();
    // 盾形图标
    var ix = r.x + 24, iy = r.y + r.h / 2;
    ctx.beginPath();
    ctx.moveTo(ix, iy - 11);
    ctx.lineTo(ix + 9, iy - 7);
    ctx.lineTo(ix + 8, iy + 4);
    ctx.quadraticCurveTo(ix + 4, iy + 10, ix, iy + 12);
    ctx.quadraticCurveTo(ix - 4, iy + 10, ix - 8, iy + 4);
    ctx.lineTo(ix - 9, iy - 7);
    ctx.closePath();
    ctx.fillStyle = active > 0 ? '#7fe6d2' : (ready ? 'rgba(255,204,77,0.22)' : 'rgba(255,255,255,0.08)');
    ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 1.8; ctx.stroke();
    // 文案
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 15px ' + FONT;
    ctx.fillStyle = active > 0 ? '#7fe6d2' : (ready ? PAPER : 'rgba(245,236,215,0.45)');
    var label = active > 0 ? '格挡中' : (left > 0 ? (aiOnly ? '格挡×1' : '格挡 · 点按') : '已用');
    ctx.fillText(label, r.x + 42, r.y + r.h / 2 + 1);
    ctx.restore();
  }

  function drawBattleHUD(ctx, G, t, ch0, ch1, v0, v1, aimActive) {
    var S = sceneOf(G);
    // 左上角场景徽章
    var sname = S.name || G.sceneName || '擂台';
    ctx.save();
    ctx.fillStyle = 'rgba(8,13,26,0.66)';
    roundRectPath(ctx, 18, 16, 148, 36, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.8; ctx.stroke();
    drawStar4(ctx, 37, 34, 7, S.accent || GOLD, 0.95, 0);
    centeredText(ctx, sname, 98, 35, 'bold 17px ' + FONT, PAPER);
    ctx.restore();

    // 左右玩家面板（拖拽瞄准中高亮）
    var a0 = !!(aimActive && aimActive[0]);
    var a1 = !!(aimActive && aimActive[1]);
    drawPlayerPlate(ctx, 18, 64, 310, 84, 0, v0, ch0, roleName(G, 0), a0, t);
    drawPlayerPlate(ctx, W - 18 - 310, 64, 310, 84, 1, v1, ch1, roleName(G, 1), a1, t);

    // 中央比分牌 / 风向
    drawScoreboard(ctx, G, t, v0, v1);
    drawWindWidget(ctx, G, t, W / 2, 162);

    // v18 试炼目标条（限投与目标进度）
    if (G.challenge && G.challenge.kind === 'trial') {
      var ch = G.challenge;
      var chTxt = '试炼 ' + ch.trialId + ' · ' + (ch.goal === 'head' ? '爆头' : '命中') +
        ' ' + ch.progress + '/' + ch.goalCount + ' · 余 ' + Math.max(0, ch.shotLimit - ch.used) + ' 投';
      ctx.save();
      ctx.fillStyle = 'rgba(8,13,26,0.76)';
      roundRectPath(ctx, W / 2 - 210, 192, 420, 40, 20); ctx.fill();
      ctx.strokeStyle = rgba(GOLD, 0.6);
      ctx.lineWidth = 2; ctx.stroke();
      centeredText(ctx, chTxt, W / 2, 213, 'bold 18px ' + FONT, GOLD);
      ctx.restore();
    }

    // v9 弹匣 HUD：左右各一个，各自显示剩余标枪与补充进度
    drawAmmoHUD(ctx, G, t, 0, v0.color);
    drawAmmoHUD(ctx, G, t, 1, v1.color);

    // v19 格挡盾按钮：每小局每方 1 次，读弹道择时防守（试炼静态靶不显示）
    if (!(G.challenge && G.challenge.kind === 'trial')) {
      drawGuardButton(ctx, G, t, 0);
      drawGuardButton(ctx, G, t, 1, G.mode !== 'PVP'); // AI 侧仅展示状态
    }

    // v15 D5：战斗右上角暂停按钮（仅对局进行中显示；避开页面 DOM 静音/全屏按钮）
    if (G.state === GS.PLAYING || G.state === GS.ROUND_END) {
      var pb = uiRect('pauseBtn');
      if (pb) {
        ctx.save();
        ctx.fillStyle = 'rgba(8,13,26,0.66)';
        roundRectPath(ctx, pb.x, pb.y, pb.w, pb.h, 12); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.28)';
        ctx.lineWidth = 2; ctx.stroke();
        // 双竖条暂停图标
        ctx.fillStyle = PAPER;
        var icx = pb.x + pb.w / 2, icy = pb.y + pb.h / 2;
        roundRectPath(ctx, icx - 9, icy - 9, 6, 18, 2); ctx.fill();
        roundRectPath(ctx, icx + 3, icy - 9, 6, 18, 2); ctx.fill();
        ctx.restore();
      }
    }
  }

  // 用二次贝塞尔中点法把密集采样点连成连续顺滑曲线（需自行 beginPath）
  function traceSmoothPath(ctx, pts) {
    var n = pts.length;
    if (!n) return;
    ctx.moveTo(pts[0].x, pts[0].y);
    if (n === 1) return;
    if (n === 2) { ctx.lineTo(pts[1].x, pts[1].y); return; }
    for (var i = 1; i < n - 1; i++) {
      var mx = (pts[i].x + pts[i + 1].x) * 0.5;
      var my = (pts[i].y + pts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
    }
    ctx.quadraticCurveTo(pts[n - 1].x, pts[n - 1].y, pts[n - 1].x, pts[n - 1].y);
  }

  // ---------- 瞄准态（轻量：平滑曲线 + 稀疏引导点 + 简化弹弓/力度条） ----------
  var aimScratch = [];
  function drawAim(ctx, G, t, v, idx, isAI) {
    var a = G.aims && G.aims[idx];
    if (!a || !a.active || isAI) return;
    var f = idx === 0 ? 1 : -1;
    var hp = handPoint(v, idx);
    var hx = hp.x, hy = hp.y;
    var cx = finite(a.curX, hx), cy = finite(a.curY, hy);
    var sx = finite(a.startX, hx), sy = finite(a.startY, hy);
    var power = clamp(finite(a.power, 0), 0, 1);
    var col = v.color;

    ctx.save();

    // 预测轨迹：最多 70 点，二次贝塞尔中点法平滑曲线
    if (a.trajectory && a.trajectory.length) {
      var rawTr = a.trajectory;
      var pts = aimScratch;
      pts.length = 0;
      for (var q = 0; q < rawTr.length && pts.length < 70; q++) {
        var tp0 = rawTr[q];
        if (!tp0) continue;
        pts.push({ x: finite(tp0.x, 0), y: finite(tp0.y, 0) });
      }
      var n = pts.length;
      if (n) {
        var pN = pts[n - 1];
        // v16：落点命中部位预测（与真实投掷同源），命中时轨迹与落点标记同步变色
        var impact = a.impact || null;
        var isHead = !!(impact && impact.part === 'head');
        var hitCol = isHead ? '#ffe066' : (impact ? '#7fe3a0' : col);
        var mainCol = isHead ? 'rgba(255,224,102,0.9)' : (impact ? 'rgba(127,227,160,0.85)' : 'rgba(255,224,102,0.68)');
        var mark = impact || pN;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        // 低透明宽光带 + 连续平滑主线（纯色，不逐帧建渐变）
        ctx.strokeStyle = isHead ? 'rgba(255,224,102,0.2)' : (impact ? 'rgba(127,227,160,0.15)' : 'rgba(255,224,102,0.13)');
        ctx.lineWidth = 8;
        ctx.beginPath(); traceSmoothPath(ctx, pts); ctx.stroke();
        ctx.strokeStyle = mainCol;
        ctx.lineWidth = isHead ? 4 : 3.5;
        ctx.beginPath(); traceSmoothPath(ctx, pts); ctx.stroke();
        ctx.restore();

        // 沿曲线每约 7 个点画一个小圆点，越远越淡
        for (var di = 0; di < n; di += 7) {
          var dp = pts[di];
          var du = n > 1 ? di / (n - 1) : 0;
          ctx.globalAlpha = 0.82 - 0.52 * du;
          ctx.fillStyle = (di % 14 === 0) ? '#ffe066' : '#fff3c4';
          ctx.beginPath();
          ctx.arc(dp.x, dp.y, 3.6 - 0.9 * du, 0, 6.2832);
          ctx.fill();
        }
        // 落点脉冲圆环（命中时套在对应部位上）
        ctx.globalAlpha = 0.92;
        ctx.strokeStyle = hitCol;
        ctx.lineWidth = impact ? 3.6 : 3;
        ctx.beginPath(); ctx.arc(mark.x, mark.y, 13 + 2 * Math.sin(t * 0.2), 0, 6.2832); ctx.stroke();
        ctx.globalAlpha = 0.55;
        ctx.beginPath(); ctx.arc(mark.x, mark.y, 4, 0, 6.2832); ctx.stroke();
        if (impact) {
          // 精准命中部位十字准心 + 轻量结果徽章
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(mark.x - 8, mark.y); ctx.lineTo(mark.x + 8, mark.y);
          ctx.moveTo(mark.x, mark.y - 8); ctx.lineTo(mark.x, mark.y + 8);
          ctx.stroke();
          ctx.globalAlpha = 1;
          var label = isHead ? '爆头' : '命中';
          var lw = 62, lh = 30, lx = mark.x - lw / 2, ly = mark.y - 52;
          ctx.fillStyle = isHead ? '#ffe066' : '#9df0bb';
          roundRectPath(ctx, lx, ly, lw, lh, 10); ctx.fill();
          ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
          ctx.fillStyle = INK;
          ctx.font = '900 17px ' + FONT;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(label, mark.x, ly + lh / 2 + 1);
        }
      }
    }
    ctx.globalAlpha = 1;

    // 弹弓皮筋（简化：墨线 + 橙线各一条路径）
    ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(hx - 7 * f, hy - 6); ctx.lineTo(cx, cy);
    ctx.moveTo(hx + 7 * f, hy + 6); ctx.lineTo(cx, cy);
    ctx.stroke();
    ctx.strokeStyle = ORANGE;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(hx - 7 * f, hy - 6); ctx.lineTo(cx, cy);
    ctx.moveTo(hx + 7 * f, hy + 6); ctx.lineTo(cx, cy);
    ctx.stroke();

    // 拖拽虚线
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(cx, cy); ctx.stroke();
    ctx.restore();

    // 起点标记
    ctx.save();
    ctx.globalAlpha = 0.6;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(sx, sy, 7, 0, 6.2832); ctx.stroke();
    ctx.restore();

    // 拖拽点力度环
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, 25, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, 25, -Math.PI / 2, -Math.PI / 2 + power * 6.2832); ctx.stroke();
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();

    // 底部力度条（PVP 时左右半屏各一条，单人模式居中）
    var pvp = G.mode === GM.PVP;
    var BW = pvp ? 420 : 440;
    var BX = pvp ? (idx === 0 ? 28 : W - 28 - BW) : 447;
    var BH = 24, BY = H - 78;
    var barCx = BX + BW / 2;
    ctx.fillStyle = 'rgba(8,12,24,0.82)';
    roundRectPath(ctx, BX - 4, BY - 4, BW + 8, BH + 8, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    roundRectPath(ctx, BX, BY, BW, BH, 12);
    ctx.clip();
    ctx.fillStyle = powerGrad(ctx);
    ctx.fillRect(BX, BY, BW * Math.max(0.015, power), BH);
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = 'rgba(18,23,42,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (var k = 1; k < 4; k++) {
      var tx = BX + BW * k / 4;
      ctx.moveTo(tx, BY + 3); ctx.lineTo(tx, BY + BH - 3);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(245,236,215,0.7)';
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, BX, BY, BW, BH, 12); ctx.stroke();

    var deg = Math.round(Math.abs(finite(a.angle, 0) * 180 / Math.PI));
    outlinedText(ctx, '力度 ' + Math.round(power * 100) + '%   ·   角度 ' + deg + '°', barCx, BY - 22, 'bold 22px ' + FONT, PAPER, INK, 6);

    ctx.restore();
  }

  // ---------- 飞行弹药 + 尾迹 ----------
  function drawSpears(ctx, G, t) {
    activeSpearCount = 0;
    ownerHasSpear[0] = false;
    ownerHasSpear[1] = false;
    var list = null;
    if (G.spears && G.spears.length) list = G.spears;
    else if (G.spear && G.spear.active) list = [G.spear];
    if (!list) return;

    for (var k = 0; k < list.length; k++) {
      var s = list[k];
      if (!s || !s.active) continue;
      activeSpearCount++;
      var owner = clamp(Math.floor(finite(s.owner, 0)), 0, 1);
      ownerHasSpear[owner] = true;
      var ch = spearChar(G, s, owner);
      var col = (G.players && G.players[owner] && G.players[owner].color) || (ch && ch.color) || (owner === 0 ? (P.p1 || CYAN) : (P.p2 || ORANGE));
      // 渲染坐标：优先用主程序写入的插值坐标 s.rx/s.ry
      var hx = finite(s.rx, finite(s.x, 0));
      var hy = finite(s.ry, finite(s.y, 0));
      var tr = s.trail;
      if (tr && tr.length) {
        // 尾迹 = tr[0..len-2]（不含最后一个逻辑步点）+ 当前插值头部，保证与枪头衔接且不超前
        var trailPts = [];
        var maxTr = Math.min(tr.length - 1, 14);
        for (var ti = 0; ti < maxTr; ti++) {
          var tp0 = tr[ti];
          if (!tp0) continue;
          trailPts.push({ x: finite(tp0.x, 0), y: finite(tp0.y, 0) });
        }
        if (!trailPts.length && tr[0]) {
          trailPts.push({ x: finite(tr[0].x, 0), y: finite(tr[0].y, 0) });
        }
        trailPts.push({ x: hx, y: hy });
        var tn = trailPts.length;
        if (tn > 1) {
          // 单条平滑曲线描边（低 alpha）+ 少量渐隐点，不逐点画圆
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.globalAlpha = 0.22;
          ctx.strokeStyle = col;
          ctx.lineWidth = 9;
          ctx.beginPath(); traceSmoothPath(ctx, trailPts); ctx.stroke();
          var step = Math.max(1, Math.ceil((tn - 1) / 5));
          for (var j = 0; j < tn - 1; j += step) {
            var tp = trailPts[j];
            var rr = j / (tn - 1);
            ctx.globalAlpha = 0.08 + rr * 0.36;
            ctx.fillStyle = col;
            ctx.beginPath(); ctx.arc(tp.x, tp.y, 1.5 + rr * 3.5, 0, 6.2832); ctx.fill();
          }
          ctx.restore();
        }
      }

      ctx.save();
      ctx.translate(hx, hy);
      ctx.fillStyle = rgba(col, 0.13);
      ctx.beginPath(); ctx.arc(0, 0, 26, 0, 6.2832); ctx.fill();
      ctx.rotate(finite(s.angle, 0));
      var isSlam = (s.special === 'slam') || (!s.special && ch && ch.special === 'slam');
      var slamOwner = clamp(Math.floor(finite(s.owner, 0)), 0, 1);
      if (isSlam && G.specialUsed && G.specialUsed[slamOwner]) {
        ctx.save();
        ctx.strokeStyle = '#7fd4ff';
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.85;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-56, -14); ctx.lineTo(-40, -4); ctx.lineTo(-52, 4); ctx.lineTo(-36, 12);
        ctx.stroke();
        ctx.restore();
      }
      drawShot(ctx, ch, col, t);
      ctx.restore();
    }
  }

  // ---------- 粒子 / 飘字 / 提示 ----------
  // v14：命中冲击环（轻量单环扩散 + 淡出，强化打击反馈，无阴影/无渐变）
  function drawHitRings(ctx, G) {
    if (!G.hitRings || !G.hitRings.length) return;
    ctx.save();
    for (var i = 0; i < G.hitRings.length; i++) {
      var r = G.hitRings[i];
      if (!r) continue;
      var ratio = r.maxLife ? clamp(r.life / r.maxLife, 0, 1) : 1;  // 1->0
      var prog = 1 - ratio;                                          // 0->1
      var radius = (r.r || 6) + ((r.maxR || 32) - (r.r || 6)) * prog;
      ctx.globalAlpha = ratio * 0.85;
      ctx.strokeStyle = r.color || GOLD;
      ctx.lineWidth = Math.max(1, 4 * ratio);
      ctx.beginPath(); ctx.arc(r.x, r.y, radius, 0, 6.2832); ctx.stroke();
      // 中心快速白闪（仅前 35% 生命）
      if (prog < 0.35) {
        ctx.globalAlpha = (1 - prog / 0.35) * 0.5;
        ctx.fillStyle = '#fff';
        ctx.beginPath(); ctx.arc(r.x, r.y, radius * 0.35, 0, 6.2832); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawParticles(ctx, G) {
    if (!G.particles || !G.particles.length) return;
    ctx.save();
    for (var i = 0; i < G.particles.length; i++) {
      var p = G.particles[i];
      if (!p) continue;
      var ratio = p.maxLife ? clamp(p.life / p.maxLife, 0, 1) : 1;
      if (ratio <= 0.02) continue;
      // 每个粒子仅纯色圆（无渐变、无阴影）
      var r = Math.max(1, (p.size || 3) * (0.4 + ratio * 0.6));
      ctx.globalAlpha = ratio * 0.9;
      ctx.fillStyle = p.color || GOLD;
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  function drawFloaters(ctx, G) {
    if (!G.floaters || !G.floaters.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (var i = 0; i < G.floaters.length; i++) {
      var f = G.floaters[i];
      if (!f) continue;
      var ratio = f.maxLife ? clamp(f.life / f.maxLife, 0, 1) : 1;
      var age = 1 - ratio;
      var pop = 1 + 0.3 * Math.max(0, 1 - age * 6);
      ctx.globalAlpha = Math.min(1, ratio * 1.6);
      ctx.font = '900 ' + Math.round(40 * pop) + 'px ' + FONT;
      ctx.lineWidth = 8;
      ctx.strokeStyle = INK;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color || PAPER;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  // 轻点特技提示：紧凑胶囊，置于画面下方中央（力度条上方），不挡瞄准轨迹/对手
  function drawSpecialBanner(ctx, text, t) {
    ctx.save();
    var font = fitFont(ctx, text, 18, 350, 'bold');
    ctx.font = font;
    var tw = ctx.measureText(text).width;
    var w = Math.min(420, tw + 84);
    var h = 40;
    var breath = 0.5 + 0.5 * Math.sin(t * 0.16);
    var pulse = 1 + 0.018 * Math.sin(t * 0.16);
    ctx.translate(W / 2, 592);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = 'rgba(20,14,38,0.90)';
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 20); ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = rgba(GOLD, 0.78 + 0.22 * breath);
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 20); ctx.stroke();
    iconBolt(ctx, -w / 2 + 24, 0, 9, '#ffe066', 0.82 + 0.18 * breath);
    centeredText(ctx, text, 16, 1, font, PAPER);
    ctx.restore();
  }

  // v12：换台动画阶段覆盖层——中央「高台重启中」横幅 + 进度条 + 两侧台体升降方向提示
  function drawLiftOverlay(ctx, G, t) {
    ctx.save();
    // 轻微压暗背景，让升降台成为焦点（但台体/玩家仍清晰可见）
    ctx.fillStyle = 'rgba(6,10,22,0.22)';
    ctx.fillRect(-30, -30, W + 60, H + 60);

    // 两侧台体旁的升降方向箭头（toTopY < fromTopY 表示台面升高）
    var plats = G.platforms || [];
    for (var i = 0; i < plats.length && i < 2; i++) {
      var p = plats[i];
      if (!p || typeof p.fromTopY !== 'number' || typeof p.toTopY !== 'number') continue;
      var delta = p.toTopY - p.fromTopY;             // 负=升高，正=降低
      if (Math.abs(delta) < 2) continue;             // 几乎不变则不画箭头
      var up = delta < 0;
      var ax = p.x + (i === 0 ? 1 : -1) * (p.w / 2 + 68);
      var ay = p.topY;
      var pulse = 0.55 + 0.45 * Math.sin(t * 0.22); // 呼吸闪烁
      var col = up ? '#7fe3a0' : '#ffb46b';
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.45 * pulse;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      var dirY = up ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(ax, ay + dirY * 20);
      ctx.lineTo(ax, ay - dirY * 20);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax, ay - dirY * 30);
      ctx.lineTo(ax - 12, ay - dirY * 14);
      ctx.lineTo(ax + 12, ay - dirY * 14);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    // 中央横幅
    var banner = G.liftBanner || '高台重启中';
    var font = fitFont(ctx, banner, 30, 720, 'bold');
    ctx.font = font;
    var tw = ctx.measureText(banner).width;
    var bw = Math.min(860, tw + 96), bh = 74;
    var breathe = 0.5 + 0.5 * Math.sin(t * 0.14);
    var bx = W / 2 - bw / 2, by = 250;
    ctx.fillStyle = 'rgba(10,16,32,0.92)';
    roundRectPath(ctx, bx, by, bw, bh, 24); ctx.fill();
    ctx.strokeStyle = rgba(GOLD, 0.7 + 0.3 * breathe);
    ctx.lineWidth = 3.5;
    roundRectPath(ctx, bx, by, bw, bh, 24); ctx.stroke();
    drawStar4(ctx, bx + 34, by + bh / 2, 12, GOLD, 0.9, t * 0.05);
    centeredText(ctx, banner, W / 2, by + bh / 2 - 8, font, PAPER);

    // 进度条：随换台动画推进（liftLeft / liftTotal）
    var total = Math.max(1, finite(G.liftTotal, 72));
    var left = Math.max(0, finite(G.liftLeft, total));
    var prog = clamp(1 - left / total, 0, 1);
    var pw = bw - 96, px = W / 2 - pw / 2, py = by + bh - 20;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(ctx, px, py, pw, 8, 4); ctx.fill();
    ctx.fillStyle = GOLD;
    roundRectPath(ctx, px, py, Math.max(6, pw * prog), 8, 4); ctx.fill();
    ctx.restore();
  }

  // v13：零帧起手期间的轻量升降提示——不压暗、不挡抛物线、不锁投掷。
  //       顶部小胶囊「高台重排中 · 可直接投掷」+ 进度条，两侧台体升降箭头。
  function drawLiftHint(ctx, G, t) {
    ctx.save();
    // 两侧台体升降箭头（沿用 drawLiftOverlay 的箭头逻辑）
    var plats = G.platforms || [];
    for (var i = 0; i < plats.length && i < 2; i++) {
      var p = plats[i];
      if (!p || typeof p.fromTopY !== 'number' || typeof p.toTopY !== 'number') continue;
      var delta = p.toTopY - p.fromTopY;
      if (Math.abs(delta) < 2) continue;
      var up = delta < 0;
      var ax = p.x + (i === 0 ? 1 : -1) * (p.w / 2 + 68);
      var ay = p.topY;
      var pulse = 0.5 + 0.5 * Math.sin(t * 0.22);
      var col = up ? '#7fe3a0' : '#ffb46b';
      ctx.save();
      ctx.globalAlpha = 0.45 + 0.4 * pulse;
      ctx.strokeStyle = col; ctx.fillStyle = col;
      ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      var dirY = up ? -1 : 1;
      ctx.beginPath(); ctx.moveTo(ax, ay + dirY * 18); ctx.lineTo(ax, ay - dirY * 18); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax, ay - dirY * 28); ctx.lineTo(ax - 11, ay - dirY * 13); ctx.lineTo(ax + 11, ay - dirY * 13);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // 顶部轻量胶囊（比分牌 y≈12..134，风向 y≈141..183，放 y≈196 紧接其下，避开抛物线主区）
    var text = G.liftBanner || '高台重排中 · 可直接投掷';
    if (text.indexOf('·') >= 0 && text.indexOf('可直接') < 0) text = '高台重排中 · 可直接投掷';
    ctx.font = 'bold 16px ' + FONT;
    var tw = ctx.measureText(text).width;
    var bw = Math.min(560, Math.max(220, tw + 92)), bh = 34;
    var bx = W / 2 - bw / 2, by = 192;
    ctx.fillStyle = 'rgba(10,16,32,0.78)';
    roundRectPath(ctx, bx, by, bw, bh, 17); ctx.fill();
    ctx.strokeStyle = rgba('#7fe3a0', 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(t * 0.2)));
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, bx, by, bw, bh, 17); ctx.stroke();
    iconBolt(ctx, bx + 22, by + bh / 2, 8, '#ffe066', 0.9);
    centeredText(ctx, text, W / 2 + 8, by + bh / 2 + 1, 'bold 16px ' + FONT, PAPER);
    // 底部细进度条
    var total = Math.max(1, finite(G.liftTotal, 72));
    var left = Math.max(0, finite(G.liftLeft, total));
    var prog = clamp(1 - left / total, 0, 1);
    var pw = bw - 40, px = bx + 20, py = by + bh - 5;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(ctx, px, py, pw, 3, 1.5); ctx.fill();
    ctx.fillStyle = '#7fe3a0';
    roundRectPath(ctx, px, py, Math.max(5, pw * prog), 3, 1.5); ctx.fill();
    ctx.restore();
  }

  function drawAITip(ctx, G, t, col) {
    var dots = '';
    var n = 1 + Math.floor((t * 0.08) % 3);
    for (var i = 0; i < n; i++) dots += '.';
    var text = '对手瞄准中' + dots;
    ctx.save();
    ctx.globalAlpha = 0.82 + 0.18 * Math.sin(t * 0.1);
    ctx.font = 'bold 25px ' + FONT;
    var tw = ctx.measureText(text).width + 64;
    ctx.fillStyle = 'rgba(10,16,30,0.82)';
    roundRectPath(ctx, W / 2 - tw / 2, 192, tw, 50, 25); ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.stroke();
    centeredText(ctx, text, W / 2, 218, 'bold 25px ' + FONT, col);
    ctx.restore();
  }

  function drawToast(ctx, G) {
    if (!G.toast || finite(G.toastLife, 0) <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(G.toastLife / 20, 0, 1);
    ctx.font = 'bold 22px ' + FONT;
    var maxTextW = 1100;
    var lines = wrapText(ctx, G.toast, maxTextW);
    var lineH = 30;
    var boxW = 160;
    for (var k = 0; k < lines.length; k++) boxW = Math.max(boxW, ctx.measureText(lines[k]).width + 56);
    boxW = Math.min(1200, boxW);
    var boxH = lines.length * lineH + 18;
    // v19：下移到角色脚与力度条之间，避免遮挡抛物线常用的画面中上部
    var ty = 574;
    ctx.fillStyle = 'rgba(12,18,34,0.92)';
    roundRectPath(ctx, W / 2 - boxW / 2, ty, boxW, boxH, 20); ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 3;
    roundRectPath(ctx, W / 2 - boxW / 2, ty, boxW, boxH, 20); ctx.stroke();
    ctx.fillStyle = PAPER;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var j = 0; j < lines.length; j++) ctx.fillText(lines[j], W / 2, ty + 12 + lineH * j + lineH / 2);
    ctx.restore();
  }

  // ---------- 通用按钮 ----------
  function drawButton(ctx, rect, text, style, fontSize, icon, subtitle) {
    var x = rect.x, y = rect.y, w = rect.w, h = rect.h;
    var top, mid, bot, txtCol, iconCol, glow;
    if (style === 'gold') {
      top = '#ffe98a'; mid = '#ffc24d'; bot = '#ff8f3d'; txtCol = INK; iconCol = INK; glow = 'rgba(255,180,60,0.5)';
    } else if (style === 'teal') {
      top = '#6ce6d6'; mid = '#3cbcb0'; bot = '#1f8587'; txtCol = '#08181e'; iconCol = '#08181e'; glow = 'rgba(60,200,190,0.35)';
    } else if (style === 'orange') {
      top = '#ffb27e'; mid = '#ff8a65'; bot = '#d9534f'; txtCol = '#260c0c'; iconCol = '#260c0c'; glow = 'rgba(255,120,90,0.35)';
    } else if (style === 'p1') {
      top = '#7ce0ee'; mid = '#5ad1e6'; bot = '#2c93b5'; txtCol = INK; iconCol = INK; glow = 'rgba(90,209,230,0.35)';
    } else {
      top = '#2a3a60'; mid = '#1c2745'; bot = '#101728'; txtCol = PAPER; iconCol = PAPER; glow = 'rgba(0,0,0,0.45)';
    }
    ctx.save();
    ctx.save();
    ctx.shadowColor = glow;
    ctx.shadowBlur = style === 'dark' ? 14 : 18;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = btnGrad(ctx, style + '|' + x + '|' + y + '|' + w + '|' + h, x, y, w, h, top, mid, bot);
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = style === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.5)';
    roundRectPath(ctx, x + 5, y + 5, w - 10, h - 10, 18);
    ctx.stroke();

    // 高光
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + 4, w * 0.42, 22, 0, 0, 6.2832);
    ctx.fill();
    ctx.restore();

    var hasSub = !!subtitle;
    var tx = x + w / 2;
    var ty = hasSub ? y + h * 0.4 : y + h / 2 + 1;
    if (icon) {
      var isz = Math.min(h * 0.27, 21);
      drawBtnIcon(ctx, icon, x + 34, y + h / 2, isz, iconCol);
      tx = x + w / 2 + 20;
    }
    centeredText(ctx, text, tx, ty, '900 ' + (fontSize || 34) + 'px ' + FONT, txtCol);
    if (hasSub) centeredText(ctx, subtitle, tx, y + h * 0.73, 'bold 14px ' + FONT, rgba(txtCol, 0.68));
    ctx.restore();
  }

  function drawOnlineButton(ctx, r, t) {
    var x = r.x, y = r.y, w = r.w, h = r.h;
    var cy = y + h / 2;
    var pulse = 0.5 + 0.5 * Math.sin(t * 0.08);
    ctx.save();
    ctx.save();
    ctx.shadowColor = rgba(GOLD, (0.55 + 0.25 * pulse).toFixed(3));
    ctx.shadowBlur = 22 + 10 * pulse;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = btnGrad(ctx, 'online|' + x + '|' + y + '|' + w + '|' + h, x, y, w, h, '#ffe98a', '#ffc24d', '#ff8a3d');
    roundRectPath(ctx, x, y, w, h, 26);
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, x, y, w, h, 26);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    roundRectPath(ctx, x + 6, y + 6, w - 12, h - 12, 21);
    ctx.stroke();

    ctx.save();
    roundRectPath(ctx, x, y, w, h, 26);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + 6, w * 0.46, 28, 0, 0, 6.2832);
    ctx.fill();
    // 流光
    var sx = x - 160 + ((t * 3.4) % (w + 320));
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.beginPath();
    ctx.moveTo(sx, y); ctx.lineTo(sx + 46, y);
    ctx.lineTo(sx + 12, y + h); ctx.lineTo(sx - 34, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    iconGlobe(ctx, x + 46, cy, 21, t);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    ctx.font = '900 36px ' + FONT;
    ctx.fillText('在线匹配', x + w / 2 + 16, cy - 12);
    ctx.font = 'bold 16px ' + FONT;
    ctx.fillStyle = 'rgba(18,23,42,0.72)';
    ctx.fillText('匹配智能对手 · 本地模拟', x + w / 2 + 16, cy + 18);

    // 右侧跳动圆点
    for (var k = 0; k < 3; k++) {
      var al = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 0.12 - k * 0.8));
      ctx.fillStyle = rgba(INK, (Math.round(al * 100) / 100).toFixed(2));
      ctx.beginPath(); ctx.arc(x + w - 52 + k * 12, cy, 4, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  // ---------- 主页组件 ----------
  function drawMenuSparkles(ctx, t) {
    ctx.save();
    for (var i = 0; i < bokeh.length; i++) {
      var b = bokeh[i];
      var y = H + 40 - ((b.y + t * b.sp) % (H + 80));
      var x = b.x + Math.sin(t * 0.02 + b.ph) * 16;
      var a = 0.10 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.05 + b.ph));
      ctx.globalAlpha = a;
      ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.arc(x, y, b.r, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
    drawStar4(ctx, 44, 92, 10 + 3 * Math.sin(t * 0.08), '#fff3c4', 0.8, 0);
    drawStar4(ctx, 272, 206, 8 + 2 * Math.sin(t * 0.09 + 1), '#ffcc4d', 0.8, 0);
    drawStar4(ctx, 1250, 222, 7 + 2 * Math.sin(t * 0.07 + 2), '#ffcc4d', 0.72, 0);
    drawStar4(ctx, 430, 46, 7 + 2 * Math.sin(t * 0.1 + 3), '#fff3c4', 0.7, 0);
    drawStar4(ctx, 904, 40, 6 + 2 * Math.sin(t * 0.11 + 4), '#ffcc4d', 0.65, 0);
  }

  // 2x2 标题（左侧面板）
  function drawMenuTitle(ctx, t) {
    var chars = ['掷', '枪', '对', '决'];
    var tilts = [-0.035, 0.03, -0.03, 0.035];
    var cxs = [108, 210, 108, 210];
    var cys = [126, 126, 224, 224];
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.font = '900 96px ' + FONT;
    for (var i = 0; i < 4; i++) {
      var x = cxs[i];
      var y = cys[i] + Math.sin(t * 0.045 + i * 1.1) * 3;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilts[i]);
      ctx.fillStyle = 'rgba(6,10,22,0.55)';
      ctx.strokeStyle = 'rgba(6,10,22,0.55)';
      ctx.lineWidth = 17;
      ctx.strokeText(chars[i], 0, 6);
      ctx.fillText(chars[i], 0, 6);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 15;
      ctx.strokeText(chars[i], 0, 0);
      ctx.fillStyle = textGrad(ctx, 'menuGold', 78, 274, false);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawRibbon(ctx, cx, cy, w, h, text, fill, txtCol, fontSize) {
    ctx.save();
    var tail = 22;
    ctx.fillStyle = shade(fill, -0.38);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, cy - h / 2);
    ctx.lineTo(cx - w / 2 - tail, cy - h / 2 + 7);
    ctx.lineTo(cx - w / 2 - tail + 8, cy);
    ctx.lineTo(cx - w / 2 - tail, cy + h / 2 - 7);
    ctx.lineTo(cx - w / 2, cy + h / 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + w / 2, cy - h / 2);
    ctx.lineTo(cx + w / 2 + tail, cy - h / 2 + 7);
    ctx.lineTo(cx + w / 2 + tail - 8, cy);
    ctx.lineTo(cx + w / 2 + tail, cy + h / 2 - 7);
    ctx.lineTo(cx + w / 2, cy + h / 2);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = fill;
    roundRectPath(ctx, cx - w / 2, cy - h / 2, w, h, h / 2); ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    roundRectPath(ctx, cx - w / 2 + 5, cy - h / 2 + 4, w - 10, h * 0.34, h * 0.17); ctx.fill();
    centeredText(ctx, text, cx, cy + 1, 'bold ' + fontSize + 'px ' + FONT, txtCol);
    ctx.restore();
  }

  function drawSectionHeader(ctx, cx, cy, text) {
    ctx.save();
    ctx.font = 'bold 22px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.strokeText(text, cx, cy);
    ctx.fillStyle = PAPER;
    ctx.fillText(text, cx, cy);
    var tw = ctx.measureText(text).width;
    var lx1 = cx - tw / 2 - 18, lx2 = cx - tw / 2 - 86;
    var rx1 = cx + tw / 2 + 18, rx2 = cx + tw / 2 + 86;
    ctx.strokeStyle = 'rgba(255,204,77,0.75)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(lx1, cy); ctx.lineTo(lx2, cy);
    ctx.moveTo(rx1, cy); ctx.lineTo(rx2, cy);
    ctx.stroke();
    drawStar4(ctx, lx2 - 8, cy, 7, GOLD, 0.9, 0);
    drawStar4(ctx, rx2 + 8, cy, 7, GOLD, 0.9, 0);
    ctx.restore();
  }

  function drawDmgRow(ctx, x, y, label, val, col, maxW) {
    centeredText(ctx, label, x + 8, y, 'bold 13px ' + FONT, 'rgba(245,236,215,0.72)');
    var v = clamp(Math.round(finite(val, 0)), 0, 3);
    for (var i = 0; i < 3; i++) {
      var px = x + 22 + i * 19;
      ctx.fillStyle = i < v ? col : 'rgba(255,255,255,0.14)';
      roundRectPath(ctx, px, y - 4, 15, 8, 4); ctx.fill();
    }
    ctx.save();
    ctx.font = 'bold 13px ' + FONT;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.fillText('x' + v, x + maxW, y);
    ctx.restore();
  }

  function drawCharCard(ctx, i, G, t, x, y, w, h, selected) {
    var ch = menuChar(i, G);
    var col = ch.color || GOLD;
    var lift = selected ? 7 : 0;
    var yy = y - lift;
    var cx = x + w / 2;

    ctx.save();
    // 投影
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRectPath(ctx, x + 4, yy + 8, w, h, 20); ctx.fill();
    // 选中外发光
    if (selected) {
      ctx.save();
      ctx.shadowColor = rgba(GOLD, 0.85);
      ctx.shadowBlur = 24;
      ctx.fillStyle = rgba(GOLD, 0.28);
      roundRectPath(ctx, x, yy, w, h, 20); ctx.fill();
      ctx.restore();
    }
    // 面板
    ctx.fillStyle = selected ? '#1c2745' : '#131b30';
    roundRectPath(ctx, x, yy, w, h, 20); ctx.fill();
    ctx.save();
    roundRectPath(ctx, x, yy, w, h, 20);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, yy, w, h * 0.45);

    // 角色画像区
    var px = x + 8, py = yy + 8, pw = w - 16, ph = 114;
    ctx.save();
    roundRectPath(ctx, px, py, pw, ph, 14);
    ctx.clip();
    ctx.fillStyle = shade(col, -0.28);
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = rgba(col, 0.6);
    ctx.beginPath(); ctx.arc(cx, py + 70, 60, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(cx, py + 70, 42, 0, 6.2832); ctx.fill();
    drawRays(ctx, cx, py + 68, t, '#ffffff', 0.12, 8, 130, selected ? 0.012 : 0.004);
    drawFighter(ctx, cx, py + 108, 1, ch, col, { scale: 0.56, t: t + i * 37, turn: false });
    ctx.restore();
    ctx.strokeStyle = rgba(col, 0.85);
    ctx.lineWidth = 2.5;
    roundRectPath(ctx, px, py, pw, ph, 14);
    ctx.stroke();
    ctx.restore();

    // 角色名 / 武器
    var nf = fitFont(ctx, ch.name, 21, w - 16, 'bold');
    centeredText(ctx, ch.name, cx, yy + 140, nf, '#fff6e2');
    centeredText(ctx, '武器 · ' + (ch.weapon || '标枪'), cx, yy + 161, 'bold 14px ' + FONT, shade(col, 0.35));

    // 伤害条
    drawDmgRow(ctx, x + 14, yy + 179, '身', ch.dmgBody, col, w - 28);
    drawDmgRow(ctx, x + 14, yy + 196, '头', ch.dmgHead, ORANGE, w - 28);

    // 特殊技胶囊
    var sy = yy + 212;
    ctx.fillStyle = 'rgba(255,204,77,0.95)';
    roundRectPath(ctx, x + 9, sy, w - 18, 28, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(18,23,42,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawStar4(ctx, cx - 42, sy + 14, 6, INK, 0.9, 0);
    var sf = fitFont(ctx, ch.specialName || '无特技', 14, w - 66, 'bold');
    centeredText(ctx, ch.specialName || '无特技', cx + 8, sy + 14.5, sf, INK);

    // 选中态 / 未选中描边
    if (selected) {
      ctx.save();
      ctx.fillStyle = GOLD;
      ctx.beginPath(); ctx.arc(x + w - 14, yy + 14, 14, 0, 6.2832); ctx.fill();
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x + w - 21, yy + 14); ctx.lineTo(x + w - 16, yy + 20); ctx.lineTo(x + w - 7, yy + 8);
      ctx.stroke();
      ctx.restore();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = GOLD;
      roundRectPath(ctx, x, yy, w, h, 20); ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      roundRectPath(ctx, x + 4, yy + 4, w - 8, h - 8, 16); ctx.stroke();
      // 出战角标
      ctx.fillStyle = GOLD;
      roundRectPath(ctx, x + 8, yy + 8, 42, 21, 8); ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
      centeredText(ctx, '出战', x + 29, yy + 19, 'bold 13px ' + FONT, INK);
    } else {
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(245,236,215,0.20)';
      roundRectPath(ctx, x, yy, w, h, 20); ctx.stroke();
    }
    ctx.restore();
  }

  // 左侧玻璃面板：标题 / 副标题 / 金币连胜 / 出战角色
  function drawMenuPanel(ctx, G, t, sel) {
    var X = 20, Y = 52, PW = 278, PH = 604;
    var cxm = X + PW / 2;

    ctx.save();
    // 面板底
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = 'rgba(8,13,26,0.70)';
    roundRectPath(ctx, X, Y, PW, PH, 24); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba(GOLD, 0.32);
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, X, Y, PW, PH, 24); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, X + 6, Y + 6, PW - 12, PH - 12, 20); ctx.stroke();

    // 面板内背景装饰（交叉标枪 + 柔光）
    ctx.save();
    roundRectPath(ctx, X, Y, PW, PH, 24);
    ctx.clip();
    var cg = ensureG(ctx);
    if (!cg.panelGlow) {
      var rg = ctx.createRadialGradient(cxm, 180, 10, cxm, 180, 210);
      rg.addColorStop(0, 'rgba(255,204,77,0.14)');
      rg.addColorStop(1, 'rgba(255,204,77,0)');
      cg.panelGlow = rg;
    }
    ctx.fillStyle = cg.panelGlow;
    ctx.fillRect(X, Y, PW, 330);
    ctx.save();
    ctx.translate(cxm, 176);
    ctx.globalAlpha = 0.13;
    ctx.rotate(-0.62); ctx.scale(2.0, 2.0); spearShape(ctx, 70, GOLD);
    ctx.rotate(1.24); ctx.scale(1, 1); spearShape(ctx, 70, GOLD);
    ctx.restore();
    drawRays(ctx, cxm, 176, t, GOLD, 0.045, 12, 260, 0.003);
    ctx.restore();

    // 标题
    drawMenuTitle(ctx, t);

    // 副标题缎带
    drawRibbon(ctx, cxm, 304, 232, 38, '掷枪对决 · SPEAR DUEL', GOLD, INK, 16);

    // 金币 / 连胜徽章
    var coins = Math.max(0, Math.floor(finite(G.coins, 0)));
    var streak = Math.max(0, Math.floor(finite(G.winStreak, 0)));
    var by = 336, bh = 46;
    // 金币
    ctx.fillStyle = 'rgba(8,13,26,0.78)';
    roundRectPath(ctx, X + 10, by, 122, bh, 23); ctx.fill();
    ctx.strokeStyle = rgba(GOLD, 0.55);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    iconCoin(ctx, X + 34, by + 23, 16, t);
    var coinStr = String(coins);
    var cf = fitFont(ctx, coinStr, 25, 62, 'bold');
    ctx.save();
    ctx.font = cf;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff3c4';
    ctx.fillText(coinStr, X + 56, by + 24);
    ctx.restore();
    // 连胜
    ctx.fillStyle = 'rgba(8,13,26,0.78)';
    roundRectPath(ctx, X + 144, by, 124, bh, 23); ctx.fill();
    ctx.strokeStyle = 'rgba(255,138,101,0.6)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    iconFlame(ctx, X + 168, by + 24, 16, t);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = streak > 0 ? '#fff3c4' : 'rgba(245,236,215,0.55)';
    ctx.font = fitFont(ctx, streak + ' 连胜', 21, 66, 'bold');
    ctx.fillText(streak + ' 连胜', X + 188, by + 24);
    ctx.restore();

    // 分隔线
    var dy = 402;
    ctx.strokeStyle = 'rgba(255,204,77,0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(X + 22, dy); ctx.lineTo(cxm - 12, dy); ctx.moveTo(cxm + 12, dy); ctx.lineTo(X + PW - 22, dy); ctx.stroke();
    drawStar4(ctx, cxm, dy, 6, GOLD, 0.85, 0);

    // 出战角色摘要
    var ch = menuChar(sel, G);
    var col = ch.color || GOLD;
    centeredText(ctx, '当前出战', cxm, 420, 'bold 13px ' + FONT, 'rgba(245,236,215,0.6)');
    outlinedText(ctx, ch.name || '无名勇士', cxm, 446, fitFont(ctx, ch.name || '无名勇士', 26, 240, 'bold'), col, INK, 5);
    centeredText(ctx, (ch.title || '') + ' · ' + (ch.weapon || '标枪'), cxm, 471, 'bold 14px ' + FONT, 'rgba(245,236,215,0.74)');
    // 描述（最多两行）
    ctx.save();
    ctx.font = '13px ' + FONT;
    var dlines = wrapText(ctx, ch.desc || '', 232);
    if (dlines.length > 2) { dlines = dlines.slice(0, 2); }
    ctx.fillStyle = 'rgba(245,236,215,0.68)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var d = 0; d < dlines.length; d++) ctx.fillText(dlines[d], cxm, 494 + d * 18);
    ctx.restore();

    // 特技胶囊
    var hasSp = ch.special && ch.special !== 'none';
    ctx.fillStyle = hasSp ? 'rgba(255,204,77,0.95)' : 'rgba(255,255,255,0.10)';
    roundRectPath(ctx, X + 22, 532, PW - 44, 32, 16); ctx.fill();
    ctx.strokeStyle = hasSp ? 'rgba(18,23,42,0.85)' : 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (hasSp) drawStar4(ctx, cxm - 70, 548, 6, INK, 0.9, 0);
    centeredText(ctx, '特技 · ' + (ch.specialName || '无特技'), cxm + (hasSp ? 8 : 0), 549, 'bold 15px ' + FONT, hasSp ? INK : 'rgba(245,236,215,0.8)');

    // BO3 提示胶囊
    ctx.fillStyle = 'rgba(8,13,26,0.72)';
    roundRectPath(ctx, X + 14, 580, PW - 28, 36, 18); ctx.fill();
    ctx.strokeStyle = rgba(GOLD, 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();
    iconLift(ctx, X + 34, 598, 9, GOLD);
    var bo3Text = '三局两胜 · 同时互投 · 零帧起手';
    var bo3Font = fitFont(ctx, bo3Text, 15, 204, 'bold');
    centeredText(ctx, bo3Text, cxm + 13, 599, bo3Font, PAPER);
    centeredText(ctx, '先取 2 胜者夺魁', cxm, 636, 'bold 12px ' + FONT, 'rgba(245,236,215,0.5)');

    ctx.restore();
  }

  // 顶部居中 3 大场景缩略条
  function drawSceneChips(ctx) {
    centeredText(ctx, '—  3 大主题场景  —', W / 2, 48, 'bold 14px ' + FONT, 'rgba(245,236,215,0.55)');
    var cw = 176, chh = 46, gap = 12;
    var total = cw * 3 + gap * 2;
    var sx = W / 2 - total / 2, y = 62;
    for (var i = 0; i < 3; i++) {
      var S = SCENES[i] || SCENES_FALLBACK[i];
      var x = sx + i * (cw + gap);
      ctx.save();
      ctx.fillStyle = S.skyTop;
      roundRectPath(ctx, x, y, cw, chh, 13); ctx.fill();
      ctx.save();
      roundRectPath(ctx, x, y, cw, chh, 13); ctx.clip();
      ctx.fillStyle = S.skyBottom;
      ctx.fillRect(x, y + chh * 0.42, cw, chh * 0.58);
      ctx.fillStyle = S.groundTop;
      ctx.fillRect(x, y + chh * 0.82, cw, chh * 0.18);
      ctx.fillStyle = S.moon;
      ctx.beginPath(); ctx.arc(x + cw - 26, y + 15, 7, 0, 6.2832); ctx.fill();
      ctx.fillStyle = S.mountain2;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + chh * 0.82);
      ctx.lineTo(x + 34, y + chh * 0.36);
      ctx.lineTo(x + 58, y + chh * 0.82);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 42, y + chh * 0.82);
      ctx.lineTo(x + 68, y + chh * 0.5);
      ctx.lineTo(x + 96, y + chh * 0.82);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(x, y + chh * 0.2, cw, chh * 0.62);
      ctx.restore();
      outlinedText(ctx, S.name, x + cw / 2, y + chh / 2 + 1, 'bold 16px ' + FONT, '#fff6e2', 'rgba(12,18,34,0.9)', 4);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 2;
      roundRectPath(ctx, x, y, cw, chh, 13); ctx.stroke();
      ctx.restore();
    }
  }

  // 右侧小剧场：月亮下的角色站在升降台上投枪
  function drawMenuArc(ctx, cx, topY, ch, col, t) {
    var sx = cx - 36, sy = topY - 84;
    var c1x = cx - 34, c1y = topY - 214;
    var ex = cx - 142, ey = topY - 108;
    // 轨迹点
    for (var i = 1; i <= 11; i++) {
      var u = i / 12;
      var ix = (1 - u) * (1 - u) * sx + 2 * (1 - u) * u * c1x + u * u * ex;
      var iy = (1 - u) * (1 - u) * sy + 2 * (1 - u) * u * c1y + u * u * ey;
      ctx.save();
      ctx.globalAlpha = 0.78 * (1 - u * 0.72);
      ctx.fillStyle = (i % 2 === 0) ? '#ffe066' : '#fff3c4';
      ctx.beginPath(); ctx.arc(ix, iy, 3.4 - u * 1.6, 0, 6.2832); ctx.fill();
      ctx.restore();
    }
    // 飞行中的武器
    var p = (t * 0.013) % 1;
    var px = (1 - p) * (1 - p) * sx + 2 * (1 - p) * p * c1x + p * p * ex;
    var py = (1 - p) * (1 - p) * sy + 2 * (1 - p) * p * c1y + p * p * ey;
    var tx = 2 * (1 - p) * (c1x - sx) + 2 * p * (ex - c1x);
    var ty = 2 * (1 - p) * (c1y - sy) + 2 * p * (ey - c1y);
    var ang = Math.atan2(ty, tx);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(ang);
    ctx.scale(0.78, 0.78);
    ctx.globalAlpha = 0.95;
    drawSpearMini(ctx, ch, col, (ch && ch.style) || 'ranger', t, finite(C.SPEAR_LENGTH, 70));
    ctx.restore();
  }

  function drawMenuShowcase(ctx, G, t, sel) {
    var S = SCENES[0] || SCENES_FALLBACK[0];
    var ch = menuChar(sel, G);
    var col = ch.color || GOLD;
    var cx = 1188;
    var topY = 456;
    // 角色脚下柔光
    ctx.save();
    ctx.fillStyle = rgba(col, 0.10);
    ctx.beginPath(); ctx.arc(cx, topY - 46, 94, 0, 6.2832); ctx.fill();
    ctx.restore();
    drawMiniLift(ctx, cx, topY, 144, 34, col, S, t, 0);
    drawMenuArc(ctx, cx, topY, ch, col, t);
    drawFighter(ctx, cx, topY, -1, ch, col, { scale: 0.8, t: t, turn: true });
    // 说明胶囊
    ctx.save();
    ctx.fillStyle = 'rgba(8,13,26,0.72)';
    roundRectPath(ctx, cx - 106, 618, 212, 32, 16); ctx.fill();
    ctx.strokeStyle = rgba(col, 0.42);
    ctx.lineWidth = 2;
    ctx.stroke();
    iconLift(ctx, cx - 78, 634, 8, col);
    centeredText(ctx, '每局随机 · 可同高', cx + 12, 635, 'bold 14px ' + FONT, PAPER);
    ctx.restore();
  }

  function drawMenuHints(ctx) {
    var text = '滑动投1支 · 单轮最多3连发 · 投空补充 · 零帧起手 · 命中即换台 · 三局两胜';
    ctx.save();
    var size = 20;
    var font = 'bold ' + size + 'px ' + FONT;
    ctx.font = font;
    var tw = ctx.measureText(text).width;
    var maxW = W - 80;
    if (tw + 108 > maxW) {
      size = Math.max(15, Math.floor(size * (maxW - 108) / tw));
      font = 'bold ' + size + 'px ' + FONT;
      ctx.font = font;
      tw = ctx.measureText(text).width;
    }
    var w = Math.min(maxW, tw + 108);
    var h = 42;
    var x = W / 2 - w / 2, y = H - 50;
    ctx.fillStyle = 'rgba(8,13,26,0.68)';
    roundRectPath(ctx, x, y, w, h, 21); ctx.fill();
    ctx.strokeStyle = 'rgba(255,204,77,0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    iconTarget(ctx, x + 31, y + h / 2, 12);
    iconLift(ctx, x + 60, y + h / 2, 8, GOLD);
    centeredText(ctx, text, x + w / 2 + 22, y + h / 2 + 1, font, PAPER);
    ctx.restore();
  }

  function renderMenu(ctx, G, t) {
    drawBackdrop(ctx, 0, t, { moonX: 1188, moonY: 132, moonR: 50, lanterns: false });
    drawMenuSparkles(ctx, t);

    var sel = clamp(Math.floor(finite(G.selectedChar, 0)), 0, 3);

    // 顶部场景缩略 + 选角标题
    drawSceneChips(ctx);
    drawSectionHeader(ctx, W / 2, 162, '选择你的英雄');

    // 4 张角色卡片（坐标全从 UI_RECTS 读取）
    var baseX = uiNum('cardBaseX'), stepX = uiNum('cardStepX');
    var cardY = uiNum('cardY'), cardW = uiNum('cardW'), cardH = uiNum('cardH');
    for (var i = 0; i < 4; i++) {
      drawCharCard(ctx, i, G, t, baseX + i * stepX, cardY, cardW, cardH, i === sel);
    }

    // 模式按钮
    drawOnlineButton(ctx, uiRect('online'), t);
    drawButton(ctx, uiRect('vsAI'), '人机对战', 'teal', 30, 'robot', '挑战电脑');
    drawButton(ctx, uiRect('vsPVP'), '双人对战', 'orange', 30, 'people', '同屏对决');
    // v19：神射手之路入口（与对战按钮同列同宽，加大字号与点击区）
    drawButton(ctx, uiRect('trialBtn'), '神射手试炼', 'gold', 21, 'target');
    drawButton(ctx, uiRect('profileBtn'), '战绩与成就', 'dark', 21, 'crown');

    // 左侧标题面板
    drawMenuPanel(ctx, G, t, sel);
    // 右侧升降台小剧场
    drawMenuShowcase(ctx, G, t, sel);
    // 底部玩法提示
    drawMenuHints(ctx);
  }

  // ---------- 匹配界面（横屏） ----------
  function drawRadar(ctx, cx, cy, R, t, G, found) {
    var sel = clamp(Math.floor(finite(G.selectedChar, 0)), 0, 3);
    var me = menuChar(sel, G);
    var meCol = me.color || CYAN;
    ctx.save();
    // 外圈虚线 / 刻度
    ctx.save();
    ctx.strokeStyle = rgba(found ? GOLD : '#7fd4ff', 0.35);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 10]);
    ctx.beginPath(); ctx.arc(cx, cy, R + 20, t * 0.02, t * 0.02 + 6.2832); ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = rgba(found ? GOLD : '#7fd4ff', 0.3);
    ctx.lineWidth = 2.5;
    for (var k = 0; k < 24; k++) {
      var a = k * Math.PI / 12 + t * 0.01;
      var r1 = R + 11, r2 = R + (k % 6 === 0 ? 27 : 18);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      ctx.stroke();
    }
    ctx.restore();

    // 雷达盘
    ctx.fillStyle = 'rgba(12,24,46,0.88)';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.clip();
    ctx.strokeStyle = rgba(found ? GOLD : '#7fd4ff', 0.22);
    ctx.lineWidth = 2;
    for (var rr = 1; rr <= 3; rr++) {
      ctx.beginPath(); ctx.arc(cx, cy, R * rr / 3, 0, 6.2832); ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R);
    ctx.stroke();

    // 扫描扇形
    var sweepA = (t * 0.065) % 6.2832;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sweepA);
    var c0 = ensureG(ctx);
    if (!c0.sweep) {
      var sg = ctx.createLinearGradient(-R, 0, 0, 0);
      sg.addColorStop(0, 'rgba(127,212,255,0)');
      sg.addColorStop(1, 'rgba(127,212,255,0.55)');
      c0.sweep = sg;
    }
    ctx.fillStyle = c0.sweep;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, R, -0.6, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(180,235,255,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, 0); ctx.stroke();
    ctx.restore();

    // 光点
    var blips = [{ a: 0.6, r: 0.62 }, { a: 2.1, r: 0.45 }, { a: 3.4, r: 0.8 }, { a: 4.7, r: 0.55 }, { a: 5.5, r: 0.86 }];
    for (var b = 0; b < blips.length; b++) {
      var bl = blips[b];
      var diff = (sweepA - bl.a) % 6.2832;
      if (diff < 0) diff += 6.2832;
      var al = Math.max(0, 1 - diff / 1.4);
      if (al <= 0.02) continue;
      var bx = cx + Math.cos(bl.a) * R * bl.r, by = cy + Math.sin(bl.a) * R * bl.r;
      ctx.fillStyle = rgba('#7fd4ff', (0.85 * al).toFixed(3));
      ctx.beginPath(); ctx.arc(bx, by, 3.5 + 2.6 * al, 0, 6.2832); ctx.fill();
    }
    ctx.restore();

    // 盘面边框
    ctx.strokeStyle = rgba(found ? GOLD : '#7fd4ff', 0.7);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R + 4, 0, 6.2832); ctx.stroke();

    // 中心头像
    ctx.fillStyle = shade(meCol, -0.55);
    ctx.beginPath(); ctx.arc(cx, cy, 34, 0, 6.2832); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, 32, 0, 6.2832); ctx.clip();
    drawFighter(ctx, cx, cy + 32, 1, me, meCol, { scale: 0.4, t: t, turn: false });
    ctx.restore();
    ctx.strokeStyle = meCol;
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(cx, cy, 34, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 37, 0, 6.2832); ctx.stroke();

    // 轨道圆点
    for (var d = 0; d < 3; d++) {
      var oa = t * 0.05 + d * 2.094;
      var ox = cx + Math.cos(oa) * (R + 20), oy = cy + Math.sin(oa) * (R + 20);
      ctx.fillStyle = d === 0 ? GOLD : (d === 1 ? '#7fd4ff' : ORANGE);
      ctx.beginPath(); ctx.arc(ox, oy, 5.5, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 匹配成功：金色扩散环
    if (found) {
      var er = R + 10 + ((t * 3.2) % 44);
      ctx.strokeStyle = rgba(GOLD, Math.max(0, 0.7 - ((t * 3.2) % 44) / 64).toFixed(3));
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(cx, cy, er, 0, 6.2832); ctx.stroke();
    }
    ctx.restore();
  }

  function drawMatchCard(ctx, x, y, w, h, ch, col, name, role, isMe, t, found) {
    var ax = x + w / 2, ay = y + 70;
    ctx.save();
    // 面板
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.4)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = 'rgba(14,21,40,0.92)';
    roundRectPath(ctx, x, y, w, h, 22); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = rgba(col, 0.9);
    roundRectPath(ctx, x, y, w, h, 22); ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    roundRectPath(ctx, x + 4, y + 4, w - 8, h - 8, 18); ctx.stroke();

    // 头像
    ctx.fillStyle = shade(col, -0.55);
    ctx.beginPath(); ctx.arc(ax, ay, 42, 0, 6.2832); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(ax, ay, 40, 0, 6.2832); ctx.clip();
    if (ch) {
      drawFighter(ctx, ax, ay + 40, 1, ch, col, { scale: 0.48, t: t, turn: false });
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.arc(ax, ay, 40, 0, 6.2832); ctx.fill();
      centeredText(ctx, '?', ax, ay + 2, '900 48px ' + FONT, 'rgba(245,236,215,0.75)');
    }
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = col;
    ctx.beginPath(); ctx.arc(ax, ay, 42, 0, 6.2832); ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.arc(ax, ay, 44.5, 0, 6.2832); ctx.stroke();

    // 身份标签
    ctx.fillStyle = col;
    roundRectPath(ctx, ax - 28, y + 12, 56, 24, 12); ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    centeredText(ctx, role, ax, y + 24.5, 'bold 15px ' + FONT, INK);

    // 名字（自适应）
    var fsize = 26;
    var nf = fitFont(ctx, name, fsize, w - 32, 'bold');
    centeredText(ctx, name, ax, y + 144, nf, (found || isMe) ? '#fff6e2' : 'rgba(245,236,215,0.62)');

    var sub = ch ? (((ch.title || '') + ' · ' + (ch.weapon || '标枪'))) : '搜索对手中…';
    centeredText(ctx, sub, ax, y + 170, '15px ' + FONT, ch ? shade(col, 0.25) : 'rgba(245,236,215,0.5)');
    ctx.restore();
  }

  function drawMatchVS(ctx, G, t, found) {
    var py = 156, ph = 204;
    var cx = W / 2;
    var sel = clamp(Math.floor(finite(G.selectedChar, 0)), 0, 3);
    var me = menuChar(sel, G);
    var meCol = me.color || CYAN;
    var oppChar = (G.p2Char && G.p2Char.name) ? G.p2Char : null;
    var oppCol = (oppChar && oppChar.color) || ORANGE;

    drawMatchCard(ctx, 142, py, 296, ph, me, meCol, me.name || '你', '你', true, t, true);
    var oppName = G.opponentName ? String(G.opponentName) : '';
    if (found) {
      drawMatchCard(ctx, W - 142 - 296, py, 296, ph, oppChar || menuChar(1, G), oppCol, oppName || '神秘对手', '对手', false, t, true);
    } else {
      drawMatchCard(ctx, W - 142 - 296, py, 296, ph, null, '#5b6b8c', '???', '对手', false, t, false);
    }

    // VS 大字
    var pop = found ? 1 + 0.07 * Math.sin(t * 0.25) : 1;
    ctx.save();
    ctx.translate(cx, 396);
    ctx.scale(pop, pop);
    ctx.font = '900 58px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 13;
    ctx.strokeText('VS', 0, 0);
    ctx.fillStyle = found ? '#ffd95e' : '#9fb3d1';
    ctx.fillText('VS', 0, 0);
    if (found) {
      iconBolt(ctx, -52, -36, 13, '#ffe066', 0.85 + 0.15 * Math.sin(t * 0.3));
      iconBolt(ctx, 54, 34, 11, '#ffe066', 0.8 + 0.2 * Math.sin(t * 0.27 + 1));
    }
    ctx.restore();
  }

  function renderMatching(ctx, G, t) {
    drawBackdrop(ctx, 0, t, { moonX: 667, moonY: 250, moonR: 46, lanterns: false });
    ctx.fillStyle = 'rgba(6,10,22,0.70)';
    ctx.fillRect(-30, -30, W + 60, H + 60);
    drawRays(ctx, W / 2, 300, t, '#7fd4ff', 0.045, 14, 760, 0.004);

    // 标题
    iconGlobe(ctx, W / 2 - 106, 50, 18, t);
    outlinedText(ctx, '快速匹配', W / 2 + 10, 50, '900 36px ' + FONT, GOLD, INK, 8);
    centeredText(ctx, 'SIMULATED MATCHMAKING · 本地模拟', W / 2, 84, 'bold 15px ' + FONT, 'rgba(245,236,215,0.55)');

    var md = finiteNum(C.MATCH_DURATION, 130);
    var hasTimer = typeof G.matchTimer === 'number' && isFinite(G.matchTimer);
    var mt = hasTimer ? G.matchTimer : md;
    var progress = clamp(1 - mt / md, 0, 1);
    var elapsed = hasTimer ? Math.max(0, md - mt) / 60 : 0;
    var found = hasTimer ? (mt <= 36) : !!G.opponentName;

    // 左右卡片 + VS
    drawMatchVS(ctx, G, t, found);

    // 中央雷达
    drawRadar(ctx, W / 2, 250, 86, t, G, found);

    // 文案
    var dots = '';
    var dn = 1 + Math.floor((t * 0.07) % 3);
    for (var k = 0; k < dn; k++) dots += '.';
    if (found) outlinedText(ctx, '匹配成功！', W / 2, 470, '900 40px ' + FONT, GOLD, INK, 9);
    else centeredText(ctx, '正在匹配对手' + dots, W / 2, 470, 'bold 36px ' + FONT, PAPER);
    var mStyle = aiStyleName(G);
    centeredText(ctx, found ? ('对手风格：' + mStyle + ' · 即将开战') : '正在为你挑选风格匹配的智能对手…', W / 2, 506, '19px ' + FONT, 'rgba(245,236,215,0.72)');

    // 进度条
    var bw = 620, bx = W / 2 - bw / 2, by = 540, bh = 18;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRectPath(ctx, bx, by, bw, bh, 9); ctx.fill();
    ctx.save();
    roundRectPath(ctx, bx, by, bw, bh, 9);
    ctx.clip();
    ctx.fillStyle = pbarGrad(ctx);
    ctx.fillRect(bx, by, bw * Math.max(0.02, progress), bh);
    var shx = bx + ((t * 5) % (bw + 80)) - 40;
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.beginPath();
    ctx.moveTo(shx, by); ctx.lineTo(shx + 26, by);
    ctx.lineTo(shx + 12, by + bh); ctx.lineTo(shx - 14, by + bh);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 2;
    roundRectPath(ctx, bx, by, bw, bh, 9); ctx.stroke();
    ctx.font = 'bold 17px ' + FONT;
    ctx.fillStyle = 'rgba(245,236,215,0.78)';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('已用时 ' + elapsed.toFixed(1) + 's', bx, by + 38);
    ctx.textAlign = 'right';
    ctx.fillText('匹配进度 ' + Math.round(progress * 100) + '%', bx + bw, by + 38);
    ctx.restore();

    if (found) {
      centeredText(ctx, '匹配成功 · 即将开战', W / 2, 634, 'bold 24px ' + FONT, GOLD);
    } else {
      centeredText(ctx, '匹配智能对手中，请稍候…', W / 2, 634, '19px ' + FONT, 'rgba(245,236,215,0.6)');
    }

    centeredText(ctx, 'SPEAR DUEL · 本地模拟匹配 · 无需联网', W / 2, 708, 'bold 17px ' + FONT, 'rgba(245,236,215,0.4)');
  }

  // ---------- 对战 / 回合结束 ----------
  function renderBattle(ctx, G, t, withHud) {
    var si = sceneIdx(G);
    drawBackdrop(ctx, si, t, { moonX: W / 2, moonY: 256, moonR: 56, lanterns: true });
    drawWindScenery(ctx, G.wind, t);

    var ch0 = charOf(G, 0), ch1 = charOf(G, 1);
    var v0 = playerView(G, 0, ch0), v1 = playerView(G, 1, ch1);
    var pl0 = platformView(G, 0, v0), pl1 = platformView(G, 1, v1);
    var S = sceneOf(G);
    var playing = G.state === GS.PLAYING;
    // v9：双方独立瞄准态；P2 由 AI 控制时只画 P1 的瞄准线
    var aims = G.aims || [];
    var ai1 = (G.mode === GM.AI || G.mode === GM.ONLINE);
    var aim0 = playing && !!(aims[0] && aims[0].active);
    var aim1 = playing && !ai1 && !!(aims[1] && aims[1].active);
    var showHalo = withHud && (playing || G.state === GS.ROUND_END);

    // 高台（每局随机、局内静止）
    drawLiftPlatform(ctx, pl0, v0, S, 0, G, t);
    drawLiftPlatform(ctx, pl1, v1, S, 1, G, t);

    // 火柴人（严格使用 G.players 的 footY/headY/bodyY/legY 与平台同步；拖拽瞄准中脚下高亮）
    drawFighter(ctx, v0.x, v0.footY, 1, ch0, v0.color, {
      turn: showHalo && aim0,
      aiming: aim0,
      aimAngle: aims[0] && aims[0].angle,
      hitFlash: v0.hitFlash, t: t, scale: 1,
      headY: v0.headY, bodyY: v0.bodyY, legY: v0.legY
    });
    drawFighter(ctx, v1.x, v1.footY, -1, ch1, v1.color, {
      turn: showHalo && aim1,
      aiming: aim1,
      aimAngle: aims[1] && aims[1].angle,
      hitFlash: v1.hitFlash, t: t, scale: 1,
      headY: v1.headY, bodyY: v1.bodyY, legY: v1.legY
    });

    // v19 格挡光盾：激活时在角色身前绘半透明弧形护盾
    for (var gi = 0; gi < 2; gi++) {
      var ga = G.guardActive && G.guardActive[gi];
      if (ga > 0) {
        var gp = G.players[gi];
        var dir = gi === 0 ? 1 : -1;
        var gx = gp.x + dir * 26, gy = gp.bodyY - 4;
        var pulse = 0.78 + 0.22 * Math.sin(t * 0.45);
        ctx.save();
        ctx.globalAlpha = clamp(ga / 12, 0, 1) * pulse;
        ctx.beginPath();
        ctx.arc(gx, gy, 46, -Math.PI * 0.42, Math.PI * 0.42, dir < 0);
        ctx.strokeStyle = '#7fe6d2'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
        ctx.beginPath();
        ctx.arc(gx, gy, 46, -Math.PI * 0.42, Math.PI * 0.42, dir < 0);
        ctx.strokeStyle = 'rgba(127,230,210,0.35)'; ctx.lineWidth = 14; ctx.stroke();
        ctx.restore();
      }
    }

    // 瞄准态（P1 / P2 各自独立）
    if (aim0) drawAim(ctx, G, t, v0, 0, false);
    if (aim1) drawAim(ctx, G, t, v1, 1, false);

    drawSpears(ctx, G, t);
    drawHitRings(ctx, G);     // v14：命中冲击环（在粒子/飘字之下）
    drawParticles(ctx, G);
    drawFloaters(ctx, G);

    if (withHud) {
      drawBattleHUD(ctx, G, t, ch0, ch1, v0, v1, [aim0, aim1]);
      if (playing) {
        // 特技提示（v9：轻点触发，每方每局一次）：己方有在飞标枪且本局未使用
        var sp0 = !G.specialUsed[0] && ownerHasSpear[0] && ch0 && ch0.special && ch0.special !== 'none';
        var sp1 = !ai1 && !G.specialUsed[1] && ownerHasSpear[1] && ch1 && ch1.special && ch1.special !== 'none';
        if (G.mode === GM.PVP) {
          if (sp0 || sp1) drawSpecialBanner(ctx, '轻点屏幕触发特技（每方每局一次）', t);
        } else if (sp0) {
          drawSpecialBanner(ctx, '轻点屏幕触发特技：' + (ch0.specialName || '特技'), t);
        } else if (sp1) {
          drawSpecialBanner(ctx, '轻点屏幕触发特技：' + (ch1.specialName || '特技'), t);
        }
      }
      // v15 D2：换台升降期间只保留 drawLiftHint 一条轻量提示，抑制"开战！"大 toast（避免双提示同屏）
      var lifting = (G.state === GS.PLAYING || G.state === GS.ROUND_END) && finite(G.liftLeft, 0) > 0 && G.state !== GS.LIFTING;
      // v15：暂停态也不画 toast（避免开场 toast 横穿暂停面板副标题）
      if (G.state !== GS.LIFTING && G.state !== GS.PAUSED && !lifting) drawToast(ctx, G);
      // v13：零帧起手期间的轻量升降提示（不压暗/不挡轨迹）
      if (lifting) drawLiftHint(ctx, G, t);
    }
  }

  // ---------- 结算 ----------
  function drawConfetti(ctx, t, alpha) {
    ctx.save();
    for (var i = 0; i < confetti.length; i++) {
      var p = confetti[i];
      var y = (p.y0 + t * p.sp) % (H + 140) - 70;
      var x = p.x + Math.sin(t * 0.035 + p.ph) * p.sway;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(t * p.rot + p.ph);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    ctx.restore();
  }

  function roundOverText(G) {
    var rw = finite(G.roundWinner, -1);
    if (G.mode === GM.PVP) {
      return rw === 0 ? '玩家1 拿下本局' : (rw === 1 ? '玩家2 拿下本局' : '本局结束');
    }
    return rw === 0 ? '本局胜利' : (rw === 1 ? '本局失败' : '本局结束');
  }

  // v15 D5：暂停面板——冻结的战场叠暗 + 中央「已暂停」+ 继续/重开/返回主页
  function renderPaused(ctx, G, t) {
    renderBattle(ctx, G, t, true);   // 背景用冻结的战场（HUD 内暂停按钮在 PAUSED 下不绘制）

    ctx.save();
    ctx.fillStyle = 'rgba(6,10,22,0.72)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // 标题
    ctx.save();
    var bob = Math.sin(t * 0.05) * 3;
    var cx = W / 2;
    ctx.font = '900 58px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255,204,77,0.55)'; ctx.shadowBlur = 26;
    ctx.fillStyle = GOLD;
    ctx.fillText('已暂停', cx, 250 + bob);
    ctx.restore();
    centeredText(ctx, '喝口水，随时回来', cx, 306, 'bold 20px ' + FONT, 'rgba(245,236,215,0.78)');

    var r = uiRect('pauseResume');
    if (r) drawButton(ctx, r, '继续对战', 'teal', 30, null);
    r = uiRect('pauseRestart');
    if (r) drawButton(ctx, r, '重新开始本场', 'gold', 28, 'refresh');
    r = uiRect('pauseMenu');
    if (r) drawButton(ctx, r, '返回主页', 'dark', 28, 'home');

    centeredText(ctx, '对局已冻结 · 计时与对手均暂停', cx, 662, 'bold 15px ' + FONT, 'rgba(245,236,215,0.55)');
  }

  function renderRoundOver(ctx, G, t) {
    renderBattle(ctx, G, t, true);

    ctx.fillStyle = 'rgba(6,10,22,0.64)';
    ctx.fillRect(-30, -30, W + 60, H + 60);
    ctx.fillStyle = vignette(ctx);
    ctx.fillRect(-30, -30, W + 60, H + 60);

    var rw = finite(G.roundWinner, -1);
    var isPVP = G.mode === GM.PVP;
    var good = isPVP ? rw >= 0 : rw === 0;
    var tagCol = good ? GOLD : '#9fb3d1';
    var ch0 = charOf(G, 0), ch1 = charOf(G, 1);
    var v0 = playerView(G, 0, ch0), v1 = playerView(G, 1, ch1);

    drawRays(ctx, W / 2, 340, t, tagCol, good ? 0.055 : 0.035, 14, 620, good ? 0.005 : 0.002);

    // 面板
    var PX = 337, PY = 190, PW = 660, PH = 456;
    ctx.save();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = 'rgba(11,17,33,0.93)';
    roundRectPath(ctx, PX, PY, PW, PH, 28); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba(tagCol, 0.55);
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, PX, PY, PW, PH, 28); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    roundRectPath(ctx, PX + 6, PY + 6, PW - 12, PH - 12, 22); ctx.stroke();
    // 顶部装饰角线
    ctx.strokeStyle = rgba(tagCol, 0.65);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 120, PY + 22); ctx.lineTo(W / 2 - 52, PY + 22);
    ctx.moveTo(W / 2 + 52, PY + 22); ctx.lineTo(W / 2 + 120, PY + 22);
    ctx.stroke();
    drawStar4(ctx, W / 2, PY + 22, 7, tagCol, 0.9, 0);
    ctx.restore();

    var ri = clamp(Math.floor(finite(G.roundIndex, 0)), 0, 2);
    centeredText(ctx, 'ROUND ' + (ri + 1) + ' · 小局结算', W / 2, PY + 48, 'bold 17px ' + FONT, 'rgba(245,236,215,0.72)');

    // 标题
    var title = roundOverText(G);
    var tf = fitFont(ctx, title, 62, 580, '900');
    ctx.save();
    ctx.font = tf;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(4,8,18,0.6)';
    ctx.strokeStyle = 'rgba(4,8,18,0.6)';
    ctx.lineWidth = 16;
    ctx.strokeText(title, W / 2, 292 + 6);
    ctx.fillText(title, W / 2, 292 + 6);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 13;
    ctx.strokeText(title, W / 2, 292);
    ctx.fillStyle = textGrad(ctx, good ? 'roGold' : 'roSilver', 256, 328, !good);
    ctx.fillText(title, W / 2, 292);
    ctx.restore();

    centeredText(ctx, '三局两胜 · 先取两胜者夺魁', W / 2, 334, 'bold 16px ' + FONT, 'rgba(245,236,215,0.66)');

    // 比分卡
    var SX = 407, SY = 356, SW = 520, SH = 118;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    roundRectPath(ctx, SX, SY, SW, SH, 20); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 双方名称
    ctx.save();
    ctx.font = 'bold 17px ' + FONT;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = v0.color;
    ctx.fillText('玩家1', SX + 26, SY + 28);
    ctx.textAlign = 'right';
    ctx.fillStyle = v1.color;
    var nm2 = roleName(G, 1);
    ctx.font = fitFont(ctx, nm2, 17, 190, 'bold');
    ctx.fillText(shortName(nm2, 12), SX + SW - 26, SY + 28);
    ctx.restore();

    // 当前小局比分
    var sc = G.matchScore || [0, 0];
    var s0 = finite(sc[0], 0), s1 = finite(sc[1], 0);
    var sxm = W / 2, sy = SY + 58;
    drawScoreDot(ctx, sxm - 181, sy, 11, s0 >= 1, v0.color);
    drawScoreDot(ctx, sxm - 207, sy, 11, s0 >= 2, v0.color);
    drawScoreDot(ctx, sxm + 181, sy, 11, s1 >= 1, v1.color);
    drawScoreDot(ctx, sxm + 207, sy, 11, s1 >= 2, v1.color);
    outlinedText(ctx, s0 + ' : ' + s1, sxm, sy - 2, '900 40px ' + FONT, PAPER, INK, 7);
    centeredText(ctx, 'BO3 · 先到 2 胜', sxm, SY + 96, 'bold 13px ' + FONT, 'rgba(245,236,215,0.5)');
    // v14 局末评级徽章：双方各自的 S/A/B/C（按命中率/爆头/造成伤害）
    var g0 = (G.players && G.players[0] && G.players[0].grade) || '-';
    var g1 = (G.players && G.players[1] && G.players[1].grade) || '-';
    function gradeBadge(gx, gy, grade, col) {
      var gc = grade === 'S' ? GOLD : (grade === 'A' ? '#7fe3a0' : (grade === 'B' ? '#7fd4ff' : '#9fb3d1'));
      ctx.save();
      ctx.fillStyle = 'rgba(8,13,26,0.82)';
      roundRectPath(ctx, gx - 30, gy - 20, 60, 40, 12); ctx.fill();
      ctx.strokeStyle = rgba(gc, 0.9); ctx.lineWidth = 2.4; ctx.stroke();
      centeredText(ctx, '评级', gx, gy - 9, 'bold 10px ' + FONT, 'rgba(245,236,215,0.6)');
      centeredText(ctx, grade, gx, gy + 8, '900 22px ' + FONT, gc);
      ctx.restore();
    }
    gradeBadge(SX + 54, SY + 74, g0, v0.color);
    gradeBadge(SX + SW - 54, SY + 74, g1, v1.color);
    ctx.restore();

    // 倒计时提示 + 进度条
    var total = finiteNum(C.ROUND_OVER_TIME, 110);
    var timer = finite(G.roundOverTimer, 0);
    var ratio = clamp(total > 0 ? timer / total : 0, 0, 1);
    var secs = Math.max(0, timer / 60);
    centeredText(ctx, '高台即将重排 · 换台时可直接投掷（零帧起手） · 倒计时 ' + secs.toFixed(1) + 's', W / 2, 494, 'bold 16px ' + FONT, 'rgba(245,236,215,0.86)');
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRectPath(ctx, 487, 508, 360, 8, 4); ctx.fill();
    ctx.fillStyle = rgba(GOLD, 0.9);
    roundRectPath(ctx, 487, 508, Math.max(6, 360 * ratio), 8, 4); ctx.fill();
    ctx.restore();

    // 下一局按钮
    drawButton(ctx, uiRect('roundContinue'), '下一局', 'gold', 32, 'lift');
    centeredText(ctx, '点击任意位置也可继续', W / 2, 630, 'bold 13px ' + FONT, 'rgba(245,236,215,0.55)');
  }

  function renderGameOver(ctx, G, t) {
    renderBattle(ctx, G, t, false);

    var winner = finite(G.winner, -1);
    var mode = G.mode || GM.AI;
    var isPVP = mode === GM.PVP;
    var isOnline = mode === GM.ONLINE;
    var playerWon = winner === 0;
    var win = isPVP ? winner >= 0 : playerWon;
    var title;
    if (winner < 0) title = '对决结束';
    else if (isPVP) title = winner === 0 ? '玩家1获胜' : '玩家2获胜';
    else if (playerWon) title = '你赢了！';
    else title = isOnline ? '对手获胜' : '电脑获胜';
    var tagCol = win ? GOLD : '#9fb3d1';

    ctx.fillStyle = 'rgba(6,10,22,0.76)';
    ctx.fillRect(-30, -30, W + 60, H + 60);
    ctx.fillStyle = vignette(ctx);
    ctx.fillRect(-30, -30, W + 60, H + 60);
    drawRays(ctx, W / 2, 320, t, win ? GOLD : '#9fb3d1', win ? 0.06 : 0.03, 14, 780, win ? 0.006 : 0.002);

    // 主面板
    var PX = 307, PY = 64, PW = 720, PH = 600;
    ctx.save();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.58)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = 'rgba(10,16,31,0.92)';
    roundRectPath(ctx, PX, PY, PW, PH, 30); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = rgba(tagCol, 0.52);
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    roundRectPath(ctx, PX, PY, PW, PH, 30); ctx.stroke();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    roundRectPath(ctx, PX + 6, PY + 6, PW - 12, PH - 12, 24); ctx.stroke();
    ctx.restore();

    // 顶部英文标签
    centeredText(ctx, win ? 'V I C T O R Y' : 'D E F E A T', W / 2, 100, '900 21px ' + FONT, tagCol);
    ctx.save();
    ctx.strokeStyle = rgba(tagCol, 0.5);
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 190, 100); ctx.lineTo(W / 2 - 128, 100);
    ctx.moveTo(W / 2 + 128, 100); ctx.lineTo(W / 2 + 190, 100);
    ctx.stroke();
    ctx.restore();

    // 胜负大字
    var tf = fitFont(ctx, title, 68, 640, '900');
    ctx.save();
    ctx.font = tf;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(4,8,18,0.6)';
    ctx.strokeStyle = 'rgba(4,8,18,0.6)';
    ctx.lineWidth = 18;
    ctx.strokeText(title, W / 2, 158 + 7);
    ctx.fillText(title, W / 2, 158 + 7);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 14;
    ctx.strokeText(title, W / 2, 158);
    ctx.fillStyle = textGrad(ctx, win ? 'goGold' : 'goSilver', 122, 196, !win);
    ctx.fillText(title, W / 2, 158);
    ctx.restore();

    // 最终比分胶囊
    var sc = G.matchScore || [0, 0];
    var s0 = finite(sc[0], 0), s1 = finite(sc[1], 0);
    var wIdx = winner === 1 ? 1 : 0;
    var wChar = charOf(G, wIdx);
    var wCol = (wChar && wChar.color) || (wIdx === 0 ? (P.p1 || CYAN) : (P.p2 || ORANGE));
    var ch0 = charOf(G, 0), ch1 = charOf(G, 1);
    var v0 = playerView(G, 0, ch0), v1 = playerView(G, 1, ch1);

    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    roundRectPath(ctx, W / 2 - 120, 196, 240, 38, 19); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    drawScoreDot(ctx, W / 2 - 96, 215, 8, s0 >= 1, v0.color);
    drawScoreDot(ctx, W / 2 + 96, 215, 8, s1 >= 1, v1.color);
    centeredText(ctx, s0 + ' : ' + s1, W / 2, 215, '900 25px ' + FONT, PAPER);
    ctx.restore();
    centeredText(ctx, '最终比分', W / 2 - 156, 216, 'bold 13px ' + FONT, 'rgba(245,236,215,0.6)');

    // 胜者展示（左）
    var S = sceneOf(G);
    var podX = 462, podTop = 452;
    // 柔光
    ctx.save();
    ctx.fillStyle = rgba(win ? GOLD : '#7f95b5', 0.13);
    ctx.beginPath(); ctx.arc(podX, podTop - 60, 118, 0, 6.2832); ctx.fill();
    ctx.restore();
    drawPodium(ctx, podX, podTop, 150, 36, win ? GOLD : '#7f95b5', S, t);
    var sc2 = 0.95;
    var footY = podTop - (win ? Math.abs(Math.sin(t * 0.07)) * 8 : 0);
    drawFighter(ctx, podX, footY, 1, wChar, wCol, { scale: sc2, t: t, turn: false });
    if (win) {
      var crownY = footY - 150 * sc2 - 36 + Math.sin(t * 0.08) * 5;
      iconCrown(ctx, podX, crownY, 58, 38, GOLD);
    }

    // 右侧：胜者名 + 奖励面板
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = fitFont(ctx, (wChar.name || '') + ' · ' + (wChar.title || ''), 20, 340, 'bold');
    ctx.fillStyle = wCol;
    ctx.fillText((wChar.name || '') + ' · ' + (wChar.title || ''), 800, 251);
    ctx.restore();

    var RX = 614, RY = 268, RW = 372, RH = 166;
    ctx.save();
    ctx.fillStyle = 'rgba(11,17,33,0.86)';
    roundRectPath(ctx, RX, RY, RW, RH, 22); ctx.fill();
    ctx.strokeStyle = rgba(GOLD, 0.45);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(ctx, RX + 5, RY + 5, RW - 10, RH - 10, 18); ctx.stroke();

    var streak = Math.max(0, Math.floor(finite(G.winStreak, 0)));
    var reward = 0;
    if (playerWon) {
      var base = finiteNum(C.COIN_WIN, 100);
      var bonus = finiteNum(C.COIN_STREAK_BONUS, 20);
      reward = base + Math.max(0, streak - 1) * bonus;
    }

    // 第一行：金币
    var r1y = RY + 48;
    iconCoin(ctx, RX + 44, r1y, 19, t);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PAPER;
    ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('金币奖励', RX + 78, r1y + 1);
    ctx.textAlign = 'right';
    ctx.font = '900 32px ' + FONT;
    ctx.fillStyle = reward > 0 ? GOLD : 'rgba(245,236,215,0.4)';
    ctx.fillText((reward > 0 ? '+' : '') + reward, RX + RW - 26, r1y + 1);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(RX + 28, RY + 86); ctx.lineTo(RX + RW - 28, RY + 86); ctx.stroke();

    // 第二行：连胜
    var r2y = RY + 122;
    iconFlame(ctx, RX + 44, r2y, 18, t);
    ctx.textAlign = 'left';
    ctx.fillStyle = PAPER;
    ctx.font = 'bold 22px ' + FONT;
    ctx.fillText('当前连胜', RX + 78, r2y + 1);
    ctx.textAlign = 'right';
    if (isPVP) {
      ctx.font = 'bold 20px ' + FONT;
      ctx.fillStyle = 'rgba(245,236,215,0.72)';
      ctx.fillText('友谊第一', RX + RW - 26, r2y + 1);
    } else if (playerWon) {
      ctx.font = '900 30px ' + FONT;
      ctx.fillStyle = GOLD;
      ctx.fillText(streak + ' 连胜', RX + RW - 26, r2y + 1);
    } else {
      ctx.font = 'bold 23px ' + FONT;
      ctx.fillStyle = '#ff9a8a';
      ctx.fillText('连胜中断', RX + RW - 26, r2y + 1);
    }
    ctx.restore();

    centeredText(ctx, win ? '三局两胜 · 恭喜夺魁！' : '调整阵容，再战一局！', 800, 458, 'bold 15px ' + FONT, 'rgba(245,236,215,0.68)');

    // 彩带庆祝
    if (win) drawConfetti(ctx, t, 0.9);

    // 按钮
    drawButton(ctx, uiRect('again'), '再来一局', 'gold', 32, 'refresh');
    drawButton(ctx, uiRect('menu'), '返回主页', 'dark', 32, 'home');

    // 页脚
    centeredText(ctx, win ? 'SPEAR DUEL · 三局两胜 · 制霸擂台' : 'SPEAR DUEL · 三局两胜 · 卷土重来', W / 2, 634, 'bold 15px ' + FONT, 'rgba(245,236,215,0.5)');

    // v18：段位变化与整场新解锁成就
    if (G.rankResult) {
      var rr = G.rankResult;
      var rtxt = rr.tierAfter.name + ' · ' + rr.rating + ' 战力 (' + (rr.delta >= 0 ? '+' : '') + rr.delta + ')';
      centeredText(ctx, rtxt, 800, 486, 'bold 16px ' + FONT, rr.delta >= 0 ? GOLD : '#ff9a8a');
      if (rr.unlocked && rr.unlocked.length) {
        var unames = [];
        for (var ui = 0; ui < rr.unlocked.length; ui++) unames.push('「' + (P ? P.achName(rr.unlocked[ui]) : rr.unlocked[ui]) + '」');
        centeredText(ctx, '解锁成就 ' + unames.join(' '), 800, 510, 'bold 14px ' + FONT, CYAN);
      }
    }
  }

  /* ==================== v18：神射手之路（段位 / 成就 / 试炼 / 每日挑战） ==================== */
  function v18Panel(ctx, x, y, w, h, borderCol, rad) {
    var r = rad || 22;
    ctx.save();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 7;
    ctx.fillStyle = 'rgba(8,13,26,0.78)';
    roundRectPath(ctx, x, y, w, h, r); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = borderCol || rgba(GOLD, 0.4);
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, x, y, w, h, r); ctx.stroke();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(255,255,255,0.11)';
    roundRectPath(ctx, x + 5, y + 5, w - 10, h - 10, Math.max(6, r - 5)); ctx.stroke();
    ctx.restore();
  }

  function v18Stars(ctx, cx, cy, got, total, size) {
    var n = total || 3, s = size || 11;
    var sx = cx - (n - 1) * s * 1.3 / 2;
    for (var i = 0; i < n; i++) {
      drawStar4(ctx, sx + i * s * 1.3, cy, s, i < got ? GOLD : 'rgba(245,236,215,0.18)', i < got ? 0.95 : 0.6, 0);
    }
  }

  function renderProfile(ctx, G, t) {
    drawBackdrop(ctx, 0, t, { moonX: 1188, moonY: 132, moonR: 50, lanterns: false });
    ctx.fillStyle = 'rgba(6,10,22,0.62)';
    ctx.fillRect(-30, -30, W + 60, H + 60);
    centeredText(ctx, '战绩档案 · 神射手之路', W / 2, 30, '900 24px ' + FONT, GOLD);

    var p = P ? P.load() : { rating: 0, matches: 0, wins: 0, shots: 0, hits: 0, headshots: 0, bestStreak: 0, coins: 0, achievements: {}, trials: {}, heroWins: {} };
    var tp = P ? P.tierProgress(p.rating) : { tier: { name: '青铜', color: GOLD }, next: null, pct: 0, rating: 0 };
    var tier = tp.tier;

    // 左面板：段位 + 战绩统计
    v18Panel(ctx, 36, 54, 592, 568, rgba(GOLD, 0.42));
    // 段位徽章圆
    ctx.save();
    var bcx = 148, bcy = 164, br = 62;
    var bg = ctx.createRadialGradient(bcx - 12, bcy - 16, 8, bcx, bcy, br);
    bg.addColorStop(0, 'rgba(255,255,255,0.22)');
    bg.addColorStop(1, tier.color);
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(bcx, bcy, br, 0, 6.2832); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.arc(bcx, bcy, br - 7, 0, 6.2832); ctx.stroke();
    iconCrown(ctx, bcx, bcy - 4, 56, 38, INK);
    ctx.restore();
    centeredText(ctx, tier.name + ' 段位', 320, 132, '900 32px ' + FONT, tier.color);
    centeredText(ctx, '战力 ' + p.rating, 320, 176, '900 24px ' + FONT, PAPER);
    // 进度条
    var px = 250, py = 214, pw = 340, ph = 16;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRectPath(ctx, px, py, pw, ph, 8); ctx.fill();
    ctx.fillStyle = tier.color;
    roundRectPath(ctx, px, py, Math.max(6, pw * tp.pct), ph, 8); ctx.fill();
    centeredText(ctx, tp.next ? ('距 ' + tp.next.name + ' 还差 ' + Math.max(0, tp.next.min - p.rating) + ' 战力') : '已达最高段位', 320, 248, 'bold 13px ' + FONT, 'rgba(245,236,215,0.62)');

    // 四格战绩
    var winRate = p.matches ? Math.round(p.wins / p.matches * 100) : 0;
    var accRate = p.shots ? Math.round(p.hits / p.shots * 100) : 0;
    var hsRate = p.hits ? Math.round(p.headshots / p.hits * 100) : 0;
    var stats = [
      ['总场次', String(p.matches)], ['胜率', winRate + '%'],
      ['命中率', accRate + '%'], ['爆头率', hsRate + '%']
    ];
    for (var si = 0; si < 4; si++) {
      var sc = si % 2, sr = Math.floor(si / 2);
      var sx = 62 + sc * 272, sy = 284 + sr * 76;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRectPath(ctx, sx, sy, 256, 62, 14); ctx.fill();
      centeredText(ctx, stats[si][0], sx + 70, sy + 32, 'bold 15px ' + FONT, 'rgba(245,236,215,0.64)');
      centeredText(ctx, stats[si][1], sx + 192, sy + 32, '900 26px ' + FONT, si % 2 === 0 ? GOLD : CYAN);
    }
    // 最高连胜 + 试炼星数 + 金币
    var chips = [
      '最高连胜 ' + p.bestStreak,
      '试炼 ★ ' + (P ? P.totalStars(p) : 0) + '/' + ((P ? P.TRIALS.length : 8) * 3),
      '金币 ' + p.coins
    ];
    for (var ci = 0; ci < 3; ci++) {
      var cx2 = 62 + ci * 184;
      ctx.fillStyle = 'rgba(8,13,26,0.7)';
      roundRectPath(ctx, cx2, 456, 174, 42, 21); ctx.fill();
      ctx.strokeStyle = rgba(GOLD, 0.35); ctx.lineWidth = 1.6; ctx.stroke();
      centeredText(ctx, chips[ci], cx2 + 87, 478, 'bold 15px ' + FONT, PAPER);
    }
    // v19：武器图鉴 · 英雄熟练度（纯荣誉，不改平衡）
    centeredText(ctx, '武器图鉴 · 熟练度（纯荣誉，不影响对战数值）', 332, 520, 'bold 14px ' + FONT, GOLD);
    var chArr = window.CHARACTERS || [];
    var chCols = ['#5ad1e6', '#ffd35c', '#8fe07a', '#ff936b'];
    for (var mi = 0; mi < 4 && mi < chArr.length; mi++) {
      var m = P ? P.masteryOf(p, chArr[mi].id) : { lv: 1, name: '新锐', pct: 0, wins: 0 };
      var my = 540 + mi * 20;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px ' + FONT;
      ctx.fillStyle = chCols[mi] || PAPER;
      ctx.fillText(chArr[mi].name.replace('·', ' '), 62, my);
      ctx.fillStyle = 'rgba(245,236,215,0.72)';
      ctx.fillText('Lv.' + m.lv + ' ' + m.name, 176, my);
      var mx = 300, mw = 250, mh = 7;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      roundRectPath(ctx, mx, my - mh / 2, mw, mh, 4); ctx.fill();
      if (m.pct > 0.01) {
        ctx.fillStyle = chCols[mi] || GOLD;
        roundRectPath(ctx, mx, my - mh / 2, Math.max(4, mw * m.pct), mh, 4); ctx.fill();
      }
      ctx.fillStyle = 'rgba(245,236,215,0.48)';
      ctx.font = '11px ' + FONT;
      ctx.fillText(m.wins + ' 胜', 562, my);
    }

    // 右上：成就墙 12 项
    v18Panel(ctx, 650, 54, 648, 392, rgba(GOLD, 0.32));
    centeredText(ctx, '成就墙 · ' + Object.keys(p.achievements || {}).length + ' / ' + (P ? P.ACHIEVEMENTS.length : 12), 974, 84, '900 21px ' + FONT, GOLD);
    var AC = P ? P.ACHIEVEMENTS : [];
    for (var ai = 0; ai < AC.length; ai++) {
      var a = AC[ai];
      var ac = ai % 3, ar = Math.floor(ai / 3);
      var ax = 666 + ac * 208, ay = 106 + ar * 82;
      var got = !!(p.achievements && p.achievements[a.id]);
      ctx.fillStyle = got ? 'rgba(255,204,77,0.16)' : 'rgba(255,255,255,0.04)';
      roundRectPath(ctx, ax, ay, 198, 72, 14); ctx.fill();
      ctx.strokeStyle = got ? rgba(GOLD, 0.75) : 'rgba(255,255,255,0.12)';
      ctx.lineWidth = got ? 2 : 1.2; ctx.stroke();
      if (a.icon === 'crown') iconCrown(ctx, ax + 28, ay + 34, 26, 18, got ? GOLD : 'rgba(245,236,215,0.28)');
      else if (a.icon === 'target') iconTarget(ctx, ax + 28, ay + 36, got ? 13 : 11);
      else drawStar4(ctx, ax + 28, ay + 36, got ? 13 : 10, got ? GOLD : 'rgba(245,236,215,0.28)', 0.9, 0);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = got ? GOLD : 'rgba(245,236,215,0.55)';
      ctx.font = 'bold 16px ' + FONT;
      ctx.fillText(a.name, ax + 52, ay + 26);
      ctx.fillStyle = got ? 'rgba(245,236,215,0.78)' : 'rgba(245,236,215,0.4)';
      ctx.font = '12px ' + FONT;
      ctx.fillText(a.desc, ax + 52, ay + 50);
    }

    // 右下：每日挑战
    v18Panel(ctx, 650, 460, 648, 162, rgba(CYAN, 0.4));
    var ds = P ? P.dailyState(p) : { date: '', cfg: DAILY_FALLBACK, done: false };
    centeredText(ctx, '每日挑战 · ' + ds.date, 974, 488, '900 19px ' + FONT, CYAN);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = PAPER; ctx.font = 'bold 17px ' + FONT;
    ctx.fillText(ds.cfg.title, 676, 528);
    ctx.fillStyle = 'rgba(245,236,215,0.7)'; ctx.font = '13px ' + FONT;
    ctx.fillText(ds.cfg.desc, 676, 558);
    ctx.fillStyle = ds.done ? CYAN : GOLD;
    ctx.font = 'bold 13px ' + FONT;
    ctx.fillText(ds.done ? '今日已完成 · 可继续自由挑战' : '首次获胜额外 +60 战力', 676, 588);
    drawButton(ctx, uiRect('dailyBtn'), ds.done ? '再玩一次' : '开始挑战', 'teal', 22, 'target');
    drawButton(ctx, uiRect('profileBack'), '返回主页', 'dark', 24, 'home');
  }

  var DAILY_FALLBACK = { title: '疾风对决', desc: '强风 · 随机高台 · 稳健对手' };

  function renderTrials(ctx, G, t) {
    drawBackdrop(ctx, 0, t, { moonX: 1188, moonY: 132, moonR: 50, lanterns: false });
    ctx.fillStyle = 'rgba(6,10,22,0.62)';
    ctx.fillRect(-30, -30, W + 60, H + 60);

    var p = P ? P.load() : { rating: 0, matches: 0, wins: 0, shots: 0, hits: 0, headshots: 0, bestStreak: 0, coins: 0, achievements: {}, trials: {}, heroWins: {} };
    var list = P ? P.TRIALS : [];
    var sel = clamp(Math.floor(finite(G.trialIdx, 0)), 0, list.length - 1);
    var cur = list[sel] || list[0];
    var stars = P ? P.totalStars(p) : 0;

    centeredText(ctx, '神射手试炼 · ' + list.length + ' 关挑战', W / 2, 32, '900 25px ' + FONT, GOLD);
    centeredText(ctx, '★ ' + stars + ' / ' + (list.length * 3) + ' · 用真实抛物线物理标定，无强制顺序', W / 2, 66, 'bold 14px ' + FONT, 'rgba(245,236,215,0.66)');

    // 左侧说明面板
    v18Panel(ctx, 36, 210, 340, 378, rgba(GOLD, 0.32));
    // v19：每日挑战入口已移至面板下方独立按钮（trialDaily）
    centeredText(ctx, '试炼规则', 206, 250, '900 22px ' + FONT, GOLD);
    var rules = [
      '对手为静态靶，不会还击',
      '在限定投数内达成目标即通关',
      '命中任意部位 / 爆头两类目标',
      '风力与高台差逐关升级',
      '落点预测全程可用，公平可控',
      '按剩余投数评定 1~3 星',
      '首通给金币与战力，可重复刷星'
    ];
    for (var ri = 0; ri < rules.length; ri++) {
      drawStar4(ctx, 66, 296 + ri * 38, 5, CYAN, 0.8, 0);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(245,236,215,0.82)';
      ctx.font = '14px ' + FONT;
      ctx.fillText(rules[ri], 82, 296 + ri * 38);
    }

    // v19：12 关卡片（4 x 3）
    var bx = uiNum('trialCardBaseX'), sx = uiNum('trialCardStepX');
    var cy = uiNum('trialCardY'), cw = uiNum('trialCardW');
    var chh = uiNum('trialCardH'), gy = uiNum('trialCardGapY');
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var col = i % 4, row = Math.floor(i / 4);
      var x = bx + col * sx, y = cy + row * (chh + gy);
      var got = Number(p.trials[String(c.id)]) || 0;
      var active = i === sel;
      ctx.save();
      ctx.fillStyle = active ? 'rgba(255,204,77,0.18)' : 'rgba(8,13,26,0.72)';
      roundRectPath(ctx, x, y, cw, chh, 16); ctx.fill();
      ctx.strokeStyle = active ? GOLD : (got > 0 ? rgba(CYAN, 0.6) : 'rgba(255,255,255,0.18)');
      ctx.lineWidth = active ? 3 : 1.8; ctx.stroke();
      centeredText(ctx, 'STAGE ' + c.id, x + cw / 2, y + 17, 'bold 11px ' + FONT, active ? GOLD : 'rgba(245,236,215,0.55)');
      centeredText(ctx, c.name, x + cw / 2, y + 39, '900 16px ' + FONT, got > 0 ? CYAN : PAPER);
      centeredText(ctx, c.goal === 'head' ? '爆头 ×' + c.goalCount : '命中 ×' + c.goalCount, x + cw / 2, y + 62, 'bold 13px ' + FONT, GOLD);
      centeredText(ctx, c.shotLimit + ' 投机会', x + cw / 2, y + 80, 'bold 12px ' + FONT, 'rgba(245,236,215,0.7)');
      var hd = c.heightDiff > 0 ? ('高' + c.heightDiff) : (c.heightDiff < 0 ? ('低' + (-c.heightDiff)) : '同高');
      centeredText(ctx, '风' + (c.wind > 0 ? '+' : '') + c.wind.toFixed(1) + ' · ' + hd, x + cw / 2, y + 98, 'bold 11px ' + FONT, 'rgba(245,236,215,0.6)');
      v18Stars(ctx, x + cw / 2, y + 116, got, 3, 7);
      ctx.restore();
    }

    // 右侧选中详情
    v18Panel(ctx, 990, 210, 308, 326, rgba(GOLD, 0.45));
    if (cur) {
      centeredText(ctx, '第 ' + cur.id + ' 关', 1144, 246, 'bold 14px ' + FONT, 'rgba(245,236,215,0.6)');
      centeredText(ctx, cur.name, 1144, 284, '900 28px ' + FONT, GOLD);
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      roundRectPath(ctx, 1010, 312, 268, 52, 12); ctx.fill();
      centeredText(ctx, cur.desc, 1144, 338, 'bold 14px ' + FONT, PAPER);
      centeredText(ctx, '目标：' + (cur.goal === 'head' ? '爆头 ' : '命中 ') + cur.goalCount + ' 次 / ' + cur.shotLimit + ' 投', 1144, 392, 'bold 15px ' + FONT, CYAN);
      var dlines = wrapText(ctx, cur.tip || '', 260);
      for (var di = 0; di < Math.min(2, dlines.length); di++) {
        centeredText(ctx, dlines[di], 1144, 434 + di * 22, '13px ' + FONT, 'rgba(245,236,215,0.72)');
      }
      var best = Number(p.trials[String(cur.id)]) || 0;
      centeredText(ctx, best > 0 ? '最佳成绩：' + best + ' 星' : '尚未通关', 1144, 500, 'bold 15px ' + FONT, best > 0 ? GOLD : 'rgba(245,236,215,0.5)');
    }
    drawButton(ctx, uiRect('trialStart'), '开始试炼', 'gold', 24, 'target');
    drawButton(ctx, uiRect('trialBack'), '返回主页', 'dark', 24, 'home');
    drawButton(ctx, uiRect('trialDaily'), '今日挑战 · ' + (P ? P.dailyState(p).cfg.title : '每日挑战'), 'teal', 18, 'star');
  }

  function renderTrialResult(ctx, G, t) {
    renderBattle(ctx, G, t, false);
    var tr = G.trialResult || { passed: false, stars: 0, trial: {}, reward: null };
    var passed = !!tr.passed;
    var col = passed ? GOLD : '#9fb3d1';

    ctx.fillStyle = 'rgba(6,10,22,0.78)';
    ctx.fillRect(-30, -30, W + 60, H + 60);
    drawRays(ctx, W / 2, 320, t, col, passed ? 0.06 : 0.03, 14, 780, 0.004);
    v18Panel(ctx, 307, 64, 720, 600, rgba(col, 0.55), 30);

    centeredText(ctx, passed ? 'T R I A L   C L E A R' : 'T R I A L   F A I L', W / 2, 104, '900 19px ' + FONT, col);
    var title = passed ? '试炼通过！' : '未达成目标';
    outlinedText(ctx, title, W / 2, 174, '900 58px ' + FONT, col, INK, 10);
    centeredText(ctx, '第 ' + (tr.trial.id || '') + ' 关 · ' + (tr.trial.name || ''), W / 2, 232, 'bold 20px ' + FONT, PAPER);

    if (passed) {
      v18Stars(ctx, W / 2, 296, tr.stars, 3, 20);
      var rw = tr.reward || {};
      var info = '金币 +' + (rw.rewardCoins || 0) + '   ·   战力 +' + (rw.rewardRating || 0);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRectPath(ctx, 417, 332, 500, 52, 14); ctx.fill();
      centeredText(ctx, info, W / 2, 358, 'bold 20px ' + FONT, GOLD);
      if (rw.unlocked && rw.unlocked.length) {
        var ns = [];
        for (var ui = 0; ui < rw.unlocked.length; ui++) ns.push('「' + (P ? P.achName(rw.unlocked[ui]) : rw.unlocked[ui]) + '」');
        centeredText(ctx, '解锁成就 ' + ns.join(' '), W / 2, 412, 'bold 16px ' + FONT, CYAN);
      }
      centeredText(ctx, (tr.trial.tip || ''), W / 2, 458, 'bold 14px ' + FONT, 'rgba(245,236,215,0.66)');
      if (passed) drawConfetti(ctx, t, 0.8);
    } else {
      centeredText(ctx, '投数已用尽，再试一次吧', W / 2, 320, 'bold 19px ' + FONT, 'rgba(245,236,215,0.72)');
      centeredText(ctx, tr.trial.tip || '', W / 2, 372, 'bold 15px ' + FONT, 'rgba(245,236,215,0.58)');
    }

    var hasNext = passed && P && G.trialIdx + 1 < P.TRIALS.length;
    drawButton(ctx, uiRect(hasNext ? 'trialNext' : 'trialRetry'), hasNext ? '下一关' : '再试一次', 'gold', 30, 'refresh');
    drawButton(ctx, uiRect('trialMenu'), '返回试炼', 'dark', 30, 'home');
  }

  // ---------- 唯一入口 ----------
  window.Renderer = {
    render: function (ctx, G) {
      if (!ctx || !G) return;
      frameTick++;
      var t = timeOf(G);
      ctx.save();
      ctx.fillStyle = '#0a1020';
      ctx.fillRect(0, 0, W, H);
      var sh = finite(G.shake, 0);
      if (sh > 0.2) {
        ctx.translate((Math.random() - 0.5) * sh * 2, (Math.random() - 0.5) * sh * 2);
      }
      switch (G.state) {
        case GS.MENU: renderMenu(ctx, G, t); break;
        case GS.MATCHING: renderMatching(ctx, G, t); break;
        case GS.PLAYING:
        case GS.ROUND_END: renderBattle(ctx, G, t, true); break;
        case GS.LIFTING: renderBattle(ctx, G, t, true); drawLiftOverlay(ctx, G, t); break;
        case GS.ROUND_OVER: renderRoundOver(ctx, G, t); break;
        case GS.PAUSED: renderPaused(ctx, G, t); break;
        case GS.GAME_OVER:
          if (G.challenge && G.challenge.kind === 'trial') renderTrialResult(ctx, G, t);
          else renderGameOver(ctx, G, t);
          break;
        case GS.PROFILE: renderProfile(ctx, G, t); break;
        case GS.TRIALS: renderTrials(ctx, G, t); break;
        default: renderMenu(ctx, G, t); break;
      }
      ctx.restore();
    }
  };
})();
