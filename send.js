/* "Send to my laptop" for phones and tablets. Plain JS, no server, no personal data.
   TimeBlocks doesn't run on phones, so a phone gets one button that opens its share sheet with
   the site's link. The site then offers the right download on the laptop. If the browser can't
   share (such as Instagram's in-app browser on Android), the button copies the link instead.
   - [data-send] buttons are in the HTML and show only on phones (styles.css).
   - The header's Download button (tablets) is turned into the same button.
   Sets html[data-phone], which /download also uses to not start the .exe on a phone. */
(function () {
  'use strict';

  // Same phone test as platform.js
  var ua = navigator.userAgent || '';
  var uaPlatform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  var phone = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
    (/Mac/i.test(uaPlatform) && navigator.maxTouchPoints > 1); // iPadOS reports Mac
  if (!phone) return;

  var root = document.documentElement;
  root.setAttribute('data-phone', '');

  var ko = (root.lang || '').indexOf('ko') === 0;
  var URL = 'https://timeblocks.in/' + (ko ? 'ko' : '');
  var T = ko ? {
    label: '내 노트북으로 보내기',
    share: '노트북에서 이 링크를 열면 TimeBlocks를 다운로드할 수 있어요.',
    copied: '링크를 복사했어요',
    manual: '노트북에서 timeblocks.in/ko 열기'
  } : {
    label: 'Send to my laptop',
    share: 'Open this on your laptop to download TimeBlocks.',
    copied: 'Link copied',
    manual: 'Open timeblocks.in on your laptop'
  };
  var ICON = '<svg class="btn-icon" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">' +
    '<path fill="none" stroke="currentColor" stroke-width="1.5" d="M7 9V1.5M3.5 5 7 1.5 10.5 5M1 8.5V13h12V8.5"/></svg>';

  function track(method) {
    if (typeof window.va === 'function') window.va('event', { name: 'send_to_laptop', data: { method: method } });
  }

  // Older way to copy, for in-app browsers that block navigator.clipboard
  function copyOld() {
    var box = document.createElement('textarea');
    box.value = URL;
    box.readOnly = true;
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(box);
    box.select();
    box.setSelectionRange(0, URL.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) {}
    box.remove();
    return ok;
  }

  function copy(say) {
    function done(ok) {
      say(ok ? T.copied : T.manual);
      track(ok ? 'copy' : 'manual');
    }
    if (!navigator.clipboard) { done(copyOld()); return; }
    navigator.clipboard.writeText(URL).then(function () { done(true); }, function () { done(copyOld()); });
  }

  function wire(button) {
    button.innerHTML = ICON + '<span role="status"></span>';
    var label = button.querySelector('span');
    label.textContent = T.label;

    var timer;
    function say(text) {
      clearTimeout(timer);
      label.textContent = text;
      timer = setTimeout(function () { label.textContent = T.label; }, 4000);
    }

    button.addEventListener('click', function () {
      if (!navigator.share) { copy(say); return; }
      navigator.share({ title: 'TimeBlocks', text: T.share, url: URL }).then(function () {
        track('share');
      }, function (e) {
        // AbortError: closed the share sheet. InvalidStateError: it is already open.
        if (e && (e.name === 'AbortError' || e.name === 'InvalidStateError')) return;
        copy(say);
      });
    });
  }

  function init() {
    document.querySelectorAll('[data-send]').forEach(wire);
    document.querySelectorAll('a.btn-primary[href="/download"]').forEach(function (link) {
      if (link.closest('.cta-row')) return; // styles.css hides these rows on phones
      var button = document.createElement('button');
      button.type = 'button';
      button.className = link.className;
      wire(button);
      link.replaceWith(button);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
