// Entirely authored fiction. Times are elapsed demo seconds, never dates.
import {Dynamics} from './dynamics.mjs';

export const DURATION=50;
export const SCENES=Object.freeze([
  {at:0,title:'A quiet overview',caption:'Three fictional agents are ready. The display is calm while no runs are active.'},
  {at:6,title:'Assigned, then started',caption:'A2 receives an assignment at 06s. Its runner starts at 09s: two separate events, three seconds apart.'},
  {at:12,title:'Working in parallel',caption:'A1 joins at 12s and A3 at 16s. The active run count rises to three.'},
  {at:21,title:'New memory conclusions',caption:'New conclusions arrive at 21s, 24s and 26s. Each creates a short expansion pulse that fades.'},
  {at:29,title:'One component needs attention',caption:'A confirmed memory fault highlights one red sector. The other components continue normally.'},
  {at:37,title:'Recovered and catching up',caption:'Memory recovers. The queue falls as work is completed, and the fault clears.'},
  {at:44,title:'Returning to calm',caption:'The three runs finish at 44s, 47s and 50s. The display settles back into quiet.'}
].map(Object.freeze));
export const EVENTS=Object.freeze([
  {at:6,kind:'paperclip.task_assigned',count:1,fromSlotId:'A1',toSlotId:'A2'},
  {at:9,kind:'paperclip.run_started',count:1,toSlotId:'A2'},
  {at:12,kind:'paperclip.run_started',count:1,toSlotId:'A1'},
  {at:16,kind:'paperclip.run_started',count:1,toSlotId:'A3'},
  {at:21,kind:'honcho.conclusion_created',count:2},
  {at:24,kind:'honcho.conclusion_created',count:1},
  {at:26,kind:'honcho.conclusion_created',count:1},
  {at:29,kind:'memory.fault',count:1},
  {at:37,kind:'memory.recovered',count:1},
  {at:44,kind:'run.finished',count:1,toSlotId:'A1'},
  {at:47,kind:'run.finished',count:1,toSlotId:'A3'},
  {at:50,kind:'run.finished',count:1,toSlotId:'A2'}
].map(Object.freeze));
const SOURCES=['macosLoad','macosMemory','macosSwap','macosThermal','openclawHttp','honchoQueue','macosDisk','honchoConcl','paperclipLiveRuns','paperclipAgents','paperclipActivity','paperclipRunsHistory','paperclipApprovals','paperclipBlocked'];
const MEMORY=['honchoQueue','honchoConcl'];
const SEED_CONCLUSIONS=Object.freeze([-550,-410,-270,-130,-30].map(at=>Object.freeze({at,count:1})));
export const clampTime=s=>Math.max(0,Math.min(DURATION,Number.isFinite(Number(s))?Number(s):0));
export const sceneAt=s=>SCENES.findLast(x=>x.at<=clampTime(s));
function counts(t){
  if(t<0)return {work:Math.floor((-t/15)%3),pending:Math.floor((-t/30)%5),runs:0,load:.8};
  const runs=Number(t>=9&&t<50)+Number(t>=12&&t<44)+Number(t>=16&&t<47);
  const work=t<9?0:t<12?1:t<16?2:t<44?3:t<47?2:t<50?1:0;
  const pending=t<6?0:t<9?2:t<12?5:t<16?8:t<37?12:t<39?7:t<41?4:t<44?1:0;
  return {work,pending,runs,load:.8+runs*1.2};
}
const faultAt=t=>t>=29&&t<37;
const conclusions=t=>EVENTS.filter(e=>e.kind==='honcho.conclusion_created'&&e.at<=t);
const inBucket=(es,a,b,t)=>es.filter(e=>e.at>=a&&e.at<b&&e.at<=t).reduce((v,e)=>v+e.count,0);
function history(t,seconds,field,{memory=false}={}){
  const start=Math.floor(t/seconds)*seconds;
  return Array.from({length:60},(_,i)=>{
    const a=start-(59-i)*seconds,b=Math.min(a+seconds,t);
    // Exact peaks over this authored piecewise-constant interval.
    const samples=[a,b,...EVENTS.flatMap(e=>[e.at,e.at-.00001]).filter(v=>v>=a&&v<=b)];
    const known=samples.filter(v=>!memory||!faultAt(v));
    return known.length?Math.max(...known.map(v=>counts(v)[field])):null;
  });
}
function memoryQuality(t,seconds){
  const start=Math.floor(t/seconds)*seconds;
  return Array.from({length:60},(_,i)=>{
    const a=start-(59-i)*seconds,b=Math.min(a+seconds,t);
    if(a===b)return faultAt(a)?0:1;
    const gap=Math.max(0,Math.min(b,37)-Math.max(a,29));
    return gap===0?1:gap>=b-a?0:2;
  });
}
function avgBacklog(t){
  const a=t-60,b=t,edges=[a,b,...EVENTS.map(e=>e.at).filter(v=>v>a&&v<b)];
  // Include synthetic prehistory's 15-second edges for an exact 60-second mean.
  for(let v=Math.ceil(a/15)*15;v<b;v+=15)if(v<0)edges.push(v);
  edges.sort((x,y)=>x-y);let sum=0;
  for(let i=1;i<edges.length;i++){const c=counts((edges[i]+edges[i-1])/2);sum+=(c.work+c.pending)*(edges[i]-edges[i-1]);}
  return sum/60;
}
export function frameAt(input,{unavailable=false}={}){
  const t=clampTime(input),now=t*1000,c=counts(t),fault=!unavailable&&faultAt(t),missing=fault||unavailable;
  const sources=Object.fromEntries(SOURCES.map(k=>[k,{freshness:missing&&MEMORY.includes(k)?'error':'fresh',fault:fault&&MEMORY.includes(k),errorKind:unavailable&&MEMORY.includes(k)?'unavailable':null,ageMs:0}]));
  const bucketStart=Math.floor(t/15)*15000;
  const bucket=(kind)=>Array.from({length:60},(_,i)=>inBucket(EVENTS.filter(e=>e.kind===kind),bucketStart/1000-(59-i)*15,bucketStart/1000-(58-i)*15,t));
  const conclStart=Math.floor(t/10)*10;
  const allConclusions=[...SEED_CONCLUSIONS,...conclusions(t)];
  const matrix=Array.from({length:60},(_,i)=>{
    const a=conclStart-(59-i)*10;
    return inBucket(allConclusions,a,a+10,t);
  });
  const newCount=matrix.reduce((a,b)=>a+b,0);
  const quality=memoryQuality(t,15),conclusionQuality=memoryQuality(t,10);
  if(unavailable){quality[59]=0;conclusionQuality[59]=0;}
  const runsStarted=EVENTS.filter(e=>e.kind==='paperclip.run_started'&&e.at<=t).length;
  const relayPairs=t<6?[]:[{assignedAtMs:6000,startedAtMs:t>=9?9000:null,state:t>=9?'confirmed':'waiting'}];
  const backlogWork=history(t,15,'work',{memory:true}),backlogPending=history(t,15,'pending',{memory:true});
  if(missing){backlogWork[59]=null;backlogPending[59]=null;}
  const minuteEdges=[t-60,t,...EVENTS.map(e=>e.at).filter(v=>v>=t-60&&v<=t)];
  for(let v=Math.ceil((t-60)/15)*15;v<t;v+=15)if(v<0)minuteEdges.push(v);
  const lastMinute=minuteEdges.flatMap(v=>[v,v-.00001]).filter(v=>v>=t-60&&v<=t&&!faultAt(v)).map(counts);
  return {
    frameSeq:Math.floor(t*20),collectorGenId:'fictional',collectorHealth:'ok',currentBucketStart15sMs:bucketStart,sources,
    host:{cpuCores:8,load1m:c.load,load5m:1.2,memoryFreeReservePct:68,memoryLevel:'normal',swapUsedGiB:.2,thermalLevel:0,overallLevel:'normal',dataVolumeFreeGiB:180,dataVolumeDelta1hGiB:0,dataVolumeLevel:'normal'},
    gateway:{probeMs:32,state:'ready',uptimeMs:1200000+now,okProbes30:30,probeHistory:Array(30).fill(1)},
    honcho:{inProgressUnits:missing?null:c.work,pendingUnits:missing?null:c.pending,peak60sInProgress:missing?null:Math.max(...lastMinute.map(v=>v.work)),peak60sPending:missing?null:Math.max(...lastMinute.map(v=>v.pending)),conclusionMatrix10s:matrix,conclusionQuality10s:conclusionQuality,newConclusions10m:missing?null:newCount,newConclusionsSaturated:false,newConclusionsOverflowed:false,conclusionsTotal:missing?null:32+conclusions(t).reduce((a,e)=>a+e.count,0),backlogAvg1m:missing||t>29?null:avgBacklog(t),backlogInProgressPeak15s:backlogWork,backlogPendingPeak15s:backlogPending,backlogQuality15s:quality,backlogPeakClipped:false,backlogAvgOverflowed:false},
    paperclip:{liveRunsCount:c.runs,confirmedStarts15m:runsStarted,startsSampleCompleteness:'exact',agentsTotal:3,agentsError:0,agentsSlotOverflowCount:0,
      agentSlots:['A1','A2','A3'].map((label,i)=>({slotId:label,label,ringIndex:i,presence:'present',hbState:'fresh',status:((i===0&&t>=12&&t<44)||(i===1&&t>=9&&t<50)||(i===2&&t>=16&&t<47))?'active':'idle',awaitingStart:i===1&&t>=6&&t<9})),
      assignBuckets15s:bucket('paperclip.task_assigned'),startBuckets15s:bucket('paperclip.run_started'),assignQuality15s:Array(60).fill(1),startQuality15s:Array(60).fill(1),relayPairs,lastPickupLatencyMs:t>=9?3000:null,unmatchedRelaysActive:t>=6&&t<9?1:0,activitySchemaMode:'verified',correlatorOverflow:false,relayBucketsOverflowed:false,pendingApprovals:0,blockedSampleCount:0,blockedSampleCompleteness:'exact',blockedSessionDelta:0,confirmedFaultsCount:fault?1:0},
    activity:{queueLoad15s:history(t,15,'pending',{memory:true}).map((v,i)=>v===null||missing&&i===59?null:v/20),runsLoad15s:history(t,15,'runs').map(v=>v/3),hostLoad15s:history(t,15,'load').map(v=>v/16)},
    sectors:Array.from({length:6},(_,i)=>({fault:i===2&&fault,stale:i===2&&unavailable}))
  };
}
// Integrate exactly between event boundaries. Every projection starts at the origin.
// No historical event can accumulate after a seek or replay.
export function projectAt(input,options={}){
  const t=clampTime(input),dynamics=new Dynamics();let previous=0;
  for(const e of EVENTS){
    if(e.at>t)break;
    dynamics.step(e.at-previous,frameAt((previous+e.at)/2),e.at*1000,false);
    if(['paperclip.task_assigned','paperclip.run_started','honcho.conclusion_created'].includes(e.kind))dynamics.event(e,e.at*1000);
    previous=e.at;
  }
  dynamics.step(t-previous,frameAt((previous+t)/2),t*1000,false);
  const frame=frameAt(t,options);
  if(options.unavailable){dynamics.release=0;dynamics.flights=[];}
  if(t===DURATION){dynamics.activity=0;dynamics.tension=0;dynamics.release=0;dynamics.flights=[];}
  return {time:t,frame,dynamics,events:EVENTS.filter(e=>e.at<=t),scene:sceneAt(t)};
}
