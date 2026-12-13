import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import {area,polygon,partition,proposeApartment,sharedEdges,slicePart,validatePartition,fromSuperblock} from '../app/public/memo-spatial-kernel.mjs';
const context=vm.createContext({});
vm.runInContext(await readFile(new URL('../app/public/vendor/polygon-clipping.umd.min.js',import.meta.url),'utf8'),context);
const pc=context.polygonClipping;
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
const face=(id,geometry)=>({id,type:'dwelling',name:'Middle apartment',geometry});
test('carrier coverage, overlaps and gaps are explicitly assigned, not hidden',()=>{
  const base=polygon(rect(0,0,20,10)),a=face('A',polygon(rect(0,0,9,10))),b=face('B',polygon(rect(8,0,8,10)));
  const p=partition(base,[a,b],pc),v=validatePartition(p.carrier,p.faces,pc);
  assert.equal(p.sourceConflictSf,10);assert.equal(p.sourceGapSf,40);
  assert.equal(v.coveragePct,100);assert.equal(v.overlapSf,0);assert.equal(v.unresolvedSf,50);assert.equal(v.topologyPass,true);assert.equal(v.programResolved,false);
});
test('courtyard holes and source geometry outside carrier are preserved',()=>{
  const base=polygon(rect(0,0,20,20),[rect(5,5,10,10)]);
  const p=partition(base,[face('A',polygon(rect(0,0,20,20)))],pc);
  assert.equal(area(p.carrier),300);assert.equal(p.sourceOutside[0].areaSf,100);assert.equal(p.sourceGapSf,0);
  assert.equal(validatePartition(p.carrier,p.faces,pc).coveragePct,100);
});
test('shared edges are noded at partial boundaries without duplicate ownership',()=>{
  const faces=[face('A',polygon(rect(0,0,10,10))),face('B',polygon(rect(10,0,10,5))),face('C',polygon(rect(10,5,10,5)))];
  const e=sharedEdges(faces);assert.equal(e.filter(x=>x.kind==='shared').length,3);
  assert.equal(e.filter(x=>x.kind==='shared').reduce((s,x)=>s+x.lengthFt,0),20);
  assert.equal(e.filter(x=>x.kind==='nonmanifold').length,0);
});
test('conceptual room split completely covers its parent without overlaps',()=>{
  const source=face('A',polygon(rect(0,0,30,20))),rooms=proposeApartment(source,pc);
  assert.equal(rooms.length,4);assert.equal(rooms[0].name,'Private hall');assert.ok(Math.abs(rooms[0].geometry[0][0][0][0])<31);
  const v=validatePartition(source.geometry,rooms,pc);assert.equal(v.topologyPass,true);assert.equal(v.programResolved,false);
  assert.ok(Math.abs(rooms.reduce((s,r)=>s+area(r.geometry),0)-600)<.01);
});
test('floor slices respect lofts, holes and independently authored slab boundary',()=>{
  const p={z:0,height:2,polygon:rect(0,0,20,20),topPolygon:rect(2,0,20,20),holes:[rect(5,5,4,4)],topHoles:[rect(7,5,4,4)]};
  assert.equal(area(slicePart(p,1)),384);
  const model={elements:[{id:'slab',building:'B1',level:0,type:'IFCSLAB',parts:[{z:0,height:.75,polygon:rect(0,0,30,20)}]},{id:'apt',building:'B1',level:0,type:'IFCSPACE',role:'Middle apartment',dwellingId:'A-APT',parts:[{z:.75,height:11,polygon:rect(0,0,20,20)}]},{id:'roof',building:'B1',level:0,type:'IFCSLAB',roof:true,parts:[{z:0,height:.75,polygon:rect(0,0,50,50)}]}]};
  const r=fromSuperblock(model,{building:'B1',level:0},pc);
  assert.equal(r.validation.carrierSf,600);assert.equal(r.sourceGapSf,200);assert.equal(r.validation.topologyPass,true);assert.ok(r.faces.some(f=>f.type==='room-proposal'));assert.ok(r.faces.some(f=>f.type==='unresolved'));
  assert.throws(()=>fromSuperblock(model,{building:'B2',level:0},pc),/No independently authored/);
});
