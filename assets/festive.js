/* Christmas theme. Shows from 26 December 2026 to 8 January 2027 inclusive, then switches itself off.
   The UK is on GMT in winter, so UK midnight is midnight UTC.
   To run it another year, change the three dates. To remove it, delete the festive.css and festive.js
   lines from index.html and scripts/build_pages.py. */
(function () {
  var START = Date.UTC(2026, 11, 26), NEW_YEAR = Date.UTC(2027, 0, 1), END = Date.UTC(2027, 0, 9);
  var root = document.documentElement, added = [];

  function live() { var n = Date.now(); return n >= START && n < END; }
  if (!live()) return;
  root.classList.add('festive');            // set before the page draws, so the colours do not flash

  function add(parent, html, first) {
    var t = document.createElement('div');
    t.innerHTML = html;
    var el = t.firstElementChild;
    parent.insertBefore(el, first ? parent.firstChild : null);
    added.push(el);
    return el;
  }

  function finish() {
    if (live()) return;
    root.classList.remove('festive', 'festive-still');
    added.forEach(function (el) { el.remove(); });
    added = [];
  }

  function decorate() {
    if (!live()) return finish();
    var header = document.querySelector('header.main, header.site');
    if (header) add(header, '<div class="xmas xmas-lights" aria-hidden="true"><i></i><i></i></div>');

    var hero = document.querySelector('.hero');
    if (hero) {
      var flakes = '';
      for (var i = 0; i < 28; i++) {
        var size = 4 + (i * 7) % 6, time = 11 + (i * 5) % 9;
        flakes += '<i style="left:' + ((i * 37 + 3) % 100) + '%;--s:' + size + 'px;--y:' + ((i * 29 + 5) % 92) +
          '%;animation-duration:' + time + 's;animation-delay:-' + ((i * 3.7) % time).toFixed(1) + 's"></i>';
      }
      add(hero, '<div class="xmas xmas-snow" aria-hidden="true">' + flakes + '</div>', true);
      add(hero, '<div class="xmas xmas-ground" aria-hidden="true"></div>');

      var heading = hero.querySelector('h1');
      if (heading) {
        var words = Date.now() < NEW_YEAR ? 'Merry Christmas' : 'Happy New Year';
        var bar = add(heading.parentNode, '<div class="xmas xmas-greet"><span>' + words +
          ' from everyone at Fleetpride</span><button type="button"></button></div>');
        heading.parentNode.insertBefore(bar, heading);
        var btn = bar.querySelector('button'), still = false;
        try { still = localStorage.getItem('fp_festive_still') === '1'; } catch (e) {}
        var show = function () {
          root.classList.toggle('festive-still', still);
          btn.textContent = still ? 'Start the snow' : 'Stop the snow';
        };
        btn.addEventListener('click', function () {
          still = !still;
          try { localStorage.setItem('fp_festive_still', still ? '1' : '0'); } catch (e) {}
          show();
        });
        show();
      }
    }
    // Pages left open past the end date go back to normal too.
    setTimeout(finish, END - Date.now() + 500);
    document.addEventListener('visibilitychange', finish);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', decorate);
  else decorate();
})();
