const { chromium } = require('playwright-core');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const root = path.resolve(__dirname, '../third_party/webDOOM/public');
  const server = spawn('python3', ['-m','http.server','8125','--bind','127.0.0.1'], {cwd:root,stdio:'ignore'});
  await new Promise(r=>setTimeout(r,700));
  const browser = await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport:{width:1280,height:720}});
  await page.goto('http://127.0.0.1:8125/index.html');
  await page.locator('.doom.one').click();
  await page.waitForTimeout(8000);
  console.log(await page.evaluate(()=>{
    const out={};
    for (const f of ['/doom1.wad','/prboom.wad','/sfx/dsposit3.wav','/doom1/music/intro.mp3']) {
      try { out[f]=FS.readFile(f).length; } catch(e) { out[f]='ERR '+e; }
    }
    out.preloaded = Object.keys(Module.preloadedAudios||{}).length;
    return out;
  }));
  await browser.close(); server.kill();
})();
