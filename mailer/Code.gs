/**
 * Runs in the association's own Google account (script.google.com), free of charge.
 * Every hour: if the registration code has expired, make a new one for 7 days; if a code made
 * automatically has not been emailed yet, email it. Run setup() once by hand to start it.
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
  hourly();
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
