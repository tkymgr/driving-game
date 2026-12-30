import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import {decodeElevation} from '../src/game/elevation.ts';
import type {AmmoRuntime} from '../src/physics/ammo.ts';
import {createTerrainBody} from '../src/physics/terrain.ts';

test('native Ammo raycasts match the elevation grid after removing and rebuilding terrain',async()=>{
  const require=createRequire(import.meta.url);
  const createAmmo:()=>Promise<AmmoRuntime>=require('ammojs3/dist/ammo.wasm.js');
  const Ammo=await createAmmo();
  const config=new Ammo.btDefaultCollisionConfiguration();
  const dispatcher=new Ammo.btCollisionDispatcher(config);
  const pairs=new Ammo.btDbvtBroadphase();
  const solver=new Ammo.btSequentialImpulseConstraintSolver();
  const world=new Ammo.btDiscreteDynamicsWorld(dispatcher,pairs,solver,config);
  const bytes=readFileSync(new URL('../public/maps/elevation.bin',import.meta.url));
  const elevation=decodeElevation(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  const from=new Ammo.btVector3(2.5,300,2.5),to=new Ammo.btVector3(2.5,0,2.5);
  function ground(){
    const ray=new Ammo.ClosestRayResultCallback(from,to);
    try{
      world.rayTest(from,to,ray);
      return ray.hasHit()?ray.get_m_hitPointWorld().y():null;
    }finally{Ammo.destroy(ray);}
  }
  try{
    for(let i=0;i<2;i++){
      const remove=createTerrainBody(world,Ammo,elevation);
      try{
        const y=ground();
        assert.ok(y!==null&&Math.abs(y-elevation.heightAt(2.5,2.5))<.01);
      }finally{remove();}
      assert.equal(ground(),null);
    }
  }finally{
    for(const object of [from,to,world,solver,pairs,dispatcher,config])Ammo.destroy(object);
  }
});
