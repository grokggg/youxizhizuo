/* 临时构建脚本：把 v14-three 多文件 ESM 工程拼接为单文件可玩页（不交付）。 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));   // v14.15：按脚本自身位置定位，去掉旧环境绝对路径
const SRC = path.join(HERE, "v14-three/src");
const ASSETS = path.join(HERE, "v14-three/assets/characters");

const ORDER = ["config.js","state.js","face.js","social.js","entity.js","input.js","engine.js","world.js","avatar.js","ui.js","main.js"];

/* 模型 GLB 内联为 data URL：单文件发布不携带本地 assets 目录；base64 体积在 10MB 门限内。 */
function glbDataUrl(file){
  const p=path.join(ASSETS,file);
  if(!fs.existsSync(p)) return null;
  const b64=fs.readFileSync(p).toString("base64");
  return `data:model/gltf-binary;base64,${b64}`;
}
const MODEL_URLS = { "assets/characters/grandma.glb": glbDataUrl("grandma.glb") };

function transform(file, code){
  let c = code;
  // 删除 import 行（默认导入 / 具名导入）
  c = c.replace(/^\s*import\s+.*?from\s+["'][^"']+["'];?\s*$/mg, "");
  // 去 export 前缀
  c = c.replace(/^export\s+(class|function|const|let|var)\s/mg, "$1 ");
  if(file === "engine.js"){
    // r147 UMD 颜色管理 API 兼容
    c = c.replace("this.renderer.outputColorSpace=THREE.SRGBColorSpace;",
                  "this.renderer.outputEncoding=THREE.sRGBEncoding;");
  }
  if(file === "avatar.js"){
    // GLTFLoader 由页面 CDN script 挂到全局 THREE.GLTFLoader；保留真实加载/mixer 链路，不再回退占位
    c = c.replace(/const loader = new GLTFLoader\(\);\s*/, "const loader = new THREE.GLTFLoader();");
    // 本地模型路径替换为内联 data URL（若文件存在）
    for(const [local,url] of Object.entries(MODEL_URLS)){
      if(url) c = c.split(JSON.stringify(local)).join(JSON.stringify(url));
    }
  }
  return c;
}

const blocks = ORDER.map(f => {
  const raw = fs.readFileSync(path.join(SRC, f), "utf8");
  return `/* ===== ${f} ===== */\n` + transform(f, raw);
});

const OUT = path.join(HERE, "granny-climb-web/index.html");
const css = fs.readFileSync(path.join(HERE, "v14-three/index.html"), "utf8");
// 抽取现有 <style>...</style> 内容
const style = css.match(/<style>([\s\S]*?)<\/style>/)[1];
// 抽取现有 body 内除 script 外的 DOM（canvas/hud/menu）
const bodyDom = css.match(/<body[^>]*>([\s\S]*?)<script/)[1];

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="google" content="notranslate">
<title>老太登山模拟器 · 在线测试版</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' rx='3' fill='%23c98a4b'/%3E%3C/svg%3E">
<style>${style}</style>
</head>
<body tabindex="-1" translate="no">
${bodyDom}
<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js" integrity="sha384-vV17nr/rMaJqmeZkFUzXLpHdQ+ME5QHKdydaqqN+3Ga39RJlNrTatJxHwGV4ml2C" crossorigin="anonymous"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/examples/js/loaders/GLTFLoader.js"></script>
<script>
${blocks.join("\n\n")}
</script>
</body>
</html>`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html, "utf8");
console.log("written", OUT, (html.length/1024).toFixed(1)+"KB");
