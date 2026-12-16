/* NCCMN: the living map behind the home page.

   One map of the country sits behind every page. On the home page, as each word of the name
   scrolls into view the map moves to what that word is about (an inner page shows one view): the whole country, the Northeast church by church,
   Florida around the main office, and so on. Nothing is fetched from another website: the shapes
   and the churches come from /data/atlas-data.js, which build.py writes.

   On the map itself there is a caption, a legend whose items switch on and off, and a card for one
   church at a time: click or tap a dot, or use the Browse button and step through with the keyboard.

   The page works without this file (a still map is shown instead). People who ask their device
   for less motion get the same views without the flying and without the moving lights. */
(function () {
  'use strict';
  var A = window.NCCMN_ATLAS;
  var root = document.querySelector('.atlas');
  if (!A || !root || !window.Path2D) return;
  var mapC = root.querySelector('.atlas__map'), netC = root.querySelector('.atlas__net');
  var g = mapC.getContext('2d'), n = netC.getContext('2d');
  if (!g || !n) return;

  var lang = document.documentElement.lang === 'en' ? 'en' : 'es';
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* colours: a daylight atlas in the site's navy and brick */
  var SEA = '#D3DDEC', WORLD = '#E9EDF4', LAND = '#FCFDFE', COAST = '#A3B1CC', URBAN = '#EBEEF5',
      STATE = '#A5B2CC', COUNTY = '#DCE1EC', ROAD = '#CBD3E3', RIVER = '#C3D0E4',
      NAVY = '#1B2A55', BRICK = '#A8322A', FONT = '"Libre Franklin", "Helvetica Neue", Arial, sans-serif';

  /* ---------- shapes: whole numbers in the data file -> paths, built once */
  function path(rows, q, closed) {
    var p = new Path2D();
    rows.forEach(function (a) {
      var x = 0, y = 0;
      for (var i = 0; i < a.length; i += 2) {
        x += a[i]; y += a[i + 1];
        if (i) p.lineTo(x / q, y / q); else p.moveTo(x / q, y / q);
      }
      if (closed) p.closePath();
    });
    return p;
  }
  var S = A.shapes;
  var P = {
    world: path(S.world.rings, S.world.q, true), nation: path(S.nation.rings, S.nation.q, true),
    lakes: path(S.lakes.rings, S.lakes.q, true), urban: path(S.urban.rings, S.urban.q, true),
    roads: path(S.roads.lines, S.roads.q), rivers: path(S.rivers.lines, S.rivers.q),
    states: path(S.states.lines, S.states.q)
  };
  var closeups = Object.keys(S.detail).map(function (key) {
    var d = S.detail[key];
    return { frame: path([d.frame], d.frameq, true), land: path(d.land.rings, d.land.q, true),
             counties: path(d.counties.lines, d.counties.q), urban: path(d.urban.rings, d.urban.q, true) };
  });

  /* ---------- one camera per part of the page */
  var sections = [].slice.call(document.querySelectorAll('[data-view]')).filter(function (s) {
    return A.views[s.getAttribute('data-view')];
  });
  if (!sections.length) return;
  var end = document.querySelector('[data-atlas-end]');
  var vw = 0, vh = 0, dpr = 1, cams = [];

  function measure() {
    vw = window.innerWidth; vh = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    [mapC, netC].forEach(function (c) { c.width = Math.round(vw * dpr); c.height = Math.round(vh * dpr); });
    var head = document.querySelector('.masthead'), rail = document.querySelector('.rail');
    var mast = head ? head.getBoundingClientRect().height : 0;
    var wide = vw >= 960;
    /* the legend starts open only where there is room for it: the home page on a wide screen */
    legend.hidden = legendOpen === null ? !(wide && rail) : !legendOpen;
    legendBtn.setAttribute('aria-expanded', String(!legend.hidden));
    cams = sections.map(function (sec) {
      var v = A.views[sec.getAttribute('data-view')], side = sec.getAttribute('data-side') || 'center';
      var col = sec.querySelector('.chapter__col') || sec.querySelector('.wrap');
      var top = mast + (rail && rail.parentNode.contains(sec) ? rail.offsetHeight : 0);
      /* the free part of the screen, where the subject of the map should sit */
      var x0 = 20, x1 = vw - 20, y0 = top + 20, y1 = vh - 20, bar = null;
      if (side !== 'center' && col) {
        if (wide) {
          var r = col.getBoundingClientRect();
          if (side === 'left') x0 = r.right + 36; else x1 = r.left - 36;
          y0 = top + 30; y1 = vh - 30;
          /* the top of an inner page is shorter than the screen: keep the subject inside it */
          if (sec.classList.contains('page-head')) y1 = Math.min(y1, sec.getBoundingClientRect().bottom + window.scrollY - 24);
        } else {
          /* on a phone the map shows above the text */
          x0 = 10; x1 = vw - 10; y0 = top + 10;
          y1 = top + (vh - top) * (sec.classList.contains('page-head') || sec.classList.contains('chapter--page') ? 0.4 : 0.54);
        }
        /* the map's own caption and legend sit at the bottom of the free part; the subject stays above them */
        var bw = Math.min(480, x1 - x0);
        if (bw >= 220 && (wide || !sec.classList.contains('opening'))) {     /* on a phone the opening sheet covers the map */
          caption.textContent = v.caption[lang];
          ui.hidden = false; ui.style.width = bw + 'px';
          var bh = ui.offsetHeight;
          bar = { left: side === 'right' && wide ? x1 - bw : x0, top: y1 - bh, width: bw };
          y1 -= bh + 14;
        }
      } else if (col && wide) {
        /* a centred reading sheet (articles): the caption goes in the left margin if there is room */
        var m = col.getBoundingClientRect().left - 44;
        if (m >= 230) {
          caption.textContent = v.caption[lang];
          ui.hidden = false; ui.style.width = Math.min(320, m) + 'px';
          bar = { left: 20, top: vh - 24 - ui.offsetHeight, width: Math.min(320, m) };
        }
      }
      var k = Math.min((x1 - x0) / v.w, (y1 - y0) / v.h);
      /* which point of the map ends up in the very middle of the screen */
      var ox = (vw / 2 - (x0 + x1) / 2) / k, oy = (vh / 2 - (y0 + y1) / 2) / k;
      var c = Math.cos(-v.turn), s = Math.sin(-v.turn);
      return { x: v.x + ox * c - oy * s, y: v.y + ox * s + oy * c, w: vw / k, r: v.turn, v: v, free: [x0, y0, x1, y1], bar: bar };
    });
    shown = -1;            /* place the bar again for the part in view */
    dirty = true;
  }

  /* ---------- on the map itself: a caption, a legend that switches things on and off, a card for one church */
  var T = lang === 'en' ? {
    map: 'Map', legend: 'Legend', browse: 'Browse the churches', hq: 'Main office, Winter Springs', ny: 'New York office',
    churches: 'Member church', hub: 'Line from the main office', mesh: 'Line from church to church',
    of: ' of ', here: ' on this map', prev: 'Previous', next: 'Next', close: 'Close', card: 'Church on the map',
    zip: 'Placed on the map by ZIP code, not by street address.', town: 'Placed on the map by town. No ZIP code on file.'
  } : {
    map: 'Mapa', legend: 'Leyenda', browse: 'Recorrer las iglesias', hq: 'Oficina central, Winter Springs', ny: 'Oficina de Nueva York',
    churches: 'Iglesia miembro', hub: 'Línea desde la oficina central', mesh: 'Línea de iglesia a iglesia',
    of: ' de ', here: ' en este mapa', prev: 'Anterior', next: 'Siguiente', close: 'Cerrar', card: 'Iglesia en el mapa',
    zip: 'Ubicada en el mapa por código postal, no por dirección exacta.', town: 'Ubicada en el mapa por pueblo. No hay código postal registrado.'
  };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function button(cls, text) { var b = el('button', cls, text); b.type = 'button'; return b; }

  var ui = el('section', 'mapbar'); ui.setAttribute('aria-label', T.map); ui.hidden = true;
  var caption = el('p', 'mapbar__caption');
  var row = el('div', 'mapbar__row');
  var legendBtn = button('mapbar__btn', T.legend), browseBtn = button('mapbar__btn', T.browse);
  var legend = el('ul', 'mapbar__legend'); legend.id = 'map-legend'; legendBtn.setAttribute('aria-controls', 'map-legend');
  var legendOpen = null;                      /* null = open on a wide screen, closed on a phone */
  var layers = { churches: null, hub: null, mesh: null }, layerBtn = {};   /* null = whatever the view shows */
  [['hq', 0], ['ny', 0], ['churches', 1], ['hub', 1], ['mesh', 1]].forEach(function (it) {
    var li = el('li'), key = el('span', 'key key--' + (it[0] === 'churches' ? 'church' : it[0]));
    if (it[1]) {
      var b = button('', ''); b.appendChild(key); b.appendChild(document.createTextNode(T[it[0]]));
      b.addEventListener('click', function () {
        layers[it[0]] = b.getAttribute('aria-pressed') === 'true' ? false : true;
        syncLegend(); dirty = true;
      });
      layerBtn[it[0]] = b; li.appendChild(b);
    } else { li.appendChild(key); li.appendChild(document.createTextNode(T[it[0]])); }
    legend.appendChild(li);
  });
  row.appendChild(legendBtn); row.appendChild(browseBtn);
  ui.appendChild(caption); ui.appendChild(row); ui.appendChild(legend);
  root.appendChild(ui);
  legendBtn.addEventListener('click', function () { legendOpen = legend.hidden; measure(); });

  function layerOn(name, view) {
    if (layers[name] !== null) return layers[name];
    return name === 'churches' ? true : view[name] >= 0.5;
  }
  function syncLegend() {
    var v = cams[Math.max(0, shown)] ? cams[Math.max(0, shown)].v : cams[0].v;
    Object.keys(layerBtn).forEach(function (k) { layerBtn[k].setAttribute('aria-pressed', String(!!layerOn(k, v))); });
  }

  var card = el('aside', 'mapcard'); card.setAttribute('aria-label', T.card); card.hidden = true;
  var cardCount = el('p', 'mapcard__count'), cardName = el('h3'), cardGroup = el('p'), cardAddr = el('p'), cardHow = el('p', 'mapcard__how');
  cardName.tabIndex = -1; cardCount.setAttribute('aria-live', 'polite');
  var cardNav = el('div', 'mapcard__nav'), prevBtn = button('', T.prev), nextBtn = button('', T.next), closeBtn = button('mapcard__close', '\u00d7');
  closeBtn.setAttribute('aria-label', T.close);
  cardNav.appendChild(prevBtn); cardNav.appendChild(nextBtn);
  [closeBtn, cardCount, cardName, cardGroup, cardAddr, cardHow, cardNav].forEach(function (e) { card.appendChild(e); });
  document.body.appendChild(card);
  var opener = null, lastPts = [], lastFree = [0, 0, 0, 0];

  /* the churches that can be seen right now, top to bottom; if the chosen one is not among them, all of them */
  function onMap(i) {
    var list = [];
    lastPts.forEach(function (p, j) { if (p[0] > lastFree[0] - 20 && p[0] < lastFree[2] + 20 && p[1] > lastFree[1] - 20 && p[1] < lastFree[3] + 20) list.push(j); });
    list.sort(function (a, b) { return lastPts[a][1] - lastPts[b][1] || lastPts[a][0] - lastPts[b][0]; });
    if (!list.length || (i >= 0 && list.indexOf(i) < 0)) list = A.churches.map(function (c, j) { return j; });
    return list;
  }
  function showChurch(i, from, focus) {
    var ch = A.churches[i], list = onMap(i);
    if (from !== undefined) opener = from;
    pick = i;
    cardCount.textContent = (list.indexOf(i) + 1) + T.of + list.length + T.here;
    cardName.textContent = ch.name;
    cardGroup.textContent = A.groups[ch.g][lang];
    cardAddr.textContent = ch.addr;
    cardHow.textContent = ch.zip ? T.zip : T.town;
    card.hidden = false;
    placeCard();
    if (focus !== false) cardName.focus();
    dirty = true;
  }
  function placeCard() {
    if (card.hidden) return;
    var b = cams[Math.max(0, shown)] && cams[Math.max(0, shown)].bar, h = card.offsetHeight;
    if (b) { card.style.left = Math.max(12, Math.min(vw - card.offsetWidth - 12, b.left)) + 'px'; card.style.top = Math.max(96, b.top - h - 10) + 'px'; }
    else { card.style.left = '20px'; card.style.top = Math.max(96, vh - h - 24) + 'px'; }
  }
  function closeCard() {
    if (card.hidden) return;
    card.hidden = true; pick = -1; dirty = true;
    if (opener && document.contains(opener)) opener.focus();
    opener = null;
  }
  function step(d) { var list = onMap(pick), at = list.indexOf(pick); showChurch(list[(at + d + list.length) % list.length], undefined, false); }
  prevBtn.addEventListener('click', function () { step(-1); });
  nextBtn.addEventListener('click', function () { step(1); });
  closeBtn.addEventListener('click', closeCard);
  browseBtn.addEventListener('click', function () { showChurch(onMap(-1)[0], browseBtn); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCard(); });

  /* how far down the page we are, counted in parts: 0 = opening, 1 = first word, 1.5 = half way to the second… */
  function progress() {
    var p = 0;
    for (var i = 1; i < sections.length; i++) {
      var f = (vh * 0.95 - sections[i].getBoundingClientRect().top) / (vh * 0.6);
      if (f <= 0) break;
      p = i - 1 + Math.min(1, f);
    }
    return p;
  }

  function ease(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  /* fly from one view to another: pull back, travel, come down (van Wijk and Nuij's smooth zoom) */
  function fly(a, b, t) {
    var dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, w0 = a.w, w1 = b.w;
    if (d2 < 1e-6) return { x: a.x, y: a.y, w: w0 * Math.pow(w1 / w0, t) };
    var rho = 1.3, rho2 = rho * rho, rho4 = rho2 * rho2, d1 = Math.sqrt(d2);
    var b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1);
    var b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1);
    var r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    var s = t * (r1 - r0) / rho, ch = Math.cosh(r0);
    var u = w0 / (rho2 * d1) * (ch * Math.tanh(rho * s + r0) - Math.sinh(r0));
    return { x: a.x + u * dx, y: a.y + u * dy, w: w0 * ch / Math.cosh(rho * s + r0) };
  }

  function state(p) {
    var i = Math.max(0, Math.min(cams.length - 2, Math.floor(p)));
    if (cams.length < 2) i = 0;
    var a = cams[i], b = cams[Math.min(i + 1, cams.length - 1)], e = ease(clamp(p - i));
    var c = fly(a, b, e);
    return {
      x: c.x, y: c.y, w: c.w, r: mix(a.r, b.r, e),
      /* the white veil comes on early and lifts late, so words never sit on a busy map */
      veil: mix(a.v.veil, b.v.veil, a.v.veil < b.v.veil ? clamp(e * 1.9) : clamp((e - 0.5) / 0.5)), hub: mix(a.v.hub, b.v.hub, e), mesh: mix(a.v.mesh, b.v.mesh, e),
      pulse: mix(a.v.pulse, b.v.pulse, e), glow: mix(a.v.glow || 0, b.v.glow || 0, e),
      labels: e < 0.5 ? a.v.labels : b.v.labels, la: a.v.labels === b.v.labels ? 1 : Math.abs(2 * e - 1),
      free: e < 0.5 ? a.free : b.free
    };
  }

  /* ---------- the map itself: redrawn only when the view moves */
  function drawMap(st) {
    var k = vw / st.w;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = SEA; g.fillRect(0, 0, vw, vh);
    g.translate(vw / 2, vh / 2); g.rotate(st.r); g.scale(k, k); g.translate(-st.x, -st.y);
    g.lineJoin = 'round'; g.lineCap = 'round';

    g.fillStyle = WORLD; g.fill(P.world, 'evenodd');
    g.fillStyle = LAND; g.fill(P.nation, 'evenodd');
    g.strokeStyle = COAST; g.lineWidth = 1 / k; g.stroke(P.nation);
    g.fillStyle = URBAN; g.fill(P.urban, 'evenodd');

    /* close enough for the sharp coast? It switches in at a size where the two coasts look the same. */
    var near = k > 0.55 ? 1 : 0;
    if (near) closeups.forEach(function (d) {
      g.globalAlpha = near;
      g.fillStyle = SEA; g.fill(d.frame);
      g.fillStyle = LAND; g.fill(d.land, 'evenodd');
      g.globalAlpha = near * (1 - 0.55 * clamp((k - 1.5) / 3));     /* towns fade once everything in view is town */
      g.fillStyle = URBAN; g.fill(d.urban, 'evenodd');
      g.globalAlpha = near;
      g.strokeStyle = COAST; g.lineWidth = 1 / k; g.stroke(d.land);
      g.globalAlpha = near * clamp((k - 1.1) / 1.5);
      g.strokeStyle = COUNTY; g.stroke(d.counties);
    });
    g.globalAlpha = 1;
    g.fillStyle = SEA; g.fill(P.lakes, 'evenodd');

    g.strokeStyle = RIVER; g.lineWidth = (k > 1 ? 1.6 : 1) / k; g.stroke(P.rivers);
    g.globalAlpha = clamp((k - 0.16) / 0.5);
    if (g.globalAlpha > 0) { g.strokeStyle = ROAD; g.lineWidth = (k > 1.5 ? 1.5 : 1) / k; g.stroke(P.roads); }
    g.globalAlpha = 1;
    g.strokeStyle = STATE; g.lineWidth = 1 / k; g.setLineDash([4 / k, 3 / k]); g.stroke(P.states); g.setLineDash([]);
  }

  /* ---------- the network on top: lines, lights, churches, names */
  var mouse = null, lit = -1, pick = -1, hovered = -1, fontReady = false;

  function drawNet(st, now) {
    var k = vw / st.w, c = Math.cos(st.r), s = Math.sin(st.r);
    function at(x, y) { var dx = (x - st.x) * k, dy = (y - st.y) * k; return [vw / 2 + dx * c - dy * s, vh / 2 + dx * s + dy * c]; }
    n.setTransform(dpr, 0, 0, dpr, 0, 0);
    n.clearRect(0, 0, vw, vh);
    n.lineCap = 'round';
    var zoom = clamp(Math.log(k / 0.15) / Math.log(40));      /* 0 = whole country, 1 = one city */
    var dot = 2.8 + zoom * 2.6;

    var pts = A.churches.map(function (ch) { return at(ch.x, ch.y); });
    lastPts = pts; lastFree = st.free;
    var hubA = layers.hub === null ? st.hub : (layers.hub ? 1 : 0), meshA = layers.mesh === null ? st.mesh : (layers.mesh ? 1 : 0);
    var dots = layers.churches !== false;

    if (meshA > 0.01) {
      n.globalAlpha = meshA * 0.4; n.strokeStyle = NAVY; n.lineWidth = 1;
      n.beginPath();
      A.mesh.forEach(function (e) { n.moveTo(pts[e[0]][0], pts[e[0]][1]); n.lineTo(pts[e[1]][0], pts[e[1]][1]); });
      n.stroke();
    }

    var curves = A.links.map(function (l) { return [at(l[0], l[1]), at(l[2], l[3]), at(l[4], l[5])]; });
    if (hubA > 0.01) {
      n.strokeStyle = BRICK; n.lineWidth = 1.15 + zoom * 0.4; n.globalAlpha = 0.55 + zoom * 0.15;
      curves.forEach(function (q) {
        n.beginPath(); n.moveTo(q[0][0], q[0][1]); n.quadraticCurveTo(q[1][0], q[1][1], q[2][0], q[2][1]);
        if (hubA < 0.999) {                   /* the line is still being drawn */
          var len = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) + Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]);
          n.setLineDash([len * hubA, len * 2]);
        }
        n.stroke();
      });
      n.setLineDash([]);
    }

    if (st.pulse > 0.01 && hubA > 0.9 && !still) {       /* small lights travelling out from the office */
      n.fillStyle = BRICK;
      curves.forEach(function (q, i) {
        var u = (now / 5200 + i * 0.173) % 1, v = 1 - u;
        var x = v * v * q[0][0] + 2 * v * u * q[1][0] + u * u * q[2][0];
        var y = v * v * q[0][1] + 2 * v * u * q[1][1] + u * u * q[2][1];
        n.globalAlpha = st.pulse * Math.sin(Math.PI * u);
        n.beginPath(); n.arc(x, y, 2.2 + zoom, 0, 6.2832); n.fill();
      });
    }

    /* every church as a soft light; where churches are close together the lights add up */
    if (st.glow > 0.01 && dots) {
      var reach = 34 + zoom * 30;
      pts.forEach(function (p, i) {
        if (p[0] < -reach || p[0] > vw + reach || p[1] < -reach || p[1] > vh + reach) return;
        var breath = still ? 1 : 0.82 + 0.18 * Math.sin(now / 1700 + i * 1.9);
        var halo = n.createRadialGradient(p[0], p[1], 0, p[0], p[1], reach * breath);
        halo.addColorStop(0, 'rgba(168,50,42,0.34)'); halo.addColorStop(0.45, 'rgba(168,50,42,0.12)'); halo.addColorStop(1, 'rgba(168,50,42,0)');
        n.globalAlpha = st.glow; n.fillStyle = halo;
        n.beginPath(); n.arc(p[0], p[1], reach * breath, 0, 6.2832); n.fill();
      });
    }

    /* churches */
    n.globalAlpha = 1;
    n.lineWidth = 1.2; n.strokeStyle = '#fff'; n.fillStyle = NAVY;
    if (dots) pts.forEach(function (p) { n.beginPath(); n.arc(p[0], p[1], dot, 0, 6.2832); n.fill(); n.stroke(); });

    /* offices: the main office in brick with a ring, the New York office as an open ring */
    var boxes = [];
    A.offices.forEach(function (o) {
      var p = at(o.x, o.y);
      if (o.hq) {
        n.globalAlpha = 0.28; n.strokeStyle = BRICK; n.lineWidth = 1.5;
        var grow = (st.pulse > 0.01 && !still) ? (now / 2600) % 1 : 0.4;
        n.globalAlpha = 0.5 * (1 - grow);
        n.beginPath(); n.arc(p[0], p[1], dot + 5 + grow * 14, 0, 6.2832); n.stroke();
        n.globalAlpha = 1; n.fillStyle = BRICK; n.strokeStyle = '#fff'; n.lineWidth = 1.5;
        n.beginPath(); n.arc(p[0], p[1], dot + 2.5, 0, 6.2832); n.fill(); n.stroke();
        boxes.push([p[0] - dot - 4, p[1] - dot - 4, p[0] + dot + 4, p[1] + dot + 4]);
      } else {
        n.globalAlpha = 1; n.fillStyle = '#fff'; n.strokeStyle = NAVY; n.lineWidth = 1.6;
        n.beginPath(); n.arc(p[0], p[1], dot + 3.5, 0, 6.2832); n.stroke();
      }
    });

    /* a place picked in the table lights up */
    if (lit >= 0 && A.places[lit]) {
      var lp = at(A.places[lit].x, A.places[lit].y);
      n.globalAlpha = 1; n.strokeStyle = BRICK; n.lineWidth = 2;
      n.beginPath(); n.arc(lp[0], lp[1], 13 + zoom * 10, 0, 6.2832); n.stroke();
    }

    /* names: the main office first, then the biggest groups; a name that would sit on another is left out */
    if (st.labels && st.la > 0.02 && fontReady) {
      var items = [{ p: at(A.offices[0].x, A.offices[0].y), text: A.offices[0].label, hq: true, n: 999 }];
      if (st.labels !== 'places') items.push({ p: at(A.offices[1].x, A.offices[1].y), text: A.offices[1][lang], n: 998, far: 3.5 });
      (st.labels === 'places' ? A.places : st.labels === 'towns' ? A.towns : []).forEach(function (t) {
        items.push({ p: at(t.x, t.y), text: t.label || t[lang], n: t.n });
      });
      items.sort(function (a, b) { return b.n - a.n; });
      n.textBaseline = 'middle'; n.lineJoin = 'round';
      pts.forEach(function (p) { boxes.push([p[0] - dot, p[1] - dot, p[0] + dot, p[1] + dot]); });
      var fr = st.free;
      items.forEach(function (it) {
        if (it.p[0] < fr[0] - 30 || it.p[0] > fr[2] + 30 || it.p[1] < fr[1] - 30 || it.p[1] > fr[3] + 30) return;
        n.font = (it.hq ? '700 ' : '600 ') + (12.5 + zoom * 1.5) + 'px ' + FONT;
        var w = n.measureText(it.text).width, h = 16, tries = [];
        [1, 2.4, 4].forEach(function (far) {
          var gap = (dot + 8) * far + (it.far || 0);
          tries.push([it.p[0] + gap, it.p[1] - h / 2], [it.p[0] - gap - w, it.p[1] - h / 2],
                     [it.p[0] - w / 2, it.p[1] - gap - h], [it.p[0] - w / 2, it.p[1] + gap],
                     [it.p[0] + gap * 0.7, it.p[1] - gap * 0.7 - h], [it.p[0] + gap * 0.7, it.p[1] + gap * 0.7],
                     [it.p[0] - gap * 0.7 - w, it.p[1] - gap * 0.7 - h], [it.p[0] - gap * 0.7 - w, it.p[1] + gap * 0.7]);
        });
        for (var i = 0; i < tries.length; i++) {
          var b = [tries[i][0] - 3, tries[i][1] - 2, tries[i][0] + w + 3, tries[i][1] + h + 2];
          if (b[0] < fr[0] - 12 || b[2] > fr[2] + 12 || b[1] < fr[1] - 12 || b[3] > fr[3] + 12) continue;
          var hit = boxes.some(function (o) { return b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; });
          if (hit) continue;
          boxes.push(b);
          n.globalAlpha = st.la;
          n.strokeStyle = 'rgba(255,255,255,0.92)'; n.lineWidth = 3.5; n.strokeText(it.text, tries[i][0], tries[i][1] + h / 2);
          n.fillStyle = it.hq ? BRICK : NAVY; n.fillText(it.text, tries[i][0], tries[i][1] + h / 2);
          break;
        }
      });
    }

    /* the church under the mouse gets a ring; the church chosen (click, tap or the Browse button) gets its name too */
    var over = -1;
    if (mouse && dots && st.veil < 0.3) {
      var best = 20 * 20;
      pts.forEach(function (p, i) {
        var d = (p[0] - mouse[0]) * (p[0] - mouse[0]) + (p[1] - mouse[1]) * (p[1] - mouse[1]);
        if (d < best) { best = d; over = i; }
      });
    }
    hovered = over;
    [over, pick].forEach(function (i, which) {
      if (i < 0 || (which === 0 && i === pick)) return;
      var hp = pts[i];
      n.globalAlpha = 1; n.fillStyle = BRICK; n.strokeStyle = '#fff'; n.lineWidth = 1.5;
      n.beginPath(); n.arc(hp[0], hp[1], dot + 2, 0, 6.2832); n.fill(); n.stroke();
      n.strokeStyle = BRICK; n.lineWidth = 2;
      n.beginPath(); n.arc(hp[0], hp[1], dot + 7, 0, 6.2832); n.stroke();
      if (which === 1 && fontReady) {
        var name = A.churches[i].name;
        n.font = '600 13px ' + FONT; n.textBaseline = 'middle';
        var tw = n.measureText(name).width + 20, tx = Math.max(8, Math.min(vw - tw - 8, hp[0] - tw / 2)), ty = hp[1] - dot - 40;
        if (ty < 96) ty = hp[1] + dot + 14;
        n.fillStyle = NAVY; n.fillRect(tx, ty, tw, 26);
        n.fillStyle = '#fff'; n.fillText(name, tx + 10, ty + 13.5);
      }
    });

    if (st.veil > 0.005) { n.globalAlpha = st.veil; n.fillStyle = '#fff'; n.fillRect(0, 0, vw, vh); }
    n.globalAlpha = 1;
    return over;
  }

  /* ---------- the loop */
  var cur = -1, lastT = 0, dirty = true, prev = null, lastOver = -1, lastLit = -1, shown = -1;

  function tick(now) {
    requestAnimationFrame(tick);
    if (end && end.getBoundingClientRect().top <= 0) return;          /* the map is fully covered */
    var target = progress();
    if (cur < 0) cur = target;
    else if (still) cur = Math.round(target);
    else {
      var dt = Math.min(0.1, (now - lastT) / 1000);
      cur += (target - cur) * (1 - Math.exp(-dt * 6.5));
      if (Math.abs(target - cur) < 0.0004) cur = target;
    }
    lastT = now;
    var st = state(cur);
    var now_ = Math.max(0, Math.min(cams.length - 1, Math.round(cur)));
    if (now_ !== shown) {                    /* a new part of the page: its caption, its legend, its place for the bar */
      var first = shown < 0;
      shown = now_;
      if (!first) layers = { churches: null, hub: null, mesh: null };
      var cb = cams[shown].bar;
      ui.hidden = !cb;
      if (cb) { caption.textContent = cams[shown].v.caption[lang]; ui.style.left = cb.left + 'px'; ui.style.top = cb.top + 'px'; ui.style.width = cb.width + 'px'; }
      syncLegend(); placeCard();
    }
    var moved = dirty || !prev || prev.x !== st.x || prev.y !== st.y || prev.w !== st.w || prev.r !== st.r;
    if (moved) drawMap(st);
    var alive = ((st.pulse > 0.01 && st.hub > 0.9) || st.glow > 0.01) && !still;
    if (moved || alive || mouse || lastOver >= 0 || lit !== lastLit || !prev || prev.veil !== st.veil || prev.hub !== st.hub || prev.mesh !== st.mesh || prev.la !== st.la) {
      lastOver = drawNet(st, now);
      root.style.cursor = hovered >= 0 ? 'pointer' : '';
      lastLit = lit;
    }
    prev = st; dirty = false;
  }

  document.documentElement.classList.add('has-atlas');
  measure();
  window.addEventListener('resize', measure);
  window.addEventListener('load', measure);
  if (document.fonts && document.fonts.load) {
    document.fonts.load('600 13px "Libre Franklin"').then(function () { fontReady = true; dirty = true; }, function () { fontReady = true; dirty = true; });
  } else { fontReady = true; }

  function nearest(x, y, reach) {
    var best = reach * reach, hit = -1;
    lastPts.forEach(function (p, i) { var d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y); if (d < best) { best = d; hit = i; } });
    return hit;
  }
  window.addEventListener('mousemove', function (e) {
    mouse = (root.contains(e.target) && !ui.contains(e.target)) ? [e.clientX, e.clientY] : null;
  });
  document.addEventListener('mouseleave', function () { mouse = null; });
  /* click or tap a church on the map */
  root.addEventListener('click', function (e) {
    if (ui.contains(e.target) || layers.churches === false) return;
    var hit = nearest(e.clientX, e.clientY, 24);
    if (hit >= 0) showChurch(hit, null); else closeCard();
  });

  /* pointing at a place in the "where the Network is" list lights that place on the map */
  [].forEach.call(document.querySelectorAll('.places [data-node]'), function (item) {
    var i = Number(item.getAttribute('data-node')) - 1;
    item.addEventListener('mouseenter', function () { lit = i; });
    item.addEventListener('mouseleave', function () { if (lit === i) lit = -1; });
  });

  /* a church's name in a list on the page is a button: it shows that church on the map */
  [].forEach.call(document.querySelectorAll('button[data-church]'), function (b) {
    b.addEventListener('click', function () { showChurch(Number(b.getAttribute('data-church')), b); });
  });

  requestAnimationFrame(tick);
})();
