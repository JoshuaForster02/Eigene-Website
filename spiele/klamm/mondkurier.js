import * as THREE from 'three';

// Distances are deliberately compressed for one continuous arcade flight.
export function createMoonCourier(scene, home) {
  const root = new THREE.Group();
  scene.add(root);
  const start = new THREE.Vector3(home.x, home.y + 1.45, home.z);
  const orbit = start.clone().add(new THREE.Vector3(0, 42000, -24000));
  const radius = 19000;
  const center = new THREE.Vector3(home.x, 80000, home.z - 290000);
  const surface = center.clone().add(new THREE.Vector3(0, radius, 0));
  const approach = surface.clone().add(new THREE.Vector3(0, 34, 22));
  const gray = new THREE.MeshStandardMaterial({color:0xafaca8, roughness:1});
  const ice = new THREE.MeshBasicMaterial({color:0x88e4ea});
  const brass = new THREE.MeshStandardMaterial({color:0xe9ab5a});
  function mesh(geo, mat, pos) {
    const model = new THREE.Mesh(geo,mat);
    model.position.copy(pos); root.add(model); return model;
  }
  mesh(new THREE.SphereGeometry(radius,80,48),gray,center);
  const pad = mesh(new THREE.CylinderGeometry(11,13,.8,16),gray,surface);
  pad.position.x -= 10;
  const rim = new THREE.TorusGeometry(9,.14,6,32);
  const ring = mesh(rim,ice,pad.position); ring.position.y += .44; ring.rotation.x = Math.PI/2;
  const ridge = new THREE.IcosahedronGeometry(1,0);
  for(let i=0;i<30;i++){
    const angle=i*2.4, r=28+((i*19)%52);
    const rock=mesh(ridge,gray,surface);rock.position.x+=r*Math.cos(angle);rock.position.z+=r*Math.sin(angle);
    rock.scale.set(3+i%5,2+i%4,4+i%6);
  }
  const dish = mesh(new THREE.SphereGeometry(4,18,8,0,Math.PI*2,0,.85),brass,surface);
  dish.position.add(new THREE.Vector3(-15,4,-19));dish.rotation.z=.62;
  const station = mesh(new THREE.TorusGeometry(5,.45,8,24),ice,orbit);
  station.position.x += 12;
  const wing = new THREE.BoxGeometry(9,.5,3);
  for(const x of [-9,9]){const panel=mesh(wing,brass,station.position);panel.position.x+=x}
  const crossing = mesh(new THREE.TorusGeometry(6,.35,6,28),brass,orbit);
  crossing.position.lerp(approach,.5);crossing.position.x-=6;crossing.position.y+=19000;
  const habitat = mesh(new THREE.CylinderGeometry(5,5,4,10),brass,surface);
  habitat.position.add(new THREE.Vector3(12,2,-23));
  const port = mesh(new THREE.BoxGeometry(6,.5,.5),ice,habitat.position);
  port.position.z+=4.5;
  for(let i=0;i<12;i++){
    const angle=i*Math.PI/6;
    const beacon=mesh(new THREE.BoxGeometry(.4,.22,.4),ice,pad.position);
    beacon.position.x+=Math.cos(angle)*10.5;beacon.position.z+=Math.sin(angle)*10.5;beacon.position.y+=.55;
  }
  const modules=new THREE.Group(), launchStage=new THREE.Group(), landingGear=new THREE.Group();
  const exhaust = new THREE.Mesh(new THREE.ConeGeometry(.54,5,10),ice);
  exhaust.rotation.x=Math.PI/2;exhaust.position.z=10.4;launchStage.add(exhaust);
  for (const x of [-2.7,2.7]){
    const pod=new THREE.Mesh(new THREE.CylinderGeometry(.64,.85,5.2,12),brass);
    pod.rotation.x=Math.PI/2;pod.position.set(x,-.25,4.2);launchStage.add(pod);
    const skid=new THREE.Mesh(new THREE.BoxGeometry(.32,.23,3.8),gray);skid.position.set(x,-1,0);landingGear.add(skid);
  }
  const drive=new THREE.Mesh(new THREE.TorusGeometry(1.45,.14,8,24),ice);drive.position.z=2;
  const hullBlocks = new THREE.Group();
  const hullBlockGeo = new THREE.BoxGeometry(1.13,.53,1.39);
  const hullMaterial = new THREE.MeshStandardMaterial({color:0x537989,metalness:.45,roughness:.36});
  const hullBlockPool=Array.from({length:15},()=>{
    const block=new THREE.Mesh(hullBlockGeo,hullMaterial);
    hullBlocks.add(block);return block;
  });
  const fixtures = new THREE.Group();
  const fixtureParts = {
    start:new THREE.Mesh(new THREE.BoxGeometry(1.13,.6,1.39),brass),
    drive:new THREE.Mesh(new THREE.BoxGeometry(1.13,.45,1.39),ice),
    gear:new THREE.Mesh(new THREE.BoxGeometry(1.13,.35,1.39),gray)
  };
  fixtures.add(...Object.values(fixtureParts));
  modules.add(launchStage,landingGear,drive,hullBlocks,fixtures);
  root.visible=false;
  let crossed=false,phase='', t=0, offset=0, height=34, contact=0;
  let design, load=1, shotTime=0, cameraReady=false;
  const base = new THREE.Vector3();
  function next(stage){phase=stage;t=0;contact=0;shotTime=0}
  function prepare(build, craft){
    design=build;craft.add(modules);cameraReady=false;
    const grid=build.grid||[];
    load=1+grid.filter(part=>part==='hull').length*.035;
    const place=(model,index)=>model.position.set((index%5-2)*1.3,.52,(Math.floor(index/5)-1)*1.55);
    for(const [kind,model] of Object.entries(fixtureParts)){
      const index=grid.indexOf(kind);
      model.visible=index>=0;
      if(model.visible)place(model,index);
    }
    hullBlockPool.forEach((model,index)=>{
      model.visible=grid[index]==='hull';
      if(model.visible)place(model,index);
    });
    launchStage.scale.setScalar(build.start==='burst'?1.16:.92);
    drive.scale.setScalar(build.drive==='sail'?1.24:.88);
    landingGear.scale.x=build.gear==='wide'?1.35:1;
    launchStage.visible=true;landingGear.visible=false;exhaust.visible=false;
  }
  function begin(build, craft){
    prepare(build, craft);
    root.visible=true;crossed=false;offset=0;height=34;next('ascent');
  }
  function end(){root.visible=false;modules.removeFromParent();next('')}
  function depart(){if(phase==='landed')next('return')}
  function hint(){
    if(phase==='ascent')return 'Aufstieg · W oder linker Stick hoch für Schub';
    if(phase==='orbit')return Math.abs(offset-12)<3?'Rendezvous · Empfang halten':offset<12?'Rendezvous · rechts zum Funkring':'Rendezvous · links zum Funkring';
    if(phase==='transfer'){
      if(!crossed&&t>=.5)return offset>-6?'Transferbogen · nach links':'Transferbogen · nach rechts';
      return crossed?'Transfer frei · weiter zum Mondfeld':'Transfer · zum goldenen Bogen';
    }
    if(phase==='descent'){
      if(Math.abs(offset+10)>(design.gear==='wide'?7:5))return offset>-10?'Mondanflug · links zum Leuchtring':'Mondanflug · rechts zum Leuchtring';
      return 'Über dem Feld · S oder linker Stick runter zum Aufsetzen';
    }
    if(phase==='landed')return 'Mondlandung · Messkapsel aufgenommen';
    return 'Heimflug · Schub halten bis zum Horst';
  }
  function tick(dt, input, ship){
    launchStage.visible=phase==='ascent';
    landingGear.visible=phase==='descent'||phase==='landed';
    exhaust.scale.y=.25+Math.max(0,input.thr)*1.25;
    const tolerance=design.gear==='wide'?7:5;
    const side=THREE.MathUtils.clamp(input.yaw+input.roll,-1,1);
    const thrust=Math.max(0,input.thr);
    if(phase!=='landed')offset=THREE.MathUtils.clamp(offset+side*dt*(design.drive==='sail'?13:16),-26,26);
    const advance=(seconds)=>{t=Math.min(1,t+dt*(.22+thrust)/(seconds*load));return t*t*(3-2*t)};
    if(phase==='ascent'){
      if(t>0||thrust>.12)exhaust.visible=true;
      if(t===0&&thrust<=.12)base.copy(start);
      else base.lerpVectors(start,orbit,advance(design.start==='burst'?6:8));if(t===1)next('orbit');
    }else if(phase==='orbit'){
      base.copy(orbit);contact=Math.abs(offset-12)<3?contact+dt:0;if(contact>.7)next('transfer');
    }else if(phase==='transfer'){
      advance(design.drive==='pulse'?9:12);
      if(!crossed&&t>=.5){t=.5;crossed=Math.abs(offset+6)<4}
      base.lerpVectors(orbit,approach,t*t*(3-2*t));base.y+=Math.sin(t*Math.PI)*19000;
      if(t===1)next('descent');
    }else if(phase==='descent'){
      const onPad=Math.abs(offset+10)<tolerance;
      height=THREE.MathUtils.clamp(height+input.thr*dt*(design.gear==='soft'?9:13),onPad?1.35:6,45);
      base.copy(surface);base.y+=height;base.z+=22*THREE.MathUtils.clamp((height-1.35)/32.65,0,1);
      if(onPad&&height<=1.351)next('landed');
    }else if(phase==='landed'){
      base.copy(surface);base.y+=1.35;
    }else if(phase==='return'){
      const f=advance(14);base.lerpVectors(surface,start,f);
      base.y+=Math.sin(t*Math.PI)*34000+1.35*(1-f);offset*=Math.exp(-dt*2);
      if(t===1)return true;
    }
    ship.prev.copy(ship.p);ship.p.copy(base);ship.p.x+=offset;
    ship.v.copy(ship.p).sub(ship.prev).multiplyScalar(1/dt);
    ship.q.setFromEuler(attitude.set(0,phase==='return'?Math.PI:0,-.13*side));
    ship.agl=phase==='landed'||phase==='descent'?height:Math.max(0,base.y-home.y);
    ship.thr=phase==='landed'?0:.38+.52*thrust;ship.gl=1;
    return false;
  }
  const attitude=new THREE.Euler(),eye=new THREE.Vector3(),look=new THREE.Vector3();
  function camera(cam,ship,dt){
    shotTime+=dt;
    const back=phase==='return'?-1:1;
    const reveal=(1-THREE.MathUtils.smoothstep(shotTime,0,3))*(phase==='ascent'?11:phase==='landed'?8:0);
    eye.set(reveal,phase==='descent'||phase==='landed'?10:6,back*20).add(ship.p);
    look.set(0,0,-back*7).add(ship.p);if(!cameraReady){cam.position.copy(eye);cameraReady=true}
    else if(cam.position.distanceToSquared(eye)>3600)cam.position.copy(eye);
    else cam.position.lerp(eye,1-Math.exp(-dt*22));
    cam.up.set(0,1,0);cam.lookAt(look);
  }
  return {prepare,begin,end,depart,tick,camera,hint,get phase(){return phase},get objective(){
    if(phase==='ascent'||phase==='orbit')return {p:station.position,l:'Funkring'};
    if(phase==='transfer'&&!crossed)return {p:crossing.position,l:'Transferbogen'};
    if(phase==='return')return {p:start,l:'Horst'};
    return {p:ring.position,l:'Mondfeld'};
  }};
}
