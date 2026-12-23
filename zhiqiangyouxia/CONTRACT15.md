# CONTRACT15 · v15 交付契约（截图审视三项修复）

## 1. 交付物
- `index.html`：单文件发布产物，零外部引用，248.7 KB。
- `index.src.html` + `build_single.py`：源模板与构建脚本。
- `js/config.js` / `js/engine.js` / `js/render.js` / `js/main.js` / `js/audio.js` / `js/characters.js`：源码。
- `GAME_DESIGN.md` §23、`CONTRACT15.md`：设计与契约。
- 测试：`v15_logic_test.js`（artifact）、`v15_e2e_test.py`（artifact）。

## 2. 新增规则（v15）

### D5 对局暂停
- 状态：`GameState.PAUSED`。
- 入口：战斗右上角暂停按钮 `UI_RECTS.pauseBtn {x:1080,y:16,w:52,h:52}`；失焦（blur）自动暂停。
- 方法：
  - `pause()`：仅 PLAYING/ROUND_END 可调用；记录 `_pausedFrom`；清空瞄准态；返回 true/false。
  - `resume()`：仅 PAUSED 可调用；恢复到 `_pausedFrom`。
  - `restartMatch()`：`initMatch()` 后进 PLAYING，比分归零。
  - `quitToMenu()`：`reset()` 回 MENU。
- 冻结语义：PAUSED 下 `update()` 立即 return（G.time++ 除外）；物理/AI/平台动画/特效衰减/局计时全部停止；投掷输入被屏蔽。
- 面板按钮：`pauseResume {x:467,y:396,w:400,h:68}`、`pauseRestart {x:467,y:478,...}`、`pauseMenu {x:467,y:560,...}`。

### D1 飘字错峰
- 参数：`FLOATER_STACK_GAP=30`、`FLOATER_STACK_WINDOW=40`。
- 规则：`applyDamage()` 生成飘字时，统计同受害者（|x 差|<44）、帧龄 <WINDOW 的现存飘字 n，新飘字 y = partY-34 - n×GAP。

### D2 换台单提示
- `startNextRound()` / `finishLifting()` 不再设置「开战！」toast（toast=''，toastLife=0）。
- `renderBattle()` 升降期间（liftLeft>0 且非 LIFTING）跳过 drawToast，只画 drawLiftHint。

## 3. 不变项（v14 契约）
横屏 1334×750、同时互投、滑动一次投 1 支、单轮最多 3 连发、投空 2 秒补满、12 血、三局两胜、每局随机高台（可同高/高低轮换）、部位伤害、4 角色与特技、3 场景、风力、金币连胜、评级三因子（命中率×100+爆头×8+造成伤害×2 → S/A/B/C）、命中冲击环、机制已删（无连击/绝境）、零帧起手、固定 60Hz 步长 + 渲染插值、单文件零依赖发布。

## 4. 验收
- 逻辑测试 136/136（连续 20 次稳定）。
- 浏览器 E2E 19/19（真实鼠标点击暂停/继续/重开/返回主页、冻结、飘字错峰、换台单提示、零外链、无错误）。
- 帧率：激烈场景稳定 60 FPS（avg 16.67ms / P95 16.7ms）。

## 5. 发布边界
本次改动仅在本地。线上当前为 v14，覆盖线上需用户当轮明确授权后执行发布脚本。
