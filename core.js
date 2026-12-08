// Detached Concept 04 renderer. Geometry, seed and shader strings are verbatim.
import {createInstruments} from './instruments.js';
export function createRenderer({provider,onResize=()=>{}}){
const store=provider.store,dynamics=provider.dynamics;
const hud=createInstruments({store,dynamics});
const canvas=document.querySelector('#universe'),hudCanvas=document.querySelector('#instruments'),stage=document.querySelector('#stage'),container=document.querySelector('#stage-container');
function resizeStage(){
  const bounds=container.getBoundingClientRect(),scale=Math.min(bounds.width/2560,bounds.height/720);
  const left=(bounds.width-2560*scale)/2,top=(bounds.height-720*scale)/2;
  stage.style.transform=`translate(${left}px,${top}px) scale(${scale})`;
  const ratio=Math.min(devicePixelRatio||1,1.5);
  for(const c of [canvas,hudCanvas]){c.width=Math.round(2560*ratio);c.height=Math.round(720*ratio);}
}
const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'high-performance'});
if(!gl){
  document.documentElement.classList.add('no-webgl');document.querySelector('#visual-fallback').hidden=false;document.querySelector('#fallback-note').hidden=false;
  resizeStage();const observer=new ResizeObserver(()=>{resizeStage();onResize();});observer.observe(container);
  return {draw:(t,now,options)=>hud.render(t,now,options),get debug(){return {webgl:false,geometry:null,hud:hud.debug};}};
}
const compileResults=[];
const shader=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);const ok=gl.getShaderParameter(s,gl.COMPILE_STATUS);compileResults.push({kind:type===gl.VERTEX_SHADER?'vertex':'fragment',ok});if(!ok)throw Error(gl.getShaderInfoLog(s));return s;};
const program=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,v));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);const ok=gl.getProgramParameter(p,gl.LINK_STATUS);compileResults.push({kind:'link',ok});if(!ok)throw Error(gl.getProgramInfoLog(p));return p;};
const vertex=`precision highp float;
attribute vec3 aPosition; attribute float aKind; attribute float aSeed;
uniform float uTime,uAspect,uActivity,uTension,uRelease,uPoint,uDpr,uObserverLost,uCoreOnly,uFaultTime;uniform float uSectors[6];uniform float uStale[6];uniform vec2 uPointer;
varying vec4 vColor; varying float vKind;
void main(){vec3 p=aPosition;float t=uTime;float r=length(p);float kind=aKind;
float phase=aSeed*6.28318;
if(kind<2.5){float breath=1.+.028*sin(t*.65+phase*.14)+uRelease*.14;
p*=breath; vec3 warp=vec3(sin(p.y*3.8+t*.3+phase),sin(p.z*3.2-t*.23+phase),cos(p.x*3.1+t*.26+phase));
p+=warp*(.025+.025*uActivity+.045*uTension)*smoothstep(.2,1.5,r);
float twist=p.y*(.15+.07*uTension)+t*(.032+.045*uActivity);float c=cos(twist),s=sin(twist);p.xz=mat2(c,-s,s,c)*p.xz;
}else{p.x+=sin(t*.04+phase)*.025;p.y+=cos(t*.03+phase)*.025;}
float ay=t*.055+uPointer.x*.12;float ax=-.18+sin(t*.05)*.07+uPointer.y*.1;
p.xz=mat2(cos(ay),-sin(ay),sin(ay),cos(ay))*p.xz;
p.yz=mat2(cos(ax),-sin(ax),sin(ax),cos(ax))*p.yz;
float z=5.5-p.z;float focal=2.42;gl_Position=vec4(p.x*focal/uAspect,p.y*focal,((z-.1)/20.)*2.-1.,z);
float depth=clamp((p.z+2.8)/5.4,.08,1.);float pulse=.66+.34*pow(.5+.5*sin(phase*3.-t*(.9+uActivity*2.)),5.);
float alpha=(kind<.5?.17:kind<1.5?.095:kind<2.5?.40:.22)*(.4+depth*.7);
alpha*=mix(1.,pulse+.45,uActivity*.75);alpha*=1.+uRelease*.9;
vec3 cold=mix(vec3(.07,.35,.73),vec3(.48,.88,1.),depth);if(kind>1.5&&kind<2.5)cold=mix(cold,vec3(.8,.96,1.),pulse*.7);
vec2 ndc=gl_Position.xy/max(gl_Position.w,.0001);
float scrAngle=atan(-ndc.y,ndc.x);
float fault=0.;float stale=0.;
if(scrAngle>=-2.62&&scrAngle< -1.57){fault=uSectors[0];stale=uStale[0];}
else if(scrAngle>=2.62||scrAngle< -2.62){fault=uSectors[1];stale=uStale[1];}
else if(scrAngle>=1.57&&scrAngle<2.62){fault=uSectors[2];stale=uStale[2];}
else if(scrAngle>=-1.57&&scrAngle< -.52){fault=uSectors[3];stale=uStale[3];}
else if(scrAngle>=-.52&&scrAngle<.52){fault=uSectors[4];stale=uStale[4];}
else {fault=uSectors[5];stale=uStale[5];}
if(kind<2.5){float cluster=smoothstep(.3,1.1,length(p.xy));
cold=mix(cold,vec3(.27,.37,.42),stale*.65);
cold=mix(cold,vec3(1.,.259,.369),fault*cluster*(.72+.28*sin(uFaultTime*11.309733))*(1.-uObserverLost));
cold=mix(cold,vec3(.22,.30,.35),uObserverLost);alpha*=1.-uObserverLost*.4;
}else{alpha*=1.-uCoreOnly;}
vColor=vec4(cold,alpha);vKind=kind;
gl_PointSize=clamp((kind>2.5?2.2:2.8+3.*aSeed)*uDpr*5./z,1.,13.);
}`;
const fragment=`precision highp float;varying vec4 vColor;varying float vKind;uniform float uPoint,uDpr;
void main(){if(vKind<2.5&&(gl_FragCoord.x/uDpr<890.||gl_FragCoord.x/uDpr>1670.))discard;float a=vColor.a;if(uPoint>.5){float d=length(gl_PointCoord-.5)*2.;a*=exp(-d*d*5.)*(1.-smoothstep(.65,1.,d));}gl_FragColor=vec4(vColor.rgb*a,a);}`;
const scene=program(vertex,fragment);
const post=program(`precision mediump float;attribute vec2 aPosition;varying vec2 vUv;void main(){vUv=aPosition*.5+.5;gl_Position=vec4(aPosition,0.,1.);}`,`precision mediump float;varying vec2 vUv;uniform sampler2D uImage;uniform vec2 uSize;uniform float uTime;
void main(){vec2 uv=vUv;vec3 base=texture2D(uImage,uv).rgb;vec3 glow=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.785398;vec2 d=vec2(cos(a),sin(a));glow+=texture2D(uImage,uv+d*5./uSize).rgb*.075;glow+=texture2D(uImage,uv+d*17./uSize).rgb*.035;}
vec2 p=(uv-.5)*vec2(uSize.x/uSize.y,1.);float halo=exp(-dot(p,p)*5.);vec3 bg=vec3(.003,.009,.023)+vec3(.003,.020,.038)*halo;float vignette=1.-.28*length(uv-.5);vec3 color=bg+(base+glow*1.2)*vignette;color=1.-exp(-color*1.38);gl_FragColor=vec4(pow(color,vec3(.93)),1.);}`);
const positions=[],kinds=[],seeds=[],points=[],pkinds=[],pseeds=[];
let randSeed=58606;const rand=()=>{randSeed=(1664525*randSeed+1013904223)>>>0;return randSeed/4294967296;};
const line=(a,b,kind,seed)=>{positions.push(...a,...b);kinds.push(kind,kind);seeds.push(seed,seed);};
// Every filament is a different closed orbit in a nested, genuinely three-dimensional field.
for(let k=0;k<108;k++){const seed=rand(),phase=rand()*Math.PI*2,tilt=(rand()-.5)*2.4,r=.45+rand()*.9;let prev=null;for(let i=0;i<=240;i++){const t=i/240*Math.PI*2;const q=r*(1+.10*Math.sin(t*3+phase)+.045*Math.cos(t*7+phase));let x=Math.cos(t)*q,y=Math.sin(t)*q*(.68+randSeed%11*.025),z=.12*Math.sin(t*4+phase)+.05*Math.cos(t*9+phase);const yy=y*Math.cos(tilt)-z*Math.sin(tilt);z=y*Math.sin(tilt)+z*Math.cos(tilt);const a=phase*.38;const p=[x*Math.cos(a)-yy*Math.sin(a),x*Math.sin(a)+yy*Math.cos(a),z];if(prev)line(prev,p,0,seed);prev=p;}}
for(let k=0;k<19;k++){const r=1.48+k*.055,phase=k*.55;let prev=null;for(let i=0;i<=320;i++){let t=i/320*Math.PI*2;const x=Math.cos(t)*r,y=Math.sin(t)*r*.65,z=.32*Math.sin(t+phase);const a=.25*Math.sin(phase);const p=[x,y*Math.cos(a)-z*Math.sin(a),y*Math.sin(a)+z*Math.cos(a)];if(prev&&i%19!==0)line(prev,p,1,k/19);prev=p;}}
for(let k=0;k<11500;k++){const u=rand()*Math.PI*2,v=Math.acos(rand()*2-1),r=.2+Math.pow(rand(),.45)*1.13;points.push(Math.sin(v)*Math.cos(u)*r,Math.sin(v)*Math.sin(u)*r,Math.cos(v)*r);pkinds.push(2);pseeds.push(rand());}
for(let k=0;k<1500;k++){points.push((rand()-.5)*15,(rand()-.5)*5,(rand()-.5)*7-2);pkinds.push(3);pseeds.push(rand());}
const buffer=data=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);return b;};
const lines=[buffer(positions),buffer(kinds),buffer(seeds)],dots=[buffer(points),buffer(pkinds),buffer(pseeds)],quad=buffer([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]);
const uniforms={};for(const n of ['uTime','uAspect','uActivity','uTension','uRelease','uPoint','uDpr','uPointer','uObserverLost','uCoreOnly','uFaultTime','uSectors[0]','uStale[0]'])uniforms[n]=gl.getUniformLocation(scene,n);
const attrs=['aPosition','aKind','aSeed'].map(n=>gl.getAttribLocation(scene,n));
const tex=gl.createTexture(),fbo=gl.createFramebuffer();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
let dpr=1,frames=0,activity=0,tension=0,release=0;
function resize(){
  resizeStage();dpr=Math.min(devicePixelRatio||1,1.5);
  gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,canvas.width,canvas.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
}
resize();const observer=new ResizeObserver(()=>{resize();onResize();});observer.observe(container);
function draw(t,now,{reducedMotion=false}={}){const dynamics=provider.dynamics;
activity=dynamics.activity;tension=dynamics.tension;release=reducedMotion?dynamics.release*.12:Math.max(0,Math.min(1,dynamics.release));
const w=canvas.width,h=canvas.height;gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.useProgram(scene);gl.uniform1f(uniforms.uTime,t);gl.uniform1f(uniforms.uAspect,2560/720);gl.uniform1f(uniforms.uActivity,activity);gl.uniform1f(uniforms.uTension,tension);gl.uniform1f(uniforms.uRelease,release);gl.uniform1f(uniforms.uDpr,dpr);gl.uniform2f(uniforms.uPointer,0,0);
const sectors=store.frame?.sectors??[];
gl.uniform1fv(uniforms['uSectors[0]'],sectors.map(s=>store.observerLost?0:Number(s.fault)).concat(Array(6).fill(0)).slice(0,6));
gl.uniform1fv(uniforms['uStale[0]'],sectors.map(s=>Number(s.stale||store.observerLost)).concat(Array(6).fill(0)).slice(0,6));
gl.uniform1f(uniforms.uFaultTime,reducedMotion?0:now/1000);gl.uniform1f(uniforms.uObserverLost,Number(store.observerLost));gl.uniform1f(uniforms.uCoreOnly,0);
for(const [buf,count,point] of [[lines,positions.length/3,0],[dots,points.length/3,1]]){attrs.forEach((at,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buf[i]);gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,i===0?3:1,gl.FLOAT,false,0,0);});gl.uniform1f(uniforms.uPoint,point);gl.drawArrays(point?gl.POINTS:gl.LINES,0,count);}gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.disable(gl.BLEND);gl.useProgram(post);const at=gl.getAttribLocation(post,'aPosition');attrs.forEach(n=>gl.disableVertexAttribArray(n));gl.bindBuffer(gl.ARRAY_BUFFER,quad);gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,2,gl.FLOAT,false,0,0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(gl.getUniformLocation(post,'uImage'),0);gl.uniform2f(gl.getUniformLocation(post,'uSize'),w,h);gl.drawArrays(gl.TRIANGLES,0,6);hud.render(t,now,{reducedMotion});frames++;}
return {draw,get debug(){return {webgl:true,frames,compileResults,glError:gl.getError(),geometry:{seed:58606,lineVertices:positions.length/3,points:points.length/3},hud:hud.debug,activity,tension,release};}};
}
