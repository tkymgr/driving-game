export const TRAFFIC_OPTIONS=[
  {label:'すくない',count:50},
  {label:'ふつう',count:150},
  {label:'おおい',count:200},
] as const;
export type TrafficCount=typeof TRAFFIC_OPTIONS[number]['count'];
export const MAX_TRAFFIC=Math.max(...TRAFFIC_OPTIONS.map(option=>option.count));
const key='driving-game-traffic';

export function loadTraffic():TrafficCount{
  try{
    const value=localStorage.getItem(key);
    return TRAFFIC_OPTIONS.find(option=>String(option.count)===value)?.count??150;
  }catch{return 150;}
}

export function saveTraffic(count:TrafficCount){
  try{localStorage.setItem(key,String(count));}catch{/* Keep the in-memory choice. */}
}
