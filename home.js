/* The home page's small live parts: task picker, ticking timer, report tabs, clocks, sounds. */
(function () {
  'use strict';
  var $ = function (q, root) { return (root || document).querySelector(q); };
  var $$ = function (q, root) { return Array.prototype.slice.call((root || document).querySelectorAll(q)); };
  function press(buttons, on) { buttons.forEach(function (b) { b.setAttribute('aria-pressed', String(b === on)); }); }

  /* ---------- "It picks your next task" ----------
     A small example, not the app's own engine. */
  var picker = $('[data-picker]');
  if (picker) {
    var TASKS = {
      '15-low': ['Plan the weekend', '15m', 'It fits your 15 minutes and does not need much energy.'],
      '15-medium': ['Reply to emails', '15m', 'It fits your 15 minutes. A quick win.'],
      '15-high': ['Reply to emails', '15m', 'It fits your 15 minutes. A quick win.'],
      '30-low': ['Tidy the budget', '30m', 'It fits your 30 minutes and does not need much energy.'],
      '30-medium': ['Practice questions', '30m', 'It fits your 30 minutes and is in your Top 3.'],
      '30-high': ['Practice questions', '30m', 'It fits your 30 minutes and is in your Top 3.'],
      '60-low': ['Read chapter 5', '45m', 'It fits your hour, with time left for a break.'],
      '60-medium': ['Study chapter 4', '45m', 'It fits your hour and is in your Top 3.'],
      '60-high': ['Write report', '1h', 'It has room for deep work and is first in your Top 3.']
    };
    var min = '60', energy = 'high';
    var show = function () {
      var t = TASKS[min + '-' + energy];
      $('[data-task]', picker).textContent = t[0];
      $('[data-plan]', picker).textContent = 'Planned ' + t[1];
      $('[data-why]', picker).textContent = t[2];
    };
    ['min', 'energy'].forEach(function (kind) {
      var buttons = $$('[data-' + kind + ']', picker);
      buttons.forEach(function (b) {
        b.addEventListener('click', function () {
          press(buttons, b);
          if (kind === 'min') min = b.dataset.min; else energy = b.dataset.energy;
          show();
        });
      });
    });
    show();
  }

  /* ---------- the small timer counts down ---------- */
  var clock = $('[data-clock]');
  if (clock) {
    var LEFT = 36 * 60 + 55, started = Date.now();
    setInterval(function () {
      if (document.hidden) return;
      var left = LEFT - Math.floor((Date.now() - started) / 1000) % LEFT;
      clock.textContent = ('0' + Math.floor(left / 60)).slice(-2) + ':' + ('0' + left % 60).slice(-2);
      $('[data-arc]').style.strokeDasharray = (100 - left / 36) + ' 100';
    }, 1000);
  }

  /* ---------- report tabs ---------- */
  var tabs = $$('[data-report]'), shot = $('[data-report-img]');
  var ALT = {
    day: 'Day report: 2 hours 50 minutes of focus of 2 hours 20 minutes planned, with each task planned and done',
    week: 'Week report: 12 hours of focus of 11 hours 5 minutes planned, with a bar for each day',
    month: 'Month report: 29 hours 30 minutes of focus, with a calendar that is brighter on days with more focus'
  };
  function openTab(tab, focus) {
    tabs.forEach(function (t) {
      t.setAttribute('aria-selected', String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
    });
    shot.src = 'assets/app/report-' + tab.dataset.report + '.webp';
    shot.alt = ALT[tab.dataset.report];
    $('#report-panel').setAttribute('aria-labelledby', tab.id);
    if (focus) tab.focus();
  }
  tabs.forEach(function (tab, i) {
    tab.addEventListener('click', function () { openTab(tab); });
    tab.addEventListener('keydown', function (e) {
      var step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      openTab(tabs[(i + step + tabs.length) % tabs.length], true);
    });
  });

  /* ---------- clocks, fonts, themes: a font goes with the classic clock ---------- */
  var looks = $('[data-looks]');
  if (looks) {
    var face = 'flip', theme = 'black', picture = $('[data-look-img]', looks);
    var faces = $$('[data-clock], [data-font]', looks), themes = $$('[data-theme]', looks);
    var draw = function () {
      picture.src = 'assets/app/clock-' + face + '-' + theme + '.webp';
      picture.alt = 'TimeBlocks timer: ' + $$('[aria-pressed="true"]', looks).map(function (b) { return b.textContent; }).join(', ');
    };
    faces.forEach(function (b) { b.addEventListener('click', function () { press(faces, b); face = b.dataset.clock || b.dataset.font; draw(); }); });
    themes.forEach(function (b) { b.addEventListener('click', function () { press(themes, b); theme = b.dataset.theme; draw(); }); });
  }

  /* ---------- focus sounds, made in the browser, never downloaded ---------- */
  var box = $('[data-sounds]');
  var Ctx = window.AudioContext || window.webkitAudioContext;
  if (box && !Ctx) box.hidden = true;
  if (box && Ctx) {
    var ctx, master, layers, playing = false, sleep;
    var playButton = $('[data-sound-play]', box), layerButtons = $$('[data-layer]', box);
    var build = function () {
      ctx = new Ctx();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      layers = {};
      ['pink', 'pulse', 'binaural'].forEach(function (name) {
        layers[name] = ctx.createGain();
        layers[name].gain.value = 0;
        layers[name].connect(master);
      });
      // Pink noise, 8 seconds, with its end blended into its start so the loop has no click
      var n = 8 * ctx.sampleRate, join = ctx.sampleRate / 2, raw = new Float32Array(n + join);
      var a = 0, b = 0, c = 0, sum = 0, i;
      for (i = 0; i < raw.length; i++) {
        var w = Math.random() * 2 - 1;
        a = 0.99765 * a + w * 0.0990460;
        b = 0.96300 * b + w * 0.2965164;
        c = 0.57000 * c + w * 1.0526913;
        raw[i] = a + b + c + w * 0.1848;
        sum += raw[i] * raw[i];
      }
      var level = 0.08 / Math.sqrt(sum / raw.length);
      var buffer = ctx.createBuffer(1, n, ctx.sampleRate), data = buffer.getChannelData(0);
      for (i = 0; i < n; i++) {
        var k = i < join ? i / join : 1;
        data[i] = level * (i < join ? raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k) : raw[i]);
      }
      var noise = function () { var s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(); return s; };
      noise().connect(layers.pink);
      // Pulse: low noise that swells 16 times a second
      var low = ctx.createBiquadFilter(), swell = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
      low.type = 'lowpass'; low.frequency.value = 800;
      swell.gain.value = 0.8; depth.gain.value = 0.4; lfo.frequency.value = 16;
      lfo.connect(depth); depth.connect(swell.gain); lfo.start();
      noise().connect(low); low.connect(swell); swell.connect(layers.pulse);
      // Binaural: 192 Hz in the left ear, 208 Hz in the right
      var merge = ctx.createChannelMerger(2);
      [192, 208].forEach(function (hz, ear) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = hz; g.gain.value = 0.06;
        o.connect(g); g.connect(merge, 0, ear); o.start();
      });
      merge.connect(layers.binaural);
    };
    var fade = function (param, value, seconds) {
      param.cancelScheduledValues(ctx.currentTime);
      param.setTargetAtTime(value, ctx.currentTime, seconds / 3);
    };
    var mix = function () {
      layerButtons.forEach(function (b) { fade(layers[b.dataset.layer].gain, b.getAttribute('aria-pressed') === 'true' ? 1 : 0, 0.4); });
    };
    var setPlaying = function (on) {
      if (on && !ctx) build();
      if (!ctx) return;
      playing = on;
      clearTimeout(sleep);
      if (on) { ctx.resume(); mix(); } else { sleep = setTimeout(function () { ctx.suspend(); }, 1500); }
      fade(master.gain, on ? 0.7 : 0, 0.8);
      playButton.textContent = on ? 'Stop sound' : 'Play sound';
      playButton.setAttribute('aria-pressed', String(on));
    };
    playButton.addEventListener('click', function () { setPlaying(!playing); });
    layerButtons.forEach(function (b) {
      b.addEventListener('click', function () {
        b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
        if (!$('[data-layer][aria-pressed="true"]', box)) b.setAttribute('aria-pressed', 'true'); // one always stays on
        if (playing) mix();
      });
    });
    // The demo video has its own sound, so only one of them plays
    var video = $('.demo-video');
    if (video) video.addEventListener('play', function () { if (playing) setPlaying(false); });
  }
})();
