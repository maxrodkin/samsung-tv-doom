const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const root = path.resolve(__dirname, '../third_party/webDOOM/public');
  const server = spawn('python3', ['-m','http.server','8124','--bind','127.0.0.1'], {cwd:root,stdio:'ignore'});
  await new Promise(r=>setTimeout(r,700));
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  const logs=[]; page.on('console',m=>logs.push('[console] '+m.text())); page.on('pageerror',e=>logs.push('[pageerror] '+e.message));
  await page.goto('http://127.0.0.1:8124/index.html');
  await page.evaluate(()=>{ window.Module.preRun = [function(){ try{FS.createPath('/', 'sfx', true, true); console.log('created /sfx');}catch(e){console.log('mkdir fail '+e);} }]; });
  await page.locator('.doom.one').click();
  await page.waitForTimeout(9000);
  console.log(logs.filter(l=>/sfx|music|created|audio|error|Cannot/i.test(l)).slice(-30).join('\n'));
  await browser.close(); server.kill();
})();
