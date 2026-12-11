/* MEMO v2.1 experimental WebAssembly authoring, no localhost. */
const runtime='https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
const progress=message=>postMessage({type:'progress',message});
self.onmessage=async ev=>{
 try{
  const m=ev.data;if(!['probe','export','floor-test','floor-clone'].includes(m.mode))throw Error('Invalid operation');
  if(!m.tekton||!m.seed||(m.mode==='export'&&(!m.engine||!m.job)))throw Error('Missing setup files');
  progress('Loading Python WebAssembly runtime from pinned CDN…');
  importScripts(runtime+'pyodide.js');
  const py=await loadPyodide({indexURL:runtime,stdout:t=>progress(t),stderr:t=>progress(t)});
  progress('Loading NumPy…');await py.loadPackage('numpy');
  py.FS.mkdir('/memo');
  py.FS.writeFile('/memo/tekton.zip',new Uint8Array(m.tekton));py.FS.writeFile('/memo/seed.rvt',new Uint8Array(m.seed));
  progress('Reading local Tekton archive…');
  const r=await fetch(new URL('memo-browser-bridge.py',self.location.href),{cache:'no-store'});if(!r.ok)throw Error('Authoring bridge HTTP '+r.status);
  py.FS.writeFile('/memo/browser_bridge.py',await r.text());
  await py.runPythonAsync("import sys,json\nsys.path.insert(0,'/memo')\nimport browser_bridge as b\nt=b.extract_sources('/memo/tekton.zip','/memo/tekton','tekton')\n");
  py.FS.unlink('/memo/tekton.zip');
  if(m.mode==='floor-test'||m.mode==='floor-clone'){
   progress(m.mode==='floor-clone'?'Cloning floor assembly with new element IDs…':'Testing native floor translation; preserving original floor topology…');
   const f=await fetch(new URL(m.mode==='floor-clone'?'memo-native-floor-clone.py':'memo-native-floor-test.py',self.location.href),{cache:'no-store'});if(!f.ok)throw Error('Floor writer HTTP '+f.status);
   py.FS.writeFile('/memo/floor_test.py',await f.text());
   const report=await py.runPythonAsync("import runpy\noldargv=sys.argv[:]\ntry:\n sys.argv=['/memo/floor_test.py',str(t),'/memo/seed.rvt','/memo/floor.rvt','200','200']\n runpy.run_path('/memo/floor_test.py',run_name='__main__')\nfinally:\n sys.argv=oldargv\nopen('/memo/floor.rvt.json').read()");
   const bytes=py.FS.readFile('/memo/floor.rvt');postMessage({type:m.mode,report:JSON.parse(report),bytes:bytes.buffer},[bytes.buffer]);return;
  }
  if(m.mode==='probe'){
   progress('Decoding RVT and writing a disposable native wall test…');
   const result=await py.runPythonAsync("r=b.inspect_seed(t,'/memo/seed.rvt')\nr['write_probe']=b.probe_wall(t,'/memo/seed.rvt','/memo/probe.rvt')\njson.dumps(r)");
   postMessage({type:'probe',report:JSON.parse(result)});return;
  }
  py.FS.writeFile('/memo/engine.zip',new Uint8Array(m.engine));py.FS.writeFile('/memo/job.json',m.job);
  progress('Running block authoring stages in one WebAssembly interpreter…');
  await py.runPythonAsync("e=b.extract_sources('/memo/engine.zip','/memo/engine','engine')\nb.execute_export(e,t,'/memo/seed.rvt','/memo/job.json','/memo/native.zip')\nNone");
  const bytes=py.FS.readFile('/memo/native.zip');postMessage({type:'export',bytes:bytes.buffer},[bytes.buffer]);
 }catch(e){postMessage({type:'error',message:String(e?.message||e).slice(-5000)});}
};
