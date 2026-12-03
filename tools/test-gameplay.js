const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
(async () => {
  const root = path.resolve(__dirname, '../app');
  const out = path.resolve(__dirname, '../build/test-artifacts');
  fs.mkdirSync(out, { recursive: true });
  const port = 8131;
  const server = spawn('python3', ['-m','http.server',String(port),'--bind','127.0.0.1'], {cwd:root,stdio:'ignore'});
  await new Promise(r=>setTimeout(r,800));
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,
    args:['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  const logs=[]; page.on('console',m=>logs.push(m.text())); page.on('pageerror',e=>logs.push('PAGEERROR '+e.message));
  const bad=[]; page.on('response',r=>{ if(r.status()>=400) bad.push(r.status()+' '+r.url()); });
  await page.goto(`http://127.0.0.1:${port}/index.html`, {waitUntil:'load',timeout:30000});
  await page.waitForFunction(()=>window.__MAXDOOM_APP__ && window.__MAXDOOM_APP__.ready, {timeout:60000});
  await page.waitForTimeout(5000);
  await page.screenshot({path:path.join(out,'01-title.png')});
  console.log('after title, last log:', logs.slice(-5).join(' | '));
  await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
  await page.screenshot({path:path.join(out,'02-menu.png')});
  await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
  await page.screenshot({path:path.join(out,'03-skill.png')});
  await page.keyboard.press('Enter'); await page.waitForTimeout(3000);
  await page.screenshot({path:path.join(out,'04-level.png')});
  console.log('P_SetupLevel?', logs.some(l=>/P_SetupLevel|G_DoLoadLevel|P_Init/i.test(l)));
  console.log('last logs:', logs.slice(-30).join('\n'));
  // movement
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1200); await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(300);
  await page.screenshot({path:path.join(out,'05-moved.png')});
  // remote red fire via synthetic TV key
  await page.evaluate(()=>{
    function ev(type,code,key){ const e=new KeyboardEvent(type,{bubbles:true,cancelable:true,key:key}); Object.defineProperty(e,'keyCode',{get:()=>code}); Object.defineProperty(e,'which',{get:()=>code}); document.dispatchEvent(e); }
    ev('keydown',403,'Red'); setTimeout(()=>ev('keyup',403,'Red'),300);
  });
  await page.waitForTimeout(500);
  await page.screenshot({path:path.join(out,'06-fired.png')});
  console.log('remote last', await page.evaluate(()=>window.MaxDoomRemote && window.MaxDoomRemote.last));
  // blue automap
  await page.evaluate(()=>{
    function ev(type,code,key){ const e=new KeyboardEvent(type,{bubbles:true,cancelable:true,key:key}); Object.defineProperty(e,'keyCode',{get:()=>code}); Object.defineProperty(e,'which',{get:()=>code}); document.dispatchEvent(e); }
    ev('keydown',406,'Blue'); ev('keyup',406,'Blue');
  });
  await page.waitForTimeout(800);
  await page.screenshot({path:path.join(out,'07-map.png')});
  // back
  await page.evaluate(()=>{
    function ev(type,code,key){ const e=new KeyboardEvent(type,{bubbles:true,cancelable:true,key:key}); Object.defineProperty(e,'keyCode',{get:()=>code}); Object.defineProperty(e,'which',{get:()=>code}); document.dispatchEvent(e); }
    ev('keydown',10009,'Back'); ev('keyup',10009,'Back');
  });
  await page.waitForTimeout(800);
  await page.screenshot({path:path.join(out,'08-back.png')});
  console.log('bad responses', bad);
  console.log('page errors', logs.filter(l=>l.startsWith('PAGEERROR')));
  await browser.close(); server.kill();
})().catch(e=>{console.error(e);process.exit(1)});
