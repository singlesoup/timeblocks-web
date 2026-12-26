/* One price for each visitor: rupees in India, dollars everywhere else. Plain JS.
   - India is read from the browser's time zone. Nothing is asked or sent. It can be wrong for
     someone travelling, so the pages say that the final price is shown at checkout.
   - Fills every [data-price="full"] and [data-price="early"]. The HTML holds the dollar prices.
   - The early price is for the first 50 buyers (Dodo codes EARLY50 and INDIA50).
     ================= EARLY BIRD: edit here =================
     When a code is used up or has expired, set it to false. Every [data-early] part and the
     early-bird bar (platform.js) are then hidden.
     LEFT adds "12 of 50 left" to the bar. Use only the real number from Dodo; null shows no count. */
(function () {
  'use strict';

  var EARLY_BIRD = { india: true, world: true };
  var LEFT = { india: null, world: null };
  /* ======================================================== */

  var PRICES = {
    india: { full: '₹299', early: '₹99' },
    world: { full: '$9.99', early: '$4.99' }
  };

  var zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
  var place = zone === 'Asia/Kolkata' || zone === 'Asia/Calcutta' ? 'india' : 'world';

  document.querySelectorAll('[data-price]').forEach(function (el) {
    el.textContent = PRICES[place][el.getAttribute('data-price')];
  });
  window.TB_OFFER = { on: EARLY_BIRD[place], full: PRICES[place].full, early: PRICES[place].early, left: LEFT[place] };
  if (!EARLY_BIRD[place]) document.documentElement.classList.add('no-early-bird');
})();
