'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {validateConfig,loadConfig,canCollect}=require('../lib/tiktok-config');
const ready={enabled:true,permissionConfirmed:true,publicHistoryApproved:true};
test('collection requires all three explicit boolean decisions',()=>{
 assert.equal(canCollect(ready),true);
 for(const key of Object.keys(ready)) assert.equal(canCollect({...ready,[key]:false}),false);
});
test('missing, extra and string-valued flags fail closed',()=>{
 for(const value of [null,{},[],{...ready,enabled:'true'},{...ready,extra:true}, {enabled:true,permissionConfirmed:true}]) {
   assert.throws(()=>validateConfig(value));
   assert.throws(()=>canCollect(value));
 }
});
test('repository configuration is valid',()=>{
 assert.equal(typeof canCollect(loadConfig()),'boolean');
});
