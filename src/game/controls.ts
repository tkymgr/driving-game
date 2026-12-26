export type Action='left'|'right'|'accelerate'|'brake'|'reverse';
export type DriveInput={steer:number;throttle:number;brake:boolean;autoBrake?:boolean};
// Each pointer/key owns its input, so releasing one finger doesn't cancel another.
export class Controls {
  private held=new Map<string,Action>();
  private analogSteering=0;
  private analogDrive:number|null=null;
  press(source:string,action:Action){this.held.set(source,action);}
  release(source:string){this.held.delete(source);}
  setAnalogSteering(steer:number){this.analogSteering=Math.max(-1,Math.min(1,steer));}
  setAnalogDrive(amount:number){this.analogDrive=Math.max(-1,Math.min(1,amount));}
  clear(){this.held.clear();this.analogSteering=0;this.analogDrive=null;}
  read():DriveInput {
    const actions=new Set(this.held.values());
    const accelerate=actions.has('accelerate');
    const reverse=actions.has('reverse');
    const left=actions.has('left'),right=actions.has('right');
    const input:DriveInput={steer:left||right?Number(left)-Number(right):this.analogSteering,
      throttle:accelerate||reverse?Number(accelerate)-Number(reverse):this.analogDrive??0,
      brake:actions.has('brake')};
    if(this.analogDrive===0&&!accelerate&&!reverse)input.autoBrake=true;
    return input;
  }
}
export const KEY_ACTIONS:Record<string,Action>={ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',ArrowUp:'accelerate',KeyW:'accelerate',ArrowDown:'reverse',KeyS:'reverse',Space:'brake'};
