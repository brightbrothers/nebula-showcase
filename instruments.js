// Derived from accepted Concept 04; original instrument geometry retained.
export const hasBacklogFrame=h=>['backlogInProgressPeak15s','backlogPendingPeak15s','backlogQuality15s'].every(k=>Array.isArray(h?.[k])&&h[k].length===60);
export function fmtBacklogAvg(v,muted=false){
  if(v===null||v===undefined||muted)return '--';
  if(v===0)return '0';
  if(v<.1)return '<0.1';
  if(v<9.95)return v.toFixed(1);
  if(v<999.5)return String(Math.round(v));
  for(const [scale,suffix] of [[1e3,'k'],[1e6,'M'],[1e9,'G'],[1e12,'T']])if(v<scale*999.5)return (v<scale*99.95?(v/scale).toFixed(1):Math.round(v/scale))+suffix;
  return (v/1e15).toFixed(1)+'P';
}
export function createInstruments({store,dynamics}) {
  const c=document.querySelector('#instruments'); let x=c.getContext('2d');
  const staticLayer=document.createElement('canvas');let cacheKey='';let staticBuilds=0;let renderedText=[];let staticText=[];let f;let lost=false;
  const FONT = 'ui-monospace, "SF Mono", Menlo, monospace';
  const C = {
    cyan: '#32e8ff',
    cyanSoft: 'rgba(50, 232, 255, 0.55)',
    ice: '#e8fcff',
    blue: '#3c96bd',
    deepBlue: '#1c5a78',
    slate: '#1a455d',
    line: 'rgba(50, 232, 255, 0.28)',
    faint: 'rgba(42, 120, 152, 0.20)',
    tick: 'rgba(84, 178, 206, 0.34)',
    label: '#7cc4d9',
    mute: '#57899c',
    dim: '#345869',
    amber: '#ff9654',
    amberHi: '#ffd080',
    red: '#ff425e',
    redGlow: 'rgba(255, 66, 94, 0.72)'
  };

  const bounds = {
    HOST:        { x: 20,   y: 24,  w: 175, h: 480 },
    GATEWAY:     { x: 215,  y: 24,  w: 305, h: 206 },
    QUEUE:       { x: 540,  y: 24,  w: 330, h: 206 },
    DATA_VOL:    { x: 215,  y: 255, w: 305, h: 240 },
    CONCLUSIONS: { x: 540,  y: 255, w: 330, h: 240 },
    MEM_RATE:    { x: 20,   y: 520, w: 850, h: 176 },
    RUNS:        { x: 1690, y: 24,  w: 405, h: 211 },
    AGENTS:      { x: 2115, y: 24,  w: 425, h: 261 },
    RELAY:       { x: 1690, y: 258, w: 405, h: 237 },
    SIGNALS:     { x: 2115, y: 305, w: 425, h: 190 },
    ACTIVITY:    { x: 1690, y: 520, w: 850, h: 176 }
  };

  function txt(s, px, py, size = 12, col = C.label, align = 'left', weight = '500') {
    renderedText.push(String(s));
    x.font = `${weight} ${size}px ${FONT}`;
    x.fillStyle = col;
    x.textAlign = align;
    x.textBaseline = 'middle';
    x.fillText(s, px, py);
  }

  function line(x1, y1, x2, y2, col = C.line, w = 1) {
    x.beginPath();
    x.moveTo(x1, y1);
    x.lineTo(x2, y2);
    x.strokeStyle = col;
    x.lineWidth = w;
    x.stroke();
  }

  function dashLine(x1, y1, x2, y2, col = C.line, dash = [3, 4], w = 1) {
    x.save();
    x.setLineDash(dash);
    line(x1, y1, x2, y2, col, w);
    x.restore();
  }

  function header(bx, by, bw, title, tag, accentCol = C.cyan) {
    txt(title, bx, by + 9, 13, C.ice, 'left', '600');
    if (tag) txt(tag, bx + bw, by + 9, 12, C.mute, 'right', '500');
    line(bx, by + 22, bx + bw, by + 22, 'rgba(50, 232, 255, 0.22)', 1);
    line(bx, by + 22, bx + 26, by + 22, accentCol, 1.5);
  }

  function chamferFrame(ax, ay, w, h, cut = 10, col = 'rgba(50, 232, 255, 0.26)') {
    x.beginPath();
    x.moveTo(ax + cut, ay);
    x.lineTo(ax + w - cut, ay);
    x.lineTo(ax + w, ay + cut);
    x.lineTo(ax + w, ay + h - cut);
    x.lineTo(ax + w - cut, ay + h);
    x.lineTo(ax + cut, ay + h);
    x.lineTo(ax, ay + h - cut);
    x.lineTo(ax, ay + cut);
    x.closePath();
    x.strokeStyle = col;
    x.lineWidth = 1;
    x.stroke();

    // Bright corner accents
    x.strokeStyle = C.cyan;
    x.lineWidth = 1.4;
    x.beginPath();
    x.moveTo(ax, ay + cut + 14);
    x.lineTo(ax, ay + cut);
    x.lineTo(ax + cut, ay);
    x.lineTo(ax + cut + 18, ay);
    x.moveTo(ax + w - cut - 18, ay + h);
    x.lineTo(ax + w - cut, ay + h);
    x.lineTo(ax + w, ay + h - cut);
    x.lineTo(ax + w, ay + h - cut - 14);
    x.stroke();
  }


  const fmt=(v,n=0)=>v===null||v===undefined?'--':n?v.toFixed(n):String(v);
  const piece=(v,knots)=>{if(v===null||v<=0)return 0;for(let i=1;i<knots.length;i++)if(v<=knots[i])return (i-1+(v-knots[i-1])/(knots[i]-knots[i-1]))/(knots.length-1);return 1;};
  const levelColor=l=>lost?C.mute:l==='critical'?C.red:l==='elevated'?C.amber:C.ice;
  const available=k=>!lost&&f.sources[k].freshness==='fresh';
  const sourceBy={HOST:['macosLoad','macosMemory','macosSwap','macosThermal'],GATEWAY:['openclawHttp'],QUEUE:['honchoQueue'],DATA_VOL:['macosDisk'],CONCLUSIONS:['honchoConcl'],MEM_RATE:['honchoQueue'],RUNS:['paperclipLiveRuns'],AGENTS:['paperclipAgents'],RELAY:['paperclipActivity','paperclipRunsHistory'],SIGNALS:['paperclipApprovals','paperclipBlocked'],ACTIVITY:['honchoQueue','paperclipLiveRuns','paperclipRunsHistory','macosLoad']};
  function status(key){
    const b=bounds[key],ss=sourceBy[key].map(k=>f.sources[k]);let tag='● SIM',color=C.cyan;
    if(lost){tag='◌ OBSERVER LOST';color=C.mute;}
    else if(f.collectorHealth==='sanitizer_error'){tag='◌ SAN ERR';color=C.mute;}
    else if(ss.some(s=>s.fault)||key==='AGENTS'&&(f.paperclip.agentsError??0)>0){tag='× FAULT';color=C.red;}
    else if(ss.some(s=>s.errorKind==='auth_error')){tag='◌ AUTH ERR';color=C.mute;}
    else if(ss.some(s=>s.freshness==='error'||s.freshness==='unknown')){tag='◌ UNAVAILABLE';color=C.mute;}
    else if(ss.some(s=>s.freshness==='stale')){tag='◐ STALE '+Math.floor(Math.max(...ss.map(s=>s.ageMs??0))/1000)+'s';color=C.amber;}
    else if(key==='MEM_RATE'&&!hasBacklogFrame(f.honcho)){tag='◌ UNAVAILABLE';color=C.mute;}
    else if(key==='RELAY'&&f.paperclip.activitySchemaMode==='unverified'){tag='◌ UNVERIFIED';color=C.mute;}
    else if(key==='RELAY'&&(f.paperclip.assignQuality15s.includes(0)||f.paperclip.startQuality15s.includes(0))){tag='◐ PARTIAL';color=C.mute;}
    else if(key==='GATEWAY')tag='SIM · 30 SAMPLES';else if(['MEM_RATE','RELAY','ACTIVITY'].includes(key))tag='SIM · 15M';
    if(key==='HOST')txt(tag.replace('● ',''),b.x+b.w-14,b.y+37,12,color,'right');
    else txt(tag,b.x+b.w,b.y+9,12,color,'right');
  }
  function hostChrome(){ const {x:bx,y:by,w,h}=bounds.HOST;
    chamferFrame(bx, by, w, h, 10, 'rgba(50, 232, 255, 0.25)');
    chamferFrame(bx + 4, by + 4, w - 8, h - 8, 8, 'rgba(26, 69, 93, 0.35)');

    txt('HOST', bx + 14, by + 19, 13, C.ice, 'left', '600');

    line(bx + 12, by + 33, bx + w - 12, by + 33, 'rgba(50, 232, 255, 0.28)', 1);

    // Side calibration tick ladders
    const topY = by + 50;
    const botY = by + 402;
    for (let k = 0; k <= 24; k++) {
      const yy = topY + (botY - topY) * (k / 24);
      const len = k % 6 === 0 ? 6 : 3;
      line(bx + 8, yy, bx + 8 + len, yy, k % 6 === 0 ? C.cyanSoft : C.tick, 1);
      line(bx + w - 8 - len, yy, bx + w - 8, yy, k % 6 === 0 ? C.cyanSoft : C.tick, 1);
    }

  }
  function drawHost(t, p) {
    const { x: bx, y: by, w, h } = bounds.HOST;
    const topY=by+50,botY=by+402,H=f.host;
    const channels=[
      {lbl:'1M',cx:bx+31,bw:18,val:H.load1m===null?0:Math.min(1,H.load1m/(2*(H.cpuCores||1))),valTxt:fmt(H.load1m,1),source:'macosLoad'},
      {lbl:'5M',cx:bx+61,bw:18,val:H.load5m===null?0:Math.min(1,H.load5m/(2*(H.cpuCores||1))),valTxt:fmt(H.load5m,1),source:'macosLoad'},
      {lbl:'RAM',cx:bx+91,bw:18,val:(H.memoryFreeReservePct??0)/100,valTxt:fmt(H.memoryFreeReservePct)+(H.memoryFreeReservePct===null?'':'%'),source:'macosMemory',warm:H.memoryLevel==='elevated',fault:H.memoryLevel==='critical'},
      {lbl:'SWP',cx:bx+121,bw:18,val:piece(H.swapUsedGiB,[0,1,4,8,16]),valTxt:H.swapUsedGiB===null?'--':H.swapUsedGiB.toFixed(1)+'G',source:'macosSwap'},
      {lbl:'THM',cx:bx+153,bw:12,val:H.thermalLevel===null?0:(H.thermalLevel+1)/4,valTxt:H.thermalLevel===null?'--':['NOM','FAIR','SER','CRIT'][H.thermalLevel],source:'macosThermal',warm:H.thermalLevel===2,fault:H.thermalLevel===3}
    ];
    const segCount = 34;
    const segStep = (botY - topY - 12) / segCount;
    const segH = Math.max(4, segStep - 3.2);

    line(bx+19,(topY+botY)/2,bx+43,(topY+botY)/2,C.ice);line(bx+49,(topY+botY)/2,bx+73,(topY+botY)/2,C.ice);
    channels.forEach((ch) => {
      const sx = ch.cx - ch.bw / 2; ch.val=available(ch.source)?ch.val:0; if(!available(ch.source))ch.valTxt="--";
      // Inner slot hairline
      x.strokeStyle = ch.warm ? 'rgba(255, 150, 84, 0.34)' : 'rgba(50, 232, 255, 0.28)';
      x.lineWidth = 1;
      x.strokeRect(sx - 2, topY, ch.bw + 4, botY - topY);

      const litCount = Math.round(ch.val * segCount);
      for (let s = 0; s < segCount; s++) {
        const yy = botY - 7 - s * segStep - segH;
        const active = s < litCount;
        const isPeak = s === litCount - 1 && litCount > 0;
        if (active) {
          if (ch.fault) { x.fillStyle=C.red; } else if (ch.warm) {
            x.fillStyle = isPeak ? C.amberHi : s > segCount * 0.65 ? C.amber : 'rgba(255, 134, 72, 0.72)';
          } else {
            x.fillStyle = isPeak ? C.ice : s > segCount * 0.72 ? C.cyan : 'rgba(50, 232, 255, 0.62)';
          }
          if (isPeak || s > litCount - 4) {
            x.shadowBlur = isPeak ? 8 : 4;
            x.shadowColor = ch.warm ? C.amber : C.cyan;
          }
        } else {
          x.shadowBlur = 0;
          x.fillStyle = ch.warm ? 'rgba(130, 74, 48, 0.18)' : 'rgba(42, 118, 148, 0.16)';
        }
        x.fillRect(sx, yy, ch.bw, segH);
      }
      x.shadowBlur = 0;

      txt(ch.lbl, ch.cx, by + 422, 12, ch.warm ? C.amber : C.label, 'center', '600');
      txt(ch.valTxt, ch.cx, by + 444, 12, ch.warm ? C.amberHi : C.ice, 'center', '600');
    });

    line(bx + 12, by + 460, bx + w - 12, by + 460, 'rgba(50, 232, 255, 0.18)', 1);
    txt(H.overallLevel.toUpperCase().replace('_',' '),bx+w/2,by+471,12,H.overallLevel==='critical'?C.red:C.label,'center','600');
    status('HOST');
  }

  function drawGateway(t, p) {
    const { x: bx, y: by, w, h } = bounds.GATEWAY;

    const muted=!available('openclawHttp'); const rtt=fmt(f.gateway.probeMs);
    // Split-ring arc gauge on left
    const cx = bx + 62;
    const cy = by + 104;
    const rOuter = 44;
    const rot = t * 0.18;

    // Thick asymmetric segmented cyan outer arc
    x.save();
    x.shadowBlur = muted ? 0 : 10;
    x.shadowColor = C.cyan;
    x.strokeStyle = muted ? C.dim : C.cyan;
    x.lineWidth = 8.5;
    x.beginPath();
    x.arc(cx, cy, rOuter - 5, -Math.PI * 0.82 + rot * 0.25, Math.PI * 0.22 + rot * 0.25);
    x.stroke();

    x.strokeStyle = muted ? C.dim : C.ice;
    x.lineWidth = 4;
    x.beginPath();
    x.arc(cx, cy, rOuter - 5, Math.PI * 0.36 + rot * 0.25, Math.PI * 0.84 + rot * 0.25);
    x.stroke();
    x.restore();

    // Inner dark core with crisp white cutout notch
    x.fillStyle = '#020b15';
    x.beginPath();
    x.arc(cx, cy, 24, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = muted ? C.dim : 'rgba(50, 232, 255, 0.45)';
    x.lineWidth = 1.2;
    x.stroke();

    // Crisp white cutout crescent / notch inside the core
    x.fillStyle = muted ? C.mute : C.ice;
    x.beginPath();
    x.arc(cx, cy, 17, -0.8, 2.35);
    x.arc(cx + 4, cy - 3, 11, 2.35, -0.8, true);
    x.closePath();
    x.fill();

    // Chevron markers < > below split-ring
    txt('<  >', cx, cy + 56, 13, muted ? C.dim : C.cyan, 'center', '700');

    // Right readouts: 38 ms, READY, FAULTS 0
    const rx = bx + 132;
    txt(rtt, rx, by + 70, 40, muted ? C.mute : C.ice, 'left', '600');
    txt('ms', Math.min(bx+w-18,rx+Math.max(58,rtt.length*24+8)), by + 76, 14, C.cyan, 'left', '600');

    txt('['+f.gateway.state.toUpperCase()+']',rx,by+110,13,f.sources.openclawHttp.fault?C.red:muted?C.mute:C.cyan);
    const up=f.gateway.uptimeMs;
    txt('UPTIME '+(up===null?'--':String(Math.floor(up/3600000)).padStart(2,'0')+':'+String(Math.floor(up/60000)%60).padStart(2,'0')),rx,by+137,12,C.label);
    txt('OK '+fmt(f.gateway.okProbes30)+'/30',rx,by+157,12,C.cyan);
    // 30-probe micro-tick history bar along bottom
    const barX = bx + 2;
    const barW = w - 4;
    const baseY = by + 196;
    line(barX, baseY, barX + barW, baseY, 'rgba(50, 232, 255, 0.25)', 1);
    for (let i = 0; i < 30; i++) {
      const px = barX + 4 + i * ((barW - 8) / 29);
      const code=f.gateway.probeHistory[i]; const amp=[2,20,12,6][code];
      const col=code===1?C.cyan:code===2&&f.sources.openclawHttp.fault?C.red:code===0?C.dim:C.amber;
      line(px, baseY - 2, px, baseY - 2 - amp, col, 2.2);
    }
    status('GATEWAY');
  }

  // 3. QUEUE (x: 540..870, y: 24..230)
  function drawQueue(t, p) {
    const { x: bx, y: by, w, h } = bounds.QUEUE;

    const muted=!available('honchoQueue'); const workVal=f.honcho.inProgressUnits??0,pendVal=f.honcho.pendingUnits??0;
    // Log scale helper: 0 -> 0, 1 -> 0.25, 5 -> 0.5, 25 -> 0.75, 100 -> 1.0
    const logFrac = (v) => {
      if (v <= 0) return 0;
      if (v <= 1) return 0.25 * v;
      if (v <= 5) return 0.25 + 0.25 * ((v - 1) / 4);
      if (v <= 25) return 0.50 + 0.25 * ((v - 5) / 20);
      return Math.min(1, 0.75 + 0.25 * ((v - 25) / 75));
    };

    const capTop=by+72,capH=112,capW=20;
    function drawCapsule(cx, val, name, isPrimary) {
      const rx = cx - capW / 2;
      // Capsule track
      x.beginPath();
      x.roundRect(rx, capTop, capW, capH, capW / 2);
      x.fillStyle = 'rgba(4, 22, 36, 0.8)';
      x.fill();
      x.strokeStyle = muted ? C.dim : 'rgba(50, 232, 255, 0.42)';
      x.lineWidth = 1.2;
      x.stroke();

      // Luminous fill inside capsule
      const frac = logFrac(val);
      if (frac > 0) {
        const fillH = Math.max(capW, frac * capH);
        const fy = capTop + capH - fillH;
        x.save();
        x.beginPath();
        x.roundRect(rx + 2, capTop + 2, capW - 4, capH - 4, (capW - 4) / 2);
        x.clip();
        const grad = x.createLinearGradient(0, fy, 0, capTop + capH);
        grad.addColorStop(0, C.ice);
        grad.addColorStop(0.25, C.cyan);
        grad.addColorStop(1, isPrimary ? '#127a9c' : '#0f5d7d');
        x.shadowBlur = 10;
        x.shadowColor = C.cyan;
        x.fillStyle = grad;
        x.fillRect(rx + 2, fy, capW - 4, fillH);
        x.restore();
      }

      const peak=isPrimary?f.honcho.peak60sInProgress:f.honcho.peak60sPending; if(peak!==null)line(rx-5,capTop+capH*(1-logFrac(peak)),rx+capW+5,capTop+capH*(1-logFrac(peak)),C.ice);
      // Square [T] calibration tag beside capsule top
      const tx = cx + 22;
      const ty = capTop + 4;
      x.strokeStyle = muted ? C.dim : C.cyanSoft;
      x.lineWidth = 1;
      x.strokeRect(tx, ty, 18, 18);
      txt('T', tx + 9, ty + 9.5, 12, muted ? C.mute : C.ice, 'center', '700');

      // Label & focal number
      txt(name, tx, capTop + 42, 12, C.label, 'left', '600');
      txt(muted ? '--' : String(val), tx, capTop + 78, 36, muted ? C.mute : C.ice, 'left', '600');
    }

    drawCapsule(bx + 76, workVal, 'WORK', true);
    drawCapsule(bx + 228, pendVal, 'PEND', false);

    txt('0 · 1 · 5 · 25 · 100', bx + w / 2 + 12, by + 198, 12, C.mute, 'center');
    status('QUEUE');
  }

  // 4. DATA VOL (x: 215..520, y: 255..495)
  function drawDataVol(t, p) {
    const { x: bx, y: by, w, h } = bounds.DATA_VOL;

    const muted=!available('macosDisk'),used=f.host.dataVolumeFreeGiB,pct=piece(used,[0,10,25,50,100,250]);
    txt(fmt(used,1),bx,by+68,42,levelColor(f.host.dataVolumeLevel),'left','600');
    txt('GiB',bx+146,by+76,15,C.cyan);
    txt('Δ1H '+fmt(f.host.dataVolumeDelta1hGiB,2),bx+w,by+94,12,C.label,'right');
    // Sleek horizontal rail with diagonal hazard-hatch striping ///////
    const rx = bx;
    const ry = by + 114;
    const rw = w - 26;
    const rh = 30;

    // Right side calibration circles
    x.beginPath();
    x.arc(bx + w - 10, ry + 7, 5, 0, Math.PI * 2);
    x.strokeStyle = C.cyanSoft;
    x.lineWidth = 1.2;
    x.stroke();

    // Top solid luminous bar
    x.fillStyle = 'rgba(20, 56, 78, 0.28)';
    x.fillRect(rx, ry, rw, 9);
    if (!muted) {
      x.save();
      x.shadowBlur = 8;
      x.shadowColor = C.cyan;
      const g = x.createLinearGradient(rx, 0, rx + rw * pct, 0);
      g.addColorStop(0, C.cyan);
      g.addColorStop(0.85, C.ice);
      g.addColorStop(1, '#ffffff');
      x.fillStyle = g;
      x.fillRect(rx, ry, rw * pct, 9);
      x.restore();
    }

    // Bottom diagonal hazard-hatch strip ///////
    const hy = ry + 14;
    const hh = 13;
    x.save();
    x.beginPath();
    x.rect(rx, hy, rw, hh);
    x.clip();
    for (let xx = rx - 16; xx < rx + rw + 16; xx += 8) {
      const filled = xx < rx + rw * pct;
      line(xx, hy + hh, xx + 9, hy, muted ? C.dim : filled ? C.cyan : 'rgba(42, 110, 138, 0.25)', filled ? 2 : 1.2);
    }
    x.restore();
    line(rx, hy + hh + 4, rx + rw, hy + hh + 4, C.faint, 1);

    txt('FREE RESERVE',bx,by+216,12,C.label);
    txt(f.host.dataVolumeLevel==='critical'?'CRIT':f.host.dataVolumeLevel==='elevated'?'LOW':muted?'--':'NORMAL',bx+w,by+216,13,levelColor(f.host.dataVolumeLevel),'right');
    status('DATA_VOL');
  }

  function drawConclusions(t, p) {
    const { x: bx, y: by, w, h } = bounds.CONCLUSIONS;

    const muted=!available('honchoConcl');
    const xL = bx + 20;
    const xR = bx + w - 10;
    const bTop = by + 40;
    const bBot = by + 156;

    // 12x5 luminous dot density field
    const cols = 12;
    const rows = 5;
    const gridX0 = xL + 24;
    const gridW = (xR - xL) - 48;
    const gridY0 = bTop + 16;
    const gridH = (bBot - bTop) - 32;

    for (let r = 0; r < rows; r++) {
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        const px = gridX0 + (gridW * cIdx) / (cols - 1);
        const py = gridY0 + (gridH * r) / (rows - 1);
        const idx=r*cols+cIdx,observed=f.honcho.conclusionQuality10s[idx]>0;
        const active=observed&&f.honcho.conclusionMatrix10s[idx]>0;
        const isPulse=active&&f.honcho.conclusionMatrix10s[idx]>1;

        if (active) {
          x.beginPath();
          x.arc(px, py, isPulse ? 3.4 : 2.5, 0, Math.PI * 2);
          x.fillStyle = isPulse ? C.ice : C.cyan;
          if (isPulse) {
            x.shadowBlur = 8;
            x.shadowColor = C.cyan;
          }
          x.fill();
          x.shadowBlur = 0;
        } else {
          // Dim calibration tick for zero
          x.fillStyle = 'rgba(54, 128, 156, 0.25)';
          if(observed)x.fillRect(px-1,py-1,2,2);else{x.strokeStyle=C.dim;x.strokeRect(px-2,py-2,4,4);}
        }
      }
    }

    txt(fmt(f.honcho.newConclusions10m)+(f.honcho.newConclusionsSaturated?'+':''),bx,by+194,34,C.ice,'left','600');
    txt('10M',bx+80,by+198,12,C.cyan);
    txt(fmt(f.honcho.conclusionsTotal),bx+w,by+194,34,C.ice,'right','600');
    txt('RECORDS'+(f.honcho.newConclusionsOverflowed?' OVF':''),bx,by+224,12,C.mute);
    txt('TOTAL · SAMPLE',bx+w,by+224,12,C.mute,'right');status('CONCLUSIONS');
  }

  function drawRuns(t, p) {
    const { x: bx, y: by, w, h } = bounds.RUNS;

    const muted=!available('paperclipLiveRuns');
    const n=f.paperclip.liveRunsCount??0;

    // Compact 3D isometric glowing wireframe module on left
    const cx = bx + 118;
    const cy = by + 122;
    const yaw = 0.55 + (n>0?t*.35:0);
    const pitch = 0.42 + (n>0?.08*Math.sin(t*.5):0);

    const proj = (vx, vy, vz) => {
      const cyw = Math.cos(yaw), syw = Math.sin(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const x1 = vx * cyw - vz * syw;
      const z1 = vx * syw + vz * cyw;
      const y2 = vy * cp - z1 * sp;
      const z2 = vy * sp + z1 * cp;
      const sc = 1 / (1 + z2 * 0.0022);
      return [cx + x1 * sc, cy + y2 * sc, z2];
    };

    const layers = [-36, -12, 12, 36];
    const verts = 8;
    const rMain = 60;

    x.save();
    layers.forEach((zOff, lIdx) => {
      const ring = [];
      const isMid = lIdx === 1 || lIdx === 2;
      for (let i = 0; i < verts; i++) {
        const a = (i / verts) * Math.PI * 2 + lIdx * 0.08;
        const rx = Math.cos(a) * (isMid ? rMain : rMain * 0.74);
        const ry = Math.sin(a) * (isMid ? rMain * 0.76 : rMain * 0.56);
        ring.push(proj(rx, ry, zOff));
      }
      x.beginPath();
      ring.forEach((pt, idx) => (idx ? x.lineTo(pt[0], pt[1]) : x.moveTo(pt[0], pt[1])));
      x.closePath();
      x.strokeStyle = muted ? C.dim : lIdx === 1 ? C.ice : isMid ? C.cyan : 'rgba(50, 232, 255, 0.48)';
      x.lineWidth = lIdx === 1 ? 1.5 : 1;
      if (!muted && isMid) {
        x.shadowBlur = 9;
        x.shadowColor = C.cyan;
      }
      x.stroke();
      x.shadowBlur = 0;

      // Cross-ribs connecting outer chassis planes
      if (lIdx === 0) {
        for (let i = 0; i < verts; i++) {
          const a = (i / verts) * Math.PI * 2;
          const pA = proj(Math.cos(a) * rMain * 0.74, Math.sin(a) * rMain * 0.56, -36);
          const pB = proj(Math.cos(a + 0.24) * rMain * 0.74, Math.sin(a + 0.24) * rMain * 0.56, 36);
          line(pA[0], pA[1], pB[0], pB[1], muted ? C.dim : i % 2 === 0 ? 'rgba(232, 252, 255, 0.38)' : 'rgba(50, 232, 255, 0.24)', 1);
        }
      }
    });

    // Active execution pulse nodes orbiting wireframe
    if (n > 0) {
      for (let k = 0; k < Math.min(n,16); k++) {
        const ang = t * 1.8 + k * 2.1;
        const pt = proj(Math.cos(ang) * rMain * 0.9, Math.sin(ang) * rMain * 0.68, (k - 1) * 24);
        x.beginPath();
        x.arc(pt[0], pt[1], 3.5, 0, Math.PI * 2);
        x.fillStyle = C.ice;
        x.shadowBlur = 10;
        x.shadowColor = C.cyan;
        x.fill();
        x.shadowBlur = 0;
      }
    }
    x.restore();

    const rx=bx+250;
    txt(muted?'--':String(n),rx,by+76,42,C.ice,'left','600');
    txt('ACTIVE RUNS',rx,by+108,12,C.cyan);
    txt(fmt(f.paperclip.confirmedStarts15m)+' / 15M',rx,by+145,22,C.ice,'left','600');
    txt('STARTS'+(f.paperclip.startsSampleCompleteness==='exact'?'':' · SAMPLE'),rx,by+173,12,C.mute);
    for(let i=0;i<4;i++){x.fillStyle=i<n?C.cyan:C.dim;x.fillRect(rx+i*36,by+188,28,6);}status('RUNS');
  }

  function drawAgents(t, p) {
    const { x: bx, y: by, w, h } = bounds.AGENTS;

    const muted=!available('paperclipAgents');
    const cx = bx + w / 2;
    const cy = by + 126;

    // Fine procedural radial filament bursts
    const filaments = 220;
    for (let i = 0; i < filaments; i++) {
      const baseA = (i / filaments) * Math.PI * 2;
      const plume = 0.45 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(baseA * 3 + 0.8), 1.4);
      const rIn = 39;
      const rOut = (muted ? 62 : 72 + plume * 40) + 9 * Math.sin(i * 1.9 + t * 0.55);
      const bend = 0.16 * Math.sin(i * 2.7 + t * 0.38);
      const x0 = cx + Math.cos(baseA) * rIn;
      const y0 = cy + Math.sin(baseA) * rIn;
      const x2 = cx + Math.cos(baseA + bend) * rOut;
      const y2 = cy + Math.sin(baseA + bend) * rOut;
      const x1 = cx + Math.cos(baseA - bend * 0.65) * ((rIn + rOut) * 0.52);
      const y1 = cy + Math.sin(baseA - bend * 0.65) * ((rIn + rOut) * 0.52);

      x.beginPath();
      x.moveTo(x0, y0);
      x.quadraticCurveTo(x1, y1, x2, y2);
      const gFil = x.createLinearGradient(x0, y0, x2, y2);
      if (muted) {
        gFil.addColorStop(0, 'rgba(92, 128, 142, 0.24)');
        gFil.addColorStop(1, 'rgba(72, 108, 122, 0)');
      } else if (i % 4 === 0) {
        gFil.addColorStop(0, 'rgba(232, 252, 255, 0.72)');
        gFil.addColorStop(0.55, 'rgba(50, 232, 255, 0.36)');
        gFil.addColorStop(1, 'rgba(50, 232, 255, 0)');
      } else {
        gFil.addColorStop(0, 'rgba(50, 232, 255, 0.50)');
        gFil.addColorStop(1, 'rgba(28, 90, 120, 0)');
      }
      x.strokeStyle = gFil;
      x.lineWidth = i % 6 === 0 ? 1.25 : 0.85;
      x.stroke();
    }

    // Outer constellation ring
    x.save();
    if (muted) x.setLineDash([5, 6]);
    x.beginPath();
    x.arc(cx, cy, 88, 0, Math.PI * 2);
    x.strokeStyle = muted ? 'rgba(130, 156, 168, 0.45)' : 'rgba(50, 232, 255, 0.34)';
    x.lineWidth = 1;
    x.stroke();
    x.restore();

    const slots=f.paperclip.agentSlots;
    slots.forEach(s=>{const a=2*Math.PI*s.ringIndex/Math.max(1,slots.length)-Math.PI/2,nx=cx+Math.cos(a)*88,ny=cy+Math.sin(a)*88;
      const err=!muted&&s.presence==='present'&&s.status==='error',active=!muted&&s.presence==='present'&&s.status==='active';
      const hollow=muted||s.presence==='absent'||['paused','unknown'].includes(s.status)||s.hbState!=='fresh';
      const spacing=slots.length<2?100:176*Math.sin(Math.PI/slots.length);
      x.beginPath();x.arc(nx,ny,Math.min(active||err?5.5:4.2,Math.max(1,spacing*.32)),0,Math.PI*2);
      x.strokeStyle=muted?C.dim:err?C.red:active?C.ice:C.cyan;x.fillStyle=x.strokeStyle;
      if(hollow&&!err&&!active)x.stroke();else x.fill();
      if(err||s.awaitingStart&&!muted&&s.presence==='present'||active){x.beginPath();x.arc(nx,ny,Math.min(10,spacing*.45),0,Math.PI*2);x.strokeStyle=err?C.red:active?C.ice:C.amber;x.stroke();}
    });
    // Dark central disc with bright cyan rim
    x.fillStyle = '#020914';
    x.beginPath();
    x.arc(cx, cy, 39, 0, Math.PI * 2);
    x.fill();

    x.save();
    if (muted) x.setLineDash([4, 5]);
    x.strokeStyle = muted ? '#7b939e' : C.cyan;
    x.lineWidth = muted ? 1.5 : 2;
    if (!muted) {
      x.shadowBlur = 12;
      x.shadowColor = C.cyan;
    }
    x.stroke();
    x.restore();

    txt(muted ? '—' : fmt(f.paperclip.agentsTotal), cx, cy - 6, 38, muted ? C.mute : C.ice, 'center', '600');
    txt(muted ? 'NO SIGNAL' : 'AGENTS', cx, cy + 20, 12, muted ? '#8ca8b5' : C.label, 'center', '500');

    const overflow=f.paperclip.agentsSlotOverflowCount;
    const summary=slots.length>12||overflow>0;
    const tabs=summary?slots.slice(0,11):slots;
    const count=tabs.length+(summary?1:0),rows=count<=6?1:2,columns=Math.min(6,count),tabW=54,gap=12;
    for(let i=0;i<count;i++){
      const s=tabs[i],row=Math.floor(i/6),col=i%6,tx=cx-(columns*tabW+(columns-1)*gap)/2+col*(tabW+gap),ty=by+(rows===1?238:218)+row*21;
      x.beginPath();x.moveTo(tx+5,ty);x.lineTo(tx+tabW,ty);x.lineTo(tx+tabW-5,ty+18);x.lineTo(tx,ty+18);x.closePath();
      const color=muted||s?.presence==='absent'?C.dim:s?.status==='error'&&s.presence==='present'?C.red:s?.awaitingStart?C.amber:C.cyanSoft;x.strokeStyle=color;x.stroke();
      txt(s?s.label:'+'+(Math.max(0,slots.length-tabs.length)+overflow),tx+tabW/2,ty+9.5,12,color,'center','600');
    }status('AGENTS');
  }

  function drawMemBacklog(){
    const {x:bx,y:by,w}=bounds.MEM_RATE,h=f.honcho,axis=by+98,x0=bx+6,span=w-150;
    const present=hasBacklogFrame(h),muted=!available('honchoQueue')||f.collectorHealth==='sanitizer_error'||f.sources.honchoQueue.fault||!present;
    txt('AVG1M',bx+w,by+44,12,C.label,'right','600');
    txt(fmtBacklogAvg(h.backlogAvg1m,muted),bx+w-18,by+76,34,muted?C.mute:C.ice,'right','600');txt('u',bx+w,by+80,13,muted?C.mute:C.cyan,'right');
    if(!present){txt('NO BACKLOG DATA',bx+w/2,axis,12,C.mute,'center');status('MEM_RATE');return;}
    const ceil=Math.max(4,...h.backlogInProgressPeak15s.filter(Number.isFinite),...h.backlogPendingPeak15s.filter(Number.isFinite));
    h.backlogQuality15s.forEach((q,i)=>{
      const px=x0+i*span/59,work=h.backlogInProgressPeak15s[i],pend=h.backlogPendingPeak15s[i];
      if(q===0){dashLine(px,axis-3,px,axis+3,C.dim,[1,3]);return;}
      if(work>0)line(px,axis,px,axis-Math.max(2,work/ceil*40),q===2?C.blue:C.cyan,2);
      if(pend>0)line(px,axis,px,axis+Math.max(2,pend/ceil*40),q===2?'rgba(255, 150, 84, 0.55)':C.amber,2);
      if(work===0&&pend===0)line(px-.75,axis,px+.75,axis,q===2?C.blue:C.cyanSoft,1.5);
    });
    txt('MAX '+ceil+(h.backlogPeakClipped?'+u':'u'),bx+w,by+106,12,h.backlogPeakClipped?C.amber:C.mute,'right');
    if(available('honchoQueue')){
      const badge=h.backlogPeakClipped?(h.backlogAvgOverflowed?'PK+AVG OVF':h.backlogAvg1m===null?'OVF · PARTIAL':'PEAK OVF'):h.backlogAvgOverflowed?'AVG OVF':h.backlogAvg1m===null?'PARTIAL':'';
      if(badge)txt(badge,bx+w,by+126,12,C.amber,'right','600');
    }
    status('MEM_RATE');
  }
  const conduits=[
    [878,175,965,175,995,292,1068,308],
    [878,412,960,412,995,392,1068,382],
    [1492,308,1565,292,1595,175,1682,175]
  ];
  function point(cd,u){const v=1-u;return [v**3*cd[0]+3*v*v*u*cd[2]+3*v*u*u*cd[4]+u**3*cd[6],v**3*cd[1]+3*v*v*u*cd[3]+3*v*u*u*cd[5]+u**3*cd[7]];}
  function drawCenter(t,now,reducedMotion=false){
    for(let i=0;i<5;i++){x.beginPath();x.arc(1280+(i-2)*16,22,2.5,0,Math.PI*2);x.fillStyle=lost?C.mute:i===Math.floor(t)%5?C.ice:C.deepBlue;x.fill();}
    for(const fl of reducedMotion?[]:dynamics.flights){
      if(lost)continue;
      if(fl.kind==='paperclip.task_assigned'){
        const a=f.paperclip.agentSlots.find(s=>s.slotId===fl.fromSlotId),b=f.paperclip.agentSlots.find(s=>s.slotId===fl.toSlotId);
        if(!a||!b)continue;const n=f.paperclip.agentSlots.length,aa=2*Math.PI*a.ringIndex/n-Math.PI/2,bb=2*Math.PI*b.ringIndex/n-Math.PI/2,u=Math.min(1,(now-fl.at)/1800);
        x.beginPath();x.arc(2327.5,150,88,aa,aa+(bb-aa)*u,bb<aa);x.strokeStyle=C.amber;x.stroke();continue;
      }
      const cd=conduits[fl.kind==='honcho.conclusion_created'?1:fl.kind==='paperclip.run_started'?2:0];
      for(let k=0;k<fl.beads;k++){const u=(now-fl.at)/1800-k*.12;if(u<0||u>1)continue;const [px,py]=point(cd,u);x.beginPath();x.arc(px,py,3.2,0,Math.PI*2);x.fillStyle=C.ice;x.fill();}
    }
  }
  function drawRelay(){
    const {x:bx,y:by,w}=bounds.RELAY,lx=bx+72,rx=bx+w-8,span=rx-lx,p=f.paperclip;
    const ys=[by+76,by+136];
    for(const [idx,buckets,quality,source] of [[0,p.assignBuckets15s,p.assignQuality15s,'paperclipActivity'],[1,p.startBuckets15s,p.startQuality15s,'paperclipRunsHistory']]){
      const y=ys[idx];buckets.forEach((v,i)=>{const xx=lx+i*span/60,next=lx+(i+1)*span/60;
        if(quality[i]===0||!available(source)&&i===59)dashLine(xx,y,next-1,y,C.dim,[2,3]);else line(xx,y,next,y,quality[i]===1?C.cyanSoft:C.blue);
        if(v>0){x.beginPath();x.arc((xx+next)/2,y,Math.min(5,2+Math.log1p(v)),0,Math.PI*2);x.strokeStyle=C.ice;x.stroke();}
      });
    }
    const timeX=ts=>lx+Math.max(0,Math.min(1,(ts-(f.currentBucketStart15sMs-885000))/900000))*span;
    for(const pair of p.relayPairs){if(pair.startedAtMs===null||pair.assignedAtMs===null)continue;const ax=timeX(pair.assignedAtMs),sx=timeX(pair.startedAtMs);x.save();if(pair.state==='uncertain_gap')x.setLineDash([3,4]);x.beginPath();x.moveTo(ax,ys[0]);x.bezierCurveTo(ax+15,ys[0]+20,sx-15,ys[1]-20,sx,ys[1]);x.strokeStyle=pair.state==='uncertain_gap'?C.amber:pair.state==='confirmed'?C.ice:C.cyan;x.stroke();x.restore();}
    txt('DELTA',bx,by+214,12,C.mute);
    txt(p.lastPickupLatencyMs===null?'--':p.lastPickupLatencyMs<1000?p.lastPickupLatencyMs+' ms':(p.lastPickupLatencyMs/1000).toFixed(2)+' s',bx+54,by+214,22,C.ice,'left','600');
    txt(p.correlatorOverflow||p.relayBucketsOverflowed?'OVERFLOW':p.activitySchemaMode==='unverified'?'UNVERIFIED':p.assignQuality15s.includes(0)||p.startQuality15s.includes(0)?'PARTIAL · '+fmt(p.unmatchedRelaysActive)+' WAITING':fmt(p.unmatchedRelaysActive)+' WAITING',bx+w,by+214,12,C.label,'right');status('RELAY');
  }
  function drawSignals(){
    const {x:bx,y:by,w}=bounds.SIGNALS,p=f.paperclip;
    const rows=[['APPROVALS',p.pendingApprovals,'paperclipApprovals'],['BLOCKED',p.blockedSampleCount,'paperclipBlocked'],['FAULTS',p.confirmedFaultsCount,null]];
    rows.forEach(([label,value,source],idx)=>{const ry=by+58+idx*44,hasFault=!lost&&idx===2&&value>0,accent=hasFault?C.red:source&&!available(source)?C.dim:C.cyan;
      x.fillStyle=accent;x.fillRect(bx,ry-11,3.5,22);txt(label,bx+14,ry,12,C.label,'left','600');
      txt(fmt(value)+(idx===1&&p.blockedSampleCompleteness==='paginated_cap'?'+':''),bx+132,ry,24,hasFault?C.red:C.ice,'left','600');
      if(idx===1){txt(p.blockedSampleCompleteness==='unverified_limit'?'SAMPLE':'',bx+226,ry-7,12,C.mute);txt(p.blockedSessionDelta===null?'--':(p.blockedSessionDelta>0?'+':'')+p.blockedSessionDelta,bx+310,ry+9,12,p.blockedSessionDelta>0?C.amber:C.mute,'right');}
      else dashLine(bx+204,ry,bx+312,ry,C.faint,[2,4]);
      for(const [letter,dx,lit] of [['P',42,source?available(source):false],['E',14,false]]){x.save();if(!lit)x.setLineDash([2,3]);x.beginPath();x.arc(bx+w-dx,ry,10.5,0,Math.PI*2);x.strokeStyle=lit?C.cyan:C.dim;x.stroke();x.restore();txt(letter,bx+w-dx,ry,12,lit?C.ice:C.mute,'center');}
      if(idx<2)line(bx,ry+22,bx+w,ry+22,C.faint);
    });status('SIGNALS');
  }
  function drawActivity(){
    const {x:bx,y:by,w}=bounds.ACTIVITY,a=f.activity;
    for(const [values,index,color] of [[a.queueLoad15s,0,C.ice],[a.runsLoad15s,1,C.cyan],[a.hostLoad15s,2,C.blue]]){
      const base=by+77+index*30,x0=bx+4,span=w-8;
      let segment=[];
      const paint=()=>{if(!segment.length)return;x.beginPath();segment.forEach(([px,py],i)=>i?x.lineTo(px,py):x.moveTo(px,py));x.strokeStyle=color;x.lineWidth=1.3;x.stroke();x.lineTo(segment.at(-1)[0],base+10);x.lineTo(segment[0][0],base+10);x.closePath();x.fillStyle=index===0?'rgba(232,252,255,.12)':'rgba(50,232,255,.09)';x.fill();segment=[];};
      values.forEach((v,i)=>{if(v===null){paint();return;}segment.push([x0+i*span/59,base-v*24]);});paint();
    }status('ACTIVITY');
  }
  function staticPaint(){
{const {x:bx,y:by,w}=bounds.GATEWAY,cx=bx+62,cy=by+104,rOuter=44;
    // Outer calibration tick ring
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2;
      const r1 = rOuter + 5;
      const r2 = rOuter + (i % 3 === 0 ? 10 : 7);
      line(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1, cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2, i % 9 === 0 ? C.cyanSoft : C.tick, 1);
    }

}
{const {x:bx,y:by,w}=bounds.QUEUE;
    // Dashed leader lines READ / WRITE at top
    txt('ACTIVE', bx + 76, by + 38, 12, C.label, 'center');
    txt('QUEUED', bx + 228, by + 38, 12, C.label, 'center');
    dashLine(bx + 76, by + 47, bx + 76, by + 68, C.cyanSoft, [3, 3], 1);
    dashLine(bx + 228, by + 47, bx + 228, by + 68, C.cyanSoft, [3, 3], 1);

    const capTop = by + 72;
    const capH = 112;
    const capW = 20;

    // Log-scale tick ladder on far left
    const ticks = [
      { lbl: '100', frac: 1.0 },
      { lbl: '25',  frac: 0.75 },
      { lbl: '5',   frac: 0.50 },
      { lbl: '1',   frac: 0.25 },
      { lbl: '0',   frac: 0.0 }
    ];
    ticks.forEach((tk) => {
      const ty = capTop + capH * (1 - tk.frac);
      txt(tk.lbl, bx + 24, ty, 12, C.mute, 'right');
      line(bx + 30, ty, bx + 46, ty, C.tick, 1);
    });
    line(bx + 42, capTop, bx + 42, capTop + capH, 'rgba(50, 232, 255, 0.22)', 1);

}
{const {x:bx,y:by,w}=bounds.DATA_VOL,rx=bx,rw=w-26,hy=by+128,hh=13;
    // Ruler sub-ticks below rail
    const marks = ['0','10','25','50','100','250+'];
    marks.forEach((m, i) => {
      const mx = rx + (rw * i) / 5;
      line(mx, hy + hh + 4, mx, hy + hh + 10, C.cyanSoft, 1);
      txt(m, mx, hy + hh + 22, 12, C.mute, i === 0 ? 'left' : i === 5 ? 'right' : 'center');
    });

}
{const {x:bx,y:by,w}=bounds.CONCLUSIONS,xL=bx+20,xR=bx+w-10,bTop=by+40,bBot=by+156,muted=false;
    // Outer micro labels
    txt('F1', bx, bTop + 26, 12, C.mute, 'left');
    txt('F2', bx, bTop + 78, 12, C.mute, 'left');

    // Tall crisp square brackets [ ... ]
    x.strokeStyle = muted ? C.dim : C.cyan;
    x.lineWidth = 1.6;
    x.beginPath();
    x.moveTo(xL + 12, bTop);
    x.lineTo(xL, bTop);
    x.lineTo(xL, bBot);
    x.lineTo(xL + 12, bBot);

    x.moveTo(xR - 12, bTop);
    x.lineTo(xR, bTop);
    x.lineTo(xR, bBot);
    x.lineTo(xR - 12, bBot);
    x.stroke();

}
{const {x:bx,y:by}=bounds.RUNS,cx=bx+118,cy=by+122;
    // Subtle corner aiming ticks around wireframe zone
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const tx = cx + sx * 82;
      const ty = cy + sy * 62;
      line(tx, ty, tx - sx * 10, ty, 'rgba(50, 232, 255, 0.36)', 1);
      line(tx, ty, tx, ty - sy * 10, 'rgba(50, 232, 255, 0.36)', 1);
    }

}

    hostChrome();
    for(const [key,b] of Object.entries(bounds))if(key!=='HOST')header(b.x,b.y,b.w,key==='DATA_VOL'?'DATA VOL':key==='MEM_RATE'?'MEM BACKLOG':key==='ACTIVITY'?'ACTIVITY WINDOW':key,'');
    for(const key of ['MEM_RATE','ACTIVITY']){const b=bounds[key],y=b.y+156;line(b.x+6,y,b.x+b.w-6,y,C.faint);for(let i=0;i<=24;i++){const px=b.x+6+(b.w-12)*i/24;line(px,y-3,px,y+3,C.tick);}['-15M','-10M','-5M','0M'].forEach((v,i)=>txt(v,b.x+6+(b.w-12)*i/3,y+14,12,C.mute,i===0?'left':i===3?'right':'center'));}
    const m=bounds.MEM_RATE;line(m.x+6,m.y+98,m.x+m.w-150,m.y+98,C.faint);
    txt('▲ WORK',m.x+6,m.y+38,12,C.cyan,'left','600');txt('▼ PEND',m.x+74,m.y+38,12,C.amber,'left','600');txt('· 15S PEAK',m.x+146,m.y+38,12,C.mute,'left','500');
    txt('L1 QUEUE · L2 RUNS · L3 HOST',bounds.ACTIVITY.x+166,bounds.ACTIVITY.y+35,12,C.mute);
    const r=bounds.RELAY;txt('ASSIGN',r.x,r.y+76,12,C.label);txt('START',r.x,r.y+136,12,C.label);for(let i=0;i<=4;i++){const xx=r.x+72+(r.w-80)*i/4;line(xx,r.y+58,xx,r.y+156,C.faint);txt(['-15M','-11M','-7M','-3M','0M'][i],xx,r.y+169,12,C.mute,i===4?'right':'center');}line(r.x,r.y+190,r.x+r.w,r.y+190,C.faint);
    for(const cd of conduits){x.beginPath();x.moveTo(cd[0],cd[1]);x.bezierCurveTo(...cd.slice(2));x.strokeStyle=C.faint;x.stroke();}
    line(1192,22,1236,22,C.faint);line(1324,22,1368,22,C.faint);
  }
  let lostFrame=null,lostKey='';
  function render(t,now,{reducedMotion=false}={}){
    f=store.frame;if(!f)return;lost=store.observerLost;
    if(lost){if(lostKey!==f.collectorGenId+f.frameSeq){lostFrame=structuredClone(f);for(const domain of ['host','honcho','paperclip','gateway'])for(const [k,v] of Object.entries(lostFrame[domain]))if(typeof v==='number'&&k!=='cpuCores'&&k!=='agentsSlotOverflowCount')lostFrame[domain][k]=null;lostFrame.host.memoryLevel='unknown';lostFrame.host.dataVolumeLevel='unknown';lostFrame.host.overallLevel='no_signal';lostFrame.gateway.state='unknown';lostFrame.paperclip.agentSlots.forEach(s=>{s.status='unknown';s.awaitingStart=false;});Object.values(lostFrame.sources).forEach(s=>s.fault=false);lostKey=f.collectorGenId+f.frameSeq;}f=lostFrame;}
    const key=c.width+':'+c.height+':'+lost;
    if(key!==cacheKey){cacheKey=key;staticLayer.width=c.width;staticLayer.height=c.height;const live=x;x=staticLayer.getContext('2d');x.setTransform(c.width/2560,0,0,c.height/720,0,0);renderedText=[];staticPaint();staticText=renderedText;x=live;staticBuilds++;}
    renderedText=[];x.setTransform(1,0,0,1,0,0);x.clearRect(0,0,c.width,c.height);x.drawImage(staticLayer,0,0);x.setTransform(c.width/2560,0,0,c.height/720,0,0);
    if(lost)x.globalAlpha=.45;
    drawHost(t);drawGateway(t);drawQueue(t);drawDataVol(t);drawConclusions(t);drawMemBacklog();drawRuns(t);drawAgents(t);drawRelay();drawSignals();drawActivity();drawCenter(t,now,reducedMotion);x.globalAlpha=1;
  }
  return {render,bounds,get debug(){return {staticBuilds,staticText,text:renderedText};},captureFlush:()=>c.toDataURL('image/png')};
}
