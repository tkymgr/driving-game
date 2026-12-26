// GSI DEM10B resampled at 10 m, row-major from the southeast (+X west, +Z north).
export const STEP=10,EXTENT=5000,SAMPLES=2*EXTENT/STEP+1;
export type HeightAt=(x:number,z:number)=>number;

export function decodeElevation(data:ArrayBuffer){
  if(data.byteLength!==SAMPLES*SAMPLES*2)throw new Error('ちけいデータの サイズが ちがいます。');
  const view=new DataView(data);
  const heights=new Float32Array(SAMPLES*SAMPLES);
  let min=Infinity,max=-Infinity;
  for(let i=0;i<heights.length;i++){
    heights[i]=view.getUint16(i*2,true)/100;
    min=Math.min(min,heights[i]);max=Math.max(max,heights[i]);
  }
  // Same diagonal as btHeightfieldTerrainShape with flipQuadEdges=false.
  const heightAt:HeightAt=(x,z)=>{
    const u=Math.max(0,Math.min(SAMPLES-1,(x+EXTENT)/STEP));
    const v=Math.max(0,Math.min(SAMPLES-1,(z+EXTENT)/STEP));
    const i=Math.min(SAMPLES-2,Math.floor(u)),j=Math.min(SAMPLES-2,Math.floor(v));
    const a=u-i,b=v-j,k=j*SAMPLES+i;
    const left=heights[k+SAMPLES],right=heights[k+1];
    return a+b<=1?heights[k]*(1-a-b)+right*a+left*b
      :heights[k+SAMPLES+1]*(a+b-1)+right*(1-b)+left*(1-a);
  };
  return {heightAt,heights,min,max};
}
export type Elevation=ReturnType<typeof decodeElevation>;
