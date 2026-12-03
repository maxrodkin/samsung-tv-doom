const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
(async () => {
  const out = path.resolve(__dirname, '../build/test-artifacts');
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,
    args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  const logs=[]; page.on('console',m=>logs.push('['+m.type()+'] '+m.text())); page.on('pageerror',e=>logs.push('[pageerror] '+e.message));
  const bad=[]; page.on('response',r=>{ if(r.status()>=400) bad.push(r.status()+' '+r.url()); });
  const reqs=[]; page.on('request',r=>reqs.push(r.url()));
  const url = 'file://' + path.resolve(__dirname,'../app/index.html');
  await page.goto(url, {waitUntil:'load',timeout:30000});
  try { await page.waitForFunction(()=>window.__MAXDOOM_APP__ && window.__MAXDOOM_APP__.ready, {timeout:60000}); console.log('READY'); }
  catch(e){ console.log('NOT READY', await page.evaluate(()=>window.__MAXDOOM_APP__)); }
  await page.waitForTimeout(4000);
  await page.screenshot({path:path.join(out,'file-title.png')});
  console.log('canvas', await page.evaluate(()=>{const c=document.querySelector('canvas');return {w:c.width,h:c.height,cw:c.clientWidth,ch:c.clientHeight}}));
  console.log('external reqs', reqs.filter(u=>!u.startsWith('file://')&&!u.startsWith('data:')));
  console.log('bad', bad);
  console.log(logs.slice(-25).join('\n'));
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
