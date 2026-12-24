using System;
using UnityEngine;

namespace OldLadyClimb.MVP
{
    /// <summary>五级失衡状态，阈值 100% 对齐 v1.1 冻结口径。</summary>
    public enum BalanceState
    {
        Stable = 0,      // 80-100 稳定
        SlightSway = 1,  // 50-79  微晃（倾斜 <= 12°）
        HeavySway = 2,   // 20-49  剧烈晃（倾斜 12°-25°）
        Stagger = 3,     // 1-19   趔趄挣扎（倾斜 25°-40°，0.8s 救回窗口）
        Fallen = 4       // 0      坐屁墩摔倒（锁定 3.0s）
    }

    /// <summary>MVP 灰盒地形类型；石阶为后续阶段，不在本版本启用。</summary>
    public enum TerrainType
    {
        Flat = 0,        // 平路 ×1
        GentleSlope = 1  // 土石缓坡 ×1.5
    }

    /// <summary>
    /// 纯静态数值公式（v1.1 冻结口径），无 MonoBehaviour 依赖，可直接用于 EditMode 单元测试。
    /// </summary>
    public static class StabilityFormula
    {
        public const float MaxStability = 100f;
        public const float MinStability = 0f;

        public const float ThresholdStable = 80f;
        public const float ThresholdSlightSway = 50f;
        public const float ThresholdHeavySway = 20f;
        public const float ThresholdStagger = 1f;

        public const float SlowWalkDrainPerSecond = 2f;
        public const float FastWalkDrainPerSecond = 8f;
        public const float CanePlantRecoverPerSecond = 15f;
        public const float SwingCaneInstantCost = 20f;
        public const float RaiseCaneInstantCost = 15f;

        public const float FlatMultiplier = 1f;
        public const float GentleSlopeMultiplier = 1.5f;

        public const float StruggleWindowSeconds = 0.8f;
        public const float RescuedStability = 20f;
        public const float FallLockSeconds = 3.0f;
        public const float FallSlowMotionSeconds = 1.2f;
        public const float RecoveredStability = 30f;
        public const float CaneTapMinHoldSeconds = 0.08f;

        public static float GetTerrainMultiplier(TerrainType terrain)
        {
            return terrain == TerrainType.GentleSlope ? GentleSlopeMultiplier : FlatMultiplier;
        }

        /// <summary>
        /// 连续变化速率（点/秒）。
        /// 冻结口径：杵拐 +15/s 且不受地形倍率影响；移动时按 基础速率 × 地形倍率，
        /// 快走上坡不二次乘 1.5（缓坡快走 = -8 × 1.5 = -12/s）。
        /// </summary>
        public static float GetContinuousRate(bool isMoving, bool isFastWalkHeld,
            bool isCanePlantHeld, TerrainType terrain)
        {
            if (isCanePlantHeld)
                return CanePlantRecoverPerSecond;

            if (!isMoving)
                return 0f;

            float baseRate = isFastWalkHeld ? -FastWalkDrainPerSecond : -SlowWalkDrainPerSecond;
            return baseRate * GetTerrainMultiplier(terrain);
        }

        /// <summary>按精确阈值判定五级失衡状态。</summary>
        public static BalanceState GetBalanceState(float stability)
        {
            if (stability <= MinStability + 0.0001f) return BalanceState.Fallen;
            if (stability >= ThresholdStable) return BalanceState.Stable;
            if (stability >= ThresholdSlightSway) return BalanceState.SlightSway;
            if (stability >= ThresholdHeavySway) return BalanceState.HeavySway;
            return BalanceState.Stagger;
        }

        public static float Clamp(float value)
        {
            return Mathf.Clamp(value, MinStability, MaxStability);
        }

        /// <summary>晃动强度档位：默认 Soft，可访问性兜底 Off，不影响任何稳度数值与状态判定。</summary>
        public enum SwayComfort { Soft, Normal, Off }

        /// <summary>
        /// 各状态对应的目标身体最大视觉倾角（度），仅供表现层使用，不反作用于稳度。
        /// 防晕收敛：视觉倾角远小于阈值文案中的夸张描述，状态判定仍严格按冻结阈值。
        /// </summary>
        public static float GetTargetTiltDegrees(BalanceState state, SwayComfort comfort = SwayComfort.Soft)
        {
            if (comfort == SwayComfort.Off) return 0f;
            float scale = comfort == SwayComfort.Soft ? 1f : 1.35f;
            switch (state)
            {
                case BalanceState.SlightSway: return 3f * scale;
                case BalanceState.HeavySway:  return 6f * scale;
                case BalanceState.Stagger:    return 9f * scale;
                default: return 0f;
            }
        }

        /// <summary>
        /// 按稳度区间输出摇摆表现参数（频率只与区间有关，与快走/慢走速度无关）。
        /// 防晕约束：频率全部 &lt; 1.2Hz（避开 1.5-3Hz 视觉致晕峰），默认柔和档最大角速度约 48deg/s。
        /// 表现层按住杵拐时收束振幅，稳度回到 80 以上振幅归零、身体完全静下来。
        /// 镜头必须保持 roll=0、FOV 固定、无横摆视差，摇摆只作用于角色身体。
        /// </summary>
        public static void GetSwayProfile(BalanceState state, out float amplitudeDeg, out float frequencyHz,
                                          SwayComfort comfort = SwayComfort.Soft)
        {
            if (comfort == SwayComfort.Off)
            {
                amplitudeDeg = 0f; frequencyHz = 0f; return;
            }
            float ampScale = comfort == SwayComfort.Soft ? 1f : 1.35f;
            float freqScale = comfort == SwayComfort.Soft ? 1f : 1.4f;
            switch (state)
            {
                case BalanceState.SlightSway: amplitudeDeg = 3f * ampScale; frequencyHz = 0.50f * freqScale; break;
                case BalanceState.HeavySway:  amplitudeDeg = 6f * ampScale; frequencyHz = 0.70f * freqScale; break;
                case BalanceState.Stagger:    amplitudeDeg = 9f * ampScale; frequencyHz = 0.85f * freqScale; break;
                default:                      amplitudeDeg = 0f; frequencyHz = 0f; break;
            }
        }

        /// <summary>
        /// 挥拐冲刺与间隙反向参数（移动/表现层，稳度公式本体不变）。
        /// 收益：连点挥拐逐级加速并在停止续按后逐级衰减至停止；代价：-20 稳度 + 脉冲反向副作用。
        /// 反向有间隙（0.6s 反向 / 0.6s 正向），只反左右不反前后；冲刺/反向/收势期间锁稳度下限防摔。
        /// </summary>
        public static class SwingDash
        {
            public const int MaxLevel = 3;
            public const float HoldSeconds = 2.5f;
            public const float DecayStepSeconds = 0.8f;
            public const float SafeFloor = 21f;
            public const float ReverseOnSeconds = 0.6f;
            public const float ReverseGapSeconds = 0.6f;
            /// <summary>举拐「稳架势」时长：稳度消耗归零、解除冲刺与反向、防摔保护，任意时刻按下都有收益。</summary>
            public const float GuardOnRaiseSeconds = 1.5f;

            public static float GetSpeed(int level)
            {
                switch (level)
                {
                    case 1: return 2.4f;
                    case 2: return 3.0f;
                    case 3: return 3.6f;
                    default: return 0f;
                }
            }

            /// <summary>反向副作用是否处于生效窗；正向间隙内方向恢复正常。</summary>
            public static bool IsReverseActive(float reverseElapsed, int level, float remainingHold)
            {
                if (level <= 0 || remainingHold <= 0f) return false;
                float cycle = ReverseOnSeconds + ReverseGapSeconds;
                return (reverseElapsed % cycle) < ReverseOnSeconds;
            }
        }
    }

    /// <summary>
    /// 稳度管理器：全游戏唯一核心数值状态机。
    /// 只接收输入并输出稳度/状态/事件，不读取物理冲量，不依赖任何平台 SDK。
    /// </summary>
    [DisallowMultipleComponent]
    public class StabilityManager : MonoBehaviour
    {
        [Header("灰盒坡道配置")]
        [SerializeField, Tooltip("平路段长度（米）；行进距离超过该值后切换缓坡 ×1.5")]
        private float _flatSegmentLengthMeters = 20f;

        [Header("初始值")]
        [SerializeField, Tooltip("单局起始稳度，冻结口径为 100")]
        private float _initialStability = StabilityFormula.MaxStability;

        public float Stability { get; private set; }
        public BalanceState CurrentState { get; private set; }
        public TerrainType CurrentTerrain { get; private set; }
        public float TerrainMultiplier { get { return StabilityFormula.GetTerrainMultiplier(CurrentTerrain); } }
        public bool IsInputLocked { get { return CurrentState == BalanceState.Fallen; } }
        public float FallElapsedSeconds { get; private set; }
        public float FallRemainingSeconds
        {
            get { return Mathf.Max(0f, StabilityFormula.FallLockSeconds - FallElapsedSeconds); }
        }

        /// <summary>摔倒前 1.2s 为慢动作标记，供动画/镜头层读取。</summary>
        public bool IsInFallSlowMotion
        {
            get
            {
                return CurrentState == BalanceState.Fallen
                    && FallElapsedSeconds < StabilityFormula.FallSlowMotionSeconds;
            }
        }

        public float TargetTiltDegrees { get { return StabilityFormula.GetTargetTiltDegrees(CurrentState); } }
        /// <summary>稳度 >= 80 时身体静下来的标记，供 UI 与动画层给出正反馈。</summary>
        public bool IsCalm { get { return Stability >= StabilityFormula.ThresholdStable; } }
        /// <summary>冲刺 / 反向 / 举拐收势期间的防摔保护，由移动层按 SwingDash 参数开关。</summary>
        public bool Guarded { get; private set; }
        public void SetGuarded(bool on)
        {
            Guarded = on;
            if (on) _struggleTimer = -1f;
        }

        public event Action<float> OnStabilityChanged;
        public event Action<BalanceState, BalanceState> OnStateChanged;
        public event Action OnFallStarted;
        public event Action OnFallFinished;
        /// <summary>稳度从 &lt;80 回升至 &gt;=80、身体彻底静下来时触发一次。</summary>
        public event Action OnCalmRestored;
        /// <summary>从「趔趄挣扎」恢复到任意非摔倒状态（含 0.8s 内点杵拐救回）。</summary>
        public event Action OnStruggleSaved;

        private float _struggleTimer = -1f; // < 0 表示未开启挣扎窗口

        private void Awake()
        {
            ResetRun();
        }

        /// <summary>开新一局时重置全部状态。</summary>
        public void ResetRun()
        {
            Stability = StabilityFormula.Clamp(_initialStability);
            CurrentState = StabilityFormula.GetBalanceState(Stability);
            CurrentTerrain = TerrainType.Flat;
            FallElapsedSeconds = 0f;
            _struggleTimer = -1f;
            OnStabilityChanged?.Invoke(Stability);
            OnStateChanged?.Invoke(CurrentState, CurrentState);
        }

        /// <summary>手动指定地形（供单元测试或灰盒分界触发使用）。</summary>
        public void SetTerrain(TerrainType terrain)
        {
            CurrentTerrain = terrain;
        }

        /// <summary>按角色沿坡道行进的距离（米）自动切换平路/缓坡倍率。</summary>
        public void UpdateTerrainByDistance(float distanceMeters)
        {
            CurrentTerrain = distanceMeters < _flatSegmentLengthMeters
                ? TerrainType.Flat
                : TerrainType.GentleSlope;
        }

        /// <summary>
        /// 单帧推进。角色控制器或 GameRoot 每帧调用，dt 传 Time.deltaTime。
        /// 纯逻辑实现，可在 EditMode 单元测试中直接调用。
        /// </summary>
        public void SimulateStep(float dt, bool isMoving, bool isFastWalkHeld, bool isCanePlantHeld)
        {
            if (dt <= 0f) return;

            // 摔倒锁定期间忽略一切输入，只推进 3.0s 计时
            if (CurrentState == BalanceState.Fallen)
            {
                AdvanceFall(dt);
                return;
            }

            // 杵拐按住时原地不动：屏蔽移动消耗，只执行 +15/s 回稳
            bool effectiveMoving = !isCanePlantHeld && isMoving;
            bool effectiveFastWalk = effectiveMoving && isFastWalkHeld;
            float rate = StabilityFormula.GetContinuousRate(
                effectiveMoving, effectiveFastWalk, isCanePlantHeld, CurrentTerrain);

            ApplyStabilityDelta(rate * dt);
            if (CurrentState == BalanceState.Fallen) return;

            // 1-19 趔趄挣扎：启动 0.8s 窗口，超时未救回即摔倒
            if (CurrentState == BalanceState.Stagger)
            {
                if (_struggleTimer < 0f) _struggleTimer = 0f;
                _struggleTimer += dt;
                if (_struggleTimer >= StabilityFormula.StruggleWindowSeconds)
                {
                    BeginFall();
                }
            }
            else
            {
                _struggleTimer = -1f;
            }
        }

        /// <summary>【挥拐键】点按：瞬时 -20，可打断非摔倒状态的任意阶段。</summary>
        public void TriggerSwingCane()
        {
            if (IsInputLocked) return;
            ApplyStabilityDelta(-StabilityFormula.SwingCaneInstantCost);
        }

        /// <summary>【举拐键】点按：瞬时 -15。</summary>
        public void TriggerRaiseCane()
        {
            if (IsInputLocked) return;
            ApplyStabilityDelta(-StabilityFormula.RaiseCaneInstantCost);
        }

        /// <summary>
        /// 0.8s 挣扎窗口内，输入层转发「杵拐有效按下（>= 80ms）」时调用。
        /// 成功救回则稳度置为 20（剧烈晃区间，不回满），并清零挣扎计时。
        /// </summary>
        public bool TryRescueWithCaneTap()
        {
            if (CurrentState != BalanceState.Stagger || _struggleTimer < 0f) return false;

            Stability = StabilityFormula.RescuedStability;
            _struggleTimer = -1f;
            OnStabilityChanged?.Invoke(Stability);
            RefreshState();
            return true;
        }

        /// <summary>供事件直连的 void 包装（Action 订阅用）。</summary>
        public void OnCaneTapConfirmed()
        {
            TryRescueWithCaneTap();
        }

        private void ApplyStabilityDelta(float delta)
        {
            Stability = StabilityFormula.Clamp(Stability + delta);
            // 冲刺/反向/举拐收势期间的防摔保护：稳度锁在安全下限，保持平稳不摔倒
            if (Guarded)
            {
                Stability = Mathf.Max(Stability, StabilityFormula.SwingDash.SafeFloor);
                _struggleTimer = -1f;
            }
            if (Stability <= StabilityFormula.MinStability + 0.0001f)
            {
                BeginFall();
                return;
            }

            OnStabilityChanged?.Invoke(Stability);
            RefreshState();
        }

        private void RefreshState()
        {
            BalanceState previous = CurrentState;
            BalanceState next = StabilityFormula.GetBalanceState(Stability);
            if (next == previous) return;

            CurrentState = next;
            OnStateChanged?.Invoke(previous, next);

            if (previous == BalanceState.Stagger && next != BalanceState.Fallen)
            {
                OnStruggleSaved?.Invoke();
            }
            if (previous != BalanceState.Stable && next == BalanceState.Stable)
            {
                OnCalmRestored?.Invoke();
            }
        }

        private void BeginFall()
        {
            BalanceState previous = CurrentState;
            Stability = StabilityFormula.MinStability;
            CurrentState = BalanceState.Fallen;
            FallElapsedSeconds = 0f;
            _struggleTimer = -1f;

            OnStabilityChanged?.Invoke(Stability);
            OnStateChanged?.Invoke(previous, BalanceState.Fallen);
            OnFallStarted?.Invoke();
        }

        private void AdvanceFall(float dt)
        {
            FallElapsedSeconds += dt;
            if (FallElapsedSeconds < StabilityFormula.FallLockSeconds) return;

            // 总锁定 3.0s（含 1.2s 慢动作）结束：自动起身，稳度重置 30，位置不回退
            FallElapsedSeconds = StabilityFormula.FallLockSeconds;
            Stability = StabilityFormula.RecoveredStability;
            CurrentState = StabilityFormula.GetBalanceState(Stability);
            _struggleTimer = -1f;

            OnStabilityChanged?.Invoke(Stability);
            OnStateChanged?.Invoke(BalanceState.Fallen, CurrentState);
            OnFallFinished?.Invoke();
        }
    }
}
