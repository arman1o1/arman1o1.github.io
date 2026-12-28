(() => {
  const article = document.querySelector('article');
  if (!article) return;

  // The two deferred KaTeX scripts run first. Leave the source intact on failure.
  if (window.katex && window.renderMathInElement) {
    window.renderMathInElement(article, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false }
      ],
      throwOnError: false,
      trust: false
    });
  }

  const prismUrl = new URL('vendor/prism/prism.min.js', document.currentScript.src);
  let prism;
  function highlight(code) {
    if (!prism) {
      prism = new Promise(resolve => {
        const script = document.createElement('script');
        script.src = prismUrl;
        script.dataset.manual = '';
        script.onload = () => resolve(window.Prism);
        script.onerror = () => resolve(null);
        document.head.append(script);
      });
    }
    prism.then(lib => lib?.highlightElement(code));
  }

  article.querySelectorAll('pre > code').forEach(code => {
    const card = code.closest('details:not([open])');
    if (!card) return highlight(code);
    card.addEventListener('toggle', () => highlight(code), { once: true });
  });

  window.copyCode = async button => {
    const text = button.closest('.code-card').querySelector('pre').textContent;
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const input = document.createElement('textarea');
      input.value = text;
      input.style.cssText = 'position:fixed;top:0;opacity:0';
      document.body.append(input);
      input.select();
      try {
        copied = document.execCommand('copy');
      } catch { /* Clipboard access is disabled. */ }
      input.remove();
      button.focus({ preventScroll: true });
    }
    button.textContent = copied ? 'Copied!' : 'Copy failed';
    button.classList.toggle('copied', copied);
    clearTimeout(button.copyTimer);
    button.copyTimer = setTimeout(() => {
      button.textContent = 'Copy';
      button.classList.remove('copied');
    }, 1800);
  };
})();
