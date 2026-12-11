"""MEMO v2.1 browser authoring bridge; trusted user-supplied archives only."""
from pathlib import Path, PurePosixPath
from contextlib import redirect_stdout, redirect_stderr, contextmanager, ExitStack
import hashlib, importlib, io, json, os, runpy, shutil, subprocess, sys, zipfile
SEED_SHA='7e7ea827c72c7ae18648d54a402c39d761d9948dd6a51ce590144b4944bf4c26'

def extract_sources(archive,target,kind):
    target=Path(target).resolve();target.mkdir(parents=True,exist_ok=True)
    with zipfile.ZipFile(archive) as z:
        names=[i for i in z.infolist() if not i.is_dir()]
        marker='src/rvt/mutate.py' if kind=='tekton' else 'export_block.py'
        roots=[i.filename[:-len(marker)] for i in names if i.filename.endswith(marker)]
        if roots:
            depth=min(len(PurePosixPath(r).parts) for r in roots)
            roots=[r for r in roots if len(PurePosixPath(r).parts)==depth]
        if len(roots)!=1:raise ValueError(f'{kind}: expected one top-level {marker}, found {len(roots)}')
        root=roots[0];total=0;count=0
        for item in names:
            if not item.filename.startswith(root):continue
            rel=item.filename[len(root):];p=PurePosixPath(rel)
            if p.is_absolute() or '..' in p.parts or '\\' in rel or not rel:raise ValueError('Unsafe archive path')
            keep=rel.startswith(('src/rvt/','plugin/skills/_shared/_vendor/','plugin/assets/genesis/')) if kind=='tekton' else rel.endswith('.py') and not rel.startswith(('tests/','__pycache__/'))
            if not keep or '/__pycache__/' in rel:continue
            total+=item.file_size;count+=1
            if total>128*1024*1024 or count>20000:raise ValueError('Archive runtime exceeds extraction limit')
            dest=target.joinpath(*p.parts);dest.parent.mkdir(parents=True,exist_ok=True)
            with z.open(item) as src,dest.open('wb') as dst:shutil.copyfileobj(src,dst)
        if not (target/marker).is_file():raise ValueError('Missing runtime source')
    return target

@contextmanager
def in_process_stages(engine_dir):
    engine_dir=Path(engine_dir).resolve();original=subprocess.run
    def run(args,**kwargs):
        if not isinstance(args,(list,tuple)) or len(args)<2 or str(args[0])!=sys.executable:raise RuntimeError('Unsupported browser command')
        path=Path(args[1]).resolve()
        if path.parent!=engine_dir or path.name not in {'build_core.py','walls.py'} or not path.is_file():raise RuntimeError('Unsupported browser stage: '+path.name)
        if kwargs.get('shell') or kwargs.get('env') or kwargs.get('input') is not None:raise RuntimeError('Unsupported subprocess options')
        oldargv=sys.argv[:];oldpath=sys.path[:];oldcwd=os.getcwd();out=io.StringIO();err=io.StringIO();rc=0
        try:
            sys.argv=[str(path),*map(str,args[2:])];sys.path.insert(0,str(path.parent))
            if kwargs.get('cwd'):os.chdir(kwargs['cwd'])
            with redirect_stdout(out),redirect_stderr(err):
                try:runpy.run_path(str(path),run_name='__main__')
                except SystemExit as e:rc=0 if e.code is None else e.code if isinstance(e.code,int) else 1
                except Exception:
                    import traceback;traceback.print_exc();rc=1
        finally:
            sys.argv=oldargv;sys.path[:]=oldpath;os.chdir(oldcwd)
        text=kwargs.get('text') or kwargs.get('universal_newlines') or kwargs.get('encoding')
        stdout,stderr=out.getvalue(),err.getvalue()
        if not text:stdout,stderr=stdout.encode(),stderr.encode()
        cp=subprocess.CompletedProcess(args,rc,stdout,stderr)
        if kwargs.get('check'):cp.check_returncode()
        return cp
    subprocess.run=run
    try:yield
    finally:subprocess.run=original

def inspect_seed(tekton,seed):
    tekton=Path(tekton).resolve();seed=Path(seed).resolve()
    if hashlib.sha256(seed.read_bytes()).hexdigest()!=SEED_SHA:raise ValueError('Select original StairSamples.rvt')
    os.environ['TEKTON_ROOT']=str(tekton)
    for p in (tekton/'src',tekton/'plugin/skills/_shared/_vendor'):
        if str(p) not in sys.path:sys.path.insert(0,str(p))
    from rvt.mutate import Document
    from rvt.frontdoor.standalone import install_schema
    from rvt.global_framing import enter_own_release
    with ExitStack() as st:
        enter_own_release(st,str(seed));install_schema(str(seed));d=Document.from_file(str(seed))
        names=('Level','StairsElement','StairsRun','StairsLanding','SWall','BasicWallType','Floor','FloorAttributes','RoofAttributes')
        counts={name:sum(d.class_of(i)==name and d.in_host_document(i) for i in d.et_by_id) for name in names}
    return {'seed_sha256':SEED_SHA,'counts':counts,'python':sys.version,'floor_constructor_status':'No native floor instance in this seed; floor types alone are insufficient.'}

def execute_export(engine,tekton,seed,job,output):
    engine=Path(engine).resolve();tekton=Path(tekton).resolve();seed=Path(seed).resolve();output=Path(output).resolve()
    if hashlib.sha256(seed.read_bytes()).hexdigest()!=SEED_SHA:raise ValueError('Select original StairSamples.rvt')
    os.environ['TEKTON_ROOT']=str(tekton)
    if str(engine) not in sys.path:sys.path.insert(0,str(engine))
    mod=importlib.import_module('export_block')
    if Path(mod.__file__).resolve()!=engine/'export_block.py':raise RuntimeError('Wrong authoring module loaded')
    req=json.loads(Path(job).read_text())
    with in_process_stages(engine):mod.export(req,tekton,seed,output)
    with zipfile.ZipFile(output) as z:
        if z.testzip() is not None:raise RuntimeError('Invalid output ZIP CRC')
        names=z.namelist();rvts=[n for n in names if n.lower().endswith('.rvt')]
        if len(rvts)!=1 or 'coverage_report.json' not in names:raise RuntimeError('Expected one RVT and coverage report')
        with z.open(rvts[0]) as f:
            if f.read(8)!=bytes.fromhex('d0cf11e0a1b11ae1'):raise RuntimeError('Output lacks RVT compound file signature')
        report=json.loads(z.read('coverage_report.json'))
        if report.get('scope')!=req.get('scope'):raise RuntimeError('Output scope mismatch')
        if report.get('engine_version')!='2.0' or report.get('native_axes')!='source XY, Z up':raise RuntimeError('Expected v2.0 report contract')
    return {'rvt':rvts[0],'report':report,'browser_bridge':'2.1 experimental'}

def probe_wall(tekton,seed,output):
    import copy,struct
    T=Path(tekton);sys.path[:0]=[str(T/'src'),str(T/'plugin/skills/_shared/_vendor')]
    from rvt.mutate import Document,record_stamp
    from rvt.objects import Record
    from rvt.encode import ObjectEncoder
    from rvt.regadd import EditImage,choose_position
    from rvt.global_framing import enter_own_release
    from rvt.frontdoor.standalone import swall_template,_wall_type_thickness,install_schema
    from rvt.render.brep import bake_planned_wall
    from rvt.genesis.settings import _appinfo_body
    src=str(seed);out=str(output)
    with ExitStack() as st:
        enter_own_release(st,src);install_schema(src);d=Document.from_file(src);img=EditImage(src);enc=ObjectEncoder(decoder=d.dec)
        wt=d.ids_of_class('BasicWallType')[0];thick,shell=_wall_type_thickness(d,wt);phase=max(d.ids_of_class('ProjectPhase'));level=30;template=-888888
        h,o=swall_template(d.dec.schema,elem_id=template,level_id=level,wall_type_id=wt,thickness_ft=thick,shell_ft=shell,phase_id=phase)
        for seq,cls,v in [(101,'ElementHeader',h),(102,'SWall',o)]:
            cid=enc.class_id_of(cls);body=enc.encode_object(cid,v);assert d.dec.decode_record(cid,body).clean
            d.idx[seq][template]=Record(elem_id=template,stamp=record_stamp(cid,body),class_id=cid,body_size=2+len(body),payload=body,seg_offset=-1,trailer_ok=True)
        d.last_issued_id=max(d.last_issued_id,img.watermark)
        el=d.add_wall(level,wt,[200.,200.],[215.,200.],height=12.,template_id=template,phase_id=phase)
        bake_planned_wall(d,el,wall_type_id=wt,height=12.);framed={};expected={}
        for seq,cls,v in [(101,'ElementHeader',el.header),(102,'SWall',el.obj),(103,'GElement',el.rep)]:
            cid=enc.class_id_of(cls);body=enc.encode_object(cid,v);assert d.dec.decode_record(cid,body).clean
            size=len(body)+2;header=struct.pack('<qI',el.elem_id,size) if seq==101 else struct.pack('<qII',el.elem_id,record_stamp(cid,body),size);framed[seq]=header+struct.pack('<H',cid)+body+struct.pack('<I',size);expected[seq]=body
        img.add_elemtable_row(elem_id=el.elem_id,creation_ep=img.max_episode,modified_ep=img.max_episode,user_modified_ep=img.max_episode)
        img.insert_records(framed,{s:choose_position(img.runs[s],el.elem_id,'append')[0] for s in framed})
        tree=copy.deepcopy(img.latest_tree);etd=_appinfo_body(tree,'ElementTrackingData');cat=-2000011;row=next((r for r in etd['m_elems'] if r['m_categoryId']==cat),None)
        if row is None:row={'m_categoryId':cat,'m_elemIdSet':[]};etd['m_elems'].append(row)
        row['m_elemIdSet'].append(el.elem_id);row['m_elemIdSet'].sort();img.set_latest_tree(tree);img.emit(out)
        dd=Document.from_file(out);assert dd.class_of(el.elem_id)=='SWall';assert all(dd.record(el.elem_id,s).payload==expected[s] for s in expected)
        bbox=dd.value(el.elem_id,103)['m_bBox'];assert all(bbox[1][i]>bbox[0][i] for i in range(3))
        return {'wall_id':el.elem_id,'bounds_ft':bbox,'records_verified':3,'synthetic_fixture':True,'revit_validated':False}
