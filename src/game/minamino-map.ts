export type MapPoint = [x:number, z:number];
export type Road = {name:string; width:number; points:MapPoint[]};
export type Building = [x:number, z:number, width:number, depth:number, height:number, yaw:number];
export type MinaminoMap = {
  tileSize:number;
  bounds:[minX:number, minZ:number, maxX:number, maxZ:number];
  roads:Road[];
  buildings:Building[];
};

export const mapDataUrl=import.meta.env.BASE_URL+'maps/minamino.json';
export async function loadMinaminoMap():Promise<MinaminoMap>{
  const response=await fetch(mapDataUrl);
  if(!response.ok)throw new Error('まちの ちずを よみこめませんでした。');
  return response.json();
}
