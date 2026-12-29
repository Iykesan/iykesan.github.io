// Language choice and the passing train. Without this script the site still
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

  // The rumble: builds as the train comes, peaks as it passes, then settles.
  const shake = (els, force, duration) => {
    const steps = Math.round(duration / 55);
    const frames = Array.from({length: steps + 1}, (_, i) => {
      const t = i / steps;
      const power = force * (t < 0.2 ? t / 0.2 : t < 0.6 ? 1 : ((1 - t) / 0.4) ** 1.5);
      const x = power * 0.6 * Math.sin(i * 2.3);
      const y = power * (i % 2 ? 1 : -1) * (0.7 + 0.3 * Math.sin(i * 1.7));
      return {transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`};
    });
    return els.map(el => el.animate(frames, {duration}));
  };

  // A train of the other subway passes over `box` without stopping. `change`
  // runs while the train hides everything. Only transform is animated.
  const pass = async (box, lang, change) => {
    const full = box === document.body;
    if (still.matches || !box.animate) return change();
    const layer = document.createElement('div');
    layer.className = full ? 'ride all' : 'ride';
    layer.lang = lang;
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = '<div class="run"><div class="cab"></div><div class="tr"></div><div class="cab"></div></div>';
    box.append(layer);
    const train = layer.firstChild;
    const art = [...train.children].slice(0, 2)
      .flatMap(el => getComputedStyle(el).backgroundImage.match(/https?:[^")]+/g) || []);
    await Promise.race([wait(1500), Promise.all(art.map(src => {
      const img = new Image();
      img.src = src;
      return img.decode().catch(() => {});
    }))]);
    const {width, height} = layer.getBoundingClientRect();
    // Cars are 600 by 240 units and a cab is 130. The middle starts and ends
    // between two doorways, so the cabs join it cleanly.
    const unit = height / 240;
    const nose = 130 * unit;
    const middle = (600 * Math.ceil(Math.max(width * (full ? 4 : 3), height * (full ? 4 : 2.6)) / (600 * unit)) - 108) * unit;
    const length = middle + nose * 2;
    const time = full ? 2600 : 1400;
    const [front, cars, back] = train.children;
    front.style.width = back.style.width = `${nose}px`;
    Object.assign(cars.style, {width: `${middle}px`, backgroundPosition: `${-54 * unit}px 0`});
    const shaking = shake(full ? [...document.body.children].filter(el => el !== layer) : [box.parentNode], full ? Math.min(13, 7 + width / 200) : 4, time + (full ? 800 : 400));
    const run = train.animate(
      [{transform: `translateX(${width}px)`}, {transform: `translateX(${-length}px)`}],
      {duration: time, easing: 'linear', fill: 'both'});
    try {
      // Fully covered once the front of the train has crossed the box.
      // Read the train's own clock, because slow devices can start it late.
      const covered = time * (width + nose) / (width + length);
      while ((run.currentTime || 0) < covered) await new Promise(requestAnimationFrame);
      change();
      await run.finished;
      layer.remove();
      await Promise.all(shaking.map(s => s.finished));
    } finally { layer.remove(); }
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

  // Everything is ready before the train sets off, so it never has to wait.
  let busy = false;
  const run = async (box, lang, change) => {
    if (busy) return;
    busy = true;
    try {
      const page = await load(lang);
      await Promise.race([fonts(lang), wait(1500)]);
      await pass(box, lang, () => change(page));
    } catch { location.href = urls[lang]; }
    finally { busy = false; }
  };
  (window.requestIdleCallback || setTimeout)(() => load(other(start)).catch(() => {}));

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
}
