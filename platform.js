/* Mac/Linux interest nudges. Plain JS, no frameworks.
   - Detects Mac or Linux desktops (not Android, iPhone, iPad or ChromeOS).
   - Shows a dismissible top banner linking to the interest form (remembered in localStorage).
   - Reveals the bottom nudge ([data-os-nudge]) and fades it in when scrolled into view.
   - Tags every interest-form link ([data-interest="placement"]) with ?source=placement
     and sends a Vercel Analytics event on click, so placements can be compared.
   Windows visitors see none of this except the always-visible hero/FAQ links. */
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
    if (os) document.documentElement.setAttribute('data-os', os);
    var name = os === 'mac' ? 'Mac' : 'Linux';

    // Top banner (Mac/Linux only, dismissible)
    var key = 'tb-interest-banner-dismissed';
    var dismissed = false;
    try { dismissed = localStorage.getItem(key) === '1'; } catch (e) {}
    if (os && !dismissed) {
      var bar = document.createElement('div');
      bar.className = 'os-banner';
      bar.setAttribute('role', 'region');
      bar.setAttribute('aria-label', ko ? name + ' 알림' : name + ' notice');
      var text = ko
        ? '<span>' + name + (os === 'mac' ? '을' : '를') + ' 쓰시나요? TimeBlocks는 지금은 윈도우 전용이에요. ' + name + '용이 나오면 이메일 한 통만 보내 드릴게요.</span>'
        : '<span>On a ' + name + '? TimeBlocks is Windows-only for now. Get one email when the ' + name + ' version is ready.</span>';
      var cta = ko ? '알림 받기' : 'Notify me';
      bar.innerHTML = text +
        '<a class="os-banner-cta" data-interest="banner-top">' + cta + '</a>' +
        '<button type="button" class="os-banner-close" aria-label="' + (ko ? '닫기' : 'Dismiss') + '">&times;</button>';
      document.body.insertBefore(bar, document.body.firstChild);
      bar.querySelector('.os-banner-close').addEventListener('click', function () {
        bar.remove();
        try { localStorage.setItem(key, '1'); } catch (e) {}
      });
    }

    // Bottom nudge (Mac/Linux only), fades in when it scrolls into view
    var nudge = document.querySelector('[data-os-nudge]');
    if (nudge && os) {
      nudge.querySelectorAll('[data-os-name]').forEach(function (el) { el.textContent = name; });
      nudge.hidden = false;
      if ('IntersectionObserver' in window) {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { nudge.classList.add('is-visible'); io.disconnect(); }
          });
        }, { threshold: 0.3 });
        io.observe(nudge);
      } else {
        nudge.classList.add('is-visible');
      }
    }

    document.querySelectorAll('a[data-interest]').forEach(tag);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
