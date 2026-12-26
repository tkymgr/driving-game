import type {MinaminoMap} from './minamino-map';

export type StartPose={x:number;z:number;yaw:number};
type Obstacle={home:{x:number;z:number};radius:number};

export function createStartSites(map:MinaminoMap,obstacles:Obstacle[]){
  const sites:StartPose[]=[];
  const [minX,minZ,maxX,maxZ]=map.bounds;
  for(const {points,width} of map.roads){
    if(width<8)continue;
    for(let i=1;i<points.length;i++){
      const [ax,az]=points[i-1],[bx,bz]=points[i];
      const length=Math.hypot(bx-ax,bz-az);
      if(length<38)continue;
      // Leave room behind the camera and ahead of the car on the same straight.
      for(const sign of [1,-1]){
        const dx=sign*(bx-ax)/length,dz=sign*(bz-az)/length;
        const [sx,sz]=sign===1?points[i-1]:points[i];
        for(let d=14;d<=length-24;d+=45){
          // Match the left lane used by town traffic.
          const x=sx+dx*d+dz*1.9,z=sz+dz*d-dx*1.9;
          if(Math.hypot(x,z)>800||x<minX+30||x>maxX-30||z<minZ+30||z>maxZ-30)continue;
          const blocked=obstacles.some(({home,radius})=>{
            const rx=home.x-x,rz=home.z-z;
            const along=Math.max(-11,Math.min(20,rx*dx+rz*dz));
            return Math.hypot(rx-dx*along,rz-dz*along)<radius+2;
          });
          if(!blocked)sites.push({x,z,yaw:Math.atan2(dx,dz)*180/Math.PI});
        }
      }
    }
  }
  return sites;
}

export function chooseStart(sites:StartPose[],previous?:StartPose,random=Math.random){
  if(!sites.length)throw new Error('スタートできる みちが みつかりません。');
  const distant=previous?sites.filter(s=>Math.hypot(s.x-previous.x,s.z-previous.z)>100):sites;
  const choices=distant.length?distant:sites;
  return choices[Math.floor(random()*choices.length)];
}
