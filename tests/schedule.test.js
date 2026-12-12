'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { dateKey, time, dates, link } = require('../assets/js/schedule');

test('JST date and time across UTC midnight and year boundary', () => {
  assert.equal(dateKey('2026-12-31T16:30:00Z'), '2027-01-01');
  assert.equal(time('2026-12-31T16:30:00Z'), '01:30');
  const days = dates(new Date('2026-12-31T16:30:00Z'));
  assert.equal(days.length, 9);
  assert.equal(days[0].key, '2026-12-29');
  assert.equal(days[3].key, '2027-01-01');
  assert.equal(days[8].key, '2027-01-06');
});
test('reject active, deceptive and off-platform links', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'http://youtube.com/', 'https://youtube.com.evil.test/', 'https://user:pass@youtube.com/', 'https://example.test/']) assert.equal(link(url, 'youtube'), null);
  assert.equal(link('https://www.twitch.tv/videos/123', 'twitch'), 'https://www.twitch.tv/videos/123');
});

const {simulcasts}=require('../assets/js/schedule');
const stream=(platform,minute,overrides={})=>({platform,talentId:'tal-000001',type:'stream',status:'live',date:new Date(Date.UTC(2026,11,12,12,minute)).toISOString(),url:'https://'+(platform==='youtube'?'www.youtube.com/watch?v=abc':'www.tiktok.com/@test/live'),...overrides});
test('simulcast: same owner and nearby starts combine, preserve original links and rows',()=>{
 const y=stream('youtube',5,{thumbnail:'poster'}),t=stream('tiktok',0,{faceIcon:'avatar'});const out=simulcasts([t,y]);
 assert.equal(out.length,1);assert.equal(out[0].date,y.date);assert.equal(out[0].thumbnail,'poster');assert.equal(out[0].faceIcon,'avatar');assert.deepEqual(out[0].simulcast,[y,t]);assert.equal(y.simulcast,undefined);
});
test('simulcast does not join videos, upcoming, different owners, far apart or ambiguous candidates',()=>{
 const y=stream('youtube',5);
 for(const t of [stream('tiktok',16),stream('tiktok',5,{talentId:'tal-000002'}),stream('tiktok',5,{type:'video'}),stream('tiktok',5,{status:'upcoming'}),stream('tiktok',5,{talentId:undefined}),stream('tiktok',5,{url:null})])assert.equal(simulcasts([y,t]).length,2);
 assert.equal(simulcasts([y,stream('tiktok',3),stream('tiktok',6)]).length,3);
});
test('simulcast preserves each service status and uses live if either is live',()=>{
 const y=stream('youtube',5,{status:'archive'}),t=stream('tiktok',0);
 const [row]=simulcasts([y,t]);assert.equal(row.status,'live');assert.equal(row.simulcast[0].status,'archive');
});

test('simulcast does not join across JST midnight or different visibility',()=>{
 const y=stream('youtube',0,{date:'2026-12-12T14:58:00Z'});
 assert.equal(simulcasts([y,stream('tiktok',0,{date:'2026-12-12T15:02:00Z'})]).length,2);
 assert.equal(simulcasts([y,stream('tiktok',0,{date:y.date,graduate:true})]).length,2);
});

test('simulcast retains YouTube thumbnail even when unavailable',()=>{
 const y=stream('youtube',5),t=stream('tiktok',0,{thumbnail:'other'});
 assert.equal(simulcasts([y,t])[0].thumbnail,undefined);
});
