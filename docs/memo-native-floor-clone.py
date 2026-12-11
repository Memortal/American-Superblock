"""Experimental clone of exact Project17 seed; same profile/type/level only.
Global/Latest floor-ID list patched empirically; semantics unverified.
No Revit acceptance claim. Use only a disposable copy."""
import sys,struct,math,copy,json,hashlib
from pathlib import Path
from contextlib import ExitStack
T,src,out=map(Path,sys.argv[1:4]);target=list(map(float,sys.argv[4:6])) if len(sys.argv)>4 else [200.,200.]
assert len(target)==2 and all(math.isfinite(v) for v in target)
assert hashlib.sha256(src.read_bytes()).hexdigest()=='74bf128260eb49e3ce4b1460166922c8c65f1325064d60115b52924521d4be44','Expected original Project17.rvt'
sys.path[:0]=[str(T/'src'),str(T/'plugin/skills/_shared/_vendor')]
from rvt.mutate import Document,record_stamp
from rvt.frontdoor.standalone import install_schema
from rvt.global_framing import enter_own_release
from rvt.encode import ObjectEncoder
from rvt.regadd import EditImage,choose_position

def shift_bbox(b,delta):return [[p[0]+delta[0],p[1]+delta[1],p[2]] for p in b]
def members(d,f):
 h=d.value(f,101);sk=next(i for i in h['m_parents']['value']['m_deletion'] if d.class_of(i)=='VarSketch');return sorted(d.value(sk,101)['m_parents']['value']['m_deletion']),sk

def shift_points(a,b,old_delta,new_delta):
 assert len(a)==len(b)
 hits=[]
 for off in range(len(a)-7):
  x,y=struct.unpack_from('<d',a,off)[0],struct.unpack_from('<d',b,off)[0]
  if not (math.isfinite(x) and math.isfinite(y) and abs(x)<1e5 and abs(y)<1e5):continue
  for axis,delta in enumerate(old_delta):
   if abs(y-x-delta)<1e-9:hits.append((off,axis,y))
 assert all(i[0]+8<=j[0] for i,j in zip(hits,hits[1:])), 'Overlapping coordinate candidates'
 buf=bytearray(b)
 for off,axis,v in hits:struct.pack_into('<d',buf,off,v+new_delta[axis])
 return bytes(buf),hits

def frame(seq,eid,cid,body):
 size=len(body)+2;hdr=struct.pack('<qI',eid,size) if seq==101 else struct.pack('<qII',eid,record_stamp(cid,body),size)
 return hdr+struct.pack('<H',cid)+body+struct.pack('<I',size)

def lines(d,sk):
 out=[]
 for p in d.value(sk,103)['m_subNodes']:
  v=p.get('value') or {};a=v.get('m_origin');u=v.get('m_dirVec');ends=v.get('m_endParams')
  assert a is not None and u is not None and ends is not None
  out.append([[a[k]+u[k]*t for k in range(3)] for t in ends])
 return out

def near(a,b,tol=1e-8):
 if isinstance(a,(list,tuple)):return len(a)==len(b) and all(near(x,y,tol) for x,y in zip(a,b))
 return abs(a-b)<=tol


def locations(b,key):
 token=struct.pack('<q',key);i=b.find(token);out=[]
 while i>=0:out.append(i);i=b.find(token,i+1)
 return out

with ExitStack() as st:
 enter_own_release(st,str(src));install_schema(str(src));d=Document.from_file(str(src));img=EditImage(str(src));enc=ObjectEncoder(decoder=d.dec)
 A,B=d.ids_of_class('Floor');am,ask=members(d,A);bm,bsk=members(d,B);assert len(am)==len(bm)==11
 assert [d.class_of(i) for i in am]==[d.class_of(i) for i in bm]
 ab=d.value(A,103)['m_bBox'];bb=d.value(B,103)['m_bBox'];observed=[bb[0][k]-ab[0][k] for k in range(2)];delta=[target[k]-bb[0][k] for k in range(2)]
 assert near(shift_bbox(ab,observed),bb)
 al,bl=lines(d,ask),lines(d,bsk);assert len(al)==len(bl)==8 and all(near(shift_bbox(x,observed),y) for x,y in zip(al,bl))
 paired=dict(zip(am,bm));mp={j:img.watermark+1+k for k,j in enumerate(bm)};assert not set(mp.values())&set(d.et_by_id)
 external=[]
 for q,records in d.idx.items():
  for eid,rec in records.items():
   if eid in bm:continue
   hits=[j for j in bm if struct.pack('<q',j) in rec.payload]
   if hits:external.append((q,eid,hits))
 assert not external,external
 expected={};old_records={};ref_count=0;coords=0;decode_clean=0;opaque=[]
 for i,j in zip(am,bm):
  new_id=mp[j];framed={}
  for q in (101,102,103):
   ar,br=d.record(i,q),d.record(j,q);assert ar is not None and br is not None and ar.class_id==br.class_id
   a,b=ar.payload,br.payload;old_records[(i,q)]=a;old_records[(j,q)]=b
   if not b:
    donor=img.records_of(j)[q].data;framed[q]=struct.pack('<q',new_id)+donor[8:];expected[(new_id,q)]=b;continue
   if q==101 and j==B:
    decoded=d.decode(j,q);assert decoded.clean and enc.encode_object(br.class_id,decoded.value)==b
    obj=copy.deepcopy(decoded.value);obj['m_pBBox']['value']['m_minmax']=shift_bbox(obj['m_pBBox']['value']['m_minmax'],delta);new=enc.encode_object(br.class_id,obj);coords+=4
   else:
    new,hits=shift_points(a,b,observed,delta);coords+=len(hits)
   if len(a)==len(b):
    for old,newref in paired.items():
     for off in locations(b,newref):assert struct.unpack_from('<q',a,off)[0]==old,(j,q,off,newref)
   else:assert j==B and q==101
   edits=[]
   for k,v in mp.items():
    for off in locations(new,k):edits.append((off,v))
   edits.sort();assert all(x[0]+8<=y[0] for x,y in zip(edits,edits[1:]))
   buf=bytearray(new)
   for off,v in edits:struct.pack_into('<q',buf,off,v)
   new=bytes(buf);ref_count+=len(edits)
   assert not any(locations(new,k) for k in mp)
   if d.decode(j,q).clean:
    back=d.dec.decode_record(br.class_id,new);assert back.clean,(j,q,back.errors);decode_clean+=1
   else:opaque.append({'id':new_id,'sequence':q,'class':d.class_of(j)})
   framed[q]=frame(q,new_id,br.class_id,new);expected[(new_id,q)]=new
  row=img.elemtable_row(j);owner=mp.get(row['owner_id'],row['owner_id']);assert owner==-1 or owner in mp.values()
  img.add_elemtable_row(elem_id=new_id,creation_ep=img.max_episode,modified_ep=img.max_episode,user_modified_ep=img.max_episode,owner_id=owner,partition_id=row['partition_id'])
  img.insert_records(framed,{q:choose_position(img.runs[q],new_id,'append')[0] for q in framed})
 latest=img.latest_payload;needle=struct.pack('<Iqq',2,A,B);assert latest.count(needle)==1
 for j in bm:
  assert len(locations(latest,j))==(1 if j==B else 0),(j,locations(latest,j))
 off=latest.index(needle);replacement=struct.pack('<Iqqq',3,A,B,mp[B]);updated=latest[:off]+replacement+latest[off+len(needle):]
 img._new_latest_payload=updated;img._latest_dirty=True
 img.emit(str(out));dd=Document.from_file(str(out));check=EditImage(str(out));assert dd.ids_of_class('Floor')==[A,B,mp[B]]
 for (j,q),b in expected.items():assert dd.record(j,q).payload==b,(j,q)
 for (j,q),b in old_records.items():assert dd.record(j,q).payload==b,(j,q)
 for j,k in mp.items():
  row=img.elemtable_row(j);assert check.elemtable_row(k)['owner_id']==mp.get(row['owner_id'],row['owner_id']);assert dd.class_of(j)==dd.class_of(k)
 assert check.watermark>=max(mp.values());assert check.latest_payload==updated
 assert near(dd.value(mp[B],103)['m_bBox'],shift_bbox(bb,delta));assert near(dd.value(mp[B],101)['m_pBBox']['value']['m_minmax'],shift_bbox(bb,delta));assert all(near(shift_bbox(x,delta),y) for x,y in zip(bl,lines(dd,mp[bsk])))
 assert dd.value(mp[B],102)['m_assocLevelId']==d.value(B,102)['m_assocLevelId'] and dd.value(mp[B],102)['m_floorAttributesId']==d.value(B,102)['m_floorAttributesId']
 report={'status':'EXPERIMENTAL_NATIVE_FLOOR_CLONE','seed':src.name,'sourceFloorIds':[A,B],'newFloorId':mp[B],'nativeFloorRecordsBefore':2,'nativeFloorRecordsAfter':3,'newAssemblyElements':len(mp),'newRecordsReadBack':len(expected),'sourceRecordsUnchanged':len(old_records),'fullyDecodedNonemptyNewRecords':decode_clean,'partiallyDecodedRecords':opaque,'idReferencesRemapped':ref_count,'coordinateValuesChanged':coords,'ownershipRowsVerified':len(mp),'newSketchCurvesVerified':8,'newBoundsFt':dd.value(mp[B],103)['m_bBox'],'globalListOffset':off,'globalListEntryCountBefore':2,'globalListEntryCountAfter':3,'globalRegistryFullyDecoded':False,'globalRegistrySemanticValidation':False,'revitValidated':False,'scope':'Same donor profile, type, level and openings. Experimental raw-list extension based on exact seed. No general floor creation, no guarantee of Revit acceptance.'}
 Path(str(out)+'.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
