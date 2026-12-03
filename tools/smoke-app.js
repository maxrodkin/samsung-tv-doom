const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const root = path.resolve(__dirname, '../app');
  const port = 8130;
  const server = spawn('python3', ['-m','http.server',String(port),'--bind','127.0.0.1'], {cwd:root,stdio:'ignore'});
  await new Promise(r=>setTimeout(r,800));
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,
    args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  const logs=[]; page.on('console',m=>logs.push('['+m.type()+'] '+m.text())); page.on('pageerror',e=>logs.push('[pageerror] '+e.message));
  page.on('requestfailed',r=>logs.push('[requestfailed] '+r.url()+' '+r.failure()?.errorText));
  const requests=[]; page.on('request',r=>requests.push(r.url()));
  await page.goto(`http://127.0.0.1:${port}/index.html`, {waitUntil:'load',timeout:30000});
  try {
    await page.waitForFunction(()=>window.__MAXDOOM_APP__ && window.__MAXDOOM_APP__.ready, {timeout:60000});
    console.log('READY');
  } catch(e) { console.log('NOT READY', await page.evaluate(()=>window.__MAXDOOM_APP__)); }
  await page.waitForTimeout(4000);
  await page.screenshot({path: path.resolve(__dirname,'smoke-app.png')});
  console.log('canvas', await page.evaluate(()=>{const c=document.querySelector('canvas');return {w:c.width,h:c.height,cw:c.clientWidth,ch:c.clientHeight}}));
  console.log('requests', requests.length, requests.filter(u=>!u.includes('127.0.0.1')).length, 'external');
  console.log(logs.slice(-50).join('\n'));
  await browser.close(); server.kill();
})().catch(e=>{console.error(e);process.exit(1)});
