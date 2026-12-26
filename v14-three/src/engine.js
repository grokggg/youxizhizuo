/* engine.js —— Three 渲染编排：场景 / 斜俯跟随相机 / 夕阳三点光 / 暖雾 / 柔和阴影。 */
import * as THREE from "three";
import { MOVEMENT, groundY } from "./config.js";

export class Engine {
  constructor(canvas){
    this.canvas=canvas;
    this.renderer=new THREE.WebGLRenderer({ canvas, antialias:true, alpha:false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.toneMapping=THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.12;

    this.scene=new THREE.Scene();
    this.scene.background=new THREE.Color(0xF2A878);
    this.scene.fog=new THREE.Fog(0xF2A878, 24, 110);

    this.camera=new THREE.PerspectiveCamera(60, 1, 0.1, 220);
    this.camX=0; this.camZ=0;

    this._lights();
    this.resize();
    window.addEventListener("resize", ()=>this.resize());
  }

  _lights(){
    // 半球环境光：暖粉天 → 暖褐地，烘亮暗部
    const hemi=new THREE.HemisphereLight(0xFFE7C9, 0x8A6648, 1.0);
    this.scene.add(hemi);

    // 夕阳平行主光：低角度金橙、柔和长投影
    const sun=new THREE.DirectionalLight(0xFFB866, 1.9);
    sun.position.set(7, 3.0, -8);
    sun.castShadow=true;
    sun.shadow.mapSize.set(1024,1024);
    sun.shadow.camera.left=-8; sun.shadow.camera.right=8;
    sun.shadow.camera.top=8; sun.shadow.camera.bottom=-8;
    sun.shadow.camera.near=1; sun.shadow.camera.far=40;
    sun.shadow.bias=-0.0008;
    this.scene.add(sun); this.sun=sun;

    // 弱补光：正面偏侧，提亮暗部，避免死黑
    const fill=new THREE.DirectionalLight(0xFFE0D0, 0.45);
    fill.position.set(-5,3,6); this.scene.add(fill);

    // 轮廓/背光：暖色勾边，强化卡通轮廓，避免人物融进地面
    const rim=new THREE.DirectionalLight(0xFFD9A0, 0.75);
    rim.position.set(-2,4,-9); this.scene.add(rim);
  }

  resize(){
    const w=Math.max(1,Math.floor(window.innerWidth)), h=Math.max(1,Math.floor(window.innerHeight));
    this.renderer.setSize(w,h,false);
    this.camera.aspect=w/h; this.camera.updateProjectionMatrix();
  }

  /* 平滑跟随领先者；正后方略高的标准第三人称视角，镜头端正不侧偏；防晕：镜头稳定，摇摆只作用于角色身体。 */
  follow(lead, dt, opts={}){
    let tx=0,tz=0;
    if(lead){ tx=lead.x; tz=lead.z; }
    const k=Math.min(1, dt*MOVEMENT.CAM_FOLLOW);
    this.camX+=(tx-this.camX)*k; this.camZ+=(tz-this.camZ)*k;
    const py=lead?groundY(lead.z):0;
    const back=opts.back??3.5, height=opts.height??3.1, side=0.0;
    const eye=new THREE.Vector3(this.camX-side, py+height, this.camZ-back);
    this.camera.position.copy(eye);
    this.camera.lookAt(tx, py+0.7, tz+2.5);
  }

  render(){ this.renderer.render(this.scene, this.camera); }
}
