import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nearbyTiles,type TileData} from '../src/game/map-tiles.ts';
import type {MinaminoMap} from '../src/game/minamino-map.ts';

const map:MinaminoMap=JSON.parse(readFileSync(new URL('../public/maps/minamino.json',import.meta.url),'utf8'));

test('the 10 km square has 400 readable districts with bounded road segments',()=>{
  assert.deepEqual(map.bounds,[-5000,-5000,5000,5000]);
  assert.equal(map.tileSize,500);
  for(let i=-10;i<10;i++)for(let j=-10;j<10;j++){
    const url=new URL('../public/maps/tiles/'+i+'_'+j+'.json',import.meta.url);
    const tile:TileData=JSON.parse(readFileSync(url,'utf8'));
    for(const [x,z] of tile.buildings){
      assert.equal(Math.floor(x/500),i);
      assert.equal(Math.floor(z/500),j);
    }
    for(const {points} of tile.roads){
      assert(points.length>=2);
      for(let k=1;k<points.length;k++){
        const [x,z]=points[k],[a,b]=points[k-1];
        const length=Math.hypot(x-a,z-b);
        assert(length>0&&length<100.1);
        assert(Math.abs((x+a)/2-(i+.5)*500)<=250);
        assert(Math.abs((z+b)/2-(j+.5)*500)<=250);
      }
    }
  }
});

test('prefetch includes diagonal neighbors, releases distant tiles and respects the perimeter',()=>{
  const center=nearbyTiles(map,0,0);
  assert.equal(center.filter(t=>t.distance===0).length,4);
  assert(nearbyTiles(map,480,480).some(t=>t.key==='1_1'&&t.distance<30));
  const corner=nearbyTiles(map,4999,-4999);
  assert.equal(corner[0].key,'9_-10');
  assert(corner.every(t=>['9_-10','8_-10','9_-9'].includes(t.key)));
});

test('PLATEAU district boxes match the source totals and the start map',()=>{
  const {buildingSource}=JSON.parse(readFileSync(new URL('../public/maps/minamino.json',import.meta.url),'utf8'));
  assert.match(buildingSource.attribution,/PLATEAU/);
  const counts:number[]=Object.values(buildingSource.datasets);
  assert(counts.length>0&&counts.every(n=>Number.isInteger(n)&&n>0));
  const central:string[]=[];
  let total=0;
  for(let i=-10;i<10;i++)for(let j=-10;j<10;j++){
    const url=new URL('../public/maps/tiles/'+i+'_'+j+'.json',import.meta.url);
    const tile:TileData=JSON.parse(readFileSync(url,'utf8'));
    const boxes=new Set(tile.buildings.map(box=>JSON.stringify(box)));
    assert.equal(boxes.size,tile.buildings.length,'duplicate collider in '+i+'_'+j);
    for(const box of tile.buildings){
      const [x,z,w,d,h]=box;
      assert(box.length===6&&box.every(Number.isFinite));
      assert(w>=3&&d>=3&&h>0&&Math.hypot(w,d)/2<110);
      if(x>-1200&&x<1800&&Math.abs(z)<1200)central.push(JSON.stringify(box));
      total++;
    }
  }
  assert.equal(total,counts.reduce((a,b)=>a+b,0));
  assert.deepEqual(central.sort(),map.buildings.map(box=>JSON.stringify(box)).sort());
});
