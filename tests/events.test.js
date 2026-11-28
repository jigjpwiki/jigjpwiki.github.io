'use strict';
// Business-rule examples use an immutable baseline; current masters are checked separately.
const historicalRoot=require('./fixtures/historical-root.cjs')();
const test=require('node:test'),assert=require('node:assert/strict');
const {loadTalents}=require('../lib/talents');const {loadCatalog,publicCatalog}=require('../lib/catalog');
const {loadEvents,validateEvents,projectEvents}=require('../lib/feature-data');const {timeLabel,eventPage}=require('../lib/feature-pages');
const t=loadTalents(historicalRoot),c=publicCatalog(loadCatalog(t,historicalRoot));const model=()=>{const m=loadEvents(t,c,historicalRoot);return {media:structuredClone(m.media),events:structuredClone({schemaVersion:2,events:m.events})};};
const check=m=>validateEvents(t,c,m.media,m.events);
const bad=mutate=>{const m=model();mutate(m);assert.throws(()=>check(m));};
test('verified events use performer/profile links and actual broadcast ID without changing anniversaries',()=>{const m=model();assert.equal(m.events.events.length,5);assert.equal(m.events.events[0].talentIds.length,8);assert.equal(m.events.events[1].type,'special');assert.equal(m.media.videos[0].youtubeId,'-kR7Kqqy6Vs');assert.equal(check(m).events[1].timing,'actual');});
test('event and media validation rejects dangling IDs, duplicate videos, unsafe URLs, evidence/registry gaps and reversed periods',()=>{
 bad(m=>m.events.events[0].talentIds=['tal-999999']);bad(m=>m.events.events[0].groupIds=['group-999999']);bad(m=>m.events.events[0].organizerIds=['org-999999']);bad(m=>m.events.events[0].videoIds=['abcdefghijk']);bad(m=>m.media.videos.push(structuredClone(m.media.videos[0])));bad(m=>m.events.events[0].announcementUrl='javascript:alert(1)');bad(m=>m.events.events[0].announcementUrl='https://example.com/?token=private');bad(m=>m.events.events[0].sourceRefs=['src-missing']);bad(m=>m.events.events[0].ends.value='2020-01-01T00:00:00Z');bad(m=>m.events.events[0].privateNotes='secret');
 const m=model();assert.throws(()=>validateEvents(t,c,m.media,m.events,{version:1,issued:[]}),/unissued/);
});
test('relay slots support distinct performers, unknown times, archive links and validate against event period',()=>{
 const m=model(),e=m.events.events[1];e.type='relay';const slot={id:'slot-000001',title:'出演枠',starts:{precision:'unknown',value:null},ends:{precision:'unknown',value:null},talentIds:e.talentIds,videoIds:e.videoIds,streamUrls:[]};e.slots=[slot,{...structuredClone(slot),id:'slot-000002',talentIds:[t.talents[0].id]}];assert.equal(check(m).events[1].slots.length,2);
 slot.starts={precision:'instant',value:'2020-01-01T00:00:00Z'};assert.throws(()=>check(m),/outside/);slot.starts={precision:'instant',value:'2030-01-01T00:00:00Z'};assert.throws(()=>check(m),/outside/);
});
test('unknown/month/date times do not imply midnight, JST is explicit, draft sources never enter public projection',()=>{
 assert.match(timeLabel({precision:'instant',value:'2026-12-31T15:00:00Z'}),/2027\/01\/01.*00:00.*JST/);assert.match(timeLabel({precision:'date',value:'2026-12-26'}),/時刻未定/);assert.match(timeLabel({precision:'month',value:'2026-12'}),/日付未定/);assert.match(timeLabel({precision:'unknown',value:null}),/日時不明/);
 const m=model();m.events.events[1].visibility='draft';const data=projectEvents(check(m));assert.equal(data.events.length,4);assert.equal(data.videos.length,0);assert(!('sources' in data));
});
test('event pages escape untrusted text, retain availability history and have real internal destinations',()=>{const m=model(),e=m.events.events[1];e.title='<script>bad()</script>';m.media.videos[0].availability='unavailable';const data=projectEvents(check(m));const html=eventPage(e,t,data);assert.doesNotMatch(html,/<script>bad/);assert.match(html,/&lt;script&gt;/);assert.match(html,/現在の視聴不可/);assert.match(html,/\/talents\/tal-000036\//);});

test('optional event thumbnails validate and appear in both public card and detail without leaking drafts',()=>{
 const m=model(),e=m.events.events[0];e.thumbnailUrl='https://images.example/event.jpg';
 const data=projectEvents(check(m));const {eventCards}=require('../lib/feature-pages');
 assert.match(eventCards(data.events,t),/class="content-thumbnail event-cover"/);assert.match(eventCards(data.events,t),/src="https:\/\/images.example\/event.jpg"/);assert.match(eventPage(e,t,data),/event-cover-detail/);
 e.visibility='draft';assert(!projectEvents(check(m)).events.some(row=>row.id===e.id));
 for(const url of ['javascript:alert(1)','http://images.example/event.jpg','https://images.example/event.jpg?token=secret'])bad(m=>{m.events.events[0].thumbnailUrl=url;});
});

test('event list date tiles respect JST and unknown precision, performers use shared avatars',()=>{const {eventCards,eventDateTile}=require('../lib/feature-pages');assert.match(eventDateTile({precision:'instant',value:'2026-12-31T15:00:00Z'}),/2027年/);assert.match(eventDateTile({precision:'month',value:'2026-12'}),/日付未定/);assert.match(eventDateTile({precision:'unknown',value:null}),/未定/);const m=model(),e=m.events.events[0];const html=eventCards([e],t);assert.match(html,/event-date-tile/);assert.match(html,/avatar-stack-more[^>]*>\+4</);});
test('timeline sorts recorded starts, keeps unknown dates last and omits empty slots',()=>{const {eventTimeline}=require('../lib/feature-pages');const base={title:'出演枠',ends:{precision:'unknown',value:null},talentIds:[],videoIds:[],streamUrls:[]};const slots=[{...base,id:'slot-000003',starts:{precision:'unknown',value:null}},{...base,id:'slot-000002',starts:{precision:'instant',value:'2026-12-26T10:00:00Z'}},{...base,id:'slot-000001',starts:{precision:'instant',value:'2026-12-26T09:00:00Z'}}];const html=eventTimeline(slots,t,{videos:[]});assert(html.indexOf('slot-000001')<html.indexOf('slot-000002'));assert(html.indexOf('slot-000002')<html.indexOf('slot-000003'));assert.match(html,/日時不明/);assert.equal(eventTimeline([],t,{videos:[]}), '');});

test('event date ranges use JST calendar dates without repeated dates or timezone suffixes',()=>{const {eventDateRange,eventFee}=require('../lib/feature-pages');const t=value=>({precision:'instant',value}),unknown={precision:'unknown',value:null};const a=t('2026-12-26T09:00:00Z'),b=t('2026-12-26T11:00:00Z'),c=t('2026-12-26T16:00:00Z');assert.match(eventDateRange(a,b),/>2026\/12\/26 18:00<\/time>.*>20:00<\/time>/);assert.match(eventDateRange(a,b,true),/>18:00<\/time>.*>20:00<\/time>/);assert.match(eventDateRange(a,c,true),/>2026\/12\/27 01:00<\/time>/);assert.doesNotMatch(eventDateRange(a,b),/JST/);assert.match(eventDateRange({precision:'date',value:'2026-12-26'},unknown),/時刻未定/);assert.match(eventDateRange(unknown,unknown),/日時不明/);assert.equal(eventFee({amount:8500,currency:'JPY'}),'8,500円');assert.equal(eventFee({amount:10,currency:'USD'}),'10 USD');});

test('event players accept only concrete HTTPS YouTube IDs, deduplicate and keep direct links',()=>{
 const {eventYoutubeId,eventStreamCards}=require('../lib/feature-pages'),id='cCaF5xDZ8Lc';
 for(const url of ['https://youtube.com/live/'+id,'https://www.youtube.com/watch?v='+id,'https://youtu.be/'+id,'https://m.youtube.com/shorts/'+id,'https://www.youtube.com/embed/'+id])assert.equal(eventYoutubeId(url),id);
 for(const url of ['http://youtube.com/live/'+id,'https://youtube.com.evil.test/watch?v='+id,'https://youtube.com/@channel/live','https://youtube.com/playlist?list='+id,'https://evil.test/'+id,'https://x@youtube.com/live/'+id,'https://youtube.com:444/live/'+id,'javascript:alert(1)'])assert.equal(eventYoutubeId(url),null);
 const media={videos:[{youtubeId:id,title:'<unsafe>',visibility:'public',availability:'public'}]};
 const html=eventStreamCards({videoIds:[id],streamUrls:['https://youtu.be/'+id,'https://example.com/live']},media);
 assert.equal((html.match(/data-event-player=/g)||[]).length,1);assert.match(html,/&lt;unsafe&gt;/);assert.doesNotMatch(html,/<unsafe>|event-player-trigger|autoplay=1/);assert.equal((html.match(/<iframe /g)||[]).length,1);assert.match(html,/src="https:\/\/www\.youtube-nocookie\.com\/embed\/cCaF5xDZ8Lc\?autoplay=0&amp;playsinline=1"/);assert.match(html,/loading="lazy"/);assert.match(html,/target="_blank" rel="noopener noreferrer"/);assert.match(html,/https:\/\/example.com\/live/);
 assert.match(eventStreamCards({videoIds:[],streamUrls:['https://youtube.com/live/'+id]},{videos:[]}),/data-event-player="cCaF5xDZ8Lc"/);
 media.videos[0].availability='unavailable';const missing=eventStreamCards({videoIds:[id],streamUrls:['https://youtu.be/'+id]},media);assert.doesNotMatch(missing,/data-event-player=|<iframe/);assert.match(missing,/現在の視聴不可/);
});

test('event detail chooses a player-first layout only for one playable online video without slots',()=>{
 const m=model(),base=m.events.events[1],id='cCaF5xDZ8Lc';
 const media={videos:[{youtubeId:id,title:'Video title',visibility:'public',availability:'public'}],groups:[]};
 const e={...base,format:'online',slots:[],videoIds:[id],streamUrls:['https://youtu.be/'+id],thumbnailUrl:'https://i.ytimg.com/vi/'+id+'/maxresdefault.jpg'};
 const page=eventPage(e,t,media);
 assert.match(page,/data-event-layout="stream"/);assert.doesNotMatch(page,/event-cover-detail/);
 assert.equal((page.match(/<iframe /g)||[]).length,1);assert.doesNotMatch(page,/<h3>Video title<\/h3>/);
 assert(page.indexOf('event-primary-stream')<page.indexOf('出演タレント'));
 assert.match(page,/event-primary-context/);
 assert.match(page,/event-primary-stream" aria-label="配信・アーカイブ"><ul/);
 assert.doesNotMatch(page,/event-primary-stream-title/);
 const compact={...e,lineupComplete:true,talentIds:e.talentIds.slice(0,1),organizerIds:[],relatedOrganizationIds:['org-000002'],groupIds:[],fee:{amount:null,currency:null,note:null}};
 assert.match(eventPage(compact,t,media),/class="event-primary-info"/);
 assert.doesNotMatch(eventPage({...compact,lineupComplete:false},t,media),/class="event-primary-info"/);
 assert.match(page,/autoplay=0/);assert.match(page,/公式サイト・告知/);
 assert.match(eventPage({...e,thumbnailUrl:'https://images.example/key.jpg'},t,media),/event-primary-cover/);
 for(const format of ['onsite','hybrid','unknown']){
  const html=eventPage({...e,format},t,media);assert.match(html,/data-event-layout="standard"/);assert.match(html,/event-cover-detail/);assert.doesNotMatch(html,/event-primary-context|event-primary-info/);
 }
 assert.match(eventPage({...e,streamUrls:['https://example.com/live']},t,media),/data-event-layout="standard"/);
 assert.match(eventPage({...e,streamUrls:['https://youtu.be/abcdefghijk']},t,media),/data-event-layout="standard"/);
 const slot={id:'slot-000001',title:'出演枠',starts:e.starts,ends:e.ends,talentIds:e.talentIds,videoIds:[],streamUrls:[]};
 const relay=eventPage({...e,type:'relay',slots:[slot]},t,media);
 assert.match(relay,/data-event-layout="timeline"/);assert(relay.indexOf('event-timeline-title')<relay.indexOf('event-detail-columns'));
 media.videos[0].availability='unavailable';const unavailable=eventPage(e,t,media);assert.match(unavailable,/data-event-layout="standard"/);assert.doesNotMatch(unavailable,/<iframe/);
});
