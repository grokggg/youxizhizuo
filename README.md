# 老太登山模拟器（Granny Climb）

Three.js 移动端 H5 登山小品原型。竞速 / 生存 / 广场乱斗三模式；六名差异化老太；定点道具、随机事件、本地双人同屏；坑帮、扶起、杵拐救回、快走与稳度条。

## 当前版本（v14.15）

- **当前可玩产物**：`granny-climb-web/index.html`（单文件，模型 GLB 已 base64 内联，浏览器直接打开）。
- **工程源码**：`v14-three/`（ESM + 本地 vendor three r147，含 `src/`、`tests/`、`assets/`、`vendor/`）。
- **构建脚本**：`build-web.mjs`（把 ESM 工程打包为单文件 `granny-climb-web/index.html`）。
- 数值口径、角色特性、双模式/广场结算与冻结参数见 `design-contract.json` 与 `docs/`。
- **接手必读**：先读 `v14-three/AGENTS.md`（首读顺序、冻结铁律、交付门、当前交接基线与 P0 排查项）。

## 目录

| 路径 | 说明 |
| --- | --- |
| `granny-climb-web/index.html` | 当前最新可玩原型（v14.15 单文件产物） |
| `v14-three/` | v14 Three.js 工程源码、vendor、资产与 v14 回归测试 |
| `build-web.mjs` | ESM → 单文件打包脚本 |
| `versions/` | 历史版本快照（W1 基线/纠偏/优化、W2、v3–v13） |
| `docs/` | 各轮迭代记录（01–17）与接手诊断 |
| `tests/` | 状态机 / 节奏回归脚本（Node 直跑，v3–v13） |
| `shots/` | 早期关键截图；`shots/reference/` 为参考图 |
| `StabilityManager.cs` / `TouchInputController.cs` | 早期 C# 规格参照（稳度状态机 / 触屏输入） |
| `design-contract.json` | 冻结规则、参数、测试与产物契约 |

## 版本索引

| 版本 | 要点 |
| --- | --- |
| W1 试玩版 | 初版灰盒原型 |
| W1 纠偏 / 优化 | 冻结核心循环、UI 与节奏微调 |
| W2 | 场景与角色升级 |
| v3–v7 | 高山风格、自动/手动、节奏提速、摔倒表现博弈 |
| v8 | 摔倒表演、失衡分级、步态与镜头反馈 |
| v9 | 五角色特性、双模式、道具事件、本地双人 |
| v10 | 半球光照 / 天空层次 / 环境植被 / 角色细化 |
| v11 | Q 版圆润卡通造型、明快配色、Toon 着色 |
| v12 | 移动端菜单可滚动、窄屏不裁切、按钮可达 |
| v13 | 人物造型比例收紧、小狗崩溃修复 |
| v14.14 | Three.js 引擎迁移；首批 CC0 低模老太 GLB 接入（网格 + 骨骼动画 + 换肤 + 占位回退）；广场乱斗 / 拆件换装 / 道具桩事件节奏 |
| v14.15 | P0 真机点击链路加固（onclick → 指针点击桥 pointerdown/up 判定，webview 不再依赖合成 click）；结算页「再来一局」ReferenceError 崩溃修复；触摸语义与构建脚本可移植化 |

## 已知遗留（待后续迭代）

- ~~**P0 真机点击**~~（v14.15 已修）：根因为按钮依赖 webview 合成 click 被吞，已改为指针点击桥统一接管（详见 `v14-three/19_v14_Three工程迁移记录.md` §4.17）；无头触摸等价 QA 15/15 通过，**仍待真机（微信 X5 / 系统 Chrome）复验**。
- 当前模型为纯色分件低模、无 PBR 贴图；摔倒/杵拐/扶起/趔趄仍回退程序姿态；六名角色共用一套模型换色；背景为纯几何摊位与平地，无场景 GLB。
- 更高品级人物/场景资产需外部提供，管线 / 槽位 / 回退已就绪，换文件即生效。

## 测试

```bash
node v14-three/tests/state-machine.v14.test.js   # v14 回归：166 通过 / 0 失败
```

各历史版本对应 `tests/state-machine.v*.test.js`；`sim-run.v9.js` 为三策略 × 五角色 × 双模式节奏复核。
