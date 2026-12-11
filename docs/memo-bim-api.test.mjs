import {MEMO} from './memo-bim-api.js';
const req=(ok,msg)=>{if(!ok)throw Error(msg)};
console.log(JSON.stringify((()=>{
const d=new MEMO.Document('test');
d.transaction('construct',tx=>{
 MEMO.Level.create(tx,{id:'L0',elevation:0});MEMO.Level.create(tx,{id:'L1',elevation:12});
 MEMO.WallType.create(tx,{id:'W6',thickness:.5});MEMO.FloorType.create(tx,{id:'F9',thickness:.75});
 MEMO.Wall.create(tx,{id:'w',level:'L0',type:'W6',start:[0,0],end:[10,0],height:12});
 MEMO.Floor.create(tx,{id:'f',level:'L1',type:'F9',boundary:[[0,0],[10,0],[10,10],[0,10]]});
 MEMO.Opening.create(tx,{id:'o',host:'f',boundary:[[2,2],[4,2],[4,4],[2,4]]});
 MEMO.Stair.create(tx,{id:'s',baseLevel:'L0',topLevel:'L1',start:[0,0],end:[15,0],width:4,risers:20});
});
req(d.get('w').derived.volumeFt3===60,'wall volume');req(d.get('f').derived.volumeFt3===72,'floor net volume');req(d.get('s').derived.riserFt===.6,'stair riser');
d.transaction('level update',tx=>tx.update('L1',{elevation:14}));req(d.get('f').derived.baseZ===13.25&&d.get('s').derived.riseFt===14,'regeneration');
let rejected=false;try{d.transaction('orphan',tx=>tx.delete('L1'));}catch{rejected=true;}req(rejected&&d.revision===2&&d.get('L1'),'rollback on missing level');
rejected=false;try{d.transaction('bad hole',tx=>MEMO.Opening.create(tx,{id:'bad',host:'f',boundary:[[20,20],[21,20],[21,21],[20,21]]}));}catch{rejected=true;}req(rejected&&!d.get('bad'),'opening rollback');
d.transaction('delete opening',tx=>tx.delete('o'));req(d.get('f').derived.areaFt2===100,'opening deletion');
const sample={units:'feet',section:{floorHeight:12},elements:[{id:'a',building:'B1',level:0,type:'IFCWALL',parts:[{polygon:[[0,0],[10,0],[10,.5],[0,.5]],z:0,height:12}]},{id:'b',building:'B1',level:1,type:'IFCSLAB',parts:[{polygon:[[0,0],[10,0],[10,10],[0,10]],z:12,height:.75,holes:[[[2,2],[4,2],[4,4],[2,4]]]}]},{id:'c',building:'B1',level:1,type:'IFCSLAB',parts:[{polygon:[[0,0],[1,0],[1,1],[0,1]],topPolygon:[[0,0],[1,0],[1,2],[0,2]],z:12,height:.75}]},{id:'d',building:'B2',level:1,type:'IFCWALL',parts:[]}]};
const r=MEMO.fromSuperblock(sample,'B1');req(r.report.sourceParts===3&&r.report.partIntents.wall_intent===1&&r.report.partIntents.floor_intent===1&&r.report.partIntents.preserve_geometry===1,'source classification');
req(r.document.elements('SourceElement').length===3,'source preservation');
let asyncRejected=false;try{d.transaction('async',async()=>{});}catch{asyncRejected=true;}req(asyncRejected,'async guard');
return {revision:d.revision,wallVolume:60,floorNetVolume:72,tests:['native-independent document creation','floor hole validation','level regeneration','dependency rollback','opening deletion','source import scope and intent classification','async guard'],report:r.report};
})(),null,2));
