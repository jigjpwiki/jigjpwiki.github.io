'use strict';

// Provider-independent state transition. Only verified observations may change
// records. A missing/failed check is not an offline observation.
const { dateWindow } = require('./collection');
const validLogin = /^[a-z0-9_.]{1,30}$/i;
const validRoom = /^[1-9][0-9]{0,24}$/;
const iso = ms => new Date(ms).toISOString();
const ms = value => typeof value === 'string' ? Date.parse(value) : NaN;
const time = (value, observed) => {
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  const stamp = value > 1e12 ? value : value * 1000;
  return stamp >= Date.UTC(2016, 0, 1) && stamp <= observed ? stamp : null;
};
function transition(history, streamers, observations) {
  if (![history, streamers, observations].every(Array.isArray)) throw Error('Invalid TikTok state');
  const targets = new Map(streamers.map(s => [s.tiktokUserLogin, s]));
  const rooms = new Map(), active = new Map(), seen = new Set();
  for (const old of history) {
    if (!old || !validLogin.test(old.tiktokid || '') || typeof old.roomId !== 'string' ||
        !validRoom.test(old.roomId) || rooms.has(old.roomId) ||
        !Number.isFinite(ms(old.firstSeenAt)) || !Number.isFinite(ms(old.lastLiveAt)) ||
        !Number.isFinite(ms(old.date)) || ms(old.date)>ms(old.firstSeenAt) ||
        ms(old.lastLiveAt)<ms(old.firstSeenAt) ||
        !['live','archive'].includes(old.status)) throw Error('Invalid TikTok history');
    const row = {...old};
    rooms.set(row.roomId, row);
    if (row.status === 'live') {
      if (active.has(row.tiktokid)) throw Error('Duplicate active TikTok room');
      active.set(row.tiktokid, row);
    }
  }
  function end(row, at) {
    row.status = 'archive';
    row.endedNotBefore = row.lastLiveAt;
    row.endedNotAfter = at;
    delete row.firstOfflineAt;
    active.delete(row.tiktokid);
  }
  for (const o of observations) {
    const login = o?.login, target = targets.get(login), checked = ms(o?.checkedAt);
    if (!target || seen.has(login) || !Number.isFinite(checked) ||
        !['live','offline','unknown'].includes(o.status)) throw Error('Invalid TikTok observation');
    seen.add(login);
    const old = active.get(login);
    if (old && old.talentId !== target.talentId) throw Error('TikTok account ownership changed; review required');
    if (old && checked <= ms(old.lastLiveAt)) continue;
    if (o.status === 'unknown') continue;
    if (o.status === 'offline') {
      if (!old) continue;
      if (old.firstOfflineAt && checked > ms(old.firstOfflineAt)) end(old, old.firstOfflineAt);
      else if (!old.firstOfflineAt) old.firstOfflineAt = o.checkedAt;
      continue;
    }
    if (typeof o.roomId !== 'string' || !validRoom.test(o.roomId) ||
        typeof o.title !== 'string' || o.title.length > 500) throw Error('Invalid TikTok LIVE details');
    const existing = rooms.get(o.roomId);
    if (existing && (existing.tiktokid !== login || existing.talentId !== target.talentId || existing.status !== 'live')) throw Error('Unexpected reused TikTok room');
    if (old && old.roomId !== o.roomId) end(old, o.checkedAt);
    const started = time(o.startTime, checked), created = time(o.createTime, checked);
    const row = existing || {
      roomId: o.roomId, tiktokid: login, talentId: target.talentId,
      firstSeenAt: o.checkedAt, date: iso(started ?? created ?? checked),
      timeBasis: started !== null ? 'reported_start' : created !== null ? 'room_created' : 'first_seen',
      status: 'live'
    };
    if (started !== null && started <= ms(row.firstSeenAt)) {
      row.date = iso(started); row.timeBasis = 'reported_start';
    } else if (row.timeBasis === 'first_seen' && created !== null && created <= ms(row.firstSeenAt)) {
      row.date = iso(created); row.timeBasis = 'room_created';
    }
    row.name = target.name;
    row.title = o.title.trim() || 'TikTok LIVE';
    row.lastLiveAt = o.checkedAt;
    delete row.firstOfflineAt;
    rooms.set(row.roomId, row);
    active.set(login,row);
  }
  return [...rooms.values()].sort((a,b) => a.date.localeCompare(b.date) || a.roomId.localeCompare(b.roomId));
}

function recentFeed(history, streamers, now) {
  const target = new Map(streamers.map(s => [s.tiktokUserLogin,s]));
  const { start, end } = dateWindow(now);
  return history.filter(r => target.get(r.tiktokid)?.talentId === r.talentId && ms(r.date) < end &&
    (r.status === 'live' || ms(r.date) >= start)).map(r => ({
      name: target.get(r.tiktokid).name, tiktokid: r.tiktokid, roomId:r.roomId,
      title:r.title, date:r.date, timeBasis:r.timeBasis, status:r.status, type:'stream',
      url:'https://www.tiktok.com/@'+encodeURIComponent(r.tiktokid)+(r.status==='live'?'/live':''),
      channelIcon: target.get(r.tiktokid).channelIcon || '', thumbnail:'',
      ...(r.status==='archive'?{endedNotBefore:r.endedNotBefore,endedNotAfter:r.endedNotAfter}:{})
    }));
}
module.exports = { transition, recentFeed };
