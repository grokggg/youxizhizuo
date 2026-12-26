# 19 · v14 Three.js 工程迁移记录（路线 B · P0 引擎骨架与玩法迁移）

- 状态：**P0 骨架 + P0.5 引擎深化 + P0.6 坑帮玩法闭环 / 场景光影升级已完成并回归通过**；可在静态服务器下运行。
- 上位契约：`16_风格与玩法契约_v1.md`、`v14-three/18_路线B工程分工方案.md`；冻结数值/状态机口径零改动。
- 最后更新：2026-12-25

## 1. 背景与决策

用户选定路线 B：脱离原生 WebGL 程序化低模，迁移到 **Three.js 引擎 + 精品 GLTF 资产 + PBR/卡通材质 + 实时光影**。v13 的手写 Mesh、矩阵、Toon 着色器不再保留；玩法逻辑（配置/状态机/实体/输入/结算）原样迁移，渲染层重写。

## 2. 工程分工（对应 18 号方案）

| 角色 | 模块 | 本轮产出 |
| --- | --- | --- |
| Tech Lead | `index.html` / `vendor/` / importmap | 工程目录、ESM 划分、three r160 本地 vendor、离线可跑 |
| 玩法逻辑 | `config.js` / `state.js` / `entity.js` | 冻结数值、状态机、实体移动/耐力/技能/道具/事件，口径与 v13 一致 |
| 渲染光照 | `engine.js` / `world.js` / `avatar.js` | 斜俯跟随相机、夕阳三点光、暖雾、PCFSoft 柔影、PBR 占位角色与场景 |
| 资产管线 | `avatar.js` `loadCharacter` / `assets/` | GLTFLoader 接入位、占位几何体、资产清单见 18 号方案第 6 节 |
| QA | `tests/state-machine.v14.test.js` | 83 断言全绿；无头渲染截图验收 |

## 3. 模块边界

- `config.js`：F / CHARACTERS / MODES / ITEMS / EVENTS / MOVEMENT / COMFORT_PRESETS / TERRAIN_SEGMENTS / groundY（纯数据，可被 Node 测试引用）。
- `state.js`：StabilityManager / Tracker / BestRecord / FEATURE_HOOKS。
- `entity.js`：Entity 玩法更新 + `updatePose` 姿态数据输出；不 import 渲染引擎。
- 渲染层（engine/world/avatar）只读取实体输出的 `_body`/`pose`，不反改数值。

## 4. 本轮落地内容

- 引擎：Three r160，ACES 色调映射，SRGB 输出，PCFSoft 阴影，像素比上限 2。
- 光照：夕阳平行主光（暖金、投影）+ 半球环境光（暖褐→暖金）+ 正面补光 + 暖色轮廓光；距离雾暖橙粉。
- 相机：斜俯跟随领先者，低通插值防晕；镜头稳定，摇摆只作用于角色身体。
- 场景：土路两段（平路/坡段）、参照横线、残雪/碎石、两侧坡地、三层远山、云团、裸岩、灌木/草/野花、道具桩。
- 角色：Q 版胶囊/球体占位，含躯干/头/发/五官/围巾/背包/四肢/双拐与软阴影贴片；肢体 pivot 可摆动。
- 输入/UI：键盘 + 摇杆 + 四键，菜单三步骤、HUD、结算与本地纪录沿用 v13 文案与口径。

## 4.5 P0.5 引擎层表现深化（纯代码可推上限，未接真实资产）

- 角色造型：大头短身比例；躯干/头/四肢/双拐分 pivot；立体五官（眉/眼白/瞳/鼻/腮红/嘴）；待机呼吸起伏与头微摆。
- 五角色强特征配件（剪影可辨，P1 由模型替换）：granny 围裙+保温杯、climber 腰包+束腿环、dancer 圆盘帽+飘带、fraud 墨镜+披肩、reversed 歪挎包+偏侧围巾。
- 场景：暖黄绿坡地降饱和提亮，拉开远近层次；沿路补木箱/果蔬筐集市装饰；灌木/草/花暖调。
- 灯光/镜头：夕阳暖金主光 + 半球 + 补光 + 轮廓光；相机右后上方斜俯，角色身体/头部朝镜头侧转微露侧脸。
- **镜头结论（已实测）**：追尾前进视角下，无论相机侧偏多少，角色正面始终朝前进方向；侧偏过大会把角色挤出画面。露正脸/表情需 P1 模型正面资源 + 侧前视角或回头动作，本轮不在代码层硬扭。

## 4.6 P0.6 坑帮玩法闭环 + 场景光影

- **互坑（竞速为主，坑要轻）**：双人同屏碰撞判定（x/z 半径 0.55），前冲方为主动方，被动方被推挤并下探稳度；按角色倾向倍率受伤（偏帮 granny/climber ×0.7、中性 dancer ×1.0、偏坑 fraud/reversed ×1.4）；同一对实体 1.2s 冷却，摔倒不淘汰。
- **互助（生存为主，帮有奖）**：靠近倒地队友停留满 0.6s 触发扶起，起身稳度置 20（沿用救回口径），扶起方累计好感（helpCount）；被扶起方打 helped 标记。
- **称号结算**：按局内统计给称号——扶起 ≥2「最佳搀扶」、主动坑 ≥3 且被坑 ≤1「最佳碰瓷」、被坑 ≥3「最坑队友」；双人局结算卡展示双方名次与称号。
- **新增参数**：`config.js` `SOCIAL`（碰撞/扶起/倾向倍率），只加新参数，不碰 F 冻结公式与阈值。
- **场景光影**：夕阳主光压低角度、色转金橙；背景/雾粉橙；路边补条纹遮阳棚摊位、成排货箱果蔬与灌木，远近分层。
- **开源模型评估（未采用）**：沙箱可联网下载 Khronos 示例 GLB（Duck/Fox 等），但均为动物/素人低模，与"老太"主题违和，骨骼动画也无法对接现有姿态，故未接入；占位仍用几何体。

### 4.6 v14.1 · 游戏 UI 暖色规范 + MCP 插件路线（2026-12-25）

- **背景**：用户转发抖音视频「AI 做游戏 4 个插件」（unityMCP / godotMCP / blenderMCP / GamRef 规范库），要求配合执行。已核实四者均为 MCP 服务器，须挂本机 AI 编码客户端并连对应编辑器；当前沙箱未挂载这些 server、也未装 Unity/Godot/Blender，工具链不可动态接入外部 MCP，故本轮无法实际调用，详见 `20_MCP插件对照与接入路线.md`。
- **裁决**：unity/godot MCP 与 Three.js Web 工程无关，不装；blenderMCP 对口建模缺口（须本机装 Blender 后出 GLB）；UI 规范库不依赖引擎，本轮内化到现有代码。
- **UI 规范落地（本轮已改，仅样式/层级，不动玩法与数值）**：
  - 去掉冷蓝紫玻璃拟态，统一暖色 Token（深棕面板、金棕主强调、暖米数值、金亮描边），对齐夕阳场景。
  - 信息层级：主数值加粗提亮，次要行降透明度；按钮按压/激活反馈保留并换暖色；结算卡/菜单/快捷键组统一圆角与描边。
  - 刘海屏安全区：顶部/底部留白按 `env(safe-area-inset-*)` 自适应。
  - 状态语义色保留：稳度五档绿/黄/橙/红；评级 S 金 / A 绿 / B 橙 / C 灰。

### 4.7 v14.2 · 渲染观感提质（卡通描边 + 暖调氛围，2026-12-25）

- **边界**：不改 F 冻结数值、状态机、碰撞/扶起/称号逻辑、输入与 HUD 数值；不迁引擎、不转 2D、不引入重型全屏后处理（vendor 仅本地化 three/GLTFLoader/BufferGeometryUtils，660 性能优先）。
- **渲染（engine.js / index.html）**：夕阳暖橙统一，轮廓光强化；ACES 曝光 1.12；雾色近中远调整；CSS 径向 vignette 暗角聚光角色（零渲染成本）；阴影保持 1024 PCF 软阴影。
- **角色（avatar.js）**：主要部件（头/躯干/四肢/鞋/背包）加轻量反向壳描边（BackSide 共享几何体，深棕轮廓）；五角色发色区分；眼神高光点；五官/配件沿用既有结构。
- **场景（world.js）**：路面斑驳杂色、参照横线放宽间距并柔化；远山雪顶分层压顶；两侧坡地转暖橄榄褐；摊位/植被暖调保留。
- **性能口径**：描边壳只加在主要实体，五官与小配件不加；双人局额外 draw call 可控，目标骁龙 660 稳 30 帧。

### 4.8 v14.3 · 协作互助闭环（保温杯共享 / 掉队提示 / 结算高光，2026-12-25）

- **边界**：不改 F 冻结公式与阈值、状态机、碰撞/扶起/称号逻辑；新增 `COOP` 参数段，互助均为纯增益反馈。
- **保温杯共享（契约 4.3）**：拾取保温杯时，身边未淘汰队友按 `BOTTLE_STAM×0.5` 回补耐力，不超上限；淘汰/完赛者不分。
- **掉队提示（契约 4.3）**：双人局领先者与未完赛落后者拉开 ≥15m，气泡提醒"队友掉队啦，等等 TA"，6s 冷却；领先者完赛后不再提示。
- **结算高光（契约 4.5）**：结算卡新增"最快速度"行；实体累计局内最高速度；称号与双方名次沿用既有链路。
- **代码落点**：`social.js` 新增 `shareBottle/checkLag`；`entity.js` 记录 `maxSpeed`；`main.js` 拾取共享 + 掉队编排；`ui.js`/`index.html` 结算高光行；`config.js` 新增 `COOP`。
- **测试**：新增 7 项断言（共享回补 15、不超上限、淘汰不分、掉队触发/距离不足/完赛不提示）。

### 4.9 v14.4 · AI 协作规范沉淀（2026-12-25）

- **背景**：调研 2026 年公开的顶尖游戏开发 AI 协作实践，沉淀为本工程规则，避免后续每轮对话重新推断上下文与口径。
- **新增文件**：`21_AI协作规范与提示词模板.md`（五段式模板、五类场景示例、证据标签、DoD、反模式、二次意见评审包、差距对照）；`AGENTS.md`（会话首读规则与交付门）。
- **落地约束**：冻结口径不改、纯逻辑可测、不引依赖、范围限定、证据标签、独立 QA 复核；交接按 DONE/HALF-FINISHED/NEXT/CHANGED/PROOF/NOT TESTED 六段写回本文档。
- **代码改动**：本轮仅工程规范文档，无玩法/渲染代码变更；回归沿用 108 断言。

### 4.10 v14.5 · 程序化状态表情系统（2026-12-25）

- **observed（现状）**：占位角色所有状态共用同一张脸，命中契约 3.7 红线项"表情缺失，所有状态同一张脸"；面部节点（眉/眼/高光/嘴）已挂在 `head`，但 `applyPose` 未按状态驱动。
- **designed（设计）**：新增纯逻辑映射 `src/face.js` 的 `resolveFace(flags)`，按优先级返回表情 key：摔倒 > 碰瓷 > 趔趄 > 被扶起 > 领舞 > 走路 > 待机；表情表现层在 `avatar.js` 的 `FACE` 表落地（眉旋转 / 眼缩放 / 嘴型与高度）。不新增玩法数值，实体只新增纯表现计时器 `faceHappyT`（被扶起安心窗口 1.5s）。
- **changed（代码落点）**：
  - `face.js`（新建）：`resolveFace` 纯函数，Node 可直测，不依赖 Three。
  - `avatar.js`：收集面部节点到 `av.face`；`applyPose` 增 `ent` 参数，按实体标志位调 `applyFace`；`FACE` 表覆盖 idle/walk/stagger/fall/fraud/rescued/joy 七种。
  - `entity.js`：`faceHappyT` 构造与递减；`social.js` `tryRescue` 扶起时置 1.5s；`main.js` 调用 `applyPose` 透传实体。
  - `index.html`：内联 SVG favicon，消除 favicon 404 误报。
- **tested（回归）**：`node tests/state-machine.v14.test.js` → **116 通过 / 0 失败**（新增 8 项表情映射断言：优先级、碰瓷、趔趄、安心、大笑、走路、待机、空入参兜底）。
- **proof（证据）**：无头单人/双人 swiftshader 截图 `ERRORS none`；双人局碰撞 `bumpCount/hateCount` 累计正常，无 pageerror。截图 `shot_v14_walk.png` / `shot_v14_duo.png`。
- **next（遗留）**：被坑错愕/不服、救人热心得意两种表情未覆盖；当前追尾视角面部不可见（见遗留 1），表情视觉验收需待 P1 露脸视角/正面建模；占位模型表情仍为几何体叠加，非贴图骨骼表情。

### 4.11 v14.6 · 表情补全 + 触感反馈（2026-12-25）

- **observed（现状）**：契约 3.3 表情表 8 态中尚缺"被坑错愕不服""救人热心得意"；输入层松手后摇杆轴向残留导致短滑；动作键无触屏震动反馈；hold 键按压缺视觉态。
- **designed（设计）**：新增纯表现参数段 `FEEDBACK`（只增不改 F 冻结公式）；表情计时器 `hurtFaceT/helpFaceT` 为表现计时，非玩法数值；触感滤波在输入层，不改实体速率/耐力/状态机。
- **changed（代码落点）**：
  - `config.js`：新增 `FEEDBACK`（摇杆回中速率、三档震动时长、三档表情窗口）。
  - `entity.js`：新增 `hurtFaceT/helpFaceT` 字段与递减。
  - `social.js`：碰撞被动方置 `hurtFaceT`；扶起时救人方置 `helpFaceT`、被扶起方置 `faceHappyT`（沿用 `RESCUED_FACE_T`）。
  - `face.js`：`resolveFace` 扩展 `hurt/help` 优先级 fall>fraud>stagger>hurt>help>rescued>joy>walk>idle。
  - `avatar.js`：`FACE` 表补 `hurt/help`；`applyPose` 透传 hurt/help 标志。
  - `input.js`：`pulse()` 震动 helper（无 vibrate API 安全跳过）；`_joyReturn` 松手平滑回中；`bindHold` 按压切 `.down`；`poll` 接 dt。
  - `main.js`：bump/rescue 事件触发对应震动；挥拐/举拐点按触发轻震；`poll(game, dt)`。
- **tested（回归）**：`node tests/state-machine.v14.test.js` → **131 通过 / 0 失败**（新增：被坑/救人表情映射与优先级、碰撞/扶起表情计时器置位、FEEDBACK 参数正值断言）。
- **proof（证据）**：无头单人/双人截图 `ERRORS none`；临时脚本 `_check_face.mjs` 实测双人局 fraud 被坑后 `hurtFaceT=1.3`（窗口 1.4s 已流逝），救人方/被扶起方计时器链路真实生效；双人碰撞 `bumpCount/hateCount` 累计正常。截图 `shot_v14_walk.png` / `shot_v14_duo.png`。
- **next（遗留）**：共攀难点路段邻近增益属新玩法数值，需过数值评审并经拍板后再做；结算分享卡图片/高光片段无后端；角色精品 GLB 仍是 P1 外部资产缺口（见遗留 2）。

### 4.12 v14.6-web · 在线测试版单文件发布（2026-12-25）

- **observed（现状）**：v14.6 为 ESM 多文件 + 本地 vendor three r160，file:// 不可开、需静态服务器，手机端无法直接上手；用户需要可点开的在线测试入口。
- **designed（方案）**：按 html 本地链路构建自包含单文件 `granny-climb-web/index.html`（74.3KB）；业务 11 个 src 按依赖序拼接，去除 import/export；Three 改走白名单 jsDelivr r147 UMD 全局 `THREE`；GLTFLoader 去掉（占位回退）；`outputColorSpace` 兼容为 r147 `outputEncoding/sRGBEncoding`。
- **changed（落点）**：临时构建脚本 `build-web.mjs`（不交付）；产物 `granny-climb-web/index.html`；发布为独立 HTML 应用。
- **tested（回归）**：本地 swiftshader 无头单人/双人自测 `ERRORS none`，开局/走路/碰撞/表情计时器链路正常；线上真实环境加载成功，`started/players/stab` 读取正常，场景渲染无黑屏。线上控制台 401 与 slardar 监控 CORS 为容器包裹层上报，与游戏代码无关。
- **proof（证据）**：`shot_web_walk.png` / `shot_web_duo.png` / `shot_online.png`；发布 release 状态 finished。
- **next（遗留）**：r147 颜色管理与 r160 存在轻微色调差异（偏亮），后续 P1 接精品资产时统一调校；单文件版未含 Node 测试（测试仍在 v14-three 仓库跑）；线上版为占位几何体，精品建模缺口同遗留 2。

### 4.13 v14.6.1 · 菜单开始按钮小屏可达性修复（2026-12-25）

- **observed（缺陷）**：用户反馈手机端选完人物后点不动"开始爬山"。无头复现定位：`.menu-card` 原为整卡 `overflow-y:auto`，人物页 5 个选项在手机单列把卡片撑高，底部 `.menu-nav` 按钮被挤到滚动区外；375×667 双人 P1 页按钮 bottom=718 已超出 vh=667，不主动上滑就点不到（桌面/大屏视口高够，未暴露）。
- **designed（方案）**：不改冻结数值与状态机。菜单卡片改 flex 纵向列：标题/步骤固定，`#menuOptions` 选项区 `flex:1 1 auto; min-height:0; overflow-y:auto` 独立滚动，`.menu-nav` 与 `.menu-hint` `flex:0 0 auto` 固定底部，按钮恒可达；选项区 `touch-action:pan-y`。双人 P1 按钮文案由"开始爬山"改为"下一步 · 选 P2"，避免误判为卡死。
- **changed（落点）**：`index.html` 菜单卡片/选项/导航 CSS；`src/ui.js` renderMenu 开始按钮文案分支。
- **tested（回归）**：状态机 **131 通过 / 0 失败**；360×600、375×667 视口单人/双人 P1/P2 按钮 `bottom<=vh` 全部 ok=true，无 pageerror；线上复用 app_17mnna2sb7c 重新发布，release finished，真实环境菜单→选人物→开局 STARTED=true。
- **proof（证据）**：`granny-climb-web/_menu_single.png`、`_repro_duo.png`、`_online_fix.png`；新 release_id 7723086974773791704。

### 4.14 v14.7.0 · 视角端正化 + 动作键输入层加固（2026-12-25）

- **observed（缺陷）**：用户反馈①按键点哪个都剧烈摇晃随后倒地；②视角偏斜、要正常视角。无头探测：单次挥拐 -14、举拐 -13 属正常扣减，但动作键无连点冷却（重复手势/连点会连续扣稳度，档位掉到 2/3 后身体摇摆加剧，归零摔倒）；按住键状态由回调直写实体，松手/丢捕获事件漏发时存在卡住持续掉稳度的风险；相机 `side=0.9` 横向侧偏，画面歪斜。
- **designed（方案）**：不动冻结速率/档位/状态机。
  - 相机：`engine.follow` 去掉横向侧偏（side 0.9→0），back 3.2→3.5、height 3.8→3.1，改正后方略高标准第三人称跟随，lookAt 前移 2.5。
  - 输入层：`Input` 内部维护 `_hold{fast,cane}`，bindHold 改为按 key 写内部状态，`lostpointercapture` 兜底复位；bindTap 按 `FEEDBACK.TAP_CD`(0.22s) 节流，间隔内重复手势不再二次扣稳度；桌面 J/K 动作键同间隔节流；poll 合并键盘与内部 hold 写入实体。
  - 窄屏按钮热区统一到 62–64px、间隙 8px，避免相邻误触。
- **changed（落点）**：`engine.js` follow；`input.js` hold/节流/poll；`main.js` 绑定签名与调试出口暴露 input；`config.js` 增 FEEDBACK.TAP_CD；`index.html` 窄屏按钮尺寸；测试补 TAP_CD 断言。
- **tested（回归）**：状态机 **132 通过 / 0 失败**；390/360 宽无头复测：开局稳度 100 稳定，连点挥拐被节流不二次崩值，hold 状态正确置位、杵拐回稳生效，相机居中道路对称，按钮不重叠不贴边，无 pageerror。
- **proof（证据）**：`granny-climb-web/_probe_view.png`、`_small_view.png`。

### 4.15 v14.8.0 · 操控跟手 / 角色转身 / 几何比例瘦身（2026-12-25）

- **observed（缺陷）**：用户反馈①美术太 Q 版、人物臃肿要精细；②方向发死、来回移动不灵活；③误以为全员偶尔反向。实测定位：代码层反向仅挂 `reversed`（非反向角色 `revT` 恒 0、`revActive=false`，未误触）；体感"反向/发死"来自横移系数偏低（0.7）、加减速同速导致换向有惯性残留，且角色模型身体固定 `BODY_YAW` 不随移动转身，朝向看起来僵。
- **designed（方案）**：
  - 操控（MOVEMENT 手感参数，不碰 F 冻结速率/档位）：DEADZONE 0.12→0.10、LATERAL_K 0.7→0.95、ACCEL_ON 6.5→9.0、ACCEL_OFF 4.0→7.0；entity 区分有输入/衰减两档趋近速率，松键更快收住，减少滑步残留。
  - 朝向：entity 增 `yaw`，updatePose 按水平速度 `atan2(velX,velZ)` 平滑转身（静止保持朝向）；applyPose 套到 `root.rotation.y`，身体侧脸偏移保留。
  - 几何比例瘦身：头围/躯干围度收窄、四肢加长、肩宽与配件内收，五官随头骨内收；属程序化占位几何精修。
- **changed（落点）**：`config.js` MOVEMENT；`entity.js` 双档趋近 + yaw 朝向；`avatar.js` 几何体比例与朝向套用；测试同步手感参数断言。
- **tested（回归）**：状态机 **132 通过 / 0 失败**；无头复测：前/后/左/右速度方向全对，横移 velX 0.18→0.41，非反向角色 revT 恒 0；移动朝向 yaw 前右 +23°、前左 -15° 跟随正确，无 pageerror。
- **遗留（客观边界）**：人物仍为程序化拼接占位几何，瘦身仅改善比例；真正精品卡通人物需接入外部 GLB 模型（`avatar.js loadCharacter` 管线预留），沙箱无建模工具，此缺口不变。

### 4.16 v14.8.1 · 后视图左右镜像修正（hotfix，2026-12-26）

- **observed（缺陷）**：用户反馈所有角色左右仍反向。根因经相机矩阵实测坐实：相机在角色正后方朝 +z 看，右手系下屏幕右方向 = 世界 **-x**（`camera.right=(-1,0,0)`，世界 +x 点投影 NDCx=-1.7 落屏左）；而实体横向映射 `tVX=ax*cap*LATERAL_K` 直接把屏幕右(ax+)映射到世界 +x，导致推右跑到屏幕左。上一轮仅核对速度数值符号、未核对屏幕投影映射，漏判。
- **designed（修复）**：`entity.js` 横向位移改为 `tVX=-ax*cap*LATERAL_K`，与后视图屏幕镜像对齐；纵向 z 映射不变。reversed 发作期 `ax/ay` 整体取反的逻辑保持自洽，仅反向执念周期反向；碰撞相对推挤、风事件横向推挤为对称/相对方向，不随本次镜像改动。
- **changed（落点）**：`entity.js` 横向映射符号；`main.js` 调试出口暴露 engine；测试新增左右映射与 reversed 发作反向断言。
- **tested（回归）**：状态机 **136 通过 / 0 失败**；无头复测：推右 velX<0（屏右）、推左 velX>0（屏左）、前进 velZ>0、后退 velZ<0；普通角色 revActive=false；reversed 发作期推右 velX>0（反向）。移动截图朝向与屏幕方向一致。

### 4.17 v14.15 · 真机点击链路加固 + 结算页崩溃修复（P0，2026-12-26）

- **DONE**：
  1. **P0「手机 webview 内菜单/按键点不动」根因定位**：菜单与结算全部按钮走 `el.onclick`，依赖浏览器在触摸后**合成 click**；`index.html` 全局 `touch-action:none` + `user-scalable=no` + 首点被 focus 抢占，使合成 click 在安卓 webview 内被吞。对照证据：摇杆/动作键走 `pointerdown` 一直可用，唯独 `onclick` 系按钮失效——正好卡在合成 click 这一环（桌面无头点击正常，故历史排查未复现）。
  2. **新增 `installPressBridge()`（input.js）统一指针点击桥**：捕获阶段监听 `pointerdown/pointerup`，位移 ≤12px 且时长 ≤900ms 判定为 tap，直接调用元素 `onclick`；随后 600ms 内同手势合成 click 在捕获阶段被 `stopPropagation` 吞掉，消除双触发；`pointerdown` 时顺带 `focus({preventScroll:true})` 解决首点焦点抢占；键盘回车（`detail===0`）仍走原生 onclick，不破坏可达性。`main.js` 在 `new UI(game)` 前装桥，一处生效、覆盖全部现有与后续新增按钮，**未逐处改写 ui.js 绑定**。
  3. **修复结算页崩溃（真实 bug）**：`ui.js` `$("again").onclick` 回调内引用未声明的 `g`，点击「再来一局」必抛 `ReferenceError`，玩家永久卡在结算页无法重开；补 `const g=this.game`。
  4. **触摸语义加固（index.html）**：`#menu` 显式 `pointer-events:auto`；可点层统一 `touch-action:manipulation`、禁长按选中/`-webkit-touch-callout`、`:active` 即时亮度反馈。
  5. **构建脚本可移植化**：`build-web.mjs` 原硬编码旧环境绝对路径（`/home/user/Doubao/...`）已改为按 `import.meta.url` 定位，任何人 clone 后 `node build-web.mjs` 可直接出包。
- **CHANGED**：`src/input.js`（新增 `installPressBridge` 导出）、`src/main.js`（导入 + 启动装桥）、`src/ui.js`（again 崩溃修复）、`index.html`（触摸语义 CSS）、`build-web.mjs`（路径可移植）、`granny-climb-web/index.html`（v14.15 单文件重建，1705KB）。冻结项全部未动：`config.js` `F` 段公式/阈值、状态机迁移、公共方法签名、手感参数。
- **PROOF**：
  - 回归 `node tests/state-machine.v14.test.js` → **166 通过 / 0 失败**（与 v14.14 基线一致）。
  - 新增无头真机等价 QA（Pixel 类视口 390×844 / `hasTouch` / `isMobile`）**15 用例全绿**，覆盖：完整 tap 全流程（模式→人数→角色→开局→结算→再来一局）、**模拟 webview 吞 click（只派发 pointerdown/pointerup、不发 click）菜单仍逐级推进**、60px 滑动不误触选项、桌面单击仅前进一步（无双触发）、360×600 小屏开始按钮完整在视口内（bottom 545 < vh 600）、全流程 0 pageerror。
  - **ESM 源（8123）与单文件产物（8124）两套均 15/15 通过**，证明发布物与源码行为一致。
  - 无头截图 5 张覆盖受影响界面：`shots/v1415-01-menu-mode`、`-02-menu-char`、`-03-ingame`、`-04-result`、`-05-menu-small360`。
  - 包体 1705KB ≤ 25MB 门限。
- **HALF-FINISHED**：本轮验证为无头 Chromium 触摸事件模拟，**尚未在真实安卓 webview（微信 X5 / 系统浏览器）实机回归**；如需彻底对齐，仍需真机点一遍菜单与动作键。
- **NEXT**：真机（微信内置浏览器 + 系统 Chrome）实测并回报；若仍有异常，按 build 日志中的 `[pressBridge]` 捕获回调内异常；P1 承接 v14.14 的 GLB 精品化（PBR 贴图、摔倒/杵拐动效、分角色模型）。
- **NOT TESTED**：iOS Safari/微信 iOS 未测；多点同时触控（仅锁首个 pointerId）；无障碍读屏（仅保留键盘回车路径）；低端安卓真机帧率未复测。

## 5. 验收结果

- 状态机回归：`node tests/state-machine.v14.test.js` → **101 通过 / 0 失败**（原 83 冻结口径用例 + 18 项坑帮/扶起/称号新断言；阈值、地形倍率、挥举拐窗口、摔倒/救回/起身、耐力、五角色倍率、特性计时器、死区/边界全部对齐 v13）。
- 无头渲染（swiftshader Chromium）：菜单/游玩/行走/双人四页截图正常；`started`、玩家数、稳度/耐力/速度读取正常；双人局碰撞 `bumpCount/hateCount` 累计生效，无 pageerror（仅 favicon 404，不影响运行）。
- 截图：`shot_v14_menu.png` / `shot_v14_play.png` / `shot_v14_walk.png` / `shot_v14_duo.png`。
- **v14.1 复测**：回归仍 **101 通过 / 0 失败**；无头四页（菜单/行走/双人/结算）暖色 UI 正常，双人碰撞 `bumpCount/hateCount` 累计生效，结算卡名次与称号正常，无 pageerror（仅 favicon 404）。
- **v14.2 复测**：回归 **101 通过 / 0 失败**；无头行走/双人/菜单截图确认卡通描边、暖调氛围、地面斑驳、暗角生效；双人碰撞与称号链路无回归，无 pageerror。
- **v14.3 复测**：回归 **108 通过 / 0 失败**；无头单人/双人/结算截图正常，结算卡"最快速度"行显示，共享/掉队链路无报错（仅 favicon 404）。
- **v14.5 复测**：回归 **116 通过 / 0 失败**；无头单人/双人截图 `ERRORS none`（favicon 已内联消除），双人碰撞与称号链路无回归，表情映射 8 项断言全绿。
- **v14.6 复测**：回归 **131 通过 / 0 失败**；无头单人/双人截图 `ERRORS none`；`_check_face.mjs` 实测被坑方 `hurtFaceT` 置位、救人/被扶起方表情窗口开启；摇杆回中滤波与震动反馈为输入层表现，无 pageerror。
- **v14.6-web 复测**：单文件线上版本地无头单人/双人无 pageerror，线上真实环境开局与渲染正常；容器 401/监控 CORS 与游戏无关。

- **v14.9 广场乱斗（plaza）**：新增第三条模式 `plaza`，不改动 race/hike 山路流程。玩家 + 5 名 AI 同屏环形散开：NPC 第 0 固定护理工（仅寻路扶人、不追击，守 BAN-AI 边界）、第 1 固定遛狗奶奶（小狗围绕主人乱窜轻坑）、其余从邻家/健将/领队/碰瓷/反向执念随机。两两 `bumpBetween` 互坑、`tryRescue` 扶起、`dogBump` 小狗蹭人，分别累计出片分（撞坑 +2 / 扶起 +3 / 共享 +1）；`caregiverSeek` 护工就近寻倒地者；限时 90s 按出片分降序排名，roster 多人 HUD 实时列名/状态/分数。
  - **视觉卡点修复**：初版广场画面被巨大粉橙对顶三角铺满。经世界坐标枚举确诊：彩旗串（绳 + 小三角锥）挂在 z=-3，正好横在相机（玩家身后 back=3.5、高 3.1）镜头前方约 0.5m，小锥被近景透视放大成大三角；远山锥虽后撤但非主因。修复：彩旗移到前后围栏上方 z=±5.8、抬高 y=3.35、缩小旗面；远山进一步后撤 z=70+、半径 3.2、高度 5~7 压成地平薄剪影；广场模式相机单独拉远拉高（back=5.6、height=4.4）纳入群体。
  - **文案适配**：广场结算卡标题改"广场散场 · 出片结算"，速度行标签随模式切"出片分"。
  - **复测**：回归 **151 通过 / 0 失败**；无头 plaza 6 人同屏、护工 1、遛狗 1、AI 走动、小狗位移、互坑/扶起计分、限时结算排名、roster 渲染均正常，无 pageerror；race 山路回归截图无遮挡。单文件 101.9KB，复用 app_id `app_17mnna2sb7c` 发布 finished，线上无头进广场乱斗 6 人、角色池齐全、无遮挡无报错。

- **v14.10 拆件换装架构（对齐“瓦片/ tres 拼装，便于后续换皮”思路）**：本轮只重构架构，不改玩法数值与既有外观。
  - **角色皮肤表上移到 config.js**：新增 `SKIN_DEFAULT` 兜底；每角色配色拆成 `skin/coat/pants/shoe/hair/glove/pack/roll/scarf/accent` 槽位，后续换装/换皮只改本表对应槽位颜色，不动骨架与姿态代码。
  - **avatar.js 部件槽位规范化**：`buildPlaceholder` 内建命名 Group 槽位 `head/torso/back/legL/legR/armL/armR/accessory/caneL/caneR`，各部件材质从皮肤表取；返回 `av.slots / av.skin / av.parts`。保留 `body/breathe/head/hipL/hipR/shoulderL/shoulderR/caneL/caneR/face/_clock` 字段，`applyPose` 姿态链路零改动。新增导出 `setPartColor(av,slot,color)`（整槽改色换皮）、`setSlotMesh(av,slot,mesh)`（整槽替换网格，后续接 GLB/瓦片）。
  - **场景分组**：`buildPlaza` 物件按命名子 Group 归组 `ground/fence/stall/umbrella/bench/lamp/plant/flag/mountain/cloud`，经 `world.groups` 暴露，后续整组替换为精品场景 GLB/瓦片时只动对应组。
  - **复测**：回归 **151 通过 / 0 失败**；plaza 与 race 无头截图外观与上轮一致、无遮挡无 pageerror；广场结算排名/出片分标签/roster 正常；换装接口已随单文件打包。

- **v14.11 广场道具桩与事件节奏（补广场玩法闭环）**：只加新参数，不改冻结速率/阈值。
  - **道具桩**：`buildPlaza` 生成 8 个道具桩（保温杯/防滑鞋套/菜篮子循环），按 x/z 平面散落，挂 `item` 组；每个道具带 `x/z` 坐标与彩色台标（含浅底盘）。`pickItems` 判定拆为：山路沿用 z 通道口径，广场按 x/z 欧氏距离（`PLAZA.ITEM_RADIUS=1.1`）；拾取后的回耐力/防滑/缓冲提速分支与山路共用。
  - **事件节奏**：广场随机事件间隔单独用 `PLAZA.EVENT_CD_MIN/MAX`（5–8s，比山路 8–14s 快，便于出片）；山路节奏不变。
  - **配置**：`PLAZA.ITEM_COUNT/ITEM_RADIUS/EVENT_CD_MIN/EVENT_CD_MAX` 为新增项；测试新增道具数量/半径/事件区间/平面拾取近远断言。
  - **复测**：回归 **156 通过 / 0 失败**；广场 8 道具桩位置在活动区内、拾取判定近远生效；结算排名/出片分/roster 正常；race 山路无回归、无 pageerror。

- **v14.12 角色动画流畅化（步态动力学 / 重心转移 / 关节阻尼，纯表现层）**：不改玩法速率、档位与状态机。
  - **新增 `ANIM` 表现参数段**：步态平滑速率、步频/步幅区间、臂摆系数、重心转移侧倾、躯干扭转、起伏幅度、关节阻尼、拐杖摆幅。
  - **entity.js 步态**：起步/停步步态幅度经 `walkBlend` 平滑趋近（替代原 0/1 硬切，启停不顿挫）；腿臂按步频反相摆动；加重心左右转移（侧倾）、躯干扭转、胯部侧移、头部轻点；起伏改为随步频平滑；拐杖随对侧步摆动。**修复旧 bug：普通行走分支漏把手臂摆动值赋给 tArmL，原占位角色手臂全程垂着不摆。**
  - **avatar.js 套用**：侧倾叠加到身体 roll、扭转/胯移走 breathe 子节点、头点走 head；腿臂关节经 `JOINT_DAMP` 角速度阻尼趋近，避免起步/变向猛甩。
  - **复测**：回归 **161 通过 / 0 失败**；无头连帧采样：步态混合 0.25→0.82 平滑趋近、腿臂反相协调、重心/扭转/起伏随周期连续变化；广场与山路无回归、无 pageerror。
  - **边界**：当前占位骨架无膝/肘关节，只能把步态相位、重心、启停过渡做顺；膝肘弯折、肌肉形变需等精品模型骨骼接入。

- **v14.13 人物造型比例收紧 + 小狗崩溃修复（纯表现层，不改玩法数值/状态机）**：
  - **新增 `CHAR_PROFILE` 比例段**：头半径/头高/胸腰半径/髋高/腿臂半径与长度/肩距/鞋手半径全部抽为可调参数，集中在 config.js，便于后续微调；不碰 `F` 冻结口径。
  - **去大头臃肿**：头骨缩小、躯干胸段+收腰+下摆分层、四肢收细、下肢拉长；大腿/小腿、上臂/前臂分段，加领口、袖口、鞋头分层；配饰随新比例归位（碰瓷墨镜正确贴到头部、围裙/圆盘帽/护理马甲随胸宽收窄）。槽位名、`parts`、`setPartColor/setSlotMesh`、姿态 pivot 与 `face` 字段全部保持兼容。
  - **修复崩溃 bug**：`buildDog` 引用了 avatar.js 未定义的 `cone()`，遛狗奶奶的狗一构建即 `ReferenceError`；补 `cone()` 辅助函数后小狗正常生成（四腿/耳/尾）。
  - **调试出口**：`window.__game` 补 `avatars / dogAvatars` 映射，便于 QA 与后续逐角色截图复核。
  - **复测**：回归 **166 通过 / 0 失败**；无头广场 6 人同屏、小狗在场正常生成、无 pageerror；race 山路后视回归贴地无穿模。
  - **边界（未变）**：当前仍为程序化几何占位，面数/贴图/配件纹样/肌肉形变未达成品级；达到参考图成品人物水准的唯一路径仍是接入外部 GLB（见 18 号方案资产规格），沙箱内无法生成建模/贴图。

- **v14.14 GLB 角色管线打通（真实网格模型 + 骨骼动画，占位几何回退保留）**：
  - **DONE**：`avatar.js` 新增 `MODEL_ASSETS / FALLBACK_MODEL / MODEL_CLIPS / applyModelSkin / playClip`；`loadCharacter` 由占位回退改为真实 GLB 加载：按 mesh 包围盒稳健归一化到目标身高、底部对齐 y=0、挂 `AnimationMixer`、收集 clips；`applyPose` 新增模型分支——root 只套位置/朝向与整体倾倒，骨骼由 mixer clip 驱动，状态映射 idle/walk/run/wave，跨 clip 0.15s 淡入淡出；加载失败/缺模型回退 `buildPlaceholder`。首批接入 CC0 低模老太 `grandma.glb`（601KB，19 骨，idle/walk/run/wave/jump 五段 clip，纯色分件）；其余角色复用同一模型并按 `CHARACTERS` 配色换肤（只改主件：开衫/裤主片/鞋主片/发/肤/手，内搭与饰片保留模型原色）。
  - **CHANGED**：`main.js` `spawnAvatar` 改为异步 `loadCharacter` 回调挂载；`build-web.mjs` 单文件链路：three r147 UMD 后补引 `examples/js/loaders/GLTFLoader.js`，loader 实例化走全局 `THREE.GLTFLoader`，模型 GLB 读入后 base64 内联为 `data:model/gltf-binary`（不再剔除 loader、不再把 loadCharacter 替换成占位）。
  - **PROOF**：回归 **166 通过 / 0 失败**；8123 ESM 与 8124 单文件无头复核：6 名角色 `isModel:true`，待机/走动 clip 正常播放，无 pageerror；背面/正面截图确认五官、眼镜、腮红、开衫、裤鞋、手杖可辨识。
  - **HALF-FINISHED**：当前模型为纯色分件低模、**无 PBR 贴图**；动效 clip 仅 idle/walk/run/wave/jump，摔倒/杵拐/扶起/趔趄仍回退程序姿态；其余角色共用同一模型换色，剪影区分度有限；模型自带手持杖花未单独剥离（已并入网格）。
  - **NEXT**：替换更高品级老太 GLB（PBR 贴图、骨骼肌肉形变、摔倒/杵拐/扶起动效）；分角色专属模型与剪影配件；背景场景 GLB；真机帧率与 run clip 实测。
  - **NOT TESTED**：真机触控手感与骁龙 660 帧率；run 段 clip 切换（无头环境输入被 poll 每帧覆盖，未在浏览器内实测快走动效）；发布容器内外部 CDN（three/GLTFLoader）可达性。

## 6. 已知遗留（P1/P2 承接，不在本轮扩大改动）

1. **角色背对镜头**：追尾视角下主要见后背/头顶，面部不可见；P0.5 已实测侧偏方案受限（见 4.5），露正脸需 P1 角色建模正面 + 侧前视角/回头动作（契约 3.3 露脸红线）。
2. **模型品级**：v14.14 已接入首批 CC0 低模老太（真实网格 + 19 骨骨骼动画 + 换肤），但为纯色分件、无 PBR 贴图，摔拐/扶起动效仍回退程序姿态；精品贴图、肌肉形变、分角色专属模型与配件纹样仍待外部 GLB 替换（管线/槽位/回退已就绪，换文件即生效），纯代码程序化几何无法生成建模/贴图/骨骼。
3. 表情：契约 3.3 八态已全覆盖（待机/走路/趔趄/摔倒/碰瓷/被扶起/被坑/救人/领舞）；当前追尾视角面部不可见，表情视觉验收待 P1 露脸视角；剪影测试、配件纹样、轮廓光细化、后处理色调留待 P1/P2。
4. 工程化运行：ESM + vendor 需经静态服务器或小游戏打包；file:// 双击不加载模块（P3 打包解决）。
5. 未重建 Canvas 2D 回退（B 路线以 WebGL 引擎为前提）。
6. 契约 4.3 余下互助项待 P2：共攀难点路段（陡坡队友邻近增益，需过数值评审）；结算分享卡的图片/高光片段生成（当前仅结算文案与高光行，无后端截图能力）。保温杯队友共享、等待掉队提示已在 v14.3 落地。

## 7. 运行方式

```
cd v14-three
python3 -m http.server 8123
# 浏览器打开 http://127.0.0.1:8123/index.html
```
回归测试：`node tests/state-machine.v14.test.js`。
