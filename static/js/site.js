/* NCCMN: small helpers. The site works without this file. */
document.documentElement.classList.add('js');

/* Draft notes ("To confirm", "Photo needed") show only when the address ends in ?draft=1 */
var DRAFT_VIEW = /[?&]draft=1(&|$)/.test(location.search);
if (DRAFT_VIEW) document.documentElement.classList.add('is-draft');

document.addEventListener('DOMContentLoaded', function () {
  /* how tall the top bar is, so things that stick below it know where to stop */
  var mast = document.querySelector('.masthead');
  function setMast() { if (mast) document.documentElement.style.setProperty('--mast-h', mast.offsetHeight + 'px'); }
  setMast(); window.addEventListener('resize', setMast); window.addEventListener('load', setMast);

  /* while looking at the draft notes, keep ?draft=1 when moving to another page of the site */
  if (DRAFT_VIEW) {
    [].forEach.call(document.querySelectorAll('a[href]'), function (a) {
      var h = a.getAttribute('href');
      if (!h || h.charAt(0) === '#' || /^(https?:|mailto:|tel:)/.test(h) || a.hasAttribute('download') || /\.pdf($|#)/.test(h)) return;
      var parts = h.split('#');
      a.setAttribute('href', parts[0] + (parts[0].indexOf('?') < 0 ? '?' : '&') + 'draft=1' + (parts[1] ? '#' + parts[1] : ''));
    });
  }

  /* home page: the bar with the five words shows which part you are in */
  var rail = document.querySelector('.rail');
  if (rail) {
    var items = [].slice.call(rail.querySelectorAll('li'));
    var parts = items.map(function (li) { return document.getElementById(li.querySelector('a').getAttribute('href').slice(1)); });
    var spy = function () {
      var on = -1, line = window.innerHeight * 0.55;
      parts.forEach(function (sec, i) { if (sec && sec.getBoundingClientRect().top < line) on = i; });
      items.forEach(function (li, i) {
        li.classList.toggle('is-done', i < on);
        li.classList.toggle('is-on', i === on);
        var a = li.querySelector('a');
        if (i === on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    };
    spy(); window.addEventListener('scroll', spy, { passive: true }); window.addEventListener('resize', spy);
  }

  /* home page: the three groups of member churches become tabs, each list starting short */
  [].forEach.call(document.querySelectorAll('[data-dir]'), function (dir, d) {
    var panels = [].slice.call(dir.querySelectorAll('.dir__panel'));
    if (panels.length < 2) return;
    var list = document.createElement('div');
    list.className = 'dir__tabs'; list.setAttribute('role', 'tablist'); list.setAttribute('aria-label', dir.getAttribute('data-label'));
    var tabs = panels.map(function (panel, i) {
      var tab = document.createElement('button');
      tab.type = 'button'; tab.className = 'dir__tab'; tab.id = 'dir' + d + '-tab' + i;
      tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', 'dir' + d + '-panel' + i);
      tab.appendChild(document.createTextNode(panel.getAttribute('data-short')));
      var n = document.createElement('b'); n.textContent = panel.getAttribute('data-count'); tab.appendChild(n);
      panel.id = 'dir' + d + '-panel' + i; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('click', function () { pickTab(i, false); });
      tab.addEventListener('keydown', function (e) {
        var to = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? panels.length - 1 : -9;
        if (to === -9) return;
        e.preventDefault(); pickTab((to + panels.length) % panels.length, true);
      });
      list.appendChild(tab);
      /* long lists start with six names and a button for the rest */
      var grid = panel.querySelector('.dir__grid'), total = grid.children.length;
      if (total > 7) {
        grid.classList.add('is-short');
        var more = document.createElement('button');
        more.type = 'button'; more.className = 'dir__more'; more.setAttribute('aria-expanded', 'false');
        more.textContent = dir.getAttribute('data-more') + ' ' + total;
        more.addEventListener('click', function () {
          var open = grid.classList.toggle('is-short') === false;
          more.setAttribute('aria-expanded', String(open));
          more.textContent = open ? dir.getAttribute('data-less') : dir.getAttribute('data-more') + ' ' + total;
        });
        panel.appendChild(more);
      }
      return tab;
    });
    function pickTab(i, focus) {
      tabs.forEach(function (t, k) { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; panels[k].hidden = k !== i; });
      if (focus) tabs[i].focus();
    }
    dir.insertBefore(list, dir.firstChild);
    dir.classList.add('is-tabs');
    pickTab(0, false);
  });

  /* contact page: arriving from "Request an intro call" picks that topic in the form */
  if (location.hash === '#call') {
    var topic = document.querySelector('#c-topic option[data-topic="call"]');
    if (topic) topic.selected = true;
  }

  /* mobile menu */
  var btn = document.querySelector('.menu-toggle');
  var menu = document.getElementById('site-menu');
  if (btn && menu) {
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      btn.setAttribute('aria-expanded', String(!open));
      menu.classList.toggle('is-open', !open);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('is-open')) {
        btn.setAttribute('aria-expanded', 'false');
        menu.classList.remove('is-open');
        btn.focus();
      }
    });
  }

  /* home page map: draw the lines when the map comes into view */
  var map = document.querySelector('.netmap');
  if (map) {
    if ('IntersectionObserver' in window) {
      var seen = new IntersectionObserver(function (entries) {
        if (entries[0].isIntersecting) { map.classList.add('is-seen'); seen.disconnect(); }
      }, { threshold: 0.35 });
      seen.observe(map);
    } else {
      map.classList.add('is-seen');
    }

    /* pointing at a place in the table lights its dot and line on the map */
    var nodes = map.querySelectorAll('.netmap__node');
    var links = map.querySelectorAll('.netmap__links path');
    document.querySelectorAll('.places tr[data-node]').forEach(function (row) {
      var i = Number(row.getAttribute('data-node')) - 1;
      function light(on) {
        row.classList.toggle('is-lit', on);
        if (nodes[i]) nodes[i].classList.toggle('is-lit', on);
        if (links[i]) links[i].classList.toggle('is-lit', on);
      }
      row.addEventListener('mouseenter', function () { light(true); });
      row.addEventListener('mouseleave', function () { light(false); });
    });
  }
});
