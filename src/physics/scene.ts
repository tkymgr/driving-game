import {decodeElevation,type HeightAt} from '../game/elevation';
import {createTerrainBody} from './terrain';
import {chooseStart,createStartSites,type StartPose} from '../game/start-sites';
import {CAR_OPTIONS,type CarId} from '../game/car-settings';
import * as pc from 'playcanvas';
import type AmmoTypes from 'ammojs3';
import {loadAmmo} from './ammo';
import type { DriveInput } from '../game/controls';
import {collectFlags,countRollover,createFlagSites,nearStart,newChallenge,FLAG_COUNT,type ChallengeState} from '../game/challenge';
import {smoothSteering} from '../game/steering';
import {SLOW_SPEED_LIMIT,targetSpeed} from '../game/speed-settings';
import type { MinaminoMap } from '../game/minamino-map';
import {createCarShowcase} from './car-showcase';
import {createImpactBursts} from './impact-bursts';
import {createMapStream,type ReportMap} from './map-stream';
import type {TrafficCount} from '../game/traffic-settings';
import {createTownTraffic} from './town-traffic';
import {fitModel,loadKenneyModels,loadModel} from './model-assets';

export interface DriveState {
  speed:number;hits:number;airborne:boolean;upsideDown:boolean;heading:number;position:{x:number;y:number;z:number};
}
export async function createDriveScene(canvas:HTMLCanvasElement,previewArea:HTMLElement,map:MinaminoMap,readInput:()=>DriveInput,
  readSpeedLimit:()=>number,report:(state:DriveState)=>void,onImpact:(strength:number)=>void,
  rules:{trafficCount:TrafficCount;reportMap:ReportMap;readAccidentChance:()=>number;report:(state:ChallengeState)=>void}) {
  const Ammo=await loadAmmo();
  const app=new pc.Application(canvas,{graphicsDeviceOptions:{antialias:true,alpha:false}});
  app.systems.rigidbody!.onLibraryLoaded();app.maxDeltaTime=1/30;
  app.systems.rigidbody!.gravity=new pc.Vec3(0,-16,0);
  app.graphicsDevice.maxPixelRatio=Math.min(devicePixelRatio,1.6);
  app.setCanvasFillMode(pc.FILLMODE_NONE);app.setCanvasResolution(pc.RESOLUTION_AUTO);
  const materials:pc.StandardMaterial[]=[],assets:pc.Asset[]=[],vehicles:Vehicle[]=[];
  let disposed=false,paused=true,hits=0,lastHit=-10,elapsed=0,reportTime=0;
  let player:Vehicle|undefined;
  let showcase:ReturnType<typeof createCarShowcase>|undefined;
  let town:ReturnType<typeof createMapStream>|undefined;
  let removeGround:(()=>void)|undefined;
  let observer:ResizeObserver|undefined;
  const dispose=()=>{
    if(disposed)return;disposed=true;observer?.disconnect();
    for(const vehicle of vehicles)vehicle.dispose();
    town?.dispose();removeGround?.();app.destroy();showcase?.dispose();for(const asset of assets)asset.unload();for(const m of materials)m.destroy();
  };
  const material=(hex:string,emission=0)=>{
    const m=new pc.StandardMaterial();m.diffuse.fromString(hex);m.gloss=.22;
    if(emission){m.emissive.fromString(hex);m.emissiveIntensity=emission;}
    m.update();materials.push(m);return m;
  };
  const colors={grass:material('#a6cfa8'),
    white:material('#fff8e8'),
    orange:material('#f4aa5b'),pink:material('#e99ba0'),blue:material('#73b7cf'),mint:material('#69b7a5'),
    yellow:material('#f7d974')};
  function shape(name:string,type:'box'|'cylinder',parent:pc.Entity,
    x:number,y:number,z:number,w:number,h:number,d:number,mat:pc.Material,shadow=true){
    const e=new pc.Entity(name);parent.addChild(e);e.setLocalPosition(x,y,z);e.setLocalScale(w,h,d);
    e.addComponent('render',{type,material:mat,castShadows:shadow,receiveShadows:true});return e;
  }
  let heightAt:HeightAt;
  class Vehicle {
    entity:pc.Entity;body:AmmoTypes.btRigidBody;vehicle:AmmoTypes.btRaycastVehicle;
    tuning:AmmoTypes.btVehicleTuning;raycaster:AmmoTypes.btDefaultVehicleRaycaster;
    home:pc.Vec3;homeYaw:number;
    allocated:AmmoTypes.btVector3[]=[];steer=0;
    constructor(name:string,x:number,z:number,yaw:number,model:pc.Entity,isPlayer=false){
      this.home=new pc.Vec3(x,heightAt(x,z)+1.55,z);this.homeYaw=yaw;
      this.entity=new pc.Entity(name);app.root.addChild(this.entity);this.entity.setPosition(x,heightAt(x,z)+1.55,z);this.entity.setEulerAngles(0,yaw,0);
      this.entity.addChild(model);
      for(const r of model.findComponents('render')){r.castShadows=true;r.receiveShadows=true;}
      this.entity.addComponent('collision',{type:'box',halfExtents:new pc.Vec3(isPlayer?1.26:1.15,.65,isPlayer?2.24:2.07)});
      this.entity.addComponent('rigidbody',{type:'dynamic',mass:600,friction:.5,restitution:.08,linearDamping:.08,angularDamping:.65});
      this.body=this.entity.rigidbody!.body;this.body.setActivationState(4);
      this.tuning=new Ammo.btVehicleTuning();this.raycaster=new Ammo.btDefaultVehicleRaycaster(app.systems.rigidbody!.dynamicsWorld);
      this.vehicle=new Ammo.btRaycastVehicle(this.tuning,this.body,this.raycaster);
      this.vehicle.setCoordinateSystem(0,1,2);app.systems.rigidbody!.dynamicsWorld.addAction(this.vehicle);
      const down=new Ammo.btVector3(0,-1,0),axle=new Ammo.btVector3(-1,0,0);
      this.allocated.push(down,axle);
      for(let i=0;i<4;i++){
        const connection=new Ammo.btVector3(i%2===0?-1.02:1.02,-.43,i<2?1.52:-1.52);this.allocated.push(connection);
        const wheel=this.vehicle.addWheel(connection,down,axle,.35,.43,this.tuning,i<2);
        wheel.set_m_suspensionStiffness(36);wheel.set_m_wheelsDampingRelaxation(4.4);wheel.set_m_wheelsDampingCompression(3.4);
        wheel.set_m_frictionSlip(2.6);wheel.set_m_rollInfluence(.07);wheel.set_m_maxSuspensionForce(9500);
      }
      vehicles.push(this);
    }
    drive(input:DriveInput,dt:number,limit=43,enforceLimit=false){
      const speed=this.vehicle.getCurrentSpeedKmHour();
      const magnitude=Math.abs(speed),highSpeedFactor=Math.max(1,magnitude/45);
      const steering=input.steer*(.48-Math.min(magnitude,43)*.003)/(highSpeedFactor*highSpeedFactor);
      this.steer=this===player?smoothSteering(this.steer,steering,dt):pc.math.lerp(this.steer,steering,1-Math.exp(-8*dt));
      const gentleDrive=enforceLimit&&limit===SLOW_SPEED_LIMIT&&input.throttle>=0;
      const sharpness=gentleDrive?pc.math.clamp((Math.abs(input.steer)-.55)/.45,0,1):0;
      const target=targetSpeed(limit,input.throttle);
      const forwardLimit=Math.min(target,limit-15*sharpness);
      const hillAssist=Math.max(0,-this.entity.forward.y)*1500;
      const forwardForce=gentleDrive?650+650*pc.math.clamp(speed/limit,0,1)+hillAssist:2900;
      const direction=Math.sign(input.throttle);
      const opposing=direction*speed< -1;
      const force=input.brake||input.autoBrake||opposing?0:direction*(.6+.4*Math.abs(input.throttle))*(input.throttle<0?1900:forwardForce);
      const capped=input.throttle>0?speed>forwardLimit:speed< -target;
      // Releasing the drive pad applies the brake independently of steering.
      const overspeed=enforceLimit&&(speed>limit+2||direction*speed>target+1);
      const slowingForTurn=sharpness>0&&speed>forwardLimit+1.5;
      const brake=input.brake?190:input.autoBrake?40:opposing?95:overspeed?20:slowingForTurn?12:input.throttle?0:magnitude<2?40:3;
      // Counter residual creep on a slope only after braking to walking speed.
      if(this===player&&input.autoBrake&&magnitude<2&&this.entity.up.y>.8){
        const body=this.entity.rigidbody!,v=body.linearVelocity;
        if(Math.hypot(v.x,v.z)<.55&&this.vehicle.getWheelInfo(0).get_m_raycastInfo().get_m_isInContact()
          &&this.vehicle.getWheelInfo(3).get_m_raycastInfo().get_m_isInContact()){
          body.applyImpulse(-v.x*body.mass,0,-v.z*body.mass);
        }
      }
      for(let i=0;i<4;i++){
        this.vehicle.applyEngineForce(capped?0:force,i);
        this.vehicle.setBrake(brake,i);
        if(i<2)this.vehicle.setSteeringValue(this.steer,i);
      }
    }
    hide(){
      if(!this.entity.enabled)return;
      app.systems.rigidbody!.dynamicsWorld.removeAction(this.vehicle);
      this.entity.enabled=false;
    }
    resume(){
      if(this.entity.enabled)return;
      this.entity.enabled=true;
      app.systems.rigidbody!.dynamicsWorld.addAction(this.vehicle);
      this.body.setActivationState(4);
    }
    reset(x=this.home.x,z=this.home.z,yaw=this.homeYaw){
      this.resume();
      this.entity.rigidbody!.teleport(x,heightAt(x,z)+1.55,z,0,yaw,0);
      this.entity.rigidbody!.linearVelocity=pc.Vec3.ZERO;this.entity.rigidbody!.angularVelocity=pc.Vec3.ZERO;
      this.body.clearForces();this.vehicle.resetSuspension();this.steer=0;
      for(let i=0;i<4;i++){this.vehicle.applyEngineForce(0,i);this.vehicle.setBrake(190,i);this.vehicle.setSteeringValue(0,i);}
    }
    dispose(){
      if(this.entity.enabled)app.systems.rigidbody!.dynamicsWorld.removeAction(this.vehicle);
      Ammo.destroy(this.vehicle);Ammo.destroy(this.raycaster);Ammo.destroy(this.tuning);this.allocated.forEach(v=>Ammo.destroy(v));
    }
  }
  try {
    const [cars,kenney,elevation]=await Promise.all([
      Promise.all(CAR_OPTIONS.map(async({id})=>({id,resource:await loadModel(app,assets,id)}))),
      loadKenneyModels(app,assets),
      fetch(import.meta.env.BASE_URL+'maps/elevation.bin').then(async response=>{
        if(!response.ok)throw new Error('ちけいを よみこめませんでした。');
        return decodeElevation(await response.arrayBuffer());
      }),
    ]);
    app.scene.ambientLight.set(.67,.72,.74);
    const sun=new pc.Entity('ひなた');sun.addComponent('light',{type:'directional',color:new pc.Color(1,.94,.82),intensity:1.5,
      castShadows:true,shadowDistance:85,shadowResolution:2048,shadowBias:.25,normalOffsetBias:.08});
    sun.setEulerAngles(52,32,0);app.root.addChild(sun);
    const [minX,minZ,maxX,maxZ]=map.bounds;
    heightAt=elevation.heightAt;
    removeGround=createTerrainBody(app.systems.rigidbody!.dynamicsWorld,Ammo,elevation);
    const bursts=createImpactBursts(app.root,[colors.yellow,colors.orange,colors.pink,colors.blue,colors.mint,colors.white],heightAt);
    // The perimeter colliders extend above the highest point. Visible rails are streamed.
    for(const side of [-1,1])for(const alongX of [true,false]){
      const wall=new pc.Entity('まちのふち');
      app.root.addChild(wall);
      const x=side*(maxX+1),z=side*(maxZ+1);
      wall.setPosition(alongX?0:x,elevation.max/2,alongX?z:0);
      wall.addComponent('collision',{type:'box',halfExtents:new pc.Vec3(
        alongX?maxX+1:1,elevation.max/2+12,alongX?1:maxZ+1)});
      wall.addComponent('rigidbody',{type:'static',friction:.7,restitution:.16});
    }
    const city=createMapStream(app,map,kenney,bursts,rules.reportMap,heightAt,colors.grass);
    town=city;
    const flagSites=createFlagSites(map);
    let challenge:ChallengeState;
    const flagMaterial=material('#ffbe51',.3);
    const flagEntities=Array.from({length:FLAG_COUNT},()=>{
      const entity=new pc.Entity('あつめる はた');
      app.root.addChild(entity);
      shape('めじるし','cylinder',entity,0,.075,0,9,.08,9,flagMaterial,false);
      shape('はたの ぼう','cylinder',entity,0,3.55,0,.14,7.1,.14,colors.white,false);
      shape('はた','box',entity,1.3,6.5,0,2.6,1.55,.19,flagMaterial,false);
      shape('はた','box',entity,0,6.5,1.3,.19,1.55,2.6,flagMaterial,false);
      return entity;
    });
    const showChallenge=()=>{
      challenge.flags.forEach((flag,i)=>{
        const {x,z}=flag;
        flagEntities[i].setPosition(x,heightAt(x,z),z);
        const marker=flagEntities[i].children[0];
        const normal=new pc.Vec3(heightAt(x-3,z)-heightAt(x+3,z),6,heightAt(x,z-3)-heightAt(x,z+3)).normalize();
        marker.setLocalRotation(new pc.Quat().setFromDirections(pc.Vec3.UP,normal));
        flagEntities[i].enabled=!flag.collected;
      });
      rules.report({...challenge,flags:challenge.flags.map(flag=>({...flag}))});
    };
    const playerModel=new pc.Entity('走行車両');
    const previewModel=new pc.Entity('展示車両');
    const models=cars.map(({id,resource})=>{
      const driving=resource.instantiateRenderEntity(),preview=resource.instantiateRenderEntity();
      playerModel.addChild(driving);
      previewModel.addChild(preview);
      // GLBのWheel0〜3はAmmoと同じ順（前 -X/+X、後 -X/+X）。
      const wheels=Array.from({length:4},(_,index)=>{
        const wheel=driving.findByName('Wheel'+index);
        if(!wheel)throw new Error(id+' のタイヤが みつかりません。');
        return wheel;
      });
      return {id,driving,preview,wheels};
    });
    let activeWheels=models[0].wheels;
    function selectCar(selected:CarId){
      for(const {id,driving,preview,wheels} of models){
        driving.enabled=preview.enabled=id===selected;
        if(id===selected)activeWheels=wheels;
      }
    }
    selectCar(CAR_OPTIONS[0].id);
    playerModel.setLocalScale(4.8,4.8,4.8);playerModel.setLocalPosition(0,-1.08,0);
    const {sedan,delivery,ambulance,police,firetruck}=kenney.traffic;
    const fitTrafficModel=(resource:pc.ContainerResource,height:number)=>fitModel(resource,2.3,height,4.14,-1.08);
    const townFleet=[
      {name:'パトカー',model:police,height:1.5},
      {name:'はいたつのくるま',model:delivery,height:1.75},
      {name:'きゅうきゅうしゃ',model:ambulance,height:1.7},
      {name:'しょうぼうしゃ',model:firetruck,height:1.9},
      {name:'セダン',model:sedan,height:1.4},
      {name:'はいたつのくるま',model:delivery,height:1.75},
    ];
    const startSites=createStartSites(map,[
      ...map.buildings.map(([x,z,w,d])=>({home:{x,z},radius:Math.hypot(w,d)/2})),
    ]).filter(start=>flagSites.some(site=>nearStart(site,start)));
    let home=chooseStart(startSites);
    let trafficCount=rules.trafficCount;
    const townTraffic=createTownTraffic(map.roads,({x,z,yaw},index)=>{
      const {name,model,height}=townFleet[index%townFleet.length];
      return new Vehicle('まちの'+name+' '+(index+1),x,z,yaw,fitTrafficModel(model,height));
    },home,trafficCount);
    let mapReady=city.update(home);
    challenge=newChallenge(flagSites,home);
    player=new Vehicle('おうちのくるま',home.x,home.z,home.yaw,playerModel,true);
    playerModel.enabled=false;
    const driver=player;
    let safePose=home,earlierPose=home,recoveryPose=home,checkpointAt=0;
    let queuedRollover=false,rolloverLockedUntil=0,tiltedFor=0,recoverAt=0;
    for(const car of vehicles){
      if(car===player)continue;
      bursts.register({entity:car.entity,home:car.home,radius:2.4,large:true,
        hide(){car.hide();},
        restore(){townTraffic.restoreVehicle(car.entity);},
      });
    }
    function setTraffic(count:TrafficCount){
      trafficCount=count;
      for(const car of vehicles)if(car!==driver)bursts.cancelRestore(car.entity);
      townTraffic.configure(driver.entity.getPosition(),count);
    }
    // A head-on impact can bring both vehicles nearly to rest before collisionstart fires.
    const impactVelocities=new Map(vehicles.map(({entity})=>[entity,new pc.Vec3()] as const));
    const playerVelocity=impactVelocities.get(player.entity)!;
    function countImpact(strength:number){
      if(elapsed-lastHit<.35)return;
      hits++;lastHit=elapsed;onImpact(strength);
    }
    function hitObject(entity:pc.Entity,strength:number,origin?:pc.Vec3){
      if(bursts.isResistant(entity,rules.readAccidentChance())){
        if(strength>=2.2&&!queuedRollover&&elapsed>=rolloverLockedUntil&&!challenge.recovering){
          queuedRollover=true;countImpact(strength);
        }
      }else if(bursts.queue(entity,strength,origin))countImpact(strength);
    }
    player.entity.collision!.on('collisionstart',(contact:pc.ContactResult)=>{
      if(paused||contact.other.rigidbody?.type!=='dynamic')return;
      const otherVelocity=impactVelocities.get(contact.other)??contact.other.rigidbody.linearVelocity;
      const relative=playerVelocity.clone().sub(otherVelocity).length();
      if(relative>=1.4)hitObject(contact.other,relative);
    });
    player.entity.collision!.on('contact',(contact:pc.ContactResult)=>{
      if(paused||contact.other.rigidbody?.type!=='static')return;
      const speed=Math.hypot(playerVelocity.x,playerVelocity.z);
      if(speed<2.2)return;
      const hit=city.findSceneryHit(contact.other,contact.contacts)??contact.other;
      hitObject(hit,speed,contact.contacts[0]?.pointOther);
    });
    const camera=new pc.Entity('おいかけカメラ');camera.addComponent('camera',{fov:52,nearClip:.15,farClip:480,clearColor:new pc.Color(.77,.88,.88)});app.root.addChild(camera);
    const bounds=new pc.BoundingSphere(new pc.Vec3(),6);
    function visible({x,z}:{x:number;z:number}){
      bounds.center.set(x,heightAt(x,z)+1.5,z);
      return camera.camera!.frustum.containsSphere(bounds)!==0;
    }
    const display=createCarShowcase(app,previewModel,camera.camera!,sun.light!);
    showcase=display;
    let camHeading=0;
    const alignCamera=(pose:StartPose)=>{
      camHeading=pose.yaw*Math.PI/180;
      const x=pose.x-Math.sin(camHeading)*11,z=pose.z-Math.cos(camHeading)*11;
      camera.setPosition(x,heightAt(x,z)+7.55,z);
      camera.lookAt(pose.x,heightAt(pose.x,pose.z)+2.25,pose.z);
    };
    alignCamera(home);
    const resize=()=>{
      const host=canvas.parentElement!;
      if(host.clientWidth&&host.clientHeight){
        app.resizeCanvas(host.clientWidth,host.clientHeight);
        display.resize(host.clientWidth,host.clientHeight,previewArea.clientHeight);
      }
      canvas.style.width='100%';canvas.style.height='100%';
    };
    observer=new ResizeObserver(resize);observer.observe(canvas.parentElement!);observer.observe(previewArea);resize();
    const snapshot=():DriveState=>{
      const p=player!.entity.getPosition();let grounded=0;
      for(let i=0;i<4;i++)if(player!.vehicle.getWheelInfo(i).get_m_raycastInfo().get_m_isInContact())grounded++;
      // Ignore vertical settling and jump velocity in the dashboard speed.
      const velocity=player!.entity.rigidbody!.linearVelocity;
      const horizontalSpeed=Math.hypot(velocity.x,velocity.z)*3.6;
      return {speed:horizontalSpeed,hits,airborne:grounded===0&&p.y-heightAt(p.x,p.z)>1.8,
        upsideDown:player!.entity.up.y<.2,heading:camHeading,position:{x:p.x,y:p.y,z:p.z}};
    };
    const resetCar=(pose=home)=>{
      mapReady=city.update(pose);
      driver.reset(pose.x,pose.z,pose.yaw);
      alignCamera(pose);
      lastHit=elapsed;queuedRollover=false;tiltedFor=0;recoverAt=0;rolloverLockedUntil=elapsed+.5;
      safePose=earlierPose=recoveryPose=pose;checkpointAt=elapsed+.5;
      if(challenge.recovering){challenge.recovering=false;showChallenge();}
      report(snapshot());
    };
    const resetRound=()=>{
      home=chooseStart(startSites,home);
      challenge=newChallenge(flagSites,home);bursts.rerollResistance();
      hits=0;resetCar();bursts.reset();townTraffic.configure(home,trafficCount);city.flush();showChallenge();report(snapshot());
    };
    function updateChallenge(dt:number,p:pc.Vec3){
      if(queuedRollover){
        queuedRollover=false;rolloverLockedUntil=elapsed+2.2;recoveryPose=earlierPose;
        const axis=driver.entity.forward;
        driver.entity.rigidbody!.applyImpulse(0,2600,0);
        driver.entity.rigidbody!.applyTorqueImpulse(axis.x*3150,0,axis.z*3150);
      }
      if(challenge.recovering){
        if(elapsed>=recoverAt)resetCar(recoveryPose);
        return;
      }
      const upright=driver.entity.up.y;
      tiltedFor=upright<.26?tiltedFor+dt:0;
      if(tiltedFor>=.18&&countRollover(challenge)){
        if(elapsed>=rolloverLockedUntil)recoveryPose=earlierPose;
        recoverAt=elapsed+1.75;showChallenge();return;
      }
      if(upright>.87&&p.y-heightAt(p.x,p.z)<1.8&&elapsed>=checkpointAt&&elapsed>=rolloverLockedUntil){
        earlierPose=safePose;
        safePose={x:p.x,z:p.z,yaw:Math.atan2(-driver.entity.forward.x,-driver.entity.forward.z)*180/Math.PI};
        checkpointAt=elapsed+.6;
      }
      if(p.y-heightAt(p.x,p.z)<7&&collectFlags(challenge,p.x,p.z))showChallenge();
    }
    app.on('frameupdate',(milliseconds:number)=>{
      if(disposed)return;
      mapReady=city.update(driver.entity.getPosition());
      app.timeScale=paused||!mapReady?0:1;
      if(paused){display.update(milliseconds/1000);return;}
      for(const [entity,velocity] of impactVelocities)if(entity.enabled)velocity.copy(entity.rigidbody!.linearVelocity);
    });
    app.on('update',(dt:number)=>{
      if(paused||disposed||!mapReady)return;elapsed+=dt;
      const p=player!.entity.getPosition();
      bursts.update(elapsed,dt,p);city.flush();
      updateChallenge(dt,p);
      if(challenge.result!=='playing')return;
      driver.drive(challenge.recovering?{throttle:0,steer:0,brake:true}:readInput(),dt,readSpeedLimit(),true);
      for(let i=0;i<activeWheels.length;i++){
        const rotation=driver.vehicle.getWheelInfo(i).get_m_rotation();
        activeWheels[i].setLocalEulerAngles(rotation*pc.math.RAD_TO_DEG,i<2?driver.steer*pc.math.RAD_TO_DEG:0,0);
      }
      townTraffic.update(dt,p,visible);
      if(p.y-heightAt(p.x,p.z)< -8||p.x<minX-8||p.x>maxX+8||p.z<minZ-8||p.z>maxZ+8)resetCar();
      const forward=player!.entity.forward.clone().mulScalar(-1);const desired=Math.atan2(forward.x,forward.z);
      camHeading+=Math.atan2(Math.sin(desired-camHeading),Math.cos(desired-camHeading))*(1-Math.exp(-3*dt));
      const speed=Math.abs(player!.vehicle.getCurrentSpeedKmHour()),distance=11+speed*.035;
      const dest=new pc.Vec3(p.x-Math.sin(camHeading)*distance,p.y+6,p.z-Math.cos(camHeading)*distance);
      dest.y+=heightAt(dest.x,dest.z)-heightAt(p.x,p.z);
      const eye=camera.getPosition().clone().lerp(camera.getPosition(),dest,1-Math.exp(-5*dt));
      eye.y=Math.max(eye.y,heightAt(eye.x,eye.z)+2);
      camera.setPosition(eye);
      camera.lookAt(p.x+Math.sin(camHeading)*3,p.y+.7,p.z+Math.cos(camHeading)*3);
      reportTime+=dt;if(reportTime>.09){reportTime=0;report(snapshot());}
    });
    app.timeScale=0;app.start();showChallenge();report(snapshot());
    return {dispose,selectCar,setTraffic,resetCar,resetRound,snapshot,
      inspect:()=>({state:snapshot(),ground:heightAt(driver.entity.getPosition().x,driver.entity.getPosition().z),tiles:city.inspect(),home,startCount:startSites.length,townTraffic:townTraffic.inspect(),bursts:bursts.inspect(),elapsed,challenge,resistant:bursts.inspectResistant(rules.readAccidentChance())}),
      pause(value:boolean){
        paused=value;app.timeScale=value||!mapReady?0:1;
        playerModel.enabled=!value;display.setActive(value);
        if(value)vehicles.forEach(v=>{if(v.entity.enabled)v.drive({steer:0,throttle:0,brake:true},1);});
      }};
  }catch(error){dispose();throw error;}
}
