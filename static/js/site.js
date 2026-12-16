/* NCCMN: small helpers. The site works without this file. */
document.documentElement.classList.add('js');
document.addEventListener('DOMContentLoaded', function () {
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

  /* home page member list: on a phone, start with the groups closed so the list is short */
  if (window.matchMedia && window.matchMedia('(max-width: 40rem)').matches) {
    document.querySelectorAll('.roster__group').forEach(function (d) { d.removeAttribute('open'); });
  }
});
