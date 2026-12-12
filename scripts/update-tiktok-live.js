'use strict';
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {targets}=require('../lib/stream-targets');
const {transition,recentFeed}=require('../lib/tiktok-history');
const {readJson,writeJson,saveResult}=require('../lib/collection');
const root=path.resolve(__dirname,'..');
const {loadConfig,canCollect}=require('../lib/tiktok-config');

async function main(env=process.env) {
  if(!canCollect(loadConfig())) throw Error('TikTok collection is disabled pending permission and public history review');
  const directory=path.join(root,'data');
  const master=await readJson(path.join(directory,'talents.json'),null);
  const roster=targets(master,'tiktok');
  if(roster.length>100) throw Error('TikTok target limit exceeded');
  const people=new Map(master.talents.map(t=>[t.id,t]));
  for(const r of roster) {
    const p=people.get(r.talentId);
    // Prefer an existing local profile asset; no additional remote image fetch.
    const icon=p?.profileImage?.url;
    if(typeof icon==='string' && /^\/assets\/[a-zA-Z0-9_./-]+$/.test(icon) && !icon.includes('..')) r.channelIcon=icon;
  }
  const file=path.join(directory,'tiktok_history.json');
  const old=await readJson(file,null);
  if(!Array.isArray(old)) throw Error('Missing TikTok history');
  const run=spawnSync('python3',[path.join(root,'scripts','tiktok-live-observe.py')],{
    input:JSON.stringify(roster.map(r=>r.tiktokUserLogin)),encoding:'utf8',
    env,timeout:480000,maxBuffer:1024*1024
  });
  // Forward only our strictly shaped diagnostic records, not raw library stderr.
  for(const line of (run.stderr||'').split('\n')) {
    if(!line.startsWith('TIKTOK_DIAG ')) continue;
    try {
      const d=JSON.parse(line.slice(12));
      if(!['unknown','abort','batch_failed'].includes(d.kind) ||
         typeof d.error!=='string' || !/^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(d.error)) continue;
      const record={kind:d.kind,error:d.error};
      if(Number.isInteger(d.index)&&d.index>=1&&d.index<=roster.length) {
        record.index=d.index; record.login=roster[d.index-1].tiktokUserLogin;
      }
      if(['client','is_live','room_id','room_info','close'].includes(d.stage)) record.stage=d.stage;
      if(Number.isInteger(d.http)&&d.http>=100&&d.http<=599) record.http=d.http;
      console.error('TikTok diagnostic: '+JSON.stringify(record));
    } catch {}
  }
  if(run.error || run.status!==0) {
    if(run.error) console.error('TikTok process: '+(run.error.code==='ETIMEDOUT'?'timeout':'spawn_error'));
    throw Error('TikTok observation failed; no changes applied');
  }
  let observations;
  try{observations=JSON.parse(run.stdout);}catch{throw Error('Invalid TikTok observation output');}
  if(!Array.isArray(observations)||observations.length!==roster.length) throw Error('Incomplete TikTok observation batch');
  const unknown=observations.filter(o=>o.status==='unknown').length;
  if(roster.length && unknown===roster.length) throw Error('No confirmed TikTok observations');
  const history=transition(old,roster,observations);
  const now=new Date();
  const feed=recentFeed(history,roster,now);
  await writeJson(file,history);
  await saveResult(directory,'tiktok',feed,now);
  console.log('TikTok: '+roster.length+' attempted; '+unknown+' unknown; '+feed.length+' recent; '+history.length+' retained');
}
if(require.main===module){
  if(process.argv[2]==='--status') {
    try { console.log('enabled='+canCollect(loadConfig())); }
    catch(e){console.error(e.message);process.exitCode=1;}
  } else main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
module.exports={main};
