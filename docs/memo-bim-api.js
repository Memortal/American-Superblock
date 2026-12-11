/* MEMO BIM API v0.1.0 — independent document model, not an RVT writer.
   All lengths are feet. Source coordinates: XY horizontal, Z up. */
const VERSION='0.1.0', EPS=1e-7;
const clone=x=>JSON.parse(JSON.stringify(x));
const req=(ok,msg)=>{if(!ok)throw Error(msg)};
const num=(x,label)=>{req(typeof x==='number'&&Number.isFinite(x),label+' must be finite');return x};
const pos=(x,label)=>{num(x,label);req(x>EPS,label+' must be positive');return x};
const point=p=>{req(Array.isArray(p)&&p.length===2,'Expected XY point');return [num(p[0],'X'),num(p[1],'Y')]};
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const area=r=>r.reduce((n,p,i)=>n+p[0]*r[(i+1)%r.length][1]-p[1]*r[(i+1)%r.length][0],0)/2;
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const on=(a,b,p)=>Math.abs(cross(a,b,p))<=EPS&&p[0]>=Math.min(a[0],b[0])-EPS&&p[0]<=Math.max(a[0],b[0])+EPS&&p[1]>=Math.min(a[1],b[1])-EPS&&p[1]<=Math.max(a[1],b[1])+EPS;
function intersects(a,b,c,d){const x=cross(a,b,c),y=cross(a,b,d),z=cross(c,d,a),w=cross(c,d,b);return (x*y<0&&z*w<0)||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b);}
function ring(raw){req(Array.isArray(raw),'Missing ring');const r=raw.map(point);if(r.length>1&&dist(r[0],r.at(-1))<EPS)r.pop();req(r.length>=3&&Math.abs(area(r))>EPS,'Degenerate polygon');for(let i=0;i<r.length;i++){req(dist(r[i],r[(i+1)%r.length])>EPS,'Zero length edge');for(let j=i+1;j<r.length;j++){if(j===i+1||(i===0&&j===r.length-1))continue;req(!intersects(r[i],r[(i+1)%r.length],r[j],r[(j+1)%r.length]),'Self-intersecting polygon');}}return r;}
function inside(p,r){let b=false;for(let i=0,j=r.length-1;i<r.length;j=i++){if(on(r[j],r[i],p))return false;const a=r[i],c=r[j];if((a[1]>p[1])!==(c[1]>p[1])&&p[0]<(c[0]-a[0])*(p[1]-a[1])/(c[1]-a[1])+a[0])b=!b;}return b;}
function ringTouch(a,b){return a.some((p,i)=>b.some((q,j)=>intersects(p,a[(i+1)%a.length],q,b[(j+1)%b.length])));}
function profile(outer,holes=[]){const r=ring(outer),h=holes.map(ring);for(let i=0;i<h.length;i++){req(h[i].every(p=>inside(p,r))&&!ringTouch(h[i],r),'Opening must lie strictly inside floor');for(let j=0;j<i;j++)req(!ringTouch(h[i],h[j])&&!inside(h[i][0],h[j])&&!inside(h[j][0],h[i]),'Overlapping openings');}return {outer:r,holes:h,area:Math.abs(area(r))-h.reduce((n,p)=>n+Math.abs(area(p)),0)};}
function bounds(r,z,h){return {min:[Math.min(...r.map(p=>p[0])),Math.min(...r.map(p=>p[1])),z],max:[Math.max(...r.map(p=>p[0])),Math.max(...r.map(p=>p[1])),z+h]};}
function rectangle(a,b,t){const d=dist(a,b);pos(d,'Wall length');const u=[-(b[1]-a[1])/d*t/2,(b[0]-a[0])/d*t/2];return [[a[0]+u[0],a[1]+u[1]],[b[0]+u[0],b[1]+u[1]],[b[0]-u[0],b[1]-u[1]],[a[0]-u[0],a[1]-u[1]]];}
function idValue(id){req(typeof id==='string'&&id.length>0&&id.length<=512,'Invalid ID');return id;}
const kinds=new Set(['Level','WallType','FloorType','Wall','Floor','Opening','Stair','SourceElement']);
class Document{
 #elements=new Map();#revision=0;#busy=false;#backends=new Map();#name;
 constructor(name='Untitled'){this.#name=String(name);}
 get revision(){return this.#revision;}
 get(id){const e=this.#elements.get(id);return e?clone(e):null;}
 elements(kind){return [...this.#elements.values()].filter(e=>!kind||e.kind===kind).map(clone);}
 transaction(label,fn){
  req(!this.#busy,'Nested or overlapping transaction');req(typeof fn==='function','Expected synchronous transaction callback');this.#busy=true;
  const next=new Map([...this.#elements].map(([k,v])=>[k,clone(v)]));let active=true;
  const guard=()=>req(active,'Transaction is closed');
  const tx=Object.freeze({
   create:(kind,p)=>{guard();req(kinds.has(kind),'Unsupported category '+kind);const e=clone(p);idValue(e.id);req(!next.has(e.id),'Duplicate ID '+e.id);next.set(e.id,{...e,kind});return e.id;},
   update:(id,patch)=>{guard();req(next.has(id),'Unknown element '+id);req(!Object.hasOwn(patch,'id')&&!Object.hasOwn(patch,'kind'),'Cannot change identity or category');next.set(id,{...next.get(id),...clone(patch)});},
   delete:id=>{guard();req(next.delete(id),'Unknown element '+id);},
   get:id=>{guard();return next.has(id)?clone(next.get(id)):null;}
  });
  try{const result=fn(tx);req(!(result&&typeof result.then==='function'),'Transactions must be synchronous');regenerate(next);this.#elements=next;this.#revision++;return result;}catch(e){throw Error('Transaction '+label+' rolled back: '+e.message);}finally{active=false;this.#busy=false;}
 }
 snapshot(){return {format:'MEMO BIM Document v1',apiVersion:VERSION,name:this.#name,units:'feet',axes:'XY horizontal, Z up',revision:this.#revision,elements:this.elements()};}
 registerBackend(format,writer){req(typeof writer==='function','Expected writer');req(format!=='json','Reserved format');this.#backends.set(format,writer);}
 async export(format='json'){const s=this.snapshot();if(format==='json')return JSON.stringify(s,null,2);const writer=this.#backends.get(format);req(writer,'No '+format+' backend registered; native RVT serialization is not implemented in this library');return await writer(s);}
}
function regenerate(m){
 const get=(id,kind)=>{const v=m.get(id);req(v&&v.kind===kind,'Missing '+kind+' reference '+id);return v;};
 for(const e of m.values()){delete e.derived; if(e.kind==='Level')num(e.elevation,'Level elevation');if(e.kind==='WallType'||e.kind==='FloorType')pos(e.thickness,'Type thickness');}
 const openings=new Map();for(const e of m.values())if(e.kind==='Opening'){get(e.host,'Floor');const a=openings.get(e.host)||[];a.push(e);openings.set(e.host,a);}
 for(const e of m.values()){
  if(e.kind==='Wall'){const l=get(e.level,'Level'),t=get(e.type,'WallType'),a=point(e.start),b=point(e.end),h=pos(e.height,'Wall height'),z=l.elevation+num(e.offset??0,'Wall offset'),r=rectangle(a,b,t.thickness);e.derived={profile:r,baseZ:z,length:dist(a,b),volumeFt3:dist(a,b)*t.thickness*h,bounds:bounds(r,z,h)};}
  if(e.kind==='Floor'){const l=get(e.level,'Level'),t=get(e.type,'FloorType'),p=profile(e.boundary,[...(e.holes||[]),...(openings.get(e.id)||[]).map(o=>o.boundary)]),z=l.elevation+num(e.offset??0,'Floor top offset')-t.thickness;e.derived={profile:p,baseZ:z,areaFt2:p.area,volumeFt3:p.area*t.thickness,bounds:bounds(p.outer,z,t.thickness)};}
  if(e.kind==='Opening'){const r=ring(e.boundary);e.derived={areaFt2:Math.abs(area(r))};}
  if(e.kind==='Stair'){const l=get(e.baseLevel,'Level'),u=get(e.topLevel,'Level'),rise=u.elevation-l.elevation+num(e.topOffset??0,'Top offset')-num(e.baseOffset??0,'Base offset');pos(rise,'Stair rise');req(Number.isInteger(e.risers)&&e.risers>=2,'Invalid riser count');const a=point(e.start),b=point(e.end);pos(e.width,'Stair width');pos(dist(a,b),'Stair run');e.derived={riseFt:rise,riserFt:rise/e.risers,treadFt:dist(a,b)/(e.risers-1),runLengthFt:dist(a,b),baseZ:l.elevation+(e.baseOffset??0),geometryStatus:'Straight-run parameters only; no native stair solid or code validation'};}
  if(e.kind==='SourceElement'){req(e.source&&typeof e.source.type==='string'&&Array.isArray(e.source.parts),'Invalid source element');if(e.level!==null&&e.level!==undefined)get(e.level,'Level');}
 }
}
const factory=kind=>Object.freeze({create:(tx,p)=>tx.create(kind,p)});
const Level=factory('Level'),WallType=factory('WallType'),FloorType=factory('FloorType'),Wall=factory('Wall'),Floor=factory('Floor'),Opening=factory('Opening'),Stair=factory('Stair');
function classifyPart(e,p){
 try{const z=num(p.z,'Source Z'),h=pos(p.height,'Source height');if(p.topPolygon||p.topHoles||p.elevations||p.vSection)return {state:'preserve_geometry',reason:'Lofted/deformed or variable geometry'};
 const q=profile(p.polygon,p.holes||[]);
 if(e.type==='IFCSLAB'&&!e.roof&&!/stair|landing/i.test((e.role||'')+' '+e.id))return {state:'floor_intent',topZ:z+h,thickness:h,boundary:q.outer,holes:q.holes,areaFt2:q.area};
 if(['IFCWALL','IFCWALLSTANDARDCASE'].includes(e.type)&&q.outer.length===4&&!q.holes.length){const r=q.outer,d=r.map((p,i)=>dist(p,r[(i+1)%4])),right=r.every((p,i)=>{const a=r[(i+3)%4],b=r[(i+1)%4];return Math.abs((a[0]-p[0])*(b[0]-p[0])+(a[1]-p[1])*(b[1]-p[1]))<EPS*d[i]*d[(i+3)%4];});if(right){const i=d[0]>=d[1]?0:1;const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];return {state:'wall_intent',start:mid(r[i],r[(i+3)%4]),end:mid(r[(i+1)%4],r[(i+2)%4]),thickness:d[(i+1)%4],baseZ:z,height:h};}}
 return {state:'preserve_geometry',reason:'No parametric converter for category or shape'};
 }catch(err){return {state:'preserve_geometry',reason:err.message};}
}
function fromSuperblock(data,scope='all'){
 req(data?.units==='feet','Superblock units must be feet');req(scope==='all'||['B1','B2','B3','B4','CORE'].includes(scope),'Invalid scope');
 const source=[...(data.elements||[]),...(data.entranceElements||[])].filter(e=>scope==='all'||e.building===scope);req(source.length,'No source elements');const doc=new Document('Superblock '+scope),levels=new Map(),counts={floor_intent:0,wall_intent:0,preserve_geometry:0},duplicates=new Set(),ids=new Set(),byType={};let parts=0;
 doc.transaction('Import source model',tx=>{for(const e of source){idValue(e.id);req(Array.isArray(e.parts),'Missing parts '+e.id);if(ids.has(e.id))duplicates.add(e.id);ids.add(e.id);const idx=e.level??e.levelIndex;let level=null;if(Number.isInteger(idx)&&Number.isFinite(data.section?.floorHeight)){const key=e.building+':'+idx;level='level:'+key;if(!levels.has(key)){Level.create(tx,{id:level,name:'Source level '+(idx+1),elevation:idx*data.section.floorHeight,building:e.building,sourceLevelIndex:idx,elevationBasis:'Nominal index × floorHeight; source part Z preserved separately'});levels.set(key,level);}}
 const intents=e.parts.map(p=>classifyPart(e,p));intents.forEach(x=>counts[x.state]++);parts+=e.parts.length;byType[e.type]=(byType[e.type]||0)+1;
 tx.create('SourceElement',{id:'source:'+parts+':'+e.id+':'+ids.size+':'+duplicates.size+':'+Object.values(byType).reduce((a,b)=>a+b,0),sourceId:e.id,building:e.building,level,source:e,partIntents:intents});}});
 return {document:doc,report:{scope,sourceElements:source.length,sourceParts:parts,nominalLevels:levels.size,byType,partIntents:counts,duplicateSourceIds:[...duplicates],nativeRvtCreated:false,notice:'All source parts preserved as data; wall/floor intents are geometry classifications, not native RVT objects.'}};
}
const MEMO=Object.freeze({version:VERSION,Document,Level,WallType,FloorType,Wall,Floor,Opening,Stair,fromSuperblock});

export {MEMO,Document,Level,WallType,FloorType,Wall,Floor,Opening,Stair,fromSuperblock};
