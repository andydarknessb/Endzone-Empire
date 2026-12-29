// The push services a Web Push may be sent to. Requires nothing, so sentry.js can
// use it without loading the pool (push.service.js requires that).

// The send POSTs to whatever endpoint is stored, so only a real push service is
// accepted: an https URL on one of these hosts.
const PUSH_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
];
// WNS gives each device its own hostname, e.g. wns2-par02p.notify.windows.com.
const WNS_HOST = 'notify.windows.com';

function isPushServiceEndpoint(endpoint) {
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  return PUSH_HOSTS.includes(url.hostname)
    || url.hostname === WNS_HOST
    || url.hostname.endsWith(`.${WNS_HOST}`);
}

module.exports = { isPushServiceEndpoint };
