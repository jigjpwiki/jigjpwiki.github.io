'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const root = path.resolve(__dirname, '../_site');
const now = new Date('2026-11-08T11:00:00Z');
const stamp = '2026-11-08T11:00:00Z';
const title = '<img src=x onerror="window.__injected=1"> Fixture';
const partners=Array.from({length:6},(_,i)=>({id:'tal-'+String(i+10).padStart(6,'0'),name:'参加者'+i,image:'/assets/thumbnail/placeholder.svg'}));
const fixture = [
  { name: '配信者', title, date: stamp, status: 'live', type: 'stream', url: 'https://www.youtube.com/watch?v=live', thumbnail: '/assets/thumbnail/placeholder.svg',collaborators:partners },
  { name: '動画', title: '通常動画', date: stamp, status: 'archive', type: 'video', url: 'https://www.youtube.com/watch?v=video', thumbnail: '/assets/thumbnail/placeholder.svg' }
];
(async () => {
  const server = http.createServer((req, res) => {
    let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let file = path.resolve(root, '.' + pathname);
    if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404).end('Not found'); return; }
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true, ignoreDefaultArgs: ['--hide-scrollbars'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  try {
    for (const [width, timezoneId] of [[1920, 'Asia/Tokyo'], [1440, 'Asia/Tokyo'], [1177, 'Asia/Tokyo'], [390, 'UTC'], [320, 'America/Los_Angeles']]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, timezoneId });
      let failTiktok = true, failYoutube = false, dataRequests = 0, revision = 0;
      const apiCalls = [], errors = [];
      await context.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'www.googleapis.com') { apiCalls.push(url.pathname); return route.fulfill({json:{items:[{id:'live',snippet:{liveBroadcastContent:'none'},liveStreamingDetails:{actualEndTime:stamp}}]}}); }
        if (url.pathname === '/data/youtube_client.json') return route.fulfill({json:{apiKey:'fixture'}});
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/data/tiktok.json') return route.fulfill({ status: failTiktok ? 503 : 200, json: [] });
        if (url.pathname === '/data/youtube.json') {
          dataRequests++;
          return route.fulfill({ status: failYoutube ? 503 : 200, json: fixture.map(x => ({ ...x, title: revision ? x.title + ' updated' : x.title })) });
        }
        if (url.pathname === '/data/twitch.json') return route.fulfill({ json: [{ name: 'Twitch', title: '録画', date: stamp, status: 'archive', url: 'https://www.twitch.tv/videos/123', thumbnail: '/assets/thumbnail/placeholder.svg' }] });
        if (url.pathname === '/data/last_updated.json') return route.fulfill({ json: { youtube: stamp, twitch: stamp } });
        return route.continue();
      });
      const page = await context.newPage();
      page.on('pageerror', e => errors.push(e.message));
      await page.clock.install({ time: now });
      await page.goto(base);
      await page.waitForSelector('.live-wrapper');
      assert.equal(await page.locator('#videolist').count(), 1);
      assert.equal(await page.locator('.day-block').count(), 9);
      assert.equal(await page.locator('.today-block .live-wrapper').count(), 3);
      assert.equal(await page.locator('.today-block .formatted-time').first().innerText(), '20:00');
      assert.equal(await page.locator('.live-block:has(a[href="https://www.youtube.com/watch?v=live"]) .live-title').innerText(), title);
      assert.equal(await page.evaluate(() => window.__injected), undefined);
      const stack=page.locator('.avatar-stack');
      assert.equal(await stack.count(),1);
      assert.equal(await stack.locator('.avatar-stack-item[data-talent-id]').count(),4);
      assert.equal(await stack.locator('.avatar-stack-more').innerText(),'+2');
      assert.equal(await stack.locator('a,button,[title]').count(),0);
      assert.match(await stack.getAttribute('aria-label'),/参加者5/);
      assert.match(await page.locator('.live-block:has(.avatar-stack) .stream-destination').getAttribute('aria-label'),/参加者5/);
      const stackLayout=await stack.evaluate(n=>{const s=n.getBoundingClientRect(),t=n.closest('.description').querySelector('.live-title').getBoundingClientRect(),d=n.closest('.description').getBoundingClientRect(),r=[...n.children].map(x=>x.getBoundingClientRect());return {above:s.bottom<=t.top+1,inside:s.left>=d.left-1&&s.right<=d.right+1,overlap:r[1].left<r[0].right};});
      assert(stackLayout.above&&stackLayout.inside&&stackLayout.overlap,'collaboration avatars overlap each other, not the title or card boundary');
      assert.deepEqual(await page.evaluate(people=>{const el=AvatarStack.create(people.slice(0,5));return [el.querySelectorAll('[data-talent-id]').length,el.querySelectorAll('.avatar-stack-more').length,AvatarStack.create([])===null]},partners),[5,0,true]);
      assert.equal(await page.locator('a[href="https://www.twitch.tv/videos/123"]').count(), 1);
      assert.equal(await page.locator('#data-message, #retry-data, .data-status').count(), 0);
      if (width >= 1177) await page.addStyleTag({ content: '.today-block { overflow-y: scroll; scrollbar-gutter: stable; }' });
      assert.equal(await page.locator('.live-wrapper:visible').count(), 2);
      // The same keyboard control works at every width.
      await page.locator('#show-videos-toggle').focus();
      await page.keyboard.press('Space');
      assert.equal(await page.locator('#show-videos-toggle').isChecked(), true);
      assert.equal(await page.locator('.live-wrapper:visible').count(), 3);
      const layout = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth,
        widths: [...document.querySelectorAll('.today-block .thumbnail-wrapper')].map(n => [n.getBoundingClientRect().width, n.closest('.live-wrapper').getBoundingClientRect().width]),
        bottom: document.querySelector('.today-block').getBoundingClientRect().bottom,
        footer: document.querySelector('footer').getBoundingClientRect().top,
        heading: (()=>{const r=document.querySelector('.today-block .date-heading').getBoundingClientRect();return {top:r.top,bottom:r.bottom};})(),
        arrows: [...document.querySelectorAll('.swipe-button')].map(n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom};}) }));
      assert.equal(layout.overflow, false);
      assert.ok(layout.widths.every(([thumbnail, card]) => thumbnail <= card));
      assert.ok(layout.bottom <= layout.footer + 1);
      for(const arrow of layout.arrows){
        const above=arrow.top-layout.heading.top,below=layout.heading.bottom-arrow.bottom;
        assert(above>=5&&below>=5&&Math.abs(above-below)<=1,'date buttons must be vertically centered with breathing room');
        assert(arrow.bottom-arrow.top>=43,'date button target is too small');
      }
      if (width >= 1177) {
        const positions = await page.locator('.today-block .live-wrapper:not([hidden])').evaluateAll(nodes => nodes.map(n => {
          const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width };
        }));
        const gutter = await page.locator('.today-block').evaluate(n => n.offsetWidth - n.clientWidth);
        assert.ok(gutter > 1, 'test must reserve classic scrollbar width');
        assert.ok(Math.abs(positions[0].y - positions[1].y) < 1, 'today has two cards in the same row with a scrollbar');
        assert.ok(positions[1].x >= positions[0].x + positions[0].width, 'columns do not overlap');
        assert.ok(positions[2].y > positions[0].y, 'third card starts the next row');
      }
      // Common navigation must not interfere with the existing Swiper controls.
      await page.locator('#next-button').click();
      await page.waitForFunction(() => document.querySelector('.videolist-container').swiper.activeIndex === 4);
      await page.locator('#prev-button').click();
      await page.waitForFunction(() => document.querySelector('.videolist-container').swiper.activeIndex === 3);
      await page.evaluate(() => {
        window.__renderCount = 0;
        new MutationObserver(() => window.__renderCount++).observe(document.getElementById('videolist'), { childList: true });
      });
      failTiktok = false;
      failYoutube = true;
      const before = dataRequests;
      await page.clock.fastForward(300001);
      await page.waitForFunction(() => window.__renderCount > 0);
      assert.ok(dataRequests > before);
      assert.equal(await page.locator('.live-wrapper').count(), 3);
      assert.equal(await page.locator('#data-message, #retry-data, .data-status').count(), 0);
      // Tab restoration retries silently and recovers the failed medium.
      failYoutube = false; revision++;
      await page.clock.fastForward(300001);
      await page.waitForFunction(() => [...document.querySelectorAll('.live-title')].some(n => n.textContent.endsWith('updated')));
      const beforeResume = dataRequests;
      const beforeRender = await page.evaluate(() => window.__renderCount);
      revision++;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await page.waitForFunction(count => window.__renderCount > count, beforeRender);
      assert.ok(dataRequests > beforeResume);
      await page.waitForFunction(() => !document.querySelector('a[href="https://www.youtube.com/watch?v=live"]').closest('.live-block').classList.contains('is-live'));
      assert.deepEqual(errors, []); assert.equal(apiCalls.length, 1);
      if (process.env.BROWSER_SCREENSHOT_DIR) {
        fs.mkdirSync(process.env.BROWSER_SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: path.join(process.env.BROWSER_SCREENSHOT_DIR, `site-${width}.png`) });
      }
      for (const url of ['/privacy-policy/', '/terms/']) {
        const response = await page.goto(base + url);
        assert.equal(response.status(), 200);
        assert.equal(await page.locator('h1').count(), 1);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      }
      await context.close();
      console.log(`Browser passed: ${width}px, ${timezoneId}, silent partial failure/recovery, refresh, two-column scrollbar layout, keyboard, safe text, legal pages`);
    }
    // Simulcasts: real account IDs from the public master, fixture feeds only.
    const master=JSON.parse(fs.readFileSync(path.join(root,'data/talents.json')));
    const person=master.talents.find(t=>!t.profileHidden&&t.profileImage?.url&&t.accounts?.some(a=>a.service==='youtube')&&t.accounts?.some(a=>a.service==='tiktok'));
    const yt=person.accounts.find(a=>a.service==='youtube').accountId;
    const tt=person.accounts.find(a=>a.service==='tiktok').accountId;
    const solo=master.talents.find(t=>t.id!==person.id&&!t.profileHidden&&t.accounts?.some(a=>a.service==='tiktok'));
    const soloTt=solo.accounts.find(a=>a.service==='tiktok').accountId;
    const yurl='https://www.youtube.com/watch?v=abcDEFG1234';
    const turl='https://www.tiktok.com/@'+tt+'/live';
    for(const width of [320,390,1440]){
      const context=await browser.newContext({viewport:{width,height:900},timezoneId:'Asia/Tokyo'});
      const page=await context.newPage();const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.clock.install({time:now});
      const y={name:person.displayName,talentId:person.id,youtubeid:yt,title:'YouTubeの配信タイトル',date:stamp,status:'archive',type:'stream',url:yurl,thumbnail:'/assets/thumbnail/placeholder.svg',collaborators:partners.slice(0,2)};
      const t={name:person.displayName,talentId:person.id,tiktokid:tt,title:'TikTokの配信タイトル',date:'2026-11-08T10:56:00Z',status:'live',type:'stream',timeBasis:'room_created',channelIcon:'/assets/thumbnail/placeholder.svg'};
      const soloRow={...t,name:solo.displayName,talentId:solo.id,tiktokid:soloTt,date:'2026-11-08T10:57:00Z'};
      await context.route('**/*',r=>{
        const u=new URL(r.request().url());
        if(u.origin!==base)return r.abort();
        if(u.pathname==='/data/youtube.json')return r.fulfill({json:[y,{...y,type:'video',status:'archive',title:'投稿動画',url:'https://www.youtube.com/watch?v=defDEFG1234'}]});
        if(u.pathname==='/data/tiktok.json')return r.fulfill({json:[t,soloRow]});
        if(u.pathname==='/data/twitch.json')return r.fulfill({json:[]});
        if(u.pathname==='/data/last_updated.json')return r.fulfill({json:{youtube:stamp,tiktok:stamp}});
        return r.continue();
      });
      await page.goto(base);
      const merged=page.locator('.today-block .live-wrapper[data-simulcast="true"]');
      await merged.waitFor();
      assert.equal(await merged.count(),1);
      assert.equal(await page.locator('.today-block .live-wrapper').count(),3);
      assert.equal(await merged.locator('.formatted-time').innerText(),'20:00');
      assert.equal(await merged.locator('.simulcast-link.service-youtube').count(),0);
      assert.equal(await merged.locator('.live-badge.youtube').count(),1);
      assert.equal(await merged.locator('.youtube-badge').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(255, 0, 0)');
      assert.equal(await merged.locator('.stream-collab-byline .simulcast-link.service-tiktok').count(),1);
      assert.equal(await merged.locator('.simulcast-link.service-tiktok').getAttribute('href'),turl);
      assert.equal(await merged.locator('.face-icon img').getAttribute('src'),base+'/assets/thumbnail/placeholder.svg');
      assert.equal(await merged.locator('.stream-destination').getAttribute('href'),yurl);
      assert.equal(await merged.locator('.stream-byline-extras .avatar-stack').count(),1);
      assert.equal(await merged.locator('.live-block.is-live').count(),1);
      assert.equal(await merged.locator('.thumbnail').getAttribute('src'),base+'/assets/thumbnail/placeholder.svg');
      const other=page.locator('.today-block .live-wrapper[data-platform="tiktok"]');
      assert.equal(await other.locator('.formatted-time').innerText(),'19:57');
      assert.match(await other.locator('.formatted-time p').getAttribute('title'),/配信ルーム作成時刻/);
      assert.match(await other.locator('.live-badge').evaluate(e=>getComputedStyle(e).backgroundImage),/rgb\(0, 207, 201\)/);
      assert.equal(await other.locator('.tiktok-badge').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(0, 207, 201)');
      assert.equal(await other.locator('.thumbnail').getAttribute('src'),'/assets/thumbnail/tiktok-live.svg');
      await other.locator('.stream-profile-link').waitFor();
      assert.equal(await other.locator('.stream-profile-link').getAttribute('href'),'/talents/'+solo.id+'/');
      const link=merged.locator('.simulcast-link.service-tiktok');
      await link.scrollIntoViewIfNeeded();
      await link.hover();
      assert(await link.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'TikTok link is independently clickable');
      assert.equal(await page.locator('.live-block a a').count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.deepEqual(errors,[]);
      if(process.env.BROWSER_SCREENSHOT_DIR){fs.mkdirSync(process.env.BROWSER_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.BROWSER_SCREENSHOT_DIR,'simulcast-'+width+'.png')});}
      await context.close();
      console.log('Simulcast browser passed '+width);
    }
    for (const file of ['data/cfg_a.json', 'data/cfg_b.json', 'fetch_youtube.js', 'data/youtube_cache.json', 'node_modules']) assert.equal(fs.existsSync(path.join(root, file)), false);
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
