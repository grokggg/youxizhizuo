# 20 · AI 游戏开发 MCP 插件对照与接入路线（对应抖音视频 4 插件）

- 状态：**路线对照已裁决**；本轮在无 MCP 环境下落地不依赖引擎的部分（UI 规范）。
- 上位契约：`16_风格与玩法契约_v1.md`、`18_路线B工程分工方案.md`、`19_v14_Three工程迁移记录.md`。
- 来源：用户转发抖音视频（Renzo AI「用 AI 做游戏，建议配齐这 4 个插件」），文案经公开分享页核实。
- 最后更新：2026-12-25

---

## 1. 视频里的 4 个插件（MCP 服务器）

| # | 插件（视频名） | 真实类别 | 作用 | 接入前提 |
| --- | --- | --- | --- | --- |
| 1 | unityMCP | Unity 编辑器桥 MCP | AI 直接接管 Unity：搭场景、挂脚本、修红色报错、进 Play Mode 自测截图 | 本机装 Unity 编辑器 + Unity 侧包 + MCP 客户端配置 |
| 2 | godotMCP | Godot 编辑器桥 MCP | AI 操作 Godot 节点树、信号、碰撞、SpriteFrame/TileMap、跑原型 | 本机装 Godot 4.x + 编辑器插件 + MCP 客户端配置 |
| 3 | blenderMCP | Blender 建模桥 MCP | 大白话生成低多边形模型、调材质、摆场景，导出 GLTF/GLB 塞进引擎 | 本机装 Blender 3.6+ + Blender 插件 + MCP 客户端配置 |
| 4 | GamRefMCP（公开侧对应 game-ui-ux 规范库） | 游戏 UI 规范知识型 MCP/Skill | 提供商业游戏 UI 层级树、锚点/容器、安全区、九宫格拉伸、按钮反馈与设计 Token，约束 AI 别套网页紫蓝玻璃拟态 | 挂载知识型规范包；不依赖游戏引擎 |

> 说明：第 4 个在公开开源生态对应的是 `game-ui-ux` 一类 gamedev skill（锚点/缩放/安全区/焦点/事件驱动 HUD 规范）；视频名「GamRefMCP」属引流包装名，未检索到同名公开仓库，接入时以公开规范 skill 为准。

## 2. 与本项目对照裁决（Three.js Web · 老太爬山模拟器）

| 插件 | 对应我们的缺口 | 本项目是否适用 | 裁决 |
| --- | --- | --- | --- |
| unityMCP | 中重度 3D/手游编辑器自动化 | **不适用**：工程是 Three.js Web，无 Unity 工程 | 不装；除非以后迁 Unity 引擎 |
| godotMCP | 2D/肉鸽原型节点自动化 | **不适用**：非 Godot 工程 | 不装；除非以后转 Godot 2D 方向 |
| blenderMCP | **角色/场景建模与贴图（当前最大画质缺口）** | **适用方向**：产物 GLB 接入现有 `loadCharacter` / 场景管线 | 本机装 Blender + blender-mcp 后使用；沙箱内无法代建 |
| game-ui-ux 规范 | HUD/菜单/结算卡的网页感、信息层级 | **适用，不依赖引擎** | 本轮直接把规范落到现有 DOM UI |

## 3. 环境现状（为什么不能在这里直接调用）

- 这 4 个都是 **MCP 服务器**，必须挂在 Claude Code / Cursor / Codex / WorkBuddy 这类本机 AI 编码客户端里，并由本机对应编辑器进程提供桥接。
- 当前运行沙箱：未挂载上述 MCP server，也未安装 Unity / Godot / Blender 编辑器；工具链不可动态接入外部 stdio MCP。因此本轮**无法实际调用**这些插件，也不伪造其产出。
- 技术栈已是 Three.js Web（vendor 本地化、离线可跑），前两个编辑器 MCP 与本工程无关。

## 4. 本机接入路线（用户侧执行）

### 4.1 blenderMCP（补角色/场景建模，优先级最高）

1. 本机安装 Blender 3.6+（或 4.x）；安装 Python 包管理 `uv`。
2. MCP 端注册（以 Claude Code/Cursor 配置为例）：`uvx blender-mcp install-addon`，在 Blender 偏好设置里启用 MCP 插件。
3. 在 AI 客户端 MCP 配置加入 blender server（命令 `uvx blender-mcp`）。
4. 让 AI 按 18 号方案第 6 节规格出模，导出 GLB 到 `assets/characters/<key>.glb`、`assets/props/<name>.glb`。

**交付规格（对齐 18 号清单，避免返工）**：
- 原点脚底中心，面朝 +Z，Y 向上；身高约 1.2–1.3m，Q 版大头短身约 1:2 头身。
- 单角色 ≤8k 三角；贴图 256×256 起步（baseColor/roughness，必要时 normal）。
- 挂点预留：髋/肩/手腕、面部（表情替换或 blend shape）、道具槽（拐/扇/杯/篮）。
- 五角色：granny 圆·暖黄·发髻围裙保温杯；climber 方·草木绿·登山杖束腿腰包；dancer 圆·玫粉·折扇飘带圆盘帽；fraud 三角·茄紫·墨镜披肩；reversed 不规则·湖蓝·歪挎包围巾。

### 4.2 game-ui-ux 规范（补界面质感，本轮已内化到代码）

- 挂载公开 `game-ui-ux` 规范 skill 到 AI 客户端；后续改 HUD/菜单/背包/技能树时，先过规范再出码。
- 本项目已落地的约束：暖色调统一、主数值加粗放大、次要信息降透明度、锚点/安全区留白、按钮按压与激活反馈、状态色分区。

### 4.3 暂不接入

- unityMCP / godotMCP：除非正式迁引擎，否则不装，避免无谓依赖。

## 5. 顶级工程师分工（MCP 链路职责）

| 角色 | 职责 | MCP 链路落点 |
| --- | --- | --- |
| Tech Lead 架构师 | 技术栈/模块边界/打包与性能预算；裁决是否迁引擎 | 决定是否启用 unity/godot MCP |
| 渲染/光照工程师 | 场景/相机/光影/材质/后处理 | blender 产出模型的材质段对接 |
| 玩法逻辑工程师 | 冻结数值/状态机/实体/坑帮/结算 | 不依赖建模 MCP |
| 美术资产管线工程师 | GLB 规格/挂点/贴图/命名/meta | **blenderMCP 主使用方**；校验导出物对齐 18 号清单 |
| QA 工程师 | 回归/冒烟/无头截图/机型兼容 | 模型接入后跑剪影测试与帧率预算 |

## 6. 本轮边界

- 已落地（无 MCP、无外部引擎）：按 game-ui-ux 规范打磨现有 HUD/菜单/结算卡；坑帮玩法闭环；场景光影密度。
- 未落地（需本机环境）：角色/场景精品建模贴图，须 blenderMCP 出 GLB 后接入；这是达到参考图成品画质的唯一路径。
