/**
 * 掷枪对决 (Spear Duel) — 整合入口 / 启动器 v19（横屏 1334x750）
 * 负责人：前端工程师 (Frontend Engineer)
 * 职责：Canvas 高清适配(DPR 上限 1.5 + 自适应降质)、透明度关闭、
 *       屏幕坐标->逻辑坐标转换、Pointer Events 多指输入绑定、音频初始化(首次交互)、
 *       引擎实例化与启动、静音开关、全屏切换、启动失败兜底提示。
 * 依赖：config.js / characters.js / engine.js / render.js / audio.js 均在前加载。
 */
(function () {
  'use strict';

  var CFG = window.GAME_CONFIG;
  var canvas = document.getElementById('game');
  // 背景每帧全量填满，关闭 alpha 合成以降低绘制开销
  var ctx = canvas.getContext('2d', { alpha: false });
  var loading = document.getElementById('loading');
  var loadingTip = document.getElementById('loading-tip');
  var soundBtn = document.getElementById('sound-btn');
  var fsBtn = document.getElementById('fs-btn');
  var rotateBtn = document.getElementById('rotate-btn');

  // 载入兜底提示（loading 尚未移除前有效）
  function showLoadError(msg) {
    if (window.__gameBooted) return;
    if (loadingTip) loadingTip.textContent = msg;
    if (loading) loading.classList.remove('hidden');
  }

  // ---------- Canvas 高清适配：内部像素 = 逻辑尺寸 * DPR，绘制仍用逻辑坐标 ----------
  // v7：DPR 上限 1.5；持续低帧率时一次性降到 1.0（只降不升，避免抖动）
  var curDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  var dprDegraded = false;

  function resizeCanvas() {
    var dpr = curDpr || 1;
    canvas.width = Math.round(CFG.W * dpr);
    canvas.height = Math.round(CFG.H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }
  resizeCanvas();
  window.addEventListener('resize', function () {
    if (!dprDegraded) curDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    resizeCanvas();
  });

  // 轻量自适应降质：rAF 时间戳统计 2 秒窗口平均帧间隔，>24ms（约 <42fps）且 DPR>1 时降为 1.0
  (function monitorPerf() {
    if (!window.requestAnimationFrame) return;
    var winStart = 0;
    var frames = 0;
    function tick(ts) {
      if (document.hidden) {
        winStart = 0;
        frames = 0;
      } else if (!winStart) {
        winStart = ts;
        frames = 0;
      } else {
        frames++;
        var elapsed = ts - winStart;
        if (elapsed > 4000) {
          // 跳过切后台/长时间暂停后的异常窗口，避免误降质
          winStart = ts;
          frames = 0;
        } else if (elapsed >= 2000) {
          var avg = elapsed / Math.max(1, frames);
          if (avg > 24 && !dprDegraded && curDpr > 1) {
            dprDegraded = true;
            curDpr = 1.0;
            resizeCanvas();
          }
          winStart = ts;
          frames = 0;
        }
      }
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  })();

  // 屏幕坐标 -> 逻辑坐标（1334 x 750 横屏）
  function toLogical(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (clientX - r.left) / r.width * CFG.W,
      y: (clientY - r.top) / r.height * CFG.H
    };
  }

  function vibrate(pattern) {
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
  }

  // ---------- 创建引擎实例 + 回调钩子 ----------
  var game = new window.GameEngine(canvas, {
    onStateChange: function (G) {},
    onThrow: function () {},
    onHit: function (G, victimIdx, damage, isHead, isLeg) {
      vibrate(isHead ? [20, 30, 45] : (isLeg ? 15 : 25));
    },
    onMiss: function () {},
    onWin: function (G, winner) {
      vibrate([30, 40, 60, 40, 90]);
    },
    onTurnChange: function (G) {},
    onAim: function () {},
    onMatchFound: function (G) { vibrate(40); },
    onSpecial: function (G) { vibrate([15, 25]); },
    onRoundStart: function (G) { vibrate(25); },
    onRoundOver: function (G, roundWinner) { vibrate([20, 30, 50]); }
  });
  window.Game = game; // 暴露实例，便于调试

  // ---------- 输入绑定（Pointer Events：鼠标/触摸/触控笔统一，多指各自独立） ----------
  // v9：PVP 双人同屏时 P1 左半屏、P2 右半屏可同时拖拽；pointerId 透传给引擎区分每根手指。
  var pointersDown = {};

  function sendPointer(e, type) {
    if (e.cancelable) e.preventDefault();
    var l = toLogical(e.clientX, e.clientY);
    game.handleInput(l.x, l.y, type, e.pointerId);
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.cancelable) e.preventDefault();
    window.GameAudio.init();
    pointersDown[e.pointerId] = true;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    sendPointer(e, 'down');
  }, { passive: false });

  canvas.addEventListener('pointermove', function (e) {
    if (!pointersDown[e.pointerId]) return;
    sendPointer(e, 'move');
  }, { passive: false });

  canvas.addEventListener('pointerup', function (e) {
    if (!pointersDown[e.pointerId]) return;
    delete pointersDown[e.pointerId];
    sendPointer(e, 'up');
  }, { passive: false });

  canvas.addEventListener('pointercancel', function (e) {
    if (!pointersDown[e.pointerId]) return;
    delete pointersDown[e.pointerId];
    var l = toLogical(e.clientX, e.clientY);
    game.handleInput(l.x, l.y, 'cancel', e.pointerId);
  }, { passive: false });

  // 失焦/切后台时取消所有按下中的指针，避免残留瞄准态
  window.addEventListener('blur', function () {
    for (var pid in pointersDown) {
      if (!pointersDown.hasOwnProperty(pid)) continue;
      game.handleInput(0, 0, 'cancel', isNaN(Number(pid)) ? pid : Number(pid));
    }
    pointersDown = {};
    // v15 D5：对局中失焦/切后台自动暂停，避免玩家离开时继续挨打
    if (typeof game.pause === 'function') game.pause();
  });

  // ---------- 静音开关 ----------
  if (soundBtn) {
    soundBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      window.GameAudio.init();
      var muted = window.GameAudio.toggleMute();
      soundBtn.textContent = muted ? '🔇' : '🔊';
      soundBtn.setAttribute('aria-label', muted ? '开启声音' : '静音');
    });
  }

  // ---------- 全屏开关（手机横屏沉浸体验；不支持全屏的浏览器隐藏按钮） ----------
  var rootEl = document.documentElement;
  var requestFs = rootEl.requestFullscreen || rootEl.webkitRequestFullscreen || rootEl.msRequestFullscreen;
  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
  }
  function updateFsBtn() {
    if (!fsBtn) return;
    var on = isFullscreen();
    fsBtn.textContent = on ? '退出' : '全屏';
    fsBtn.setAttribute('aria-label', on ? '退出全屏' : '进入全屏');
  }
  if (fsBtn && requestFs) {
    fsBtn.style.display = '';
    fsBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      window.GameAudio.init();
      try {
        if (isFullscreen()) {
          var exitFs = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
          if (exitFs) exitFs.call(document);
        } else {
          var p = requestFs.call(rootEl);
          if (p && typeof p.catch === 'function') p.catch(function () {});
          // 全屏后尽量锁定横屏（失败不影响使用）
          try {
            if (window.screen && screen.orientation && screen.orientation.lock) {
              var lp = screen.orientation.lock('landscape');
              if (lp && typeof lp.catch === 'function') lp.catch(function () {});
            }
          } catch (e2) {}
        }
      } catch (err) {}
    });
    document.addEventListener('fullscreenchange', updateFsBtn);
    document.addEventListener('webkitfullscreenchange', updateFsBtn);
    updateFsBtn();
  }

  // ---------- v16：竖屏一键横屏引导（全屏 + 锁定横屏，不支持时优雅降级） ----------
  if (rotateBtn) {
    rotateBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      window.GameAudio.init();
      function lockLandscape() {
        try {
          if (window.screen && screen.orientation && screen.orientation.lock) {
            var lp = screen.orientation.lock('landscape');
            if (lp && typeof lp.catch === 'function') lp.catch(function () {});
          }
        } catch (err) {}
      }
      try {
        if (!isFullscreen() && requestFs) {
          var p = requestFs.call(rootEl);
          if (p && typeof p.then === 'function') p.then(lockLandscape, function () {});
          else lockLandscape();
        } else {
          lockLandscape();
        }
      } catch (err) {}
      rotateBtn.textContent = '请手动旋转设备';
      setTimeout(function () { rotateBtn.textContent = '一键横屏'; }, 2600);
    });
  }

  // 桌面端屏蔽画布右键菜单，避免误触打断拖拽
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // ---------- 启动 ----------
  function boot() {
    if (window.__gameBooted) return;
    try {
      if (!window.GameEngine || !window.Renderer) {
        showLoadError('核心程序未能加载，请刷新页面重试');
        return;
      }
      game.start();
      window.__gameBooted = true;
      if (loading) {
        loading.classList.add('hidden');
        setTimeout(function () {
          if (loading && loading.parentNode) loading.parentNode.removeChild(loading);
        }, 500);
      }
    } catch (err) {
      showLoadError('启动失败：' + (err && err.message ? err.message : '未知错误') + '，请刷新页面重试');
    }
  }
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    boot();
  } else {
    window.addEventListener('DOMContentLoaded', boot);
  }
})();
