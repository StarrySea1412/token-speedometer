'use strict';
const assert=require('node:assert/strict'), fs=require('node:fs/promises'), http=require('node:http'), path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const EXE=process.env.CHROME_EXE || path.join(process.env.LOCALAPPDATA,'ms-playwright','chromium-1248','chrome-win64','chrome.exe');
const root=path.resolve(__dirname,'..');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.gif':'image/gif','.svg':'image/svg+xml','.json':'application/json'};
(async()=>{
  const server=http.createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;const f=path.resolve(root,'.'+(p==='/'?'/index.html':p));if(!f.startsWith(root+path.sep))throw Error('Invalid path');res.setHeader('Content-Type',mime[path.extname(f)]||'text/plain');res.end(await fs.readFile(f));}catch{res.writeHead(404);res.end();}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  let browser; try {
    browser=await chromium.launch({headless:true,executablePath:EXE});
    for(const width of [1440,390]) {
      const page=await browser.newPage({viewport:{width,height:900}});
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());});
      const {port}=server.address();
      const address=process.env.ARTICLE_URL||`http://127.0.0.1:${port}/`;
      assert.equal((await page.goto(address,{waitUntil:'domcontentloaded'})).status(),200);
      assert.match(await page.title(),/VOL\.23/);
      assert.equal(await page.locator('.chapter').count(),7);
      assert.equal(await page.locator('.demo').count(),9);
      // 互动 01：默认渲染 + 切英文
      assert.match(await page.locator('#d1-readout').textContent(),/usage 实测 56 tok/);
      await page.locator('#d1-chips .chip[data-kind="en"]').click();
      assert.match(await page.locator('#d1-readout').textContent(),/372 tok/);
      await page.locator('#d1-chips .chip[data-kind="mix"]').click();
      assert.match(await page.locator('#d1-readout').textContent(),/估 \d+ tok/);
      // 互动 02：重放到账单块
      await page.locator('#d2-reset').click();
      await page.locator('#d2-speed').selectOption('1');
      await page.locator('#d2-run').click();
      await page.waitForFunction(()=>document.getElementById('d2-readout').textContent.includes('第 762 个事件')===false&&document.getElementById('d2-readout').textContent.includes('766')&&document.getElementById('d2-log').textContent.includes('choices'),null,{timeout:30000});
      await page.locator('#d2-reset').click();
      // 互动 03：两条时间线
      await page.locator('#d3-speed').fill('30');
      await page.locator('#d3-run').click();
      await page.waitForFunction(()=>document.getElementById('d3-readout').textContent.includes('终局读数'),null,{timeout:30000});
      assert.match(await page.locator('#d3-readout').textContent(),/生成 \d+\.\d+ t\/s/);
      assert.match(await page.locator('#d3-readout').textContent(),/聚合 \d+\.\d+ t\/s/);
      await page.locator('#d3-tl .chip[data-tl="bigctx1"]').click();
      await page.locator('#d3-run').click();
      await page.waitForFunction(()=>document.getElementById('d3-readout').textContent.includes('终局读数'),null,{timeout:30000});
      await page.locator('#d3-tl .chip[data-tl="count1"]').click();
      // 互动 04-06：算术小样
      assert.equal(await page.locator('#d4 .kv-cell').count(),4);
      await page.locator('#d4-model .chip:nth-child(3)').click();
      await page.locator('#d4-ctx').evaluate(n=>{n.value=7;n.dispatchEvent(new Event('input'))});
      assert.match(await page.locator('#d4-grid').textContent(),/128,000 tok/);
      assert.match(await page.locator('#d5-readout').textContent(),/单流解码上限/);
      await page.locator('#d5-hw .chip[data-bw="3350"]').click();
      assert.match(await page.locator('#d5-readout').textContent(),/单流解码上限 23\.9 t\/s/);
      assert.match(await page.locator('#d6-readout').textContent(),/加速上界/);
      await page.locator('#d6-preset .chip').first().click();
      assert.match(await page.locator('#d6-readout').textContent(),/×1\.8/);
      // 互动 07：排队模拟
      await page.locator('#d7-run').click();
      await page.waitForFunction(()=>document.getElementById('d7-readout').textContent.includes('总完工'),null,{timeout:30000});
      assert.match(await page.locator('#d7-readout').textContent(),/静态：总完工/);
      assert.match(await page.locator('#d7-readout').textContent(),/连续：总完工/);
      // 互动 08：账本
      assert.match(await page.locator('#d8-readout').textContent(),/有效速度/);
      await page.locator('#d8-v').evaluate(n=>{n.value=0;n.dispatchEvent(new Event('input'))});
      assert.match(await page.locator('#d8-readout').textContent(),/有效速度 0\.0 t\/s/);
      await page.locator('#d8-preset .chip').nth(1).click();
      assert.match(await page.locator('#d8-readout').textContent(),/思考占生成 100%/);
      // 互动 09：假流检测
      assert.match(await page.locator('#d9-readout').textContent(),/真流特征/);
      await page.locator('#d9-src .chip[data-src="fake"]').click();
      assert.match(await page.locator('#d9-readout').textContent(),/假流特征/);
      await page.locator('#d9-src .chip[data-src="mixed"]').click();
      assert.match(await page.locator('#d9-readout').textContent(),/可疑缓冲/);
      // 媒体与溢出与报错
      const imageResults=await page.locator('img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{img.loading='eager';try{await img.decode();return img.naturalWidth>0;}catch{return false;}})));
      assert.deepEqual(imageResults,Array(5).fill(true));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
      assert.deepEqual(errors,[]);
      if(!process.env.ARTICLE_URL){
        const target=path.join(root,'shots');
        await fs.mkdir(target,{recursive:true});
        await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
        await page.screenshot({path:path.join(target,`hero-${width}.png`)});
        for(const i of [1,3,7]) await page.locator(`#d${i}`).screenshot({path:path.join(target,`interaction-${i}-${width}.png`)});
      }
      console.log(`${width}px: 7 chapters, 9 demos replayed, arithmetic demos asserted, 5 media, no overflow, no JS errors`);
      await page.close();
    }
  } finally {if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
