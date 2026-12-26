import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CAR_OPTIONS} from '../src/game/car-settings.ts';

for(const {id} of CAR_OPTIONS){
  test(id+' has four wheel pivots in Ammo order',()=>{
    const glb=readFileSync(new URL('../public/models/'+id+'.glb',import.meta.url));
    const json=glb.toString('utf8',20,20+glb.readUInt32LE(12));
    const {nodes}=JSON.parse(json) as {nodes:{name:string;mesh?:number;translation:number[]}[]};
    for(let i=0;i<4;i++){
      const wheel=nodes.find(node=>node.name==='Wheel'+i);
      assert.ok(wheel?.mesh!==undefined);
      const [x,y,z]=wheel.translation;
      assert.equal(Math.sign(x),i%2===0?-1:1);
      assert.ok(y>0);
      assert.equal(Math.sign(z),i<2?1:-1);
    }
  });
}
