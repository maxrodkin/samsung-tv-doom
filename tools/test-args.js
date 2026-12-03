const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const root = path.resolve(__dirname, '../third_party/webDOOM/public');
  const server = spawn('python3', ['-m','http.server','8126','--bind','127.0.0.1'], {cwd:root,stdio:'ignore'});
  await new Promise(r=>setTimeout(r,700));
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  const logs=[]; page.on('console',m=>logs.push(m.text())); page.on('pageerror',e=>logs.push('ERR '+e.message));
  await page.goto('http://127.0.0.1:8126/index.html');
  await page.evaluate(()=>{ window.Module.arguments = ['-width','960','-height','720']; });
  await page.locator('.doom.one').click();
  await page.waitForTimeout(6000);
  console.log(await page.evaluate(()=>{const c=document.querySelector('canvas');return {w:c.width,h:c.height}}));
  console.log(logs.filter(l=>/I_InitGraphics|I_UpdateVideoMode|I_SetRes|640x480|960x720/.test(l)).join('\n'));
  await browser.close(); server.kill();
})();
