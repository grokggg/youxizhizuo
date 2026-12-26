# AGENTS.md — 本工程 AI 协作规则（会话首读）

> 本文件是编码 AI 进入本工程的第一规则。完整方法论与模板见 `21_AI协作规范与提示词模板.md`。

## 1. 首读顺序（动手前）
1. `21_AI协作规范与提示词模板.md`（五段式模板、证据标签、DoD、反模式）
2. `../design-contract.json`（冻结口径、测试结果、工程边界）
3. `19_v14_Three工程迁移记录.md`（DONE / HALF-FINISHED / NEXT / 遗留）
4. 任务相关的 `src/` 文件与既有测试，再开始改。

## 2. 不可越过的铁律
- **冻结口径不改**：`config.js` 的 `F` 段公式、阈值、状态机迁移、既有公共方法签名不得改；新规则只新增参数段。
- **可测优先**：纯玩法/社交逻辑放 `social.js`/`config.js`，保证 Node 直测；引擎依赖留在渲染层。
- **不引依赖**：不加第三方库、不新增单例/服务定位器/单用例泛化框架；复用既有架构。
- **范围限定**：改动只落在声明的文件；不顺手重构、不清理无关文件。
- **证据说话**：结论标注 observed / documented / designed / tested；"工具成功"不算证据；未验证项进 NOT TESTED。
- **独立 QA**：写码角色不能自审通过；交付前过模板 E 复核。

## 3. 交付门（DoD）
- `node tests/state-machine.v14.test.js` 全绿；新增行为有独立断言（触发/不触发/边界/上限）。
- 无头截图覆盖受影响界面；无 pageerror；帧率与包体未超预算（≤25M、骁龙 660 稳 30 帧）。
- 交接按六段写回 `19` 号文档：DONE / HALF-FINISHED / NEXT / CHANGED / PROOF / NOT TESTED。

## 4. 角色分工
- 主 agent（制片）：范围、依赖、下一步。
- 玩法/系统：config / social / entity 规则。
- 工程/UI/构建：engine / world / avatar / input / ui / main。
- 美术/技术美术：场景、角色、光照、材质（GLB 规格见 `18` 号方案）。
- QA：独立复核、断言、截图、性能。

## 5. 上下文基线
Three r160 ESM 本地 vendor；移动端优先；埋点仅内存数组，不采集设备信息、不上传。详见 `21` 号文档第 2 节。

## 6. 当前交接基线（v14.14，接手先读）

### 6.1 状态
- 角色管线已接首批 CC0 低模老太 GLB（`assets/characters/grandma.glb`）：加载 → 归一化 → AnimationMixer（idle/walk/run/wave）→ 材质换肤 → 失败回退占位；源码见 `src/avatar.js`，异步挂载见 `src/main.js`。
- 回归 `node tests/state-machine.v14.test.js`：166 通过 / 0 失败；单文件产物 `../../granny-climb-web/index.html`（模型 base64 内联，约 1.7MB）。
- 本地运行：ESM 链路在本目录 `python3 -m http.server 8123`；单文件在 `../../granny-climb-web` 下 `python3 -m http.server 8124`。

### 6.2 接手首项优先排查（P0，用户已反馈）
- **手机 webview 内菜单/按键点不动**：桌面无头探测点击正常，真机/安卓 webview 无响应。先排查：① `onclick` 在 webview 首点需 focus 或被 `touch-action` 吞掉，必要时菜单也改 `pointerdown`；② `100dvh` / safe-area 把按钮挤出可视区；③ 上层透明遮罩（`#hud` pointer-events:none 链）是否截获；④ webview 缩放/双击缩放干扰。复现路径：菜单选模式 → 选人数 → 选老太 → 点开始。

### 6.3 已知素材缺口（管线/槽位/回退已就绪，换文件即生效）
- 当前模型纯色分件、无 PBR 贴图；摔倒/杵拐/扶起/趔趄仍回退程序姿态；6 人共用一套模型换色；背景为纯几何摊位/平地，无场景 GLB。
- 更高品级人物/场景资产需外部提供（外包 / AI 建模 / 用户给素材），按 `18` 号方案的面数、贴图尺寸、骨骼挂点、命名规格接入。

### 6.4 远端推送状态
- 本环境无 git 远端、GitHub token 为空（401），只能本地 commit/tag（标签 v14.12–v14.14）。归档：快照 `granny-climb-v14.14-snapshot.zip`；含完整历史 `granny-climb-v14.14-bundle.bundle`（`git clone <bundle> .` 后即可 `remote add` + `push` 到自有仓库）。

