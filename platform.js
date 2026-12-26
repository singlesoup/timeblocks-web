/* Release badge, announcement bar, and the right download button for each computer. Plain JS.
   - Detects Mac or Linux desktops (not Android, iPhone, iPad or ChromeOS).
   - Shows one main download for the visitor's system: Windows, Mac, or the list of all downloads.
   - On a phone, offers "Send to my laptop" instead of a download (html[data-phone], styles.css).
   - On Linux, shows the interest line ([data-linux]).
   - Tags every interest-form link ([data-interest="placement"]) with ?source=placement
     and sends a Vercel Analytics event on click, so placements can be compared. */
/* ================= ANNOUNCEMENT BAR: edit here =================
   One slim bar above the header on / and /ko. Set ANNOUNCEMENT to null to turn it off.
   - id:    change it whenever the message changes, so people who dismissed the old one see the new one
   - until: last day to show it (YYYY-MM-DD, visitor's local date). null = no end date
   - href:  optional link; leave null for text only
   - notOn: computers that don't see it. Pro is not sold on Mac or Linux yet
   - earlyBird: true ties it to the first-50 offer. {early} and {full} become the visitor's prices, with
     the full one crossed out, and the bar goes away when price.js ends the offer. price.js can also add "12 of 50 left"
   Only one banner shows at a time: while the bar shows, the release badge below does not. */
var ANNOUNCEMENT = {
  id: 'pro-early-bird',
  until: null,
  href: '#pro',
  notOn: ['mac', 'linux'],
  earlyBird: true,
  en: { text: 'Early bird: {early} {full} for the first 50 buyers.', left: '{left} of 50 left.', link: 'See Pro' },
  ko: { text: '얼리버드: 선착순 50명 {early} {full}', left: '50개 중 {left}개 남았어요.', link: 'Pro 보기' }
};
/* =============================================================== */

/* ================= RELEASE BADGE: edit here =================
   Small "New in x.y.z" link above the hero headline on / and /ko, to the changelog.
   Keep show: false until the version is live in the Microsoft Store, then flip it to true.
   At the next release: change version and href, and set show back to true. */
var RELEASE_BADGE = {
  show: true,                      // this page is published together with 1.0.4
  version: '1.0.4',
  href: '/changelog#v1-0-4'
};
/* =============================================================== */

/* ================= MAC DOWNLOAD: edit here =================
   true:  the Mac beta can be downloaded.
   false: every link to /download/mac says "coming soon" and opens the interest form instead.
   The fixed texts that also mention the Mac beta are listed in NOW.md. */
var MAC_READY = true;
/* =============================================================== */

(function () {
  'use strict';

  var FORM = 'https://tally.so/r/kblAOZ';
  var ua = navigator.userAgent || '';
  var uaPlatform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || '';
  var mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) ||
    (/Mac/i.test(uaPlatform) && navigator.maxTouchPoints > 1); // iPadOS reports Mac
  var os = null;
  if (!mobile) {
    if (/Mac/i.test(uaPlatform) || /Macintosh/i.test(ua)) os = 'mac';
    else if (/CrOS/i.test(ua)) os = null;
    else if (/Linux/i.test(uaPlatform) || /Linux|X11/i.test(ua)) os = 'linux';
  }
  var windows = !mobile && (/Win/i.test(uaPlatform) || /Windows/i.test(ua));
  var ko = (document.documentElement.lang || '').indexOf('ko') === 0;

  function track(placement) {
    if (typeof window.va === 'function') {
      window.va('event', { name: 'interest_form_click', data: { placement: placement, os: os || 'other' } });
    }
  }

  function tag(a) {
    var placement = a.getAttribute('data-interest') || 'unknown';
    a.href = FORM + '?source=' + encodeURIComponent(placement) + (os ? '&os=' + os : '');
    a.target = '_blank';
    a.rel = 'noopener';
    a.addEventListener('click', function () { track(placement); });
  }

  // "Send to my laptop": the phone's own share menu, or else the link is copied
  function send(button) {
    var url = 'https://timeblocks.in/' + (ko ? 'ko' : '');
    var note = button.parentNode.querySelector('.send-note');
    function say(text) { note.textContent = text; }
    function copy() {
      var typeIt = ko ? '컴퓨터에서 timeblocks.in/ko 를 열어 주세요.' : 'On your computer, open timeblocks.in';
      if (!navigator.clipboard) { say(typeIt); return; }
      navigator.clipboard.writeText(url).then(function () {
        say(ko ? '링크를 복사했어요. 나에게 보내 주세요.' : 'Link copied. Paste it in a message to yourself.');
      }, function () { say(typeIt); });
    }
    say('');
    if (!navigator.share) { copy(); return; }
    navigator.share({ title: 'TimeBlocks', url: url }).catch(function (e) {
      if (e && e.name !== 'AbortError') copy(); // AbortError: the person closed the menu
    });
  }

  function init() {
    var heroH1 = document.querySelector('.hero h1');
    if (os) document.documentElement.setAttribute('data-os', os);
    if (windows) document.documentElement.setAttribute('data-windows', '');
    if (mobile) {
      document.documentElement.setAttribute('data-phone', '');
      document.querySelectorAll('[data-send]').forEach(function (b) { b.addEventListener('click', function () { send(b); }); });
    }

    // One main download for this visitor's system (styles.css). Windows is what the HTML shows by default
    if (!mobile && !windows) {
      document.documentElement.setAttribute('data-download', os === 'mac' ? 'mac' : 'other');
      document.querySelectorAll('[data-cta-header], [data-cta-plan]').forEach(function (a) { a.href = os === 'mac' && MAC_READY ? '/download/mac' : '#download'; });
      if (os !== 'mac') document.querySelectorAll('.other-downloads summary').forEach(function (el) { el.textContent = ko ? '모든 다운로드 보기' : 'See all downloads'; });
    }
    if (os === 'linux') document.querySelectorAll('[data-linux]').forEach(function (el) { el.hidden = false; });

    if (!MAC_READY) {
      document.querySelectorAll('a[href="/download/mac"]').forEach(function (a) {
        a.setAttribute('data-interest', 'mac-soon');
        if (a.hasAttribute('data-cta-mac')) {
          a.innerHTML = ko ? 'Mac용 출시 알림 받기 <span class="tag">준비 중</span>' : 'Email me when Mac is ready <span class="tag">Coming soon</span>';
        } else if (a.closest('.other-downloads')) {
          a.textContent = ko ? 'Mac (준비 중)' : 'Mac (coming soon)';
        } else {
          a.textContent = 'Mac version (coming soon)';
        }
      });
    }

    // Top bar: the announcement, if any
    function bar(key, html, label) {
      var dismissed = false;
      try { dismissed = localStorage.getItem(key) === '1'; } catch (e) {}
      if (dismissed) return false;
      var el = document.createElement('div');
      el.className = 'top-bar';
      el.setAttribute('role', 'region');
      el.setAttribute('aria-label', label);
      el.innerHTML = html + '<button type="button" class="top-bar-close" aria-label="' + (ko ? '닫기' : 'Dismiss') + '">&times;</button>';
      document.body.insertBefore(el, document.body.firstChild);
      document.documentElement.classList.add('has-top-bar');
      el.querySelector('.top-bar-close').addEventListener('click', function () {
        el.remove();
        document.documentElement.classList.remove('has-top-bar');
        try { localStorage.setItem(key, '1'); } catch (e) {}
      });
      return true;
    }

    var narrow = window.matchMedia('(max-width: 560px)').matches;
    var shown = false;
    var A = ANNOUNCEMENT;
    var offer = window.TB_OFFER; // price.js
    if (A && heroH1 && (A.notOn || []).indexOf(os) < 0 && (!A.earlyBird || (offer && offer.on))) {
      var today = new Date();
      var ymd = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
      var copy = ko ? A.ko : A.en;
      if (copy && (!A.until || ymd <= A.until)) {
        var text = narrow && copy.short ? copy.short : copy.text;
        if (A.earlyBird) {
          if (offer.left !== null) text += ' ' + copy.left.replace('{left}', offer.left);
          text = text.replace('{early}', '<b>' + offer.early + '</b>')
            .replace('{full}', '<s><span class="sr-only">' + (ko ? '정가 ' : 'instead of ') + '</span>' + offer.full + '</s>');
        }
        var link = A.href ? '<a class="top-bar-cta" href="' + A.href + '"' + (/^https?:/.test(A.href) ? ' target="_blank" rel="noopener"' : '') + '>' + copy.link + '</a>' : '';
        shown = bar('tb-bar-dismissed-' + A.id, '<span>' + text + '</span>' + link, ko ? '공지' : 'Announcement');
        if (shown && A.href) {
          document.querySelector('.top-bar .top-bar-cta').addEventListener('click', function () {
            if (typeof window.va === 'function') window.va('event', { name: 'announcement_click', data: { id: A.id } });
          });
        }
      }
    }

    var RB = RELEASE_BADGE;
    if (!shown && RB && RB.show && heroH1) {
      var badge = document.createElement('a');
      badge.className = 'release-badge';
      badge.href = RB.href;
      badge.innerHTML = '<span class="release-badge-dot" aria-hidden="true"></span>' +
        (ko ? RB.version + ' 새 기능 보기' : 'New in ' + RB.version) + ' <span aria-hidden="true">&rarr;</span>';
      var chip = document.querySelector('.hero .chip');
      if (chip) chip.parentNode.insertBefore(badge, chip);
      else {
        var wrap = document.createElement('div');
        wrap.className = 'release-badge-row';
        wrap.appendChild(badge);
        heroH1.parentNode.insertBefore(wrap, heroH1);
      }
    }

    document.querySelectorAll('a[data-interest]').forEach(tag);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
