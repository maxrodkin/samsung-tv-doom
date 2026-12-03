const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const root = path.resolve(__dirname, '../app');
  const port = 8132;
  const server = spawn('python3', ['-m','http.server',String(port),'--bind','127.0.0.1'], {cwd:root,stdio:'ignore'});
  await new Promise(r=>setTimeout(r,700));
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,
    args:['--no-sandbox','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  await page.addInitScript(() => {
    window.__registeredKeys = [];
    window.__exitCalls = 0;
    window.tizen = {
      tvinputdevice: {
        registerKey: function(name) { window.__registeredKeys.push(name); },
        registerKeyBatch: function(names) { window.__registeredKeys = window.__registeredKeys.concat(names); }
      },
      application: {
        getCurrentApplication: function() { return { exit: function() { window.__exitCalls += 1; } }; }
      }
    };
  });
  const logs=[]; page.on('console',m=>logs.push(m.text())); page.on('pageerror',e=>logs.push('PAGEERROR '+e.message));
  await page.goto(`http://127.0.0.1:${port}/index.html`, {waitUntil:'load'});
  await page.waitForFunction(()=>window.__MAXDOOM_APP__ && window.__MAXDOOM_APP__.ready, {timeout:60000});
  await page.waitForTimeout(2000);
  const registered = await page.evaluate(()=>window.__registeredKeys);
  console.log('registered count', registered.length);
  console.log('registered', registered.join(','));
  // Info opens help
  await page.evaluate(()=>{
    function ev(type,code,key){ const e=new KeyboardEvent(type,{bubbles:true,cancelable:true,key:key}); Object.defineProperty(e,'keyCode',{get:()=>code}); Object.defineProperty(e,'which',{get:()=>code}); document.dispatchEvent(e); }
    ev('keydown',457,'Info'); ev('keyup',457,'Info');
  });
  await page.waitForTimeout(300);
  console.log('help visible', await page.evaluate(()=>document.getElementById('help').classList.contains('visible')));
  // Back closes help, must not pause
  await page.evaluate(()=>{
    function ev(type,code,key){ const e=new KeyboardEvent(type,{bubbles:true,cancelable:true,key:key}); Object.defineProperty(e,'keyCode',{get:()=>code}); Object.defineProperty(e,'which',{get:()=>code}); document.dispatchEvent(e); }
    ev('keydown',10009,'Back'); ev('keyup',10009,'Back');
  });
  await page.waitForTimeout(300);
  console.log('help after back', await page.evaluate(()=>document.getElementById('help').classList.contains('visible')));
  // Info again then screenshot
  await page.evaluate(()=>{
    function ev(type,code,key){ const e=new KeyboardEvent(type,{bubbles:true,cancelable:true,key:key}); Object.defineProperty(e,'keyCode',{get:()=>code}); Object.defineProperty(e,'which',{get:()=>code}); document.dispatchEvent(e); }
    ev('keydown',457,'Info'); ev('keyup',457,'Info');
  });
  await page.waitForTimeout(300);
  await page.screenshot({path:path.resolve(__dirname,'../build/test-artifacts/help.png')});
  console.log('exit calls', await page.evaluate(()=>window.__exitCalls));
  console.log('errors', logs.filter(l=>l.startsWith('PAGEERROR')));
  await browser.close(); server.kill();
})().catch(e=>{console.error(e);process.exit(1)});
