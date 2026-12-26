import type {MinaminoMap} from './minamino-map';

export type TileData=Pick<MinaminoMap,'roads'|'buildings'>;
export type Tile={key:string;distance:number};

// Measure to the edge, so the next tile is ready even on diagonal approaches.
export function nearbyTiles(map:Pick<MinaminoMap,'bounds'|'tileSize'>,x:number,z:number){
  const [left,bottom,right,top]=map.bounds,size=map.tileSize;
  const tiles:Tile[]=[];
  const radius=700;
  for(let i=Math.floor(Math.max(left,x-radius)/size);i*size<=x+radius&&i*size<right;i++){
    for(let j=Math.floor(Math.max(bottom,z-radius)/size);j*size<=z+radius&&j*size<top;j++){
      const distance=Math.hypot(Math.max(0,i*size-x,x-(i+1)*size),Math.max(0,j*size-z,z-(j+1)*size));
      if(distance<=radius)tiles.push({key:i+'_'+j,distance});
    }
  }
  return tiles.sort((a,b)=>a.distance-b.distance);
}
