import * as pc from 'playcanvas';
import Ammo from 'sync-ammo/dist/ammo.module.js';
import {SAMPLES,STEP,type Elevation,type HeightAt} from '../game/elevation';

// sync-ammo exposes malloc without free. Reuse the fixed-size buffer across scenes.
let buffer=0;
export function createTerrainBody(app:pc.Application,{heights,min,max}:Elevation){
  const world=app.systems.rigidbody!.dynamicsWorld;
  buffer ||= Ammo._malloc(heights.byteLength);
  if(!buffer)throw new Error('ちけいの じゅんびが できませんでした。');
  Ammo.HEAPF32.set(heights,buffer/4);
  const shape=new Ammo.btHeightfieldTerrainShape(SAMPLES,SAMPLES,buffer,1,min,max,1,Ammo.PHY_FLOAT,false);
  const scale=new Ammo.btVector3(STEP,1,STEP);
  shape.setLocalScaling(scale);
  shape.setMargin(.01);
  const transform=new Ammo.btTransform();
  transform.setIdentity();
  const centre=new Ammo.btVector3(0,(min+max)/2,0);
  transform.setOrigin(centre);
  const motion=new Ammo.btDefaultMotionState(transform);
  const inertia=new Ammo.btVector3(0,0,0);
  const info=new Ammo.btRigidBodyConstructionInfo(0,motion,shape,inertia);
  const body=new Ammo.btRigidBody(info);
  body.setFriction(.7);
  world.addRigidBody(body);
  for(const object of [info,inertia,centre,transform,scale])Ammo.destroy(object);
  return ()=>{
    world.removeRigidBody(body);
    for(const object of [body,motion,shape])Ammo.destroy(object);
  };
}

// Only render the loaded district. The shared physics surface also supports distant cars.
export function addGround(root:pc.Entity,device:pc.GraphicsDevice,x:number,z:number,size:number,heightAt:HeightAt,material:pc.Material){
  const positions:number[]=[],indices:number[]=[],normals:number[]=[];
  const n=size/STEP;
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const u=x+i*STEP,v=z+j*STEP;
    positions.push(u,heightAt(u,v),v);
    const dx=heightAt(u-STEP,v)-heightAt(u+STEP,v),dz=heightAt(u,v-STEP)-heightAt(u,v+STEP);
    const length=Math.hypot(dx,2*STEP,dz);
    normals.push(dx/length,2*STEP/length,dz/length);
    if(i<n&&j<n){
      const a=j*(n+1)+i,b=a+n+1;
      indices.push(a,b,a+1,a+1,b,b+1);
    }
  }
  const mesh=new pc.Mesh(device);
  mesh.setPositions(positions);mesh.setNormals(normals);mesh.setIndices(indices);mesh.update();
  const ground=new pc.Entity('地形');
  ground.addComponent('render',{meshInstances:[new pc.MeshInstance(mesh,material)],castShadows:false});
  root.addChild(ground);
}
