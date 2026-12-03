const { chromium } = require('playwright-core');
const path = require('path');
(async () => {
  const browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true,
    args: process.env.ALLOW_FILE ? ['--no-sandbox','--enable-unsafe-swiftshader','--allow-file-access-from-files'] : ['--no-sandbox','--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const logs=[]; page.on('console',m=>logs.push('[console] '+m.text())); page.on('pageerror',e=>logs.push('[pageerror] '+e.message));
  const url = 'file://' + path.resolve(__dirname,'../third_party/webDOOM/public/index.html');
  await page.goto(url);
  await page.locator('.doom.one').click();
  await page.waitForTimeout(8000);
  console.log('logs:', logs.slice(0,25).join('\n'));
  console.log('canvas:', await page.evaluate(()=>{const c=document.querySelector('canvas');return c?{w:c.width,h:c.height}:null}));
  await browser.close();
})();
