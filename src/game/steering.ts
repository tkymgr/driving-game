function axisValue(displacement:number,maxTravel:number,deadZone:number){
  if(maxTravel<=deadZone||Math.abs(displacement)<=deadZone)return 0;
  const amount=Math.min(1,(Math.abs(displacement)-deadZone)/(maxTravel-deadZone));
  // Positive values are left on the steering pad and forward on the drive pad.
  return -Math.sign(displacement)*amount;
}

export function driveFromSlide(displacement:number,maxTravel:number){
  return axisValue(displacement,maxTravel,4);
}

export function steeringFromSlide(displacement:number,maxTravel:number){
  const deadZone=Math.max(6,Math.min(8,maxTravel*.22));
  const input=axisValue(displacement,maxTravel,deadZone);
  // Soften small corrections without reducing the available steering lock.
  return input*(.35+.65*Math.abs(input));
}

export function smoothSteering(current:number,target:number,dt:number){
  // Ease into a turn, but unwind promptly so corrections don't build up.
  const returning=target*current<0||Math.abs(target)<Math.abs(current);
  const rate=returning?11:5;
  return current+(target-current)*(1-Math.exp(-rate*dt));
}
