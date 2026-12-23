/**
 * 掷枪对决 (Spear Duel) — 成长与玩法扩展模块 v19（12 关试炼 / 武器图鉴）
 * 负责人：数值策划 / 主程序 (Game Designer & Lead Programmer)
 * 职责：段位与战力分、成就系统、战绩档案、神射手试炼关卡定义、每日挑战种子。
 *       纯数据与持久化层，不触碰对战物理；由 engine.js 调用、render.js 读取。
 * 依赖：window.GAME_CONFIG（可选）
 */
(function (global) {
  'use strict';

  var KEY = 'spearDuelProfileV18';

  // 6 段位：按战力分从高到低匹配
  var TIERS = [
    { id: 'bronze',   name: '青铜', min: 0,    color: '#d79a6a' },
    { id: 'silver',   name: '白银', min: 260,  color: '#d5e0ee' },
    { id: 'gold',     name: '黄金', min: 620,  color: '#ffd35c' },
    { id: 'platinum', name: '铂金', min: 1080, color: '#7fe6d2' },
    { id: 'diamond',  name: '钻石', min: 1650, color: '#8ac6ff' },
    { id: 'king',     name: '王者', min: 2350, color: '#ff8a6b' }
  ];

  // 12 成就
  var ACHIEVEMENTS = [
    { id: 'first_win',    name: '首战告捷', desc: '赢下第一场人机 / 匹配对决', icon: 'star' },
    { id: 'streak3',      name: '三连锋芒', desc: '达成 3 连胜', icon: 'flame' },
    { id: 'streak5',      name: '势不可挡', desc: '达成 5 连胜', icon: 'flame' },
    { id: 'headshot3',    name: '爆头专家', desc: '单局爆头 3 次', icon: 'target' },
    { id: 'grade_s',      name: '完美一局', desc: '单局评级达到 S', icon: 'star' },
    { id: 'flawless',     name: '零封对手', desc: '获胜且全场一血未失', icon: 'crown' },
    { id: 'sharpshooter', name: '神射手',   desc: '获胜且命中率 ≥ 70%', icon: 'target' },
    { id: 'comeback',     name: '绝地翻盘', desc: '先输一局后连扳两局获胜', icon: 'flame' },
    { id: 'all_heroes',   name: '全能侠客', desc: '用全部 4 位英雄各赢 1 场', icon: 'star' },
    { id: 'trial_first',  name: '试炼启程', desc: '通关第 1 关神射手试炼', icon: 'target' },
    { id: 'trial_all',    name: '试炼大师', desc: '通关全部 12 关神射手试炼', icon: 'crown' },
    { id: 'daily_win',    name: '今日达成', desc: '完成一次每日挑战', icon: 'star' }
  ];

  // 12 关神射手试炼（数值由 v18_trial_solver.js 真实引擎物理标定）
  // heightDiff: 对手台相对我方台的高度差（正=对手更高，负=对手更低，0=同高）
  // wind: 固定风力；goal: 'hit' | 'head'；goalCount: 目标次数；shotLimit: 限投数
  // charLock: -1 不限，否则锁定角色索引
  var TRIALS = [
    { id: 1, name: '初次试锋', desc: '同高无风 · 3 投内命中 1 次',
      heightDiff: 0, wind: 0, goal: 'hit', goalCount: 1, shotLimit: 3, charLock: -1,
      tip: '滑动瞄准，末端出现「命中」准心再松手' },
    { id: 2, name: '连中两元', desc: '同高无风 · 4 投内命中 2 次',
      heightDiff: 0, wind: 0, goal: 'hit', goalCount: 2, shotLimit: 4, charLock: -1,
      tip: '落点预测已就位，稳住节奏连续命中' },
    { id: 3, name: '一击封喉', desc: '同高无风 · 4 投内爆头 1 次',
      heightDiff: 0, wind: 0, goal: 'head', goalCount: 1, shotLimit: 4, charLock: -1,
      tip: '末端「爆头」准心亮起，即为精准头部落点' },
    { id: 4, name: '顺风借力', desc: '强顺风 · 4 投内命中 2 次',
      heightDiff: 0, wind: 2.8, goal: 'hit', goalCount: 2, shotLimit: 4, charLock: -1,
      tip: '顺风把标枪推得更远，力度收一点' },
    { id: 5, name: '逆风硬仗', desc: '强逆风 · 4 投内命中 2 次',
      heightDiff: 0, wind: -2.8, goal: 'hit', goalCount: 2, shotLimit: 4, charLock: -1,
      tip: '逆风需更大力度，落点预测已补偿风偏' },
    { id: 6, name: '仰攻高台', desc: '对手高 80 · 5 投内命中 2 次',
      heightDiff: 80, wind: 0.6, goal: 'hit', goalCount: 2, shotLimit: 5, charLock: -1,
      tip: '抬高仰角，注意抛物线最高点' },
    { id: 7, name: '疾风神射', desc: '强风 + 高低差 · 5 投内爆头 1 次',
      heightDiff: -70, wind: -2.6, goal: 'head', goalCount: 1, shotLimit: 5, charLock: -1,
      tip: '居高临下 + 逆风，看准「爆头」再出手' },
    { id: 8, name: '大师试炼', desc: '强逆风 + 高台 · 5 投内爆头 2 次',
      heightDiff: 95, wind: -3.2, goal: 'head', goalCount: 2, shotLimit: 5, charLock: -1,
      tip: '连续两次精准爆头，登顶试炼之巅' },
    { id: 9, name: '疾风连珠', desc: '强顺风 · 5 投内爆头 2 次',
      heightDiff: 0, wind: 3.2, goal: 'head', goalCount: 2, shotLimit: 5, charLock: -1,
      tip: '顺风推得远，两次爆头都要收住力度' },
    { id: 10, name: '悬崖仰射', desc: '对手高 110 · 6 投内爆头 1 次',
      heightDiff: 110, wind: 1.4, goal: 'head', goalCount: 1, shotLimit: 6, charLock: -1,
      tip: '极高仰角，看准「爆头」准心再松手' },
    { id: 11, name: '逆风双杀', desc: '强逆风 + 低台 · 6 投内爆头 2 次',
      heightDiff: -85, wind: -3.4, goal: 'head', goalCount: 2, shotLimit: 6, charLock: -1,
      tip: '居高临下叠加逆风，落点预测已补偿' },
    { id: 12, name: '宗师之巅', desc: '强逆风 + 高台 · 6 投内爆头 3 次',
      heightDiff: 110, wind: -3.6, goal: 'head', goalCount: 3, shotLimit: 6, charLock: -1,
      tip: '三连精准爆头，登顶神射手之巅' }
  ];

  // v19 英雄熟练度 / 武器图鉴（纯荣誉展示，不影响任何对战数值）
  var MASTERY_LEVELS = [
    { lv: 1, name: '新锐', min: 0 },
    { lv: 2, name: '熟手', min: 120 },
    { lv: 3, name: '精锐', min: 320 },
    { lv: 4, name: '宗师', min: 640 },
    { lv: 5, name: '传奇', min: 1100 }
  ];

  function masteryOf(p, heroId) {
    p = p || defaultProfile();
    var plays = Number((p.heroPlays && p.heroPlays[heroId]) || 0);
    var wins = Number((p.heroWins && p.heroWins[heroId]) || 0);
    var exp = plays * 20 + wins * 60;
    var cur = MASTERY_LEVELS[0], next = null;
    for (var i = 0; i < MASTERY_LEVELS.length; i++) {
      if (exp >= MASTERY_LEVELS[i].min) cur = MASTERY_LEVELS[i];
    }
    for (var j = 0; j < MASTERY_LEVELS.length; j++) {
      if (MASTERY_LEVELS[j].min > exp) { next = MASTERY_LEVELS[j]; break; }
    }
    var pct = next ? Math.max(0, Math.min(1, (exp - cur.min) / (next.min - cur.min))) : 1;
    return { lv: cur.lv, name: cur.name, exp: exp, plays: plays, wins: wins, next: next, pct: pct };
  }

  // 每日挑战规则池（由日期确定性抽取）
  var DAILY_POOL = [
    { id: 'gale',    title: '疾风对决', desc: '强风 · 随机高台 · 稳健对手', wind: 3.2,  sameHeight: false, aiStyle: 'steady', charLock: -1 },
    { id: 'duel',    title: '同高狙击', desc: '同高台 · 狙击手对手',         wind: 0.8,  sameHeight: true,  aiStyle: 'sniper', charLock: -1 },
    { id: 'rush',    title: '狂攻风暴', desc: '强逆风 · 狂攻型对手',         wind: -3.0, sameHeight: false, aiStyle: 'rush',   charLock: -1 },
    { id: 'ranger',  title: '游侠专精', desc: '锁定游侠 · 狙击手对手',       wind: 1.6,  sameHeight: false, aiStyle: 'sniper', charLock: 0 },
    { id: 'vertical',title: '高差战场', desc: '高低错落 · 稳健对手',         wind: 2.2,  sameHeight: false, aiStyle: 'steady', charLock: -1, minDiff: 70 },
    { id: 'calm',    title: '无风决斗', desc: '无风 · 狂攻型对手',           wind: 0,    sameHeight: true,  aiStyle: 'rush',   charLock: -1 }
  ];

  function defaultProfile() {
    return {
      rating: 0,
      matches: 0,
      wins: 0,
      shots: 0,
      hits: 0,
      headshots: 0,
      bestStreak: 0,
      heroWins: { ranger: 0, thor: 0, archer: 0, bomber: 0 },
      heroPlays: { ranger: 0, thor: 0, archer: 0, bomber: 0 },
      achievements: {},
      trials: {},
      daily: { date: '', done: false },
      coins: 0
    };
  }

  function load() {
    var d = defaultProfile();
    try {
      if (typeof global.localStorage === 'undefined') return d;
      var raw = global.localStorage.getItem(KEY);
      if (!raw) return d;
      var p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return d;
      var nums = ['rating', 'matches', 'wins', 'shots', 'hits', 'headshots', 'bestStreak', 'coins'];
      for (var i = 0; i < nums.length; i++) {
        var k = nums[i];
        var v = Number(p[k]);
        d[k] = isFinite(v) && v >= 0 ? Math.floor(v) : 0;
      }
      if (p.heroWins && typeof p.heroWins === 'object') {
        var hk = ['ranger', 'thor', 'archer', 'bomber'];
        for (var j = 0; j < hk.length; j++) {
          var hv = Number(p.heroWins[hk[j]]);
          d.heroWins[hk[j]] = isFinite(hv) && hv >= 0 ? Math.floor(hv) : 0;
        }
      }
      if (p.heroPlays && typeof p.heroPlays === 'object') {
        var hk2 = ['ranger', 'thor', 'archer', 'bomber'];
        for (var j2 = 0; j2 < hk2.length; j2++) {
          var hp = Number(p.heroPlays[hk2[j2]]);
          d.heroPlays[hk2[j2]] = isFinite(hp) && hp >= 0 ? Math.floor(hp) : 0;
        }
      }
      if (p.achievements && typeof p.achievements === 'object') d.achievements = p.achievements;
      if (p.trials && typeof p.trials === 'object') d.trials = p.trials;
      if (p.daily && typeof p.daily === 'object') {
        d.daily = { date: String(p.daily.date || ''), done: !!p.daily.done };
      }
    } catch (e) {}
    return d;
  }

  function save(p) {
    try {
      if (typeof global.localStorage === 'undefined') return;
      global.localStorage.setItem(KEY, JSON.stringify(p));
    } catch (e) {}
  }

  function tierOf(rating) {
    var r = Math.max(0, Number(rating) || 0);
    var out = TIERS[0];
    for (var i = 0; i < TIERS.length; i++) if (r >= TIERS[i].min) out = TIERS[i];
    return out;
  }

  function tierProgress(rating) {
    var r = Math.max(0, Number(rating) || 0);
    var cur = tierOf(r);
    var idx = TIERS.indexOf(cur);
    var next = idx + 1 < TIERS.length ? TIERS[idx + 1] : null;
    var pct;
    if (!next) pct = 1;
    else pct = Math.max(0, Math.min(1, (r - cur.min) / (next.min - cur.min)));
    return { tier: cur, next: next, pct: pct, rating: r };
  }

  function unlock(p, id, out) {
    if (!p.achievements[id]) {
      p.achievements[id] = Date.now();
      if (out) out.push(id);
      return true;
    }
    return false;
  }

  function achName(id) {
    for (var i = 0; i < ACHIEVEMENTS.length; i++) {
      if (ACHIEVEMENTS[i].id === id) return ACHIEVEMENTS[i].name;
    }
    return id;
  }

  function todayStr() {
    var d = new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  function dailyOf(dateStr) {
    var ds = dateStr || todayStr();
    var h = 2166136261;
    for (var i = 0; i < ds.length; i++) {
      h ^= ds.charCodeAt(i);
      h = (h * 16777619) >>> 0;
    }
    return DAILY_POOL[h % DAILY_POOL.length];
  }

  function dailyState(p) {
    p = p || load();
    var ds = todayStr();
    return {
      date: ds,
      cfg: dailyOf(ds),
      done: p.daily && p.daily.date === ds && !!p.daily.done
    };
  }

  // 整场对局结算：返回 { delta, tierBefore, tierAfter, unlocked:[id], rating }
  function recordMatch(stats) {
    var p = load();
    var before = tierOf(p.rating);
    var unlocked = [];
    var delta = 0;
    var win = !!stats.win;
    var graded = !!stats.graded; // 仅人机/匹配计入段位，本地双人只记成就与统计

    var dailyNew = !!stats.daily && !(p.daily && p.daily.date === todayStr() && p.daily.done);
    if (graded) {
      delta += win ? 120 : -40;
      var g = String(stats.grade || 'C');
      delta += g === 'S' ? 40 : (g === 'A' ? 25 : (g === 'B' ? 12 : 0));
      delta += Math.min(30, (stats.headshots || 0) * 6);
      var acc = stats.shots > 0 ? (stats.hits || 0) / stats.shots : 0;
      delta += acc >= 0.6 ? 20 : (acc >= 0.4 ? 10 : 0);
      if (win && (stats.streak || 0) >= 5) delta += 30;
      else if (win && (stats.streak || 0) >= 3) delta += 15;
      if (win && stats.flawless) delta += 50;
      if (win && dailyNew) delta += 60;
      p.rating = Math.max(0, p.rating + delta);
    }

    p.matches += 1;
    if (win) p.wins += 1;
    p.shots += stats.shots || 0;
    p.hits += stats.hits || 0;
    p.headshots += stats.headshots || 0;
    p.bestStreak = Math.max(p.bestStreak, stats.streak || 0);
    p.coins = Math.max(p.coins, stats.coins || 0);

    if (stats.heroPlayed) {
      if (p.heroPlays[stats.heroPlayed] === undefined) p.heroPlays[stats.heroPlayed] = 0;
      p.heroPlays[stats.heroPlayed] += 1;
    }
    if (stats.heroId && win) {
      if (p.heroWins[stats.heroId] === undefined) p.heroWins[stats.heroId] = 0;
      p.heroWins[stats.heroId] += 1;
    }

    if (graded && win) {
      unlock(p, 'first_win', unlocked);
      if ((stats.streak || 0) >= 3) unlock(p, 'streak3', unlocked);
      if ((stats.streak || 0) >= 5) unlock(p, 'streak5', unlocked);
      if (stats.grade === 'S') unlock(p, 'grade_s', unlocked);
      if (stats.flawless) unlock(p, 'flawless', unlocked);
      if (stats.shots > 0 && (stats.hits / stats.shots) >= 0.7) unlock(p, 'sharpshooter', unlocked);
      if (stats.comeback) unlock(p, 'comeback', unlocked);
      var allHero = true;
      var hk = ['ranger', 'thor', 'archer', 'bomber'];
      for (var i = 0; i < hk.length; i++) if (!(p.heroWins[hk[i]] > 0)) allHero = false;
      if (allHero) unlock(p, 'all_heroes', unlocked);
      if (dailyNew) {
        p.daily = { date: todayStr(), done: true };
        unlock(p, 'daily_win', unlocked);
      }
    }
    if (stats.roundHeadshots >= 3) unlock(p, 'headshot3', unlocked);

    save(p);
    return {
      delta: delta,
      tierBefore: before,
      tierAfter: tierOf(p.rating),
      unlocked: unlocked,
      rating: p.rating,
      profile: p
    };
  }

  // 单局评级成就（在 advanceRound 时即时判定，避免只在整场结束才触发）
  function recordRound(stats) {
    var p = load();
    var unlocked = [];
    if ((stats.headshots || 0) >= 3) unlock(p, 'headshot3', unlocked);
    if (stats.grade === 'S') unlock(p, 'grade_s', unlocked);
    if (unlocked.length) save(p);
    return unlocked;
  }

  // 试炼通关：返回 { stars, rewardCoins, rewardRating, unlocked }
  function recordTrial(trialId, stars) {
    var p = load();
    var key = String(trialId);
    var prev = Number(p.trials[key]) || 0;
    var best = Math.max(prev, Math.max(1, Math.min(3, stars)));
    var first = prev === 0;
    p.trials[key] = best;
    var rewardCoins = first ? 80 + trialId * 20 : 20 + trialId * 5;
    var rewardRating = first ? 35 + trialId * 10 : 5;
    p.rating += rewardRating;
    p.coins += rewardCoins;
    var unlocked = [];
    if (trialId === 1) unlock(p, 'trial_first', unlocked);
    var all = true;
    for (var i = 0; i < TRIALS.length; i++) {
      if (!(Number(p.trials[String(TRIALS[i].id)]) > 0)) all = false;
    }
    if (all) unlock(p, 'trial_all', unlocked);
    save(p);
    return { stars: best, rewardCoins: rewardCoins, rewardRating: rewardRating, unlocked: unlocked, profile: p };
  }

  function trialStars(trial, usedShots) {
    var limit = trial.shotLimit;
    var left = Math.max(0, limit - usedShots);
    if (left >= Math.ceil(limit * 0.4)) return 3;
    if (left >= Math.ceil(limit * 0.15)) return 2;
    return 1;
  }

  function totalStars(p) {
    p = p || load();
    var s = 0;
    for (var i = 0; i < TRIALS.length; i++) s += Number(p.trials[String(TRIALS[i].id)]) || 0;
    return s;
  }

  global.Progression = {
    KEY: KEY,
    TIERS: TIERS,
    ACHIEVEMENTS: ACHIEVEMENTS,
    TRIALS: TRIALS,
    DAILY_POOL: DAILY_POOL,
    defaultProfile: defaultProfile,
    load: load,
    save: save,
    tierOf: tierOf,
    tierProgress: tierProgress,
    achName: achName,
    todayStr: todayStr,
    dailyOf: dailyOf,
    dailyState: dailyState,
    recordMatch: recordMatch,
    recordRound: recordRound,
    recordTrial: recordTrial,
    trialStars: trialStars,
    totalStars: totalStars,
    MASTERY_LEVELS: MASTERY_LEVELS,
    masteryOf: masteryOf
  };
})(window);
