'use strict';

// Shared by the browser and node:test. Calendar boundaries are always JST.
(function (root) {
  const shifted = value => new Date(new Date(value).getTime() + 9 * 3600000);
  function dateKey(value) { return shifted(value).toISOString().slice(0, 10); }
  function time(value) { return shifted(value).toISOString().slice(11, 16); }
  function dates(now = new Date()) {
    const today = shifted(now);
    return Array.from({ length: 9 }, (_, i) => {
      const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() + i - 3));
      return { key: d.toISOString().slice(0, 10), label: d.toISOString().slice(5, 10).replace('-', '/'), day: d.getUTCDay() };
    });
  }
  function link(value, platform) {
    const hosts = { youtube: ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be'],
      twitch: ['www.twitch.tv', 'twitch.tv'], tiktok: ['www.tiktok.com', 'tiktok.com'] };
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password && hosts[platform]?.includes(url.hostname) ? url.href : null;
    } catch { return null; }
  }
  // A presentation-only association. Never mutate the underlying platform records.
  // Require an unambiguous account-owner ID, stream types, valid destinations,
  // matching JST day and start times within ten minutes.
  function simulcasts(rows) {
    const allowed = row => row.type === 'stream' && ['live','archive'].includes(row.status) &&
      /^tal-\d{6}$/.test(row.talentId || '') && row.url && Number.isFinite(Date.parse(row.date));
    const youtube = rows.filter(r => r.platform === 'youtube' && allowed(r));
    const tiktok = rows.filter(r => r.platform === 'tiktok' && allowed(r));
    const matches = (a,b) => a.talentId === b.talentId && a.graduate === b.graduate &&
      dateKey(a.date) === dateKey(b.date) && Math.abs(Date.parse(a.date)-Date.parse(b.date)) <= 10*60000;
    const paired = new Map(), consumed = new Set();
    for (const y of youtube) {
      const candidates = tiktok.filter(t => matches(y,t));
      if (candidates.length !== 1) continue;
      const t = candidates[0];
      if (youtube.filter(other => matches(other,t)).length !== 1) continue;
      paired.set(y,t); consumed.add(t);
    }
    return rows.filter(r => !consumed.has(r)).map(y => {
      const t=paired.get(y);
      if (!t) return y;
      return {...y, status:y.status==='live'||t.status==='live'?'live':'archive',
        faceIcon:y.faceIcon||t.faceIcon, thumbnail:y.thumbnail||t.thumbnail,
        simulcast:[y,t]};
    }).sort((a,b)=>Date.parse(a.date)-Date.parse(b.date));
  }
  const api = { dateKey, time, dates, link, simulcasts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Schedule = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
