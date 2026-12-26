# P1 角色资产目录

五角色精品 GLB 放这里，文件名与角色 key 对应：

- `granny.glb` 邻家奶奶
- `climber.glb` 爬山健将
- `dancer.glb` 广场舞领队
- `fraud.glb` 碰瓷专业户
- `reversed.glb` 反向执念

接入规格（原点 / 挂点 / 面数 / 材质段 / 缩放）见上级 `18_路线B工程分工方案.md` 第 6 节。
`avatar.js` 的 `loadCharacter(key, def, onReady)` 会优先加载本目录 GLB；缺失或加载失败时自动回退到几何体占位。
