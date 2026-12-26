/* avatar.js —— 角色模型层。
 * P0.5：Three 几何体圆润占位（大头短身 / 五角色强特征配件 / 立体五官）；预留 GLTFLoader 接入位（P1 替换为精品 GLB）。
 * 渲染层只读取 entity 输出的 _body / pose，不反改玩法数值。 */
import * as THREE from "three";
import { GLTFLoader } from "../vendor/addons/loaders/GLTFLoader.js";
import { resolveFace } from "./face.js";
import { SKIN_DEFAULT, ANIM, CHAR_PROFILE } from "./config.js";

const loader = new GLTFLoader();

/* GLB 素材映射（v14.14 接入）：key → 模型 URL / 目标身高 / 动画表。
 * 当前首批仅一只 CC0 低模老太模型，其余角色复用同一模型并按 def 换肤；
 * 未列入的 key 用 FALLBACK_MODEL。模型为纯色分件低模，贴图精品层待后续素材替换；
 * 接入位/归一化/mixer/换肤/回退链路已就绪，替换 <assets/characters> 内文件即生效，不改姿态与玩法代码。 */
const MODEL_CLIPS = { idle:"idle", walk:"walk", run:"run", wave:"wave", jump:"jump" };
const MODEL_ASSETS = {
  granny: { url: "assets/characters/grandma.glb", height: 1.18, clips: MODEL_CLIPS }
};
const FALLBACK_MODEL = { url: "assets/characters/grandma.glb", height: 1.18, clips: MODEL_CLIPS };

/* 材质名 → def 配色字段（模型为纯色分件，按材质名关键字改色；fix_ 前缀与 face_metal 等面部/金属件保留原色）。
 * 只改主件：外层开衫/裤主片/鞋主片；内搭、裤次片、鞋饰保留模型原色，避免配色糊成一片。 */
const SKIN_MAP = [
  [/^top_primary$/, "coat"], [/^bottom_primary$/, "pants"], [/^shoes_primary$/, "shoe"],
  [/^hair/, "hair"], [/^skin/, "skin"], [/^hand/, "glove"]
];
function applyModelSkin(model, def){
  if(!def) return;
  model.traverse(o=>{
    if(!o.isMesh||!o.material) return;
    const mats=Array.isArray(o.material)?o.material:[o.material];
    for(const m of mats){
      if(!m.color) continue;
      const name=(m.name||"").toLowerCase();
      for(const [re,field] of SKIN_MAP){
        if(re.test(name) && def[field]){
          m.color.setRGB(def[field][0],def[field][1],def[field][2]); break;
        }
      }
    }
  });
}

function col(c){ return new THREE.Color(c[0], c[1], c[2]); }
function mat(c, rough=0.85, metal=0.0){
  return new THREE.MeshStandardMaterial({ color: col(c), roughness: rough, metalness: metal });
}

/* 角色默认部件色（0-1 浮点，与 v13 一致） */
const BASE = {
  pants:[0.36,0.32,0.34], hair:[0.86,0.84,0.82], shoe:[0.26,0.22,0.22],
  glove:[0.40,0.28,0.20], eyeWhite:[0.98,0.98,0.96], eyeDark:[0.10,0.10,0.12],
  cheek:[0.98,0.62,0.60], mouth:[0.42,0.24,0.22], cane:[0.62,0.44,0.26],
  caneGrip:[0.36,0.24,0.14], shadow:[0.18,0.20,0.18], brow:[0.28,0.24,0.22]
};

const BODY_YAW = -0.25;   // 身体朝镜头一侧微转，露三分之二脸
const HEAD_YAW = -0.22;

function capsule(r, len, material){
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 14), material);
  mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function sphere(r, material, seg=14){
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg-3)), material);
  mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function box(w,h,d,material){
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material);
  mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function cyl(rt,rb,h,material,seg=10){
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg), material);
  mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}
function cone(r,h,material,seg=8){
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(r,h,seg), material);
  mesh.castShadow = true; mesh.receiveShadow = true; return mesh;
}

/* 卡通描边：反向壳共享几何体与材质，BackSide 放大一圈，深色轮廓（轻量，不做全屏后处理）。 */
const OUTLINE = new THREE.MeshBasicMaterial({ color:0x3A2416, side:THREE.BackSide });
function addOutline(mesh, k=1.06){
  const shell=new THREE.Mesh(mesh.geometry, OUTLINE);
  shell.scale.setScalar(k);
  mesh.add(shell);
}

/* 表情参数表：眉旋转、眼缩放、嘴型(scale 三轴 + 高度)。纯几何体表现，不接贴图。 */
const FACE = {
  idle:   { browZ:0.00,  eye:1.00, mouth:[1.00,0.50,0.36], mouthY:-0.100 },
  walk:   { browZ:-0.16, eye:1.00, mouth:[0.80,0.40,0.30], mouthY:-0.100 },
  stagger:{ browZ:0.14,  eye:1.25, mouth:[0.70,0.95,0.60], mouthY:-0.090 },
  fall:   { browZ:0.20,  eye:0.50, mouth:[1.15,0.70,0.50], mouthY:-0.090 },
  fraud:  { browZ:-0.12, eye:0.60, mouth:[0.85,0.35,0.30], mouthY:-0.115 },
  rescued:{ browZ:0.10,  eye:1.00, mouth:[1.10,0.55,0.40], mouthY:-0.100 },
  joy:    { browZ:0.08,  eye:0.90, mouth:[1.25,0.60,0.45], mouthY:-0.095 },
  hurt:   { browZ:-0.20, eye:1.15, mouth:[0.85,0.35,0.30], mouthY:-0.105 },
  help:   { browZ:0.06,  eye:0.85, mouth:[1.20,0.60,0.42], mouthY:-0.095 }
};
function applyFace(av, fkey){
  const f=av.face; if(!f) return;
  const P=FACE[fkey]||FACE.idle;
  f.browL.rotation.z=-P.browZ; f.browR.rotation.z=P.browZ;
  [f.eyeWL,f.eyeWR,f.eyeDL,f.eyeDR,f.hiL,f.hiR].forEach(m=>{ m.scale.y=P.eye; });
  f.mouth.scale.set(P.mouth[0],P.mouth[1],P.mouth[2]);
  f.mouth.position.y=P.mouthY;
}

/* 拆件槽位名（与皮肤表 partKey 对应）：
 * head 头·发·五官 / torso 上衣 / back 背包·马甲 / legL·legR 裤腿·鞋 /
 * armL·armR 袖·手 / accessory 围巾·帽·墨镜·袖标·十字·狗绳·腰包 / caneL·caneR 拐杖。
 * 后续换皮：改皮肤表颜色后调 setPartColor；整槽换模型：setSlotMesh 挂新网格（GLB/瓦片）。 */
const SLOTS = ["head","torso","back","legL","legR","armL","armR","accessory","caneL","caneR"];

/* 收集每个槽位内的网格（换色/换件时按槽位遍历）。 */
function collectParts(slots){
  const parts={};
  for(const s of SLOTS){ parts[s]=slots[s].children.filter(o=>o.isMesh); }
  return parts;
}

/* 构建占位圆润角色；返回 root、姿态 pivot 与拆件槽位。 */
export function buildPlaceholder(def){
  const skin = Object.assign({}, SKIN_DEFAULT, def);
  const P = CHAR_PROFILE;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.y = BODY_YAW;
  root.add(body);
  const breathe = new THREE.Group();
  body.add(breathe);

  const mCoat=mat(skin.coat,0.9), mSkin=mat(skin.skin,0.6), mHair=mat(skin.hair,0.92),
        mPack=mat(skin.pack,0.92), mRoll=mat(skin.roll,0.88), mPants=mat(skin.pants,0.92),
        mShoe=mat(skin.shoe,0.8), mGlove=mat(skin.glove,0.85), mScarf=mat(skin.scarf,0.88),
        mEyeW=mat(BASE.eyeWhite,0.35), mEyeD=mat(BASE.eyeDark,0.4), mCheek=mat(BASE.cheek,0.7),
        mMouth=mat(BASE.mouth,0.7), mCane=mat(BASE.cane,0.7), mCaneG=mat(BASE.caneGrip,0.6),
        mBrow=mat(BASE.brow,0.9);

  // 命名拆件槽位
  const slots={};
  for(const s of SLOTS){ slots[s]=new THREE.Group(); breathe.add(slots[s]); }

  // torso · 上衣（胸段 + 收腰 + 下摆 + 衣领）
  const torso = capsule(P.torsoR, P.torsoLen, mCoat); torso.position.set(0,P.torsoY,0); slots.torso.add(torso);
  addOutline(torso,1.06);
  const waist = capsule(P.waistR, 0.16, mCoat); waist.position.set(0,P.waistY,0); slots.torso.add(waist);
  const hem = sphere(P.torsoR, mCoat); hem.scale.set(1.05,0.28,0.82); hem.position.set(0,0.42,0); slots.torso.add(hem);
  const collar = cyl(P.torsoR*0.62, P.torsoR*0.72, 0.05, mScarf, 12); collar.position.set(0,0.92,0); slots.torso.add(collar);

  // back · 背包 + 睡垫
  const pack = sphere(0.11, mPack); pack.scale.set(0.9,1.05,0.55); pack.position.set(0,0.72,-0.15); slots.back.add(pack);
  addOutline(pack,1.06);
  const roll = sphere(0.10, mRoll); roll.scale.set(1.0,0.30,0.52); roll.position.set(0,0.96,-0.13); slots.back.add(roll);

  // head · 头节点（单独 yaw 朝镜头）
  const head = slots.head; head.position.set(0,P.headY,0); head.rotation.y=HEAD_YAW;
  const skull = sphere(P.headR, mSkin, 18); head.add(skull);
  addOutline(skull,1.05);
  const hair = sphere(P.headR*0.92, mHair); hair.scale.set(1,0.95,0.80); hair.position.set(0,0.03,-0.07); head.add(hair);
  const bun = sphere(0.058, mHair, 10); bun.position.set(-0.02,0.12,-0.12); head.add(bun);

  // 五官（正面 +Z）
  const eyeWL=sphere(0.040,mEyeW,10), eyeWR=sphere(0.040,mEyeW,10);
  eyeWL.position.set(-0.068,0.02,0.162); eyeWR.position.set(0.068,0.02,0.162); head.add(eyeWL,eyeWR);
  const eyeDL=sphere(0.019,mEyeD,8), eyeDR=sphere(0.019,mEyeD,8);
  eyeDL.position.set(-0.068,0.015,0.192); eyeDR.position.set(0.068,0.015,0.192); head.add(eyeDL,eyeDR);
  const hiL=sphere(0.007,mEyeW,6), hiR=sphere(0.007,mEyeW,6);
  hiL.position.set(-0.064,0.027,0.197); hiR.position.set(0.064,0.027,0.197); head.add(hiL,hiR);
  const browL=box(0.040,0.011,0.02,mBrow), browR=box(0.040,0.011,0.02,mBrow);
  browL.position.set(-0.068,0.075,0.168); browR.position.set(0.068,0.075,0.168); head.add(browL,browR);
  const nose=sphere(0.022,mSkin,8); nose.position.set(0,-0.03,0.18); head.add(nose);
  const cheekL=sphere(0.034,mCheek,8), cheekR=sphere(0.034,mCheek,8);
  cheekL.scale.set(1,0.78,0.44); cheekR.scale.set(1,0.78,0.44);
  cheekL.position.set(-0.13,-0.04,0.135); cheekR.position.set(0.13,-0.04,0.135); head.add(cheekL,cheekR);
  const mouth=sphere(0.038,mMouth,10); mouth.scale.set(1,0.5,0.36); mouth.position.set(0,-0.095,0.16); head.add(mouth);

  // accessory · 围巾（穿戴件）
  const scarf=sphere(P.torsoR*0.98,mScarf,12); scarf.scale.set(1,0.47,0.95); scarf.position.set(0,0.92,0); slots.accessory.add(scarf);
  const scarfBack=sphere(P.torsoR*0.9, mScarf,12); scarfBack.scale.set(1,0.7,0.3); scarfBack.position.set(0,0.84,-0.14); slots.accessory.add(scarfBack);

  // legL/legR · 裤腿 + 小腿 + 鞋（髋部 pivot）
  const hipL=slots.legL, hipR=slots.legR;
  hipL.position.set(-0.10,P.hipY,0); hipR.position.set(0.10,P.hipY,0);
  const legL=capsule(P.legR,P.legLen,mPants); legL.position.set(0,P.legY,0); hipL.add(legL);
  const legR=capsule(P.legR,P.legLen,mPants); legR.position.set(0,P.legY,0); hipR.add(legR);
  addOutline(legL,1.06); addOutline(legR,1.06);
  const shinL=capsule(P.legR-0.008,0.12,mPants); shinL.position.set(0,-0.24,0); hipL.add(shinL);
  const shinR=capsule(P.legR-0.008,0.12,mPants); shinR.position.set(0,-0.24,0); hipR.add(shinR);
  const shoeL=sphere(P.shoeR,mShoe,10), shoeR=sphere(P.shoeR,mShoe,10);
  shoeL.scale.set(1,0.62,1.30); shoeR.scale.set(1,0.62,1.30);
  shoeL.position.set(0,-0.285,0.06); shoeR.position.set(0,-0.285,0.06); hipL.add(shoeL); hipR.add(shoeR);
  addOutline(shoeL,1.06); addOutline(shoeR,1.06);

  // armL/armR · 袖 + 前臂 + 手（肩部 pivot）
  const shoulderL=slots.armL, shoulderR=slots.armR;
  shoulderL.position.set(-P.shoulderX,0.84,0); shoulderR.position.set(P.shoulderX,0.84,0);
  const armL=capsule(P.armR,P.armLen,mCoat); armL.position.set(0,-0.10,0); shoulderL.add(armL);
  const armR=capsule(P.armR,P.armLen,mCoat); armR.position.set(0,-0.10,0); shoulderR.add(armR);
  addOutline(armL,1.06); addOutline(armR,1.06);
  const foreL=capsule(P.armR-0.006,0.12,mCoat); foreL.position.set(0,-0.22,0); shoulderL.add(foreL);
  const foreR=capsule(P.armR-0.006,0.12,mCoat); foreR.position.set(0,-0.22,0); shoulderR.add(foreR);
  const handL=sphere(P.handR,mGlove,10), handR=sphere(P.handR,mGlove,10);
  handL.position.set(0,-0.30,0); handR.position.set(0,-0.30,0); shoulderL.add(handL); shoulderR.add(handR);

  // caneL/caneR · 双拐
  const caneL=slots.caneL, caneR=slots.caneR;
  caneL.position.set(-0.27,0.80,0); caneR.position.set(0.27,0.80,0);
  const mkCane=(g)=>{
    const stick=cyl(0.033,0.033,1.12,mCane,8); stick.position.set(0,-0.2,0); g.add(stick);
    const grip=sphere(0.065,mCaneG,8); grip.position.set(0,0.29,0); g.add(grip);
    const tip=sphere(0.042,mCaneG,8); tip.position.set(0,-0.76,0); g.add(tip);
  };
  mkCane(caneL); mkCane(caneR);

  // 角色强特征配件（按槽位归位；P1 由模型替换）
  decorate(slots, head, def.key, { mCoat, mPack, mRoll, mScarf, mCaneG, mEyeD, mSkin, mPants, mShoe, mGlove, mat });

  // 脚下软阴影贴片（不参与换装）
  const shadow=new THREE.Mesh(
    new THREE.CircleGeometry(0.30,20),
    new THREE.MeshBasicMaterial({ color: col(BASE.shadow), transparent:true, opacity:0.35, depthWrite:false })
  );
  shadow.rotation.x=-Math.PI/2; shadow.position.y=0.02; root.add(shadow);

  const av={ root, body, breathe, head, hipL, hipR, shoulderL, shoulderR, caneL, caneR,
    slots, skin, parts:collectParts(slots),
    face:{ browL, browR, eyeWL, eyeWR, eyeDL, eyeDR, hiL, hiR, mouth }, _clock:0 };
  return av;
}

/* 换装接口：整槽改色（换皮）；color 为 0-1 浮点 RGB。 */
export function setPartColor(av, slot, color){
  const g=av.slots && av.slots[slot]; if(!g || !color) return;
  g.traverse(o=>{ if(o.isMesh && o.material.color) o.material.color.setRGB(color[0],color[1],color[2]); });
}
/* 换装接口：整槽替换网格（后续 GLB/瓦片接入）；清空旧槽位子节点后挂入新网格。 */
export function setSlotMesh(av, slot, mesh){
  const g=av.slots && av.slots[slot]; if(!g) return;
  while(g.children.length) g.remove(g.children[0]);
  if(mesh) g.add(mesh);
}

/* 按角色 key 把强特征配件归到对应槽位（剪影可辨；P1 由模型替换）。 */
function decorate(slots, head, key, M){
  const A=slots.accessory, B=slots.back, LL=slots.legL, LR=slots.legR;
  if(key==="granny"){
    // 圆围裙前片（穿戴）+ 腰侧保温杯（包袋）
    const apron=sphere(0.15,M.mCoat,12); apron.scale.set(0.9,1.0,0.35); apron.position.set(0,0.55,0.15); A.add(apron);
    const cup=cyl(0.045,0.045,0.14,M.mCaneG,10); cup.position.set(0.19,0.55,0.10); B.add(cup);
  }else if(key==="climber"){
    // 腰包（包袋）+ 束腿环（腿上）
    const bag=box(0.20,0.12,0.10,M.mPack); bag.position.set(0,0.62,-0.20); B.add(bag);
    const bandL=cyl(0.10,0.10,0.05,M.mRoll,10), bandR=cyl(0.10,0.10,0.05,M.mRoll,10);
    bandL.position.set(0,0.22,0); bandR.position.set(0,0.22,0); LL.add(bandL); LR.add(bandR);
  }else if(key==="dancer"){
    // 圆盘帽（穿戴）+ 肩后飘带（穿戴）
    const hat=cyl(0.17,0.17,0.05,M.mRoll,14); hat.position.set(0,1.24,0); A.add(hat);
    const ribbon=box(0.05,0.18,0.02,M.mScarf); ribbon.position.set(0.15,1.10,-0.15); ribbon.rotation.z=0.3; A.add(ribbon);
  }else if(key==="fraud"){
    // 墨镜（贴头部）+ 单侧披肩（穿戴）
    const bar=box(0.18,0.028,0.028,M.mEyeD); bar.position.set(0,0.05,0.168); head.add(bar);
    const lensL=box(0.072,0.05,0.02,M.mEyeD), lensR=box(0.072,0.05,0.02,M.mEyeD);
    lensL.position.set(-0.066,0.05,0.162); lensR.position.set(0.066,0.05,0.162); head.add(lensL,lensR);
    const shawl=sphere(0.15,M.mPack,12); shawl.scale.set(0.5,1.1,0.6); shawl.position.set(-0.22,0.8,0); A.add(shawl);
  }else if(key==="reversed"){
    // 歪挎包（包袋）+ 偏侧围巾片（穿戴）
    const sidebag=box(0.12,0.16,0.10,M.mPack); sidebag.position.set(-0.22,0.5,0.05); sidebag.rotation.z=-0.3; B.add(sidebag);
    const scarfSide=sphere(0.13,M.mScarf,10); scarfSide.scale.set(0.7,0.9,0.3); scarfSide.position.set(0.16,0.9,0.12); A.add(scarfSide);
  }else if(key==="doggy"){
    // 狗绳 + 握把（穿戴）+ 腰侧小布包（包袋）
    const leash=cyl(0.016,0.016,0.55,M.mPack,6); leash.position.set(0.27,0.62,0.08); leash.rotation.z=0.12; A.add(leash);
    const grip=sphere(0.045,M.mCaneG,8); grip.position.set(0.30,0.9,0.08); A.add(grip);
    const pouch=sphere(0.09,M.mPack,10); pouch.scale.set(0.9,1.0,0.7); pouch.position.set(-0.22,0.55,0.1); B.add(pouch);
  }else if(key==="caregiver"){
    // 工装马甲背心 + 前襟 + 左臂袖标 + 胸前十字（穿戴/工装件）
    const vest=sphere(0.155,M.mPack,12); vest.scale.set(0.95,1.05,0.5); vest.position.set(0,0.7,0.02); A.add(vest);
    const vestDeep=M.mat([0.20,0.50,0.42],0.88);
    const front=box(0.20,0.26,0.06,vestDeep); front.position.set(0,0.72,0.16); A.add(front);
    const armband=box(0.07,0.10,0.03,vestDeep); armband.position.set(-0.25,0.72,0); A.add(armband);
    const c1=box(0.03,0.10,0.02,M.mat([0.96,0.96,0.92],0.6)); c1.position.set(0,0.74,0.20); A.add(c1);
    const c2=box(0.10,0.03,0.02,M.mat([0.96,0.96,0.92],0.6)); c2.position.set(0,0.74,0.20); A.add(c2);
  }
}

/* 切换动画 clip：同名不切；跨 clip 0.15s 淡入淡出，避免步态硬切一顿。 */
function playClip(av, name){
  const cfg=MODEL_ASSETS[av.charKey]; const map=cfg?cfg.clips:null;
  const clipName=map?(map[name]||map.idle):name;
  if(av.animName===clipName) return;
  const clip=av.clips[clipName]; if(!clip){ av.animName=clipName; return; }
  const act=av.mixer.clipAction(clip);
  if(av.animName){ const old=av.clips[av.animName]; if(old){ av.mixer.clipAction(old).fadeOut(0.15); } }
  act.reset().fadeIn(0.15).play();
  av.animName=clipName;
}

/* 套用实体姿态到 avatar 节点；含待机呼吸、头微摆、重心转移/躯干扭转与关节阻尼。 */
export function applyPose(av, body, pose, dt=0.016, ent=null){
  av._clock += dt;
  // —— GLB 模型分支：骨骼由 mixer clip 驱动，程序姿态只叠加 root 位置/朝向与整体倾倒 ——
  if(av.isModel){
    av.root.position.set(body.x, body.y, body.z);
    av.root.rotation.y=body.yaw||0;
    av.model.rotation.set(body.pitch, 0, body.roll);
    let want="idle";
    if(ent){
      const v=Math.hypot(ent.velX,ent.velZ);
      if(ent.dancing) want="wave";
      else if(ent.stab.state===4||ent.fraudActive) want="idle";
      else if(v>0.06) want=(ent.input&&ent.input.fast)?"run":"walk";
    }
    playClip(av, want);
    av.mixer.update(dt);
    return;
  }
  av.root.position.set(body.x, body.y, body.z);
  av.root.rotation.y=body.yaw||0;
  // 重心左右转移叠加到侧倾；躯干扭转与胯部侧移走 breathe 子节点
  av.body.rotation.set(body.pitch, BODY_YAW, body.roll + (pose.sway||0));
  av.breathe.rotation.y=pose.twist||0;
  av.breathe.position.x=pose.hipX||0;
  // 待机呼吸：躯干轻微起伏
  const breath=Math.sin(av._clock*2.2)*0.014;
  av.breathe.position.y=breath;
  av.head.rotation.y=HEAD_YAW + Math.sin(av._clock*0.9)*0.03;
  av.head.rotation.x=pose.headNod||0;
  // 关节角速度阻尼趋近，避免起步/变向瞬间猛甩
  const j=av._joint||(av._joint={legL:0,legR:0,armL:0,armR:0});
  const jk=Math.min(1,dt*ANIM.JOINT_DAMP);
  j.legL+=(pose.legL-j.legL)*jk; j.legR+=(pose.legR-j.legR)*jk;
  j.armL+=(pose.armL-j.armL)*jk; j.armR+=(pose.armR-j.armR)*jk;
  av.hipL.rotation.x=j.legL; av.hipR.rotation.x=j.legR;
  av.shoulderL.rotation.x=j.armL; av.shoulderR.rotation.x=j.armR;
  av.caneL.rotation.set(j.armL*0.6, 0, pose.caneOut);
  av.caneR.rotation.set(j.armR*0.6, 0, -pose.caneOut);
  // 状态表情：依据实体既有标志位映射，不改玩法数值
  let face="idle";
  if(ent){
    face=resolveFace({
      state:ent.stab.state,
      moving:Math.hypot(ent.velX,ent.velZ)>0.06,
      fraud:ent.fraudActive, rescued:ent.faceHappyT>0,
      hurt:ent.hurtFaceT>0, help:ent.helpFaceT>0, dancing:ent.dancing
    });
  }
  applyFace(av, face);
}

/* 小狗模型（遛狗奶奶随行）：短腿圆润小块面，棕身白脸；位置由主循环按 ent.dogX/dogZ 套用。 */
export function buildDog(){
  const bodyC=mat([0.62,0.44,0.28],0.9), faceC=mat([0.95,0.92,0.86],0.85), earC=mat([0.48,0.34,0.22],0.9);
  const root=new THREE.Group();
  const body=capsule(0.085,0.12,bodyC); body.rotation.z=Math.PI/2; body.position.set(0,0.16,0); root.add(body);
  const head=sphere(0.085,bodyC,12); head.position.set(0,0.24,0.10); root.add(head);
  const muzzle=sphere(0.05,faceC,10); muzzle.position.set(0,0.21,0.17); root.add(muzzle);
  const earL=cone(0.03,0.07,earC); earL.position.set(-0.05,0.31,0.08); root.add(earL);
  const earR=cone(0.03,0.07,earC); earR.position.set(0.05,0.31,0.08); root.add(earR);
  const tail=cone(0.025,0.10,earC); tail.position.set(0,0.22,-0.14); tail.rotation.x=-0.7; root.add(tail);
  for(const [lx,lz] of [[-0.05,0.06],[0.05,0.06],[-0.05,-0.06],[0.05,-0.06]]){
    const leg=capsule(0.025,0.06,bodyC); leg.position.set(lx,0.05,lz); root.add(leg);
  }
  return { root };
}

/* GLB 接入：按 MODEL_ASSETS 加载角色模型；归一化身高、挂 mixer、收集 clips；失败/缺失回退几何占位。 */
export function loadCharacter(key, def, onReady){
  const cfg=MODEL_ASSETS[key]||FALLBACK_MODEL;
  loader.load(cfg.url,(gltf)=>{
    const model=gltf.scene;
    model.traverse(o=>{ if(o.isMesh){ o.castShadow=true; o.receiveShadow=true; } });
    applyModelSkin(model, def);
    // 稳健归一化：按各 mesh 包围盒合并量高，缩放到目标身高，底部对齐 y=0（避开离群节点撑大整树盒）
    const box=new THREE.Box3();
    model.traverse(o=>{ if(o.isMesh) box.union(new THREE.Box3().setFromObject(o)); });
    const h=Math.max(1e-4, box.max.y-box.min.y);
    const k=cfg.height/h; model.scale.setScalar(k);
    const b2=new THREE.Box3().setFromObject(model);
    model.position.y=-b2.min.y;
    const clips={}; (gltf.animations||[]).forEach(a=>{ clips[a.name]=a; });
    const mixer=new THREE.AnimationMixer(model);
    const root=new THREE.Group(); root.add(model);
    const av={ root, model, mixer, clips, animName:null, charKey:key, isModel:true, _clock:0, _joint:null };
    onReady({ model:av });
  }, undefined, ()=>{ onReady({ placeholder: buildPlaceholder(def) }); });
}
