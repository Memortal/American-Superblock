import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
test('actual Superblock spatial workspace generates auditable floor partitions',{timeout:300000},async()=>{
  const app=express();app.use(express.static(fileURLToPath(new URL('../app/public/',import.meta.url))));
  const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  let browser;
  try{
    browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const origin='http://127.0.0.1:'+server.address().port;
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')||/^(data|blob):/.test(route.request().url())?route.continue():route.abort());
    await page.goto(origin+'/superblock.html',{waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(()=>!!document.querySelector('#openSpatialKernel')&&!!window.memoBimRegistry,{},{timeout:180000});
    await page.evaluate(()=>document.querySelector('#openSpatialKernel').click());
    const d=page.locator('dialog[aria-label="MEMO Spatial Kernel"]');
    await d.waitFor({state:'visible',timeout:30000});
    async function audit(){
      await page.waitForFunction(()=>{const d=document.querySelector('dialog[aria-label="MEMO Spatial Kernel"]');return d&&/Geometric area check|Partition unavailable/.test(d.querySelector('[data-status]').textContent);},{},{timeout:90000});
      const status=await d.locator('[data-status]').textContent();
      assert.match(status,/Geometric area check passed/,status);
      const a=JSON.parse(await d.locator('[data-audit]').textContent());
      assert.ok(a.validation.carrierSf>0);assert.ok(a.validation.topologyPass);
      assert.ok(await d.locator('[data-plan] svg path[data-face]').count()>0);
      console.log(JSON.stringify({status,validation:a.validation,sourceGapSf:a.sourceGapSf,sourceConflictSf:a.sourceConflictSf}));
      return a;
    }
    await audit();
    const levels=await d.locator('[data-level] option').count();assert.ok(levels>=5);
    await d.locator('[data-level]').selectOption('4');await d.locator('[data-build]').click();await audit();
  }finally{try{await browser?.close();}finally{await new Promise(ok=>server.close(ok));}}
});
