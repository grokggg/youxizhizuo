/**
 * 掷枪对决 (Spear Duel) - 音频工程师模块 v19 (格挡盾 + 三局两胜)
 * 职责: 用 Web Audio API 程序化合成全部对战音效与可选背景音乐, 不依赖任何外部音频文件, 完全离线可用。
 * 严格实现契约第八节接口: window.GameAudio = { init, play, toggleMute, isMuted }。
 * 音效名: throw 破空 / hit 命中身体 / headshot 爆头 / miss 落空 / win 胜利 / ui 点击 / aim 拉弓
 *        special 特技能量爆发 / match 匹配成功双音叮咚 / coin 金币入袋连续叮当
 *        round 小局开始上行双音 / lift 升降台轻机械气流声
 *        (v14：已移除 combo / frenzy 音效，专注打击音与流畅体验)
 * AudioContext 不可用时全部方法静默降级为 no-op; init 之前调用 play 也不会报错。
 */
(function (global) {
  'use strict';

  // 兼容标准与旧版 WebKit 内核的 AudioContext
  var AudioCtx = global.AudioContext || global.webkitAudioContext;
  var available = !!AudioCtx;

  var ctx = null;          // AudioContext 实例
  var masterGain = null;   // 主音量(静音开关作用在这里)
  var bgmGain = null;      // 背景音乐独立音量节点
  var noiseBuffer = null;  // 预生成的 1 秒白噪声缓冲

  var BGM_VOLUME = 0.05;   // 背景音乐音量, <=0.05, 不盖过音效
  var bgmEnabled = true;   // 内部开关, 默认开启
  var bgmStep = 0;
  var bgmTimer = null;
  var bgmNotes = [261.63, 329.63, 392.00, 523.25, 392.00, 329.63, 293.66, 349.23];

  // 生成白噪声缓冲(1秒), 循环用于破空/撞击等噪声类音效
  function makeNoiseBuffer() {
    var len = Math.floor(ctx.sampleRate);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  // 基础振荡器音符: 支持频率滑音与指数衰减包络
  // opts: type, f0, f1, dur, peak, attack, when, dest
  function tone(opts) {
    var t = opts.when != null ? opts.when : ctx.currentTime;
    var dur = opts.dur;
    var attack = opts.attack != null ? opts.attack : 0.005;
    if (attack >= dur) { attack = dur * 0.2; }

    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(1, opts.f0), t);
    if (opts.f1 != null && opts.f1 !== opts.f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.f1), t + dur);
    }

    var peak = opts.peak != null ? opts.peak : 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(g);
    g.connect(opts.dest || masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  // 基础噪声音符: 带双二阶滤波与频率扫描, 用于破空/爆裂/闷响等
  // opts: filterType, f0, f1, q, dur, peak, attack, when, dest
  function noise(opts) {
    var t = opts.when != null ? opts.when : ctx.currentTime;
    var dur = opts.dur;
    var attack = opts.attack != null ? opts.attack : 0.004;
    if (attack >= dur) { attack = dur * 0.2; }

    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    var filter = ctx.createBiquadFilter();
    filter.type = opts.filterType || 'bandpass';
    filter.frequency.setValueAtTime(Math.max(20, opts.f0), t);
    if (opts.f1 != null && opts.f1 !== opts.f0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t + dur);
    }
    filter.Q.value = opts.q != null ? opts.q : 1;

    var g = ctx.createGain();
    var peak = opts.peak != null ? opts.peak : 0.3;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(opts.dest || masterGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // 背景音乐用的柔和拨弦音(走独立 bgmGain)
  function pluck(f, t) {
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    osc.connect(g);
    g.connect(bgmGain);
    osc.start(t);
    osc.stop(t + 0.58);
  }

  function bgmTick() {
    if (!ctx || !bgmEnabled || GameAudio.isMuted || ctx.state !== 'running') { return; }
    var f = bgmNotes[bgmStep % bgmNotes.length];
    pluck(f, ctx.currentTime);
    if (bgmStep % 4 === 0) { pluck(f / 2, ctx.currentTime); }
    bgmStep++;
  }

  function startBGM() {
    stopBGM();
    if (!bgmEnabled) { return; }
    bgmTimer = setInterval(bgmTick, 330);
  }

  function stopBGM() {
    if (bgmTimer != null) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  var GameAudio = {
    isMuted: false,

    // 首次用户交互时调用: 创建/恢复 AudioContext, 节点只初始化一次
    init: function () {
      if (!available) { return; }
      if (!ctx) {
        try {
          ctx = new AudioCtx();
          masterGain = ctx.createGain();
          masterGain.gain.value = GameAudio.isMuted ? 0 : 1;
          masterGain.connect(ctx.destination);
          bgmGain = ctx.createGain();
          bgmGain.gain.value = BGM_VOLUME;
          bgmGain.connect(masterGain);
          noiseBuffer = makeNoiseBuffer();
        } catch (e) {
          available = false;
          ctx = null;
          return;
        }
        startBGM();
      } else if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) {}
      }
    },

    // 播放指定音效; init 之前或未初始化时静默返回
    play: function (name) {
      if (!available || !ctx || GameAudio.isMuted) { return; }
      var t = ctx.currentTime;
      switch (name) {
        case 'throw':
          // 破空: 高频噪声下滑 + 轻微正弦滑音, 短促呼啸
          noise({ filterType: 'bandpass', f0: 3200, f1: 500, q: 0.8, dur: 0.22, peak: 0.32 });
          tone({ type: 'sine', f0: 900, f1: 220, dur: 0.20, peak: 0.10 });
          break;

        case 'hit':
          // 命中身体: 三角波木质撞击 + 方波瞬态 + 高频咔哒
          tone({ type: 'triangle', f0: 560, f1: 180, dur: 0.18, peak: 0.38 });
          tone({ type: 'square', f0: 920, f1: 320, dur: 0.07, peak: 0.10 });
          noise({ filterType: 'highpass', f0: 2200, dur: 0.05, peak: 0.14 });
          break;

        case 'headshot':
          // 爆头: 比 hit 更响更脆, 高频环响 + 锐利爆裂噪声 + 低频冲击(爆感)
          noise({ filterType: 'highpass', f0: 4200, dur: 0.07, peak: 0.34, attack: 0.001 });
          noise({ filterType: 'bandpass', f0: 2400, f1: 700, q: 1.1, dur: 0.16, peak: 0.42, attack: 0.001 });
          tone({ type: 'triangle', f0: 1300, f1: 180, dur: 0.16, peak: 0.46, attack: 0.001 });
          tone({ type: 'sine', f0: 1760, f1: 1560, dur: 0.22, peak: 0.18 });
          tone({ type: 'sine', f0: 95, f1: 42, dur: 0.20, peak: 0.30 });
          break;

        case 'miss':
          // 落空: 低沉正弦闷响 + 低通噪声
          tone({ type: 'sine', f0: 170, f1: 55, dur: 0.28, peak: 0.36 });
          noise({ filterType: 'lowpass', f0: 420, f1: 110, dur: 0.18, peak: 0.16 });
          break;

        case 'win':
          // 胜利: 欢快上行音阶 C5-E5-G5-C6 + 收尾高音火花
          tone({ type: 'triangle', f0: 523.25, dur: 0.30, peak: 0.28, when: t });
          tone({ type: 'triangle', f0: 659.25, dur: 0.30, peak: 0.28, when: t + 0.08 });
          tone({ type: 'triangle', f0: 783.99, dur: 0.30, peak: 0.28, when: t + 0.16 });
          tone({ type: 'triangle', f0: 1046.50, dur: 0.34, peak: 0.30, when: t + 0.24 });
          tone({ type: 'sine', f0: 1318.51, dur: 0.30, peak: 0.12, when: t + 0.30 });
          break;

        case 'ui':
          // 界面: 短促点击音
          tone({ type: 'square', f0: 820, f1: 620, dur: 0.05, peak: 0.14 });
          break;

        case 'aim':
          // 瞄准: 极轻的拉弓吱声
          noise({ filterType: 'bandpass', f0: 600, f1: 950, q: 3, dur: 0.12, peak: 0.05 });
          tone({ type: 'sine', f0: 200, f1: 260, dur: 0.10, peak: 0.025 });
          break;

        case 'special':
          // 特技触发: 能量上扫(蓄能) + 魔法"嘭"爆裂噪声 + 高音闪光泛音
          tone({ type: 'sawtooth', f0: 180, f1: 1400, dur: 0.26, peak: 0.16, attack: 0.03 });
          tone({ type: 'triangle', f0: 360, f1: 2100, dur: 0.22, peak: 0.12, attack: 0.02 });
          noise({ filterType: 'lowpass', f0: 300, f1: 4200, q: 1.2, dur: 0.34, peak: 0.34, attack: 0.015 });
          tone({ type: 'sine', f0: 150, f1: 45, dur: 0.30, peak: 0.34, when: t + 0.16 });
          noise({ filterType: 'highpass', f0: 5200, dur: 0.12, peak: 0.14, when: t + 0.16 });
          tone({ type: 'sine', f0: 2093, f1: 3136, dur: 0.22, peak: 0.10, when: t + 0.18 });
          break;

        case 'guard':
          // v19 格挡举起: 金属护盾"铮"起音（短促上扬 + 泛音）
          tone({ type: 'triangle', f0: 520, f1: 880, dur: 0.14, peak: 0.18, attack: 0.004 });
          tone({ type: 'sine', f0: 1046, f1: 1568, dur: 0.18, peak: 0.10, attack: 0.004 });
          break;

        case 'guardBlock':
          // v19 格挡成功: 清脆金属弹击 + 高频火花
          tone({ type: 'square', f0: 1400, f1: 620, dur: 0.12, peak: 0.16, attack: 0.002 });
          tone({ type: 'sine', f0: 2637, f1: 1975, dur: 0.22, peak: 0.20, attack: 0.002 });
          noise({ filterType: 'highpass', f0: 3800, dur: 0.10, peak: 0.18, attack: 0.002 });
          break;

        case 'match':
          // 匹配成功: 清亮双音"叮—咚"(E6 -> B6) 加轻柔余韵
          tone({ type: 'sine', f0: 1318.51, dur: 0.22, peak: 0.30, attack: 0.002, when: t });
          tone({ type: 'triangle', f0: 1318.51, dur: 0.16, peak: 0.10, attack: 0.002, when: t });
          tone({ type: 'sine', f0: 1975.53, dur: 0.34, peak: 0.32, attack: 0.002, when: t + 0.13 });
          tone({ type: 'triangle', f0: 1975.53, dur: 0.24, peak: 0.10, attack: 0.002, when: t + 0.13 });
          tone({ type: 'sine', f0: 2637.02, dur: 0.30, peak: 0.08, when: t + 0.18 });
          break;

        case 'coin':
          // 金币入袋: 四连清脆金属叮当(高频正弦+短三角瞬态), 节奏渐快
          tone({ type: 'sine', f0: 2637.02, dur: 0.12, peak: 0.22, attack: 0.001, when: t });
          tone({ type: 'triangle', f0: 3951.07, dur: 0.06, peak: 0.12, attack: 0.001, when: t });
          tone({ type: 'sine', f0: 3135.96, dur: 0.13, peak: 0.24, attack: 0.001, when: t + 0.075 });
          tone({ type: 'triangle', f0: 4698.64, dur: 0.06, peak: 0.12, attack: 0.001, when: t + 0.075 });
          tone({ type: 'sine', f0: 2637.02, dur: 0.12, peak: 0.20, attack: 0.001, when: t + 0.15 });
          tone({ type: 'sine', f0: 3520.00, dur: 0.09, peak: 0.22, attack: 0.001, when: t + 0.21 });
          tone({ type: 'triangle', f0: 5274.04, dur: 0.05, peak: 0.10, attack: 0.001, when: t + 0.21 });
          noise({ filterType: 'highpass', f0: 6000, dur: 0.05, peak: 0.06, when: t + 0.21 });
          break;

        case 'round':
          // 小局开始: 清亮上行双音 D6 -> A6, 短促有仪式感(总长约 0.32s)
          tone({ type: 'sine', f0: 1174.66, dur: 0.16, peak: 0.30, attack: 0.003, when: t });
          tone({ type: 'triangle', f0: 1174.66, dur: 0.11, peak: 0.10, attack: 0.003, when: t });
          tone({ type: 'sine', f0: 1760.00, dur: 0.22, peak: 0.32, attack: 0.003, when: t + 0.10 });
          tone({ type: 'triangle', f0: 1760.00, dur: 0.15, peak: 0.10, attack: 0.003, when: t + 0.10 });
          tone({ type: 'sine', f0: 2637.02, dur: 0.16, peak: 0.07, when: t + 0.14 });
          break;

        case 'lift':
          // 升降台: 低沉短促气流/机械声, 极轻, 带轻微上升滑音
          tone({ type: 'sine', f0: 85, f1: 125, dur: 0.17, peak: 0.10, attack: 0.025 });
          tone({ type: 'triangle', f0: 170, f1: 235, dur: 0.14, peak: 0.035, attack: 0.025 });
          noise({ filterType: 'bandpass', f0: 320, f1: 720, q: 1.2, dur: 0.17, peak: 0.055, attack: 0.02 });
          break;

        default:
          break;
      }
    },

    // 切换静音, 维护 isMuted 字段
    toggleMute: function () {
      GameAudio.isMuted = !GameAudio.isMuted;
      if (masterGain && ctx) {
        try {
          masterGain.gain.setValueAtTime(GameAudio.isMuted ? 0 : 1, ctx.currentTime);
        } catch (e) {}
      }
      return GameAudio.isMuted;
    },

    // 内部开关: 控制背景音乐开关(不影响音效), 默认开启
    setBGM: function (on) {
      bgmEnabled = !!on;
      if (bgmEnabled) { startBGM(); } else { stopBGM(); }
    }
  };

  global.GameAudio = GameAudio;
})(window);
