/* Backups to the person's own Google Drive. There is no TimeBlocks server: the phone talks
   to Google directly. The permission used (drive.file) only covers files TimeBlocks makes.
   Google's script is loaded when the person opens the Google Drive screen, never before.
   Google gives a web page access for one hour at a time, so a backup later needs a tap. */
(function () {
  'use strict';

  // From Google Cloud > APIs and services > Credentials (OAuth client, type "Web application").
  // It is public by design. While it is empty, the app shows nothing about Google Drive.
  var CLIENT_ID = '';

  var SCOPE = 'https://www.googleapis.com/auth/drive.file';
  var API = 'https://www.googleapis.com/drive/v3/';
  var UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  var KEEP = 8; // newest backups kept for each phone, about two months
  var MAX_UPLOAD = 5 * 1000 * 1000; // Google's limit for sending a file in one request
  var FOLDER_NAME = 'TimeBlocks backups';

  var client = null, loading = null, waiting = null;
  var token = '', tokenEnds = 0;

  function fail(message, closed) {
    var error = new Error(message);
    error.closed = !!closed;
    return error;
  }

  /* Must be ready before a button is tapped: phones block a sign-in window that opens later. */
  function load() {
    if (client) return Promise.resolve();
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = function () {
        client = window.google.accounts.oauth2.initTokenClient({
          client_id: CLIENT_ID,
          scope: SCOPE,
          callback: function (answer) {
            var ask = waiting;
            waiting = null;
            if (!ask) return;
            if (answer.error || !answer.access_token) { ask.reject(fail('Google did not give access. Nothing was changed.')); return; }
            if (!window.google.accounts.oauth2.hasGrantedAllScopes(answer, SCOPE)) {
              ask.reject(fail('Google Drive was left unticked, so TimeBlocks can\'t save there. Try again and tick it.'));
              return;
            }
            token = answer.access_token;
            tokenEnds = Date.now() + (Number(answer.expires_in) - 60) * 1000;
            ask.resolve();
          },
          error_callback: function (error) {
            var ask = waiting;
            waiting = null;
            if (!ask) return;
            var closed = error && error.type === 'popup_closed';
            ask.reject(fail(closed ? '' : 'The Google sign-in window could not open. Use "Save a backup" instead.', closed));
          }
        });
        resolve();
      };
      script.onerror = function () {
        script.remove();
        loading = null;
        reject(fail('Google can\'t be reached. Check your internet and try again.'));
      };
      document.head.appendChild(script);
    });
    return loading;
  }

  /* Call it straight from a tap. */
  function signIn(account) {
    if (token && Date.now() < tokenEnds) return Promise.resolve();
    if (!client) return load().then(function () { throw fail('Google is ready now. Tap again.'); });
    if (waiting) waiting.reject(fail('', true));
    return new Promise(function (resolve, reject) {
      waiting = { resolve: resolve, reject: reject };
      client.requestAccessToken(account ? { prompt: '', login_hint: account } : {});
    });
  }

  function call(url, options) {
    options = options || {};
    options.headers = Object.assign({ Authorization: 'Bearer ' + token }, options.headers);
    return fetch(url, options).then(function (response) {
      if (response.ok) return response;
      return response.json().catch(function () { return {}; }).then(function (body) {
        var reasons = ((body.error && body.error.errors) || []).map(function (e) { return e.reason; }).join();
        if (response.status === 401) token = '';
        throw fail(response.status === 401 ? 'Google asks you to sign in again. Tap once more.' :
          /storageQuotaExceeded/.test(reasons) ? 'Your Google Drive is full, so nothing was saved.' :
          'Google Drive did not accept this (' + response.status + '). Try again later.');
      });
    }, function () { throw fail('Google Drive can\'t be reached. Check your internet and try again.'); });
  }
  function json(response) { return response.json(); }

  function find(query, fields) {
    return call(API + 'files?spaces=drive&pageSize=100&orderBy=' + encodeURIComponent('modifiedTime desc') + '&q=' + encodeURIComponent(query + ' and trashed = false') +
      '&fields=' + encodeURIComponent('files(' + fields + ')')).then(json).then(function (r) { return r.files || []; });
  }
  function has(key, value) { return "appProperties has { key='" + key + "' and value='" + value + "' }"; }

  function account() {
    return call(API + 'about?fields=user(emailAddress)').then(json).then(function (r) { return (r.user && r.user.emailAddress) || ''; });
  }

  function folder() {
    return find(has('timeblocks', 'folder'), 'id').then(function (found) {
      if (found.length) return found[0].id;
      return call(API + 'files?fields=id', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder', appProperties: { timeblocks: 'folder' } })
      }).then(json).then(function (made) { return made.id; });
    });
  }

  function send(method, url, meta, text) {
    var mark = 'timeblocks' + Math.random().toString(36).slice(2);
    var body = new Blob(['--' + mark + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
      '\r\n--' + mark + '\r\nContent-Type: application/json\r\n\r\n' + text + '\r\n--' + mark + '--']);
    if (body.size > MAX_UPLOAD) return Promise.reject(fail('Your data is too large for this. Use "Save a backup" instead.'));
    return call(url + '?uploadType=multipart&fields=id', { method: method, headers: { 'Content-Type': 'multipart/related; boundary=' + mark }, body: body });
  }

  /* One file for each day a backup is made. A second backup on the same day replaces the first. */
  function save(name, text, phoneId) {
    var mine = has('timeblocks', 'backup') + ' and ' + has('phone', phoneId);
    return find(mine, 'id,name').then(function (files) {
      var same = files.filter(function (f) { return f.name === name; })[0];
      var sent = same ? send('PATCH', UPLOAD + '/' + same.id, {}, text) : folder().then(function (parent) {
        return send('POST', UPLOAD, { name: name, mimeType: 'application/json', parents: [parent], appProperties: { timeblocks: 'backup', phone: phoneId } }, text);
      });
      return sent.then(function () {
        // Old ones go to the bin, where Google keeps them for 30 days. A failure here doesn't matter.
        var old = files.filter(function (f) { return f !== same; }).slice(KEEP - 1);
        return Promise.all(old.map(function (f) {
          return call(API + 'files/' + f.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"trashed":true}' }).catch(function () {});
        }));
      });
    });
  }

  function list() { return find(has('timeblocks', 'backup'), 'id,name,modifiedTime,appProperties'); }
  function read(id) { return call(API + 'files/' + encodeURIComponent(id) + '?alt=media').then(function (r) { return r.text(); }); }

  function forget() {
    if (token && window.google) window.google.accounts.oauth2.revoke(token, function () {});
    token = '';
  }

  window.TimeBlocksDrive = { available: !!CLIENT_ID, load: load, signIn: signIn, account: account, save: save, list: list, read: read, forget: forget };
})();
