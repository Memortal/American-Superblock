import {fromSuperblock} from './memo-spatial-kernel.mjs';
const NS='http://www.w3.org/2000/svg';
const palette={dwelling:'#bed0dc','room-proposal':'#d6e4d6',circulation:'#e9d7ad',core:'#c4bed4',retail:'#d9c6b7',office:'#c5d8d7',other:'#ddd',unresolved:'#f3b2a6',conflict:'#d98eaf'};
const make=(tag,attrs={},text)=>{const e=document.createElementNS(NS,tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);if(text)e.textContent=text;return e;};
const path=m=>m.map(p=>p.map(r=>r.map((q,i)=>(i?'L':'M')+q.join(' ')).join(' ')+' Z').join(' ')).join(' ');
export function renderSpatialPlan(report,{labels=true,shared=true}={}){
  const pts=report.carrier.flat(2),xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,pad=Math.max(w,h)*.04;
  const svg=make('svg',{xmlns:NS,viewBox:[x-pad,y-pad,w+2*pad,h+2*pad].join(' '),role:'img','aria-label':report.building+' spatial partition',width:'100%',style:'background:#fff;color:#222;display:block;'});
  for(const f of report.faces){
    const g=make('path',{d:path(f.geometry),fill:palette[f.type]||'#ddd','fill-rule':'evenodd',stroke:'#555','stroke-width':'.35','data-face':f.id});g.append(make('title',{},f.name+' · '+f.areaSf.toFixed(1)+' sf · '+f.type));svg.append(g);
  }
  if(shared)for(const e of report.edges.filter(e=>e.kind==='shared'))svg.append(make('line',{x1:e.a[0],y1:e.a[1],x2:e.b[0],y2:e.b[1],stroke:'#333','stroke-width':'.6'}));
  svg.append(make('path',{d:path(report.carrier),fill:'none',stroke:'#222','stroke-width':'1.1','pointer-events':'none'}));
  if(labels)for(const f of report.faces)if(f.areaSf>60&&f.geometry.length===1){
    const r=f.geometry[0][0],cx=r.slice(0,-1).reduce((s,p)=>s+p[0],0)/(r.length-1),cy=r.slice(0,-1).reduce((s,p)=>s+p[1],0)/(r.length-1);
    // Labels are optional visual hints; may lie outside concave polygons.
    svg.append(make('text',{x:cx,y:cy,'font-size':Math.max(2.4,Math.min(4,Math.sqrt(f.areaSf)/11)),'text-anchor':'middle',fill:'#202020','pointer-events':'none'},f.type==='room-proposal'?f.name.replace(' / ','/'):f.type==='unresolved'?'GAP':f.type==='conflict'?'CLASH':f.type==='circulation'?'CIRC':f.type==='dwelling'?'UNIT':f.type.toUpperCase()));
  }
  return svg;
}
export function mountSpatialWorkspace({getModel,pc,onClose}){
  const dialog=document.createElement('dialog');dialog.setAttribute('aria-label','MEMO Spatial Kernel');
  dialog.style.cssText='width:min(1120px,95vw);max-height:93vh;overflow:auto;padding:20px;background:#fff;color:#222;border:1px solid #888;border-radius:6px;font:14px system-ui;';
  dialog.innerHTML='<header style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">MEMO Spatial Kernel · v1</h2><button data-close>Close</button></header><p>Live floor carrier and spatial partition. Red = unresolved; magenta = conflicting claims. Proposed rooms are conceptual.</p><div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center"><label>Building <select data-building><option>B1</option><option>B2</option><option>B3</option><option>B4</option></select></label><label>Level <select data-level></select></label><label><input type="checkbox" data-rooms checked> Propose apartment rooms</label><label><input type="checkbox" data-labels checked> Labels</label><button data-build>Build partition</button><button data-json disabled>Export JSON</button><button data-svg disabled>Export SVG</button></div><p role="status" data-status></p><div data-metrics style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px"></div><div data-plan style="max-width:850px;margin:auto"></div><div data-legend style="display:flex;flex-wrap:wrap;gap:12px;margin:12px 0"></div><details><summary>Audit details and limitations</summary><pre data-audit style="white-space:pre-wrap;max-height:240px;overflow:auto"></pre></details>';
  document.body.append(dialog);const q=s=>dialog.querySelector(s),building=q('[data-building]'),level=q('[data-level]'),status=q('[data-status]'),plan=q('[data-plan]');let report;
  const fillLevels=()=>{const b=getModel().buildings.find(b=>b.id===building.value);level.replaceChildren(...Array.from({length:b?.levels||1},(_,i)=>{const o=document.createElement('option');o.value=i;o.textContent='L'+(i+1);return o;}));};
  const save=(name,data,type)=>{const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const paint=()=>{if(report)plan.replaceChildren(renderSpatialPlan(report,{labels:q('[data-labels]').checked}));};
  const metric=(name,value)=>{const e=document.createElement('div');e.style.cssText='border:1px solid #ddd;padding:8px;';const small=document.createElement('small'),b=document.createElement('strong');small.textContent=name;b.textContent=value;b.style.display='block';e.append(small,b);return e;};
  const reset=()=>{report=null;plan.replaceChildren();q('[data-metrics]').replaceChildren();q('[data-audit]').textContent='';q('[data-json]').disabled=q('[data-svg]').disabled=true;};
  let busy=false;
  async function build(){if(busy)return;busy=true;reset();status.textContent='Computing spatial partition…';q('[data-build]').disabled=true;
    try{await new Promise(r=>setTimeout(r,30));report=fromSuperblock(getModel(),{building:building.value,level:+level.value,proposeRooms:q('[data-rooms]').checked},pc);const v=report.validation;
      q('[data-metrics]').replaceChildren(metric('Carrier area',v.carrierSf.toFixed(1)+' SF'),metric('Classified coverage',v.coveragePct.toFixed(4)+'%'),metric('Unresolved / conflict',v.unresolvedSf.toFixed(1)+' SF'),metric('Partition overlap',v.overlapSf.toFixed(4)+' SF'),metric('Proposed rooms',report.faces.filter(f=>f.type==='room-proposal').length),metric('Shared edges',report.edges.filter(e=>e.kind==='shared').length));
      status.textContent=(v.topologyPass?'Geometric area check passed. ':'Geometric area check failed. ')+(v.programResolved?'Program classified.':'Program not fully resolved; see audit and highlighted regions.');
      q('[data-audit]').textContent=JSON.stringify({validation:v,sourceGapSf:report.sourceGapSf,sourceConflictSf:report.sourceConflictSf,sourceOutside:report.sourceOutside,unsupportedSlabIds:report.unsupportedSlabIds,carrierBasis:report.carrierBasis,limitations:report.limitations},null,2);
      paint();q('[data-json]').disabled=q('[data-svg]').disabled=false;
    }catch(e){reset();status.textContent='Partition unavailable: '+e.message;}finally{busy=false;q('[data-build]').disabled=false;}
  }
  for(const [k,c]of Object.entries(palette)){const e=document.createElement('span');e.textContent=k;e.style.cssText='border-left:12px solid '+c+';padding-left:4px';q('[data-legend]').append(e);}
  building.onchange=()=>{fillLevels();reset();status.textContent='Select Build partition.';};level.onchange=()=>{reset();status.textContent='Select Build partition.';};q('[data-rooms]').onchange=()=>{reset();status.textContent='Select Build partition.';};q('[data-labels]').onchange=paint;
  q('[data-build]').onclick=build;q('[data-close]').onclick=()=>dialog.close();
  q('[data-json]').onclick=()=>{if(report)save('MEMO-Spatial-'+report.building+'-L'+(report.level+1)+'.json',JSON.stringify(report,null,2),'application/json');};
  q('[data-svg]').onclick=()=>{if(report)save('MEMO-Spatial-'+report.building+'-L'+(report.level+1)+'.svg',new XMLSerializer().serializeToString(renderSpatialPlan(report,{labels:q('[data-labels]').checked})),'image/svg+xml');};
  dialog.addEventListener('close',()=>{dialog.remove();onClose?.();},{once:true});fillLevels();dialog.showModal();void build();return dialog;
}
