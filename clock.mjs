import {clampTime,DURATION} from './scenario.mjs';
export class DemoClock {
  constructor(){this.time=0;this.playing=false;this.hidden=false;this.anchor=null;}
  play(){if(this.time<DURATION)this.playing=true;this.anchor=null;}
  pause(){this.playing=false;this.anchor=null;}
  seek(seconds){this.time=clampTime(seconds);this.pause();return this.time;}
  replay(){this.time=0;this.playing=true;this.anchor=null;}
  visibility(hidden){this.hidden=hidden;this.anchor=null;}
  tick(timestamp){
    if(!this.playing||this.hidden){this.anchor=null;return false;}
    if(this.anchor===null){this.anchor=timestamp;return false;}
    const dt=Math.max(0,(timestamp-this.anchor)/1000);this.anchor=timestamp;
    this.time=clampTime(this.time+dt);
    if(this.time>=DURATION)this.pause();
    return dt>0;
  }
}
