// Detached pure dynamics; no transport or wall clock.
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function rawDynamics(f){if(!f)return {activity:0,tension:0};const h=f.host,q=f.honcho,p=f.paperclip;return {activity:.45*clamp((p.liveRunsCount??0)/3)+.35*clamp((q.inProgressUnits??0)/4)+.2*clamp((h.load1m??0)/(2*(h.cpuCores??1))),tension:clamp(.55*Math.min(1,(q.pendingUnits??0)/20)+.45*Math.min(1,(p.unmatchedRelaysActive??0)/4))};}
export class Dynamics {
 constructor(){this.activity=0;this.tension=0;this.release=0;this.flights=[];this.lastFlight=new Map();this.eventApplications=0;}
 event(ev,now){this.eventApplications++;if(ev.kind==='honcho.conclusion_created')this.release=clamp(this.release+.25*ev.count);
  const last=this.lastFlight.get(ev.kind)??-Infinity;if(now-last<1200)return;this.lastFlight.set(ev.kind,now);this.flights.push({kind:ev.kind,fromSlotId:ev.fromSlotId,toSlotId:ev.toSlotId,at:now,beads:Math.min(3,ev.count)});
 }
 step(dt,f,now,lost){const target=lost?{activity:0,tension:0}:rawDynamics(f),a=1-Math.exp(-dt/.8);this.activity+=(target.activity-this.activity)*a;this.tension+=(target.tension-this.tension)*a;this.release=clamp(this.release*Math.exp(-dt/2.2));this.flights=this.flights.filter(x=>now-x.at<2400);if(lost||f?.collectorHealth==='sanitizer_error')this.flights=[];}
 reset(){this.flights=[];this.lastFlight.clear();this.release=0;}
}
