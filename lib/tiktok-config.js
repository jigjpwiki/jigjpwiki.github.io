'use strict';
const fs = require('node:fs');
const path = require('node:path');
const keys = ['enabled', 'permissionConfirmed', 'publicHistoryApproved'];
function validateConfig(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      Object.keys(config).length !== keys.length ||
      !keys.every(key => Object.hasOwn(config,key) && typeof config[key] === 'boolean')) {
    throw Error('Invalid TikTok LIVE configuration');
  }
  return config;
}
function loadConfig(file = path.join(__dirname, '..', 'scripts', 'tiktok-live-config.json')) {
  return validateConfig(JSON.parse(fs.readFileSync(file,'utf8')));
}
function canCollect(config) {
  const checked = validateConfig(config);
  return keys.every(key => checked[key]);
}
module.exports = { validateConfig, loadConfig, canCollect };
