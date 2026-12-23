# CONTRACT16 · v16 交付契约（下一批三项体验优化）

## 1. 交付物
- `index.html`：单文件发布产物，零外部引用，253.4 KB。
- `index.src.html` + `build_single.py`：源模板与构建脚本（`?v=16`）。
- `js/config.js` / `js/characters.js` / `js/engine.js` / `js/render.js` / `js/audio.js` / `js/main.js` / `css/style.css`：源码。
- `GAME_DESIGN.md` §24、`CONTRACT16.md`：设计与契约。
- 测试：`v16_logic_test.js`（artifact）、`v16_e2e_test.py`（artifact）。
- 截图：`qa-shots/v16_01_aim_head.png`、`v16_02_matching_honest.png`、`v16_03_menu_honest.png`、`v16_04_portrait_rotate.png`。

## 2. 新增规则（v16，均为体验优化、不堆规则）

### D7 精准落点命中部位预测
- `GameEngine.prototype.predictImpact(vx, vy, owner)` → `{ pts, impact }`，`impact = null | { part:'head'|'body'|'leg', x, y }`。
- 物理与命中判定与 `updateSpear()` 完全同源：`stepSpear(s, G.wind)` + `segDistPoint(px,py,s.x,s.y,opp.x,opp.{headY,bodyY,legY}) <= R + SPEAR_RADIUS`；出手点 `ownerP.footY - THROW_Y_OFFSET`。
- 命中即提前终止并返回命中点；落地/越界终止；对手 `hp<=0` 时不产生命中预测。
- `updateAim()` 写入 `a.impact`；`computeTrajectory()` 复用 `predictImpact().pts`；`throwSpear()` 清空 `a.impact`。
- `drawAim()` 仅玩家侧渲染：head → 金色主线 +「爆头」徽章，body/leg → 青绿主线 +「命中」徽章，miss → 原落点圆环；命中时轨迹终点即真实命中点。**AI 不使用预测，公平性不变。**

### D6 匹配文案诚实化
- 菜单：「在线匹配 / 匹配智能对手 · 本地模拟」。
- 匹配页：「快速匹配 / SIMULATED MATCHMAKING · 本地模拟」「正在匹配智能对手，模拟在线对战流程」「匹配智能对手中，请稍候…」「SPEAR DUEL · 本地模拟匹配 · 无需联网」。
- 结算缎带：「掷枪对决 · SPEAR DUEL」；页面标题去「全球对决」。
- ONLINE 模式状态机、匹配动画、昵称池、AI 对手逻辑完全不变。

### D4 竖屏一键横屏引导
- `#rotate-tip` 结构：`.rt-title`「请横屏游玩」+ `#rotate-btn`「一键横屏」+ `.rt-sub`「或手动旋转设备 · 横屏距离更远、手感更佳」。
- 点击按钮：初始化音频 → 尝试 `requestFullscreen()` → `screen.orientation.lock('landscape')`；不支持或失败则提示「请手动旋转设备」，2.6s 后恢复「一键横屏」。

## 3. 不变项（v15 契约）
横屏 1334×750、同时互投、滑动一次投 1 支、单轮最多 3 连发、投空 2 秒补满、未投空不回补、12 血、三局两胜、每局随机高台（可同高/高低轮换）、部位伤害、4 角色与特技、3 场景、风力、金币连胜、音效名、PAUSED 暂停/重开/返回主页与失焦自动暂停、飘字错峰、换台单提示、评级三因子、命中冲击环、机制已删（无连击/绝境）、零帧起手、固定 60Hz 步长 + 渲染插值、单文件零依赖发布。

## 4. 验收
- 逻辑测试 158/158（连续 5 次稳定）：含四种预测结果与真实投掷逐一严格一致。
- 浏览器 E2E 26/26：真实拖拽产生爆头预测并实际命中头部；竖屏按钮可见可点；v15 全量回归；零外链、无 4xx、无运行时错误。
- 帧率：激烈场景稳定 60 FPS（avg 16.67ms / P95 16.7ms / max 16.8ms）。

## 5. 发布状态
v16 已发布至线上（稳定链接 `https://abd7fb053436cec20.app.workbuddy.host/?sharecode=OVIX5C4QL3`），覆盖 v14。线上实测 HTTP 200、259375 bytes 与本地单文件一致、零外链、标题为 v16；对线上链接运行 E2E 26/26 全通过，含真实拖拽爆头预测并命中、竖屏一键横屏与 v15 全量回归。
