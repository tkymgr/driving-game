export const SLOW_SPEED_LIMIT=45;
export const SPEED_OPTIONS=[
  {label:'おそい',limit:SLOW_SPEED_LIMIT},
  {label:'ふつう',limit:80},
  {label:'はやい',limit:150},
] as const;

export type SpeedLimit=typeof SPEED_OPTIONS[number]['limit'];
const storageKey='driving-game-speed-limit';

export function loadSpeedLimit():SpeedLimit{
  try{
    const saved=localStorage.getItem(storageKey);
    return SPEED_OPTIONS.find(option=>String(option.limit)===saved)?.limit??SPEED_OPTIONS[0].limit;
  }catch{
    return SPEED_OPTIONS[0].limit;
  }
}

export function saveSpeedLimit(limit:SpeedLimit){
  try{localStorage.setItem(storageKey,String(limit));}catch{/* The selected speed still works for this visit. */}
}

// Partial stick travel trims the target speed by up to 40%. Full travel keeps the selected limit.
export function targetSpeed(limit:number,throttle:number){
  return (throttle<0?17:limit)*(.6+.4*Math.abs(throttle));
}
