/* ============================================================
   حِبْر — storefront interactions
   Vanilla JS, no dependencies. Data lives in data.js.
   ============================================================ */
(function () {
  'use strict';

  const DATA = window.HIBR_DATA;
  if (!DATA) return;

  const { store, sizes } = DATA;
  const DEFAULT_SIZE = store.defaultSize;
  const FREE_SHIPPING = store.freeShipping;
  const SHIPPING_FEE = store.shippingFee;
  const CURRENCY = store.currency || 'ر.ي';
  const CATALOG_KEY = 'hibr-catalog-v1';
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const VALID_TONES = ['sun', 'coffee', 'wave', 'desert', 'black', 'olive', 'indigo', 'white', 'brick'];
  const VALID_BADGES = ['hot', 'new', 'limited', 'sale'];
  const VALID_TAGS = Object.keys(DATA.filters).filter((key) => key !== 'all');
  const normalizeImagePath = (value) =>
    String(value || '').replace(
      /^assets\/images\/products\/(black|brick|coffee|desert|indigo|olive|sun|wave|white)\.jpg$/i,
      'assets/images/products/$1.webp'
    );

  const $ = (selector, ctx = document) => ctx.querySelector(selector);
  const $$ = (selector, ctx = document) => Array.from(ctx.querySelectorAll(selector));
  const el = (id) => document.getElementById(id);
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const esc = (value) =>
    String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const slugify = (value) =>
    String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const toLatinDigits = (value) =>
    String(value ?? '')
      .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
      .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)));

  const toAr = (value) => String(value).replace(/\d/g, (digit) => AR_DIGITS[Number(digit)]);
  const fmt = (value) => toAr(Math.round(value).toLocaleString('en-US').replace(/,/g, '٬'));
  const money = (value) => `${fmt(value)} ${CURRENCY}`;
  const ratingText = (value) => toAr(Number(value).toFixed(1).replace('.', '٫'));

  const readStorage = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  };

  const writeStorage = (key, value) => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      /* storage can be unavailable or full — callers decide how to react */
      return false;
    }
  };

  /* ---------- Catalogue (default catalogue + admin overrides) ---------- */
  const normalizeProduct = (raw, index = 0, existingIds = []) => {
    if (!raw || typeof raw !== 'object') return null;
    const name = String(raw.name || '').trim();
    if (!name) return null;
    const en = String(raw.en || '').trim() || name;
    const baseId = slugify(raw.id) || slugify(raw.en) || 'tee';
    let id = baseId;
    let n = 2;
    while (existingIds.includes(id)) id = `${baseId}-${n++}`;

    const price = Math.max(0, Math.round(Number(raw.price) || 0));
    const oldRaw = Number(raw.oldPrice);
    const oldPrice = Number.isFinite(oldRaw) && oldRaw > price ? Math.round(oldRaw) : null;
    const tags = Array.isArray(raw.tags) ? raw.tags.filter((tag) => VALID_TAGS.includes(tag)) : [];
    const features = Array.isArray(raw.features)
      ? raw.features.map((item) => String(item).trim()).filter(Boolean)
      : [];
    const badgeText = raw.badge && String(raw.badge.text || '').trim();
    const badgeKind = raw.badge && VALID_BADGES.includes(raw.badge.kind) ? raw.badge.kind : 'new';
    const ratingNum = Number(raw.rating);
    const reviewsNum = Number(raw.reviews);
    const rawImg = typeof raw.img === 'string' && raw.img.trim() ? raw.img.trim() : '';
    const img = normalizeImagePath(rawImg) || 'assets/images/products/white.webp';

    return {
      id,
      name,
      en,
      cat: String(raw.cat || '').trim() || 'قطن مستورد · كلاسيك',
      tags,
      price,
      oldPrice,
      badge: badgeText ? { text: badgeText, kind: badgeKind } : null,
      tone: VALID_TONES.includes(raw.tone) ? raw.tone : 'white',
      color: String(raw.color || '').trim() || 'أوف وايت',
      colorHex: /^#[0-9a-fA-F]{6}$/.test(String(raw.colorHex)) ? String(raw.colorHex) : '#E8E1D5',
      img,
      rating: Number.isFinite(ratingNum) && ratingNum > 0 ? Math.min(5, ratingNum) : 5,
      reviews: Number.isFinite(reviewsNum) && reviewsNum >= 0 ? Math.round(reviewsNum) : 0,
      desc: String(raw.desc || '').trim() || 'قطعة قطنية مستوردة بتصميم أصلي من حِبر.',
      features: features.length ? features : ['قطن مستورد ١٠٠٪'],
    };
  };

  const sanitizeCatalogue = (list, fallback) => {
    const out = [];
    (Array.isArray(list) ? list : []).forEach((raw, index) => {
      const product = normalizeProduct(raw, index, out.map((item) => item.id));
      if (product) out.push(product);
    });
    if (out.length) return out;
    return fallback ? clone(DATA.products) : [];
  };

  const loadCatalogue = () => {
    const saved = readStorage(CATALOG_KEY, null);
    if (saved && Array.isArray(saved.products) && saved.products.length) {
      return sanitizeCatalogue(saved.products, true);
    }
    return sanitizeCatalogue(DATA.products, true);
  };

  let products = loadCatalogue();
  const byId = (id) => products.find((product) => product.id === id);

  const saveCatalog = (list) => {
    try {
      localStorage.setItem(CATALOG_KEY, JSON.stringify({ products: list }));
      return true;
    } catch (error) {
      return false;
    }
  };

  const normalizeCart = (raw) => {
    if (!Array.isArray(raw)) return [];
    const clean = [];
    raw.forEach((item) => {
      if (!item || !byId(item.id)) return;
      const size = sizes.includes(item.size) ? item.size : DEFAULT_SIZE;
      const qty = Math.max(1, Math.min(10, parseInt(item.qty, 10) || 1));
      const existing = clean.find((line) => line.id === item.id && line.size === size);
      if (existing) existing.qty = Math.min(10, existing.qty + qty);
      else clean.push({ id: item.id, size, qty });
    });
    return clean;
  };

  const normalizeWishlist = (raw) => {
    if (!Array.isArray(raw)) return [];
    return [...new Set(raw.filter((id) => byId(id)))];
  };

  const state = {
    cart: normalizeCart(readStorage('hibr-cart-v1', [])),
    wishlist: normalizeWishlist(readStorage('hibr-wish-v1', [])),
    filter: 'all',
    query: '',
    sort: 'featured',
    activeProduct: null,
    quickSize: DEFAULT_SIZE,
    dropSize: 'L',
    activeLayer: null,
    lastFocus: null,
    toastTimer: null,
    submitting: false,
  };

  /* ---------- Icons ---------- */
  const ICONS = {
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9L12 2.6Z"/></svg>',
    heart:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21.2l7.8-7.7 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.6"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>',
    close:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 6.5"/></svg>',
    bag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.6 8h12.8l1.1 12.2H4.5L5.6 8Z"/><path d="M9 8V6.4a3 3 0 0 1 6 0V8"/></svg>',
    arrowLeft:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></svg>',
  };

  /* ---------- Catalogue ---------- */
  const productCard = (product, index) => {
    const wished = state.wishlist.includes(product.id);
    const oldPrice = product.oldPrice ? `<s>${money(product.oldPrice)}</s>` : '';
    const badge = product.badge
      ? `<span class="badge badge--${esc(product.badge.kind)}">${esc(product.badge.text)}</span>`
      : '';
    const safeName = esc(product.name);

    return `<article class="product-card" style="--i:${index}" data-id="${esc(product.id)}">
      <div class="product-media tone-${esc(product.tone)}">
        ${badge}
        <button class="wish-btn${wished ? ' is-active' : ''}" type="button" data-wish="${esc(product.id)}" aria-pressed="${wished}" aria-label="${wished ? 'إزالة' : 'أضف'} ${safeName} ${wished ? 'من' : 'إلى'} المفضلة">
          ${ICONS.heart}
        </button>
        <button class="media-image-btn" type="button" data-view="${esc(product.id)}" aria-label="نظرة سريعة على تيشيرت ${safeName}">
          <img src="${esc(product.img)}" width="600" height="750" alt="تيشيرت ${safeName} — ${esc(product.cat)}" loading="lazy" decoding="async">
        </button>
        <button class="quick-view-btn" type="button" data-view="${esc(product.id)}">${ICONS.eye} نظرة سريعة</button>
      </div>
      <div class="product-info">
        <div class="product-top">
          <span class="product-cat">${esc(product.cat)}</span>
          <span class="rating" aria-label="تقييم ${ratingText(product.rating)} من ٥">${ICONS.star} ${ratingText(product.rating)} <i>(${toAr(product.reviews)})</i></span>
        </div>
        <h3><button class="product-title-btn" type="button" data-view="${esc(product.id)}">${safeName}</button></h3>
        <p class="product-sub">${esc(product.color)} · قطن مستورد</p>
        <div class="product-bottom">
          <div class="price">${money(product.price)} ${oldPrice}</div>
          <button class="add-btn" type="button" data-add="${esc(product.id)}" aria-label="أضف ${safeName} إلى السلة — مقاس ${DEFAULT_SIZE}">أضف ${ICONS.plus}</button>
        </div>
      </div>
    </article>`;
  };

  const matchesQuery = (product, query) => {
    if (!query) return true;
    const haystack = [
      product.name,
      product.en,
      product.cat,
      product.color,
      product.desc,
      ...product.tags,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query.toLowerCase());
  };

  const visibleProducts = () => {
    const list = products.filter(
      (product) =>
        (state.filter === 'all' || product.tags.includes(state.filter)) &&
        matchesQuery(product, state.query)
    );

    if (state.sort === 'price-asc') list.sort((a, b) => a.price - b.price);
    if (state.sort === 'price-desc') list.sort((a, b) => b.price - a.price);
    if (state.sort === 'rating') list.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);

    return list;
  };

  const syncFilterCounts = () => {
    $$('#filterChips [data-filter]').forEach((chip) => {
      const key = chip.dataset.filter;
      if (key === 'all' && !chip.querySelector('span')) {
        chip.insertAdjacentHTML('beforeend', ' <span></span>');
      }
      const badge = chip.querySelector('span');
      if (!badge) return;
      const count = key === 'all' ? products.length : products.filter((item) => item.tags.includes(key)).length;
      badge.textContent = toAr(count);
    });
  };

  const renderProducts = () => {
    const list = visibleProducts();
    const grid = el('productGrid');
    const empty = el('shopEmpty');

    grid.innerHTML = list.map(productCard).join('');
    grid.hidden = list.length === 0;
    empty.hidden = list.length > 0;
    el('resultCount').textContent = `نعرض ${toAr(list.length)} من ${toAr(products.length)} قطعة`;
    el('searchClear').hidden = !state.query;
    syncFilterCounts();
    syncWishButtons();
  };

  /* ---------- Featured slots (hero + drop of the month) ---------- */
  const dropTitleHTML = (name) => {
    const words = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (words.length <= 1) return `${esc(name)}<em>.</em>`;
    const last = words.pop();
    return `${esc(words.join(' '))} <em>${esc(last)}.</em>`;
  };

  const renderFeatured = () => {
    const hero = byId('sun') || products[0];
    if (hero) {
      const heroImg = el('heroImg');
      heroImg.src = hero.img;
      heroImg.alt = `تيشيرت «${hero.name}» — ${hero.cat}`;
      el('heroProduct').dataset.view = hero.id;
      el('heroProduct').setAttribute(
        'aria-label',
        `نظرة سريعة على تيشيرت ${hero.name} — ${money(hero.price)}`
      );
      el('heroProductName').textContent = hero.name;
      el('heroProductPrice').innerHTML = `${money(hero.price)}${
        hero.oldPrice ? ` <s>${money(hero.oldPrice)}</s>` : ''
      }`;
    }

    const drop = byId('desert') || products[0];
    if (drop) {
      const dropImg = el('dropImg');
      dropImg.src = drop.img;
      dropImg.alt = `تيشيرت ${drop.name} — ${drop.cat}`;
      el('dropTag').textContent = drop.cat;
      el('dropTitle').innerHTML = dropTitleHTML(drop.name);
      el('dropLead').textContent = drop.desc;
      el('dropList').innerHTML = drop.features
        .map((feature) => `<li>${ICONS.check}<span>${esc(feature)}</span></li>`)
        .join('');
      el('dropPrice').innerHTML = `<strong>${money(drop.price)}</strong>${
        drop.oldPrice ? `<s>${money(drop.oldPrice)}</s>` : ''
      }`;
    }
  };

  const setFilter = (filter) => {
    if (!DATA.filters[filter]) return;
    state.filter = filter;
    $$('#filterChips .chip').forEach((chip) => {
      const active = chip.dataset.filter === filter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
    renderProducts();
  };

  const resetFilters = () => {
    state.filter = 'all';
    state.query = '';
    state.sort = 'featured';
    el('searchInput').value = '';
    el('sortSelect').value = 'featured';
    setFilter('all');
  };

  /* ---------- Wishlist ---------- */
  const syncWishButtons = () => {
    $$('[data-wish]').forEach((button) => {
      const product = byId(button.dataset.wish);
      if (!product) return;
      const active = state.wishlist.includes(product.id);
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute(
        'aria-label',
        `${active ? 'إزالة' : 'أضف'} ${product.name} ${active ? 'من' : 'إلى'} المفضلة`
      );
    });
  };

  const renderWishlist = () => {
    const body = el('wishBody');
    const items = state.wishlist.map(byId).filter(Boolean);
    el('wishModalCount').textContent = toAr(items.length);

    if (!items.length) {
      body.innerHTML = `<div class="wish-empty">
        <span class="empty-icon" aria-hidden="true">${ICONS.heart}</span>
        <h3>قائمتك فاضية للحين</h3>
        <p>اضغط على القلب في أي قطعة تعجبك، وبتلقاها هنا محفوظة لك.</p>
        <button class="btn btn-primary" type="button" data-wish-shop>تصفّح التشكيلة</button>
      </div>`;
      return;
    }

    body.innerHTML = items
      .map(
        (product) => `<article class="wish-item" data-wish-item="${esc(product.id)}">
          <div class="wish-thumb tone-${esc(product.tone)}">
            <img src="${esc(product.img)}" width="600" height="750" alt="" loading="lazy" decoding="async">
          </div>
          <div class="wish-item-info">
            <h3>${esc(product.name)}</h3>
            <p>${esc(product.color)} · ${esc(product.cat)}</p>
            <strong>${money(product.price)}</strong>
          </div>
          <div class="wish-item-actions">
            <button class="wish-add" type="button" data-wish-add="${esc(product.id)}">أضف للسلة</button>
            <button class="remove-btn" type="button" data-wish-remove="${esc(product.id)}" aria-label="إزالة ${esc(product.name)} من المفضلة">${ICONS.close}</button>
          </div>
        </article>`
      )
      .join('');
  };

  const toggleWish = (id) => {
    const product = byId(id);
    if (!product) return;
    const index = state.wishlist.indexOf(id);
    const added = index === -1;

    if (added) state.wishlist.unshift(id);
    else state.wishlist.splice(index, 1);

    writeStorage('hibr-wish-v1', state.wishlist);
    updateCounts();
    syncWishButtons();

    if (state.activeProduct && state.activeProduct.id === id) syncQuickWish();

    if (el('wishlistModal').classList.contains('is-open')) renderWishlist();

    if (added) {
      showToast(`أُضيفت «${product.name}» إلى المفضلة`, 'عرض المفضلة', openWishlist);
    } else {
      showToast(`أُزيلت «${product.name}» من المفضلة`);
    }
  };

  /* ---------- Cart ---------- */
  const computeTotals = () => {
    const subtotal = state.cart.reduce((sum, line) => {
      const product = byId(line.id);
      return sum + (product ? product.price * line.qty : 0);
    }, 0);
    const count = state.cart.reduce((sum, line) => sum + line.qty, 0);
    const free = subtotal >= FREE_SHIPPING;
    const shipping = count === 0 || free ? 0 : SHIPPING_FEE;
    return {
      subtotal,
      shipping,
      total: subtotal + shipping,
      count,
      free,
      remaining: Math.max(0, FREE_SHIPPING - subtotal),
    };
  };

  const updateCounts = () => {
    const totals = computeTotals();
    const wishCount = state.wishlist.length;

    el('cartCount').textContent = toAr(totals.count);
    el('cartCount').hidden = totals.count === 0;
    el('wishCount').textContent = toAr(wishCount);
    el('wishCount').hidden = wishCount === 0;
    el('cartDrawerCount').textContent = toAr(totals.count);
    el('wishModalCount').textContent = toAr(wishCount);

    el('cartToggle').setAttribute(
      'aria-label',
      totals.count ? `سلة التسوق — ${toAr(totals.count)} قطعة` : 'سلة التسوق'
    );
    el('wishToggle').setAttribute(
      'aria-label',
      wishCount ? `قائمة المفضلة — ${toAr(wishCount)} قطعة` : 'قائمة المفضلة'
    );
  };

  const cartLine = (line) => {
    const product = byId(line.id);
    if (!product) return '';
    return `<div class="cart-item">
      <div class="cart-thumb tone-${esc(product.tone)}">
        <img src="${esc(product.img)}" width="600" height="750" alt="" loading="lazy" decoding="async">
      </div>
      <div class="cart-item-info">
        <div class="ci-top">
          <h3>${esc(product.name)}</h3>
          <button class="remove-btn" type="button" data-cart-remove="${esc(product.id)}" data-size="${esc(line.size)}" aria-label="إزالة ${esc(product.name)} مقاس ${esc(line.size)} من السلة">${ICONS.trash}</button>
        </div>
        <p class="cart-item-meta">مقاس <span dir="ltr">${esc(line.size)}</span> · ${esc(product.color)}</p>
        <div class="ci-bottom">
          <div class="qty" role="group" aria-label="كمية ${esc(product.name)} مقاس ${esc(line.size)}">
            <button type="button" data-cart-dec="${esc(product.id)}" data-size="${esc(line.size)}" aria-label="تقليل الكمية">−</button>
            <span>${toAr(line.qty)}</span>
            <button type="button" data-cart-inc="${esc(product.id)}" data-size="${esc(line.size)}" aria-label="زيادة الكمية">+</button>
          </div>
          <span class="ci-price">${money(product.price * line.qty)}</span>
        </div>
      </div>
    </div>`;
  };

  const renderCart = () => {
    const totals = computeTotals();
    const body = el('cartBody');

    if (totals.count === 0) {
      body.innerHTML = `<div class="cart-empty">
        <span class="cart-empty-icon" aria-hidden="true">${ICONS.bag}</span>
        <h3>سلّتك فاضية</h3>
        <p>التشكيلة فيها ${toAr(products.length)} حكايات — اختر اللي تشبهك وابدأ من هنا.</p>
        <button class="btn btn-primary" type="button" data-cart-shop>تسوّق التشكيلة</button>
      </div>`;
      el('cartShipping').hidden = true;
      el('cartFoot').hidden = true;
    } else {
      body.innerHTML = state.cart.map(cartLine).join('');
      el('cartShipping').hidden = false;
      el('cartFoot').hidden = false;

      const percent = Math.min(100, Math.round((totals.subtotal / FREE_SHIPPING) * 100));
      el('shippingBar').style.width = `${percent}%`;
      el('shippingMsg').innerHTML = totals.free
        ? 'شحن مجاني مفعّل على طلبك — <strong>يا سلام!</strong>'
        : `أضف <strong>${money(totals.remaining)}</strong> إضافية ووصولك للشحن المجاني.`;
    }

    el('cartSubtotal').textContent = money(totals.subtotal);
    el('cartShippingCost').textContent = totals.shipping ? money(totals.shipping) : 'مجاني';
    el('cartTotal').textContent = money(totals.total);

    updateCounts();

    if (!el('checkoutView').hidden) renderCheckoutSummary();
  };

  const addToCart = (id, size) => {
    const product = byId(id);
    if (!product) return;
    const chosen = sizes.includes(size) ? size : DEFAULT_SIZE;
    const line = state.cart.find((item) => item.id === id && item.size === chosen);

    if (line) line.qty = Math.min(10, line.qty + 1);
    else state.cart.unshift({ id, size: chosen, qty: 1 });

    writeStorage('hibr-cart-v1', state.cart);
    renderCart();
    return chosen;
  };

  const changeQty = (id, size, delta) => {
    const line = state.cart.find((item) => item.id === id && item.size === size);
    if (!line) return;
    line.qty = Math.max(0, Math.min(10, line.qty + delta));
    if (line.qty === 0) state.cart = state.cart.filter((item) => item !== line);
    writeStorage('hibr-cart-v1', state.cart);
    renderCart();
  };

  const removeLine = (id, size) => {
    state.cart = state.cart.filter((item) => !(item.id === id && item.size === size));
    writeStorage('hibr-cart-v1', state.cart);
    renderCart();
  };

  /* ---------- Quick view ---------- */
  const renderQuickSizes = () => {
    el('qvSizes').innerHTML = sizes
      .map(
        (size) => `<button type="button" class="size-chip${size === state.quickSize ? ' is-active' : ''}" data-size="${size}" aria-pressed="${size === state.quickSize}">${size}</button>`
      )
      .join('');
  };

  const syncQuickWish = () => {
    if (!state.activeProduct) return;
    const active = state.wishlist.includes(state.activeProduct.id);
    const button = el('qvWish');
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
    button.querySelector('span').textContent = active ? 'في المفضلة' : 'أضف للمفضلة';
  };

  const openQuickView = (id) => {
    const product = byId(id);
    if (!product) return;

    state.activeProduct = product;
    state.quickSize = DEFAULT_SIZE;

    el('qvMedia').className = `qv-media tone-${product.tone}`;
    el('qvImg').src = product.img;
    el('qvImg').alt = `تيشيرت ${product.name} — ${product.cat}`;
    el('qvCat').textContent = product.cat;
    el('qvTitle').textContent = product.name;
    el('qvEn').textContent = product.en;
    el('qvRating').innerHTML = `${ICONS.star} ${ratingText(product.rating)} <i>(${toAr(product.reviews)} تقييم)</i>`;
    el('qvPrice').textContent = money(product.price);
    el('qvDesc').textContent = product.desc;
    el('qvFeatures').innerHTML = product.features.map((feature) => `<li>${esc(feature)}</li>`).join('');
    el('qvColor').textContent = product.color;
    el('qvColor').style.setProperty('--qv-color', product.colorHex);
    el('qvSizeHint').textContent = product.tags.includes('oversized')
      ? 'قصّة واسعة — إذا تفضّل المقاس المضبوط اختر أصغر بدرجة.'
      : 'قصّة كلاسيك — اختر مقاسك المعتاد.';

    if (product.oldPrice) {
      el('qvOld').hidden = false;
      el('qvOld').textContent = money(product.oldPrice);
      el('qvSave').hidden = false;
      el('qvSave').textContent = `وفّر ${money(product.oldPrice - product.price)}`;
    } else {
      el('qvOld').hidden = true;
      el('qvSave').hidden = true;
    }

    if (product.badge) {
      el('qvBadge').hidden = false;
      el('qvBadge').className = `badge badge--${product.badge.kind}`;
      el('qvBadge').textContent = product.badge.text;
    } else {
      el('qvBadge').hidden = true;
    }

    renderQuickSizes();
    syncQuickWish();
    openLayer(el('quickView'));
    $('.qv-card').scrollTop = 0;
  };

  /* ---------- Checkout ---------- */
  const renderCheckoutSummary = () => {
    const totals = computeTotals();
    el('checkoutSummary').innerHTML = `<div class="summary-row"><span>${toAr(totals.count)} قطعة</span><strong>${money(totals.subtotal)}</strong></div>
      <div class="summary-row"><span>الشحن</span><strong>${totals.shipping ? money(totals.shipping) : 'مجاني'}</strong></div>
      <div class="summary-row"><span>الإجمالي</span><strong>${money(totals.total)}</strong></div>`;
    return totals;
  };

  const setFieldError = (id, message) => {
    const input = el(id);
    const error = $(`[data-error-for="${id}"]`);
    const field = input ? input.closest('.field') : null;
    if (error) error.textContent = message || '';
    if (field) field.classList.toggle('has-error', Boolean(message));
  };

  const validateCheckout = () => {
    const name = el('coName').value.trim();
    const phoneRaw = el('coPhone').value.trim();
    const phone = toLatinDigits(phoneRaw).replace(/[\s\-()]/g, '');
    const city = el('coCity').value;
    const address = el('coAddress').value.trim();

    const errors = {
      coName: name.length < 2 ? 'اكتب اسمك الكامل (حرفان على الأقل).' : '',
      coPhone: /^(?:\+967|00967|0)?7\d{8}$/.test(phone)
        ? ''
        : 'اكتب رقم جوال يمني صحيح مثل ٠٧٧٥٧٦٥٦٢٢ أو +967775765622.',
      coCity: city ? '' : 'اختر مدينة التوصيل.',
      coAddress: address.length < 8 ? 'اكتب العنوان بتفصيل أكثر (المديرية والحي والشارع وأقرب معلم).' : '',
    };

    Object.entries(errors).forEach(([id, message]) => setFieldError(id, message));

    const firstInvalid = Object.keys(errors).find((id) => errors[id]);
    if (firstInvalid) {
      el(firstInvalid).focus();
      return null;
    }

    return { name, phone, city, address };
  };

  /* ---------- Layers, focus & scroll ---------- */
  const focusables = (container) =>
    $$(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      container
    ).filter((node) => node.getClientRects().length > 0 && !node.closest('[hidden]'));

  const openLayer = (layer, trigger) => {
    if (!layer) return;
    if (state.activeLayer && state.activeLayer.el !== layer) closeLayer(true);

    state.lastFocus = trigger || document.activeElement;
    state.activeLayer = { el: layer };

    layer.classList.add('is-open');
    layer.setAttribute('aria-hidden', 'false');
    el('scrim').classList.add('is-open');
    el('scrim').setAttribute('aria-hidden', 'false');
    document.body.classList.add('no-scroll');

    if (layer === el('menuDrawer')) el('menuToggle').setAttribute('aria-expanded', 'true');

    const target = focusables(layer)[0] || layer;
    window.setTimeout(() => {
      if (state.activeLayer && state.activeLayer.el === layer) {
        target.focus({ preventScroll: true });
      }
    }, 80);
  };

  const closeLayer = (silent) => {
    const current = state.activeLayer;
    if (!current) return;

    const layer = current.el;
    layer.classList.remove('is-open');
    layer.setAttribute('aria-hidden', 'true');
    state.activeLayer = null;

    el('scrim').classList.remove('is-open');
    el('scrim').setAttribute('aria-hidden', 'true');
    document.body.classList.remove('no-scroll');

    if (layer === el('menuDrawer')) el('menuToggle').setAttribute('aria-expanded', 'false');

    if (layer === el('cartDrawer')) {
      el('checkoutView').hidden = true;
      el('successView').hidden = true;
      el('cartView').hidden = false;
    }

    if (!silent) {
      const target = state.lastFocus;
      if (target && target.isConnected) target.focus({ preventScroll: true });
    }
  };

  const openCart = () => {
    el('checkoutView').hidden = true;
    el('successView').hidden = true;
    el('cartView').hidden = false;
    renderCart();
    openLayer(el('cartDrawer'), document.activeElement);
  };

  const openWishlist = () => {
    renderWishlist();
    openLayer(el('wishlistModal'), document.activeElement);
  };

  const goToShop = () => {
    closeLayer();
    window.setTimeout(() => {
      el('shop').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  /* ---------- Toast ---------- */
  const hideToast = () => {
    el('toast').classList.remove('is-visible');
    state.toastHandler = null;
    window.clearTimeout(state.toastTimer);
  };

  const showToast = (message, actionLabel, action) => {
    el('toastMsg').textContent = message;
    const actionBtn = el('toastAction');
    actionBtn.hidden = !actionLabel;
    if (actionLabel) {
      actionBtn.textContent = actionLabel;
      state.toastHandler = action;
    }
    el('toast').classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(hideToast, 4200);
  };

  /* ---------- Theme ---------- */
  const syncThemeUI = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    el('themeToggle').setAttribute('aria-label', dark ? 'تفعيل الوضع النهاري' : 'تفعيل الوضع الليلي');
    el('themeToggle').title = dark ? 'الوضع النهاري' : 'الوضع الليلي';
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#101010' : '#F2EDE3');
  };

  const toggleTheme = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (dark) document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', 'dark');
    try {
      localStorage.setItem('hibr-theme', dark ? 'light' : 'dark');
    } catch (error) {
      /* ignore */
    }
    syncThemeUI();
  };

  /* ---------- PWA: install as app ---------- */
  let deferredInstallPrompt = null;
  let appInstalled = false;
  const standaloneQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)')
      : null;

  const isStandalone = () =>
    Boolean(standaloneQuery && standaloneQuery.matches) || window.navigator.standalone === true;

  const syncInstallUI = () => {
    const hide = isStandalone() || appInstalled;
    $$('[data-install-open]').forEach((node) => {
      node.hidden = hide;
    });
  };

  const installGuideHTML = () => {
    const ua = navigator.userAgent || '';
    const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const inApp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|TikTok|Snapchat|Twitter/i.test(ua);
    const shareIcon =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V4"/><path d="m8 8 4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1"/></svg>';
    const dotsIcon =
      '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="12" cy="19" r="1.9"/></svg>';
    const downIcon =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7.5 11 4.5 4.5 4.5-4.5"/><path d="M5 19.5h14"/></svg>';
    const infoIcon =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.6" r=".9" fill="currentColor" stroke="none"/></svg>';
    let title = '';
    let steps = '';

    if (iOS) {
      title = 'خطوات التثبيت على الآيفون والآيباد';
      steps = `
        <li><span class="step-num">١</span><p>افتح الموقع في متصفح <strong>سفاري (Safari)</strong> ثم اضغط زر المشاركة ${shareIcon} في شريط المتصفح.</p></li>
        <li><span class="step-num">٢</span><p>اسحب القائمة واختر <strong>«إضافة إلى الشاشة الرئيسية»</strong>.</p></li>
        <li><span class="step-num">٣</span><p>اضغط <strong>«إضافة»</strong> — ستظهر أيقونة حِبْر مع تطبيقاتك وتفتح كتطبيق مستقل.</p></li>`;
    } else if (android) {
      title = 'خطوات التثبيت على أندرويد';
      steps = `
        <li><span class="step-num">١</span><p>افتح الموقع في متصفح <strong>كروم (Chrome)</strong>.</p></li>
        <li><span class="step-num">٢</span><p>اضغط قائمة المتصفح ${dotsIcon} ثم اختر <strong>«تثبيت التطبيق»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.</p></li>
        <li><span class="step-num">٣</span><p>اضغط <strong>«تثبيت»</strong> — ستظهر أيقونة حِبْر مع تطبيقاتك.</p></li>`;
    } else {
      title = 'خطوات التثبيت على الكمبيوتر';
      steps = `
        <li><span class="step-num">١</span><p>افتح الموقع في <strong>كروم (Chrome)</strong> أو <strong>إيدج (Edge)</strong>.</p></li>
        <li><span class="step-num">٢</span><p>اضغط أيقونة التثبيت ${downIcon} في شريط العنوان، أو قائمة المتصفح ${dotsIcon} ثم <strong>«تثبيت حِبْر»</strong>.</p></li>
        <li><span class="step-num">٣</span><p>ستفتح حِبْر في نافذة مستقلة مثل أي تطبيق — وتعمل بدون إنترنت بعد أول زيارة.</p></li>`;
    }

    const note = inApp
      ? `<div class="install-inapp-note">${infoIcon}<p>يبدو أنك تفتح الرابط من داخل تطبيق. اضغط قائمة التطبيق واختر <strong>«فتح في المتصفح»</strong> أولًا، ثم ثبّت حِبْر من هناك.</p></div>`
      : '';

    return `${note}<h3>${title}</h3><ol class="install-step-list">${steps}</ol>`;
  };

  const openInstallGuide = (trigger) => {
    hideToast();
    const steps = el('installSteps');
    if (steps) steps.innerHTML = installGuideHTML();
    let returnFocus = trigger || document.activeElement;
    if (returnFocus && returnFocus.closest && returnFocus.closest('#menuDrawer')) {
      returnFocus = el('menuToggle');
    }
    openLayer(el('installModal'), returnFocus);
  };

  const requestInstall = (trigger) => {
    if (isStandalone() || appInstalled) return;
    if (deferredInstallPrompt) {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      let promptResult;
      try {
        promptResult = promptEvent.prompt();
      } catch (error) {
        promptResult = Promise.reject(error);
      }
      if (promptResult && typeof promptResult.then === 'function') {
        promptResult.catch(() => {
          if (!appInstalled) openInstallGuide(trigger);
          return undefined;
        });
      }
      const choice = promptEvent.userChoice;
      if (choice && typeof choice.then === 'function') {
        choice
          .then((result) => {
            if (result && result.outcome === 'accepted') {
              showToast('جارٍ تثبيت حِبْر على جهازك…');
            } else {
              showToast('تقدر تثبّت التطبيق في أي وقت من زر «ثبّت التطبيق»');
            }
          })
          .catch(() => undefined);
      }
      return;
    }
    openInstallGuide(trigger);
  };

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    appInstalled = true;
    syncInstallUI();
    if (state.activeLayer && state.activeLayer.el === el('installModal')) closeLayer(true);
    showToast('تم تثبيت حِبْر على جهازك — استمتع بتجربة التطبيق!');
  });

  if (standaloneQuery) {
    if (typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', syncInstallUI);
    } else if (typeof standaloneQuery.addListener === 'function') {
      standaloneQuery.addListener(syncInstallUI);
    }
  }

  const canWarmCache = () => {
    const connection = navigator.connection;
    if (!connection) return true;
    if (connection.saveData) return false;
    return !/(^|-)(slow-)?2g$/.test(connection.effectiveType || '');
  };

  let cacheWarming = false;
  const warmOfflineImages = () => {
    if (cacheWarming || !canWarmCache()) return;
    cacheWarming = true;
    const urls = products
      .map((product) => product.img)
      .filter((src) => typeof src === 'string' && src && !/^data:/i.test(src))
      .map((src) => {
        try {
          return new URL(src, window.location.href).href;
        } catch (error) {
          return '';
        }
      })
      .filter(Boolean);
    if (!urls.length) return;

    const send = () => {
      navigator.serviceWorker.ready
        .then((registration) => {
          const worker = registration.active || navigator.serviceWorker.controller;
          if (worker) worker.postMessage({ type: 'WARM_ASSETS', urls });
        })
        .catch(() => undefined);
    };
    const schedule = window.requestIdleCallback || ((fn) => window.setTimeout(fn, 1800));
    schedule(send, { timeout: 3000 });
  };

  const registerServiceWorker = () => {
    if (!('serviceWorker' in navigator)) return;
    const secure =
      window.location.protocol === 'https:' ||
      ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
    if (!secure) return;
    navigator.serviceWorker
      .register('sw.js', { scope: './' })
      .then(() => warmOfflineImages())
      .catch(() => undefined);
  };

  if (document.readyState === 'complete') registerServiceWorker();
  else window.addEventListener('load', registerServiceWorker, { once: true });

  /* ---------- Newsletter ---------- */
  const copyText = (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).catch(() => copyFallback(text));
    }
    return Promise.resolve(copyFallback(text));
  };

  const copyFallback = (text) => {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
    } catch (error) {
      /* ignore */
    }
    document.body.removeChild(area);
  };

  /* ---------- Header, scroll & reveal ---------- */
  const scrollSpy = () => {
    const probe = window.scrollY + 150;
    const sections = [
      { id: 'top', node: $('.hero') },
      { id: 'shop', node: el('shop') },
      { id: 'drop', node: el('drop') },
      { id: 'story', node: el('story') },
      { id: 'reviews', node: el('reviews') },
    ].filter((section) => section.node);

    let current = 'top';
    sections.forEach((section) => {
      if (section.node.offsetTop <= probe) current = section.id;
    });

    $$('.nav-link').forEach((link) => {
      link.classList.toggle('is-active', link.dataset.nav === current);
    });
  };

  const onScroll = () => {
    el('siteHeader').classList.toggle('is-scrolled', window.scrollY > 8);
    el('toTop').classList.toggle('is-visible', window.scrollY > 640);
    scrollSpy();
  };

  const initReveal = () => {
    const items = $$('.reveal');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced || !('IntersectionObserver' in window)) {
      items.forEach((item) => item.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -6% 0px' }
    );

    items.forEach((item) => observer.observe(item));
  };

  /* ---------- Admin: product & photo manager ---------- */
  let adminId = null;
  let adminBaseImg = '';
  let adminDraftImg = null;
  let adminStatusTimer = null;

  const originalImgOf = (id) => {
    const def = (DATA.products || []).find((item) => item.id === id);
    return def ? def.img : '';
  };

  const setAdminStatus = (message, kind) => {
    const node = el('adminStatus');
    if (!node) return;
    node.textContent = message || '';
    node.classList.toggle('is-ok', kind === 'ok');
    node.classList.toggle('is-error', kind === 'error');
    window.clearTimeout(adminStatusTimer);
    if (message && kind !== 'error') {
      adminStatusTimer = window.setTimeout(() => {
        if (node.textContent === message) {
          node.textContent = '';
          node.classList.remove('is-ok', 'is-error');
        }
      }, 5200);
    }
  };

  const renderAdminList = () => {
    const list = el('adminList');
    if (!list) return;
    list.innerHTML = products
      .map(
        (product) => `<button class="admin-item${product.id === adminId ? ' is-active' : ''}" type="button" data-admin-edit="${esc(product.id)}" aria-pressed="${product.id === adminId}">
          <img src="${esc(product.img)}" width="46" height="58" alt="" loading="lazy" decoding="async">
          <span class="admin-item-text">
            <strong>${esc(product.name)}</strong>
            <small>${money(product.price)} · ${esc(product.cat)}</small>
          </span>
        </button>`
      )
      .join('');
  };

  const setAdminPreview = (src) => {
    const wrap = el('adPreview');
    const img = el('adPreviewImg');
    if (src) {
      img.src = src;
      wrap.classList.remove('is-empty');
    } else {
      img.removeAttribute('src');
      wrap.classList.add('is-empty');
    }
  };

  const syncAdminImageReset = () => {
    const original = adminId ? originalImgOf(adminId) : '';
    const current = adminDraftImg || adminBaseImg;
    el('adImageReset').hidden = !original || current === original;
  };

  const loadAdminForm = (id) => {
    const product = id ? byId(id) : null;
    adminId = product ? product.id : null;
    adminBaseImg = product ? product.img : '';
    adminDraftImg = null;

    const p = product || {
      name: '',
      en: '',
      cat: '',
      price: '',
      oldPrice: null,
      badge: null,
      tone: 'white',
      color: '',
      colorHex: '#e8e1d5',
      rating: 5,
      reviews: 0,
      desc: '',
      features: [],
      tags: [],
    };

    el('adminForm').reset();
    el('adName').value = p.name || '';
    el('adEn').value = p.en || '';
    el('adCat').value = p.cat || '';
    el('adPrice').value = p.price === '' || p.price == null ? '' : p.price;
    el('adOld').value = p.oldPrice || '';
    el('adColor').value = p.color || '';
    el('adColorHex').value = /^#[0-9a-fA-F]{6}$/.test(String(p.colorHex)) ? String(p.colorHex).toLowerCase() : '#e8e1d5';
    el('adTone').value = VALID_TONES.includes(p.tone) ? p.tone : 'white';
    el('adBadgeKind').value = p.badge && VALID_BADGES.includes(p.badge.kind) ? p.badge.kind : 'new';
    el('adBadgeText').value = p.badge ? p.badge.text : '';
    el('adRating').value = p.rating == null ? 5 : p.rating;
    el('adReviews').value = p.reviews == null ? 0 : p.reviews;
    $$('#adTags input[name="adTags"]').forEach((box) => {
      box.checked = Array.isArray(p.tags) && p.tags.includes(box.value);
    });
    el('adDesc').value = p.desc || '';
    el('adFeatures').value = Array.isArray(p.features) ? p.features.join('\n') : '';
    setAdminPreview(product ? product.img : '');
    el('adImageFile').value = '';

    el('adminEditorTitle').textContent = product ? `تعديل: ${product.name}` : 'إضافة منتج جديد';
    el('adminEditorHint').textContent = product ? 'الحفظ يُحدّث المتجر فورًا' : 'املأ البيانات ثم اضغط حفظ المنتج';
    el('adSaveText').textContent = product ? 'حفظ التعديلات' : 'حفظ المنتج الجديد';
    el('adDelete').hidden = !product;
    syncAdminImageReset();
  };

  const selectAdminProduct = (id) => {
    setAdminStatus('');
    loadAdminForm(id);
    renderAdminList();
    const editor = $('.admin-editor');
    if (editor) editor.scrollTop = 0;
  };

  const openAdmin = () => {
    if (state.activeLayer && state.activeLayer.el === el('adminModal')) return;
    const targetId = adminId && byId(adminId) ? adminId : products[0] ? products[0].id : null;
    loadAdminForm(targetId);
    renderAdminList();
    setAdminStatus('');
    openLayer(el('adminModal'), document.activeElement);
  };

  const afterCatalogueChange = () => {
    state.cart = normalizeCart(state.cart);
    writeStorage('hibr-cart-v1', state.cart);
    state.wishlist = normalizeWishlist(state.wishlist);
    writeStorage('hibr-wish-v1', state.wishlist);
    if (state.activeProduct && !byId(state.activeProduct.id)) state.activeProduct = null;

    renderProducts();
    renderFeatured();
    renderCart();
    updateCounts();
    if (el('wishlistModal').classList.contains('is-open')) renderWishlist();
  };

  const collectAdminForm = () => {
    const name = el('adName').value.trim();
    const priceRaw = el('adPrice').value.trim();
    const price = Number(priceRaw);
    const oldRaw = el('adOld').value.trim();
    const oldPrice = oldRaw === '' ? null : Number(oldRaw);
    const badgeText = el('adBadgeText').value.trim();
    const ratingRaw = el('adRating').value.trim();
    const reviewsRaw = el('adReviews').value.trim();

    if (name.length < 2) {
      setAdminStatus('اكتب اسمًا واضحًا للمنتج (حرفان على الأقل).', 'error');
      el('adName').focus();
      return null;
    }
    if (priceRaw === '' || !Number.isFinite(price) || price <= 0) {
      setAdminStatus('أدخل سعرًا صحيحًا بالريال اليمني (أكبر من صفر).', 'error');
      el('adPrice').focus();
      return null;
    }
    if (oldPrice !== null && (!Number.isFinite(oldPrice) || oldPrice < 0)) {
      setAdminStatus('السعر قبل الخصم غير صحيح — اتركه فارغًا أو اكتب رقمًا أكبر من صفر.', 'error');
      el('adOld').focus();
      return null;
    }

    return {
      id: adminId || undefined,
      name,
      en: el('adEn').value.trim(),
      cat: el('adCat').value.trim(),
      price,
      oldPrice,
      badge: badgeText ? { text: badgeText, kind: el('adBadgeKind').value } : null,
      tone: el('adTone').value,
      color: el('adColor').value.trim(),
      colorHex: el('adColorHex').value,
      img: adminDraftImg || adminBaseImg || 'assets/images/products/white.webp',
      rating: ratingRaw === '' ? 5 : Number(ratingRaw),
      reviews: reviewsRaw === '' ? 0 : Number(reviewsRaw),
      desc: el('adDesc').value.trim(),
      features: el('adFeatures')
        .value.split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
      tags: $$('#adTags input[name="adTags"]:checked').map((box) => box.value),
    };
  };

  const saveStorageMessage =
    'تعذّر الحفظ: مساحة التخزين في المتصفح ممتلئة أو غير متاحة. جرّب صورًا أصغر أو صدّر نسخة احتياطية.';

  const saveAdmin = () => {
    const raw = collectAdminForm();
    if (!raw) return;

    const isNew = !adminId;
    let targetId = adminId;
    if (isNew) {
      const base = slugify(raw.en) || 'tee';
      targetId = base;
      let n = 2;
      while (byId(targetId)) targetId = `${base}-${n++}`;
      raw.id = targetId;
    } else {
      raw.id = adminId;
    }

    const list = products.map((item) => clone(item));
    const index = list.findIndex((item) => item.id === targetId);
    if (index >= 0) list[index] = raw;
    else list.unshift(raw);

    const clean = sanitizeCatalogue(list, true);
    if (!saveCatalog(clean)) {
      setAdminStatus(saveStorageMessage, 'error');
      return;
    }

    products = clean;
    const saved = byId(targetId) || products[0];
    adminId = saved ? saved.id : null;
    afterCatalogueChange();
    loadAdminForm(adminId);
    renderAdminList();
    setAdminStatus(isNew ? 'تمت إضافة المنتج إلى المتجر' : 'تم حفظ التعديلات وتحديث المتجر', 'ok');
    showToast(isNew ? `أُضيف «${saved.name}» إلى التشكيلة` : `تم تحديث «${saved.name}»`);
  };

  const deleteAdmin = () => {
    if (!adminId) return;
    const product = byId(adminId);
    if (!product) return;
    if (products.length <= 1) {
      setAdminStatus('لا يمكن حذف آخر منتج في التشكيلة — أضف منتجًا بديلًا أولًا.', 'error');
      return;
    }
    if (!window.confirm(`حذف «${product.name}» من المتجر؟ لا يمكن التراجع عن هذه الخطوة.`)) return;

    const list = products.filter((item) => item.id !== adminId).map((item) => clone(item));
    if (!saveCatalog(list)) {
      setAdminStatus(saveStorageMessage, 'error');
      return;
    }

    products = sanitizeCatalogue(list, true);
    adminId = products[0] ? products[0].id : null;
    afterCatalogueChange();
    loadAdminForm(adminId);
    renderAdminList();
    setAdminStatus(`تم حذف «${product.name}» من المتجر`, 'ok');
    showToast(`تم حذف «${product.name}»`);
  };

  const resetAdmin = () => {
    if (
      !window.confirm(
        'استعادة المنتجات والصور الافتراضية؟ سيتم حذف كل التعديلات المحفوظة في هذا المتصفح.'
      )
    ) {
      return;
    }
    try {
      localStorage.removeItem(CATALOG_KEY);
    } catch (error) {
      /* ignore */
    }
    products = sanitizeCatalogue(DATA.products, true);
    adminId = products[0] ? products[0].id : null;
    afterCatalogueChange();
    loadAdminForm(adminId);
    renderAdminList();
    setAdminStatus('تمت استعادة المنتجات والصور الافتراضية', 'ok');
    showToast('تمت استعادة التشكيلة الافتراضية');
  };

  const exportAdmin = () => {
    const payload = { app: 'HIBR', version: 1, exportedAt: new Date().toISOString(), products };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'hibra-products-backup.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    setAdminStatus('تم تجهيز ملف النسخة الاحتياطية وتنزيله', 'ok');
  };

  const importAdmin = (file) => {
    if (!file) return;
    if (file.size > 14 * 1024 * 1024) {
      setAdminStatus('حجم الملف كبير جدًا (الحد ١٤ ميجابايت).', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(String(reader.result));
      } catch (error) {
        setAdminStatus('الملف ليس نسخة احتياطية صالحة (JSON غير صحيح).', 'error');
        return;
      }
      const incoming = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.products)
          ? parsed.products
          : null;
      if (!incoming) {
        setAdminStatus('لم نعثر على قائمة منتجات داخل الملف.', 'error');
        return;
      }
      const clean = sanitizeCatalogue(incoming, false);
      if (!clean.length) {
        setAdminStatus('الملف لا يحتوي على منتجات صالحة.', 'error');
        return;
      }
      if (!saveCatalog(clean)) {
        setAdminStatus(saveStorageMessage, 'error');
        return;
      }
      products = clean;
      adminId = products[0].id;
      afterCatalogueChange();
      loadAdminForm(adminId);
      renderAdminList();
      setAdminStatus(
        `تم استيراد ${toAr(products.length)} ${
          products.length === 1 ? 'منتج' : products.length <= 10 ? 'منتجات' : 'منتجًا'
        } بنجاح`,
        'ok'
      );
      showToast('تم استيراد النسخة الاحتياطية');
    };
    reader.onerror = () => setAdminStatus('تعذّر قراءة الملف.', 'error');
    reader.readAsText(file);
  };

  const handleAdminImage = (file) => {
    if (!file) return;
    if (!/^image\//i.test(file.type || '')) {
      setAdminStatus('اختر ملف صورة صالح (JPG أو PNG أو WEBP).', 'error');
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      setAdminStatus('حجم الصورة كبير جدًا — الحد ١٢ ميجابايت.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const sourceW = image.naturalWidth || image.width;
        const sourceH = image.naturalHeight || image.height;
        if (!sourceW || !sourceH) {
          setAdminStatus('تعذّر قراءة أبعاد الصورة — جرّب ملفًا آخر.', 'error');
          return;
        }
        const MAX = 900;
        const scale = Math.min(1, MAX / Math.max(sourceW, sourceH));
        const width = Math.max(1, Math.round(sourceW * scale));
        const height = Math.max(1, Math.round(sourceH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#f2ede3';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, width, height);
        let dataUrl;
        try {
          dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        } catch (error) {
          setAdminStatus('تعذّر معالجة الصورة.', 'error');
          return;
        }
        adminDraftImg = dataUrl;
        setAdminPreview(dataUrl);
        syncAdminImageReset();
        setAdminStatus('تم تجهيز الصورة — اضغط حفظ التعديلات لتظهر في المتجر', 'ok');
      };
      image.onerror = () => setAdminStatus('تعذّر فتح الصورة — جرّب ملفًا آخر.', 'error');
      image.src = String(reader.result);
    };
    reader.onerror = () => setAdminStatus('تعذّر قراءة الصورة.', 'error');
    reader.readAsDataURL(file);
  };

  /* ---------- Global event wiring ---------- */
  document.addEventListener('click', (event) => {
    const target = event.target;

    const installTrigger = target.closest('[data-install-open]');
    if (installTrigger) {
      event.preventDefault();
      requestInstall(installTrigger);
      return;
    }

    const adminOpenTrigger = target.closest('[data-admin-open]');
    if (adminOpenTrigger) {
      event.preventDefault();
      openAdmin();
      return;
    }

    const adminEditTrigger = target.closest('[data-admin-edit]');
    if (adminEditTrigger) {
      selectAdminProduct(adminEditTrigger.dataset.adminEdit);
      return;
    }

    const closeTrigger = target.closest('[data-close]');
    if (closeTrigger) {
      closeLayer();
      return;
    }

    const shopLink = target.closest('[data-cart-shop], [data-wish-shop]');
    if (shopLink) {
      goToShop();
      return;
    }

    const viewTrigger = target.closest('[data-view]');
    if (viewTrigger) {
      openQuickView(viewTrigger.dataset.view);
      return;
    }

    const addTrigger = target.closest('[data-add]');
    if (addTrigger) {
      const size = addToCart(addTrigger.dataset.add, DEFAULT_SIZE);
      const product = byId(addTrigger.dataset.add);
      showToast(`أُضيفت «${product.name}» (${size}) إلى السلة`, 'عرض السلة', openCart);
      return;
    }

    const wishTrigger = target.closest('[data-wish]');
    if (wishTrigger) {
      toggleWish(wishTrigger.dataset.wish);
      return;
    }

    const wishAdd = target.closest('[data-wish-add]');
    if (wishAdd) {
      const size = addToCart(wishAdd.dataset.wishAdd, DEFAULT_SIZE);
      closeLayer();
      openCart();
      showToast(`أُضيفت القطعة (${size}) إلى السلة`);
      return;
    }

    const wishRemove = target.closest('[data-wish-remove]');
    if (wishRemove) {
      toggleWish(wishRemove.dataset.wishRemove);
      return;
    }

    const inc = target.closest('[data-cart-inc]');
    if (inc) {
      changeQty(inc.dataset.cartInc, inc.dataset.size, 1);
      return;
    }

    const dec = target.closest('[data-cart-dec]');
    if (dec) {
      changeQty(dec.dataset.cartDec, dec.dataset.size, -1);
      return;
    }

    const remove = target.closest('[data-cart-remove]');
    if (remove) {
      removeLine(remove.dataset.cartRemove, remove.dataset.size);
      return;
    }

    const chip = target.closest('#filterChips [data-filter]');
    if (chip) {
      setFilter(chip.dataset.filter);
      return;
    }

    const dropSize = target.closest('[data-drop-size]');
    if (dropSize) {
      state.dropSize = dropSize.dataset.dropSize;
      $$('#dropSizes .size-chip').forEach((button) => {
        const active = button === dropSize;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      return;
    }

    const qvSize = target.closest('#qvSizes [data-size]');
    if (qvSize) {
      state.quickSize = qvSize.dataset.size;
      $$('#qvSizes .size-chip').forEach((button) => {
        const active = button === qvSize;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      return;
    }

    const filterLink = target.closest('[data-filter-link]');
    if (filterLink) {
      event.preventDefault();
      setFilter(filterLink.dataset.filterLink);
      closeLayer(true);
      window.setTimeout(() => {
        el('shop').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return;
    }

    if (target.closest('#menuDrawer a[href^="#"]')) {
      closeLayer();
    }
  });

  el('scrim').addEventListener('click', () => closeLayer());

  document.addEventListener('keydown', (event) => {
    if (!state.activeLayer) return;
    const layer = state.activeLayer.el;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeLayer();
      return;
    }

    if (event.key !== 'Tab') return;

    const list = focusables(layer);
    if (!list.length) {
      event.preventDefault();
      return;
    }

    const first = list[0];
    const last = list[list.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  el('themeToggle').addEventListener('click', toggleTheme);
  el('cartToggle').addEventListener('click', openCart);
  el('wishToggle').addEventListener('click', openWishlist);
  el('menuToggle').addEventListener('click', () => openLayer(el('menuDrawer'), el('menuToggle')));

  el('searchJump').addEventListener('click', () => {
    el('shop').scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => el('searchInput').focus({ preventScroll: true }), 420);
  });

  el('searchClear').addEventListener('click', () => {
    state.query = '';
    el('searchInput').value = '';
    renderProducts();
    el('searchInput').focus();
  });

  let searchTimer = null;
  el('searchInput').addEventListener('input', (event) => {
    const value = event.target.value;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.query = value.trim();
      renderProducts();
    }, 120);
  });

  el('sortSelect').addEventListener('change', (event) => {
    state.sort = event.target.value;
    renderProducts();
  });

  el('resetFilters').addEventListener('click', resetFilters);

  el('dropAdd').addEventListener('click', () => {
    const product = byId('desert') || products[0];
    if (!product) return;
    const size = addToCart(product.id, state.dropSize);
    openCart();
    showToast(`أُضيف «${product.name}» (${size}) إلى السلة`);
  });

  el('checkoutBtn').addEventListener('click', () => {
    if (computeTotals().count === 0) return;
    el('cartView').hidden = true;
    el('successView').hidden = true;
    el('checkoutView').hidden = false;
    renderCheckoutSummary();
    const body = el('checkoutView').querySelector('.drawer-body');
    if (body) body.scrollTop = 0;
    window.setTimeout(() => el('coName').focus({ preventScroll: true }), 80);
  });

  el('checkoutBack').addEventListener('click', () => {
    el('checkoutView').hidden = true;
    el('successView').hidden = true;
    el('cartView').hidden = false;
    renderCart();
  });

  ['coName', 'coPhone', 'coCity', 'coAddress'].forEach((id) => {
    const input = el(id);
    input.addEventListener('input', () => setFieldError(id, ''));
    input.addEventListener('change', () => setFieldError(id, ''));
  });

  el('checkoutForm').addEventListener('submit', (event) => {
    event.preventDefault();
    if (computeTotals().count === 0) {
      el('checkoutView').hidden = true;
      el('cartView').hidden = false;
      renderCart();
      return;
    }

    const data = validateCheckout();
    if (!data) return;

    const totals = computeTotals();
    const order = `#HBR-${Math.floor(10000 + Math.random() * 90000)}`;

    el('successName').textContent = data.name.split(/\s+/)[0];
    el('successOrder').textContent = order;
    el('successTotal').textContent = money(totals.total);
    el('successCity').textContent = data.city;

    state.cart = [];
    writeStorage('hibr-cart-v1', state.cart);
    renderCart();

    el('cartView').hidden = true;
    el('checkoutView').hidden = true;
    el('successView').hidden = false;
  });

  el('successContinue').addEventListener('click', () => {
    closeLayer();
    window.setTimeout(() => {
      el('shop').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  });

  el('qvAdd').addEventListener('click', () => {
    if (!state.activeProduct) return;
    const product = state.activeProduct;
    const size = addToCart(product.id, state.quickSize);
    closeLayer(true);
    openCart();
    showToast(`أُضيفت «${product.name}» (${size}) إلى السلة`);
  });

  el('qvWish').addEventListener('click', () => {
    if (state.activeProduct) toggleWish(state.activeProduct.id);
  });

  el('toastAction').addEventListener('click', () => {
    const handler = state.toastHandler;
    hideToast();
    if (typeof handler === 'function') handler();
  });

  el('newsForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const email = el('newsEmail').value.trim();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);

    if (!valid) {
      el('newsError').textContent = 'اكتب بريدًا إلكترونيًا صحيحًا، مثل name@example.com';
      el('newsEmail').focus();
      return;
    }

    el('newsError').textContent = '';
    el('newsForm').hidden = true;
    el('newsSuccess').hidden = false;
    showToast('تم اشتراكك في النشرة — كود خصمك جاهز');
  });

  el('copyPromo').addEventListener('click', () => {
    const code = el('copyPromo').dataset.code || 'HIBR10';
    copyText(code).then(() => {
      showToast(`تم نسخ الكود ${code} — استخدمه عند إتمام الطلب`);
    });
  });

  el('toTop').addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  /* ---------- Admin event wiring ---------- */
  el('adminNew').addEventListener('click', () => {
    selectAdminProduct(null);
    window.setTimeout(() => el('adName').focus({ preventScroll: true }), 60);
  });
  el('adminExport').addEventListener('click', exportAdmin);
  el('adminReset').addEventListener('click', resetAdmin);
  el('adminImportFile').addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) importAdmin(file);
  });
  el('adminForm').addEventListener('submit', (event) => {
    event.preventDefault();
    saveAdmin();
  });
  el('adDelete').addEventListener('click', deleteAdmin);
  el('adImageFile').addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) handleAdminImage(file);
  });
  el('adImageReset').addEventListener('click', () => {
    if (!adminId) return;
    const original = originalImgOf(adminId);
    if (!original) return;
    adminDraftImg = original;
    setAdminPreview(original);
    syncAdminImageReset();
    setAdminStatus('سيتم إرجاع الصورة الأصلية عند حفظ التعديلات', 'ok');
  });

  window.addEventListener('scroll', onScroll, { passive: true });

  /* ---------- Boot ---------- */
  renderProducts();
  renderFeatured();
  renderCart();
  updateCounts();
  syncThemeUI();
  syncInstallUI();
  initReveal();
  onScroll();

  const adminRequested = () => {
    const params = new URLSearchParams(window.location.search);
    return window.location.hash === '#admin' || params.get('admin') === '1';
  };
  if (adminRequested()) {
    window.setTimeout(() => openAdmin(), 200);
  }
  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#admin' && !el('adminModal').classList.contains('is-open')) {
      openAdmin();
    }
  });
})();
