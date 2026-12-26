import {STEP,type HeightAt} from '../game/elevation';
import {addGround} from './terrain';
import * as pc from 'playcanvas';
import {type Building,type MapPoint,type MinaminoMap,type Road} from '../game/minamino-map';
import {createInstancedModels} from './instanced-models';

type Vertex=[x:number,y:number,z:number];
type Colour=[r:number,g:number,b:number,a:number];

class Geometry {
  positions:number[]=[];
  indices:number[]=[];
  colours:number[]=[];

  face(vertices:Vertex[],colour:Colour){
    const start=this.positions.length/3;
    for(const vertex of vertices){this.positions.push(...vertex);this.colours.push(...colour);}
    for(let i=1;i<vertices.length-1;i++)this.indices.push(start,start+i,start+i+1);
  }

  mesh(device:pc.GraphicsDevice){
    const mesh=new pc.Mesh(device);
    mesh.setPositions(this.positions);
    mesh.setNormals(pc.calculateNormals(this.positions,this.indices));
    mesh.setColors32(this.colours);
    mesh.setIndices(this.indices);
    mesh.update();
    return mesh;
  }
}

// Split road paint at the grid edges and the diagonal of each physics triangle.
// Lifting only the original OSM vertices would cut through hills on long straights.
class RoadGeometry extends Geometry {
  constructor(private heightAt:HeightAt){super();}
  override face(vertices:Vertex[],colour:Colour){
    const split=(polygon:Vertex[],axis:number):void=>{
      if(polygon.length<3)return;
      if(axis===3){
        super.face(polygon.map(([x,y,z])=>[x,y+this.heightAt(x,z),z]),colour);
        return;
      }
      const coordinate=([x,,z]:Vertex)=>axis===0?x:axis===1?z:x+z;
      const values=polygon.map(coordinate);
      const line=(Math.floor((Math.min(...values)+1e-6)/STEP)+1)*STEP;
      if(line>=Math.max(...values)-1e-6){split(polygon,axis+1);return;}
      const low:Vertex[]=[],high:Vertex[]=[];
      for(let i=0;i<polygon.length;i++){
        const j=(i+1)%polygon.length,a=polygon[i],b=polygon[j];
        const u=values[i]-line,v=values[j]-line;
        if(u<=0)low.push(a);
        if(u>=0)high.push(a);
        if(u*v<0){
          const t=u/(u-v);
          const point:Vertex=[a[0]+(b[0]-a[0])*t,a[1],a[2]+(b[2]-a[2])*t];
          low.push(point);high.push(point);
        }
      }
      split(low,axis+1);split(high,axis);
    };
    split(vertices,0);
  }
}

const tileSize=180;
const asphalt:Colour=[116,130,133,255];
const roadEdge:Colour=[227,224,204,255];
const laneMark:Colour=[239,234,206,255];
const walls:Colour[]=[[228,216,190,255],[229,192,179,255],[195,212,202,255],[199,209,222,255],[224,210,163,255]];
const roofs:Colour[]=[[120,138,136,255],[163,118,109,255],[148,156,135,255],[132,140,165,255]];
const glass:Colour=[104,137,148,255];

function perpendicular(a:MapPoint,b:MapPoint):MapPoint{
  const x=b[0]-a[0],z=b[1]-a[1],length=Math.hypot(x,z);
  return [z/length,-x/length];
}

function roadOffsets(road:Road){
  const points=road.points;
  const normals=points.slice(1).map((point,i)=>perpendicular(points[i],point));
  return points.map((_,i):MapPoint=>{
    const previous=normals[i-1]??normals[i],next=normals[i]??previous;
    const scale=1/Math.max(.65,1+previous[0]*next[0]+previous[1]*next[1]);
    return [(previous[0]+next[0])*scale,(previous[1]+next[1])*scale];
  });
}

function addRoadSegment(geometry:Geometry,a:MapPoint,b:MapPoint,left:MapPoint,right:MapPoint,width:number){
  const strip=(radius:number,y:number,colour:Colour)=>geometry.face([
    [a[0]+left[0]*radius,y,a[1]+left[1]*radius],
    [a[0]-left[0]*radius,y,a[1]-left[1]*radius],
    [b[0]-right[0]*radius,y,b[1]-right[1]*radius],
    [b[0]+right[0]*radius,y,b[1]+right[1]*radius],
  ],colour);
  strip(width/2+.45,.025,roadEdge);
  strip(width/2,.046,asphalt);
  const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(width<8||length<8)return;
  const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
  for(let d=3;d+2.5<length-2;d+=9){
    const x=a[0]+dx*d,z=a[1]+dz*d,ex=x+dx*2.5,ez=z+dz*2.5;
    geometry.face([[x+dz*.09,.051,z-dx*.09],[x-dz*.09,.051,z+dx*.09],
      [ex-dz*.09,.051,ez+dx*.09],[ex+dz*.09,.051,ez-dx*.09]],laneMark);
  }
}

function addBuilding(geometry:Geometry,building:Building,index:number,baseY:number){
  const [x,z,width,depth,height,yaw]=building;
  const radians=yaw*Math.PI/180,c=Math.cos(radians),s=Math.sin(radians);
  const at=(u:number,v:number,y:number):Vertex=>[x+c*u+s*v,y+baseY,z-s*u+c*v];
  const w=width/2,d=depth/2;
  const corners:MapPoint[]=[[-w,-d],[-w,d],[w,d],[w,-d]];
  const base=corners.map(([u,v])=>at(u,v,0)),top=corners.map(([u,v])=>at(u,v,height));
  const wall=walls[index%walls.length],roof=roofs[index%roofs.length];
  for(let i=0;i<4;i++){
    const next=(i+1)%4;
    geometry.face([base[i],base[next],top[next],top[i]],wall);
  }
  if(height<=8&&width<20&&depth<23){
    const ridge=height+Math.min(2,width*.22);
    const front=at(0,-d,ridge),back=at(0,d,ridge);
    geometry.face([top[0],top[1],back,front],roof);
    geometry.face([front,back,top[2],top[3]],roof);
    geometry.face([top[3],top[0],front],wall);
    geometry.face([top[1],top[2],back],wall);
  }else{
    geometry.face(top,roof);
  }
  const windows=Math.min(6,Math.max(1,Math.floor(height/2.8)));
  for(let floor=0;floor<windows;floor++){
    const y=(floor+.58)*height/windows;
    geometry.face([at(-w*.62,-d-.025,y),at(-w*.62,-d-.025,y+.65),at(w*.62,-d-.025,y+.65),at(w*.62,-d-.025,y)],glass);
  }
}

type Roadside={kind:number;x:number;z:number;yaw:number};
type Scenery={baseY:number;box:Building;name:string;setVisible:(visible:boolean)=>void;large:boolean};
type SceneryTarget=Scenery&{entity:pc.Entity;home:pc.Vec3;radius:number};

function roadsideFurniture(map:MinaminoMap):Roadside[]{
  const furniture:Roadside[]=[];
  const segments=map.roads.flatMap(road=>road.points.slice(1).map((b,i)=>{
    const a=road.points[i];
    return {a,b,width:road.width,length:Math.hypot(b[0]-a[0],b[1]-a[1])};
  }));
  const [minX,minZ,maxX,maxZ]=map.bounds;
  for(const [index,{a,b,width,length}] of segments.entries()){
    if(width<6.5||length<23)continue;
    const dx=(b[0]-a[0])/length,dz=(b[1]-a[1])/length;
    const side=index%2===0?1:-1;
    const offset=side*(width/2+2);
    const yaw=Math.atan2(dx,dz)*180/Math.PI+(side===1?90:-90);
    const kind=index%9===0?1:index%6===0?2:0;
    for(let d=11;d<length-10;d+=58){
      const x=a[0]+dx*d+dz*offset,z=a[1]+dz*d-dx*offset;
      if(x<minX+3||x>maxX-3||z<minZ+3||z>maxZ-3)continue;
      if(furniture.some(item=>Math.hypot(x-item.x,z-item.z)<16))continue;
      if(map.buildings.some(([bx,bz,w,depth])=>Math.hypot(x-bx,z-bz)<Math.hypot(w,depth)/2+.4))continue;
      const onRoad=segments.some(segment=>{
        const [px,pz]=segment.a,[qx,qz]=segment.b;
        const dx=qx-px,dz=qz-pz;
        const t=Math.max(0,Math.min(1,((x-px)*dx+(z-pz)*dz)/(dx*dx+dz*dz)));
        return Math.hypot(x-px-t*dx,z-pz-t*dz)<segment.width/2+.8;
      });
      if(!onRoad)furniture.push({kind,x,z,yaw});
    }
  }
  return furniture;
}

export function createMinaminoTown(app:pc.Application,map:MinaminoMap,models:{houses:pc.ContainerResource[];roadside:pc.ContainerResource[]},
  terrain:{x:number;z:number;heightAt:HeightAt;grass:pc.Material}){
  const {heightAt}=terrain;
  const surface=new pc.StandardMaterial();
  surface.diffuseVertexColor=true;
  surface.gloss=.12;
  surface.update();
  const root=new pc.Entity('地図区画');
  app.root.addChild(root);
  addGround(root,app.graphicsDevice,terrain.x,terrain.z,map.tileSize,heightAt,terrain.grass);
  const instances=createInstancedModels(app,root);
  const chunks=new Map<string,{roads:Geometry;buildings:Geometry;scenery:Scenery[];buildingMesh?:pc.Mesh}>();
  const dirty=new Set<() => void>();
  const targets:SceneryTarget[]=[];
  const byBlock=new Map<pc.Entity,SceneryTarget[]>();
  const tileAt=(x:number,z:number)=>Math.floor(x/tileSize)+','+Math.floor(z/tileSize);
  function chunk(x:number,z:number){
    const key=tileAt(x,z);
    let tile=chunks.get(key);
    if(!tile){tile={roads:new RoadGeometry(heightAt),buildings:new Geometry(),scenery:[]};chunks.set(key,tile);}
    return tile;
  }

  const [minX,minZ,maxX,maxZ]=map.bounds;
  const rail=(x:number,z:number,dx:number,dz:number)=>{
    for(let d=0;d<map.tileSize;d+=STEP){
      const u=x+dx*d,v=z+dz*d,a=u+dx*STEP,b=v+dz*STEP;
      const y=heightAt(u,v),h=heightAt(a,b);
      chunk(u,v).buildings.face([[u,y-.15,v],[u,y+2,v],[a,h+2,b],[a,h-.15,b]],roadEdge);
    }
  };
  const {x,z}=terrain;
  if(x===minX)rail(x,z,0,1);
  if(x+map.tileSize===maxX)rail(maxX,z+map.tileSize,0,-1);
  if(z===minZ)rail(x+map.tileSize,z,-1,0);
  if(z+map.tileSize===maxZ)rail(x,maxZ,1,0);

  for(const road of map.roads){
    const offsets=roadOffsets(road);
    for(let i=1;i<road.points.length;i++){
      const a=road.points[i-1],b=road.points[i];
      addRoadSegment(chunk((a[0]+b[0])/2,(a[1]+b[1])/2).roads,a,b,offsets[i-1],offsets[i],road.width);
    }
  }
  map.buildings.forEach((building,index)=>{
    const [x,z,width,depth,height,yaw]=building;
    const tile=chunk(x,z);
    const angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
    const corners:MapPoint[]=[[-1,-1],[-1,1],[1,1],[1,-1]].map(([a,b])=>
      [x+(c*a*width+s*b*depth)/2,z+(-s*a*width+c*b*depth)/2]);
    const levels=corners.map(([u,v])=>heightAt(u,v));
    const baseY=heightAt(x,z),bottom=Math.min(baseY,...levels)-.4;
    const indices=tile.buildings.indices,start=indices.length;
    const at=(i:number,y:number):Vertex=>[corners[i][0],y,corners[i][1]];
    // Extend the foundation into the slope without tilting the house or its roof.
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      tile.buildings.face([at(i,bottom),at(j,bottom),at(j,baseY),at(i,baseY)],[153,151,134,255]);
    }
    let showHouse:((visible:boolean)=>void)|undefined;
    if(Math.max(width,depth)>27||height>10){
      addBuilding(tile.buildings,building,index,baseY);
    }else{
      showHouse=instances.place(tileAt(x,z),models.houses[index%models.houses.length],{x,y:baseY,z,yaw,width,depth,height});
    }
    const original=indices.slice(start);
    const refresh=()=>{tile.buildingMesh!.setIndices(indices);tile.buildingMesh!.update(pc.PRIMITIVE_TRIANGLES,false);};
    const setVisible=(visible:boolean)=>{
      showHouse?.(visible);
      for(let i=0;i<original.length;i++)indices[start+i]=visible?original[i]:original[0];
      dirty.add(refresh);
    };
    tile.scenery.push({box:[x,z,width,depth,height+baseY-bottom,yaw],baseY:bottom,name:'おうち',setVisible,large:true});
  });
  const propHeights=[4.6,3.7,2.1];
  for(const {kind,x,z,yaw} of roadsideFurniture(map)){
    const height=propHeights[kind];
    const setVisible=instances.place(tileAt(x,z),models.roadside[kind],{x,y:heightAt(x,z),z,yaw,height});
    chunk(x,z).scenery.push({box:[x,z,.35,.35,height,yaw],baseY:heightAt(x,z),name:['がいとう','しんごう','ひょうしき'][kind],setVisible,large:false});
  }
  instances.build();


  for(const [key,tile] of chunks){
    for(const [name,geometry,shadows] of [['道路',tile.roads,false],['街並み',tile.buildings,true]] as const){
      if(!geometry.positions.length)continue;
      const mesh=geometry.mesh(app.graphicsDevice);

      if(geometry===tile.buildings)tile.buildingMesh=mesh;
      const entity=new pc.Entity(name+' '+key);
      entity.addComponent('render',{meshInstances:[new pc.MeshInstance(mesh,surface)],castShadows:shadows});
      root.addChild(entity);
    }
    if(!tile.scenery.length)continue;
    const block=new pc.Entity('街区の当たり判定 '+key);
    root.addChild(block);
    block.addComponent('collision',{type:'compound'});
    const inBlock:SceneryTarget[]=[];
    for(const scenery of tile.scenery){
      const [x,z,width,depth,height,yaw]=scenery.box;
      const collider=new pc.Entity(scenery.name);
      block.addChild(collider);
      collider.setLocalPosition(x,scenery.baseY+height/2,z);
      collider.setLocalEulerAngles(0,yaw,0);
      collider.addComponent('collision',{type:'box',halfExtents:new pc.Vec3(width/2,height/2,depth/2)});
      const target={...scenery,entity:collider,home:collider.getPosition().clone(),radius:Math.hypot(width,depth)/2};
      inBlock.push(target);targets.push(target);
    }
    block.addComponent('rigidbody',{type:'static',friction:.65});
    byBlock.set(block,inBlock);
  }

  return {
    targets,
    findSceneryHit(block:pc.Entity,points:pc.ContactPoint[]){
      let hit:pc.Entity|undefined,best=.7;
      for(const target of byBlock.get(block)??[]){
        if(!target.entity.enabled)continue;
        const [x,z,w,d,height,yaw]=target.box;
        const angle=yaw*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
        for(const {pointOther:p} of points){
          const dx=p.x-x,dz=p.z-z;
          const separation=Math.hypot(Math.max(0,Math.abs(dx*c-dz*s)-w/2),
            Math.max(0,Math.abs(dx*s+dz*c)-d/2),Math.max(0,target.baseY-p.y,p.y-target.baseY-height));
          if(separation<best){best=separation;hit=target.entity;}
        }
      }
      return hit;
    },
    flush(){for(const refresh of dirty)refresh();dirty.clear();},
    dispose(){root.destroy();instances.dispose();surface.destroy();},
  };
}
