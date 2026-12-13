// MEMO Spatial Kernel v1: exact planar Boolean partitions of an independently
// authored carrier. Polygon coordinates in feet; MultiPolygon per polygon-clipping.
const GRID=1e5, EPS=1e-5, AREA_TOL=.01;
const rnd=x=>Math.round(x*GRID)/GRID;
const eq=(a,b)=>Math.abs(a[0]-b[0])<=EPS&&Math.abs(a[1]-b[1])<=EPS;
function ring(points){
  const r=[];for(const p of points||[]){if(!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite))throw Error('Invalid planar vertex');const q=p.map(rnd);if(!r.length||!eq(q,r.at(-1)))r.push(q);}
  if(r.length>1&&eq(r[0],r.at(-1)))r.pop();
  if(r.length<3)return null;
  return [...r,r[0]];
}
function signed(r){let a=0;for(let i=0;i<r.length-1;i++)a+=r[i][0]*r[i+1][1]-r[i+1][0]*r[i][1];return a/2;}
export function area(m){return m.reduce((a,p)=>a+Math.abs(signed(p[0]))-p.slice(1).reduce((s,r)=>s+Math.abs(signed(r)),0),0);}
export function polygon(outer,holes=[]){const r=ring(outer);if(!r||Math.abs(signed(r))<EPS)return [];return [[r,...holes.map(ring).filter(h=>h&&Math.abs(signed(h))>=EPS)]];}
function ops(pc){
  if(!pc?.union||!pc?.intersection||!pc?.difference)throw Error('Polygon clipping engine unavailable');
  const clean=m=>m.filter(p=>p.length&&area([p])>EPS);
  const union=(...ms)=>{const a=ms.filter(m=>m?.length);if(!a.length)return [];let x=a[0];for(let i=1;i<a.length;i+=16)x=pc.union(x,...a.slice(i,i+16));return clean(x);};
  return {union,inter:(a,b)=>a.length&&b.length?clean(pc.intersection(a,b)):[],diff:(a,b)=>a.length&&b.length?clean(pc.difference(a,b)):a};
}
function bounds(m){const pts=m.flat(2);return [Math.min(...pts.map(p=>p[0])),Math.min(...pts.map(p=>p[1])),Math.max(...pts.map(p=>p[0])),Math.max(...pts.map(p=>p[1]))];}
function overlapBox(a,b){return a[0]<b[2]+EPS&&a[2]>b[0]-EPS&&a[1]<b[3]+EPS&&a[3]>b[1]-EPS;}
export function slicePart(p,z){
  if(p.elevations||!(p.height>0)||z<p.z-EPS||z>p.z+p.height+EPS)return [];
  const t=Math.min(1,Math.max(0,(z-p.z)/p.height));
  const interpolate=(a,b)=>b?.length===a.length?a.map((q,i)=>q.map((v,j)=>v+(b[i][j]-v)*t)):a;
  return polygon(interpolate(p.polygon,p.topPolygon),(p.holes||[]).map((h,i)=>interpolate(h,p.topHoles?.[i])));
}
// Build one boundary graph from all partition faces. Collinear partial edges are
// split at every endpoint; each atomic edge has one or two owning face IDs.
export function sharedEdges(faces){
  const lines=new Map();
  for(const f of faces)for(const p of f.geometry)for(const r of p)for(let i=0;i<r.length-1;i++){
    const a=r[i],b=r[i+1],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<EPS)continue;
    let ux=(b[0]-a[0])/len,uy=(b[1]-a[1])/len;if(ux<-EPS||Math.abs(ux)<=EPS&&uy<0){ux=-ux;uy=-uy;}
    const nx=-uy,ny=ux,d=nx*a[0]+ny*a[1],key=[Math.round(ux*1e7),Math.round(uy*1e7),Math.round(d*1e4)].join(':');
    if(!lines.has(key))lines.set(key,{ux,uy,nx,ny,d,segments:[]});
    const g=lines.get(key),t=q=>q[0]*g.ux+q[1]*g.uy;let x=t(a),y=t(b);if(x>y)[x,y]=[y,x];g.segments.push({x,y,id:f.id});
  }
  const edges=[];
  for(const g of lines.values()){
    const ts=g.segments.flatMap(s=>[s.x,s.y]).sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>EPS);
    const point=t=>[rnd(t*g.ux+g.d*g.nx),rnd(t*g.uy+g.d*g.ny)];
    for(let i=0;i<ts.length-1;i++){const a=ts[i],b=ts[i+1],m=(a+b)/2;if(b-a<=EPS)continue;
      const owners=[...new Set(g.segments.filter(s=>m>s.x-EPS&&m<s.y+EPS).map(s=>s.id))].sort();
      if(owners.length)edges.push({id:'E'+(edges.length+1),a:point(a),b:point(b),owners,lengthFt:b-a,kind:owners.length===1?'boundary':owners.length===2?'shared':'nonmanifold'});
    }
  }
  return edges;
}
export function partition(carrier,candidates,pc){
  const {union,inter,diff}=ops(pc),base=union(carrier),assigned=[],claims=[],overlaps=[],outside=[];
  if(!base.length)throw Error('No independently authored floor carrier at this level');
  const bbox=bounds(base);
  for(const c of candidates){
    const geom=union(c.geometry);if(!geom.length)continue;
    const cut=overlapBox(bbox,bounds(geom))?inter(base,geom):[];
    const off=diff(geom,base);if(area(off)>AREA_TOL)outside.push({sourceId:c.id,areaSf:area(off)});
    if(!cut.length)continue;
    const b=bounds(cut);
    for(const p of claims)if(overlapBox(b,p.bbox)){const overlap=inter(cut,p.geometry);if(overlap.length)overlaps.push(overlap);}
    claims.push({...c,geometry:cut,bbox:b});
  }
  const conflict=union(...overlaps),claimed=union(...claims.map(c=>c.geometry));
  for(const c of claims){const g=diff(c.geometry,conflict);if(g.length){const {bbox,...meta}=c;assigned.push({...meta,geometry:g});}}
  const gap=diff(base,claimed);
  if(conflict.length)assigned.push({id:'CONFLICT',type:'conflict',name:'Conflicting source spaces',geometry:conflict});
  if(gap.length)assigned.push({id:'UNRESOLVED',type:'unresolved',name:'Unassigned floor area',geometry:gap});
  return {carrier:base,faces:assigned,sourceOutside:outside,sourceConflictSf:area(conflict),sourceGapSf:area(gap)};
}
// A deliberately preliminary area-based apartment subdivision. It preserves
// all floor area but is not a code, furniture, daylight or access solver.
export function proposeApartment(face,pc){
  const {inter,diff}=ops(pc),m=face.geometry;
  if(m.length!==1||m[0].length!==1||area(m)<350)return null;
  const outer=m[0][0],longest=outer.slice(0,-1).map((p,i)=>({p,q:outer[i+1],l:Math.hypot(outer[i+1][0]-p[0],outer[i+1][1]-p[1])})).sort((a,b)=>b.l-a.l)[0];
  const u=longest.q.map((v,i)=>(v-longest.p[i])/longest.l),v=[-u[1],u[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1],world=(x,y)=>[x*u[0]+y*v[0],x*u[1]+y*v[1]];
  const us=outer.map(q=>dot(q,u)),vs=outer.map(q=>dot(q,v)),lo=Math.min(...us)-1,hi=Math.max(...us)+1,bottom=Math.min(...vs)-1,top=Math.max(...vs)+1;
  // Reserve a four-foot private hall running along the long axis.
  const minV=bottom+1,hall=inter(m,polygon([world(lo,minV-1),world(hi,minV-1),world(hi,minV+4),world(lo,minV+4)]));
  if(hall.length!==1||area(hall)<40)return null;
  let remain=diff(m,hall);const total=area(remain);
  if(total<280)return null;
  const result=[{...face,id:face.id+'-H',parentId:face.id,type:'room-proposal',name:'Private hall',geometry:hall,designStatus:'conceptual; entry and clear width unverified'}];
  for(const [i,def] of [[0,['Living / kitchen',.55]],[1,['Bedroom',.30]],[2,['Bath / utility',.15]]]){
    let g;
    if(i===2)g=remain;
    else{let a=lo,b=hi;for(let n=0;n<36;n++){const t=(a+b)/2,clip=polygon([world(lo,bottom),world(t,bottom),world(t,top),world(lo,top)]);if(area(inter(remain,clip))<total*def[1])a=t;else b=t;}
      g=inter(remain,polygon([world(lo,bottom),world((a+b)/2,bottom),world((a+b)/2,top),world(lo,top)]));remain=diff(remain,g);}
    if(g.length!==1||area(g)<(i===2?35:80))return null;
    result.push({...face,id:face.id+'-R'+(i+1),parentId:face.id,type:'room-proposal',name:def[0],geometry:g,designStatus:'conceptual; entry and dimensions unverified'});
  }
  const edges=sharedEdges(result);
  if(result.slice(1).some(f=>!edges.some(e=>e.kind==='shared'&&e.owners.includes(f.id)&&e.owners.includes(result[0].id)&&e.lengthFt>=3)))return null;
  return result;
}
export function validatePartition(carrier,faces,pc){
  const {union,inter,diff}=ops(pc),g=union(...faces.map(f=>f.geometry)),gross=area(carrier),sum=faces.reduce((a,f)=>a+area(f.geometry),0),covered=area(inter(carrier,g)),outside=area(diff(g,carrier)),overlap=Math.max(0,sum-area(g)),uncovered=area(diff(carrier,g));
  const unresolved=faces.filter(f=>f.type==='unresolved'||f.type==='conflict').reduce((a,f)=>a+area(f.geometry),0);
  const semanticReview=faces.filter(f=>['dwelling','room-proposal','core','office','retail','other'].includes(f.type)).reduce((a,f)=>a+area(f.geometry),0);
  return {carrierSf:gross,coveredSf:covered,coveragePct:gross?100*covered/gross:0,uncoveredSf:uncovered,outsideSf:outside,overlapSf:overlap,unresolvedSf:unresolved,semanticReviewSf:semanticReview,topologyPass:uncovered<=AREA_TOL&&outside<=AREA_TOL&&overlap<=AREA_TOL,programResolved:unresolved<=AREA_TOL&&semanticReview<=AREA_TOL,areaToleranceSf:AREA_TOL};
}
function classify(e){
  const role=(e.role||'').toLowerCase();
  if(e.circulation||/circulation|gallery|valley|corridor/.test(role)&&!e.dwellingId)return 'circulation';
  if(/core/.test(role))return 'core';
  if(e.retail||/retail/.test(role))return 'retail';
  if(/office/.test(role))return 'office';
  if(e.dwellingId||/apartment|duplex|triplex/.test(role))return 'dwelling';
  return 'other';
}
export function fromSuperblock(model,{building='B1',level=0,proposeRooms=true},pc){
  if(!/^B[1-4]$/.test(building)||!Number.isInteger(level)||level<0)throw Error('Select building A–D and a nonnegative level');
  const {union,diff}=ops(pc),z=level*12;
  const elements=model.elements.filter(e=>e.building===building),carrierParts=[],candidates=[],unsupportedSlabs=[];
  for(const e of elements){
    if(e.type==='IFCSLAB'&&e.level===level&&!e.roof&&!e.terrace&&!e.parking){
      for(const p of e.parts||[]){
        if(Math.abs(p.z-z)>.1||p.elevations||!(p.height>0)){unsupportedSlabs.push(e.id);continue;}
        const g=slicePart(p,p.z+p.height);if(g.length)carrierParts.push(g);
      }
    }
    if(e.type==='IFCSPACE'&&e.level===level){
      const g=union(...(e.parts||[]).map(p=>slicePart(p,z+.8)));
      if(g.length)candidates.push({id:e.id,type:classify(e),name:e.role||e.id,dwellingId:e.dwellingId||null,geometry:g});
    }
  }
  const carrier=union(...carrierParts);
  // Upper access galleries often have slabs but no IFCSPACE. Derive a circulation
  // candidate from their own authored surface, excluding already defined spaces.
  const explicit=union(...candidates.map(c=>c.geometry));
  for(const e of elements.filter(e=>e.type==='IFCSLAB'&&e.level===level&&e.circulation&&!e.roof&&!e.terrace)){
    const g=diff(union(...(e.parts||[]).filter(p=>Math.abs(p.z-z)<=.1&&!p.elevations).map(p=>slicePart(p,p.z+p.height))),explicit);
    if(g.length)candidates.push({id:e.id+'-SPACE',type:'circulation',name:e.role||'Access gallery',geometry:g});
  }
  const p=partition(carrier,candidates,pc),faces=p.faces.flatMap(f=>proposeRooms&&f.type==='dwelling'&&/apartment/i.test(f.name)?proposeApartment(f,pc)||[f]:[f]);
  const edges=sharedEdges(faces),validation=validatePartition(p.carrier,faces,pc);
  const byId=new Map(faces.map(f=>[f.id,f]));
  const doorIntents=edges.filter(e=>e.kind==='shared'&&e.lengthFt>=3).flatMap(e=>{const [a,b]=e.owners.map(id=>byId.get(id));return a?.parentId&&a.parentId===b?.parentId&&(a.name==='Private hall'||b.name==='Private hall')?[{edgeId:e.id,roomIds:e.owners,center:e.a.map((v,i)=>(v+e.b[i])/2),status:'candidate only; wall thickness, swing and clear width unverified'}]:[];});
  return {schema:'memo-spatial-kernel-1',units:'feet',building,level,elevationFt:z,carrierBasis:'Union of actual horizontal non-roof floor-slab top footprints at this nominal level; excludes holes. No claim about air volume, absent slabs or courtyard enclosure.',...p,faces:faces.map(f=>({...f,areaSf:area(f.geometry)})),edges,doorIntents,validation:{...validation,nonmanifoldEdges:edges.filter(e=>e.kind==='nonmanifold').length},unsupportedSlabIds:[...new Set(unsupportedSlabs)],limitations:['Source spaces sampled 0.8 ft above nominal level; slabless/void areas are not silently filled.','Room proposals are area-based only; do not imply usable circulation, egress, minimum dimensions or construction approval.','Shared edges are candidate wall centerlines, not physical walls; openings and wall thickness are not generated.']};
}
