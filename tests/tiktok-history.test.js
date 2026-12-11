'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {transition,recentFeed}=require('../lib/tiktok-history');
const roster=[{name:'Fixture',tiktokUserLogin:'fixture',talentId:'talent-fixture'}];
const now='2026-12-11T05:00:00.000Z';
const room='7717875788049812276';
const live=(checkedAt=now,roomId=room,extra={})=>({login:'fixture',status:'live',checkedAt,roomId,title:'Fixture stream',createTime:1796958017,startTime:0,...extra});
const check=(status,checkedAt)=>({login:'fixture',status,checkedAt});
const apply=(rows,...o)=>transition(rows,roster,o);
test('room ID remains an exact string, room creation is distinguished from start',()=>{
 const rows=apply([],live());
 assert.equal(rows[0].roomId,room);
 assert.equal(rows[0].date,'2026-12-11T03:00:17.000Z');
 assert.equal(rows[0].timeBasis,'room_created');
 assert.equal(recentFeed(rows,roster,new Date(now))[0].url,'https://www.tiktok.com/@fixture/live');
 const updated=apply(rows,live('2026-12-11T05:15:00.000Z',room,{startTime:1796958020}));
 assert.equal(updated.length,1);
 assert.equal(updated[0].timeBasis,'reported_start');
 assert.equal(updated[0].date,'2026-12-11T03:00:20.000Z');
});
test('unknown observations and absence do not end live; confirmed offline stores a time interval',()=>{
 const first=apply([],live());
 assert.deepEqual(apply(first),first);
 assert.deepEqual(apply(first,check('unknown','2026-12-11T05:15:00.000Z')),first);
 const pending=apply(first,check('offline','2026-12-11T05:30:00.000Z'));
 assert.equal(pending[0].status,'live');
 const ended=apply(pending,check('offline','2026-12-11T05:45:00.000Z'));
 assert.equal(ended[0].status,'archive');
 assert.equal(ended[0].endedNotBefore,now);
 assert.equal(ended[0].endedNotAfter,'2026-12-11T05:30:00.000Z');
 assert.equal(recentFeed(ended,roster,new Date(now))[0].url,'https://www.tiktok.com/@fixture');
 assert.equal(recentFeed(ended,roster,new Date('2027-01-01')).length,0);
 assert.equal(apply(ended).length,1);
});
test('live observation clears pending end, replacement room closes previous room',()=>{
 const first=apply([],live());
 const pending=apply(first,check('offline','2026-12-11T05:15:00.000Z'));
 const resumed=apply(pending,live('2026-12-11T05:30:00.000Z'));
 assert.equal(resumed[0].firstOfflineAt,undefined);
 const next=apply(resumed,live('2026-12-11T05:45:00.000Z','7717875788049812277',{createTime:0}));
 assert.equal(next.length,2);
 assert.equal(next[0].status,'archive');
 assert.equal(next[1].timeBasis,'first_seen');
});
test('invalid room and unregistered or duplicate observations fail closed',()=>{
 assert.throws(()=>apply([],live(now,Number(room))));
 assert.throws(()=>apply([],live(now,room,{login:'unknown'})));
 assert.throws(()=>apply([],live(),live()));
 assert.throws(()=>apply([],live(now,room,{title:null})));
});
test('removed roster entries are not exposed in recent feed but retained in history',()=>{
 const rows=apply([],live());
 assert.equal(recentFeed(rows,[],new Date(now)).length,0);
 assert.equal(transition(rows,[],[]).length,1);
});

test('61 synthetic accounts, two cycles, no loss of old records',()=>{
 const targets=Array.from({length:61},(_,i)=>({name:'Fixture '+i,talentId:'fixture-'+i,tiktokUserLogin:'fixture'+i}));
 const observations=targets.map((r,i)=>i%3===0?{login:r.tiktokUserLogin,status:'live',checkedAt:now,roomId:String(1000000000000000000n+BigInt(i)),title:'Fixture',createTime:1796958017}:{login:r.tiktokUserLogin,status:'offline',checkedAt:now});
 const rows=transition([],targets,observations);
 assert.equal(rows.length,21);
 const next=transition(rows,targets,targets.map(r=>({login:r.tiktokUserLogin,status:'offline',checkedAt:'2026-12-11T05:15:00.000Z'})));
 assert.equal(next.filter(r=>r.status==='live').length,21);
 const ended=transition(next,targets,targets.map(r=>({login:r.tiktokUserLogin,status:'offline',checkedAt:'2026-12-11T05:30:00.000Z'})));
 assert.equal(ended.filter(r=>r.status==='archive').length,21);
 assert.equal(recentFeed(ended,targets,new Date('2027-01-01')).length,0);
 assert.equal(transition(ended,targets,[]).length,21);
});
