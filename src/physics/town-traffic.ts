import * as pc from 'playcanvas';
import {MAX_TRAFFIC,type TrafficCount} from '../game/traffic-settings.ts';
import type {DriveInput} from '../game/controls';
import type {MapPoint,Road} from '../game/minamino-map';

// Intersections on the two carriageways and at either end of Ipponsugi Park Street.
const eastNorth:MapPoint=[-487.38,352.22],eastSouth:MapPoint=[-489.35,324.95];
const westNorth:MapPoint=[288.6,178.13],westSouth:MapPoint=[279.85,152.61];
const northGate:MapPoint=[-11.57,277.8],southGate:MapPoint=[-18.14,236.32];
const eastPark:MapPoint=[-474.39,185.66];
const monorailSouth:MapPoint=[581.1,91.94],monorailNorth:MapPoint=[973.5,806.21];
const roadSouth:MapPoint=[560.05,66.5],roadWest:MapPoint=[569.52,63.82];
const westCrossingSouth:MapPoint=[1529.62,522.99],westCrossingNorth:MapPoint=[1517.54,558.4];
const metasequoia:MapPoint=[1214.97,804.04],monorailReturn:MapPoint=[961.09,806.92];
const returnSouth:MapPoint=[569.81,94.38];
const ochiai:MapPoint=[28.72,484.72],toyogaoka:MapPoint=[20.79,485.77];
const kaitori:MapPoint=[-475.81,537.86],aokiba:MapPoint=[404.86,520.06];
const parkSouth:MapPoint=[24.33,-121.17],parkWest:MapPoint=[180.76,9.16];
const circuits:MapPoint[][]=[
  [eastSouth,southGate,westSouth,eastPark,eastSouth],
  [westSouth,westNorth,northGate,eastNorth,eastSouth,eastPark,westSouth],
  [roadSouth,roadWest,westCrossingSouth,westCrossingNorth,metasequoia,monorailReturn,returnSouth,roadSouth],
  [monorailSouth,monorailNorth,metasequoia,westCrossingNorth,monorailSouth],
  // Neighbourhood streets around Ipponsugi Park, including the narrower connecting roads.
  [eastPark,[-135.27,-330.54],parkSouth,eastPark],
  [parkSouth,[-135.27,-330.54],[-252.26,-694.39],[453.89,-201.77],[456.19,-194.23],parkWest,parkSouth],
  [[-230.87,63.78],[-147.22,-26.87],[-32.42,195.83],[-230.87,63.78]],
  [parkWest,[426.34,8.88],[520.34,-30.66],roadSouth,westSouth,parkWest],
  // Ochiai, Aokiba, Toyogaoka and Kaitori.
  [westNorth,aokiba,ochiai,southGate,westSouth,westNorth],
  [westNorth,returnSouth,[637.72,276.15],[337.38,320.63],westNorth],
  [aokiba,[616.83,538.58],[745.3,444.95],[637.72,276.15],[337.38,320.63],aokiba],
  [ochiai,aokiba,[401.19,875.73],[19.78,913.52],ochiai],
  [northGate,toyogaoka,[-208.92,599.88],kaitori,eastNorth,northGate],
  [toyogaoka,[-253.78,719.31],[-463.9,728.84],[-466.17,692.41],kaitori,[-208.92,599.88],toyogaoka],
  [eastNorth,kaitori,[-693.93,665.89],[-921.88,602.99],[-934.55,423.75],[-762.3,399.66],eastNorth],
  [eastSouth,[-498.3,261.82],[-877.81,223.99],[-944.36,293],[-941.8,327.56],[-938.01,378.73],eastSouth],
];

type Segment={x:number;z:number;dx:number;dz:number;start:number;length:number};
const distance=(a:MapPoint,b:MapPoint)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

function lanePoints(roads:Road[],junctions:MapPoint[]){
  const points:MapPoint[]=[];
  for(let i=1;i<junctions.length;i++){
    const from=junctions[i-1],to=junctions[i];
    let path:MapPoint[]|undefined;
    for(const road of roads){
      const start=road.points.findIndex(point=>distance(point,from)<.5);
      const end=road.points.findIndex(point=>distance(point,to)<.5);
      if(start<0||end<0||start===end)continue;
      path=start<end?road.points.slice(start,end):road.points.slice(end+1,start+1).reverse();
      break;
    }
    if(!path)return [];
    for(const point of path){
      if(!points.length||distance(point,points.at(-1)!)>.05)points.push(point);
    }
  }
  const normals=points.map((point,i):MapPoint=>{
    const next=points[(i+1)%points.length],length=distance(point,next);
    return [(next[1]-point[1])/length,(point[0]-next[0])/length];
  });
  return points.map(([x,z],i):MapPoint=>{
    const previous=normals[(i+normals.length-1)%normals.length],next=normals[i];
    const offset=1.9/Math.max(.65,1+previous[0]*next[0]+previous[1]*next[1]);
    return [x+(previous[0]+next[0])*offset,z+(previous[1]+next[1])*offset];
  });
}

class Lane {
  readonly segments:Segment[]=[];
  readonly length:number;
  constructor(points:MapPoint[]){
    let start=0;
    for(let i=0;i<points.length;i++){
      const [x,z]=points[i],[endX,endZ]=points[(i+1)%points.length];
      const length=Math.hypot(endX-x,endZ-z);
      if(length<.01)continue;
      this.segments.push({x,z,dx:(endX-x)/length,dz:(endZ-z)/length,start,length});
      start+=length;
    }
    this.length=start;
  }

  pose(progress:number){
    const wrapped=((progress%this.length)+this.length)%this.length;
    const segment=this.segments.find(s=>wrapped<s.start+s.length)??this.segments[0];
    const d=wrapped-segment.start;
    return {x:segment.x+segment.dx*d,z:segment.z+segment.dz*d,yaw:Math.atan2(segment.dx,segment.dz)*180/Math.PI};
  }

  track(x:number,z:number,progress:number){
    let best=progress,distanceSquared=Infinity;
    for(const s of this.segments){
      const start=s.start+Math.round((progress-s.start-s.length/2)/this.length)*this.length;
      if(start>progress+24||start+s.length<progress-15)continue;
      const d=pc.math.clamp((x-s.x)*s.dx+(z-s.z)*s.dz,Math.max(0,progress-15-start),Math.min(s.length,progress+24-start));
      const error=(x-s.x-d*s.dx)**2+(z-s.z-d*s.dz)**2;
      if(error<distanceSquared){best=start+d;distanceSquared=error;}
    }
    return {progress:((best%this.length)+this.length)%this.length,distance:Math.sqrt(distanceSquared)};
  }
}

type Point={x:number;z:number};
type Slot=Point & {yaw:number;lane:Lane;progress:number};
const range=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const localQuota=(count:TrafficCount)=>Math.round(count/10);

export function trafficSlots(roads:Road[]){
  const slots=circuits.flatMap(junctions=>{
    const lane=new Lane(lanePoints(roads,junctions));
    const count=Math.floor(lane.length/22);
    return Array.from({length:count},(_,i)=>{
      const progress=lane.length*(i+.5)/count;
      return {lane,progress,...lane.pose(progress)};
    });
  });
  // Interleave the loops deterministically so even a small fleet covers the map.
  return slots.map((slot,i)=>({slot,order:i*.61803398875%1}))
    .sort((a,b)=>a.order-b.order).map(({slot})=>slot);
}

export function planTraffic(slots:Slot[],player:Point,count:TrafficCount){
  const chosen:Slot[]=[];
  const safe=slots.filter(slot=>range(slot,player)>=36);
  const nearby=safe.filter(slot=>range(slot,player)<=200)
    .sort((a,b)=>range(a,player)-range(b,player));
  for(const slot of nearby){
    if(chosen.length>=localQuota(count))break;
    if(chosen.every(other=>range(slot,other)>=30))chosen.push(slot);
  }
  for(const slot of safe){
    if(chosen.length>=count)break;
    if(chosen.every(other=>range(slot,other)>=18))chosen.push(slot);
  }
  return chosen;
}

type RoadVehicle={entity:pc.Entity;home:pc.Vec3;hide:()=>void;resume:()=>void;drive:(input:DriveInput,dt:number,limit:number,brakeOverLimit:boolean)=>void;reset:(x:number,z:number,yaw:number)=>void};
type VehicleFactory=(pose:{x:number;z:number;yaw:number},index:number)=>RoadVehicle;

export function createTownTraffic(roads:Road[],createVehicle:VehicleFactory,player:Point,initial:TrafficCount){
  const slots=trafficSlots(roads);
  const layout=planTraffic(slots,player,initial);
  const traffic=Array.from({length:Math.min(MAX_TRAFFIC,slots.length)},(_,i)=>{
    const slot=layout[i]??slots[i];
    const car=createVehicle(slot,i);
    if(i>=layout.length)car.hide();
    return {slot,car,progress:slot.progress,stalled:0,sleeping:false};
  });
  type Item=typeof traffic[number];
  // Disabled vehicles also include crash victims and unused slots. Only sleepers may wake by distance.
  const inFleet=({car,sleeping}:Item)=>sleeping||car.entity.enabled;
  const sleepDistance=650,wakeDistance=550;
  let count=initial,checkIn=0;
  function spawn(item:Item,slot:Slot){
    item.sleeping=false;
    item.slot=slot;item.progress=slot.progress;item.stalled=0;
    item.car.reset(slot.x,slot.z,slot.yaw);
    item.car.home.copy(item.car.entity.getPosition());
  }

  // Reuse one distant car at a time, only outside the camera and away from the player.
  function replenish(player:Point,visible:(p:Point)=>boolean){
    const fleet=traffic.filter(inFleet);
    const positions=fleet.map(({car})=>car.entity.getPosition());
    if(positions.filter(p=>range(p,player)<200).length>=localQuota(count))return;
    const source=positions.findIndex(p=>range(p,player)>sleepDistance&&!visible(p));
    if(source<0)return;
    const next=slots.find(slot=>{
      const d=range(slot,player);
      return d>=85&&d<=180&&!visible(slot)&&positions.every(p=>range(p,slot)>=32);
    });
    if(next){
      spawn(fleet[source],next);
    }
  }

  return {
    configure(player:Point,next:TrafficCount){
      count=next;checkIn=0;
      const layout=planTraffic(slots,player,count);
      traffic.forEach((item,i)=>{
        if(layout[i])spawn(item,layout[i]);
        else {item.sleeping=false;item.car.hide();}
      });
    },
    update(dt:number,player:pc.Vec3,visible:(p:Point)=>boolean){
      // Keep a margin beyond the camera far plane and avoid toggling at a single boundary.
      const active:Item[]=[];
      for(const item of traffic){
        if(!inFleet(item))continue;
        const p=item.car.entity.getPosition(),distance=range(p,player);
        if(item.sleeping){
          if(distance>wakeDistance&&!visible(p))continue;
          item.car.resume();
          item.sleeping=false;
        }else if(distance>sleepDistance&&!visible(p)){
          item.car.hide();
          item.sleeping=true;
          continue;
        }
        active.push(item);
      }
      const positions=active.map(({car})=>car.entity.getPosition());
      for(const [index,item] of active.entries()){
        const {slot:{lane},car}=item;
        const p=positions[index],located=lane.track(p.x,p.z,item.progress);
        item.progress=located.progress;
        const velocity=car.entity.rigidbody!.linearVelocity;
        const speed=Math.hypot(velocity.x,velocity.z);
        const heading=Math.atan2(-car.entity.forward.x,-car.entity.forward.z);
        const fx=Math.sin(heading),fz=Math.cos(heading);
        let gap=25;
        for(let other=0;other<=positions.length;other++){
          if(other===index)continue;
          const obstacle=positions[other]??player;
          const dx=obstacle.x-p.x,dz=obstacle.z-p.z;
          if(Math.abs(dx)>25||Math.abs(dz)>25||Math.abs(obstacle.y-p.y)>2)continue;
          const ahead=dx*fx+dz*fz;
          if(ahead>0&&ahead<gap&&Math.abs(dx*fz-dz*fx)<1.9)gap=ahead;
        }
        item.stalled=(speed<.45&&gap>8)||car.entity.up.y<.2||located.distance>11?item.stalled+dt:0;
        // A recovery must neither remove a visible car nor place one in front of the camera.
        if(item.stalled>6&&range(p,player)>28&&!visible(p)){
          const next=item.progress+14,pose=lane.pose(next);
          if(range(pose,player)>28&&!visible(pose)&&!positions.some(q=>range(q,pose)<6)){
            item.progress=next;item.stalled=0;car.reset(pose.x,pose.z,pose.yaw);continue;
          }
        }
        const target=lane.pose(item.progress+5+speed*.45);
        const direction=Math.atan2(target.x-p.x,target.z-p.z);
        const turn=Math.atan2(Math.sin(direction-heading),Math.cos(direction-heading));
        const curveLimit=pc.math.clamp(25-Math.abs(turn)*22,12,25);
        const limit=Math.min(curveLimit,Math.max(6,(gap-5.5)*2.4));
        const stopping=gap<7;
        car.drive({steer:pc.math.clamp(turn*1.65,-1,1),throttle:stopping?0:1,brake:false,autoBrake:stopping},dt,limit,true);
      }
      checkIn-=dt;
      if(checkIn<=0){checkIn=1;replenish(player,visible);}
    },
    restoreVehicle(entity:pc.Entity){
      const index=traffic.findIndex(({car})=>car.entity===entity);
      if(index>=0&&index<count)spawn(traffic[index],traffic[index].slot);
    },
    inspect:()=>traffic.filter(inFleet).map(({car,progress,sleeping})=>({sleeping,name:car.entity.name,position:car.entity.getPosition().clone(),progress})),
  };
}
