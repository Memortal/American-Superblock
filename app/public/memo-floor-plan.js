/* MEMO BIM v0.2 floor authoring plan; no RVT serialization. */
function compileFloors(model){
 if(model?.format!=='MEMO BIM Document v1'||model.units!=='feet')throw Error('Expected MEMO BIM Document v1 in feet');
 const levels=Object.fromEntries(model.elements.filter(e=>e.kind==='Level').map(e=>[e.id,e.elevation]));
 const floors=[],types=new Map(),seen=new Set(),blocked=[];let parts=0;
 for(const e of model.elements){
  if(e.kind!=='SourceElement')continue;
  const raw=e.source.parts,intents=e.partIntents;
  if(raw.length!==intents.length)throw Error('Part coverage mismatch');
  for(let i=0;i<raw.length;i++){
   parts++;const p=raw[i],q=intents[i];if(q.state!=='floor_intent')continue;
   const key=JSON.stringify([e.sourceId,i]);if(seen.has(key))throw Error('Duplicate source floor part');seen.add(key);
   try{
    const level=e.level,elev=levels[level],th=q.thickness,top=q.topZ;
    if(![elev,th,top,p.z,p.height].every(Number.isFinite)||th<=0)throw Error('Invalid dimensions');
    if(Math.abs(p.z+p.height-top)>1e-7||Math.abs(p.height-th)>1e-7)throw Error('Source elevation mismatch');
    const loops=[q.boundary,...q.holes];if(loops.some(r=>!Array.isArray(r)||r.length<3||r.some(v=>!Array.isArray(v)||v.length!==2||!v.every(Number.isFinite))))throw Error('Invalid boundary');
    const t='floor-type:'+String(Number(th.toPrecision(12)));types.set(t,{id:t,thicknessFt:th});
    floors.push({sourceId:e.sourceId,partIndex:i,level,floorType:t,topZFt:top,baseZFt:top-th,topOffsetFt:top-elev,outer:loops[0],openings:loops.slice(1),areaFt2:q.areaFt2,requiredSketchCurves:loops.reduce((a,r)=>a+r.length,0),status:'AWAITING_NATIVE_FLOOR_CONSTRUCTOR'});
   }catch(err){blocked.push({sourceId:e.sourceId,partIndex:i,reason:err.message});}
  }
 }
 return {format:'MEMO Native Floor Authoring Plan v1',units:'feet',axes:'source XY, Z up',sourceName:model.name,levels,types:[...types.values()],floors,blocked,coverage:{sourceParts:parts,floorIntents:seen.size,floorRequests:floors.length,floorsWithOpenings:floors.filter(f=>f.openings.length).length,openingLoops:floors.reduce((a,f)=>a+f.openings.length,0),sketchCurves:floors.reduce((a,f)=>a+f.requiredSketchCurves,0),nonFloorIntentParts:parts-seen.size,nativeFloorsWritten:0},nativeRvtCreated:false};
}

export {compileFloors};
