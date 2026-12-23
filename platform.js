/* Release badge, announcement bar, and the right download button for each computer. Plain JS.
   - Detects Mac or Linux desktops (not Android, iPhone, iPad or ChromeOS).
   - On a Mac, puts the Mac download first and points the header and plan buttons at it.
   - On a phone, says to open the site on a computer (html[data-phone], see home.css).
   - On Linux, shows the interest line ([data-linux]).
   - Tags every interest-form link ([data-interest="placement"]) with ?source=placement
     and sends a Vercel Analytics event on click, so placements can be compared. */
/* ================= ANNOUNCEMENT BAR: edit here =================
   One slim bar above the header on / and /ko. Set ANNOUNCEMENT to null to turn it off.
   - id:    change it whenever the message changes, so people who dismissed the old one see the new one
   - until: last day to show it (YYYY-MM-DD, visitor's local date). null = no end date
   - href:  optional link; leave null for text only */
var ANNOUNCEMENT = null; // OFF. Turn on for the Pro launch (early-bird offer). Template:
// var ANNOUNCEMENT = {
//   id: 'pro-early-bird',
//   until: '2027-02-28',
//   href: '/pro',
//   en: { text: 'TimeBlocks Pro is here. Early-bird price for the first 50 buyers.', short: 'Pro early-bird price is live.', link: 'See Pro' },
//   ko: { text: 'TimeBlocks Pro 출시. 처음 50명은 얼리버드 가격이에요.', short: 'Pro 얼리버드 가격 진행 중.', link: 'Pro 보기' }
// };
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

  function init() {
    var RB = RELEASE_BADGE;
    var heroH1 = document.querySelector('.hero h1');
    if (RB && RB.show && heroH1) {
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
    if (os) document.documentElement.setAttribute('data-os', os);
    if (windows) document.documentElement.setAttribute('data-windows', '');
    if (mobile) document.documentElement.setAttribute('data-phone', '');

    if (os === 'mac') {
      document.querySelectorAll('[data-cta]').forEach(function (row) {
        var mac = row.querySelector('[data-cta-mac]'), win = row.querySelector('[data-cta-win]');
        if (!mac || !win) return;
        mac.classList.add('btn-primary');
        win.classList.remove('btn-primary');
        row.insertBefore(mac, win);
      });
      document.querySelectorAll('[data-cta-header], [data-cta-plan]').forEach(function (a) { a.href = '/download/mac'; });
    }
    if (os === 'linux') document.querySelectorAll('[data-linux]').forEach(function (el) { el.hidden = false; });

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
    var A = ANNOUNCEMENT;
    if (A) {
      var today = new Date();
      var ymd = today.getFullYear() + '-' + ('0' + (today.getMonth() + 1)).slice(-2) + '-' + ('0' + today.getDate()).slice(-2);
      var copy = ko ? A.ko : A.en;
      if (copy && (!A.until || ymd <= A.until)) {
        var link = A.href ? '<a class="top-bar-cta" href="' + A.href + '" target="_blank" rel="noopener">' + copy.link + '</a>' : '';
        if (bar('tb-bar-dismissed-' + A.id, '<span>' + (narrow && copy.short ? copy.short : copy.text) + '</span>' + link, ko ? '공지' : 'Announcement') && A.href) {
          document.querySelector('.top-bar .top-bar-cta').addEventListener('click', function () {
            if (typeof window.va === 'function') window.va('event', { name: 'announcement_click', data: { id: A.id } });
          });
        }
      }
    }

    document.querySelectorAll('a[data-interest]').forEach(tag);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
