/* world.js —— 静态场景搭建（山路 / 远山 / 植被 / 道具桩），Three 几何体。
 * P0 占位：块面圆润小品，远近分层；P1 由精品场景 GLTF 替换。 */
import * as THREE from "three";
import { F, groundY, PLAZA } from "./config.js";

function hash(n){ const x=Math.sin(n*127.1+311.7)*43758.5453; return x-Math.floor(x); }
function c(c){ return new THREE.Color(c[0],c[1],c[2]); }
function mat(col, rough=0.95){ return new THREE.MeshStandardMaterial({ color:c(col), roughness:rough }); }

function box(w,h,d,col){
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat(col));
  m.castShadow=true; m.receiveShadow=true; return m;
}
function ball(r,col,seg=8){ const m=new THREE.Mesh(new THREE.SphereGeometry(r,seg,Math.max(5,seg-3)),mat(col)); m.castShadow=true; return m; }
function cone(r,h,col){ const m=new THREE.Mesh(new THREE.ConeGeometry(r,h,6),mat(col)); m.castShadow=true; return m; }

/* 场景分组工厂：按命名归组，后续整组替换为瓦片/GLB 时只动对应组，不动玩法与角色。 */
function group(scene, name, groups){
  if(!groups[name]){ const g=new THREE.Group(); g.name=name; scene.add(g); groups[name]=g; }
  return groups[name];
}

export function buildWorld(scene){
  const world={ items:[] };

  // —— 路面：平路段 + 坡段（倾斜平面） ——
  const flatMat=mat([0.80,0.68,0.50]), slopeMat=mat([0.74,0.62,0.46]);
  const roadFlat=new THREE.Mesh(new THREE.PlaneGeometry(6,20),flatMat);
  roadFlat.rotation.x=-Math.PI/2; roadFlat.position.set(0,0,10); roadFlat.receiveShadow=true; scene.add(roadFlat);
  // 坡段：从 z=20,y=0 到 z=120,y=12 的斜面
  const slopeLen=Math.hypot(100,12), slopeAng=Math.atan(12/100);
  const roadSlope=new THREE.Mesh(new THREE.PlaneGeometry(6,slopeLen),slopeMat);
  roadSlope.rotation.x=-Math.PI/2+slopeAng; roadSlope.position.set(0,6,70); roadSlope.receiveShadow=true; scene.add(roadSlope);

  // 路面参照横线 / 残雪 / 碎石（横线放宽间距、柔化暖土色，避免碎线杂乱）
  const line=[0.88,0.78,0.60], split=[0.95,0.60,0.18], finish=[0.30,0.80,0.45], snow=[0.96,0.94,0.88], pebble=[0.60,0.56,0.50];
  for(let z=3;z<120;z+=4){
    const y=groundY(z)+0.012;
    const col=(z===20)?split:(z===120?finish:line);
    const strip=new THREE.Mesh(new THREE.PlaneGeometry(6,0.06),mat(col));
    strip.rotation.x=-Math.PI/2; strip.position.set(0,y,z); scene.add(strip);
  }
  // 路面斑驳杂色：暖土深浅块，打破纯色平涂
  const blotchA=[0.76,0.62,0.44], blotchB=[0.86,0.74,0.56];
  for(let i=0;i<22;i++){
    const z=3+hash(i*4.9)*114, x=-2.2+hash(i*6.1)*4.4, y=groundY(z), s=0.5+hash(i*2.3)*0.9;
    const b=new THREE.Mesh(new THREE.PlaneGeometry(s,s*0.7),mat(hash(i*8.3)>0.5?blotchA:blotchB));
    b.rotation.x=-Math.PI/2; b.rotation.z=hash(i*3.7)*Math.PI; b.position.set(x,y+0.014,z); scene.add(b);
  }
  for(let i=0;i<26;i++){
    const z=4+hash(i*3.1)*112, x=-2.4+hash(i*7.7)*4.8, y=groundY(z), s=0.3+hash(i*1.3)*0.5;
    const p=new THREE.Mesh(new THREE.PlaneGeometry(s,s),mat(snow));
    p.rotation.x=-Math.PI/2; p.position.set(x,y+0.015,z); scene.add(p);
  }
  for(let i=0;i<30;i++){
    const z=3+hash(i*2.7)*114, x=-2.6+hash(i*6.3)*5.2, y=groundY(z), s=0.10+hash(i*1.9)*0.16;
    const p=ball(s*0.5,pebble,6); p.scale.y=0.25; p.position.set(x,y+0.014,z); scene.add(p);
  }

  // 两侧分界 / 终点柱
  const post=[0.55,0.38,0.24], flag=[0.90,0.28,0.26];
  const posts=[[-3.2,0.8,0.5],[3.2,0.8,0.5],[-3.2,1.3,20],[3.2,1.3,20],[-3.2,13.3,120],[3.2,13.3,120]];
  for(const [x,y,z] of posts){ const p=box(0.18,1.6,0.18,post); p.position.set(x,y,z); scene.add(p); }
  const endPole=box(0.08,2.0,0.08,post); endPole.position.set(3.2,14.6,120); scene.add(endPole);

  // 里程碑小旗
  for(const mk of [30,60,90]){
    const gy=groundY(mk);
    const p=box(0.14,1.4,0.14,post); p.position.set(3.2,gy+0.7,mk); scene.add(p);
    const f=cone(0.28,0.5,flag); f.position.set(3.6,gy+1.05,mk); scene.add(f);
  }

  // 两侧坡地（暖橄榄褐、降饱和提亮，拉开远近层次）
  const ridgeL=[0.56,0.55,0.36], ridgeR=[0.50,0.52,0.32];
  const left=new THREE.Mesh(new THREE.PlaneGeometry(13,120),mat(ridgeL));
  left.rotation.x=-Math.PI/2; left.position.set(-9.5,0,60); left.receiveShadow=true; scene.add(left);
  const right=new THREE.Mesh(new THREE.PlaneGeometry(13,120),mat(ridgeR));
  right.rotation.x=-Math.PI/2; right.position.set(9.5,0,60); right.receiveShadow=true; scene.add(right);

  // 远景三层山峰（剪影 + 雪顶）
  const farSnow=[0.98,0.90,0.84], farRock=[0.78,0.62,0.58], rockDark=[0.56,0.52,0.48];
  const peaks=[
    [-26,0,158,28,farSnow],[-11,0,158,28,farSnow],[-7,0,158,17,farRock],
    [6,0,158,15,farRock],[11,0,158,25,farSnow],[23,0,158,25,farSnow],
    [-15,0,150,44,farSnow],[0,0,150,44,farSnow],[15,0,150,44,rockDark]
  ];
  for(const [x,y,z,h,col] of peaks){
    const p=new THREE.Mesh(new THREE.ConeGeometry(9,h,4),mat(col));
    p.position.set(x,h/2,z); scene.add(p);
    // 雪顶分层：白色小锥压顶，拉开远近与体积
    const cap=new THREE.Mesh(new THREE.ConeGeometry(2.6,h*0.28,4),mat(farSnow));
    cap.position.set(x,h-h*0.14,z); scene.add(cap);
  }

  // 云团（扁球）
  const cloud=[1.0,0.92,0.86];
  for(let i=0;i<7;i++){
    const cz=150+hash(i*3.7)*16, cx=-20+hash(i*7.1)*40, cy=19+hash(i*2.3)*11, cs=1.4+hash(i*5.9)*1.6;
    const cl=ball(cs,cloud,8); cl.scale.y=0.5; cl.position.set(cx,cy,cz); scene.add(cl);
    const cl2=ball(cs*0.7,cloud,8); cl2.scale.y=0.5; cl2.position.set(cx+cs*0.7,cy-0.2,cz+0.2); scene.add(cl2);
  }

  // 沿路裸岩 + 植被（灌木 / 草 / 花），避开路面 |x|<4
  const rockDarkM=[0.56,0.52,0.48], bush=[0.56,0.60,0.34], grass=[0.64,0.64,0.38],
        flowerP=[0.98,0.58,0.66], flowerY=[0.98,0.82,0.32], flowerW=[0.98,0.97,0.94];
  for(let z=8;z<118;z+=10){
    const side=hash(z*1.7)>0.5?1:-1, x=side*(4.4+hash(z*2.9)*7), gy=groundY(z), s=0.5+hash(z*3.3)*0.7;
    const r=box(s*0.9,s*0.6,s*0.9,rockDarkM); r.position.set(x,gy+s*0.3,z); scene.add(r);
  }
  for(let i=0;i<26;i++){
    const z=4+hash(i*4.3)*112, side=hash(i*8.7)>0.5?1:-1, x=side*(3.8+hash(i*2.9)*6.5), gy=groundY(z);
    const kind=hash(i*6.1);
    if(kind<0.4){
      const bs=0.35+hash(i*1.3)*0.4;
      const b=ball(bs,bush,7); b.position.set(x,gy+bs*0.55,z); scene.add(b);
      const b2=ball(bs*0.6,bush,7); b2.position.set(x+bs*0.5,gy+bs*0.4,z+0.1); scene.add(b2);
    }else if(kind<0.8){
      const gs=0.28+hash(i*3.3)*0.25;
      const g=cone(gs*0.55,gs,grass); g.position.set(x,gy+gs*0.5,z); scene.add(g);
    }else{
      const fc=hash(i*9.9)>0.66?flowerP:hash(i*9.9)>0.33?flowerY:flowerW;
      const f=cone(0.07,0.28,fc); f.position.set(x,gy+0.14,z); scene.add(f);
    }
  }

  // 路边货箱 / 果蔬筐（集市感装饰，避开路面；P1 由场景模型替换）
  const crate=[0.55,0.38,0.22], fruitR=[0.85,0.30,0.25], fruitG=[0.45,0.62,0.30], fruitY=[0.92,0.72,0.30];
  for(let i=0;i<10;i++){
    const z=10+hash(i*5.3)*100, side=hash(i*8.1)>0.5?1:-1, x=side*(4.2+hash(i*2.2)*2.6), gy=groundY(z);
    const crateM=box(0.42,0.30,0.42,crate); crateM.position.set(x,gy+0.15,z); scene.add(crateM);
    const fruits=hash(i*1.7)>0.5?fruitR:fruitG;
    for(let k=0;k<3;k++){
      const f=ball(0.09,fruits,7);
      f.position.set(x-0.12+k*0.12,gy+0.33,z+(hash(i*3+k)-0.5)*0.16); scene.add(f);
    }
    if(hash(i*9.4)>0.6){ const f2=ball(0.09,fruitY,7); f2.position.set(x,gy+0.42,z); scene.add(f2); }
  }

  // 路边条纹遮阳棚摊位（参考图集市感；柱 + 条纹顶棚 + 台面货箱果蔬）
  const stripeA=[0.92,0.36,0.30], stripeB=[0.96,0.86,0.70], wood=[0.55,0.38,0.22];
  function stall(x,z){
    const gy=groundY(z), g=new THREE.Group();
    const p1=box(0.10,1.5,0.10,wood); p1.position.set(x-0.7,gy+0.75,z-0.5);
    const p2=box(0.10,1.5,0.10,wood); p2.position.set(x+0.7,gy+0.75,z-0.5);
    g.add(p1,p2);
    for(let i=0;i<6;i++){
      const strip=box(0.28,0.06,1.25, i%2?stripeA:stripeB);
      strip.position.set(x-0.7+i*0.28, gy+1.55, z); strip.rotation.x=0.16; g.add(strip);
    }
    const counter=box(1.5,0.5,0.9,wood); counter.position.set(x,gy+0.25,z); g.add(counter);
    for(let k=0;k<4;k++){ const f=ball(0.09, k%2?fruitR:fruitG,7); f.position.set(x-0.5+k*0.33,gy+0.55,z); g.add(f); }
    scene.add(g);
  }
  [15,45,75,105].forEach((z,i)=>{ const side=i%2?1:-1; stall(side*4.7,z); });

  // 道具桩（玩法拾取点，P0 用彩色小台标占位）
  const ITEM_SPOTS=[{z:25,type:"bottle"},{z:55,type:"shoe"},{z:85,type:"basket"}];
  const itemCol={ bottle:[0.30,0.70,0.55], shoe:[0.35,0.55,0.85], basket:[0.90,0.70,0.30] };
  for(const s of ITEM_SPOTS){
    const y=groundY(s.z);
    const marker=ball(0.16,itemCol[s.type],10); marker.position.set(0,y+0.25,s.z);
    scene.add(marker); world.items.push({ ...s, x:0, taken:false, marker });
  }

  return world;
}

/* —— 广场集市（v14.9 广场乱斗模式场景）：扁平暖橙集市，摊位 / 遮阳伞 / 长椅 / 路灯 / 花坛 / 围栏 / 彩旗。
 * 活动区 |x|<4.5、|z|<7，装饰物件全部布置在边界外；P1 由精品场景 GLTF 替换。 */
export function buildPlaza(scene){
  const world={ items:[], groups:{} };
  const G=world.groups;

  const ground=[0.82,0.66,0.48], paverA=[0.78,0.62,0.44], paverB=[0.88,0.74,0.56];
  const wood=[0.55,0.38,0.22], stripeA=[0.92,0.36,0.30], stripeB=[0.96,0.86,0.70];
  const bush=[0.56,0.60,0.34], flowerP=[0.98,0.58,0.66], flowerY=[0.98,0.82,0.32], flowerW=[0.98,0.97,0.94];
  const lamp=[0.30,0.26,0.22], lampGlow=[1.0,0.85,0.55];

  // 主地面 + 石板铺装斑驳
  const gGround=group(scene,"ground",G);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(13,17), mat(ground));
  floor.rotation.x=-Math.PI/2; floor.receiveShadow=true; gGround.add(floor);
  for(let i=0;i<26;i++){
    const x=-4.2+hash(i*4.9)*8.4, z=-6.5+hash(i*6.1)*13, s=0.5+hash(i*2.3)*0.9;
    const p=new THREE.Mesh(new THREE.PlaneGeometry(s,s*0.7), mat(hash(i*8.3)>0.5?paverA:paverB));
    p.rotation.x=-Math.PI/2; p.rotation.z=hash(i*3.7)*Math.PI; p.position.set(x,0.012,z); gGround.add(p);
  }

  // 四周低围栏（木柱 + 横栏）
  const gFence=group(scene,"fence",G);
  const rail=box(0.12,0.16,0.12,wood);
  function fence(x,z,w,d){
    const g=new THREE.Group();
    for(let i=0;i<Math.round(w/1.2)+1;i++){
      const px=x-w/2+i*(w/(Math.round(w/1.2)||1));
      const post=box(0.12,0.5,0.12,wood); post.position.set(px,0.25,z); g.add(post);
    }
    const bar=box(w,0.10,d||0.10,wood); bar.position.set(x,0.42,z); g.add(bar);
    gFence.add(g);
  }
  fence(-5.6,0,0.12,14); fence(5.6,0,0.12,14); fence(0,-7.6,11.2,0.12); fence(0,7.6,11.2,0.12);

  // 条纹棚摊位（柱 + 条纹顶棚 + 台面果蔬）
  const gStall=group(scene,"stall",G);
  function stall(x,z,rot=0){
    const g=new THREE.Group();
    const p1=box(0.10,1.5,0.10,wood); p1.position.set(-0.7,0.75,-0.5);
    const p2=box(0.10,1.5,0.10,wood); p2.position.set(0.7,0.75,-0.5);
    g.add(p1,p2);
    for(let i=0;i<6;i++){
      const strip=box(0.28,0.06,1.25, i%2?stripeA:stripeB);
      strip.position.set(-0.7+i*0.28,1.55,0); strip.rotation.x=0.16; g.add(strip);
    }
    const counter=box(1.5,0.5,0.9,wood); counter.position.set(0,0.25,0); g.add(counter);
    const fruitR=[0.85,0.30,0.25], fruitG=[0.45,0.62,0.30];
    for(let k=0;k<4;k++){ const f=ball(0.09, k%2?fruitR:fruitG,7); f.position.set(-0.5+k*0.33,0.55,0); g.add(f); }
    g.position.set(x,0,z); g.rotation.y=rot; gStall.add(g);
  }
  stall(-5.4,-4.2,Math.PI/2); stall(-5.4,2.6,Math.PI/2); stall(5.4,-2.6,-Math.PI/2); stall(5.4,4.2,-Math.PI/2);
  stall(-2.6,8.0,0); stall(2.6,8.0,0);

  // 遮阳伞（两侧）
  const gUmbre=group(scene,"umbrella",G);
  function umbrella(x,z,col){
    const g=new THREE.Group();
    const pole=box(0.07,1.5,0.07,wood); pole.position.y=0.75; g.add(pole);
    const top=new THREE.Mesh(new THREE.ConeGeometry(1.05,0.5,8), mat(col));
    top.position.y=1.65; top.castShadow=true; g.add(top);
    const knob=ball(0.08,col,8); knob.position.y=1.95; g.add(knob);
    g.position.set(x,0,z); gUmbre.add(g);
  }
  umbrella(-4.9,-1.6,[0.90,0.55,0.32]); umbrella(-4.9,5.0,[0.72,0.50,0.62]);
  umbrella(4.9,1.6,[0.90,0.55,0.32]); umbrella(4.9,-5.0,[0.72,0.50,0.62]);

  // 长椅（木条座 + 靠背）
  const gBench=group(scene,"bench",G);
  function bench(x,z,rot=0){
    const g=new THREE.Group();
    const seat=box(1.2,0.10,0.4,wood); seat.position.y=0.35; g.add(seat);
    const back=box(1.2,0.10,0.36,wood); back.position.set(0,0.62,-0.18); g.add(back);
    const l1=box(0.1,0.35,0.36,wood); l1.position.set(-0.5,0.18,0); g.add(l1);
    const l2=box(0.1,0.35,0.36,wood); l2.position.set(0.5,0.18,0); g.add(l2);
    g.position.set(x,0,z); g.rotation.y=rot; gBench.add(g);
  }
  bench(-4.6,0.4,Math.PI/2); bench(4.6,-0.4,-Math.PI/2); bench(-1.8,-7.0,0); bench(1.8,7.0,Math.PI);

  // 路灯（细柱 + 暖光球）
  const gLamp=group(scene,"lamp",G);
  function lampPost(x,z){
    const g=new THREE.Group();
    const post=box(0.09,1.8,0.09,lamp); post.position.y=0.9; g.add(post);
    const globe=ball(0.16,lampGlow,10); globe.position.y=1.85; g.add(globe);
    g.position.set(x,0,z); gLamp.add(g);
  }
  lampPost(-5.2,-6.2); lampPost(5.2,-6.2); lampPost(-5.2,6.2); lampPost(5.2,6.2); lampPost(-5.2,0); lampPost(5.2,0);

  // 花坛 / 绿丛 + 花
  const gPlant=group(scene,"plant",G);
  for(let i=0;i<6;i++){
    const side=i%2?1:-1, x=side*(5.0+hash(i*3.3)*0.6), z=-5.5+hash(i*7.1)*11;
    const b=ball(0.32,bush,7); b.position.set(x,0.28,z); gPlant.add(b);
    const f=ball(0.07, hash(i*9.9)>0.5?flowerP:hash(i*9.9)>0.33?flowerY:flowerW,7);
    f.position.set(x,0.6,z); gPlant.add(f);
  }

  // 彩旗：两串贴前后围栏上方横拉；避开相机与玩家之间的中线（相机在玩家身后 3.5m、高 3.1），避免小旗被近景透视放大成大三角
  const gFlag=group(scene,"flag",G);
  const flagCols=[stripeA,stripeB,flowerP,flowerY];
  for(let s=0;s<2;s++){
    const z=-5.8+s*11.6, y=3.35;
    const cord=box(9.6,0.03,0.03,wood); cord.position.set(0,y,z); gFlag.add(cord);
    for(let i=0;i<9;i++){
      const flag=new THREE.Mesh(new THREE.ConeGeometry(0.12,0.22,3), mat(flagCols[i%4]));
      flag.position.set(-4.4+i*1.1, y-0.14, z); flag.rotation.z=Math.PI; gFlag.add(flag);
    }
  }

  // 远景山影 + 云（压低成地平薄剪影：距离远、半径小、高度低，避免正对镜头时形成巨大三角面遮挡中央）
  const gMt=group(scene,"mountain",G), gCloud=group(scene,"cloud",G);
  const farSnow=[0.90,0.78,0.70], farRock=[0.66,0.52,0.46];
  const peaks=[[-24,0,70,7,farRock],[-11,0,72,5,farSnow],[11,0,72,5,farRock],[24,0,70,7,farSnow]];
  for(const [x,y,z,h,col] of peaks){
    const p=new THREE.Mesh(new THREE.ConeGeometry(3.2,h,4), mat(col)); p.position.set(x,h/2,z); gMt.add(p);
  }
  const cloud=[1.0,0.92,0.86];
  for(let i=0;i<6;i++){
    const cl=ball(1.3+hash(i*5.9)*1.4,cloud,8); cl.scale.y=0.5;
    cl.position.set(-18+hash(i*3.7)*36, 16+hash(i*2.3)*8, 55+hash(i*7.1)*8); gCloud.add(cl);
  }

  // 道具桩（广场平面散落，保温杯/防滑鞋套/菜篮子循环；P0 彩色台标占位，挂 item 组便于整组替换）
  const gItem=group(scene,"item",G);
  const ITEM_TYPES=["bottle","shoe","basket"];
  const plazaItemCol={ bottle:[0.30,0.70,0.55], shoe:[0.35,0.55,0.85], basket:[0.90,0.70,0.30] };
  for(let i=0;i<PLAZA.ITEM_COUNT;i++){
    const type=ITEM_TYPES[i%3];
    const x=(hash(i*4.7)-0.5)*2*PLAZA.BOUND_X*0.7;
    const z=(hash(i*7.3)-0.5)*2*PLAZA.BOUND_Z*0.7;
    const pad=ball(0.22,[0.95,0.90,0.80],10); pad.scale.y=0.18; pad.position.set(x,0.03,z); gItem.add(pad);
    const marker=ball(0.19,plazaItemCol[type],10); marker.position.set(x,0.32,z); gItem.add(marker);
    world.items.push({ type, x, z, taken:false, marker });
  }

  return world;
}
