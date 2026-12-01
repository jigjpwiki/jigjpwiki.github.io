'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {targets,filterFeed}=require('../lib/stream-targets');
const person=(n,aff,activity='active',visibility='public')=>({id:'tal-'+String(n).padStart(6,'0'),displayName:'person'+n,visibility,activityStatus:{value:activity},affiliations:aff?[{organizationId:'org-000001',status:aff}]:[],accounts:[{service:'youtube',accountId:'UC'+String(n).padStart(22,'0')},{service:'twitch',accountId:'person'+n}]});
const master={organizations:[{id:'org-000001'}],talents:[person(1,'current'),person(2,'former'),person(3,'current','ended'),person(4,'current','terminated'),person(5,'current','active','draft'),person(6,'current','hiatus'),person(7,null),person(8,'current','unknown')]};
test('targets derive only public current affiliates with non-ended activity from stable account IDs',()=>{
 assert.deepEqual(targets(master,'youtube').map(t=>t.talentId),['tal-000001','tal-000006','tal-000008']);
 assert.deepEqual(targets(master,'twitch').map(t=>t.twitchUserLogin),['person1','person6','person8']);
 assert.throws(()=>targets(null,'youtube'),/Invalid stream talent master/);
});
test('stale feed removes former, ended, private and unknown accounts even before next poll',()=>{
 const rows=master.talents.map(t=>({youtubeid:t.accounts[0].accountId,name:'old label',title:'Test'})).concat({name:'person1',title:'no ID'});
 assert.deepEqual(filterFeed(rows,master,'youtube').map(r=>r.name),['person1','person6','person8']);
 const next=structuredClone(master);next.talents[0].affiliations[0].status='former';
 assert.deepEqual(filterFeed(rows,next,'youtube').map(r=>r.name),['person6','person8']);
});
test('duplicate account ownership fails closed',()=>{
 const next=structuredClone(master);next.talents[1].accounts[0].accountId=next.talents[0].accounts[0].accountId;
 assert.throws(()=>targets(next,'youtube'),/Ambiguous stream account owner/);
});
