"""MEMO native floor placement pilot. Same-topology donor translation only.
Requires the exact user-supplied Project17.rvt; does not create new floors.
Run: python memo-native-floor-test.py TEKTON_ROOT SEED OUTPUT [X Y]
"""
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
from rvt.regadd import EditImage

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

with ExitStack() as st:
 enter_own_release(st,str(src));install_schema(str(src));d=Document.from_file(str(src));img=EditImage(str(src));enc=ObjectEncoder(decoder=d.dec)
 A,B=d.ids_of_class('Floor');am,ask=members(d,A);bm,bsk=members(d,B)
 assert len(am)==len(bm)==11
 assert [d.class_of(i) for i in am]==[d.class_of(i) for i in bm]
 ab=d.value(A,103)['m_bBox'];bb=d.value(B,103)['m_bBox'];observed=[bb[0][k]-ab[0][k] for k in range(2)];delta=[target[k]-bb[0][k] for k in range(2)]
 assert near(shift_bbox(ab,observed),bb)
 al,bl=lines(d,ask),lines(d,bsk);assert len(al)==len(bl)==8 and all(near(shift_bbox(x,observed),y) for x,y in zip(al,bl))
 expected={};report=[];original={};total=0
 for i,j in zip(am,bm):
  for q in [101,102,103]:
   ar,br=d.record(i,q),d.record(j,q);assert ar is not None and br is not None and ar.class_id==br.class_id
   original[(i,q)]=ar.payload
   a,b=ar.payload,br.payload
   if q==101 and d.class_of(j)=='Floor':
    decoded=d.decode(j,q);assert decoded.clean and enc.encode_object(br.class_id,decoded.value)==b
    obj=copy.deepcopy(decoded.value);old=obj['m_pBBox']['value']['m_minmax'];obj['m_pBBox']['value']['m_minmax']=shift_bbox(old,delta);new=enc.encode_object(br.class_id,obj);hits=[None]*4
   else:new,hits=shift_points(a,b,observed,delta)
   if new==b:continue
   if d.decode(j,q).clean:assert d.dec.decode_record(br.class_id,new).clean,(j,q)
   img.replace_record(q,j,frame(q,j,br.class_id,new));expected[(j,q)]=new;total+=len(hits)
   report.append({'id':j,'class':d.class_of(j),'seq':q,'coordinateValuesChanged':len(hits),'originalFullyDecoded':d.decode(j,q).clean})
 img.emit(str(out));dd=Document.from_file(str(out))
 for (j,q),b in expected.items():assert dd.record(j,q).payload==b,(j,q)
 for (j,q),b in original.items():assert dd.record(j,q).payload==b,(j,q)
 assert dd.ids_of_class('Floor')==[A,B]
 assert near(dd.value(B,103)['m_bBox'],shift_bbox(bb,delta));assert near(dd.value(B,101)['m_pBBox']['value']['m_minmax'],shift_bbox(bb,delta));assert near(dd.value(A,103)['m_bBox'],ab)
 assert all(near(shift_bbox(x,delta),y) for x,y in zip(bl,lines(dd,bsk)))
 assert dd.value(B,102)['m_assocLevelId']==d.value(B,102)['m_assocLevelId'] and dd.value(B,102)['m_floorAttributesId']==d.value(B,102)['m_floorAttributesId']
 r={'status':'EXPERIMENTAL_DIFFERENTIAL_FLOOR_TRANSLATION','input_sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'controlFloorId':A,'translatedFloorId':B,'members':bm,'observedDeltaFt':observed,'appliedTranslationFt':delta,'originalBoundsFt':bb,'newBoundsFt':dd.value(B,103)['m_bBox'],'coordinateValuesChanged':total,'changedRecordsVerified':len(expected),'controlRecordsUnchanged':len(original),'sketchLinesVerified':8,'recordDetails':report,'nativeFloorsInFile':2,'newFloorsCreated':0,'sampleContentRetained':True,'revitValidated':False,'limitations':'Two congruent source assemblies; same level, same type, unchanged topology. No opening or arbitrary profile construction. Parametric records are not fully decoded, so edits after opening must be checked in Revit.'}
 Path(str(out)+'.json').write_text(json.dumps(r,indent=2));print(json.dumps({k:v for k,v in r.items() if k!='recordDetails'},indent=2))
