/**
 * Runs in the association's own Google account (script.google.com), free of charge.
 * Every hour: if the registration code has expired, make a new one for 7 days; if a code made
 * automatically has not been emailed yet, email it.
 * Every 5 minutes: email new complaints, residents' replies, and complaints opened again.
 * Run setup() once by hand to start it, and again after pasting a new version.
 */
var PROJECT = '{{PROJECT}}';
var ADMIN = '{{ADMIN_EMAIL}}';
var SITE = '{{SITE}}';
var DOCS = 'projects/' + PROJECT + '/databases/(default)/documents', API = 'https://firestore.googleapis.com/v1/', NAME = DOCS + '/settings/registration';
var DOC = API + NAME;
var WEEK = 7 * 24 * 3600 * 1000;

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('hourly').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('complaints').timeBased().everyMinutes(5).create();
  hourly();
  complaints();
  MailApp.sendEmail(ADMIN, 'Springwoods portal: emails are switched on',
    'This address will now receive new complaints, residents\u2019 replies and complaints opened again, usually within 5 minutes, and the registration code whenever a new one is made.\n\n' + SITE);
}

/** One email for each complaint that residents registered, answered or opened again since the last look. */
function complaints() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return; // the previous look is still running
  try {
    var store = PropertiesService.getScriptProperties(), now = Date.now();
    var since = store.getProperty('complaintsSeen') || new Date(now - 24 * 3600 * 1000).toISOString();
    var until = new Date(now - 10 * 1000).toISOString(); // a moment behind, so nothing still being saved is missed
    if (until <= since) return;
    var about = {}, order = []; // complaint name -> what happened
    function add(name, ticket, line, kind) {
      if (!about[name]) { about[name] = { ticket: ticket, lines: [], kind: kind }; order.push(name); }
      about[name].lines.push(line);
      if (kind === 'Opened again' && about[name].kind === 'Reply') about[name].kind = kind;
    }
    find('tickets', false, since, until).forEach(function (t) { add(t.name, t.fields, text(t, 'body') || '(no further details)', 'New complaint'); });
    find('notes', true, since, until).forEach(function (n) {
      if (n.fields.admin.booleanValue) return; // the administrators' own words need no email to them
      var said = text(n, 'text'), again = text(n, 'status') === 'open';
      if (!said && !again) return;
      var name = n.name.split('/notes/')[0], t = about[name] ? { fields: about[name].ticket } : call('get', API + name);
      if (t) add(name, t.fields, text(n, 'byName') + (again ? ' opened this again.' : ' wrote:\n' + said), again ? 'Opened again' : 'Reply');
    });
    order.forEach(function (name) {
      var a = about[name], t = { fields: a.ticket }, title = text(t, 'title').replace(/\s+/g, ' ');
      MailApp.sendEmail(ADMIN, a.kind + ', flat ' + text(t, 'flat') + ': ' + title,
        title + '\nFlat ' + text(t, 'flat') + ', ' + text(t, 'byName') + '\n' + text(t, 'category') + ', ' + text(t, 'place') + '\n\n' +
        a.lines.join('\n\n') + '\n\nOpen it: ' + SITE + '/#/complaints/' + name.split('/').pop());
    });
    store.setProperty('complaintsSeen', until); // only after every email has gone: a repeat is better than a loss
  } finally { lock.releaseLock(); }
}

function text(doc, field) { return (doc.fields[field] && doc.fields[field].stringValue) || ''; }

/** Documents created in (since, until], oldest first. */
function find(collection, everywhere, since, until) {
  function when(op, t) { return { fieldFilter: { field: { fieldPath: 'at' }, op: op, value: { timestampValue: t } } }; }
  return call('post', API + DOCS + ':runQuery', { structuredQuery: { from: [{ collectionId: collection, allDescendants: everywhere }],
    where: { compositeFilter: { op: 'AND', filters: [when('GREATER_THAN', since), when('LESS_THAN_OR_EQUAL', until)] } },
    orderBy: [{ field: { fieldPath: 'at' } }] } }).map(function (r) { return r.document; }).filter(Boolean);
}

function hourly() {
  var doc = call('get', DOC), f = doc && doc.fields;
  var code = f && f.token.stringValue, until = f ? new Date(f.expiresAt.timestampValue).getTime() : 0;
  var auto = !!(f && f.auto.booleanValue), mailed = !!(f && f.mailed.booleanValue);
  if (until <= Date.now()) {
    code = 'SPRINGWOODS-' + randomPart(); until = Date.now() + WEEK; auto = true; mailed = false;
    doc = save(doc, code, until, false);
    if (!doc) return; // an administrator changed it at the same moment: theirs stands, look again next hour
  }
  if (!auto || mailed) return;
  MailApp.sendEmail(ADMIN, 'Springwoods registration code: ' + code,
    'The new self-registration code for residents is:\n\n    ' + code + '\n\nIt works until ' +
    Utilities.formatDate(new Date(until), 'Asia/Kolkata', 'd MMMM yyyy, h:mm a') + '. Residents sign in with Google at ' + SITE +
    ' and enter it with their flat number.\n\nYou can set a code of your own on the Manage page.');
  save(doc, code, until, true);
}

function save(old, code, until, mailed) {
  var r = call('post', API + DOCS + ':commit', { writes: [{
    update: { name: NAME, fields: { token: { stringValue: code }, expiresAt: { timestampValue: new Date(until).toISOString() },
      auto: { booleanValue: true }, mailed: { booleanValue: mailed } } },
    currentDocument: old ? { updateTime: old.updateTime } : { exists: false } // only if nobody changed it since we looked
  }] });
  return r && { updateTime: r.writeResults[0].updateTime };
}

function randomPart() { // letters and digits that cannot be mistaken for one another
  var abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', hex = Utilities.getUuid().replace(/-/g, ''), out = '';
  for (var i = 0; i < 6; i++) out += abc[parseInt(hex.substr(i * 2, 2), 16) % abc.length];
  return out;
}

/** The document, or null when it is not there or somebody else changed it first. Anything else stops with an error. */
function call(method, url, body) {
  var o = { method: method, muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT } };
  if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }
  var r = UrlFetchApp.fetch(url, o), status = r.getResponseCode(), text = r.getContentText();
  if (status === 200) return JSON.parse(text);
  if (status === 404 && method === 'get') return null;
  if (method === 'post' && /FAILED_PRECONDITION|ALREADY_EXISTS|ABORTED/.test(text)) return null;
  throw new Error('Firestore answered ' + status + ': ' + text.slice(0, 300));
}
