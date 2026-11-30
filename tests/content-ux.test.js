'use strict';
// Business-rule examples use an immutable baseline; current masters are checked separately.
const historicalRoot=require('./fixtures/historical-root.cjs')();
const test=require('node:test'),assert=require('node:assert/strict');
const goods=require('../assets/js/goods-core'),events=require('../assets/js/events-core'),ann=require('../assets/js/anniversary-core'),filters=require('../assets/js/catalog-filter');
const {loadTalents}=require('../lib/talents'),{loadCatalog,publicCatalog}=require('../lib/catalog');
const pages=require('../lib/goods-pages'),master=loadTalents(historicalRoot),data=publicCatalog(loadCatalog(master,historicalRoot));
const now=new Date('2026-11-20T00:00:00Z');
const offer=(status,extra={})=>({status,startsAt:null,endsAt:null,...extra});
test('campaign view groups all seven Kotoha products without changing IDs, prices or offers',()=>{
 const before=structuredClone(data),rows=pages.entries(data),c=rows.find(e=>e.id==='campaign-000001');
 assert.equal(c.products.length,7);assert.equal(c.offers.length,7);assert.equal(rows.filter(e=>e.id==='campaign-000001').length,1);
 const html=pages.campaignPage(data.campaigns[0],master,data,now);
 for(const p of c.products){assert(html.includes(`id="${p.id}"`));assert(!html.includes(`href="/goods/${p.id}/"`));}
 for(const o of c.offers){assert(html.includes(o.id));assert(html.includes(o.url));assert(html.includes(goods.price(o.price)));}
 assert.equal((html.match(/data-product-id=/g)||[]).length,7);
 const product=pages.productPage(c.products[0],master,data);assert(product.includes('/goods/campaigns/campaign-000001/'));
 assert(pages.relatedGoods('tal-000010',master,data).includes('/goods/campaigns/campaign-000001/'));
 assert.deepEqual(data,before);
});
test('null-campaign, offerless products, repeat campaigns and draft records remain distinct',()=>{
 const d=structuredClone(data),p=d.products[0];d.offers.push({...d.offers[0],id:'offer-999999',campaignId:null});
 assert(pages.entries(d).some(e=>e.id===p.id&&e.kind==='product'));
 d.offers=d.offers.filter(o=>o.productId!==d.products[1].id);assert(pages.entries(d).some(e=>e.id===d.products[1].id));
 d.products[0].visibility='draft';assert(!pages.entries(d).some(e=>e.products.some(p=>p.id===d.products[0].id)));
 d.campaigns[1].visibility='draft';assert(!pages.entries(d).some(e=>e.id===d.campaigns[1].id));
});
test('aggregate is order independent; partial sales, unknown stock, sold out and repeat periods stay separate',()=>{
 const cases=[ [[], 'unknown'], [[offer('unknown')],'unknown'],[[offer('on_sale')],'on_sale'],[[offer('scheduled')],'scheduled'],[[offer('sold_out')],'sold_out'],[[offer('ended')],'ended'],[[offer('on_sale'),offer('unknown')],'partial_sale'],[[offer('on_sale'),offer('sold_out')],'partial_sale'],[[offer('ended'),offer('unknown')],'unknown'],[[offer('ended'),offer('sold_out')],'closed'],[[offer('ended'),offer('unknown',{startsAt:'2027-01-01T00:00:00Z'})],'partial_scheduled'] ];
 for(const [rows,expected]of cases){const before=structuredClone(rows);assert.equal(goods.aggregate(rows,now).code,expected);assert.deepEqual(goods.aggregate(rows,now),goods.aggregate([...rows].reverse(),now));assert.deepEqual(rows,before);}
 assert.equal(goods.aggregate([offer('unknown',{startsAt:'2026-01-01T00:00:00Z'})],now).code,'unknown');
 const expired=offer('sold_out',{endsAt:'2026-11-19T15:00:00Z'});assert.equal(goods.status(expired,now),'ended');
 assert.equal(goods.aggregate([expired,offer('unknown')],now).bucket,'unknown');
 assert.equal(goods.aggregate([expired,offer('on_sale')],now).bucket,'active');
});
test('expired campaigns remain rendered, stable static baseline does not depend on build date',t=>{
 const before=structuredClone(data),past=pages.goodsPage(master,data,new Date('2035-01-01T00:00:00Z'));
 for(const c of data.campaigns)assert(past.includes(`/goods/campaigns/${c.id}/`));
 assert(past.includes('販売終了'));assert(past.includes('販売状態の基準'));assert.deepEqual(data,before);
 t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-11-20T00:00:00Z')});
 const first=pages.goodsPage(master,data);t.mock.timers.setTime(Date.parse('2035-01-01T00:00:00Z'));assert.equal(pages.goodsPage(master,data),first);
});
test('events use known ends first and otherwise move to past at the latest known start in JST',()=>{
 const instant=value=>({precision:'instant',value}),unknown={precision:'unknown',value:null};
 assert.equal(events.phase({starts:instant('2026-11-19T00:00:00Z'),ends:unknown},now),'past');
  assert.equal(events.phase({starts:instant(now.toISOString()),ends:unknown},now),'past');
  assert.equal(events.phase({starts:{precision:'date',value:'2026-11-20'},ends:unknown},now),'upcoming');
  assert.equal(events.phase({starts:{precision:'date',value:'2026-11-20'},ends:unknown},new Date('2026-11-21T00:00:00+09:00')),'past');
  assert.equal(events.phase({starts:{precision:'month',value:'2026-11'},ends:unknown},now),'upcoming');
  assert.equal(events.phase({starts:{precision:'month',value:'2026-11'},ends:unknown},new Date('2026-12-01T00:00:00+09:00')),'past');
 assert.equal(events.phase({starts:unknown,ends:unknown},now),'unknown');
 assert.equal(events.phase({starts:instant('2026-11-21T00:00:00Z'),ends:unknown},now),'upcoming');
 assert.equal(events.phase({starts:instant('2026-11-19T00:00:00Z'),ends:instant('2026-11-21T00:00:00Z')},now),'ongoing');
 assert.equal(events.phase({starts:unknown,ends:{precision:'date',value:'2026-11-19'}},now),'past');
 assert.equal(events.bounds({precision:'month',value:'2026-12'}).end,Date.parse('2027-01-01T00:00:00+09:00'));
});
test('anniversary query validation preserves linked events, leap days and safe defaults',()=>{
 const model={events:data.events,organizations:master.organizations};
 const view=ann.viewFromQuery('?date=2028-02-29&type=birthday&organization=org-000001',model,'2027-12-31');assert.equal(view.day,'2028-02-29');assert.equal(view.type,'birthday');
 const bad=ann.viewFromQuery('?date=2027-02-29&month=9999-99&type=__proto__&organization=org-999999',model,'2027-12-31');assert.deepEqual(bad,{day:'2027-12-31',month:'2027-12',type:'',organization:''});
 assert.equal(ann.viewFromQuery('?event=ann-000007',model,'2027-01-01').day,'2027-03-07');
});
test('category/status/search filters compose and malformed dates are refused',()=>{
 const row={search:'テスト 曲',category:'videos',type:'cover',talent:['tal-000010'],organization:['org-000003'],status:'unknown'};
 assert(filters.matches(row,{q:'テスト',category:'videos',type:'cover',talent:'tal-000010',status:'unknown'}));assert(!filters.matches(row,{category:'songs'}));assert(!filters.validDay('2027-02-29'));assert(filters.validDay('2028-02-29'));
});

test('anniversary dashboard groups dates, separates today, respects JST and filters',()=>{
 const mk=(id,day,type='birthday')=>({id,type,title:'試験'+id,talentIds:[],groupIds:[],date:{year:null,month:12,day},recursYearly:true,countYears:false});
 const m={events:[mk('a',1),mk('b',2),mk('c',2,'debut'),mk('d',30),mk('e',31)],groups:[],people:[],organizations:[]};
 assert.equal(ann.jstToday(new Date('2026-11-30T15:00:00Z')),'2026-12-01');
 assert.deepEqual(ann.horizon(m,'2026-12-01').map(x=>x.event.id),['a','b','c','d']);
 assert.deepEqual(ann.horizon(m,'2026-12-01',{},true).map(x=>x.event.id),['b','c','d']);
 const html=ann.upcoming(m,'2026-12-01',{},true,true);
 assert.equal((html.match(/class="agenda-day"/g)||[]).length,2);
 assert.match(html,/あと1日/);assert.match(html,/あと29日/);assert.match(html,/data-anniversary-day="2026-12-02"/);
 assert.doesNotMatch(html,/data-event-id="a"/);assert.match(ann.todayEvents(m,'2026-12-01'),/data-event-id="a"/);
 assert.doesNotMatch(ann.todayEvents(m,'2026-12-01',{type:'debut'}),/data-event-id=/);
});

test('series-first goods browse retains standalone products, deduplicates repeat sales and excludes drafts',()=>{
 const d=structuredClone(data),p=d.products[0];d.offers.push({...d.offers[0],id:'offer-999999',campaignId:null});
 d.products[1].visibility='draft';
 const rows=pages.productEntries(d);assert.equal(rows.filter(x=>x.id===p.id).length,1);
 assert.equal(rows.find(x=>x.id===p.id).offers.length,2);
 assert(!rows.some(x=>x.id===d.products[1].id));
 const html=pages.goodsPage(master,d);
 assert.doesNotMatch(html,/data-category="products"|data-goods-product-id=|data-category-panel=/);
 assert.match(html,/data-entry-id="campaign-000001"/);
 assert.match(html,new RegExp('data-entry-id="'+p.id+'"'));
 assert.match(html,/data-compact-catalog/);
 const normal=pages.goodsPage(master,data);
 assert(!normal.includes('data-entry-id="'+p.id+'"'));
 assert(pages.campaignPage(data.campaigns[0],master,data).includes('id="'+p.id+'"'));
 assert.equal((pages.productPage(p,master,d).match(/<h1>/g)||[]).length,1);
});
test('goods registered price range preserves currencies and unknown prices',()=>{
 const o=(amount,currency='JPY')=>({price:{amount,currency}});
 assert.equal(pages.priceSummary([]),'価格未確認');
 assert.equal(pages.priceSummary([o(700),o(3700)]),goods.price(o(700).price)+' ～ '+goods.price(o(3700).price));
 assert.match(pages.priceSummary([o(700),o(null,null)]),/未確認価格あり/);
 assert.match(pages.priceSummary([o(700),o(10,'USD')]),/／/);
});

test('series catalogue shows each offer period and sales link inline and supports old URLs',()=>{
 const c=data.campaigns[0],e=pages.entries(data).find(x=>x.id===c.id),html=pages.campaignPage(c,master,data,new Date('2035-01-01'));
 assert.equal((html.match(/data-omit-common-state hidden/g)||[]).length,e.offers.length);
 assert.doesNotMatch(html,/goods-sale-panel|sale-window-\d+|販売期間 [12]/);
 assert.equal((html.match(/class="goods-item-period"/g)||[]).length,e.offers.length);
 for(const o of e.offers){
  const row=html.split('data-offer-id="'+o.id+'"')[1].split('</li>')[0].split('data-offer-id=')[0];
  assert(row.includes(goods.date(o.startsAt)?.replace(/ JST$/,'')||'開始日時不明'));
  assert(row.includes(goods.date(o.endsAt)?.replace(/ JST$/,'')||(o.saleMode==='first_come'?'終了日時未定':'終了日時不明')));
  if(o.url){const card=html.split('data-product-id="'+o.productId+'"')[1].split('</li>')[0];assert(card.includes('href="'+o.url+'"'));}
  assert(!row.includes('販売条件の補足'));assert(!row.includes('在庫と現在の受付状態は未確認'));
 }
 for(const p of e.products){const old=pages.productPage(p,master,data);assert(!pages.isStandalone(p,data));assert.match(old,/name="robots" content="noindex"/);assert(old.includes('/goods/campaigns/'+c.id+'/#'+p.id));assert(!html.includes('href="/goods/'+p.id+'/"')); }
});

test('series item keeps repeat sales separately, including unknown dates and distinct URLs',()=>{
 const d=structuredClone(data),c=d.campaigns[0],o=d.offers.find(o=>o.campaignId===c.id);
 d.offers.push({...o,id:'offer-999999',startsAt:null,endsAt:null,url:'https://example.com/resale',periodNote:'再販条件',status:'unknown'});
 const html=pages.campaignPage(c,master,d,now),row=html.split('data-offer-id="offer-999999"')[1].split('</li>')[0];
 assert.equal((html.match(new RegExp('id="'+o.productId+'"','g'))||[]).length,2); // anchor and data-product-id
 assert(row.includes('開始日時不明'));assert.match(row,/終了日時不明|終了日時未定/);assert(row.includes('href="https://example.com/resale"'));assert(row.includes('再販条件'));
});

test('series products sort by chronological sale window then ascending price, with a complete range',()=>{
 const c=data.campaigns[0],e=pages.entries(data).find(x=>x.id===c.id),html=pages.campaignPage(c,master,data);
 const expected=[...e.offers].sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)||Date.parse(a.endsAt)-Date.parse(b.endsAt)||a.price.amount-b.price.amount).map(o=>o.productId);
 assert.deepEqual([...html.matchAll(/data-product-id="([^"]+)"/g)].map(m=>m[1]),expected);
 const start=[...e.offers].sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))[0].startsAt;
 const end=[...e.offers].sort((a,b)=>Date.parse(b.endsAt)-Date.parse(a.endsAt))[0].endsAt;
 const range=goods.date(start).replace(/ JST$/,'')+' ～ '+goods.date(end).replace(/ JST$/,'');
 assert(html.includes('<p class="goods-series-range">'+range+'</p>'));
 assert(pages.goodsPage(master,data).includes(range));assert.doesNotMatch(html,/<a class="goods-product-art"/);
});

test('series card links directly to a single sale destination and keeps ambiguous destinations explicit',()=>{
 const d=structuredClone(data),c=d.campaigns[0],o=d.offers.find(o=>o.campaignId===c.id&&o.url),url='https://example.com/shop';
 o.url=url;
 const card=html=>html.split('data-product-id="'+o.productId+'"')[1].split('</li>')[0];
 const first=card(pages.campaignPage(c,master,d,now));
 assert(first.includes('class="goods-card-sale-link" href="'+url+'"'));
 assert(!first.includes('goods-item-sale-link'));
 assert(first.includes('aria-hidden="true">↗'));
 d.offers.push({...o,id:'offer-999998',url:'https://example.com/resale'});
 const multiple=card(pages.campaignPage(c,master,d,now));
 assert(!multiple.includes('goods-card-sale-link'));
 assert(multiple.includes('class="goods-item-sale-link" href="'+url+'"'));
 assert(multiple.includes('class="goods-item-sale-link" href="https://example.com/resale"'));
 d.offers=d.offers.filter(x=>x.id!=='offer-999998');o.url=null;
 assert(!card(pages.campaignPage(c,master,d,now)).includes('goods-card-sale-link'));
});

test("goods public pages omit repetitive notices",()=>{const c=data.campaigns[0];for(const html of [pages.goodsPage(master,data),pages.campaignPage(c,master,data)])assert.doesNotMatch(html,/販売状況について|在庫を常時確認していません|販売条件の補足/);});
