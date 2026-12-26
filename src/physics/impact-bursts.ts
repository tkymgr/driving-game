import * as pc from 'playcanvas';

type Target={entity:pc.Entity;home:pc.Vec3;radius:number;large?:boolean;hide:()=>void;restore:()=>void};
type Fragment={entity:pc.Entity;velocity:pc.Vec3;until:number;size:number};
const RESTORE_AFTER=10;
const FRAGMENT_LIFETIME=1.45;
const MAX_FRAGMENTS=64;

export function createImpactBursts(root:pc.Entity,palette:pc.Material[],heightAt:(x:number,z:number)=>number){
  const targets=new Map<pc.Entity,Target>();
  const resistance=new Map<pc.Entity,number>();
  const pending=new Map<Target,{strength:number;origin:pc.Vec3}>();
  const hidden=new Map<Target,number>();
  const fragments:Fragment[]=[];
  let nextFragment=0;

  function queue(entity:pc.Entity,strength:number,origin?:pc.Vec3){
    const target=targets.get(entity);
    if(!target||!entity.enabled||pending.has(target)||hidden.has(target))return false;
    pending.set(target,{strength,origin:(origin??entity.getPosition()).clone()});
    return true;
  }

  function scatter(origin:pc.Vec3,strength:number,large:boolean,now:number){
    const count=large?15:8;
    const force=pc.math.clamp(strength*.3+3,4,11);
    for(let i=0;i<count;i++){
      const slot=nextFragment++%MAX_FRAGMENTS;
      let part=fragments[slot];
      if(!part){
        const entity=new pc.Entity('はじけた かけら');
        entity.addComponent('render',{type:'box',material:palette[slot%palette.length],castShadows:false,receiveShadows:false});
        root.addChild(entity);
        part=fragments[slot]={entity,velocity:new pc.Vec3(),until:0,size:0};
      }
      const angle=(i+Math.random()*.63)*Math.PI*2/count;
      const speed=force*(.55+Math.random()*.65),spread=large?.65:.32;
      const x=Math.sin(angle),z=Math.cos(angle);
      part.velocity.set(x*speed,force*.55+Math.random()*4.5,z*speed);
      part.size=(large?.31:.21)+Math.random()*.28;
      part.until=now+FRAGMENT_LIFETIME;
      part.entity.setPosition(origin.x+x*spread,Math.max(.35,origin.y)+Math.random()*.45,origin.z+z*spread);
      part.entity.setEulerAngles(angle*46,angle*74,angle*33);
      part.entity.setLocalScale(part.size,part.size,part.size);
      part.entity.enabled=true;
    }
  }

  function update(now:number,dt:number,player:pc.Vec3){
    // Collision callbacks only queue events. Bodies are removed after the physics step.
    for(const [target,{origin,strength}] of pending){
      target.hide();
      hidden.set(target,now+RESTORE_AFTER);
      scatter(origin,strength,!!target.large,now);
    }
    pending.clear();
    for(const [target,restoreAt] of hidden){
      const offset=Math.hypot(player.x-target.home.x,player.z-target.home.z);
      if(now<restoreAt||offset<target.radius+1.6)continue;
      target.restore();
      hidden.delete(target);
    }
    for(const {entity,velocity,until,size} of fragments){
      if(!entity.enabled)continue;
      if(now>=until){entity.enabled=false;continue;}
      const position=entity.getPosition();
      velocity.y-=17*dt;
      const y=position.y+velocity.y*dt,floor=heightAt(position.x,position.z)+size/2;
      if(y<floor&&velocity.y<0){velocity.y*= -.32;velocity.x*=.75;velocity.z*=.75;}
      entity.setPosition(position.x+velocity.x*dt,Math.max(y,floor),position.z+velocity.z*dt);
      entity.rotateLocal(130*dt,195*dt,95*dt);
      const scale=size*Math.min(1,(until-now)/.3);
      entity.setLocalScale(scale,scale,scale);
    }
  }

  return {
    register(target:Target){targets.set(target.entity,target);resistance.set(target.entity,Math.random());},
    cancelRestore(entity:pc.Entity){
      const target=targets.get(entity);
      if(target){pending.delete(target);hidden.delete(target);}
    },
    unregister(entity:pc.Entity){
      this.cancelRestore(entity);
      targets.delete(entity);resistance.delete(entity);
    },
    isResistant(entity:pc.Entity,chance:number){return entity.enabled&&(resistance.get(entity)??1)<chance;},
    rerollResistance(){for(const entity of targets.keys())resistance.set(entity,Math.random());},
    queue,update,
    reset(){
      pending.clear();
      for(const target of targets.values())target.restore();
      hidden.clear();
      for(const {entity} of fragments)entity.enabled=false;
    },
    inspect:()=>({hidden:[...hidden].map(([{entity},restoreAt])=>({name:entity.name,restoreAt})),fragments:fragments.filter(part=>part.entity.enabled).length}),
    inspectResistant:(chance:number)=>[...targets.values()].filter(({entity})=>(resistance.get(entity)??1)<chance)
      .map(({entity,home,radius})=>({name:entity.name,home:home.clone(),radius})),
  };
}
