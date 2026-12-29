// Language choice, trains and motion. Without this script the site still
// works: the signs at the top are plain links to the other page.
{
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const all = (sel, from = document) => [...from.querySelectorAll(sel)];
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const other = lang => (lang === 'en' ? 'ja' : 'en');
  const start = root.lang;
  const remember = lang => { try { sessionStorage.subway = lang; } catch {} };

  // Every translatable part of a page, keyed by its data-k name.
  const read = doc => ({
    title: doc.title,
    parts: Object.fromEntries(all('[data-k]', doc).map(el => [el.dataset.k, el.innerHTML])),
  });
  const pages = {[start]: read(document)};
  const urls = {[start]: location.href.split('#')[0], [other(start)]: document.querySelector('.lang a').href};

  // The other language is fetched once, the first time someone asks for it.
  const load = async lang => {
    if (!pages[lang]) {
      const res = await fetch(urls[lang]);
      if (!res.ok) throw new Error(res.status);
      pages[lang] = read(new DOMParser().parseFromString(await res.text(), 'text/html'));
    }
    return pages[lang];
  };
  const fonts = lang => lang === 'ja' && document.fonts
    ? Promise.all(['500 1em ZenB', '900 1em ZenB'].map(f => document.fonts.load(f, 'の'))) : null;

  // A train of the subway you are going to pulls in and covers `box`, `change`
  // runs behind it, and the train leaves. Only transform is animated.
  const ride = async (box, lang, change) => {
    if (still.matches || !box.animate) return change();
    const train = document.createElement('div');
    train.className = 'ride';
    train.lang = lang;
    train.setAttribute('aria-hidden', 'true');
    box.append(train);
    const art = new Image();
    art.src = getComputedStyle(train).backgroundImage.slice(5, -2);
    await Promise.race([art.decode().catch(() => {}), wait(1500)]);
    const go = (from, to, easing) => train.animate(
      [{transform: `translateX(${from}%)`}, {transform: `translateX(${to}%)`}],
      {duration: box === document.body ? 750 : 520, easing, fill: 'forwards'}).finished;
    try {
      await go(101, 0, 'cubic-bezier(.15,.6,.3,1)');
      await change();
      await wait(120);
      await go(0, -101, 'cubic-bezier(.6,0,.85,.4)');
    } finally { train.remove(); }
  };

  const label = card => {
    const to = other(card.lang);
    const button = card.querySelector('.flip');
    button.lang = to;
    button.innerHTML = to === 'ja' ? '<span class="dot">J</span>日本語' : '<span class="dot">E</span>English';
    button.setAttribute('aria-label', to === 'ja' ? 'このカードを日本語で表示' : 'Show this card in English');
  };
  const fill = (el, lang, page) => {
    el.innerHTML = page.parts[el.dataset.k];
    el.lang = lang;
  };
  const fillCard = (card, lang, page) => {
    card.lang = lang;
    [card.querySelector('[data-k]'), ...all(`[data-with="${card.dataset.card}"]`)].forEach(el => fill(el, lang, page));
    label(card);
  };

  let busy = false;
  const run = async (box, lang, change) => {
    if (busy) return;
    busy = true;
    const page = load(lang);
    page.catch(() => {});
    try {
      await ride(box, lang, async () => {
        const ready = await page;
        await Promise.race([fonts(lang), wait(1200)]);
        change(ready);
        await Promise.race([Promise.all(all('img', box === document.body ? document.querySelector('main') : box)
          .filter(img => img.complete).map(img => img.decode().catch(() => {}))), wait(300)]);
      });
    } catch { location.href = urls[lang]; }
    finally { busy = false; }
  };

  const cards = all('.c');
  for (const card of cards) {
    card.lang = start;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'flip plate';
    card.prepend(button);
    label(card);
    button.addEventListener('click', () => {
      const lang = other(card.lang);
      run(card.querySelector('.pan'), lang, page => fillCard(card, lang, page));
    });
  }

  // Change the whole page and keep the reader at the same section.
  const travel = lang => run(document.body, lang, page => {
    const here = all('.c,.t').find(el => el.getBoundingClientRect().bottom > 80);
    const top = scrollY > 80 && here ? here.getBoundingClientRect().top : null;
    root.lang = lang;
    all('[data-k]').filter(el => !el.closest('.c') && !el.dataset.with).forEach(el => fill(el, lang, page));
    cards.forEach(card => fillCard(card, lang, page));
    document.title = page.title;
    history.replaceState(null, '', urls[lang] + location.hash);
    remember(lang);
    const chosen = root.classList.contains('choose');
    root.classList.remove('choose');
    if (top !== null) scrollBy({top: here.getBoundingClientRect().top - top, behavior: 'instant'});
    if (chosen) scrollTo({top: 0, behavior: 'instant'});
    document.querySelector('.lang a').focus({preventScroll: true});
  });

  document.addEventListener('click', event => {
    const link = event.target.closest('.lang a, .gate a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button) return;
    event.preventDefault();
    travel(link.lang);
  });
  if (!root.classList.contains('choose')) remember(start);

  // The line draws itself as you reach each stop.
  if ('IntersectionObserver' in window) {
    root.classList.add('js');
    const watch = new IntersectionObserver(found => found.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('in'); watch.unobserve(entry.target); }
    }), {rootMargin: '0px 0px -15% 0px'});
    all('.stop').forEach(el => watch.observe(el));
  }
}
