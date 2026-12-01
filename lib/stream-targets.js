'use strict';
// The talent master is authoritative for scheduled polling. Never infer an
// account from a name, an old streamer list or a former affiliation.
const valid = {youtube: /^UC[\w-]{22}$/, twitch: /^[a-z0-9_]{1,25}$/i, tiktok: /^[a-z0-9_.]{1,30}$/i};
const field = {youtube:'youtubeChannelId',twitch:'twitchUserLogin',tiktok:'tiktokUserLogin'};
function eligible(t, organizations){
  return t && t.visibility!=='draft'&&!t.profileHidden&&!['ended','retired','terminated'].includes(t.activityStatus?.value)
    && t.affiliations?.some(a=>a.status==='current'&&organizations.has(a.organizationId));
}
function targets(master, service){
  if(!Array.isArray(master?.talents)||!Array.isArray(master?.organizations)||!Object.hasOwn(valid,service))throw Error('Invalid stream talent master');
  const orgs=new Set(master.organizations.map(o=>o.id)), owners=new Map(), selected=new Map();
  for(const t of master.talents){
    if(!Array.isArray(t.accounts))throw Error('Invalid stream talent accounts');
    for(const a of t.accounts){
      if(a.service!==service||!valid[service].test(a.accountId||''))continue;
      const id=service==='youtube'?a.accountId:a.accountId.toLowerCase();
      if(owners.has(id)&&owners.get(id)!==t.id)throw Error('Ambiguous stream account owner');
      owners.set(id,t.id);
      if(eligible(t,orgs))selected.set(id,{name:t.displayName,[field[service]]:id,talentId:t.id});
    }
  }
  return [...selected.values()];
}
function filterFeed(rows,master,service){
  if(!Array.isArray(rows))throw Error('Invalid stream feed');
  const key={youtube:'youtubeid',twitch:'twitchid',tiktok:'tiktokid'}[service];
  const roster=new Map(targets(master,service).map(t=>[t[field[service]],t]));
  return rows.flatMap(row=>{
    const raw=row?.[key];if(typeof raw!=='string')return [];
    const id=service==='youtube'?raw:raw.toLowerCase(),target=roster.get(id);
    return target?[{...row,name:target.name}]:[];
  });
}
module.exports={targets,filterFeed,eligible};
