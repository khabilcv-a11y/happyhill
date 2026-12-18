/**
 * @OnlyCurrentDoc
 * Happy Hill Tracker - Google Apps Script backend.
 * Bound to the Google Sheet that stores the data. Deploy as a Web app
 * (Execute as: Me, Who has access: Anyone) and paste the URL into js/config.js.
 * The sheet itself stays private; every read/write goes through the checks below.
 */
var DEFAULT_PASSWORD = 'NK@12345';
var SESSION_SECONDS = 43200;          // 12 hours; sessions are signed tokens, so they survive page refreshes and cache clean-ups
var MAX_FAILS = 5;                    // failed sign-ins before a 15 minute lock

var STAFF = ['district', 'admin', 'superadmin'];

var T = {
  users:      { sheet: 'Users', prefix: 'U', cols: ['id', 'name', 'email', 'role', 'collegeId', 'homeId', 'active', 'passHash', 'salt', 'mustChange'], bool: ['active', 'mustChange'] },
  colleges:   { sheet: 'Colleges', prefix: 'C', cols: ['id', 'name', 'coordinator', 'phone', 'email', 'homeId', 'target'], num: ['target'] },
  homes:      { sheet: 'Homes', prefix: 'H', cols: ['id', 'name', 'head', 'phone', 'email', 'collegeId'] },
  activities: { sheet: 'Activities', prefix: 'A', cols: ['id', 'title', 'desc', 'collegeId', 'homeId', 'planned', 'actual', 'status', 'wf', 'coordinator', 'outcome', 'evidence', 'challenges', 'nextAction', 'followUp', 'homeConfirmed', 'updatedBy', 'updatedAt', 'history'], bool: ['followUp', 'homeConfirmed'], json: ['history'] },
  followups:  { sheet: 'Followups', prefix: 'F', cols: ['id', 'activityId', 'reason', 'action', 'owner', 'due', 'done'], bool: ['done'] },
  mous:       { sheet: 'MoUs', prefix: 'M', cols: ['id', 'collegeId', 'homeId', 'start', 'end', 'renewal', 'history'], json: ['history'] },
  meetings:   { sheet: 'Meetings', prefix: 'E', cols: ['id', 'title', 'type', 'date', 'time', 'venue', 'agenda', 'collegeIds', 'homeIds', 'status', 'minutes', 'actions', 'seriesId', 'createdBy', 'createdAt'] },
  files:      { sheet: 'Files', prefix: 'X', cols: ['id', 'kind', 'activityId', 'meetingId', 'collegeId', 'homeId', 'name', 'mime', 'size', 'driveId', 'thumbId', 'caption', 'consent', 'status', 'uploadedBy', 'uploadedAt', 'approvedBy'], bool: ['consent'], num: ['size'] },
  updates:    { sheet: 'Updates', prefix: 'P', cols: ['id', 'at', 'type', 'text', 'collegeIds', 'homeIds', 'actor'] },
  resources:  { sheet: 'Resources', prefix: 'D', cols: ['id', 'title', 'kind', 'url'] },
  requests:   { sheet: 'Requests', prefix: 'Q', cols: ['id', 'collegeId', 'homeId', 'type', 'title', 'details', 'specifics', 'priority', 'neededBy', 'activityId', 'status', 'raisedBy', 'raisedRole', 'createdAt', 'updatedAt', 'closedBy', 'closedAt', 'closeNote'] },
  pledges:    { sheet: 'GiftPledges', prefix: 'GP', cols: ['id', 'ref', 'createdAt', 'name', 'phone', 'email', 'city', 'message', 'showName', 'lines', 'total', 'status', 'remarks', 'paidAmount', 'paidOn', 'paidRef', 'thanked', 'thankedAt', 'updatedBy', 'updatedAt'], bool: ['showName', 'thanked'], num: ['total', 'paidAmount'], json: ['lines', 'remarks'] },
  messages:   { sheet: 'Messages', prefix: 'G', cols: ['id', 'requestId', 'by', 'role', 'at', 'kind', 'text'] }
};
var REQ_TYPES = ['Material', 'Session', 'Intervention', 'Attention', 'Other'];
var MEETING_TYPES = ['Quarterly review', 'Monthly assessment', 'Other'];
var MEETING_STATUS = ['Scheduled', 'Held', 'Cancelled'];
var ACT_STATUS = ['Planned', 'Ongoing', 'Completed', 'Postponed', 'On Hold'];
var FILE_MAX = 5.5 * 1024 * 1024;            // 5.5 MB per file (photos are shrunk by the browser before upload)
var PHOTO_MIME = ['image/jpeg', 'image/png', 'image/webp'];
var DOC_MIME = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/plain'].concat(PHOTO_MIME);
function isAdminRole_(r) { return r === 'admin' || r === 'superadmin'; }
function splitIds_(s) { return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return x; }); }
var LOG_COLS = ['t', 'user', 'role', 'action', 'detail'];
var SETTINGS_COLS = ['key', 'value'];

/* ------------------------------------------------------------------ */
/* Web app entry points                                                */
/* ------------------------------------------------------------------ */
function doGet() { return json_({ ok: true, service: 'Happy Hill Tracker API' }); }

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    return json_(route_(req));
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function route_(req) {
  var a = req.action;
  if (a === 'login') return login_(req);
  if (a === 'giftStats') return giftStats_();                                   // public: what is pledged, and the Wall of Hearts
  if (a === 'giftPledge') return withLock_(function () { return giftPledge_(req); });   // public: a contributor's pledge
  var user = auth_(req.token);
  if (a === 'giftList') return giftList_(user);
  if (a === 'giftUpdate') return withLock_(function () { return giftUpdate_(user, req); });
  if (a === 'giftThank') return withLock_(function () { return giftThank_(user, req); });
  if (a === 'giftSendPay') return withLock_(function () { return giftSendPay_(user, req); });
  if (a === 'giftPaySave') return withLock_(function () { return giftPaySave_(user, req); });
  if (a === 'bootstrap') return { ok: true, user: publicUser_(user), data: bootstrap_(user) };
  if (a === 'logout') { addLog_(user, 'Signed out', ''); return { ok: true }; }
  if (a === 'changePassword') return changePassword_(user, req);
  if (a === 'resetPassword') return resetPassword_(user, req);
  if (a === 'save') return withLock_(function () { return save_(user, req); });
  if (a === 'upload') return withLock_(function () { return upload_(user, req); });
  if (a === 'fileData') return fileData_(user, req);
  if (a === 'fileStatus') return withLock_(function () { return fileStatus_(user, req); });
  if (a === 'fileDelete') return withLock_(function () { return fileDelete_(user, req); });
  throw new Error('Unknown action');
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ------------------------------------------------------------------ */
/* Authentication                                                      */
/* ------------------------------------------------------------------ */
function hash_(salt, pw) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pw, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}
function newSalt_() { return Utilities.getUuid().replace(/-/g, ''); }

function login_(req) {
  var email = String(req.email || '').trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  var failKey = 'f_' + email;
  if (Number(cache.get(failKey) || 0) >= MAX_FAILS) throw new Error('Too many attempts. Try again in 15 minutes.');
  var user = readAll_('users').filter(function (u) { return u.email.toLowerCase() === email; })[0];
  if (!user || !user.active || hash_(user.salt, String(req.password || '')) !== user.passHash) {
    cache.put(failKey, String(Number(cache.get(failKey) || 0) + 1), 900);
    Utilities.sleep(400);
    throw new Error('Incorrect email or password');
  }
  cache.remove(failKey);
  var token = makeToken_(user);
  addLog_(user, 'Signed in', '');
  return { ok: true, token: token, mustChange: !!user.mustChange, user: publicUser_(user) };
}

/* Sessions are signed tokens (HMAC), not cache entries, so a refresh or a cache clean-up never logs anyone out.
   A token stops working when it expires, when the user is disabled, or when their password changes or is reset. */
function secret_() {
  var props = PropertiesService.getScriptProperties(), s = props.getProperty('HH_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('HH_SECRET', s); }
  return s;
}
function sign_(payload) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_())); }
function makeToken_(user) {
  var p64 = Utilities.base64EncodeWebSafe(user.id + '|' + (Date.now() + SESSION_SECONDS * 1000) + '|' + String(user.passHash).slice(0, 10));
  return p64 + '.' + sign_(p64);
}
function auth_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 2 || sign_(parts[0]) !== parts[1]) throw new Error('AUTH');
  var f = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString().split('|');
  if (Number(f[1]) < Date.now()) throw new Error('AUTH');
  var user = readAll_('users').filter(function (u) { return u.id === f[0]; })[0];
  if (!user || !user.active || String(user.passHash).slice(0, 10) !== f[2]) throw new Error('AUTH');
  return user;
}

function publicUser_(u) { return { id: u.id, name: u.name, email: u.email, role: u.role, collegeId: u.collegeId, homeId: u.homeId, active: u.active, mustChange: u.mustChange }; }

function changePassword_(user, req) {
  var np = String(req.newPassword || '');
  if (np.length < 8) throw new Error('New password must be at least 8 characters');
  if (np === DEFAULT_PASSWORD) throw new Error('Choose a password different from the default');
  if (hash_(user.salt, String(req.oldPassword || '')) !== user.passHash) throw new Error('Current password is incorrect');
  return withLock_(function () {
    var salt = newSalt_();
    var newHash = hash_(salt, np);
    updateUser_(user.id, { salt: salt, passHash: newHash, mustChange: false });
    addLog_(user, 'Changed own password', '');
    return { ok: true, token: makeToken_({ id: user.id, passHash: newHash }) };   // the old token stops working, so hand back a fresh one
  });
}

function resetPassword_(actor, req) {
  if (['admin', 'superadmin'].indexOf(actor.role) < 0) throw new Error('Not allowed');
  return withLock_(function () {
    var target = readAll_('users').filter(function (u) { return u.id === req.userId; })[0];
    if (!target) throw new Error('User not found');
    if (target.role === 'superadmin' && actor.role !== 'superadmin') throw new Error('Not allowed');
    var salt = newSalt_();
    updateUser_(target.id, { salt: salt, passHash: hash_(salt, DEFAULT_PASSWORD), mustChange: true });
    addLog_(actor, 'Reset password', target.name);
    return { ok: true };
  });
}

function updateUser_(id, patch) {
  var row = findRow_('users', id), t = T.users, sh = sheet_('users');
  var cur = rowObj_(t, sh.getRange(row, 1, 1, t.cols.length).getValues()[0]);
  Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
  writeRow_('users', row, cur);
}

/* ------------------------------------------------------------------ */
/* Reading data (scoped to the signed-in user)                         */
/* ------------------------------------------------------------------ */
function bootstrap_(user) {
  var d = {
    colleges: readAll_('colleges'), homes: readAll_('homes'), activities: readAll_('activities'), followups: readAll_('followups'),
    mous: readAll_('mous'), meetings: readAll_('meetings'), files: readAll_('files'), updates: readAll_('updates').slice(-300), resources: readAll_('resources'), requests: readAll_('requests'), messages: readAll_('messages'), settings: readSettings_(), users: [], logs: []
  };
  if (user.role === 'college') {
    d.colleges = d.colleges.filter(function (c) { return c.id === user.collegeId; });
    d.homes = d.homes.filter(function (h) { return h.collegeId === user.collegeId; });
    d.activities = d.activities.filter(function (a) { return a.collegeId === user.collegeId; });
    d.mous = d.mous.filter(function (m) { return m.collegeId === user.collegeId; });
  } else if (user.role === 'home') {
    d.homes = d.homes.filter(function (h) { return h.id === user.homeId; });
    d.colleges = d.colleges.filter(function (c) { return c.homeId === user.homeId; });
    d.activities = d.activities.filter(function (a) { return a.homeId === user.homeId; });
    d.mous = d.mous.filter(function (m) { return m.homeId === user.homeId; });
  }
  if (user.role === 'college' || user.role === 'home') {
    d.meetings = d.meetings.filter(function (m) { return meetingHas_(m, user); });
    d.updates = d.updates.filter(function (u) { return user.role === 'college' ? splitIds_(u.collegeIds).indexOf(user.collegeId) >= 0 : splitIds_(u.homeIds).indexOf(user.homeId) >= 0; });
  }
  var mmap = {};
  d.meetings.forEach(function (m) { mmap[m.id] = m; });
  d.files = d.files.filter(function (f) { return f.status !== 'Deleted' && canViewFile_(user, f, mmap); }).map(function (f) { delete f.driveId; delete f.thumbId; return f; });
  d.updates.reverse();
  var ids = {};
  d.activities.forEach(function (a) { ids[a.id] = true; });
  d.followups = d.followups.filter(function (f) { return ids[f.activityId]; });
  d.requests = d.requests.filter(function (r) { return canSeeRequest_(user, r); });
  var rids = {};
  d.requests.forEach(function (r) { rids[r.id] = true; });
  d.messages = d.messages.filter(function (m) { return rids[m.requestId]; });
  if (user.role === 'admin' || user.role === 'superadmin') d.users = readAll_('users').map(publicUser_);
  if (user.role === 'superadmin') d.logs = readLogs_(500);
  return d;
}

/* ------------------------------------------------------------------ */
/* Writing data                                                        */
/* ------------------------------------------------------------------ */
function save_(user, req) {
  var key = req.table, t = T[key];
  if (!t || key === 'pledges') throw new Error('Unknown table');       // gift pledges only change through giftUpdate
  var incoming = req.row || {}, isNew = !!req.isNew, existing = null, row = 0;
  if (!isNew) {
    row = findRow_(key, incoming.id);
    existing = rowObj_(t, sheet_(key).getRange(row, 1, 1, t.cols.length).getValues()[0]);
  }
  var out = authorize_(user, key, existing, incoming);
  var action;
  if (isNew) { out.id = nextId_(key); row = sheet_(key).getLastRow() + 1; action = 'Created'; }
  else { out.id = existing.id; action = 'Edited'; }
  writeRow_(key, row, out);
  if (key === 'messages') touchRequest_(out.requestId, out.at);
  if (key === 'requests' && existing) {
    action = out.status === 'Closed' ? 'Closed' : existing.status === 'Closed' ? 'Reopened' : 'Started';
    addStatusMessage_(out, user);
  }

  saveHooks_(user, key, existing, out);
  var label = String(out.title || out.name || out.reason || out.quarter || out.text || out.id).slice(0, 80);
  if (key === 'activities' && existing && existing.wf !== out.wf) action = { Submitted: 'Submitted', Verified: 'Verified', Returned: 'Returned', Draft: 'Edited' }[out.wf] || 'Edited';
  if (key === 'activities' && existing && !existing.homeConfirmed && out.homeConfirmed) action = 'Home confirmed';
  if (key === 'followups' && existing && !existing.done && out.done) action = 'Closed';
  if (key === 'users' && existing && existing.active !== out.active) action = out.active ? 'Enabled' : 'Disabled';
  addLog_(user, action + ' ' + singular_(key), out.id + ' ' + label);
  return { ok: true, row: key === 'users' ? publicUser_(out) : out };
}

function singular_(k) { return { requests: 'request', messages: 'message', users: 'user', colleges: 'college', homes: 'welfare home', activities: 'activity', followups: 'follow-up', mous: 'MoU', meetings: 'meeting', resources: 'resource' }[k]; }

function authorize_(user, key, existing, inc) {
  var role = user.role, isStaff = STAFF.indexOf(role) >= 0, now = today_();
  var out = {};
  T[key].cols.forEach(function (c) { out[c] = inc[c] != null ? inc[c] : (existing ? existing[c] : ''); });

  var isAdmin = isAdminRole_(role);
  if (key === 'activities') {
    function copyOf(o) { var k = {}; Object.keys(o).forEach(function (x) { k[x] = o[x]; }); return k; }
    if (role === 'college') {
      if (!existing) {
        if (inc.collegeId !== user.collegeId) throw new Error('Not allowed: other college');
        if (['Draft', 'Submitted'].indexOf(out.wf) < 0) throw new Error('Not allowed: review state');
        out.homeConfirmed = false;
      } else {
        if (existing.collegeId !== user.collegeId) throw new Error('Not allowed: other college');
        if (['Draft', 'Returned'].indexOf(existing.wf) >= 0) {
          if (inc.collegeId !== user.collegeId) throw new Error('Not allowed: other college');
          if (['Draft', 'Returned', 'Submitted'].indexOf(out.wf) < 0) throw new Error('Not allowed: review state');
          out.homeConfirmed = existing.homeConfirmed;
        } else {
          // Submitted or Verified: the details are locked, but the coordinator can move the status on (for example to Completed).
          if (ACT_STATUS.indexOf(inc.status) < 0) throw new Error('Choose a valid status');
          var kc = copyOf(existing);
          if (inc.status !== existing.status) {
            kc.status = inc.status;
            if (inc.status === 'Completed') {
              kc.actual = /^\d{4}-\d{2}-\d{2}$/.test(String(inc.actual || '')) ? String(inc.actual) : now;
              var oc = String(inc.outcome || '').trim() || String(existing.outcome || '').trim();
              if (!oc) throw new Error('Add a short outcome before marking it completed');
              kc.outcome = oc.slice(0, 2000);
            }
            if (existing.wf === 'Verified') { kc.wf = 'Submitted'; kc.homeConfirmed = false; }   // a change after verification needs verifying again
          }
          kc.history = inc.history || existing.history;
          out = kc;
        }
      }
    } else if (role === 'home') {
      if (!existing || existing.homeId !== user.homeId || existing.wf !== 'Submitted') throw new Error('Not allowed');
      var keep = copyOf(existing);
      keep.homeConfirmed = true; keep.history = inc.history || existing.history;
      out = keep;
    } else if (role === 'district') {
      if (!existing || existing.wf !== 'Submitted' || ['Verified', 'Returned'].indexOf(inc.wf) < 0) throw new Error('The District can verify or return submitted activities only');
      var kd = copyOf(existing);
      kd.wf = inc.wf; kd.history = inc.history || existing.history;
      out = kd;
    } else if (!isAdmin) throw new Error('Not allowed');
    var c = readAll_('colleges').filter(function (x) { return x.id === out.collegeId; })[0];
    if (!c) throw new Error('College not found');
    out.homeId = c.homeId;
    out.updatedBy = user.name; out.updatedAt = now;
    return out;
  }
  if (key === 'requests') {
    var nowIso = new Date().toISOString();
    if (!existing) {
      if (role === 'college') throw new Error('Colleges attend requests; your welfare home or the District raises them');
      var cols = readAll_('colleges'), col;
      if (role === 'home') col = cols.filter(function (c) { return c.homeId === user.homeId; })[0];
      else col = cols.filter(function (c) { return c.id === inc.collegeId; })[0];
      if (!col) throw new Error('College not found');
      var title = String(inc.title || '').trim(), details = String(inc.details || '').trim();
      if (!title || !details) throw new Error('Subject and details are required');
      if (REQ_TYPES.indexOf(inc.type) < 0) throw new Error('Choose a type of request');
      return {
        id: '', collegeId: col.id, homeId: col.homeId, type: inc.type, title: title.slice(0, 120), details: details.slice(0, 2000),
        specifics: String(inc.specifics || '').trim().slice(0, 200), priority: inc.priority === 'Urgent' ? 'Urgent' : 'Normal',
        neededBy: String(inc.neededBy || ''), activityId: String(inc.activityId || ''), status: 'Open',
        raisedBy: user.name, raisedRole: role, createdAt: nowIso, updatedAt: nowIso, closedBy: '', closedAt: '', closeNote: ''
      };
    }
    if (!canSeeRequest_(user, existing)) throw new Error('Not allowed');
    var to = inc.status;
    if (['Open', 'In progress', 'Closed'].indexOf(to) < 0 || to === existing.status) throw new Error('No change to make');
    if (to === 'In progress' && existing.status !== 'Open') throw new Error('Only an open request can be started');
    var provider = role === 'college' || isAdmin;      // the college (or Admin) attends a request; the District only oversees
    if (to === 'In progress' && !provider) throw new Error('Only the college or Admin can start work on a request');
    if (to === 'Closed' && !provider && !(role === 'home' && existing.raisedRole === 'home')) throw new Error('Only the college or Admin can close this request');
    if (to === 'Open' && !provider && role !== 'district' && !(role === 'home' && existing.raisedRole === 'home')) throw new Error('Not allowed');
    var upd = {}; Object.keys(existing).forEach(function (k) { upd[k] = existing[k]; });
    upd.status = to; upd.updatedAt = nowIso;
    if (to === 'Closed') {
      var note = String(inc.closeNote || '').trim();
      if (!note) throw new Error('Add a short closing note');
      upd.closedBy = user.name; upd.closedAt = nowIso; upd.closeNote = note.slice(0, 500);
    } else if (existing.status === 'Closed') { upd.closedBy = ''; upd.closedAt = ''; upd.closeNote = ''; }
    return upd;
  }
  if (key === 'messages') {
    if (existing) throw new Error('Messages cannot be edited');
    var rq = readAll_('requests').filter(function (r) { return r.id === inc.requestId; })[0];
    if (!rq || !canSeeRequest_(user, rq)) throw new Error('Not allowed');
    var text = String(inc.text || '').trim();
    if (!text) throw new Error('Write a message first');
    return { id: '', requestId: rq.id, by: user.name, role: role, at: new Date().toISOString(), kind: 'message', text: text.slice(0, 1000) };
  }
  if (key === 'followups') {
    if (!(isAdmin || role === 'college')) throw new Error('Not allowed');
    var act = readAll_('activities').filter(function (a) { return a.id === out.activityId; })[0];
    if (!act) throw new Error('Activity not found');
    if (role === 'college' && act.collegeId !== user.collegeId) throw new Error('Not allowed: other college');
    return out;
  }
  if (key === 'users') {
    if (['admin', 'superadmin'].indexOf(role) < 0) throw new Error('Not allowed');
    if (role !== 'superadmin' && (out.role === 'superadmin' || (existing && existing.role === 'superadmin'))) throw new Error('Only the Super Admin can manage that account');
    if (['college', 'home', 'district', 'admin', 'superadmin'].indexOf(out.role) < 0) throw new Error('Invalid role');
    out.email = String(out.email).trim().toLowerCase();
    if (!out.email || !out.name) throw new Error('Name and email are required');
    var clash = readAll_('users').filter(function (u) { return u.email.toLowerCase() === out.email && (!existing || u.id !== existing.id); })[0];
    if (clash) throw new Error('That email is already in use');
    if (existing) { out.passHash = existing.passHash; out.salt = existing.salt; out.mustChange = existing.mustChange; }
    else { out.salt = newSalt_(); out.passHash = hash_(out.salt, DEFAULT_PASSWORD); out.mustChange = true; out.active = true; }
    return out;
  }
  if (key === 'meetings') {
    if (!isStaff) throw new Error('Not allowed');
    var allC = readAll_('colleges').map(function (x) { return x.id; }), allH = readAll_('homes').map(function (x) { return x.id; });
    var cIds = splitIds_(inc.collegeIds).filter(function (x) { return allC.indexOf(x) >= 0; }), hIds = splitIds_(inc.homeIds).filter(function (x) { return allH.indexOf(x) >= 0; });
    if (!cIds.length && !hIds.length) throw new Error('Choose who should attend');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(inc.date || ''))) throw new Error('Choose a date');
    var mt = MEETING_TYPES.indexOf(inc.type) >= 0 ? inc.type : 'Other';
    var ms = existing ? (MEETING_STATUS.indexOf(inc.status) >= 0 ? inc.status : existing.status) : 'Scheduled';
    var mo = existing ? JSON.parse(JSON.stringify(existing)) : { id: '', minutes: '', actions: '', createdBy: user.name, createdAt: new Date().toISOString(), seriesId: String(inc.seriesId || '').slice(0, 40) };
    mo.title = (String(inc.title || '').trim() || mt).slice(0, 120); mo.type = mt; mo.date = String(inc.date); mo.time = String(inc.time || '').slice(0, 20);
    mo.venue = String(inc.venue || '').slice(0, 160); mo.agenda = String(inc.agenda || '').slice(0, 1500);
    mo.collegeIds = cIds.join(','); mo.homeIds = hIds.join(','); mo.status = ms;
    if (isAdmin) { if (inc.minutes != null) mo.minutes = String(inc.minutes).slice(0, 6000); if (inc.actions != null) mo.actions = String(inc.actions).slice(0, 3000); }
    return mo;
  }
  // colleges, homes, mous, resources: Admin and Super Admin only
  if (!isAdmin) throw new Error('Not allowed');
  return out;
}

function meetingHas_(m, user) {
  if (STAFF.indexOf(user.role) >= 0) return true;
  if (user.role === 'college') return splitIds_(m.collegeIds).indexOf(user.collegeId) >= 0;
  if (user.role === 'home') return splitIds_(m.homeIds).indexOf(user.homeId) >= 0;
  return false;
}
function addUpdate_(user, type, text, collegeIds, homeIds) {
  try {
    writeRow_('updates', sheet_('updates').getLastRow() + 1, { id: nextId_('updates'), at: new Date().toISOString(), type: type, text: String(text).slice(0, 240), collegeIds: collegeIds || '', homeIds: homeIds || '', actor: user ? user.name : '' });
  } catch (e) { }
}
function fmtDate_(d) { var p = String(d).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : d; }
function saveHooks_(user, key, existing, out) {
  if (key === 'activities' && existing) {
    if (existing.wf !== out.wf && (out.wf === 'Verified' || out.wf === 'Returned')) addUpdate_(user, 'activity', 'Activity ' + (out.wf === 'Verified' ? 'verified' : 'returned for correction') + ': ' + out.title, out.collegeId, out.homeId);
    if (existing.status !== out.status && out.status === 'Completed') addUpdate_(user, 'activity', 'Activity completed: ' + out.title, out.collegeId, out.homeId);
  }
  if (key === 'requests' && existing && out.status === 'Closed' && existing.status !== 'Closed') addUpdate_(user, 'request', 'Request closed: ' + out.title, out.collegeId, out.homeId);
  if (key === 'meetings') {
    if (!existing) addUpdate_(user, 'meeting', 'Meeting scheduled: ' + out.title + ' on ' + fmtDate_(out.date) + (out.time ? ' at ' + out.time : ''), out.collegeIds, out.homeIds);
    else if (existing.status !== out.status) addUpdate_(user, 'meeting', 'Meeting ' + out.status.toLowerCase() + ': ' + out.title + ' (' + fmtDate_(out.date) + ')', out.collegeIds, out.homeIds);
    else if (existing.date !== out.date || existing.time !== out.time) addUpdate_(user, 'meeting', 'Meeting rescheduled: ' + out.title + ' now ' + fmtDate_(out.date) + (out.time ? ' at ' + out.time : ''), out.collegeIds, out.homeIds);
  }
  if (key === 'mous' && existing && existing.end !== out.end) {
    var col = readAll_('colleges').filter(function (c) { return c.id === out.collegeId; })[0];
    addUpdate_(user, 'mou', 'MoU renewed: ' + (col ? col.name : out.collegeId) + ', valid until ' + fmtDate_(out.end), out.collegeId, out.homeId);
  }
}

function canSeeRequest_(user, r) {
  if (STAFF.indexOf(user.role) >= 0) return true;
  if (user.role === 'college') return r.collegeId === user.collegeId;
  if (user.role === 'home') return r.homeId === user.homeId;
  return false;
}
function touchRequest_(id, at) {
  var row = findRow_('requests', id), t = T.requests;
  var cur = rowObj_(t, sheet_('requests').getRange(row, 1, 1, t.cols.length).getValues()[0]);
  cur.updatedAt = at;
  writeRow_('requests', row, cur);
}
function addStatusMessage_(req, user) {
  var text = req.status === 'Closed' ? 'closed the request: ' + req.closeNote : req.status === 'In progress' ? 'marked it in progress' : 'reopened the request';
  var id = nextId_('messages');
  writeRow_('messages', sheet_('messages').getLastRow() + 1, { id: id, requestId: req.id, by: user.name, role: user.role, at: req.updatedAt, kind: 'status', text: text });
}

/* ------------------------------------------------------------------ */
/* Files (photos and reports) are stored in a private Drive folder      */
/* ------------------------------------------------------------------ */
function folder_(name) {
  var props = PropertiesService.getScriptProperties(), key = 'HH_FOLDER_' + (name || 'ROOT'), id = props.getProperty(key), f = null;
  if (id) { try { f = DriveApp.getFolderById(id); } catch (e) { f = null; } }
  if (!f) {
    f = name ? folder_('').createFolder(name) : DriveApp.createFolder('Happy Hill Tracker Files');
    props.setProperty(key, f.getId());
  }
  return f;
}
function canViewFile_(user, f, mmap) {
  if (STAFF.indexOf(user.role) >= 0) return true;
  if (f.kind === 'report') { var m = mmap[f.meetingId]; return !!m && meetingHas_(m, user); }
  if (user.role === 'college') return f.collegeId === user.collegeId;
  if (user.role === 'home') return f.status === 'Approved' && f.homeId === user.homeId;
  return false;
}
function fileRow_(id) {
  var row = findRow_('files', id), t = T.files;
  return { row: row, f: rowObj_(t, sheet_('files').getRange(row, 1, 1, t.cols.length).getValues()[0]) };
}
function safeName_(s) { return String(s || 'file').replace(/[^\w.\- ()]/g, '_').slice(0, 100); }

function upload_(user, req) {
  var kind = req.kind === 'report' ? 'report' : 'photo', admin = isAdminRole_(user.role);
  var mime = String(req.mime || ''), name = safeName_(req.name);
  if ((kind === 'photo' ? PHOTO_MIME : DOC_MIME).indexOf(mime) < 0) throw new Error('This file type is not allowed');
  var act = null, mtg = null;
  if (kind === 'photo') {
    act = readAll_('activities').filter(function (a) { return a.id === req.activityId; })[0];
    if (!act) throw new Error('Activity not found');
    if (!(admin || (user.role === 'college' && act.collegeId === user.collegeId))) throw new Error('Not allowed');
    if (req.consent !== true) throw new Error('Please confirm the photo has consent and shows no identifiable residents');
  } else {
    if (!admin) throw new Error('Only Admin can add reports');
    mtg = readAll_('meetings').filter(function (m) { return m.id === req.meetingId; })[0];
    if (!mtg) throw new Error('Meeting not found');
  }
  var bytes = Utilities.base64Decode(String(req.data || ''));
  if (!bytes.length) throw new Error('The file is empty');
  if (bytes.length > FILE_MAX) throw new Error('The file is too large (limit 5 MB)');
  var folder = folder_(kind === 'photo' ? 'Photos' : 'Reports');
  var file = folder.createFile(Utilities.newBlob(bytes, mime, name));
  var thumbId = '';
  if (kind === 'photo' && req.thumb) {
    var tb = Utilities.base64Decode(String(req.thumb));
    if (tb.length && tb.length < 400 * 1024) thumbId = folder.createFile(Utilities.newBlob(tb, 'image/jpeg', 'thumb_' + name)).getId();
  }
  var row = {
    id: nextId_('files'), kind: kind, activityId: act ? act.id : '', meetingId: mtg ? mtg.id : '', collegeId: act ? act.collegeId : '', homeId: act ? act.homeId : '',
    name: name, mime: mime, size: bytes.length, driveId: file.getId(), thumbId: thumbId, caption: String(req.caption || '').slice(0, 200), consent: kind === 'photo',
    status: kind === 'report' || admin ? 'Approved' : 'Pending', uploadedBy: user.name, uploadedAt: new Date().toISOString(), approvedBy: kind === 'report' || admin ? user.name : ''
  };
  writeRow_('files', sheet_('files').getLastRow() + 1, row);
  addLog_(user, 'Uploaded ' + kind, row.id + ' ' + name);
  var pub = {}; Object.keys(row).forEach(function (k) { if (k !== 'driveId' && k !== 'thumbId') pub[k] = row[k]; });
  return { ok: true, file: pub };
}

function fileData_(user, req) {
  var r = fileRow_(req.id), f = r.f;
  var mmap = {}; if (f.kind === 'report') readAll_('meetings').forEach(function (m) { mmap[m.id] = m; });
  if (f.status === 'Deleted' || !canViewFile_(user, f, mmap)) throw new Error('Not allowed');
  var id = req.thumb && f.thumbId ? f.thumbId : f.driveId;
  var blob = DriveApp.getFileById(id).getBlob();
  return { ok: true, name: f.name, mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
}

function trashFile_(f) {
  [f.driveId, f.thumbId].forEach(function (id) { if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { } } });
}

function fileStatus_(user, req) {
  if (!isAdminRole_(user.role)) throw new Error('Only Admin can approve photos');
  var r = fileRow_(req.id), f = r.f, to = req.status === 'Approved' ? 'Approved' : req.status === 'Rejected' ? 'Rejected' : '';
  if (!to) throw new Error('Choose approve or reject');
  f.status = to; f.approvedBy = user.name;
  if (to === 'Rejected') trashFile_(f);
  writeRow_('files', r.row, f);
  addLog_(user, to + ' photo', f.id + ' ' + f.name);
  if (to === 'Approved' && f.kind === 'photo') addUpdate_(user, 'gallery', 'New photo in the Gallery', f.collegeId, f.homeId);
  return { ok: true };
}

function fileDelete_(user, req) {
  var r = fileRow_(req.id), f = r.f;
  var own = f.uploadedBy === user.name && f.status === 'Pending';
  if (!isAdminRole_(user.role) && !own) throw new Error('Not allowed');
  trashFile_(f); f.status = 'Deleted';
  writeRow_('files', r.row, f);
  addLog_(user, 'Deleted file', f.id + ' ' + f.name);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Sheet helpers                                                       */
/* ------------------------------------------------------------------ */
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(key) { var s = ss_().getSheetByName(T[key].sheet); if (!s) throw new Error('Run setup() first'); return s; }
function today_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'); }

function conv_(t, c, v) {
  if (t.bool && t.bool.indexOf(c) >= 0) return v === true || String(v).toLowerCase() === 'true';
  if (t.num && t.num.indexOf(c) >= 0) return Number(v) || 0;
  if (t.json && t.json.indexOf(c) >= 0) { try { return JSON.parse(v || '[]'); } catch (e) { return []; } }
  return v == null ? '' : String(v);
}
function cell_(t, c, v) {
  if (t.json && t.json.indexOf(c) >= 0) return JSON.stringify(v || []);
  if (t.bool && t.bool.indexOf(c) >= 0) return v ? 'TRUE' : 'FALSE';
  return v == null ? '' : String(v);
}
function rowObj_(t, r) { var o = {}; t.cols.forEach(function (c, i) { o[c] = conv_(t, c, r[i]); }); return o; }

function readAll_(key) {
  var t = T[key], sh = sheet_(key), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, t.cols.length).getValues().filter(function (r) { return r[0] !== ''; }).map(function (r) { return rowObj_(t, r); });
}
function findRow_(key, id) {
  var sh = sheet_(key), n = sh.getLastRow() - 1;
  if (n < 1 || !id) throw new Error('Record not found');
  var ids = sh.getRange(2, 1, n, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  throw new Error('Record not found');
}
function writeRow_(key, row, obj) {
  var t = T[key];
  sheet_(key).getRange(row, 1, 1, t.cols.length).setValues([t.cols.map(function (c) { return cell_(t, c, obj[c]); })]);
}
function nextId_(key) {
  var t = T[key], max = 0;
  readAll_(key).forEach(function (r) { var n = parseInt(String(r.id).slice(t.prefix.length), 10) || 0; if (n > max) max = n; });
  return t.prefix + (max + 1);
}

function readSettings_() {
  var sh = ss_().getSheetByName('Settings'), out = { monthlyTarget: 4, updateDeadlineDays: 3 };
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) { if (r[0] !== '') out[r[0]] = isNaN(Number(r[1])) ? r[1] : Number(r[1]); });
  return out;
}

function addLog_(user, action, detail) {
  try {
    var sh = ss_().getSheetByName('Logs');
    sh.appendRow([new Date().toISOString(), user ? user.name : '', user ? user.role : '', action, detail || '']);
  } catch (e) { }
}
function readLogs_(limit) {
  var sh = ss_().getSheetByName('Logs'), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var from = Math.max(2, sh.getLastRow() - limit + 1);
  return sh.getRange(from, 1, sh.getLastRow() - from + 1, LOG_COLS.length).getValues().map(function (r) {
    return { t: String(r[0]), user: String(r[1]), role: String(r[2]), action: String(r[3]), detail: String(r[4]) };
  }).reverse();
}

/* ------------------------------------------------------------------ */
/* One-time setup: creates the tabs and the sample accounts            */
/* Run setup() once from the Apps Script editor.                       */
/* ------------------------------------------------------------------ */
function setup() {
  var ss = ss_();
  function ensure(name, cols) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');   // keep dates as plain text
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e6f0e0');
    sh.setFrozenRows(1);
    return sh;
  }
  Object.keys(T).forEach(function (k) { ensure(T[k].sheet, T[k].cols); });
  ensure('Logs', LOG_COLS); ensure('Settings', SETTINGS_COLS);
  folder_('Photos'); folder_('Reports');                                  // creates the private Drive folders and asks for Drive access once

  if (readAll_('users').length === 0) {
    var d = function (n) { return Utilities.formatDate(new Date(Date.now() + n * 864e5), 'Asia/Kolkata', 'yyyy-MM-dd'); };
    var put = function (key, objs) { objs.forEach(function (o, i) { writeRow_(key, i + 2, o); }); };
    var cols = [], homes = [], mous = [];
    for (var i = 1; i <= 5; i++) {
      cols.push({ id: 'C' + i, name: 'Partner College ' + i, coordinator: 'Coordinator ' + i, phone: '', email: 'coordinator' + i + '@example.org', homeId: 'H' + i, target: 4 });
      homes.push({ id: 'H' + i, name: 'Welfare Home ' + i, head: 'Superintendent ' + i, phone: '', email: 'home' + i + '@example.org', collegeId: 'C' + i });
      mous.push({ id: 'M' + i, collegeId: 'C' + i, homeId: 'H' + i, start: d(-300 + i * 20), end: d([30, 420, 200, 60, 365][i - 1]), renewal: '' });
    }
    put('colleges', cols); put('homes', homes); put('mous', mous);
    put('resources', [
      { id: 'D1', title: 'Activity report template', kind: 'Template', url: '' }, { id: 'D2', title: 'Project guidelines for partner colleges', kind: 'Guideline', url: '' },
      { id: 'D3', title: 'IEC materials folder', kind: 'IEC', url: '' }, { id: 'D4', title: 'MoU format', kind: 'Template', url: '' }]);
    var sample = [
      ['Super Admin', 'superadmin@example.org', 'superadmin', '', ''], ['DCIP Intern', 'admin@example.org', 'admin', '', ''],
      ['District Officer', 'district@example.org', 'district', '', ''], ['Coordinator 1', 'coordinator1@example.org', 'college', 'C1', ''],
      ['Superintendent 1', 'home1@example.org', 'home', '', 'H1']];
    put('users', sample.map(function (s, i) {
      var salt = newSalt_();
      return { id: 'U' + (i + 1), name: s[0], email: s[1], role: s[2], collegeId: s[3], homeId: s[4], active: true, passHash: hash_(salt, DEFAULT_PASSWORD), salt: salt, mustChange: false };
    }));
    ss.getSheetByName('Settings').getRange(2, 1, 2, 2).setValues([['monthlyTarget', '4'], ['updateDeadlineDays', '3']]);
  }
  var def = ss.getSheetByName('Sheet1'); if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  Logger.log('Setup complete. Sample accounts use the default password.');
}


/* ------------------------------------------------------------------ */
/* Christmas gifts: public wish list, pledges, follow-up, e-mails       */
/* Money never passes through the team: donors pay the supplying shop   */
/* directly, using the shop details the admin e-mails them.             */
/* ------------------------------------------------------------------ */
/* Keep in step with js/gifts-data.js. "share" items can also be part-funded.
   need = what the homes really need. Pledges are accepted up to need x GIFT_BUFFER (some pledges never complete); extras go to other homes. */
var GIFT_BUFFER = 1.5;
var GIFT_ITEMS = [
  { id: 'boots', name: 'Sports boots', price: 750, need: 1 },
  { id: 'football', name: 'Football', price: 340, need: 2 },
  { id: 'pump', name: 'Air pump', price: 280, need: 1 },
  { id: 'jigsaw-boards', name: 'Jigsaw set, four boards', price: 180, need: 1 },
  { id: 'jigsaw-cards', name: 'Jigsaw set, four cards', price: 289, need: 1 },
  { id: 'bicycle-small', name: 'Bicycle, small', price: 4000, need: 1, share: true },
  { id: 'bicycle-big', name: 'Bicycle, big', price: 6000, need: 2, share: true },
  { id: 'water-filter', name: 'Water filter', price: 7600, need: 1, share: true }
];
var GIFT_STATUS = ['New', 'Contacted', 'Awaiting payment', 'Paid', 'Declined'];   // Declined releases the items again
var GIFT_MAIL_FROM = 'Happy Hill · DCIP Kozhikode';
var GIFT_REPLY_TO = 'dcipclt@gmail.com';
var GIFT_SITE = 'https://happyhill.pages.dev';

function giftItem_(id) { return GIFT_ITEMS.filter(function (i) { return i.id === id; })[0]; }
function giftCap_(it) { return Math.ceil(it.need * GIFT_BUFFER - 1e-9); }
function giftRaised_(pledges) {
  var r = {};
  pledges.forEach(function (p) {
    if (p.status === 'Declined') return;
    p.lines.forEach(function (l) { r[l.id] = (r[l.id] || 0) + (Number(l.amount) || 0); });
  });
  return r;
}
function giftStats_() {
  var ps = readAll_('pledges'), raised = giftRaised_(ps);
  var live = ps.filter(function (p) { return p.status !== 'Declined'; });
  var wall = live.filter(function (p) { return p.showName; }).slice(-24).reverse().map(function (p) {
    var parts = String(p.name).trim().split(/\s+/), n = parts[0] + (parts.length > 1 ? ' ' + parts[parts.length - 1].charAt(0).toUpperCase() + '.' : '');
    var l = p.lines[0], it = l && giftItem_(l.id);
    return { n: n, t: !it ? 'a gift' : (p.lines.length > 1 ? it.name.toLowerCase() + ' and more' : (l.qty ? it.name.toLowerCase() : 'a share of ' + it.name.toLowerCase())) };
  });
  return { ok: true, donors: live.length, wall: wall, items: GIFT_ITEMS.map(function (i) { return { id: i.id, price: i.price, need: i.need, cap: giftCap_(i), raised: raised[i.id] || 0 }; }) };
}

function giftPledge_(req) {
  if (req.website) return { ok: true, ref: 'HH-XM-0000', total: 0 };                    // honeypot filled: act as if it worked, store nothing
  var name = String(req.name || '').trim().slice(0, 80), phone = String(req.phone || '').replace(/[\s\-+]/g, '').replace(/^91(?=\d{10}$)/, '');
  var email = String(req.email || '').trim().slice(0, 100);
  if (name.length < 2) throw new Error('Please enter your name');
  if (!/^[6-9]\d{9}$/.test(phone)) throw new Error('Please enter a valid 10-digit mobile number');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Please enter a valid email');
  var cache = CacheService.getScriptCache(), ck = 'gp_' + phone, n = Number(cache.get(ck) || 0);
  if (n >= 5) throw new Error('Too many pledges from this number. Please try again later.');
  var lines = req.lines;
  if (!Array.isArray(lines) || !lines.length || lines.length > 12) throw new Error('Your basket is empty');
  var ps = readAll_('pledges'), raised = giftRaised_(ps), seen = {}, out = [], total = 0;
  lines.forEach(function (l) {
    var it = giftItem_(l.id); if (!it) throw new Error('Unknown gift');
    if (seen[it.id]) throw new Error('Each gift can appear once'); seen[it.id] = true;
    var left = it.price * giftCap_(it) - (raised[it.id] || 0), qty = Math.floor(Number(l.qty) || 0), amt = Math.round(Number(l.amount) || 0);
    if (qty > 0) { amt = qty * it.price; } else {
      qty = 0; if (!it.share) throw new Error(it.name + ' can only be gifted whole');
      if (amt < Math.min(100, left)) throw new Error('The smallest share is ₹100');
    }
    if (amt > left) throw new Error('Someone just pledged part of ' + it.name + '. Only ₹' + Math.max(0, left) + ' is still open. Please update your basket.');
    out.push({ id: it.id, qty: qty, amount: amt }); total += amt;
  });
  var id = nextId_('pledges'), seq = parseInt(id.slice(2), 10), ref = 'HH-XM-' + ('0000' + seq).slice(-4), now = new Date().toISOString();
  var p = { id: id, ref: ref, createdAt: now, name: name, phone: phone, email: email, city: String(req.city || '').slice(0, 60), message: String(req.message || '').slice(0, 300),
    showName: !!req.showName, lines: out, total: total, status: 'New', remarks: [], paidAmount: 0, paidOn: '', paidRef: '', thanked: false, thankedAt: '', updatedBy: '', updatedAt: now };
  var m = giftMail_(p, giftAckEmail_(p));                                            // "your pledge is placed" e-mail; a mail failure never loses the pledge
  p.remarks.push({ at: now, by: 'System', text: m.sent ? 'Acknowledgement email sent to ' + p.email : 'Acknowledgement email NOT sent: ' + m.error, sys: true });
  writeRow_('pledges', sheet_('pledges').getLastRow() + 1, p);
  cache.put(ck, String(n + 1), 3600);
  addLog_(null, 'Gift pledge', ref + ' ' + name + ' Rs.' + total);
  return { ok: true, ref: ref, total: total };
}

/* ---- shops (where donors pay) ---- */
function giftPay_() {
  var raw = PropertiesService.getScriptProperties().getProperty('HH_GIFT_PAY'), d = { shops: [], map: {} };
  try { if (raw) d = JSON.parse(raw); } catch (e) { }
  d.shops = d.shops || []; d.map = d.map || {};
  return d;
}
function giftPaySave_(user, req) {
  if (!isAdminRole_(user.role)) throw new Error('Only admins can change payment details');
  var shops = (req.shops || []).slice(0, 12).map(function (s, i) {
    return { id: String(s.id || 'S' + (i + 1)).slice(0, 20), name: String(s.name || '').slice(0, 80), holder: String(s.holder || '').slice(0, 80), bank: String(s.bank || '').slice(0, 80), account: String(s.account || '').slice(0, 30), ifsc: String(s.ifsc || '').toUpperCase().slice(0, 15), upi: String(s.upi || '').slice(0, 60), phone: String(s.phone || '').slice(0, 20), note: String(s.note || '').slice(0, 300) };
  }).filter(function (s) { return s.name; });
  var ids = {}; shops.forEach(function (s) { ids[s.id] = true; });
  var map = {}; GIFT_ITEMS.forEach(function (i) { var v = (req.map || {})[i.id]; if (v && ids[v]) map[i.id] = v; });
  PropertiesService.getScriptProperties().setProperty('HH_GIFT_PAY', JSON.stringify({ shops: shops, map: map }));
  addLog_(user, 'Edited gift payment details', shops.length + ' shops');
  return { ok: true, pay: giftPay_() };
}

function giftList_(user) {
  if (STAFF.indexOf(user.role) < 0) throw new Error('Not allowed');
  var ps = readAll_('pledges').reverse();
  return { ok: true, canEdit: isAdminRole_(user.role), pledges: ps, items: GIFT_ITEMS.map(function (i) { return { id: i.id, name: i.name, price: i.price, need: i.need, cap: giftCap_(i) }; }), raised: giftRaised_(ps), statuses: GIFT_STATUS, pay: isAdminRole_(user.role) ? giftPay_() : null };
}

function giftUpdate_(user, req) {
  if (!isAdminRole_(user.role)) throw new Error('Only admins can change gift pledges');
  var row = findRow_('pledges', req.id), t = T.pledges, p = rowObj_(t, sheet_('pledges').getRange(row, 1, 1, t.cols.length).getValues()[0]), c = req.patch || {}, notes = [];
  if (c.status != null && c.status !== p.status) {
    if (GIFT_STATUS.indexOf(c.status) < 0) throw new Error('Unknown status');
    p.remarks.push({ at: new Date().toISOString(), by: user.name, text: 'Status: ' + p.status + ' → ' + c.status, sys: true });
    p.status = c.status; notes.push('status ' + c.status);
  }
  if (c.remark) { p.remarks.push({ at: new Date().toISOString(), by: user.name, text: String(c.remark).slice(0, 600) }); notes.push('remark'); }
  ['name', 'phone', 'email', 'city'].forEach(function (k) { if (c[k] != null) p[k] = String(c[k]).slice(0, 100); });
  if (c.paidAmount != null) p.paidAmount = Math.max(0, Math.round(Number(c.paidAmount) || 0));
  if (c.paidOn != null) p.paidOn = String(c.paidOn).slice(0, 10);
  if (c.paidRef != null) p.paidRef = String(c.paidRef).slice(0, 80);
  if (p.status === 'Paid') {
    if (!p.paidAmount) p.paidAmount = p.total;
    if (!p.paidOn) p.paidOn = today_();
  }
  p.updatedBy = user.name; p.updatedAt = new Date().toISOString();
  var mail = { sent: false };
  if (p.status === 'Paid' && !p.thanked && c.sendThanks !== false) {            // moving to Paid sends the thank-you once
    mail = giftMail_(p, giftThanksEmail_(p));
    if (mail.sent) { p.thanked = true; p.thankedAt = new Date().toISOString(); p.remarks.push({ at: p.thankedAt, by: 'System', text: 'Thank-you email sent to ' + p.email, sys: true }); }
    else p.remarks.push({ at: new Date().toISOString(), by: 'System', text: 'Thank-you email NOT sent: ' + mail.error, sys: true });
  }
  writeRow_('pledges', row, p);
  addLog_(user, 'Edited gift pledge', p.ref + ' ' + notes.join(', '));
  return { ok: true, pledge: p, mail: mail };
}

function giftThank_(user, req) {                                                // resend, or send for a pledge that was marked paid before
  if (!isAdminRole_(user.role)) throw new Error('Only admins can send emails');
  var row = findRow_('pledges', req.id), t = T.pledges, p = rowObj_(t, sheet_('pledges').getRange(row, 1, 1, t.cols.length).getValues()[0]);
  if (p.status !== 'Paid') throw new Error('Mark the pledge as Paid first');
  var mail = giftMail_(p, giftThanksEmail_(p)), now = new Date().toISOString();
  if (mail.sent) { p.thanked = true; p.thankedAt = now; }
  p.remarks.push({ at: now, by: user.name, text: mail.sent ? 'Thank-you email sent again to ' + p.email : 'Thank-you email NOT sent: ' + mail.error, sys: true });
  p.updatedBy = user.name; p.updatedAt = now;
  writeRow_('pledges', row, p);
  addLog_(user, 'Thank-you email', p.ref + ' ' + (mail.sent ? 'sent' : 'failed'));
  return { ok: true, pledge: p, mail: mail };
}

/* E-mails the shop account details to the donor, one block per shop with the amount due to that shop. */
function giftSendPay_(user, req) {
  if (!isAdminRole_(user.role)) throw new Error('Only admins can send payment details');
  var row = findRow_('pledges', req.id), t = T.pledges, p = rowObj_(t, sheet_('pledges').getRange(row, 1, 1, t.cols.length).getValues()[0]);
  if (p.status === 'Paid' || p.status === 'Declined') throw new Error('This pledge is already ' + p.status.toLowerCase());
  var tpl = giftPayEmail_(p);                                                    // throws a clear message if a gift has no shop yet
  var mail = giftMail_(p, tpl), now = new Date().toISOString();
  if (mail.sent && p.status !== 'Awaiting payment') p.remarks.push({ at: now, by: user.name, text: 'Status: ' + p.status + ' → Awaiting payment', sys: true });
  if (mail.sent) p.status = 'Awaiting payment';
  p.remarks.push({ at: now, by: user.name, text: mail.sent ? 'Shop payment details emailed to ' + p.email : 'Payment details email NOT sent: ' + mail.error, sys: true });
  p.updatedBy = user.name; p.updatedAt = now;
  writeRow_('pledges', row, p);
  addLog_(user, 'Sent payment details', p.ref + ' ' + (mail.sent ? 'sent' : 'failed'));
  return { ok: true, pledge: p, mail: mail };
}

function giftMail_(p, tpl) {
  try {
    if (!p.email) return { sent: false, error: 'no email address' };
    MailApp.sendEmail({ to: p.email, subject: tpl.subject, htmlBody: tpl.html, body: tpl.text, name: GIFT_MAIL_FROM, replyTo: GIFT_REPLY_TO });
    return { sent: true };
  } catch (e) { return { sent: false, error: String(e && e.message ? e.message : e) }; }
}

/* ---- e-mail design: one branded shell for every message ---- */
function hesc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function inr_(n) { return '₹' + String(Math.round(Number(n) || 0)).replace(/(\d)(?=(\d\d)+\d$)/g, '$1,'); }
function giftLabel_(l) { var it = giftItem_(l.id), nm = it ? it.name : l.id; return l.qty ? (l.qty > 1 ? l.qty + ' × ' : '') + nm : 'A share of ' + nm; }
function giftLinesHtml_(lines, totalLabel, total) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + lines.map(function (l) {
    return '<tr><td style="padding:9px 0;border-bottom:1px solid #e8eee6;font-size:15px;color:#33493a">' + hesc_(giftLabel_(l)) + '</td><td align="right" style="padding:9px 0;border-bottom:1px solid #e8eee6;font-size:15px;font-weight:600;color:#17301f">' + inr_(l.amount) + '</td></tr>';
  }).join('') + '<tr><td style="padding:12px 0 0;font-size:16px;font-weight:700;color:#17301f">' + hesc_(totalLabel) + '</td><td align="right" style="padding:12px 0 0;font-size:20px;font-weight:700;color:#1f6b33">' + inr_(total) + '</td></tr></table>';
}
function giftShell_(preheader, kicker, title, body) {
  return '<!doctype html><html><body style="margin:0;padding:0;background:#eef2ec">' +
    '<div style="display:none;max-height:0;overflow:hidden;color:#eef2ec">' + hesc_(preheader) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2ec"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;font-family:Segoe UI,Arial,sans-serif;border:1px solid #dfe8dc">' +
    '<tr><td style="background:#143d20;padding:22px 28px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td><img src="' + GIFT_SITE + '/assets/happy-hill-logo.png" alt="Happy Hill" height="46" style="display:block;background:#ffffff;border-radius:10px;padding:5px 9px"></td>' +
      '<td align="right" style="color:#f6c945;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:600">Christmas 2026</td></tr></table></td></tr>' +
    '<tr><td style="height:4px;background:#f6c945;font-size:0;line-height:0">&nbsp;</td></tr>' +
    '<tr><td style="padding:30px 32px 6px"><div style="font-size:12.5px;letter-spacing:1.6px;text-transform:uppercase;color:#2f8f46;font-weight:700">' + hesc_(kicker) + '</div>' +
      '<div style="font-size:28px;line-height:1.25;font-weight:700;color:#143d20;margin-top:8px;font-family:Georgia,serif">' + title + '</div></td></tr>' +
    '<tr><td style="padding:12px 32px 26px;color:#33493a;font-size:15.5px;line-height:1.7">' + body + '</td></tr>' +
    '<tr><td style="padding:0 32px 26px;color:#33493a;font-size:15px;line-height:1.7">With gratitude,<br><b style="color:#143d20">The Happy Hill team</b><br><span style="color:#7d8f82;font-size:13.5px">DCIP Kozhikode · Nammude Kozhikode Initiative, District Administration</span></td></tr>' +
    '<tr><td style="background:#10281a;padding:18px 26px;text-align:center;color:#98b19e;font-size:12.5px;line-height:1.65">Nammude Kozhikode Mission Room, Room No. 4035, Civil Station, Kozhikode, Kerala 673020<br>Questions? Write to <a href="mailto:' + GIFT_REPLY_TO + '" style="color:#f6c945">' + GIFT_REPLY_TO + '</a><br>Happy Hill never asks you to send money to a person or to the team. You pay the supplying shop directly, using the details we email.</td></tr>' +
    '</table></td></tr></table></body></html>';
}
function giftBox_(inner) { return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7faf5;border:1px solid #dfe8dc;border-radius:14px;margin:14px 0"><tr><td style="padding:14px 18px">' + inner + '</td></tr></table>'; }
function giftFirst_(p) { return String(p.name).trim().split(/\s+/)[0]; }

/* 1. Sent at once when a pledge is placed */
function giftAckEmail_(p) {
  var f = giftFirst_(p);
  var body = '<p style="margin:0 0 14px">Dear ' + hesc_(f) + ',</p>' +
    '<p style="margin:0 0 14px">Thank you. Your pledge has been placed, and every gift on it is now reserved for the children in our welfare homes. Whatever you give, it matters to a child who has no one of their own to wish for them.</p>' +
    giftBox_('<div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#7d8f82;font-weight:700;margin-bottom:6px">Your pledge · Ref ' + hesc_(p.ref) + '</div>' + giftLinesHtml_(p.lines, 'Total pledged', p.total)) +
    '<p style="margin:0 0 6px"><b style="color:#143d20">What happens next</b></p>' +
    '<ol style="margin:0 0 14px;padding-left:20px"><li>A member of our team will call you to confirm your gifts.</li><li>We will email you the supplying shop&rsquo;s account details.</li><li>You pay the shop <b>directly</b>. The team never receives or holds your money.</li><li>Once the shop confirms your payment, we send you a thank-you.</li></ol>' +
    (p.message ? '<p style="margin:0 0 14px;color:#5c4509;background:#fff6d6;border-radius:12px;padding:10px 14px">Your note to the children: &ldquo;' + hesc_(p.message) + '&rdquo;</p>' : '') +
    '<p style="margin:0">Please keep this reference handy: <b>' + hesc_(p.ref) + '</b>.</p>';
  return { subject: 'Your Christmas pledge is placed (' + p.ref + ') · Happy Hill', html: giftShell_('Thank you, ' + f + '. Your pledge ' + p.ref + ' is placed.', 'Pledge received', 'Thank you, ' + hesc_(f) + '.', body),
    text: 'Dear ' + f + ',\n\nThank you. Your pledge ' + p.ref + ' of ' + inr_(p.total) + ' is placed and reserved for the children of Happy Hill.\n\nNext: our team will call you, then email the supplying shop\'s account details. You pay the shop directly; the team never receives your money. After the shop confirms, we will send a thank-you.\n\nWith gratitude,\nThe Happy Hill team\nDCIP Kozhikode' };
}

/* 2. Sent from the admin page: where and how to pay (directly to the shop) */
function giftPayEmail_(p) {
  var pay = giftPay_(), groups = {}, order = [];
  p.lines.forEach(function (l) {
    var sid = pay.map[l.id], shop = pay.shops.filter(function (s) { return s.id === sid; })[0];
    if (!shop) throw new Error('No shop is set for ' + giftLabel_(l) + '. Add it under Payment details first.');
    if (!groups[shop.id]) { groups[shop.id] = { shop: shop, lines: [], total: 0 }; order.push(shop.id); }
    groups[shop.id].lines.push(l); groups[shop.id].total += l.amount;
  });
  var f = giftFirst_(p);
  var blocks = order.map(function (id) {
    var g = groups[id], s = g.shop, rows = [['Pay to', s.name], ['Account name', s.holder], ['Bank', s.bank], ['Account number', s.account], ['IFSC', s.ifsc], ['UPI', s.upi], ['Shop phone', s.phone]].filter(function (r) { return r[1]; });
    return giftBox_('<div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#7d8f82;font-weight:700">Amount to pay</div><div style="font-size:26px;font-weight:700;color:#1f6b33;margin:2px 0 8px">' + inr_(g.total) + '</div>' +
      '<div style="font-size:13.5px;color:#7d8f82;margin-bottom:8px">' + g.lines.map(function (l) { return hesc_(giftLabel_(l)); }).join(', ') + '</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + rows.map(function (r) { return '<tr><td style="padding:5px 0;width:38%;font-size:13.5px;color:#7d8f82">' + hesc_(r[0]) + '</td><td style="padding:5px 0;font-size:15px;font-weight:600;color:#17301f">' + hesc_(r[1]) + '</td></tr>'; }).join('') + '</table>' +
      (s.note ? '<div style="font-size:13.5px;color:#5c4509;margin-top:8px">' + hesc_(s.note) + '</div>' : ''));
  }).join('');
  var body = '<p style="margin:0 0 14px">Dear ' + hesc_(f) + ',</p>' +
    '<p style="margin:0 0 10px">Thank you for confirming your gifts (ref <b>' + hesc_(p.ref) + '</b>). To keep everything transparent, <b>you pay the shop directly</b>. Happy Hill and its team never receive or handle your money.</p>' +
    blocks +
    '<p style="margin:0 0 6px"><b style="color:#143d20">Please</b></p>' +
    '<ul style="margin:0 0 14px;padding-left:20px"><li>Write <b>' + hesc_(p.ref) + '</b> in the payment remark.</li><li>Reply to this email with a screenshot or the transaction number once you have paid.</li><li>Pay only to the details in this email. If anything looks different, call us before paying.</li></ul>' +
    '<p style="margin:0">After the shop confirms your payment, you will receive our thank-you.</p>';
  return { subject: 'How to pay for your gifts (' + p.ref + ') · Happy Hill', html: giftShell_('Pay the shop directly. Ref ' + p.ref, 'Payment details', 'Paying for your gifts', body),
    text: 'Dear ' + f + ',\n\nTo pay for your gifts (ref ' + p.ref + '), pay the shop directly:\n\n' + order.map(function (id) { var g = groups[id], s = g.shop; return inr_(g.total) + ' to ' + s.name + (s.holder ? '\nAccount name: ' + s.holder : '') + (s.bank ? '\nBank: ' + s.bank : '') + (s.account ? '\nAccount: ' + s.account : '') + (s.ifsc ? '\nIFSC: ' + s.ifsc : '') + (s.upi ? '\nUPI: ' + s.upi : ''); }).join('\n\n') + '\n\nWrite ' + p.ref + ' in the remark and reply with a screenshot after paying. The Happy Hill team never receives your money.\n\nThe Happy Hill team' };
}

/* 3. Sent when the admin marks the pledge Paid (the shop has confirmed) */
function giftThanksEmail_(p) {
  var f = giftFirst_(p), amt = p.paidAmount || p.total;
  var body = '<p style="margin:0 0 14px">Dear ' + hesc_(f) + ',</p>' +
    '<p style="margin:0 0 14px">The shop has confirmed your payment of <b style="color:#143d20">' + inr_(amt) + '</b>. Because you stood up, a child in one of our welfare homes who has no one of their own to wish for them will open a gift this Christmas, and know that someone cared.</p>' +
    giftBox_('<div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#7d8f82;font-weight:700;margin-bottom:6px">Your gift · Ref ' + hesc_(p.ref) + '</div>' + giftLinesHtml_(p.lines, 'Confirmed', amt) +
      (p.paidOn ? '<div style="font-size:12.5px;color:#7d8f82;margin-top:8px">Confirmed on ' + hesc_(fmtDate_(p.paidOn)) + (p.paidRef ? ' · ' + hesc_(p.paidRef) : '') + '</div>' : '')) +
    (p.message ? '<p style="margin:0 0 14px;color:#5c4509;background:#fff6d6;border-radius:12px;padding:10px 14px">Your note to the children: &ldquo;' + hesc_(p.message) + '&rdquo;<br><span style="font-size:13px">We will pass it on.</span></p>' : '') +
    '<p style="margin:0 0 18px">The gift will be handed over to the children by the Happy Hill team before Christmas.</p>' +
    '<p style="margin:0;text-align:center"><a href="' + GIFT_SITE + '/gifts.html" style="display:inline-block;background:#f6c945;color:#3d2f00;text-decoration:none;font-weight:700;font-size:15px;padding:12px 26px;border-radius:999px">Share the wish list with a friend</a></p>';
  return { subject: 'Thank you, ' + f + '. Your gift for the children of Happy Hill', html: giftShell_('Thank you, ' + f + '. Your payment is confirmed.', 'Thank you', 'Thank you, ' + hesc_(f) + '.', body),
    text: 'Dear ' + f + ',\n\nThe shop has confirmed your payment of ' + inr_(amt) + ' (ref ' + p.ref + '). Your gift will be handed over to the children by our team before Christmas. Thank you for standing up for them.\n\nWith gratitude,\nThe Happy Hill team\nDCIP Kozhikode' };
}

/* Run once from the editor to approve email sending and see all three templates: sends samples to the account that owns the script. */
function giftEmailTest() {
  var me = Session.getEffectiveUser().getEmail();
  var p = { name: 'Sample Giver', email: me, ref: 'HH-XM-0000', total: 1750, paidAmount: 1750, paidOn: today_(), paidRef: 'Sample', message: 'Merry Christmas! We are thinking of you.', lines: [{ id: 'boots', qty: 1, amount: 750 }, { id: 'bicycle-small', qty: 0, amount: 1000 }] };
  var out = [giftMail_(p, giftAckEmail_(p))];
  try { out.push(giftMail_(p, giftPayEmail_(p))); } catch (e) { out.push({ sent: false, error: e.message }); }
  out.push(giftMail_(p, giftThanksEmail_(p)));
  Logger.log(out.map(function (r, i) { return ['Acknowledgement', 'Payment details', 'Thank-you'][i] + ': ' + (r.sent ? 'sent to ' + me : 'NOT sent: ' + r.error); }).join('\n'));
}
