(function () {
  var PICTO = {/*PICTO*/};
  var ROUND = {
    semis: { title: 'Semifinals', sub: 'Winners reach the Final', picto: 'bracket' },
    final: { title: 'Final', sub: 'For the champion Trophy', picto: 'trophy' },
  };
  var SIZE = { phone: [390, 780], desktop: [1440, 900] };
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var state = {
    page: 'gc', round: 'semis', theme: 'dark', size: window.innerWidth < 760 ? 'phone' : 'desktop', motion: reduce ? 'reduce' : 'full', snow: 'on',
  };
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage'), device = $('device'), scroll = $('scroll'), fit = $('fit');

  function band() {
    var r = ROUND[state.round];
    return '<section class="po-band snow-cap" data-round="' + state.round + '" aria-label="Playoffs, ' + r.title + '. ' + r.sub + '.">'
      + '<div class="po-sky" aria-hidden="true"><i class="l far"></i><i class="l mid"></i><i class="l near"></i><i class="l gold"></i><i class="fw f1"></i><i class="fw f2"></i><i class="fw f3"></i></div>'
      + '<i class="po-lights top" aria-hidden="true"></i><i class="po-lights bot" aria-hidden="true"></i>'
      + '<div class="po-body"><span class="po-picto">' + PICTO[r.picto] + '</span>'
      + '<div class="po-words"><p class="po-title">' + r.title + '</p><p class="po-sub">' + r.sub + '</p></div>'
      + '<button type="button" class="po-toggle" id="po-toggle" aria-pressed="' + (state.snow === 'on') + '">Snow: ' + (state.snow === 'on' ? 'On' : 'Off') + '</button></div>'
      + '</section>';
  }

  function retrigger(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function fire() {
    if (state.round !== 'final' || state.snow !== 'on' || state.motion !== 'full') return;
    retrigger(device, 'fire');
  }

  function mount() {
    scroll.innerHTML = $('b-' + state.page + '-' + state.size).innerHTML.replace('<!--BAND-->', band());
    scroll.scrollTop = 0;
    // Each drift starts at its own place along the tile, so no two frames wear the same snow.
    Array.prototype.forEach.call(scroll.querySelectorAll('.snow-cap'), function (el, i) {
      el.style.setProperty('--cx', -(i * 58) + 'px');
    });
    fire();
  }

  function fitStage() {
    var w = SIZE[state.size][0] + 4, h = SIZE[state.size][1] + 4;
    var s = Math.min(1, fit.clientWidth / w);
    device.style.transform = 'scale(' + s + ')';
    fit.style.height = Math.ceil(h * s) + 'px';
  }

  function paint(remount) {
    ['theme', 'round', 'size', 'motion', 'snow'].forEach(function (key) { stage.setAttribute('data-' + key, state[key]); });
    Array.prototype.forEach.call(document.querySelectorAll('#controls button[data-k]'), function (b) {
      b.setAttribute('aria-pressed', String(state[b.getAttribute('data-k')] === b.getAttribute('data-v')));
    });
    if (remount) mount();
    var toggle = $('po-toggle');
    if (toggle) {
      toggle.setAttribute('aria-pressed', String(state.snow === 'on'));
      toggle.textContent = 'Snow: ' + (state.snow === 'on' ? 'On' : 'Off');
    }
    fitStage();
  }

  // The viewer's live score: the first pixel figure on the scoreboard.
  function viewerFigure(hero) {
    var all = hero.querySelectorAll('div, span, b');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (!el.children.length && /^\d+\.\d$/.test(el.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) >= 24) return el;
    }
    return null;
  }

  function score() {
    var hero = scroll.querySelector('.board-hero');
    if (!hero) return;
    hero.scrollIntoView({ block: 'nearest' });
    var fig = viewerFigure(hero);
    if (fig) {
      fig.textContent = (parseFloat(fig.textContent) + 6).toFixed(1);
      retrigger(fig, 'scored');
    }
    if (state.motion === 'full') {
      retrigger(hero, 'knock');
      var puff = hero.querySelector('.puff');
      if (!puff) {
        puff = document.createElement('i');
        puff.className = 'puff';
        puff.setAttribute('aria-hidden', 'true');
        hero.appendChild(puff);
      }
      retrigger(puff, 'go');
    }
    fire();
  }

  $('controls').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-k]');
    if (!b) return;
    var key = b.getAttribute('data-k');
    state[key] = b.getAttribute('data-v');
    paint(key === 'page' || key === 'round' || key === 'size');
  });
  $('score').addEventListener('click', score);
  scroll.addEventListener('click', function (e) {
    if (e.target.closest('a')) e.preventDefault();
    if (e.target.closest('.po-toggle')) {
      state.snow = state.snow === 'on' ? 'off' : 'on';
      paint(false);
    }
  });
  window.addEventListener('resize', fitStage);
  paint(true);
})();
