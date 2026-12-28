(function () {
  const KEY = 'theme';
  // NOTE: the initial .dark class is applied by the inline snippet in <head>
  // (runs before CSS paints, so no flash). This file is loaded with `defer`.

  function setupArchive() {
    const search = document.getElementById('post-search');
    if (!search) return;

    const count = document.getElementById('post-count');
    const normalize = text => text.normalize('NFKC').toLowerCase().trim();
    const posts = Array.from(document.querySelectorAll('.archives-list .thought-card'), card => ({
      card,
      text: normalize(card.querySelector('.thought-title').textContent + ' ' +
        card.querySelector('.thought-tag').textContent)
    }));

    function filter() {
      const terms = normalize(search.value).split(/\s+/);
      let matches = 0;
      for (const { card, text } of posts) {
        card.hidden = !terms.every(term => text.includes(term));
        if (!card.hidden) matches++;
      }
      count.textContent = matches === 1 ? '1 post' : matches + ' posts';
    }

    search.addEventListener('input', filter);
    search.closest('.archive-filter').hidden = false;
    filter();
  }

  function setupContents() {
    const meta = document.querySelector('article .post-meta');
    const headings = document.querySelectorAll('article h2[id]');
    if (!meta || headings.length < 3) return;

    const contents = document.createElement('details');
    contents.className = 'contents';
    const summary = document.createElement('summary');
    summary.textContent = 'On this page';
    contents.append(summary);
    meta.after(contents);

    // Copy the formatted headings only when needed, after math has rendered.
    contents.addEventListener('toggle', () => {
      const list = document.createElement('ul');
      for (const heading of headings) {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = '#' + heading.id;
        for (const node of heading.childNodes) link.append(node.cloneNode(true));
        item.append(link);
        list.append(item);
      }
      contents.append(list);
    }, { once: true });
  }

  function setup() {
    setupArchive();
    setupContents();
    const root = document.documentElement;
    const cb = document.getElementById('theme-toggle-checkbox');
    if (!cb) return;

    cb.checked = root.classList.contains('dark');

    cb.addEventListener('change', function () {
      // Suppress transitions during the swap. A class is required here:
      // style.transition on <html> alone would not stop descendants
      // (body, cards, header) from animating their own transitions.
      root.classList.add('theme-switching');
      root.classList.toggle('dark', cb.checked);
      try {
        localStorage.setItem(KEY, cb.checked ? 'dark' : 'light');
      } catch (e) { /* private browsing / storage disabled */ }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => root.classList.remove('theme-switching'));
      });
    });

    // Auto-hiding header
    let lastScrollY = window.scrollY;
    const header = document.querySelector('.site-header');

    if (header) {
      window.addEventListener('scroll', () => {
        if (window.scrollY > lastScrollY && window.scrollY > 80) {
          header.classList.add('header-hidden');
        } else {
          header.classList.remove('header-hidden');
        }
        lastScrollY = window.scrollY;
      }, { passive: true });
    }

    // Scroll reveal for .reveal elements
    const reveals = document.querySelectorAll('.reveal:not(.archives-list .reveal)');
    if (reveals.length && 'IntersectionObserver' in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry, i) => {
          if (entry.isIntersecting) {
            // Stagger the reveal
            setTimeout(() => {
              entry.target.classList.add('visible');
            }, i * 60);
            observer.unobserve(entry.target);
          }
        });
      }, {
        threshold: 0.1,
        rootMargin: '0px 0px -40px 0px'
      });

      reveals.forEach(el => observer.observe(el));
      root.classList.add('reveal-ready');
    }

  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
