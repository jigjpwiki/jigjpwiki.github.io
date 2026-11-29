'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {root,goods,master,catalog}=require('./fixtures/content-ux.cjs')();
const pages=require('../lib/goods-pages');
const eventPages=require('../lib/feature-pages');
const baseline=require('./fixtures/admin-vnext-baseline.json');
const fixtureEvents={events:structuredClone(baseline.events.events).filter(e=>e.visibility==='public'),videos:baseline.media.videos,groups:baseline.catalog.groups};
fixtureEvents.events[0].thumbnailUrl='https://images.example/event.svg';
const now=new Date('2026-11-20T00:00:00Z'),tiny='<svg xmlns="http://www.w3.org/2000/svg" width="120" height="240"><rect width="120" height="240" fill="#6699bb"/></svg>';
const publishedGoods=JSON.parse(fs.readFileSync(path.join(root,'data/goods.json')));
const campaignProducts=id=>publishedGoods.products.filter(p=>publishedGoods.offers.some(o=>o.campaignId===id&&o.productId===p.id)).length;
const goodsListingCount=publishedGoods.campaigns.length+publishedGoods.products.filter(p=>!publishedGoods.offers.some(o=>o.productId===p.id)||publishedGoods.offers.some(o=>o.productId===p.id&&o.campaignId===null)).length;
(async()=>{
 const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/fixture-events/')return res.setHeader('Content-Type','text/html').end(eventPages.eventList(master,fixtureEvents,'2026-11-20'));
  if(u.pathname==='/fixture-event/')return res.setHeader('Content-Type','text/html').end(eventPages.eventPage(fixtureEvents.events[0],master,fixtureEvents));
  if(u.pathname==='/fixture-event-player/')return res.setHeader('Content-Type','text/html').end(eventPages.eventPage({...fixtureEvents.events[0],streamUrls:['https://youtube.com/live/cCaF5xDZ8Lc','https://youtu.be/cCaF5xDZ8Lc','https://example.com/live']},master,fixtureEvents));
  if(u.pathname==='/fixture-event-player-single/')return res.setHeader('Content-Type','text/html').end(eventPages.eventPage({...fixtureEvents.events[0],videoIds:[],streamUrls:['https://youtube.com/live/cCaF5xDZ8Lc']},master,fixtureEvents));
  if(u.pathname==='/fixture-event-online/')return res.setHeader('Content-Type','text/html').end(eventPages.eventPage({...fixtureEvents.events[0],format:'online',slots:[],thumbnailUrl:'https://i.ytimg.com/vi/cCaF5xDZ8Lc/maxresdefault.jpg',videoIds:[],streamUrls:['https://youtube.com/live/cCaF5xDZ8Lc']},master,fixtureEvents));
  if(u.pathname==='/fixture-event-online-compact/')return res.setHeader('Content-Type','text/html').end(eventPages.eventPage({...fixtureEvents.events[0],format:'online',slots:[],thumbnailUrl:null,videoIds:[],streamUrls:['https://youtube.com/live/cCaF5xDZ8Lc'],talentIds:fixtureEvents.events[0].talentIds.slice(0,1),lineupComplete:true,organizerIds:[],relatedOrganizationIds:['org-000003'],groupIds:[],fee:{amount:null,currency:null,note:null}},master,fixtureEvents));
  if(u.pathname==='/fixture-campaign/'){
   const data=structuredClone(catalog);data.products[0].image='https://images.example/product.svg';
   return res.setHeader('Content-Type','text/html').end(pages.campaignPage(data.campaigns[0],master,data,now));
  }
  const f=path.resolve(root,'.'+u.pathname+(u.pathname.endsWith('/')?'index.html':''));if(!f.startsWith(root+path.sep)||!fs.existsSync(f))return res.writeHead(404).end();
  res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png'})[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f));
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));const base=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});let measurements=[];
 try{for(const width of [320,390,768,1440])for(const javaScriptEnabled of [true,false]){
  const context=await browser.newContext({viewport:{width,height:900},javaScriptEnabled,timezoneId:'America/Los_Angeles'});
  await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.host==='www.youtube-nocookie.com')return r.fulfill({contentType:'text/html',body:'<p>Mock YouTube player</p>'});if(u.host==='images.example')return r.fulfill({contentType:'image/svg+xml',body:tiny});if(u.origin!==base)return r.abort();return r.continue();});
  const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.install({time:now});
  const size=async(name)=>{const m=await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert(m.scroll<=m.width,`${name} overflow ${width}`);measurements.push({width,javaScriptEnabled,page:name,...m});};
  await p.goto(base+'/goods/');assert.equal(await p.locator('[data-entry-id]').count(),goods.campaigns.length);assert.equal(await p.locator('[data-entry-id="campaign-000001"]').count(),1);assert.equal(await p.locator('.goods-library .goods-card').count(),goodsListingCount);assert.equal(await p.locator('[data-goods-product-id],.goods-library .content-tabs').count(),0);await size('goods');
  if(javaScriptEnabled){await p.locator('[name=q]').fill('藤宮コトハ誕生日2026');assert.equal(await p.locator('[data-entry-id]:visible').count(),1);assert(new URL(p.url()).searchParams.get('q')==='藤宮コトハ誕生日2026');await p.locator('[name=status]').selectOption('unknown');assert.equal(await p.locator('[data-entry-id]:visible').count(),1);const shared=p.url();await p.reload();assert.equal(await p.locator('[name=q]').inputValue(),'藤宮コトハ誕生日2026');await p.getByRole('button',{name:'条件を解除'}).click();await p.waitForFunction(()=>!new URL(location.href).searchParams.has('q'));await p.goBack();assert.equal(p.url(),shared);assert.equal(await p.locator('[name=status]').inputValue(),'unknown');await p.goForward();await p.getByRole('button',{name:'条件を解除'}).click();}
  if(javaScriptEnabled){await p.clock.setFixedTime(new Date('2035-01-01T00:00:00Z'));await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await p.locator('[name=status]').selectOption('ended');const ended=goods.campaigns.filter(c=>require('../assets/js/goods-core').aggregate(goods.offers.filter(o=>o.campaignId===c.id),new Date('2035-01-01T00:00:00Z')).bucket==='ended').length;assert.equal(await p.locator('[data-entry-id]:visible').count(),ended);assert.equal(await p.locator('[data-entry-id]').count(),goods.campaigns.length);await p.clock.setFixedTime(now);await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await p.locator('[name=status]').selectOption('');}
  await p.goto(base+'/goods/?category=products&q='+encodeURIComponent('アクリルジオラマ'));
  assert.equal(await p.locator('[data-goods-product-id]').count(),0);
  if(javaScriptEnabled){assert.equal(await p.locator('[name=q]').inputValue(),'アクリルジオラマ');assert(await p.locator('[data-entry-id="campaign-000001"]').isVisible());assert.equal(new URL(p.url()).searchParams.has('category'),false);await p.goto(base+'/goods/');}
  else assert.equal(await p.locator('[data-entry-id]:visible').count(),goodsListingCount);
  await p.locator('.goods-library a[href="/goods/campaigns/campaign-000001/"]').first().click();assert.equal(await p.locator('[data-product-id]').count(),campaignProducts('campaign-000001'));for(const o of goods.offers.filter(o=>o.campaignId==='campaign-000001')){const row=p.locator(`[data-product-id="${o.productId}"] [data-offer-id="${o.id}"]`);assert.equal(await row.count(),1);assert.equal(await row.locator('.goods-item-period').count(),1);if(o.url){const card=p.locator(`[data-product-id="${o.productId}"]`);const full=card.locator(`.goods-card-sale-link[href="${o.url}"]`);assert.equal(await full.count()+await row.locator(`.goods-item-sale-link[href="${o.url}"]`).count(),1);if(await full.count()){assert.equal(await full.locator("span").innerText(),"↗");const rect=await full.boundingBox(),parent=await card.boundingBox();assert(rect&&parent&&rect.width>=parent.width-3&&rect.height>=parent.height-3);}}}assert.equal(await p.locator('.goods-sale-panel,.goods-window-link').count(),0);await size('campaign');
  assert.equal(await p.locator('a[href="/goods/product-000001/"]').count(),0);await p.goto(base+'/goods/product-000001/');await p.waitForURL(base+'/goods/campaigns/campaign-000001/#product-000001');assert.equal(await p.locator('#product-000001').count(),1);await size('legacy-product');
  await p.goto(base+'/fixture-campaign/');const img=p.locator('[data-product-id="product-000001"] .goods-image img');await img.scrollIntoViewIfNeeded();await img.evaluate(e=>e.decode());assert.equal(await img.evaluate(e=>getComputedStyle(e).objectFit),'contain');const box=await img.boundingBox();assert(Math.abs(box.width-box.height)<1,JSON.stringify({width,javaScriptEnabled,box}));const imageFrame=await img.locator('..').boundingBox();assert(Math.abs(imageFrame.width-imageFrame.height)<1,JSON.stringify({width,javaScriptEnabled,imageFrame}));await size('product-image');const missing=p.locator('.goods-product-no-image .goods-image').first();if(await missing.count()){const b=await missing.boundingBox();assert(Math.abs(b.width-b.height)<1);assert(Math.abs(b.width-imageFrame.width)<1);}assert.equal(await p.locator('main h1').count(),1);
  await p.goto(base+'/talents/tal-000010/');assert(await p.locator('a[href="/goods/campaigns/campaign-000001/"]').count()>0);await size('talent');
  await p.goto(base+'/music/');if(javaScriptEnabled){assert.equal(await p.locator('[data-category="videos"]').getAttribute('aria-current'),'page');await p.locator('[data-category="karaoke"]').click();assert.equal(await p.locator('[data-category-panel="karaoke"]').isVisible(),true);await p.locator('[data-category="songs"]').click();assert.equal(await p.locator('[data-category-panel="songs"]').isVisible(),true);await p.reload();assert.equal(await p.locator('[data-category="songs"]').getAttribute('aria-current'),'page');}
  await p.goto(base+'/music/?category=videos&q=常磐');if(javaScriptEnabled){await p.locator('[data-category-panel="videos"]').waitFor({state:'visible'});assert.equal(await p.locator('[data-filter-row]:visible').count(),1);await p.locator('[data-category="songs"]').click();assert.equal(await p.locator('[data-category-panel="videos"]').isVisible(),false);await p.goBack();assert.equal(await p.locator('[data-category-panel="videos"]').isVisible(),true);}
  const thumb=p.locator('[data-category-panel="videos"] .content-thumbnail').first();if(!javaScriptEnabled||await thumb.isVisible()){const b=await thumb.boundingBox();assert(Math.abs(b.width/b.height-16/9)<0.03);measurements.push({width,page:'video-thumbnail',ratio:b.width/b.height});}
  await size('music');
  if(width===1440&&javaScriptEnabled){
   for(const category of ['videos','karaoke','songs']){
    await p.goto(base+'/music/?category='+category);
    const panel=p.locator('[data-category-panel="'+category+'"]');await panel.waitFor({state:'visible'});
    const card=panel.locator('.feature-card').first();await card.waitFor({state:'visible'});
    assert.equal(await card.evaluate(e=>getComputedStyle(e).borderRadius),'12px');
    const compact=panel.locator('.music-singer-details').first();
    if(await compact.count()){
     assert.equal(await compact.isVisible(),true);
     assert.equal(await compact.locator('..').locator('.music-singer-names').isVisible(),false);
     await compact.locator('summary').click();assert.equal(await compact.locator('.music-singer-expanded').isVisible(),true);
     await compact.locator('summary').click();
    }
    if(category==='songs'){
     const b=await card.locator('.music-song-art').boundingBox();assert(Math.abs(b.width/b.height-16/9)<0.04);
     const checkRows=async()=>{
      const rows=await panel.locator('.music-song-card:visible').evaluateAll(cards=>cards.map(e=>{const r=e.getBoundingClientRect(),t=e.querySelector('.music-song-heading').getBoundingClientRect();return {top:r.top,bottom:r.bottom,titleTop:t.top};}));
      assert(rows.length>1);
      for(let i=0;i+1<rows.length;i+=2){assert(Math.abs(rows[i].top-rows[i+1].top)<1,'Song card row top');assert(Math.abs(rows[i].bottom-rows[i+1].bottom)<1,'Song card row bottom');assert(Math.abs(rows[i].titleTop-rows[i+1].titleTop)<1,'Song title alignment');}
     };
     await checkRows();
     if(await compact.count()){await compact.locator('summary').click();await checkRows();await compact.locator('summary').click();await checkRows();}
    }
    if(category==='karaoke'){
     assert.equal(await card.locator('h2 a').evaluate(e=>getComputedStyle(e).webkitLineClamp),'2');
     assert.equal(await panel.locator('.music-karaoke-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),6);
     for(const name of ['from','to','setlist'])assert.equal(await p.locator('[name='+name+']').isEnabled(),true);
     const searchBox=await p.locator('[name=q]').boundingBox(),resetBox=await p.locator('#catalog-filters button[type=reset]').boundingBox();
     assert(Math.abs(searchBox.y+searchBox.height-resetBox.y-resetBox.height)<2,'Karaoke filters and reset share one row');
     const dates=await panel.locator('.music-date time').evaluateAll(nodes=>nodes.map(n=>n.dateTime));
     assert.deepEqual(dates,[...dates].sort((a,b)=>Date.parse(b)-Date.parse(a)));
     const count=await panel.locator('[data-filter-row]').count();
     assert.equal(await panel.locator('[data-filter-row]:visible').count(),Math.min(30,count));
     assert.equal(await p.locator('[data-music-pager]').isVisible(),count>30);
     await p.locator('[name=setlist]').selectOption('complete');
     for(const row of await panel.locator('[data-filter-row]:visible').all())assert.equal(JSON.parse(await row.getAttribute('data-filter-row')).setlist,'complete');
     await p.locator('[name=setlist]').selectOption('');
    }else for(const name of ['from','to','setlist'])assert.equal(await p.locator('[name='+name+']').isEnabled(),false);
    if(category==='videos'){
     assert.equal(await card.locator('.music-video-footer').evaluate(e=>getComputedStyle(e).display),'flex');
     const meta=await card.locator('.music-card-meta').boundingBox(),date=await card.locator('.music-card-meta .music-date').boundingBox();assert(Math.abs(meta.x+meta.width-date.x-date.width)<2);assert.doesNotMatch(await card.locator('.music-card-meta .music-date').innerText(),/JST|\d{2}:\d{2}/);
     for(const credit of await panel.locator('.music-credit-duplicate').all())assert.equal(await credit.isVisible(),false);
     for(const action of await panel.locator('.music-video-action-redundant').all())assert.equal(await action.isVisible(),false);
    }
    await size('music-'+category);
    if(process.env.EVENT_SCREENSHOTS){const out=path.join(process.env.EVENT_SCREENSHOTS,'music');fs.mkdirSync(out,{recursive:true});await p.screenshot({path:path.join(out,category+'-1440.png')});}
   }
  }
  await p.goto(base+'/music/karaoke/?setlist=complete');
  if(javaScriptEnabled){await p.waitForURL('**/music/?**');assert.equal(new URL(p.url()).searchParams.get('category'),'karaoke');assert.equal(new URL(p.url()).searchParams.get('setlist'),'complete');await p.locator('[name=setlist]').selectOption('');}
  const kbox=await p.locator('.music-karaoke-grid .content-thumbnail:visible').first().boundingBox();assert(Math.abs(kbox.width/kbox.height-16/9)<0.03);await size('karaoke-list');
  await p.goto(base+'/music/karaoke/karaoke-000001/');assert.equal(await p.locator('.feature-setlist>li').count(),31);assert.equal(await p.locator('main h1').count(),1);assert.equal(await p.locator('.music-karaoke-hero h1').count(),1);assert.equal(await p.locator('.feature-setlist .music-singers').count(),0);await size('setlist');
  if(width===1440){const row=await p.locator('.feature-setlist>li').first().boundingBox();assert(row.height<110,'Compact setlist row');}
  if(width===1440&&javaScriptEnabled&&process.env.EVENT_SCREENSHOTS){const out=path.join(process.env.EVENT_SCREENSHOTS,'music');fs.mkdirSync(out,{recursive:true});await p.screenshot({path:path.join(out,'karaoke-detail-1440.png')});}
  await p.goto(base+'/music/karaoke/karaoke-000006/');assert.equal(await p.locator('.music-detail-empty').count(),1);await size('karaoke-empty');
  await p.goto(base+'/music/songs/song-000003/');assert.equal(await p.locator('.music-song-hero h1').count(),1);assert(await p.locator('.music-history-list>li').count()>0);await size('song-detail');
  if(width===1440&&javaScriptEnabled&&process.env.EVENT_SCREENSHOTS){const out=path.join(process.env.EVENT_SCREENSHOTS,'music');await p.screenshot({path:path.join(out,'song-detail-1440.png')});}
  await p.goto(base+'/events/');await size('events');if(javaScriptEnabled){assert.equal(await p.locator('[data-event-group="past"] [data-filter-row]').count(),4);assert.equal(await p.locator('[data-event-group="unknown"] [data-filter-row]').count(),0);assert.equal(await p.locator('[data-event-group="unknown"]').isVisible(),false);assert.equal(await p.locator('[data-event-group="upcoming"] [data-filter-row]').count(),1);await p.clock.setFixedTime(new Date('2026-12-26T10:00:00Z'));await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));assert.equal(await p.locator('[data-event-id="evt-000001"]').getAttribute('data-phase'),'ongoing');await p.clock.setFixedTime(new Date('2026-12-26T11:00:00Z'));await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));assert.equal(await p.locator('[data-event-group="past"] [data-filter-row]').count(),5);assert.equal(await p.locator('[data-event-group="upcoming"]').isVisible(),false);assert.equal(await p.locator('[data-event-group="past"] [data-filter-row]').first().getAttribute('data-event-id'),'evt-000001');await p.clock.setFixedTime(now);}
  await p.goto(base+'/fixture-events/');await size('events-thumbnail');
  assert.equal(await p.locator('.event-date-tile').count(),fixtureEvents.events.length);
  assert.equal(await p.locator('[data-event-id="evt-000001"] .avatar-stack-more').innerText(),'+4');
  const cast=p.locator('[data-event-id="evt-000001"] .event-performer-compact details');
  await cast.locator('summary').click();assert.equal(await cast.locator('.event-performer-expanded').isVisible(),true);
  await cast.locator('summary').click();assert.equal(await cast.locator('.event-performer-expanded').isVisible(),false);
  assert.equal(await p.locator('[data-event-id="evt-000001"] .event-card-link').count(),1);
  assert.doesNotMatch(await p.locator('[data-event-id="evt-000001"] .event-date').innerText(),/2026\/12\/26|JST/);
  if(width===1440&&javaScriptEnabled){const search=await p.locator('[name=q]').boundingBox(),reset=await p.locator('#catalog-filters button[type=reset]').boundingBox();assert(Math.abs(search.y+search.height-reset.y-reset.height)<2);}
  const eventImg=p.locator('.event-cover img').first();await eventImg.scrollIntoViewIfNeeded();await eventImg.evaluate(e=>e.decode());
  const eventBox=await eventImg.boundingBox();assert(Math.abs(eventBox.width/eventBox.height-16/9)<0.03);
  assert.equal(await eventImg.evaluate(e=>getComputedStyle(e).objectFit),'cover');
  if(javaScriptEnabled){
   await p.locator('[name=q]').fill(fixtureEvents.events[0].title);
   assert.equal(await p.locator('[data-event-group="upcoming"] [data-event-count]').innerText(),'1件');
   assert.equal(await p.locator('[data-event-group="past"]').isVisible(),false);
   await p.getByRole('button',{name:'条件を解除'}).click();await p.waitForFunction(()=>document.querySelector('[data-event-group="past"]').hidden===false);
  }
  if(process.env.EVENT_SCREENSHOTS&&javaScriptEnabled&&[390,1440].includes(width)){
   fs.mkdirSync(process.env.EVENT_SCREENSHOTS,{recursive:true});
   await p.screenshot({path:path.join(process.env.EVENT_SCREENSHOTS,'events-'+width+'.png'),fullPage:true});
  }
  await p.goto(base+'/fixture-event/');await size('event-detail');
  assert.equal(await p.locator('main h1').count(),1);
  assert.equal(await p.locator('.event-detail-hero h1').count(),1);
  assert.equal(await p.locator('.event-cast-grid li').count(),8);
  assert.match(await p.locator('.event-detail-facts').innerText(),/8,500円/);
  if(width===1440){const main=await p.locator('main').boundingBox(),hero=await p.locator('.event-detail-hero').boundingBox(),pad=await p.locator('main').evaluate(e=>parseFloat(getComputedStyle(e).paddingLeft)+parseFloat(getComputedStyle(e).paddingRight));assert(Math.abs(main.width-pad-hero.width)<2,'Detail fills the shared content width');}
  assert.equal(await p.locator('.event-detail-hero .event-official a').getAttribute('href'),fixtureEvents.events[0].announcementUrl);
  assert.equal(await p.locator('.event-timeline').count(),fixtureEvents.events[0].slots.length?1:0);
  const detailImage=p.locator('.event-cover-detail img');await detailImage.evaluate(e=>e.decode());
  const detailBox=await detailImage.boundingBox();assert(Math.abs(detailBox.width/detailBox.height-16/9)<0.03);
  if(javaScriptEnabled)assert.equal(await p.locator('[data-event-detail-times] [data-event-phase]').innerText(),'開催予定');
  if(process.env.EVENT_SCREENSHOTS&&javaScriptEnabled&&[390,1440].includes(width))await p.screenshot({path:path.join(process.env.EVENT_SCREENSHOTS,'event-detail-'+width+'.png'),fullPage:true});
  await p.goto(base+'/fixture-event-player/');await size('event-player');
  assert.equal(await p.locator('.event-stream-grid [data-event-player]').count(),1);
  assert.equal(await p.locator('.event-stream-grid iframe').count(),1);
  assert.equal(await p.locator('.event-stream-external').count(),2);
  assert.equal(await p.locator('.event-stream-external').first().getAttribute('target'),'_blank');
  assert.equal(await p.locator('.event-player-trigger').count(),0);
  const frame=p.locator('.event-player iframe');
  assert.equal(await frame.getAttribute('src'),'https://www.youtube-nocookie.com/embed/cCaF5xDZ8Lc?autoplay=0&playsinline=1');
  assert.equal(await frame.getAttribute('loading'),'lazy');
  const playerRect=await frame.boundingBox();assert(Math.abs(playerRect.width/playerRect.height-16/9)<0.04);
  await p.goto(base+'/fixture-event-player-single/');await size('event-player-single');
  const single=p.locator('.event-stream-card'),singleRect=await single.boundingBox(),gridRect=await p.locator('.event-stream-grid').boundingBox();
  assert(singleRect.width<=801);assert(Math.abs(singleRect.x+singleRect.width/2-gridRect.x-gridRect.width/2)<2,'Single player is centered');
  assert.equal(await single.locator('h3').count(),0);
  assert.equal(await p.locator('.event-streams').evaluate(e=>getComputedStyle(e).borderTopWidth),'0px');
  if(process.env.EVENT_SCREENSHOTS&&javaScriptEnabled&&[390,1440].includes(width))await p.screenshot({path:path.join(process.env.EVENT_SCREENSHOTS,'event-player-'+width+'.png'),fullPage:true});
  await p.goto(base+'/fixture-event-online/');await size('event-online');
  assert.equal(await p.locator('[data-event-layout="stream"]').count(),1);
  assert.equal(await p.locator('.event-cover-detail').count(),0);
  assert.equal(await p.locator('.event-primary-stream iframe').count(),1);
  assert.equal(await p.locator('.event-primary-stream h3').count(),0);
  assert.equal(await p.locator('.event-primary-stream h2').count(),0);
  assert.equal(await p.locator('.event-primary-context .event-official a').count(),1);
  assert.equal(await p.locator('.event-detail-hero').evaluate(e=>getComputedStyle(e).boxShadow),'none');
  assert.equal(await p.locator('.event-primary-info').count(),0);
  const primaryBox=await p.locator('.event-primary-stream').boundingBox(),sidebarBox=await p.locator('.event-primary-sidebar').boundingBox(),playerBox=await p.locator('.event-primary-stream iframe').boundingBox();
  assert(Math.abs(playerBox.width/playerBox.height-16/9)<0.03);
  if(width===1440){assert(sidebarBox.x>=primaryBox.x+primaryBox.width);assert(Math.abs(sidebarBox.y-primaryBox.y)<2);}
  else{assert(sidebarBox.y>=primaryBox.y+primaryBox.height);}
  if(process.env.EVENT_SCREENSHOTS&&javaScriptEnabled&&[390,1440].includes(width))await p.screenshot({path:path.join(process.env.EVENT_SCREENSHOTS,'event-online-'+width+'.png'),fullPage:true});
  await p.goto(base+'/fixture-event-online-compact/');await size('event-online-compact');
  assert.equal(await p.locator('.event-primary-info').count(),1);
  assert.equal(await p.locator('.event-primary-info .event-cast-grid li').count(),1);
  assert.equal(await p.locator('.event-primary-info .event-detail-facts dt').count(),1);
  assert.equal(await p.locator('.event-primary-info .event-detail-section').first().evaluate(e=>getComputedStyle(e).boxShadow),'none');
  if(process.env.EVENT_SCREENSHOTS&&javaScriptEnabled&&[390,1440].includes(width))await p.screenshot({path:path.join(process.env.EVENT_SCREENSHOTS,'event-online-compact-'+width+'.png'),fullPage:true});
  await p.goto(base+'/anniversaries/?date=2027-03-07&type=debut&organization=org-000001');await size('anniversaries');if(javaScriptEnabled){assert.equal(await p.locator('#month-label').innerText(),'2027-03');assert.equal(await p.locator('[data-day="2027-03-07"]').getAttribute('aria-pressed'),'true');await p.locator('#next-month').click();await p.goBack();assert.equal(await p.locator('#month-label').innerText(),'2027-03');await p.locator('[data-day="2027-03-07"]').focus();await p.keyboard.press('ArrowRight');assert.equal(await p.locator('[data-day="2027-03-08"]').getAttribute('aria-pressed'),'true');}
  if(!javaScriptEnabled){await p.goto(base+'/goods/campaigns/campaign-000001/');assert.match(await p.locator('main').innerText(),/販売状態の基準/);}
  assert.deepEqual(errors,[]);await context.close();console.log(`Content UX browser passed ${width}, JS=${javaScriptEnabled}`);
 }}finally{await browser.close();await new Promise(r=>server.close(r));}
 fs.mkdirSync('docs/public-ux-c',{recursive:true});fs.writeFileSync('docs/public-ux-c/measurements.json',JSON.stringify(measurements,null,2)+'\n');
})().catch(e=>{console.error(e);process.exitCode=1;});
