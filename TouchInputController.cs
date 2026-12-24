using System;
using UnityEngine;
using UnityEngine.EventSystems;

namespace OldLadyClimb.MVP
{
    /// <summary>触屏输入快照：只输出原始输入，不含任何平台 SDK 或角色特性逻辑。</summary>
    public struct InputState
    {
        /// <summary>归一化摇杆向量；x 左右，y 上下（+y 为向前推），无死区。</summary>
        public Vector2 MoveAxis;
        public bool IsMoving { get { return MoveAxis.sqrMagnitude > 0.0001f; } }
        public bool IsFastWalkHeld;
        public bool IsCanePlantHeld;
        public float FastWalkHoldSeconds;
        public float CanePlantHoldSeconds;
    }

    /// <summary>
    /// UGUI 触屏输入控制器：左侧虚拟摇杆 + 右侧 4 键（快走/杵拐/挥拐/举拐）。
    /// 无平台依赖、无广告/分享/震动 SDK 调用；触感仅通过事件请求，由平台适配层订阅。
    /// </summary>
    [DisallowMultipleComponent]
    public class TouchInputController : MonoBehaviour
    {
        private enum ButtonRole
        {
            FastWalk,
            CanePlant,
            SwingCane,
            RaiseCane
        }

        [Header("UGUI 绑定（横屏 Canvas）")]
        [SerializeField] private RectTransform _joystickArea;
        [SerializeField] private RectTransform _joystickKnob;
        [SerializeField] private RectTransform _fastWalkButton;
        [SerializeField] private RectTransform _canePlantButton;
        [SerializeField] private RectTransform _swingCaneButton;
        [SerializeField] private RectTransform _raiseCaneButton;

        [Header("手感参数")]
        [SerializeField, Range(0.2f, 1f)] private float _joystickRadiusRatio = 0.85f;
        [SerializeField, Tooltip("屏幕边缘防误触边距（像素）")] private float _edgeSafeMarginPixels = 12f;
        [SerializeField, Tooltip("挥拐/举拐点按去抖（秒）")] private float _tapDebounceSeconds = 0.09f;

        public InputState CurrentState { get; private set; }

        public event Action OnSwingCanePressed;
        public event Action OnRaiseCanePressed;
        /// <summary>【杵拐键】按下持续 >= 80ms 时触发一次（用于 0.8s 挣扎救回判定）。</summary>
        public event Action OnCaneTapConfirmed;
        /// <summary>震动请求（毫秒），交由 IPlatformAdapter 实现，本脚本不直接调用平台 API。</summary>
        public event Action<int> OnHapticFeedbackRequested;

        private JoystickHandle _joystickHandle;
        private ButtonHandle _fastWalkHandle;
        private ButtonHandle _canePlantHandle;
        private ButtonHandle _swingCaneHandle;
        private ButtonHandle _raiseCaneHandle;

        private Vector2 _joystickVector = Vector2.zero;
        private float _lastSwingPressTime = -10f;
        private float _lastRaisePressTime = -10f;

        private void Awake()
        {
            _joystickHandle = BindJoystick(_joystickArea);
            _fastWalkHandle = BindButton(_fastWalkButton, ButtonRole.FastWalk);
            _canePlantHandle = BindButton(_canePlantButton, ButtonRole.CanePlant);
            _swingCaneHandle = BindButton(_swingCaneButton, ButtonRole.SwingCane);
            _raiseCaneHandle = BindButton(_raiseCaneButton, ButtonRole.RaiseCane);
        }

        private void Update()
        {
            float dt = Time.unscaledDeltaTime;
            _fastWalkHandle.Tick(dt);
            _canePlantHandle.Tick(dt);
            _swingCaneHandle.Tick(dt);
            _raiseCaneHandle.Tick(dt);

            CurrentState = new InputState
            {
                MoveAxis = _joystickVector,
                IsFastWalkHeld = _fastWalkHandle.IsDown,
                IsCanePlantHeld = _canePlantHandle.IsDown,
                FastWalkHoldSeconds = _fastWalkHandle.HoldSeconds,
                CanePlantHoldSeconds = _canePlantHandle.HoldSeconds
            };

            // 杵拐有效按下（>= 80ms）只发一次，长按仍持续保持回稳
            if (_canePlantHandle.IsDown && !_canePlantHandle.TapConfirmedFired
                && _canePlantHandle.HoldSeconds >= StabilityFormula.CaneTapMinHoldSeconds)
            {
                _canePlantHandle.TapConfirmedFired = true;
                OnCaneTapConfirmed?.Invoke();
            }
        }

        private bool IsInsideSafeArea(Vector2 screenPosition)
        {
            float margin = _edgeSafeMarginPixels;
            return screenPosition.x >= margin && screenPosition.x <= Screen.width - margin
                && screenPosition.y >= margin && screenPosition.y <= Screen.height - margin;
        }

        private bool IsDebounced(ButtonRole role)
        {
            float now = Time.unscaledTime;
            if (role == ButtonRole.SwingCane)
                return now - _lastSwingPressTime < _tapDebounceSeconds;
            if (role == ButtonRole.RaiseCane)
                return now - _lastRaisePressTime < _tapDebounceSeconds;
            return false;
        }

        private void MarkPressed(ButtonRole role)
        {
            if (role == ButtonRole.SwingCane) _lastSwingPressTime = Time.unscaledTime;
            else if (role == ButtonRole.RaiseCane) _lastRaisePressTime = Time.unscaledTime;
        }

        private void RaiseSwingCane()
        {
            OnSwingCanePressed?.Invoke();
        }

        private void RaiseRaiseCane()
        {
            OnRaiseCanePressed?.Invoke();
        }

        private void RequestHaptic(int milliseconds)
        {
            OnHapticFeedbackRequested?.Invoke(milliseconds);
        }

        private void SetJoystickVector(Vector2 axis)
        {
            _joystickVector = axis;
            if (_joystickArea == null || _joystickKnob == null) return;

            float radius = GetJoystickRadius();
            _joystickKnob.anchoredPosition = axis * radius;
        }

        private float GetJoystickRadius()
        {
            return _joystickArea == null ? 0f : _joystickArea.rect.width * 0.5f * _joystickRadiusRatio;
        }

        private JoystickHandle BindJoystick(RectTransform area)
        {
            if (area == null) return null;
            JoystickHandle handle = area.GetComponent<JoystickHandle>();
            if (handle == null) handle = area.gameObject.AddComponent<JoystickHandle>();
            handle.Initialize(this);
            return handle;
        }

        private ButtonHandle BindButton(RectTransform button, ButtonRole role)
        {
            if (button == null) return null;
            ButtonHandle handle = button.GetComponent<ButtonHandle>();
            if (handle == null) handle = button.gameObject.AddComponent<ButtonHandle>();
            handle.Initialize(this, role);
            return handle;
        }

        // ---------------------------------------------------------------------
        // UGUI 事件处理器（按 pointerId 独立追踪，支持多指同时操作摇杆 + 按键）
        // ---------------------------------------------------------------------

        private sealed class JoystickHandle : MonoBehaviour,
            IPointerDownHandler, IDragHandler, IPointerUpHandler, IPointerCancelHandler
        {
            private TouchInputController _owner;
            private int _activePointerId = -1;

            public void Initialize(TouchInputController owner)
            {
                _owner = owner;
            }

            public void OnPointerDown(PointerEventData eventData)
            {
                if (!_owner.IsInsideSafeArea(eventData.position)) return;
                if (_activePointerId != -1) return;

                _activePointerId = eventData.pointerId;
                UpdateAxis(eventData);
            }

            public void OnDrag(PointerEventData eventData)
            {
                if (eventData.pointerId != _activePointerId) return;
                UpdateAxis(eventData);
            }

            public void OnPointerUp(PointerEventData eventData)
            {
                Release(eventData.pointerId);
            }

            public void OnPointerCancel(PointerEventData eventData)
            {
                Release(eventData.pointerId);
            }

            private void Release(int pointerId)
            {
                if (pointerId != _activePointerId) return;
                _activePointerId = -1;
                _owner.SetJoystickVector(Vector2.zero);
            }

            private void UpdateAxis(PointerEventData eventData)
            {
                Vector2 localPoint;
                if (!RectTransformUtility.ScreenPointToLocalPointInRectangle(
                        _owner._joystickArea, eventData.position, eventData.pressEventCamera, out localPoint))
                    return;

                float radius = _owner.GetJoystickRadius();
                if (radius <= 0.0001f) return;

                // 无死区、无延迟：只按半径归一化并钳制长度 <= 1，不做任何死区裁剪
                Vector2 axis = localPoint / radius;
                if (axis.sqrMagnitude > 1f) axis.Normalize();
                _owner.SetJoystickVector(axis);
            }
        }

        private sealed class ButtonHandle : MonoBehaviour,
            IPointerDownHandler, IPointerUpHandler, IPointerCancelHandler
        {
            private TouchInputController _owner;
            private ButtonRole _role;
            private int _activePointerId = -1;

            public bool IsDown { get { return _activePointerId != -1; } }
            public float HoldSeconds { get; private set; }
            public bool TapConfirmedFired { get; set; }

            public void Initialize(TouchInputController owner, ButtonRole role)
            {
                _owner = owner;
                _role = role;
            }

            public void Tick(float dt)
            {
                if (IsDown) HoldSeconds += dt;
            }

            public void OnPointerDown(PointerEventData eventData)
            {
                if (!_owner.IsInsideSafeArea(eventData.position)) return;
                if (IsDown) return;

                _activePointerId = eventData.pointerId;
                HoldSeconds = 0f;
                TapConfirmedFired = false;

                if (_role == ButtonRole.SwingCane || _role == ButtonRole.RaiseCane)
                {
                    // 点按按下沿立即响应、90ms 去抖；同一次按压不重复触发
                    if (!_owner.IsDebounced(_role))
                    {
                        _owner.MarkPressed(_role);
                        _owner.RequestHaptic(15);
                        if (_role == ButtonRole.SwingCane) _owner.RaiseSwingCane();
                        else _owner.RaiseRaiseCane();
                    }
                }
                else
                {
                    // 快走 / 杵拐为按住生效，按下给轻触感反馈
                    _owner.RequestHaptic(10);
                }
            }

            public void OnPointerUp(PointerEventData eventData)
            {
                if (eventData.pointerId != _activePointerId) return;
                _activePointerId = -1;
            }

            public void OnPointerCancel(PointerEventData eventData)
            {
                if (eventData.pointerId != _activePointerId) return;
                _activePointerId = -1;
            }
        }
    }
}
