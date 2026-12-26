import type {MapPoint,MinaminoMap} from './minamino-map';

export const FLAG_COUNT=3;
export const ROLLOVER_LIMIT=3;
export const ACCIDENT_OPTIONS=[
  {label:'しない',chance:0},
  {label:'ふつう',chance:.1},
  {label:'おおめ',chance:.26},
] as const;
export type AccidentChance=typeof ACCIDENT_OPTIONS[number]['chance'];
export type Flag={x:number;z:number;collected:boolean};
export type ChallengeState={flags:Flag[];rollovers:number;result:'playing'|'clear'|'over';recovering:boolean};
const accidentKey='driving-game-accident-chance';

export function loadAccidentChance():AccidentChance{
  try{
    const stored=localStorage.getItem(accidentKey);
    return ACCIDENT_OPTIONS.find(option=>String(option.chance)===stored)?.chance??.1;
  }catch{return .1;}
}

export function saveAccidentChance(chance:AccidentChance){
  try{localStorage.setItem(accidentKey,String(chance));}catch{/* The choice is still available for this visit. */}
}

export function createFlagSites(map:MinaminoMap){
  const [minX,minZ,maxX,maxZ]=map.bounds;
  const sites:MapPoint[]=[];
  for(const road of map.roads){
    if(road.width<8||!road.name)continue;
    for(let i=1;i<road.points.length;i++){
      const [ax,az]=road.points[i-1],[bx,bz]=road.points[i];
      const length=Math.hypot(bx-ax,bz-az);
      for(let d=10;d<length-7;d+=54){
        const x=ax+(bx-ax)*d/length,z=az+(bz-az)*d/length;
        if(x<minX+30||x>maxX-30||z<minZ+30||z>maxZ-30)continue;
        if(!map.buildings.some(([hx,hz,w,l])=>Math.hypot(x-hx,z-hz)<Math.hypot(w,l)/2+3))sites.push([x,z]);
      }
    }
  }
  return sites;
}

export function nearStart([x,z]:MapPoint,start:{x:number;z:number}){
  const distance=Math.hypot(x-start.x,z-start.z);
  return distance>35&&distance<430;
}

export function newChallenge(sites:MapPoint[],start:{x:number;z:number},random=Math.random):ChallengeState{
  const flags:Flag[]=[];
  // These are clear, surveyed positions on the shipped map if a regenerated extract is sparse.
  const fallback:MapPoint[]=[[-1.43,-127.29],[69,215],[280,153]];
  for(let i=0;i<FLAG_COUNT;i++){
    const available=[...sites,...fallback].filter(([x,z])=>Math.hypot(x-start.x,z-start.z)>35&&flags.every(flag=>Math.hypot(flag.x-x,flag.z-z)>110));
    const nearby=i===0?available.filter(site=>nearStart(site,start)):available;
    const choices=nearby.length?nearby:available;
    const [x,z]=choices[Math.floor(random()*choices.length)]??fallback[i];
    flags.push({x,z,collected:false});
  }
  return {flags,rollovers:0,result:'playing',recovering:false};
}

export function collectFlags(challenge:ChallengeState,x:number,z:number){
  if(challenge.result!=='playing'||challenge.recovering)return false;
  const flag=challenge.flags.find(flag=>!flag.collected&&Math.hypot(x-flag.x,z-flag.z)<=7);
  if(!flag)return false;
  flag.collected=true;
  if(challenge.flags.every(flag=>flag.collected))challenge.result='clear';
  return true;
}

export function countRollover(challenge:ChallengeState){
  if(challenge.result!=='playing'||challenge.recovering)return false;
  challenge.rollovers++;
  if(challenge.rollovers>=ROLLOVER_LIMIT)challenge.result='over';
  else challenge.recovering=true;
  return true;
}
