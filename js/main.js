(function () {
  var panel = document.getElementById('panel');
  var pathEl = document.getElementById('panel-path');
  var backBtn = document.getElementById('panel-back');
  var hint = document.getElementById('hint');
  var views = panel.querySelectorAll('.view');
  var opener = null;

  function show(name, fromEl) {
    var target = null;
    views.forEach(function (v) {
      var match = v.getAttribute('data-view') === name;
      v.hidden = !match;
      if (match) target = v;
    });
    if (!target) return close();
    if (fromEl && panel.hidden) opener = fromEl;
    panel.hidden = false;
    hint.hidden = true;
    document.body.classList.add('panel-open');
    pathEl.textContent = target.getAttribute('data-path');
    backBtn.hidden = name.indexOf('projects/') !== 0;
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
  }

  function close() {
    panel.hidden = true;
    hint.hidden = false;
    document.body.classList.remove('panel-open');
    views.forEach(function (v) { v.hidden = true; });
    if (opener && document.contains(opener)) opener.focus({ preventScroll: true });
    opener = null;
  }

  // Clicking anywhere outside the open panel closes it, except on things
  // that open another panel or the lights toggle. The press is tracked so a
  // text selection dragged out of the panel doesn't count as outside.
  var pressedInPanel = false;
  document.addEventListener('pointerdown', function (e) {
    pressedInPanel = panel.contains(e.target);
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-open]');
    var startedInside = pressedInPanel;
    pressedInPanel = false;
    if (el) return show(el.getAttribute('data-open'), el);
    if (panel.hidden || startedInside || panel.contains(e.target)) return;
    if (e.target.closest('.lightctl, #weather, #bottle-btn')) return;
    close();
  });
  document.getElementById('panel-close').addEventListener('click', close);
  backBtn.addEventListener('click', function () { show('projects'); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!lightsMenu.hidden) return toggleLightsMenu(false, true);
    if (!panel.hidden) close();
  });

  var stage = document.getElementById('stage');
  var scene = stage.querySelector('.scene');

  // The artwork is inlined (not an <img>) so the page CSS can animate it
  // and dim it with the lights toggle.
  fetch('scene/porch.svg?v=59')
    .then(function (r) { return r.ok ? r.text() : ''; })
    .then(function (svg) {
      scene.insertAdjacentHTML('afterbegin', svg);
      var art = scene.querySelector('svg');
      // The rain patterns fall via SMIL, which CSS can't stop; pause it here.
      if (art && art.pauseAnimations && window.matchMedia('(prefers-reduced-motion: reduce)').matches) art.pauseAnimations();
      applyPreset();
      loadScore();
      startTurkey();
      updateRace();
      loadRunLog();
      loadProjects();
      startBottle();
      startFootball();
      startSanta();
      if (!xmasOn) setSunset(document.body.classList.contains('sunset'), true);
      if (previewGameDay) setGameDay(true);
    })
    .catch(function () {});

  // Show the welcome only where the scene leaves real room under it;
  // on narrow screens it always sits below the scene.
  var welcome = document.getElementById('welcome');
  var narrow = window.matchMedia('(max-width: 760px)');
  function fitWelcome() {
    var room = narrow.matches || stage.clientHeight - scene.offsetHeight >= 170;
    welcome.hidden = !room;
    stage.classList.toggle('has-welcome', room);
  }
  fitWelcome();
  window.addEventListener('resize', fitWelcome);

  // Thanksgiving in November, Christmas Dec 1 to 26, New Year's Eve Dec 27
  // to Jan 2. ?thanksgiving, ?xmas or ?nye previews one any time.
  var today = new Date();
  var month = today.getMonth(), date = today.getDate();
  var q = location.search;
  var xmasOn = /[?&]xmas\b/.test(q) || (month === 11 && date <= 26 && !/[?&]nye\b/.test(q));
  var nyeOn = !xmasOn && (/[?&]nye\b/.test(q) || (month === 11 && date >= 27) || (month === 0 && date <= 2));
  if (xmasOn) document.body.classList.add('xmas-on');
  else if (nyeOn) document.body.classList.add('nye-on');
  else if (month === 10 || /[?&]thanksgiving\b/.test(q)) document.body.classList.add('autumn-on');

  // Every load starts from the bare porch: no open panel, no restored scroll.
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  // Light control: a footer button that drops up a menu with the on/off
  // switch and the string light colors.
  var lightsMenuBtn = document.getElementById('lights-btn');
  var lightsMenu = document.getElementById('lights-menu');
  function toggleLightsMenu(open, refocus) {
    lightsMenu.hidden = !open;
    lightsMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      var picked = lightsMenu.querySelector('.swatch[aria-checked="true"]');
      (picked || lightsMenu.querySelector('button')).focus();
    } else if (refocus) {
      lightsMenuBtn.focus();
    }
  }
  lightsMenuBtn.addEventListener('click', function () { toggleLightsMenu(lightsMenu.hidden); });
  document.addEventListener('click', function (e) {
    if (!lightsMenu.hidden && !e.target.closest('.lightctl')) toggleLightsMenu(false);
  });

  var lightsBtn = document.getElementById('lights');
  var lightsLabel = document.getElementById('lights-label');
  function setLights(on) {
    document.body.classList.toggle('lights-off', !on);
    lightsBtn.setAttribute('aria-checked', on ? 'true' : 'false');
    lightsLabel.textContent = on ? 'String lights on' : 'String lights off';
  }
  setLights(true);
  try { localStorage.removeItem('porch.lights'); } catch (e) {}
  lightsBtn.addEventListener('click', function () {
    setLights(document.body.classList.contains('lights-off'));
  });

  // Time of day: a click on the moon switches to sunset, and a click on the
  // sun switches back to night. ?sunset starts the page at sunset.
  var weatherBtn = document.getElementById('weather');
  var weatherLabel = weatherBtn.querySelector('.hs-label');
  // The swap is staged: the outgoing body sinks below the water, the sky
  // fades over, then the incoming one comes down from the top to its spot.
  var moonEl = null, sunEl = null, skyTimer = null;
  function place(el, y, how) {
    if (!el) return;
    el.style.transition = how || 'none';
    el.style.transform = 'translateY(' + y + 'px)';
  }
  function setSunset(on, instant) {
    var svg = scene.querySelector('svg');
    moonEl = moonEl || (svg && svg.querySelector('#moon'));
    sunEl = sunEl || (svg && svg.querySelector('#sun'));
    var leaving = on ? moonEl : sunEl, coming = on ? sunEl : moonEl;
    clearTimeout(skyTimer);
    var body = document.body;
    if (instant || !leaving || !coming) {
      place(leaving, on ? 300 : -720);
      place(coming, 0);
      body.classList.remove('sky-moving');
      body.classList.toggle('sun-up', on);
    } else {
      place(leaving, on ? 300 : 160, 'transform 1.9s cubic-bezier(.5,0,.75,.4)');
      place(coming, -720);
      coming.getBoundingClientRect();
      place(coming, 0, 'transform 2.6s cubic-bezier(.2,.75,.3,1) 1.4s');
      // Hide the click box until the incoming sun or moon has settled, then put it on top of it.
      body.classList.add('sky-moving');
      skyTimer = setTimeout(function () {
        body.classList.toggle('sun-up', on);
        body.classList.remove('sky-moving');
      }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 4000);
    }
    document.body.classList.toggle('sunset', on);
    weatherBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    weatherBtn.setAttribute('aria-label', on ? 'Look at the sun: back to night' : 'Look at the moon: switch to sunset');
    weatherLabel.textContent = on ? 'Back to night' : 'Watch the sunset';
  }
  if (!xmasOn && /[?&]sunset\b/.test(location.search)) document.body.classList.add('sunset');
  // At Christmas it always snows, whatever the real weather is doing.
  if (xmasOn) {
    document.body.classList.add('snowing');
    weatherBtn.removeAttribute('aria-pressed');
    weatherBtn.setAttribute('aria-label', 'Look at the moon: bring out the northern lights');
    weatherLabel.textContent = 'Northern lights';
  }
  // Christmas: a click on the moon brings out the northern lights for a while.
  var auroraTimer = null;
  function northernLights() {
    document.body.classList.add('aurora');
    clearTimeout(auroraTimer);
    auroraTimer = setTimeout(function () { document.body.classList.remove('aurora'); }, 12000);
  }
  // One click switches the time of day (northern lights at Christmas);
  // five quick clicks start a meteor shower instead.
  var moonClicks = 0, moonTimer = null;
  weatherBtn.addEventListener('click', function () {
    if (document.body.classList.contains('sky-moving')) return;
    moonClicks++;
    clearTimeout(moonTimer);
    if (moonClicks >= 5) {
      moonClicks = 0;
      meteorShower();
      return;
    }
    moonTimer = setTimeout(function () {
      moonClicks = 0;
      if (xmasOn) return northernLights();
      setSunset(!document.body.classList.contains('sunset'));
    }, 350);
  });

  // November turkey: pops out from behind something, hangs around a few
  // seconds, ducks back out of sight and turns up somewhere else.
  // x/y = where his feet go, s = size, f = facing (1 right, -1 left),
  // dx/dy = where he slides in from, clip = what's visible (hides him
  // behind the ledge, a post, the desk, the server or the bottom edge).
  var TURKEY_SPOTS = [
    { x: 478, y: 597, s: 1, f: 1, dx: 0, dy: 66, clip: [0, 0, 1600, 597] },
    { x: 1250, y: 597, s: 1, f: -1, dx: 0, dy: 66, clip: [0, 0, 1600, 597] },
    { x: 1484, y: 738, s: 1.1, f: -1, dx: 64, dy: 0, clip: [0, 0, 1506, 900] },
    { x: 118, y: 742, s: 1.1, f: 1, dx: -64, dy: 0, clip: [94, 0, 1506, 900] },
    { x: 720, y: 930, s: 1.4, f: 1, dx: 0, dy: 100, clip: [0, 0, 1600, 900] },
    { x: 1426, y: 892, s: 1.1, f: -1, dx: 60, dy: 0, clip: [0, 0, 1448, 900] },
    { x: 1096, y: 694, s: .9, f: -1, dx: 0, dy: 60, clip: [0, 0, 1600, 690] }
  ];
  function startTurkey() {
    var svg = scene.querySelector('svg');
    var slide = svg && svg.querySelector('#turkey-slide');
    if (!slide || !(xmasOn || document.body.classList.contains('autumn-on'))) return;
    var pos = svg.querySelector('#turkey-pos');
    var clip = svg.querySelector('#tk-clip rect');
    var gobble = svg.querySelector('#turkey-gobble');
    var say = svg.querySelector('#tk-say');
    var bubble = svg.querySelector('#tk-bubble');
    var tail = svg.querySelector('#tk-tail');
    // He takes turns giving away the porch's easter eggs, with a gobble now and then.
    // Each hint can carry a small second line (the Gamecocks one warns about the sound).
    // At Christmas an elf does the talking: snow instead of rain, and a jingle.
    var CALL = xmasOn ? 'JINGLE JINGLE!' : 'GOBBLE!';
    // The sky hints are worked out when he says them, so they name the sun
    // at sunset and the moon at night.
    function sky() { return document.body.classList.contains('sunset') ? 'SUN' : 'MOON'; }
    var HINTS = [['TYPE GAMECOCKS FOR A SURPRISE!', 'HEADS UP: IT PLAYS SOUND'],
      function () { return 'CLICK THE ' + sky() + ' 5 TIMES FAST!'; },
      xmasOn ? 'CLICK THE MOON FOR NORTHERN LIGHTS'
        : function () { return sky() === 'SUN' ? 'CLICK THE SUN FOR NIGHTTIME' : 'CLICK THE MOON FOR A SUNSET'; },
      'WATCH THE WATER FOR A BOTTLE', 'TRY THE KONAMI CODE!', CALL].filter(Boolean);
    var hintAt = 0;
    var say2 = svg.querySelector('#tk-say2');
    var note = svg.querySelector('#tk-note');
    var speaker = svg.querySelector('#tk-speaker');
    function speak(p, line) {
      var main = typeof line === 'string' ? line : line[0];
      var sub = typeof line === 'string' ? '' : line[1];
      say.textContent = main;
      say2.textContent = sub;
      note.style.display = sub ? '' : 'none';
      var w = say.getComputedTextLength ? say.getComputedTextLength() : main.length * 11;
      var w2 = sub && say2.getComputedTextLength ? say2.getComputedTextLength() + 22 : 0;
      var half = Math.max(w, w2) / 2 + 14;
      var tall = sub ? 16 : 0;
      if (sub) {
        say2.setAttribute('x', 11);
        speaker.setAttribute('transform', 'translate(' + (-w2 / 2).toFixed(1) + ' 18)');
      }
      var headX = p.x + p.f * 16 * p.s;
      var cx = Math.max(half + 8, Math.min(1592 - half, p.x + p.f * 30 * p.s));
      var tx = Math.max(-half + 14, Math.min(half - 18, headX - cx));
      bubble.setAttribute('x', -half);
      bubble.setAttribute('width', half * 2);
      bubble.setAttribute('height', 32 + tall);
      tail.setAttribute('points', (tx - 7) + ',' + (12 + tall) + ' ' + (tx + 7) + ',' + (12 + tall) + ' ' + (tx - 3 * p.f) + ',' + (24 + tall));
      gobble.setAttribute('transform', 'translate(' + cx.toFixed(1) + ' ' + (p.y - 72 * p.s - 22 - tall).toFixed(1) + ')');
    }
    var last = -1;
    function away(p) { return 'translate(' + p.dx + 'px,' + p.dy + 'px)'; }
    function visit() {
      var i;
      do { i = Math.floor(Math.random() * TURKEY_SPOTS.length); } while (i === last);
      last = i;
      var p = TURKEY_SPOTS[i];
      slide.style.transition = 'none';
      slide.style.transform = away(p);
      pos.setAttribute('transform', 'translate(' + p.x + ' ' + p.y + ') scale(' + (p.f * p.s) + ' ' + p.s + ')');
      gobble.setAttribute('opacity', '0');
      clip.setAttribute('x', p.clip[0]);
      clip.setAttribute('y', p.clip[1]);
      clip.setAttribute('width', p.clip[2]);
      clip.setAttribute('height', p.clip[3]);
      slide.style.visibility = 'visible';
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          slide.style.transition = 'transform .6s cubic-bezier(.2,.9,.3,1.25)';
          slide.style.transform = 'translate(0px,0px)';
        });
      });
      var line = HINTS[hintAt++ % HINTS.length];
      if (typeof line === 'function') line = line();
      var stay = line === CALL ? 3200 + Math.random() * 1500 : (typeof line === 'string' ? 5200 : 6400) + Math.random() * 1200;
      setTimeout(function () { speak(p, line); gobble.setAttribute('opacity', '1'); }, 800);
      setTimeout(function () { gobble.setAttribute('opacity', '0'); }, stay - 300);
      setTimeout(function () {
        slide.style.transition = 'transform .45s ease-in';
        slide.style.transform = away(p);
        setTimeout(function () {
          slide.style.visibility = 'hidden';
          setTimeout(visit, 4000 + Math.random() * 7000);
        }, 500);
      }, stay);
    }
    setTimeout(visit, 2500);
  }

  // Race countdown on the calendar pinned to the screen (by calendar day).
  var RACE_DAY = Date.UTC(2027, 3, 3); // Cooper River Bridge Run
  function updateRace() {
    var svg = scene.querySelector('svg');
    var big = svg && svg.querySelector('#race-days');
    if (!big) return;
    var label = svg.querySelector('#race-label');
    var t = new Date();
    var days = Math.round((RACE_DAY - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
    big.removeAttribute('textLength');
    big.setAttribute('font-size', days > 0 ? 34 : 22);
    if (days > 1) { big.textContent = days; label.textContent = 'DAYS TO GO'; }
    else if (days === 1) { big.textContent = '1'; label.textContent = 'DAY TO GO'; }
    else if (days === 0) { big.textContent = 'GO!'; label.textContent = 'RACE DAY'; }
    else { big.textContent = 'DONE'; label.textContent = 'FINISHED'; }
  }

  // Run log clipboard: Strava totals synced on the homelab and served at
  // status.willcolumbia.me/runs.json; data/runs.json is the fallback.
  // Run log in the Training panel: last 4 runs from Strava, synced on the
  // homelab and served at status.willcolumbia.me/runs.json (data/runs.json
  // is the fallback).
  function loadRunLog() {
    var list = document.getElementById('runs-list');
    function json(url) { return fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.json(); }); }
    function md(iso) { var d = new Date(iso + 'T12:00:00'); return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate(); }
    json('https://status.willcolumbia.me/runs.json').then(function (d) {
      if (d.status !== 'ok' && d.status !== 'stale') throw d.status;
      return d;
    }).catch(function () { return json('data/runs.json?v=59'); }).then(function (d) {
      var runs = (d && d.recent) || [];
      list.textContent = '';
      if (!runs.length) {
        var none = document.createElement('p');
        none.className = 'subtle';
        none.textContent = 'No runs synced yet.';
        list.appendChild(none);
      }
      runs.forEach(function (run) {
        var e = document.createElement('div');
        e.className = 'entry';
        [['when', md(run.date)],
         ['role', (+run.mi).toFixed(1) + ' mi'],
         ['where', [run.pace && run.pace + ' /mi', run.time, run.elev_ft != null && run.elev_ft + ' ft climb'].filter(Boolean).join(' \u00b7 ')]
        ].forEach(function (part) {
          var span = document.createElement('span');
          span.className = part[0];
          span.textContent = part[1];
          e.appendChild(span);
        });
        list.appendChild(e);
      });
      if (d && d.week_mi != null) {
        document.getElementById('rt-week').textContent = d.week_mi.toFixed(1) + ' mi';
        document.getElementById('rt-month').textContent = d.four_week_mi.toFixed(1) + ' mi over ' + d.runs_4wk + ' runs';
        document.getElementById('runs-totals').hidden = false;
      }
    }).catch(function () {
      list.textContent = 'Couldn\'t reach the run log right now.';
    });
  }

  // Project log: projects logged from my phone (or by Claude) in the goal
  // tracker on the homelab. Public ones are served at
  // status.willcolumbia.me/projects.json and fill the laptop's git log, the
  // pegboard's skills map and the whiteboard. On localhost a local copy
  // (data/projects.local.json, not in git) stands in so drafts can be previewed.
  var projects = [];
  function loadProjects() {
    var local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
    var url = local ? 'data/projects.local.json?' + Date.now() : 'https://status.willcolumbia.me/projects.json';
    fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (d) {
      projects = (d && d.projects) || [];
      renderLog('all');
      renderSkills(d.skills || []);
      renderWhiteboard(d.skills || []);
    }).catch(function () {
      document.getElementById('pl-log').textContent = 'Couldn\'t reach the project log right now.';
      document.getElementById('wb-notes-list').textContent = 'Couldn\'t reach the board right now.';
    });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function niceDate(iso, short) {
    var d = new Date(iso + 'T12:00:00');
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
    return short ? m + ' ' + d.getDate() : m + ' ' + d.getDate() + ', ' + d.getFullYear();
  }
  function shortHash(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ('0000000' + (h >>> 0).toString(16)).slice(-7);
  }
  function kindTag(k) { return el('span', 'kind ' + k, k.toUpperCase()); }

  function renderLog(filter, openId) {
    var log = document.getElementById('pl-log');
    var bar = document.getElementById('pl-filter');
    var work = projects.filter(function (p) { return p.kind === 'work'; }).length;
    var home = projects.length - work;
    bar.textContent = '';
    [['all', 'ALL ' + projects.length], ['work', 'WORK ' + work], ['home', 'HOME ' + home]].forEach(function (f) {
      if (f[0] !== 'all' && !(f[0] === 'work' ? work : home)) return;
      var b = el('button', 'chip' + (filter === f[0] ? ' on' : ''), f[1]);
      b.type = 'button';
      b.setAttribute('aria-pressed', filter === f[0]);
      b.addEventListener('click', function () { renderLog(f[0]); });
      bar.appendChild(b);
    });
    log.textContent = '';
    var shown = projects.filter(function (p) { return filter === 'all' || p.kind === filter; });
    if (!shown.length) log.appendChild(el('p', 'subtle', 'Nothing logged yet. Check back soon.'));
    shown.forEach(function (p) {
      var line = el('button', 'ln');
      line.type = 'button';
      line.setAttribute('aria-expanded', p.id === openId);
      line.appendChild(el('span', 'h', shortHash(p.id)));
      var txt = el('span');
      txt.appendChild(el('span', 'msg', p.title + ' '));
      txt.appendChild(kindTag(p.kind));
      txt.appendChild(document.createElement('br'));
      txt.appendChild(el('span', 'meta', niceDate(p.date)));
      line.appendChild(txt);
      var more = el('div', 'show');
      more.hidden = p.id !== openId;
      // Plain sections: a small label over readable text. "What I did" is
      // split into one bullet per sentence so it scans; the result stands out.
      function sec(label, cls) {
        var box = el('div', 'sec' + (cls ? ' ' + cls : ''));
        box.appendChild(el('div', 'sec-k', label));
        more.appendChild(box);
        return box;
      }
      if (p.problem) sec('The problem').appendChild(el('p', null, p.problem));
      if (p.did) {
        var ul = el('ul');
        p.did.replace(/([.!?])\s+(?=[A-Z])/g, '$1\n').split('\n').forEach(function (t) { ul.appendChild(el('li', null, t)); });
        sec('What I did').appendChild(ul);
      }
      if (p.result) sec('Result', 'res').appendChild(el('p', null, p.result));
      if (p.tools.length) {
        var tags = el('div', 'tags');
        p.tools.forEach(function (t) { tags.appendChild(el('span', 'tag ' + (p.kind === 'work' ? 'amber' : 'teal'), t)); });
        sec('Tools').appendChild(tags);
      }
      if (p.link) {
        var a = el('a', null, p.link.replace(/^https:\/\//, '') + ' \u2197');
        a.href = p.link; a.target = '_blank'; a.rel = 'noopener';
        more.appendChild(a);
      }
      line.addEventListener('click', function () {
        var open = line.getAttribute('aria-expanded') !== 'true';
        line.setAttribute('aria-expanded', open);
        more.hidden = !open;
      });
      log.appendChild(line);
      log.appendChild(more);
    });
    document.getElementById('pl-sum').textContent = projects.length
      ? projects.length + (projects.length === 1 ? ' project' : ' projects') + ' \u00b7 ' + work + ' at work \u00b7 ' + home + ' at home. Click a line to expand it.'
      : 'Things I have built or fixed, at work and at home.';
  }

  function openLog(id) {
    show('projects/log');
    renderLog('all', id);
    var line = document.querySelector('#pl-log .ln[aria-expanded="true"]');
    if (line) line.scrollIntoView({ block: 'nearest' });
  }

  function renderSkills(skills) {
    var grid = document.getElementById('sk-grid');
    var top = skills.length ? skills[0].count : 1;
    grid.textContent = '';
    document.getElementById('sk-sum').textContent = skills.length
      ? skills.length + ' tools across ' + projects.length + (projects.length === 1 ? ' project' : ' projects') + '. Click one to see where I used it.'
      : 'Nothing logged yet. Check back soon.';
    function pick(s, btn) {
      grid.querySelectorAll('.skb').forEach(function (b) { b.setAttribute('aria-pressed', b === btn); });
      document.getElementById('sk-head').textContent = s.name.toUpperCase() + ' \u00b7 used in ' + s.count + (s.count === 1 ? ' project' : ' projects');
      var uses = document.getElementById('sk-uses');
      uses.textContent = '';
      s.projects.forEach(function (id) {
        var p = projects.filter(function (x) { return x.id === id; })[0];
        if (!p) return;
        var b = el('button', 'row inline');
        b.type = 'button';
        b.appendChild(el('span', 'lbl', p.title));
        b.appendChild(el('span', 'val', 'git log \u203a'));
        b.addEventListener('click', function () { openLog(p.id); });
        uses.appendChild(b);
      });
    }
    skills.forEach(function (s, i) {
      var b = el('button', 'skb');
      b.type = 'button';
      var nm = el('span', 'nm');
      nm.appendChild(el('span', null, s.name));
      nm.appendChild(el('span', 'ct', String(s.count)));
      b.appendChild(nm);
      var bar = el('span', 'skbar');
      var fill = el('i');
      fill.style.width = Math.round(100 * s.count / top) + '%';
      bar.appendChild(fill);
      b.appendChild(bar);
      b.addEventListener('click', function () { pick(s, b); });
      grid.appendChild(b);
      if (i === 0) pick(s, b);
    });
  }

  // Whiteboard: "the done list". Every logged task is a sticky note with a
  // check on it, yellow for work and teal for home, newest first.
  var NOTE_COLOR = { work: '#ffe27a', home: '#a8e6dc' };
  function renderWhiteboard(skills) {
    var work = projects.filter(function (p) { return p.kind === 'work'; }).length;
    document.getElementById('wbs-all').textContent = projects.length;
    document.getElementById('wbs-work').textContent = work;
    document.getElementById('wbs-home').textContent = projects.length - work;
    document.getElementById('wbs-tools').textContent = skills.length;
    var wall = document.getElementById('wb-notes-list');
    wall.textContent = '';
    if (!projects.length) wall.appendChild(el('p', 'subtle', 'Nothing on the board yet. Check back soon.'));
    projects.forEach(function (p, i) {
      var n = el('button', 'note ' + p.kind);
      n.type = 'button';
      n.style.setProperty('--tilt', [-1.6, 1.2, -0.6, 1.8, -1.2, 0.8][i % 6] + 'deg');
      n.setAttribute('aria-label', 'Done: ' + p.title + ', ' + niceDate(p.date) + '. Open in the git log');
      var top = el('span', 'note-top');
      top.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5"/></svg>';
      top.appendChild(el('span', null, niceDate(p.date, true) + ' \u00b7 ' + p.kind.toUpperCase()));
      n.appendChild(top);
      n.appendChild(el('span', 'note-title', p.title));
      n.addEventListener('click', function () { openLog(p.id); });
      wall.appendChild(n);
    });

    // the board itself: up to 8 notes, 4 across and 2 down
    var svg = scene.querySelector('svg');
    if (!svg || !svg.querySelector('#wb-notes')) return;
    svg.querySelector('#wb-count').textContent = projects.length + ' DONE';
    var NS = 'http://www.w3.org/2000/svg';
    function node(tag, attrs, text) {
      var e = document.createElementNS(NS, tag);
      for (var k in attrs) e.setAttribute(k, attrs[k]);
      if (text != null) e.textContent = text;
      return e;
    }
    function lines(title) {
      var out = [''];
      title.toUpperCase().split(/\s+/).forEach(function (w) {
        var cur = out[out.length - 1];
        if ((cur + ' ' + w).trim().length <= 9) out[out.length - 1] = (cur + ' ' + w).trim();
        else out.push(w.slice(0, 9));
      });
      if (out.length > 3) { out = out.slice(0, 3); out[2] = out[2].slice(0, 7) + '..'; }
      return out;
    }
    var g = svg.querySelector('#wb-notes');
    while (g.firstChild) g.removeChild(g.firstChild);
    var extra = projects.length > 8 ? projects.length - 7 : 0;
    var shown = projects.slice(0, extra ? 7 : 8);
    shown.concat(extra ? [{ more: extra }] : []).forEach(function (p, i) {
      var x = 301 + (i % 4) * 57, y = 499 + Math.floor(i / 4) * 42;
      var tilt = [-3, 2, -1.5, 3, 2.5, -2, 1, -2.5][i];
      var note = node('g', { transform: 'translate(' + (x + 26) + ' ' + (y + 19) + ') rotate(' + tilt + ')' });
      note.appendChild(node('rect', { x: -25, y: -18, width: 52, height: 38, fill: '#000', opacity: '.18' }));
      note.appendChild(node('rect', { x: -26, y: -19, width: 52, height: 38, fill: p.more ? '#f2e3c4' : NOTE_COLOR[p.kind] || NOTE_COLOR.work }));
      note.appendChild(node('rect', { x: -9, y: -22, width: 18, height: 6, fill: '#fff', opacity: '.55' }));
      if (p.more) {
        note.appendChild(node('text', { x: 0, y: 2, 'text-anchor': 'middle', 'font-size': 8, fill: '#3a2a1a' }, '+' + p.more));
        note.appendChild(node('text', { x: 0, y: 11, 'text-anchor': 'middle', 'font-size': 6, fill: '#3a2a1a' }, 'MORE'));
      } else {
        note.appendChild(node('path', { d: 'M-22 -12 l3 3 l6 -7', fill: 'none', stroke: '#2a7a4a', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
        lines(p.title).forEach(function (ln, k) {
          note.appendChild(node('text', { x: -22, y: -1 + k * 8, 'font-size': 6, fill: '#2a2418' }, ln));
        });
      }
      g.appendChild(note);
    });
  }

  // Secret: type "gamecock" (or the Konami code) and the string lights
  // chase garnet and black, the laptop shows the Gamecocks logo, the turkey
  // pops up over it waving a rally towel, and media/audio/gameday.mp3 plays
  // if that file is there.
  var cheering = false;
  var cheerAudio = null;
  function goCocks() {
    var svg = scene.querySelector('svg');
    if (!svg || cheering) return;
    cheering = true;
    // Feet go just behind the top edge of the laptop, or of the TV on game day.
    var edge = document.body.classList.contains('gameday') ? 351 : 466;
    var rally = svg.querySelector('#rally-pos');
    if (rally) {
      rally.setAttribute('transform', 'translate(830 ' + (edge + 20) + ') scale(1.7)');
      svg.querySelector('#rally-clip-rect').setAttribute('height', edge);
    }
    document.body.classList.add('cheering');
    try {
      cheerAudio = cheerAudio || new Audio('media/audio/gameday.mp3');
      cheerAudio.currentTime = 0;
      cheerAudio.volume = .6;
      var playing = cheerAudio.play();
      if (playing && playing.catch) playing.catch(function () {});
    } catch (e) {}
    var defs = svg.querySelector('defs');
    var g = svg.querySelector('#pz-cheer');
    if (!g) {
      g = document.createElementNS(SVGNS, 'radialGradient');
      g.setAttribute('id', 'pz-cheer');
      [[0, .55], [.45, .2], [1, 0]].forEach(function (o) {
        var st = document.createElementNS(SVGNS, 'stop');
        st.setAttribute('offset', o[0]);
        st.setAttribute('stop-opacity', o[1]);
        st.setAttribute('stop-color', '#ff2b3b');
        g.appendChild(st);
      });
      defs.appendChild(g);
    }
    svg.querySelectorAll('#pz-warm stop').forEach(function (st) { st.setAttribute('stop-color', '#c41e3a'); });
    var lanterns = svg.querySelectorAll('.lantern');
    var board = svg.querySelector('#sb-st');
    var boardText = board ? board.textContent : '';
    if (board) board.textContent = 'GO COCKS!';
    var frame = 0;
    var timer = setInterval(function () {
      lanterns.forEach(function (l, n) {
        var on = (n + frame) % 2 === 0;
        l.querySelector('circle').setAttribute('fill', on ? 'url(#pz-cheer)' : 'none');
        l.querySelector('ellipse').setAttribute('fill', on ? '#ff2b3b' : '#1a1414');
      });
      frame++;
    }, 320);
    setTimeout(function () {
      clearInterval(timer);
      cheering = false;
      document.body.classList.remove('cheering');
      if (cheerAudio) cheerAudio.pause();
      if (board && board.textContent === 'GO COCKS!') board.textContent = boardText;
      applyPreset();
    }, 9000);
  }
  var KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
  var konamiAt = 0, typed = '';
  document.addEventListener('keydown', function (e) {
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    konamiAt = k === KONAMI[konamiAt] ? konamiAt + 1 : (k === KONAMI[0] ? 1 : 0);
    if (konamiAt === KONAMI.length) { konamiAt = 0; goCocks(); }
    if (k.length === 1) {
      typed = (typed + k).slice(-8);
      if (typed === 'gamecock') { typed = ''; goCocks(); }
    }
  });

  // Secret: five quick clicks on the moon set off a meteor shower.
  var showerTimer = null;
  function meteorShower() {
    var svg = scene.querySelector('svg');
    var g = svg && svg.querySelector('#meteor-shower');
    if (!g) return;
    if (document.body.classList.contains('sunset')) setSunset(false);
    var html = '';
    for (var i = 0; i < 28; i++) {
      html += '<g transform="translate(' + Math.round(200 + Math.random() * 1350) + ' ' + Math.round(20 + Math.random() * 260) + ')">' +
        '<g class="meteor-once" style="animation-delay:' + (Math.random() * 4.5).toFixed(2) + 's;animation-duration:' + (.8 + Math.random() * .6).toFixed(2) + 's">' +
        '<path d="M0 0 l90 -45" stroke="url(#pz-meteor)" stroke-width="1.6" stroke-linecap="round"/><circle r="1.6" fill="#fff"/></g></g>';
    }
    g.innerHTML = html;
    clearTimeout(showerTimer);
    showerTimer = setTimeout(function () { g.innerHTML = ''; }, 7000);
  }

  // Secret: a message in a bottle drifts past now and then. Click it for a note.
  var FACTS = [
    'I helped coach Riverside High School to its fifth straight 5A state title in the 2024-25 season.',
    'My home server runs 13 Docker containers, including the chess app you can find under Projects.',
    'This whole porch is drawn by hand in SVG, from the string lights down to the floorboards.',
    'I\'m training for the Cooper River Bridge Run on April 3, a 10K over the Ravenel Bridge.',
    'I managed Greer Event Rentals for four and a half years, before and during college.',
    'I was a computer science teaching assistant at USC for a year and a half.',
    'My chess app lets you play against the Stockfish engine and learn standard openings.',
    'When I\'m not working, you\'ll probably find me at a Gamecock football game or on a golf course.',
    'The scoreboard on the ledge pulls the real Gamecocks score, live on game days.'
  ];
  var lastFact = -1;
  var bottleBtn = document.getElementById('bottle-btn');
  var bottleNote = document.getElementById('bottle-note');
  function readBottle() {
    var i;
    do { i = Math.floor(Math.random() * FACTS.length); } while (i === lastFact);
    lastFact = i;
    bottleNote.textContent = FACTS[i];
  }
  bottleBtn.addEventListener('click', function () {
    readBottle();
    show('bottle', bottleBtn);
  });
  document.getElementById('bottle-again').addEventListener('click', readBottle);
  function placeBottle(b, x, y) {
    b.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')');
    bottleBtn.style.left = ((x - 22) / 16) + '%';
    bottleBtn.style.top = ((y - 23) / 9) + '%';
  }
  function startBottle() {
    var svg = scene.querySelector('svg');
    var b = svg && svg.querySelector('#bottle');
    if (!b) return;
    b.style.visibility = 'visible';
    bottleBtn.hidden = false;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      placeBottle(b, 1090, 578);
      return;
    }
    b.style.visibility = 'hidden';
    bottleBtn.hidden = true;
    function trip() {
      var start = performance.now();
      var duration = 45000;
      b.style.visibility = 'visible';
      bottleBtn.hidden = false;
      requestAnimationFrame(function step(now) {
        var t = (now - start) / duration;
        if (t >= 1) {
          b.style.visibility = 'hidden';
          bottleBtn.hidden = true;
          setTimeout(trip, 40000 + Math.random() * 50000);
          return;
        }
        placeBottle(b, 1660 - t * 1760, 577 + Math.sin(now / 600) * 2.5);
        requestAnimationFrame(step);
      });
    }
    setTimeout(trip, 12000);
  }

  // Game-day TV: ESPN's Top 25 scoreboard, 8 games a page, flipping every
  // 7 seconds and refreshing every 2 minutes while game day is on.
  var top25 = [], top25Page = 0, top25Flip = null, top25Fetch = null;
  function svgEl(tag, attrs, text) {
    var el = document.createElementNS(SVGNS, tag);
    for (var k in attrs) el.setAttribute(k, attrs[k]);
    if (text != null) el.textContent = text;
    return el;
  }
  function gameStatus(e) {
    var type = e.competitions[0].status.type;
    if (type.state === 'in') return type.shortDetail.toUpperCase();
    if (type.state === 'post') return type.shortDetail.toUpperCase();
    return new Date(e.date).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', minute: '2-digit' })
      .replace(',', '').toUpperCase();
  }
  function drawTop25() {
    var svg = scene.querySelector('svg');
    var g = svg && svg.querySelector('#tv-rows');
    if (!g || !top25.length) return;
    var pages = Math.ceil(top25.length / 8);
    top25Page %= pages;
    svg.querySelector('#tv-page').textContent = (top25Page + 1) + '/' + pages;
    while (g.firstChild) g.removeChild(g.firstChild);
    top25.slice(top25Page * 8, top25Page * 8 + 8).forEach(function (e, i) {
      var c = e.competitions[0];
      var x = 594 + (i % 2) * 210, y = 476 + Math.floor(i / 2) * 52;
      var state = c.status.type.state;
      var teams = c.competitors.slice().sort(function (a, b) { return a.homeAway === 'away' ? -1 : 1; });
      var ours = teams.some(function (t) { return t.team.id === '2579'; });
      g.appendChild(svgEl('rect', { x: x, y: y, width: 202, height: 46, rx: 3, fill: ours ? '#5a0008' : '#1c1d23' }));
      teams.forEach(function (t, k) {
        var ty = y + 18 + k * 20;
        var rank = t.curatedRank && t.curatedRank.current < 99 ? t.curatedRank.current : '';
        var lost = state === 'post' && t.winner === false;
        g.appendChild(svgEl('text', { x: x + 6, y: ty, 'font-size': 8, fill: '#ffb020' }, rank));
        g.appendChild(svgEl('text', { x: x + 24, y: ty, 'font-size': 12, fill: lost ? '#8a8a90' : '#f4f1e8' }, t.team.abbreviation));
        g.appendChild(svgEl('text', { x: x + 128, y: ty, 'text-anchor': 'end', 'font-size': 13, fill: lost ? '#8a8a90' : '#fff' },
          state === 'pre' ? '' : (t.score && t.score.displayValue != null ? t.score.displayValue : t.score)));
      });
      var st = svgEl('text', { x: x + 166, y: y + 28, 'text-anchor': 'middle', 'font-size': 7, fill: state === 'in' ? '#ff5a4a' : '#ffb020' }, gameStatus(e));
      g.appendChild(st);
      if (st.getComputedTextLength && st.getComputedTextLength() > 64) {
        st.setAttribute('textLength', 64);
        st.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      }
    });
  }
  function fetchTop25() {
    getJSON(ESPN + 'scoreboard').then(function (d) {
      top25 = d.events || [];
      drawTop25();
    }).catch(function () {});
  }
  function startTop25() {
    if (top25Fetch) return;
    fetchTop25();
    top25Fetch = setInterval(fetchTop25, 120e3);
    top25Flip = setInterval(function () { top25Page++; drawTop25(); }, 7000);
  }
  function stopTop25() {
    clearInterval(top25Fetch);
    clearInterval(top25Flip);
    top25Fetch = top25Flip = null;
  }

  // Christmas only: Santa's sleigh crosses the sky every so often, in a
  // shallow arc that takes it past the moon, heading either way.
  function startSanta() {
    var svg = scene.querySelector('svg');
    var santa = svg && svg.querySelector('#santa');
    if (!santa || !xmasOn || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    function fly() {
      var ltr = Math.random() < .5;
      var x0 = ltr ? -280 : 1880, x1 = ltr ? 1880 : -280;
      var y0 = 250 + Math.random() * 70, y1 = 250 + Math.random() * 70;
      var rise = 20 + Math.random() * 40;
      var duration = 9000 + Math.random() * 3000;
      var start = performance.now();
      santa.style.visibility = 'visible';
      requestAnimationFrame(function step(now) {
        var t = (now - start) / duration;
        if (t >= 1) {
          santa.style.visibility = 'hidden';
          setTimeout(fly, 45000 + Math.random() * 45000);
          return;
        }
        var x = x0 + (x1 - x0) * t;
        var y = y0 + (y1 - y0) * t - rise * 4 * t * (1 - t) + Math.sin(now / 420) * 5;
        var tilt = Math.atan(((y1 - y0) - rise * 4 * (1 - 2 * t)) / (x1 - x0)) * 180 / Math.PI;
        santa.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + tilt.toFixed(1) + ') scale(' + (ltr ? 1.4 : -1.4) + ' 1.4)');
        requestAnimationFrame(step);
      });
    }
    setTimeout(fly, 8000);
  }

  // Game day only: a football sails past outside the porch every so often, spiraling.
  function startFootball() {
    var svg = scene.querySelector('svg');
    var ball = svg && svg.querySelector('#flyball');
    if (!ball || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var spin = svg.querySelector('#flyball-spin');
    function throwBall() {
      if (!document.body.classList.contains('gameday')) {
        setTimeout(throwBall, 30000);
        return;
      }
      var ltr = Math.random() < .5;
      var x0 = ltr ? -40 : 1640, x1 = ltr ? 1640 : -40;
      var y0 = 520 + Math.random() * 45, y1 = 520 + Math.random() * 45;
      var peak = 50 + Math.random() * 60;
      var duration = 2600 + Math.random() * 900;
      var start = performance.now();
      ball.style.visibility = 'visible';
      requestAnimationFrame(function step(now) {
        var t = (now - start) / duration;
        if (t >= 1) {
          ball.style.visibility = 'hidden';
          setTimeout(throwBall, 35000 + Math.random() * 55000);
          return;
        }
        var x = x0 + (x1 - x0) * t;
        var y = y0 + (y1 - y0) * t - peak * 4 * t * (1 - t);
        var angle = Math.atan2((y1 - y0) - peak * 4 * (1 - 2 * t), x1 - x0) * 180 / Math.PI;
        ball.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + angle.toFixed(1) + ') scale(2)');
        spin.setAttribute('transform', 'scale(1 ' + (.72 + .28 * Math.cos(now / 45)).toFixed(3) + ')');
        requestAnimationFrame(step);
      });
    }
    setTimeout(throwBall, 6000);
  }

  // String light colors. Preset 0 is the original warm Edison look; the rest
  // give each bulb its own halo and tint the porch wash to match.
  var PRESETS = [
    { bulbs: ['#ffd9a3'] },
    { bulbs: ['#f6f2e8'], wash: '#efe6d2' },
    { bulbs: ['#ff6b5a', '#5fd38a', '#5aa8ff', '#ffc85a', '#ff8fd0'], wash: '#ffcf9a' },
    { bulbs: ['#9ff0e4', '#7fd6cf'], wash: '#6fd8cc' },
    { bulbs: ['#ff5a6a', '#f6f1e7'], wash: '#e8737f' },
    { bulbs: ['#ff9a6b', '#ff7fa8', '#ffc46b'], wash: '#ff9d7e' },
    { bulbs: ['#ff4a4a', '#4fe07a', '#ffcf5a', '#5aa8ff', '#fff4dc'], wash: '#ffcf9a' }, // Christmas only
    { bulbs: ['#ffd27a', '#fff4dc', '#e8c43a'], wash: '#ffd9a0' } // New Year's only: gold and champagne
  ];
  var WARM = ['#ffbf73', '#e0a45e', '#e0a45e'];
  var SVGNS = 'http://www.w3.org/2000/svg';
  var preset = 0;

  function applyPreset() {
    var svg = scene.querySelector('svg');
    if (!svg) return;
    var p = PRESETS[preset];
    var defs = svg.querySelector('defs');
    svg.querySelectorAll('#pz-warm stop').forEach(function (st, k) {
      st.setAttribute('stop-color', p.wash || WARM[k]);
    });
    p.bulbs.forEach(function (color, i) {
      var g = svg.querySelector('#pz-bulb' + i);
      if (!g) {
        g = document.createElementNS(SVGNS, 'radialGradient');
        g.setAttribute('id', 'pz-bulb' + i);
        [[0, .45], [.45, .15], [1, 0]].forEach(function (o) {
          var st = document.createElementNS(SVGNS, 'stop');
          st.setAttribute('offset', o[0]);
          st.setAttribute('stop-opacity', o[1]);
          g.appendChild(st);
        });
        defs.appendChild(g);
      }
      g.querySelectorAll('stop').forEach(function (st) { st.setAttribute('stop-color', color); });
    });
    svg.querySelectorAll('.lantern').forEach(function (l, n) {
      var i = n % p.bulbs.length;
      l.querySelector('circle').setAttribute('fill', preset === 0 ? 'url(#pz-warm)' : 'url(#pz-bulb' + i + ')');
      l.querySelector('ellipse').setAttribute('fill', p.bulbs[i]);
    });
  }

  var swatches = Array.prototype.slice.call(document.querySelectorAll('.swatch'));
  function pickPreset(i, focus) {
    preset = i;
    swatches.forEach(function (b, k) {
      b.setAttribute('aria-checked', k === i ? 'true' : 'false');
      b.tabIndex = k === i ? 0 : -1;
    });
    if (focus) swatches[i].focus();
    applyPreset();
  }
  swatches.forEach(function (b, k) {
    b.addEventListener('click', function () { userPickedLights = true; pickPreset(k); });
    b.addEventListener('keydown', function (e) {
      var d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      userPickedLights = true;
      pickPreset((k + d + swatches.length) % swatches.length, true);
    });
  });
  pickPreset(xmasOn ? 6 : nyeOn ? 7 : 0);

  // Gamecocks scoreboard on the ledge: the live game if one is on,
  // otherwise the most recent final (or the next game before the opener).
  var ESPN = 'https://site.api.espn.com/apis/site/v2/sports/football/college-football/';
  var TEAM_PAGE = 'https://www.espn.com/college-football/team/_/id/2579/south-carolina-gamecocks';
  var scoreLink = document.getElementById('score-link');
  var scoreTimer = null;

  // Game day: on the day the Gamecocks play (Eastern time) the porch puts
  // up bunting and a GAME DAY banner, the laptop becomes a TV showing the
  // score, the scoreboard glows and the lights go garnet and white (unless
  // the visitor picked their own). ?gameday previews it any day.
  var userPickedLights = false, gameDayLights = false;
  var previewGameDay = /[?&]gameday\b/.test(location.search);
  function etDate(t) { return new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); }
  function setGameDay(on) {
    on = on || previewGameDay;
    document.body.classList.toggle('gameday', on);
    document.getElementById('hs-laptop').setAttribute('aria-label', on ? 'Look at the TV: projects' : 'Open the laptop: projects');
    if (on) startTop25(); else stopTop25();
    if (on && !userPickedLights && preset === 0) { gameDayLights = true; pickPreset(4); }
    if (!on && gameDayLights && !userPickedLights) { gameDayLights = false; pickPreset(0); }
  }

  function getJSON(url) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    });
  }
  function scoreOf(c) {
    var s = c.score;
    if (s && typeof s === 'object') s = s.displayValue;
    return s == null ? '' : String(s);
  }
  function setText(svg, id, text, max) {
    var el = svg.querySelector('#' + id);
    if (!el) return;
    el.textContent = text;
    el.removeAttribute('textLength');
    if (max && text && el.getComputedTextLength && el.getComputedTextLength() > max) {
      el.setAttribute('textLength', max);
      el.setAttribute('lengthAdjust', 'spacingAndGlyphs');
    }
  }
  // Seven-segment digits: lit segments glow, unlit ones sit dull behind them.
  var SEGS = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd',
    '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g' };
  var SCORE_X = { 'sb-s1': 166, 'sb-s2': 268 };
  function drawScore(svg, id, text) {
    var g = svg.querySelector('#' + id);
    if (!g) return;
    while (g.firstChild) g.removeChild(g.firstChild);
    var off = document.createElementNS(SVGNS, 'g');
    var on = document.createElementNS(SVGNS, 'g');
    off.setAttribute('fill', '#1c0907');
    on.setAttribute('fill', '#ff4630');
    on.setAttribute('filter', 'url(#sb-ledglow)');
    g.appendChild(off);
    g.appendChild(on);
    var chars = (text.length < 2 ? ('  ' + text).slice(-2) : text).split('');
    var w = chars.length > 2 ? 14 : 20, gap = chars.length > 2 ? 4 : 6, t = chars.length > 2 ? 4 : 5;
    var h = 40, y = 506, half = h / 2;
    var x0 = SCORE_X[id] - (chars.length * w + (chars.length - 1) * gap) / 2;
    chars.forEach(function (ch, n) {
      var x = x0 + n * (w + gap);
      var lit = SEGS[ch] || '';
      var r = {
        a: [x + 3, y, w - 6, t], d: [x + 3, y + h - t, w - 6, t], g: [x + 3, y + half - t / 2, w - 6, t],
        f: [x, y + 3, t, half - 4], b: [x + w - t, y + 3, t, half - 4],
        e: [x, y + half + 1, t, half - 4], c: [x + w - t, y + half + 1, t, half - 4]
      };
      Object.keys(r).forEach(function (k) {
        var el = document.createElementNS(SVGNS, 'rect');
        el.setAttribute('x', r[k][0]);
        el.setAttribute('y', r[k][1]);
        el.setAttribute('width', r[k][2]);
        el.setAttribute('height', r[k][3]);
        el.setAttribute('rx', 1.5);
        (lit.indexOf(k) >= 0 ? on : off).appendChild(el);
      });
    });
  }
  function showBoard(svg, rows, status, live, href, label) {
    for (var k = 0; k < 2; k++) {
      setText(svg, 'sb-t' + (k + 1), rows[k] ? rows[k][0] : '', 90);
      drawScore(svg, 'sb-s' + (k + 1), rows[k] ? rows[k][1] : '');
    }
    setText(svg, 'sb-st', status.toUpperCase(), live ? 170 : 190);
    var dot = svg.querySelector('#sb-live');
    if (dot) dot.classList.toggle('on', live);
    scoreLink.href = href;
    scoreLink.setAttribute('aria-label', 'Gamecocks scoreboard: ' + label + '. Open on ESPN');
  }
  function renderGame(svg, id, comp) {
    var type = comp.status.type;
    var state = type.state;
    var rows = comp.competitors.slice().sort(function (a, b) {
      return (a.homeAway === 'home' ? 0 : 1) - (b.homeAway === 'home' ? 0 : 1);
    }).map(function (c) {
      var pts = scoreOf(c);
      return [c.team.abbreviation, state === 'pre' || pts === '' ? '--' : pts];
    });
    var d = new Date(comp.date);
    var status = state === 'in' ? type.shortDetail
      : state === 'post' ? type.shortDetail + ' ' + (d.getMonth() + 1) + '/' + d.getDate()
      : 'Next ' + type.shortDetail.replace(' - ', ' ').replace(/ [A-Z]{2,4}$/, '');
    var label = rows.map(function (r) { return r[0] + ' ' + r[1]; }).join(', ') + ', ' + status;
    showBoard(svg, rows, status, state === 'in',
      'https://www.espn.com/college-football/game/_/gameId/' + id, label);
    return state;
  }
  function nextScore(ms) {
    clearTimeout(scoreTimer);
    scoreTimer = setTimeout(loadScore, ms);
  }
  // Off-season switch: false hides the scoreboard and stops checking ESPN
  // (game day included). Set it back to true when the season starts.
  var SEASON_ON = false;
  if (!SEASON_ON) document.body.classList.add('offseason');
  function loadScore() {
    var svg = scene.querySelector('svg');
    if (!SEASON_ON || !svg || !svg.querySelector('#scoreboard')) return;
    getJSON(ESPN + 'teams/2579/schedule').then(function (data) {
      var now = Date.now();
      var today = etDate(now);
      var live = null, last = null, next = null, todays = null;
      (data.events || []).slice().sort(function (a, b) {
        return Date.parse(a.date) - Date.parse(b.date);
      }).forEach(function (e) {
        var state = e.competitions[0].status.type.state;
        var t = Date.parse(e.date);
        if (etDate(t) === today) todays = e;
        if (state === 'in' || (state === 'pre' && t <= now && now - t < 6 * 3600e3)) live = live || e;
        else if (state === 'post') last = e;
        else if (state === 'pre' && !next) next = e;
      });
      setGameDay(!!(live || todays));
      if (live) {
        return getJSON(ESPN + 'summary?event=' + live.id).then(function (s) {
          renderGame(svg, live.id, s.header.competitions[0]);
          nextScore(60e3);
        });
      }
      var pick = todays || last || next;
      if (pick) renderGame(svg, pick.id, pick.competitions[0]);
      else showBoard(svg, [['SC', '--']], 'Off season', false, TEAM_PAGE, 'off season');
      nextScore(10 * 60e3);
    }).catch(function () {
      setGameDay(false);
      showBoard(svg, [['SC', '--']], 'No signal', false, TEAM_PAGE, 'score unavailable');
      nextScore(5 * 60e3);
    });
  }
})();
