import type * as pc from 'playcanvas';
import {nearbyTiles,type TileData,type Tile} from '../game/map-tiles';
import type {MinaminoMap,Road} from '../game/minamino-map';
import {createMinaminoTown} from './minamino-town';
import type {createImpactBursts} from './impact-bursts';

type District=ReturnType<typeof createMinaminoTown>;
type MapState='ready'|'loading'|'offline';
export type ReportMap=(roads:Road[],state:MapState)=>void;

export function createMapStream(app:pc.Application,map:MinaminoMap,models:Parameters<typeof createMinaminoTown>[2],
  bursts:ReturnType<typeof createImpactBursts>,report:ReportMap,heightAt:(x:number,z:number)=>number,grass:pc.Material){
  const active=new Map<string,{district:District;roads:Road[]}>();
  const pending=new Map<string,AbortController>();
  const loaded=new Map<string,TileData>();
  const retryAt=new Map<string,number>();
  let tiles:Tile[]=[],lastX=Infinity,lastZ=Infinity,state:MapState='ready',changed=true;

  function remove(key:string){
    const current=active.get(key);
    if(current){
      for(const {entity} of current.district.targets)bursts.unregister(entity);
      current.district.dispose();
      active.delete(key);
      changed=true;
    }
    pending.get(key)?.abort();
    pending.delete(key);loaded.delete(key);retryAt.delete(key);
  }

  async function request(key:string){
    const controller=new AbortController();
    pending.set(key,controller);
    const timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(import.meta.env.BASE_URL+'maps/tiles/'+key+'.json',{signal:controller.signal});
      if(!response.ok)throw new Error('地図の読み込みに失敗しました');
      const data:TileData=await response.json();
      if(pending.get(key)===controller){loaded.set(key,data);retryAt.delete(key);}
    }catch{
      if(pending.get(key)===controller)retryAt.set(key,performance.now()+4000);
    }finally{
      clearTimeout(timeout);
      if(pending.get(key)===controller)pending.delete(key);
    }
  }

  function mount(key:string,data:TileData){
    const [i,j]=key.split('_').map(Number);
    const district=createMinaminoTown(app,{...data,bounds:map.bounds,tileSize:map.tileSize},models,
      {x:i*map.tileSize,z:j*map.tileSize,heightAt,grass});
    for(const {entity,home,radius,setVisible,large} of district.targets){
      bursts.register({entity,home,radius,large,
        hide(){setVisible(false);entity.enabled=false;},
        restore(){if(!entity.enabled){entity.enabled=true;setVisible(true);}},
      });
    }
    active.set(key,{district,roads:data.roads});
    loaded.delete(key);changed=true;
  }

  // Runs before the physics step, including when the simulation waits for a missing tile.
  function update({x,z}:{x:number;z:number}){
    if(Math.hypot(x-lastX,z-lastZ)>12){
      lastX=x;lastZ=z;
      const next=nearbyTiles(map,x,z);
      const keep=new Set(next.map(tile=>tile.key));
      for(const {key} of tiles)if(!keep.has(key))remove(key);
      tiles=next;
    }
    let mounted=false;
    let waiting=false,failed=false;
    for(const {key,distance} of tiles){
      if(active.has(key)||distance>560)continue;
      const data=loaded.get(key);
      if(data&&!mounted){mount(key,data);mounted=true;continue;}
      if(!data&&!pending.has(key)&&pending.size<4&&performance.now()>=(retryAt.get(key)??0))void request(key);
      if(distance<110){waiting=true;if(retryAt.has(key))failed=true;}
    }
    const nextState:MapState=failed?'offline':waiting?'loading':'ready';
    if(changed||state!==nextState){
      state=nextState;changed=false;
      report([...active.values()].flatMap(item=>item.roads),state);
    }
    return state==='ready';
  }
  return {
    update,
    flush(){for(const {district} of active.values())district.flush();},
    findSceneryHit(block:pc.Entity,points:pc.ContactPoint[]){
      for(const {district} of active.values()){
        const hit=district.findSceneryHit(block,points);
        if(hit)return hit;
      }
    },
    inspect:()=>({active:[...active.keys()],pending:[...pending.keys()],state}),
    dispose(){for(const {key} of tiles)remove(key);},
  };
}
