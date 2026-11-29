'use strict';
const { inlineJson }=require('./info-pages');const {escape,externalLinkAttrs}=require('./site-pages');const { publicUrl }=require('./talents');const {featureFrame,filters,rowData,personLinks,filterScript}=require('./feature-pages');const core=require('../assets/js/goods-core');
const {peopleStack}=require('./content-components');
const visible=rows=>(rows||[]).filter(r=>r.visibility==='public');
function relatedProducts(id, master, data){const groups=data.groups.filter(g=>g.talentIds.includes(id)).map(g=>g.id);return data.products.filter(p=>p.talentIds.includes(id)||p.groupIds.some(g=>groups.includes(g)));}
function entries(data,products=data.products){
 const items=visible(products),ids=new Set(items.map(p=>p.id)),offers=visible(data.offers).filter(o=>ids.has(o.productId));
 const campaigns=visible(data.campaigns).map(c=>{const sales=offers.filter(o=>o.campaignId===c.id),ps=items.filter(p=>sales.some(o=>o.productId===p.id));return {...c,kind:'campaign',products:ps,offers:sales};});
 const singles=items.filter(p=>!offers.some(o=>o.productId===p.id)||offers.some(o=>o.productId===p.id&&o.campaignId===null)).map(p=>({...p,kind:'product',products:[p],offers:offers.filter(o=>o.productId===p.id&&o.campaignId===null)}));
 return [...campaigns,...singles];
}
const route=e=>e.kind==='campaign'?`/goods/campaigns/${e.id}/`:`/goods/${e.id}/`;
function picture(url,label='商品画像なし') {const safe=url&&(publicUrl(url)||(/^\/assets\/[\w./-]+$/.test(url)&&!url.split('/').includes('..')));return `<div class="goods-image"><span>${label}</span>${safe?`<img src="${escape(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`:''}</div>`;}
function subjects(products){return {talentIds:[...new Set(products.flatMap(p=>p.talentIds))],groupIds:[...new Set(products.flatMap(p=>p.groupIds))]};}
function people(subject,master,data,limit=Infinity){const shown={...subject,talentIds:require('../assets/js/member-order').sortIds(subject.talentIds,master.talents).slice(0,limit)};return `${shown.talentIds.length?personLinks(shown.talentIds,master):''}${subject.talentIds.length>limit?` <span class="content-meta">ほか${subject.talentIds.length-limit}名</span>`:''}${subject.groupIds.map(id=>data.groups.find(g=>g.id===id)).filter(Boolean).map(g=>` <a href="/talents/?group=${g.id}">${escape(g.name)}</a>`).join('')}`;}
const basis=data=>new Date((data.fallbackDate||'2026-11-14')+'T00:00:00+09:00');
function statusMarkup(offers,now){const state=core.productAggregate(offers,now);return '<p class="goods-status" data-goods-state="'+state.code+'" data-offer-ids="'+escape(JSON.stringify(offers.map(o=>o.id)))+'">'+core.aggregateLabel(offers,now)+'</p>';}
const saleKey=o=>JSON.stringify([o.saleMode||'',o.startsAt,o.endsAt,o.url]);
function saleGroups(offers){
 const map=new Map();
 for(const offer of offers){
  const key=saleKey(offer);if(!map.has(key))map.set(key,{key,offer,products:new Set()});
  map.get(key).products.add(offer.productId);
 }
 return [...map.values()].sort((a,b)=>b.products.size-a.products.size);
}
const goodsDate=value=>core.date(value)?.replace(/ JST$/,'')||null;
function periodText(o){return (goodsDate(o.startsAt)||'開始日時不明')+' ～ '+(goodsDate(o.endsAt)||(o.saleMode==='first_come'?'終了日時未定':'終了日時不明'));}
// Use chronological sale windows, independent of shop URLs and sale mode.
const timeOrder=value=>value&&Number.isFinite(Date.parse(value))?Date.parse(value):Infinity;
function compareWindows(a,b){return (timeOrder(a.startsAt)-timeOrder(b.startsAt))||(timeOrder(a.endsAt)-timeOrder(b.endsAt))||0;}
function periodRange(offers){
 const starts=offers.map(o=>o.startsAt).filter(v=>Number.isFinite(timeOrder(v))).sort((a,b)=>timeOrder(a)-timeOrder(b));
 const ends=offers.map(o=>o.endsAt).filter(v=>Number.isFinite(timeOrder(v))).sort((a,b)=>timeOrder(a)-timeOrder(b));
 return periodText({startsAt:starts.length===offers.length?starts[0]:null,endsAt:ends.length===offers.length?ends.at(-1):null,saleMode:offers.every(o=>o.saleMode==='first_come')?'first_come':null});
}
function sortedCampaignProducts(products,offers){
 const first=new Map(products.map(p=>{
  const rows=offers.filter(o=>o.productId===p.id).sort(compareWindows);
  const window=rows[0]||{};
  const prices=rows.filter(o=>compareWindows(o,window)===0&&o.price&&Number.isFinite(o.price.amount)&&o.price.currency).map(o=>o.price).sort((a,b)=>a.currency.localeCompare(b.currency)||a.amount-b.amount);
  return [p.id,{window,price:prices[0]}];
 }));
 return [...products].sort((a,b)=>{
  const x=first.get(a.id),y=first.get(b.id);
  return compareWindows(x.window,y.window)||Number(!x.price)-Number(!y.price)||(x.price&&y.price?(x.price.currency.localeCompare(y.price.currency)||x.price.amount-y.price.amount):0)||0;
 });
}
function goodsFrame(title,route,body,scripts='',options={}){
 const v=require('../data/release.json').version;
 return featureFrame(title,route,body,scripts,options).replace('</head>','<link rel="stylesheet" href="/assets/avatar-stack.css?v='+v+'"><link rel="stylesheet" href="/assets/goods-ux.css?v='+v+'"></head>');
}
// Resolve registered unit members for display without changing the original product credits.
function goodsSubject(subject,master,data){
 const groups=data.groups.filter(g=>subject.groupIds.includes(g.id)&&g.visibility!=='draft');
 const publicIds=new Set(master.talents.filter(t=>t.visibility!=='draft').map(t=>t.id));
 const talentIds=require('../assets/js/member-order').sortIds([...new Set([...subject.talentIds,...groups.flatMap(g=>g.talentIds)])].filter(id=>publicIds.has(id)),master.talents);
 return {...subject,talentIds,groupIds:groups.map(g=>g.id),relatedOrganizationIds:groups.map(g=>g.organizationId).filter(Boolean)};
}
function goodsPeople(subject,master,data,limit=Infinity,compact=false){
 const resolved=goodsSubject(subject,master,data);
 const groupLinks=resolved.groupIds.map(id=>data.groups.find(g=>g.id===id)).map(g=>`<a href="/talents/?group=${g.id}">${escape(g.name)}</a>`).join('・');
 const label=compact?(groupLinks||(resolved.talentIds.length===1?personLinks(resolved.talentIds,master):'')):people(resolved,master,data,limit);
 const stack=peopleStack(resolved.talentIds,master);
 return stack||label?'<div class="goods-people">'+stack+(label?'<span>'+label+'</span>':'')+'</div>':'';
}
// A range of recorded offer prices, not an inferred current selling price.
function priceSummary(offers){
 const known=offers.map(o=>o.price).filter(p=>p&&p.amount!==null&&p.currency!==null),byCurrency=new Map();
 for(const p of known){if(!byCurrency.has(p.currency))byCurrency.set(p.currency,[]);byCurrency.get(p.currency).push(p.amount);}
 if(!known.length)return '価格未確認';
 const ranges=[...byCurrency].map(([currency,amounts])=>{const min=Math.min(...amounts),max=Math.max(...amounts);return core.price({amount:min,currency})+(min===max?'':' ～ '+core.price({amount:max,currency}));});
 return ranges.join(' ／ ')+(known.length!==offers.length?'（未確認価格あり）':'');
}
function productEntries(data){
 return visible(data.products).map(p=>({...p,kind:'product',products:[p],offers:visible(data.offers).filter(o=>o.productId===p.id)}));
}
function archiveCards(rows,master,data,now=basis(data),options={}){
 return '<ul class="goods-grid goods-archive-grid'+(options.productView?' goods-library-products':'')+'">'+rows.map(e=>{
  const subject=subjects(e.products),filterSubject=goodsSubject(subject,master,data),state=core.productAggregate(e.offers,now),search=[e.title,...e.products.map(p=>p.title),...master.talents.filter(t=>filterSubject.talentIds.includes(t.id)).flatMap(t=>[t.displayName,...(t.aliases||[]).map(a=>a.name)]),...data.groups.filter(g=>subject.groupIds.includes(g.id)).map(g=>g.name)].join(' ');
  const image=e.image||(e.kind==='product'?e.products[0].image:null);
  const periods=saleGroups(e.offers),current=periods[0];
  const campaigns=visible(data.campaigns).filter(c=>e.offers.some(o=>o.campaignId===c.id));
  return '<li class="goods-card goods-archive-card" '+(options.productView?'data-goods-product-id':'data-entry-id')+'="'+e.id+'" data-filter-row="'+rowData({...filterSubject,title:search},master,{status:state.bucket,type:core.modeCode(e.offers)})+'"><a class="goods-cover '+(e.kind==='campaign'?'goods-cover-campaign':'goods-cover-single')+(image?'':' goods-cover-empty')+'" href="'+route(e)+'">'+picture(image,e.kind==='campaign'?'画像未登録':'商品画像なし')+'</a><div class="goods-archive-body"><div class="goods-card-kinds"><span class="goods-kind">'+(e.kind==='campaign'?e.products.length+'商品':options.productView?'商品':'単独商品')+'</span>'+(core.modeCode(e.offers)!=='unknown'?'<span class="goods-mode">'+escape(core.modeLabel(e.offers))+'</span>':'')+statusMarkup(e.offers,now)+'</div><h2><a href="'+route(e)+'">'+escape(e.title)+'</a></h2>'+goodsPeople(subject,master,data,2,true)+''+(current?'<p class="goods-period">'+escape(periodRange(e.offers))+'</p>':'')+'<p class="goods-price-summary"><strong>'+escape(priceSummary(e.offers))+'</strong></p>'+(options.productView&&campaigns.length?'<p class="goods-campaign-links">'+campaigns.map(c=>'<a href="/goods/campaigns/'+c.id+'/">'+escape(c.title)+'</a>').join('・')+'</p>':'')+'<a class="goods-more" href="'+route(e)+'">'+(e.kind==='campaign'?'商品を見る':'商品詳細')+' <span aria-hidden="true">→</span></a></div></li>';
 }).join('')+'</ul>';
}
function goodsCards(products,master,data,now=basis(data),options={}){
 return '<ul class="goods-grid product-grid">'+products.map(p=>{
  const offers=visible(data.offers).filter(o=>o.productId===p.id);
  const title=options.campaignTitle&&p.title.startsWith(options.campaignTitle)?p.title.slice(options.campaignTitle.length).trim():p.title;
  return '<li class="goods-card goods-product-card'+(p.image?'':' goods-product-no-image')+'" data-product-id="'+p.id+'">'+picture(p.image)+'<div class="goods-product-body">'+(options.detail?'<h1>'+escape(p.title)+'</h1>':'<h2><a href="/goods/'+p.id+'/" title="'+escape(p.title)+'">'+escape(title||p.title)+'</a></h2>')+(!options.compact?goodsPeople(p,master,data):'')+(offers.length?offers.map((o,i)=>{
   const c=visible(data.campaigns).find(c=>c.id===o.campaignId),exception=options.compact&&options.commonSaleKey&&saleKey(o)!==options.commonSaleKey;
   const link=publicUrl(o.url)?'<p><a class="feature-action" href="'+escape(o.url)+'"'+externalLinkAttrs(o.url)+'>販売サイトで確認 ↗</a></p>':'';
   const conditions='<p>'+(o.saleMode?escape(core.modeLabel([o]))+'<br>':'')+'開始：'+(goodsDate(o.startsAt)||'日時不明')+'<br>終了：'+(goodsDate(o.endsAt)||'日時不明')+'</p>'+link+(o.periodNote?'<p class="content-meta">'+escape(o.periodNote)+'</p>':'');
   return '<section class="goods-offer" data-offer-id="'+o.id+'" aria-label="販売情報">'+(!options.compact&&c?'<h3><a href="/goods/campaigns/'+c.id+'/">'+escape(c.title)+'</a></h3>':'')+(exception?'<span class="goods-kind">別の販売期間・条件</span>':'')+'<p class="goods-status" data-goods-state="'+core.status(o,now)+'">'+core.offerLabel(o,now)+'</p><p class="goods-price">'+escape(core.price(o.price))+'</p>'+(options.compact?'<details'+(exception?' open':'')+'><summary>販売期間・条件</summary>'+conditions+'</details>':conditions)+'</section>';
  }).join(''):'<p>価格・販売情報は未登録です。</p>')+'</div></li>';
 }).join('')+'</ul>';
}
function enhancement(offers,filter=false){return `<script type="application/json" id="goods-data">${inlineJson(visible(offers))}</script><script src="/assets/js/goods-core.js" defer></script><script src="/assets/js/goods.js" defer></script>${filter?filterScript:''}`;}
function notice(now){return `<p id="goods-notice" class="content-meta" role="status"></p><noscript><p>販売状態の基準：${core.date(now.toISOString())}。最新情報は販売サイトでご確認ください。</p></noscript><details class="content-help"><summary>販売状況について</summary><p>在庫を常時確認していません。期間内でも販売中とは限りません。終了した商品も記録を残しています。販売リンクは現在の購入可否を保証しません。</p></details>`;}
function goodsPage(master,data,now=basis(data)){
 const rows=entries(data);
 const form=filters(master,{dates:false,types:{preorder:'受注販売',first_come:'先着販売',mixed:'複数の販売方式',unknown:'販売方式未確認'}}).replace('<label>種類<select','<label>販売方式<select').replace('<button type="reset">','<label>販売状況<select name="status"><option value="">すべて</option><option value="active">販売中・販売予定</option><option value="ended">販売終了</option><option value="unknown">販売状況未確認</option></select></label><button type="reset">');
 return goodsFrame('グッズ','/goods/','<div class="goods-page goods-library" data-compact-catalog>'+form+notice(now)+(rows.length?archiveCards(rows,master,data,now,{library:true}):'<p class="empty-state">グッズは登録されていません。</p>')+'</div>',enhancement(data.offers,true));
}
// Keep each product in the catalogue once; its offers can reference several sales windows.
function campaignProducts(products,master,data,now,subject){
 const seriesSubject=goodsSubject(subject,master,data),seriesIds=JSON.stringify(seriesSubject.talentIds),seriesGroups=JSON.stringify([...seriesSubject.groupIds].sort());
 const allOffers=visible(data.offers),seriesState=core.productAggregate(allOffers,now).code;
 const commonIdentity=products.length&&products.every(p=>p.identityUrl===products[0].identityUrl)?products[0].identityUrl:null;
 return '<ul class="goods-grid product-grid goods-series-products">'+sortedCampaignProducts(products,allOffers).map(p=>{
  const offers=allOffers.filter(o=>o.productId===p.id).sort(compareWindows),resolved=goodsSubject(p,master,data),different=JSON.stringify(resolved.talentIds)!==seriesIds||JSON.stringify([...resolved.groupIds].sort())!==seriesGroups;
  const title=data.campaignTitle&&p.title.startsWith(data.campaignTitle)?p.title.slice(data.campaignTitle.length).trim():p.title;
  const hasImage=p.image&&(publicUrl(p.image)||(/^\/assets\/[\w./-]+$/.test(p.image)&&!p.image.split('/').includes('..')));
  const image=picture(p.image);
  const art='<div class="goods-product-art">'+image+'</div>';
  const saleUrls=[...new Set(offers.map(o=>o.url).filter(publicUrl))];
  const cardUrl=saleUrls.length===1&&offers.every(o=>o.url===saleUrls[0])?saleUrls[0]:null;
  const cardLink=cardUrl?'<a class="goods-card-sale-link" href="'+escape(cardUrl)+'"'+externalLinkAttrs(cardUrl)+' aria-label="'+escape((title||p.title)+'の販売サイトを開く')+'"><span aria-hidden="true">↗</span></a>':'';
  const rows=offers.map(o=>{
   const same=core.status(o,now)===seriesState;
   const period='<p class="goods-item-period">'+escape(periodText(o))+'</p>';
   const mode=o.saleMode?'<span class="goods-item-mode">'+escape(core.modeLabel([o]))+'</span>':'';
   const link=!cardUrl&&publicUrl(o.url)?'<a class="goods-item-sale-link" href="'+escape(o.url)+'"'+externalLinkAttrs(o.url)+'>販売サイト ↗</a>':'';
   const note=o.periodNote?'<details class="goods-item-note"><summary>販売条件の補足</summary><p>'+escape(o.periodNote)+'</p></details>':'';
   return '<div class="goods-offer goods-series-offer" data-offer-id="'+o.id+'"><div class="goods-item-meta">'+mode+'<span class="goods-status goods-item-state" data-omit-common-state'+(same?' hidden':'')+' data-goods-state="'+core.status(o,now)+'">'+escape(core.offerLabel(o,now))+'</span></div><p class="goods-price">'+escape(core.price(o.price))+'</p>'+period+link+note+'</div>';
  }).join('');
  const identity=p.identityUrl!==commonIdentity&&publicUrl(p.identityUrl)?'<a class="goods-item-source" href="'+escape(p.identityUrl)+'"'+externalLinkAttrs(p.identityUrl)+'>公式商品情報 ↗</a>':'';
  return '<li class="goods-card goods-product-card'+(hasImage?'':' goods-product-no-image')+(cardUrl?' goods-product-linked':'')+'" id="'+p.id+'" data-product-id="'+p.id+'">'+cardLink+art+'<div class="goods-product-body"><h2>'+escape(title||p.title)+'</h2>'+(different?goodsPeople(p,master,data,4,true):'')+(rows||'<p class="content-meta">販売情報未登録</p>')+identity+'</div></li>';
 }).join('')+'</ul>';
}
function campaignPage(c,master,data,now=basis(data)){
 const e=entries(data).find(e=>e.kind==='campaign'&&e.id===c.id)||{products:[],offers:[]};
 const subject=subjects(e.products);
 const commonIdentity=e.products.length&&e.products.every(p=>p.identityUrl===e.products[0].identityUrl)?e.products[0].identityUrl:null;
 const art=c.image?'<div class="goods-hero">'+picture(c.image)+'</div>':'';
 const source=publicUrl(commonIdentity)?'<a class="feature-action goods-series-source" href="'+escape(commonIdentity)+'"'+externalLinkAttrs(commonIdentity)+'>公式商品情報 ↗</a>':'';
 return goodsFrame(c.title,'/goods/campaigns/'+c.id+'/','<div class="goods-page goods-detail goods-series-detail"><nav class="breadcrumbs" aria-label="パンくずリスト"><a href="/goods/">グッズ</a> / '+escape(c.title)+'</nav><div class="goods-campaign-hero'+(c.image?' has-image':'')+'">'+art+'<section class="goods-detail-overview"><div class="goods-card-kinds"><span class="goods-kind">'+e.products.length+'商品</span>'+statusMarkup(e.offers,now)+'</div><h1>'+escape(c.title)+'</h1>'+goodsPeople(subject,master,data,4,true)+'<p class="goods-price-summary"><strong>'+escape(priceSummary(e.offers))+'</strong></p>'+(e.offers.length?'<p class="goods-series-range">'+escape(periodRange(e.offers))+'</p>':'')+source+'</section></div>'+'<section class="goods-series-list"><div class="goods-series-heading"><h2>商品一覧 <span class="content-meta">'+e.products.length+'商品</span></h2></div>'+campaignProducts(e.products,master,{...data,offers:e.offers,campaignTitle:c.title},now,subject)+'</section>'+notice(now)+'<p><a href="/goods/">← グッズ一覧へ</a></p></div>',enhancement(e.offers),{hideHeading:true});
}
function productCampaigns(p,data){return visible(data.campaigns).filter(c=>visible(data.offers).some(o=>o.productId===p.id&&o.campaignId===c.id));}
function isStandalone(p,data){const offers=visible(data.offers).filter(o=>o.productId===p.id);return !offers.length||offers.some(o=>o.campaignId===null)||!productCampaigns(p,data).length;}
function productPage(p,master,data,now=basis(data)){
 const campaigns=productCampaigns(p,data);
 if(!isStandalone(p,data)){
  const links=campaigns.map(c=>'<li><a href="/goods/campaigns/'+c.id+'/#'+p.id+'">'+escape(c.title)+'</a></li>').join('');
  const html=goodsFrame(p.title,'/goods/'+p.id+'/','<div class="goods-page goods-detail"><p>この商品の情報はシリーズページにまとめました。</p><ul>'+links+'</ul><p><a href="/goods/">← グッズ一覧へ</a></p></div>');
  const target=campaigns.length===1?'/goods/campaigns/'+campaigns[0].id+'/#'+p.id:null;
  return html.replace('</head>','<meta name="robots" content="noindex">'+(target?'<meta http-equiv="refresh" content="0;url='+target+'">':'')+'</head>').replace(/<link rel="canonical"[^>]+>/,target?'<link rel="canonical" href="https://www.jigdule.jp/goods/campaigns/'+campaigns[0].id+'/">':'');
 }
 return goodsFrame(p.title,'/goods/'+p.id+'/', '<div class="goods-page goods-detail goods-single-detail"><nav class="breadcrumbs" aria-label="パンくずリスト"><a href="/goods/">グッズ</a> / '+escape(p.title)+'</nav>'+goodsCards([p],master,{...data,offers:data.offers.filter(o=>o.campaignId===null||!campaigns.length)},now,{detail:true})+(publicUrl(p.identityUrl)?'<p><a class="feature-action" href="'+escape(p.identityUrl)+'"'+externalLinkAttrs(p.identityUrl)+'>公式の商品情報 ↗</a></p>':'')+(campaigns.length?'<h2>関連シリーズ</h2><ul>'+campaigns.map(c=>'<li><a href="/goods/campaigns/'+c.id+'/#'+p.id+'">'+escape(c.title)+'</a></li>').join('')+'</ul>':'')+notice(now)+'<p><a href="/goods/">← グッズ一覧へ</a></p></div>',enhancement(data.offers.filter(o=>o.productId===p.id)),{hideHeading:true});
}
function relatedGoods(id,master,data){const ps=relatedProducts(id,master,data),ids=new Set(ps.map(p=>p.id));const rows=entries(data).filter(e=>e.products.some(p=>ids.has(p.id)));return rows.length?`<section class="profile-section"><h2>関連グッズ</h2>${archiveCards(rows,master,data)}<p><a href="/goods/?talent=${id}">グッズ一覧へ</a></p></section>${enhancement(data.offers)}`:'';}
module.exports={isStandalone,productCampaigns,entries,productEntries,priceSummary,archiveCards,campaignPage,productPage,goodsCards,goodsPage,relatedProducts,relatedGoods};
