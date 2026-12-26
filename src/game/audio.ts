export class DriveAudio {
  private context:AudioContext|undefined;
  private engine:OscillatorNode|undefined;
  private gain:GainNode|undefined;
  enabled=false;
  async unlock(){
    if(!this.context){
      this.context=new AudioContext();
      this.engine=this.context.createOscillator();this.engine.type='triangle';
      this.gain=this.context.createGain();this.gain.gain.value=0;
      this.engine.connect(this.gain).connect(this.context.destination);this.engine.start();
    }
    await this.context.resume();
  }
  update(speed:number,active:boolean){
    if(!this.context||!this.engine||!this.gain)return;
    this.engine.frequency.setTargetAtTime(46+Math.abs(speed)*2.7,this.context.currentTime,.12);
    this.gain.gain.setTargetAtTime(this.enabled&&active?.025:0,this.context.currentTime,.1);
  }
  impact(strength:number){
    if(!this.enabled||!this.context||this.context.state!=='running')return;
    const t=this.context.currentTime,osc=this.context.createOscillator(),gain=this.context.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(110+Math.min(strength,12)*6,t);osc.frequency.exponentialRampToValueAtTime(35,t+.17);
    gain.gain.setValueAtTime(.12,t);gain.gain.exponentialRampToValueAtTime(.001,t+.22);
    osc.connect(gain).connect(this.context.destination);osc.start();osc.stop(t+.24);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  dispose(){void this.context?.close();}
}
