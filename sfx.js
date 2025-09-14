export class SFX {
  constructor(){
    try{ this.ctx=new (window.AudioContext||window.webkitAudioContext)(); }
    catch{ this.ctx=null; }
    this.enabled=true;
  }
  setEnabled(on){
    this.enabled=!!on;
    try{ on?this.ctx?.resume():this.ctx?.suspend(); }catch{}
  }
  beep(freq=440,dur=0.12,type='sine',gain=0.2,when=0){
    if(!this.ctx||!this.enabled)return;
    const o=this.ctx.createOscillator();
    const g=this.ctx.createGain();
    o.type=type;
    o.frequency.setValueAtTime(freq,this.ctx.currentTime+when);
    g.gain.setValueAtTime(0.0001,this.ctx.currentTime+when);
    g.gain.exponentialRampToValueAtTime(gain,this.ctx.currentTime+when+0.02);
    g.gain.exponentialRampToValueAtTime(0.0001,this.ctx.currentTime+when+dur);
    o.connect(g).connect(this.ctx.destination);
    o.start(this.ctx.currentTime+when);
    o.stop(this.ctx.currentTime+when+dur+0.02);
  }
  play(name){
    if(!this.ctx||!this.enabled)return; const t=0;
    switch(name){
      case 'correct':
        this.beep(880,0.09,'sine',0.22,t);
        this.beep(1174.66,0.10,'sine',0.20,t+0.09);
        this.beep(1567.98,0.12,'sine',0.18,t+0.18);
        break;
      case 'wrong':
        for(let i=0;i<6;i++) this.beep(220+Math.random()*60,0.05,'square',0.12,t+i*0.03);
        break;
      case 'ko':
        for(let i=0;i<6;i++) this.beep(420-i*60,0.12,'sawtooth',0.15,t+i*0.06);
        break;
      case 'round':
        this.beep(523.25,0.10,'triangle',0.18,t);
        this.beep(659.25,0.12,'triangle',0.18,t+0.1);
        this.beep(783.99,0.16,'triangle',0.18,t+0.22);
        break;
    }
  }
}
export const sfx = new SFX();
