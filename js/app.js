// Lensara - Application Logic
import { initialPhotographers, townsList, occasionsList } from './data.js';

// Storage key kept from the earlier build so listings people already saved survive the rebrand.
const STORAGE_KEY = 'lenskonkan_photographers_v1';
const FALLBACK_IMAGE = 'assets/images/hero-wedding.jpg';
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// -------------------------------------------------------------
// STATE
// -------------------------------------------------------------
const state = {
  photographers: [],
  activeView: 'home', // 'home' | 'search' | 'join'
  filters: { location: '', occasion: '', budget: '' },
  currentProfile: null
};

// -------------------------------------------------------------
// HELPERS
// -------------------------------------------------------------
const $ = (id) => document.getElementById(id);

const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const icon = (name, size = 18) =>
  `<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const sameText = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

const formatPrice = (p) => (p.price ? `₹${Number(p.price).toLocaleString('en-IN')}` : '');

function waNumber(p) {
  const digits = p.whatsapp ? String(p.whatsapp).replace(/\D/g, '') : '';
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

function waLink(p, text) {
  const num = waNumber(p);
  return num ? `https://wa.me/${num}?text=${encodeURIComponent(text)}` : '';
}

function fillSelect(select, firstLabel, items) {
  if (!select) return;
  select.innerHTML =
    `<option value="">${esc(firstLabel)}</option>` +
    items.map((i) => `<option value="${esc(i.value)}">${esc(i.label)}</option>`).join('');
}

// -------------------------------------------------------------
// DATA
// -------------------------------------------------------------
function loadRegistered() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    // Only keep photographers registered by people. Sample data always comes fresh from data.js.
    return Array.isArray(list) ? list.filter((p) => p && p.isSample === false) : [];
  } catch (e) {
    console.warn('Could not read saved listings, starting fresh.', e);
    return [];
  }
}

function saveRegistered() {
  try {
    const registered = state.photographers.filter((p) => p.isSample === false);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(registered));
  } catch (e) {
    console.warn('Could not save listing in this browser.', e);
  }
}

function initData() {
  state.photographers = [...loadRegistered(), ...initialPhotographers];
}

// -------------------------------------------------------------
// OVERLAYS (modals, lightbox) with focus handling
// -------------------------------------------------------------
const FOCUSABLE = 'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])';

function openOverlay(el, focusTarget) {
  el._returnFocus = document.activeElement;
  el.classList.add('active');
  el.setAttribute('aria-hidden', 'false');
  document.body.classList.add('no-scroll');
  (focusTarget || el.querySelector('[data-close]') || el).focus({ preventScroll: true });
}

function closeOverlay(el) {
  if (!el.classList.contains('active')) return;
  el.classList.remove('active');
  el.setAttribute('aria-hidden', 'true');
  if (!document.querySelector('.overlay.active')) document.body.classList.remove('no-scroll');
  if (el._returnFocus && document.contains(el._returnFocus)) el._returnFocus.focus({ preventScroll: true });
}

function topOverlay() {
  const open = [...document.querySelectorAll('.overlay.active')];
  return open.length ? open[open.length - 1] : null;
}

function trapFocus(e) {
  if (e.key !== 'Tab') return;
  const overlay = topOverlay();
  if (!overlay) return;
  const items = [...overlay.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
}

// -------------------------------------------------------------
// VIEW SWITCHING
// -------------------------------------------------------------
const VIEWS = {
  home: { id: 'view-homepage', hash: '', titleId: null },
  search: { id: 'view-search', hash: '#photographers', titleId: 'search-title' },
  join: { id: 'view-join', hash: '#join', titleId: 'join-page-title' }
};

function getViewFromHash() {
  const hash = location.hash;
  if (hash === '#photographers') return 'search';
  if (hash === '#join') return 'join';
  return 'home';
}

function setCurrent(link, isCurrent) {
  if (!link) return;
  if (isCurrent) link.setAttribute('aria-current', 'page');
  else link.removeAttribute('aria-current');
}

function switchView(viewName, { fromHistory = false } = {}) {
  const targetView = VIEWS[viewName] ? viewName : 'home';
  state.activeView = targetView;

  Object.entries(VIEWS).forEach(([name, cfg]) => {
    const el = $(cfg.id);
    if (el) el.hidden = name !== targetView;
  });

  const isHome = targetView === 'home';
  const isSearch = targetView === 'search';

  setCurrent($('nav-link-home'), isHome);
  setCurrent($('m-nav-home'), isHome);
  setCurrent($('nav-link-find'), isSearch);
  setCurrent($('m-nav-find'), isSearch);

  if (targetView === 'search') {
    applyFiltersAndRenderSearch();
  } else if (targetView === 'join') {
    updateJoinPreview();
  }

  if (!fromHistory) {
    const targetHash = VIEWS[targetView].hash;
    const url = targetHash ? targetHash : location.pathname + location.search;
    history.pushState({ view: targetView }, '', url);
  }

  closeMobileDrawer();
  window.scrollTo(0, 0);

  if (!fromHistory) {
    const titleId = VIEWS[targetView].titleId;
    if (titleId && $(titleId)) {
      $(titleId).focus({ preventScroll: true });
    }
  }
}

function goToSearch(filters = {}) {
  state.filters = { location: '', occasion: '', budget: '', ...filters };
  updateFilterInputs();
  switchView('search');
}

function closeMobileDrawer() {
  const drawer = $('mobile-menu-drawer');
  const toggle = $('btn-mobile-nav-toggle');
  if (!drawer || drawer.hidden) return;
  drawer.hidden = true;
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-label', 'Open menu');
  toggle.querySelector('use').setAttribute('href', '#i-menu');
}

function toggleMobileDrawer() {
  const drawer = $('mobile-menu-drawer');
  const toggle = $('btn-mobile-nav-toggle');
  const willOpen = drawer.hidden;
  drawer.hidden = !willOpen;
  toggle.setAttribute('aria-expanded', String(willOpen));
  toggle.setAttribute('aria-label', willOpen ? 'Close menu' : 'Open menu');
  toggle.querySelector('use').setAttribute('href', willOpen ? '#i-close' : '#i-menu');
}

// -------------------------------------------------------------
// FILTER CONTROLS
// -------------------------------------------------------------
const townOptions = () => townsList.map((t) => ({ value: t.name, label: `${t.name} (${t.mr})` }));
const categoryOptions = () => occasionsList.map((o) => ({ value: o.name, label: o.name }));

function populateControls() {
  fillSelect($('hero-search-location'), 'All towns', townOptions());
  fillSelect($('hero-search-occasion'), 'All categories', categoryOptions());
  fillSelect($('filter-location'), 'All towns', townOptions());
  fillSelect($('filter-occasion'), 'All categories', categoryOptions());

  fillSelect($('reg-town'), 'Select your town', [...townOptions(), { value: 'Other Konkan Town', label: 'Other Konkan town' }]);

  const eventSelect = $('enquiry-event-type');
  eventSelect.innerHTML =
    occasionsList.map((o) => `<option value="${esc(o.name)}">${esc(o.name)}</option>`).join('') +
    '<option value="Other">Other occasion</option>';

  $('reg-categories').innerHTML = occasionsList
    .map(
      (o, i) => `
      <label class="check" for="reg-cat-${i}">
        <input type="checkbox" id="reg-cat-${i}" name="reg-category" value="${esc(o.name)}">
        <span>${esc(o.name)}</span>
      </label>`
    )
    .join('');

  $('search-town-pills').innerHTML =
    [{ name: '', label: 'All towns' }, ...townsList.map((t) => ({ name: t.name, label: t.name }))]
      .map((t) => `<button type="button" class="pill" data-town="${esc(t.name)}" aria-pressed="false">${esc(t.label)}</button>`)
      .join('');
}

function updateFilterInputs() {
  $('filter-location').value = state.filters.location;
  $('filter-occasion').value = state.filters.occasion;
  $('filter-budget').value = state.filters.budget;

  document.querySelectorAll('#search-town-pills .pill').forEach((pill) => {
    const active = sameText(pill.dataset.town, state.filters.location);
    pill.classList.toggle('active', active);
    pill.setAttribute('aria-pressed', String(active));
  });
}

// -------------------------------------------------------------
// HOMEPAGE RENDERING
// -------------------------------------------------------------
function matchesCategory(p, category) {
  const lists = [...(p.occasions || []), ...(p.specialities || [])];
  return lists.some((x) => sameText(x, category));
}

function renderCategories() {
  const track = $('occasions-grid-container');
  track.innerHTML = occasionsList
    .map((o) => {
      const count = state.photographers.filter((p) => matchesCategory(p, o.name)).length;
      const countLabel = count ? `${count} photographer${count === 1 ? '' : 's'}` : 'Be the first to join';
      return `
        <button type="button" class="cat-card" data-occasion="${esc(o.name)}" aria-label="${esc(o.name)}, ${esc(countLabel)}">
          <img src="${esc(o.image)}" alt="" loading="lazy" decoding="async">
          <span class="cat-body">
            <span class="cat-name">${esc(o.name)}</span>
            <span class="cat-count">${esc(countLabel)}</span>
          </span>
          <span class="cat-arrow" aria-hidden="true">${icon('arrow', 16)}</span>
        </button>`;
    })
    .join('');
  updateScrollButtons();
}

function updateScrollButtons() {
  const track = $('occasions-grid-container');
  const prev = $('cat-prev');
  const next = $('cat-next');
  if (!track || !prev || !next) return;
  prev.disabled = track.scrollLeft <= 2;
  next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
}

function scrollCategories(direction) {
  const track = $('occasions-grid-container');
  track.scrollBy({ left: direction * track.clientWidth * 0.8, behavior: reduceMotion ? 'auto' : 'smooth' });
}

function photographerCardHtml(p) {
  const specs = (p.specialities || []).slice(0, 3);
  const price = formatPrice(p);
  const quickLink = waLink(p, `Hello ${p.name}! I found you on Lensara and would like to ask about availability for an event in ${p.town}.`);
  const enquire = quickLink
    ? `<a class="btn btn-ghost btn-sm" href="${esc(quickLink)}" target="_blank" rel="noopener" aria-label="Enquire with ${esc(p.name)} on WhatsApp">Enquire</a>`
    : `<button type="button" class="btn btn-ghost btn-sm" data-open-profile aria-label="Contact ${esc(p.name)}">Contact</button>`;

  return `
    <article class="p-card" data-id="${esc(p.id)}">
      <div class="p-media" data-open-profile>
        <img src="${esc(p.coverImage || FALLBACK_IMAGE)}" alt="Portfolio cover for ${esc(p.name)}" loading="lazy" decoding="async">
        ${p.isSample ? '<span class="tag">Sample</span>' : ''}
      </div>
      <div class="p-body">
        <h3 class="p-name">${esc(p.name)}</h3>
        <p class="p-loc">${icon('pin', 16)}${esc(p.town)}, ${esc(p.district || 'Sindhudurg')}</p>
        ${specs.length ? `<ul class="chips">${specs.map((s) => `<li class="chip">${esc(s)}</li>`).join('')}</ul>` : ''}
        <div class="p-foot">
          <p class="p-price">${price ? `<span class="label">Starting at</span><strong>${esc(price)}</strong>` : '<span class="label">Price on enquiry</span>'}</p>
          <div class="p-actions">
            ${enquire}
            <button type="button" class="btn btn-dark btn-sm" data-open-profile>View portfolio</button>
          </div>
        </div>
      </div>
    </article>`;
}

function renderFeatured() {
  $('home-photographers-container').innerHTML = state.photographers.slice(0, 3).map(photographerCardHtml).join('');
}

// -------------------------------------------------------------
// DIRECTORY VIEW
// -------------------------------------------------------------
function matchesFilters(p, { location, occasion, budget }) {
  if (location) {
    const inTown = sameText(p.town, location);
    const inAreas = p.serviceAreas && p.serviceAreas.toLowerCase().includes(location.toLowerCase());
    if (!inTown && !inAreas) return false;
  }
  if (occasion && !matchesCategory(p, occasion)) return false;
  if (budget) {
    if (!p.price) return false;
    if (budget === 'under10k' && p.price >= 10000) return false;
    if (budget === '10k-20k' && (p.price < 10000 || p.price > 20000)) return false;
    if (budget === 'above20k' && p.price <= 20000) return false;
  }
  return true;
}

function applyFiltersAndRenderSearch() {
  const grid = $('search-results-grid');
  const empty = $('search-empty-state');
  const count = $('results-count-text');
  const { location, occasion } = state.filters;
  const results = state.photographers.filter((p) => matchesFilters(p, state.filters));

  if (!results.length) {
    grid.innerHTML = '';
    empty.hidden = false;
    count.textContent = '0 photographers found';
    return;
  }

  empty.hidden = true;
  grid.innerHTML = results.map(photographerCardHtml).join('');
  const forCat = occasion ? ` for ${occasion}` : '';
  const inPlace = location ? ` in ${location}` : '';
  count.textContent = `Showing ${results.length} photographer${results.length === 1 ? '' : 's'}${forCat}${inPlace}`;
}

// -------------------------------------------------------------
// PROFILE MODAL
// -------------------------------------------------------------
function openProfileModal(id) {
  const p = state.photographers.find((item) => item.id === id);
  if (!p) return;
  state.currentProfile = p;

  const banner = $('modal-banner-img');
  banner.src = p.coverImage || FALLBACK_IMAGE;
  banner.alt = `${p.name} portfolio cover`;
  banner.closest('.modal-banner').classList.remove('img-missing');

  $('modal-studio-name').textContent = p.name;

  const specs = p.specialities && p.specialities.length ? p.specialities : [];
  $('modal-meta-chips').innerHTML =
    `<span class="chip chip-loc">${icon('pin', 14)}${esc(p.town)}, ${esc(p.district || 'Sindhudurg')}</span>` +
    specs.map((s) => `<span class="chip">${esc(s)}</span>`).join('') +
    (p.isSample ? '<span class="chip chip-sample">Sample profile</span>' : '');

  const price = formatPrice(p);
  $('modal-price-block').hidden = !price;
  $('modal-price-value').textContent = price;

  $('modal-about-text').textContent = p.about || `${p.name} is a photography studio based in ${p.town}.`;
  $('modal-service-areas').textContent = p.serviceAreas || `${p.town}, Sindhudurg`;

  const photos = p.portfolio && p.portfolio.length ? p.portfolio : [p.coverImage || FALLBACK_IMAGE];
  $('modal-gallery-grid').innerHTML = photos
    .map(
      (src, i) => `
      <button type="button" class="gallery-item" data-src="${esc(src)}" aria-label="Enlarge portfolio photo ${i + 1} of ${photos.length}">
        <img src="${esc(src)}" alt="" loading="lazy" decoding="async">
      </button>`
    )
    .join('');

  const services = p.services && p.services.length ? p.services : [];
  $('modal-services-list').innerHTML = services.map((s) => `<li>${icon('check', 16)}<span>${esc(s)}</span></li>`).join('');
  $('modal-services-list').closest('section').hidden = !services.length;

  const packagesSection = $('modal-packages-section');
  if (p.packages && p.packages.length) {
    packagesSection.hidden = false;
    $('modal-packages-grid').innerHTML = p.packages
      .map(
        (pkg) => `
        <div class="package">
          <p class="package-name">${esc(pkg.name)}</p>
          <p class="package-price">${esc(pkg.price)}</p>
          <p class="package-desc">${esc(pkg.desc)}</p>
        </div>`
      )
      .join('');
  } else {
    packagesSection.hidden = true;
  }

  const waBtn = $('btn-modal-whatsapp');
  const link = waLink(p, `Hello ${p.name}! I found you on Lensara and would like to ask about photography for an event in ${p.town}.`);
  waBtn.hidden = !link;
  if (link) waBtn.href = link;

  const phoneBtn = $('btn-modal-phone');
  phoneBtn.hidden = !p.phone;
  if (p.phone) {
    phoneBtn.href = `tel:${String(p.phone).replace(/\s+/g, '')}`;
    $('modal-phone-text').textContent = `Call ${p.phone}`;
  }

  $('enquiry-form').reset();
  $('profile-modal').querySelector('.modal').scrollTop = 0;
  openOverlay($('profile-modal'));
}

function closeProfileModal() {
  closeOverlay($('profile-modal'));
  state.currentProfile = null;
}

// -------------------------------------------------------------
// LIGHTBOX
// -------------------------------------------------------------
function openLightbox(src) {
  const img = $('lightbox-img');
  img.src = src;
  img.alt = state.currentProfile ? `${state.currentProfile.name} portfolio photo, enlarged` : 'Enlarged portfolio photo';
  openOverlay($('lightbox-overlay'));
}

// -------------------------------------------------------------
// JOIN & REGISTRATION
// -------------------------------------------------------------
function getFormDataAsPhotographer() {
  const name = $('reg-name')?.value.trim() || 'Your Studio Name';
  const townVal = $('reg-town')?.value.trim();
  const town = townVal ? (townVal === 'Other Konkan Town' ? 'Konkan' : townVal) : 'Malvan';
  const categories = [...document.querySelectorAll('input[name="reg-category"]:checked')].map((c) => c.value);
  const specialities = categories.length ? categories : ['Wedding', 'Pre-Wedding'];
  const servicesInput = $('reg-services')?.value.trim();
  const services = servicesInput ? servicesInput.split(',').map((s) => s.trim()).filter(Boolean) : specialities;
  const phone = $('reg-phone')?.value.trim();
  const whatsappDigits = $('reg-whatsapp')?.value.replace(/\D/g, '') || '';
  const priceInput = $('reg-price')?.value.trim() || '';
  const priceDigits = priceInput.replace(/\D/g, '');
  const price = priceDigits ? parseInt(priceDigits, 10) : null;
  const cover = $('reg-image-select')?.value || 'assets/images/sample-bride.jpg';

  return {
    id: 'preview',
    name,
    town,
    district: 'Sindhudurg',
    specialities,
    occasions: specialities,
    price,
    coverImage: cover,
    phone,
    whatsapp: whatsappDigits.length === 10 ? `91${whatsappDigits}` : whatsappDigits,
    services,
    isSample: false
  };
}

function updateJoinPreview() {
  const container = $('join-preview');
  if (!container) return;
  const p = getFormDataAsPhotographer();
  container.innerHTML = photographerCardHtml(p);
}

function handleRegistrationSubmit(e) {
  e.preventDefault();

  const name = $('reg-name').value.trim();
  const town = $('reg-town').value.trim();
  const categories = [...document.querySelectorAll('input[name="reg-category"]:checked')].map((c) => c.value);
  const servicesInput = $('reg-services').value.trim();
  const phone = $('reg-phone').value.trim();
  const whatsappDigits = $('reg-whatsapp').value.replace(/\D/g, '');
  const priceInput = $('reg-price').value.trim();
  const cover = $('reg-image-select').value;

  const catError = $('reg-categories-error');
  catError.hidden = categories.length > 0;
  if (!categories.length) {
    document.querySelector('input[name="reg-category"]').focus();
    return;
  }

  const priceDigits = priceInput.replace(/\D/g, '');
  const price = priceDigits ? parseInt(priceDigits, 10) : null;
  const services = servicesInput ? servicesInput.split(',').map((s) => s.trim()).filter(Boolean) : categories;

  const entry = {
    id: `reg_${Date.now()}`,
    name,
    town,
    district: 'Sindhudurg',
    specialities: categories,
    occasions: categories,
    price,
    coverImage: cover,
    portfolio: [cover],
    about: `${name} is a photography studio based in ${town}.`,
    serviceAreas: `${town}, Sindhudurg`,
    phone,
    whatsapp: whatsappDigits.length === 10 ? `91${whatsappDigits}` : whatsappDigits,
    services,
    packages: [],
    isSample: false
  };

  state.photographers.unshift(entry);
  saveRegistered();
  renderCategories();
  renderFeatured();

  showToast(`${name} was saved in this browser. It will appear publicly once Lensara has a live backend.`);
  goToSearch({ location: town === 'Other Konkan Town' ? '' : town });
}

// -------------------------------------------------------------
// ENQUIRY
// -------------------------------------------------------------
function handleEnquirySubmit(e) {
  e.preventDefault();
  const p = state.currentProfile;
  if (!p) return;

  const name = $('enquiry-name').value.trim();
  const eventType = $('enquiry-event-type').value;
  const date = $('enquiry-date').value;
  const location = $('enquiry-location').value.trim();
  const budget = $('enquiry-budget').value.trim();
  const message = $('enquiry-message').value.trim();

  const lines = [`Hello ${p.name}! My name is ${name}. I'd like to ask about photography for a ${eventType} event.`];
  if (date) lines.push(`Date: ${date}`);
  if (location) lines.push(`Location: ${location}`);
  if (budget) lines.push(`Approximate budget: ${budget}`);
  if (message) lines.push(`Details: ${message}`);
  lines.push('(Sent via Lensara)');

  const link = waLink(p, lines.join('\n'));
  if (!link) {
    showToast('This photographer has not added a WhatsApp number yet. Try calling instead.');
    return;
  }
  showToast('Opening WhatsApp with your message…');
  window.open(link, '_blank', 'noopener');
}

// -------------------------------------------------------------
// TOAST
// -------------------------------------------------------------
let toastTimer;
function showToast(text) {
  $('toast-text').textContent = text;
  const toast = $('toast-msg');
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 5000);
}

// -------------------------------------------------------------
// EVENTS
// -------------------------------------------------------------
function onNavClick(view) {
  return (e) => {
    e.preventDefault();
    if (view === 'home') switchView('home');
    else goToSearch();
  };
}

function setupEventListeners() {
  // Navigation (header, drawer, footer, brand)
  ['nav-brand-logo', 'nav-link-home', 'm-nav-home', 'footer-brand-logo', 'footer-link-home'].forEach((id) =>
    $(id).addEventListener('click', onNavClick('home'))
  );
  ['nav-link-find', 'm-nav-find', 'footer-link-find'].forEach((id) => $(id).addEventListener('click', onNavClick('search')));

  ['nav-btn-list-business', 'm-btn-list-business', 'btn-banner-list-business', 'footer-link-join', 'btn-empty-join'].forEach((id) => {
    const el = $(id);
    if (el) el.addEventListener('click', () => switchView('join'));
  });

  $('btn-mobile-nav-toggle').addEventListener('click', toggleMobileDrawer);
  window.addEventListener('resize', () => {
    if (window.innerWidth > 860) closeMobileDrawer();
    updateScrollButtons();
  });

  // Header gets a hairline once the page scrolls
  const header = $('site-header');
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Hero + home finder
  $('btn-hero-find').addEventListener('click', () => goToSearch());
  $('home-finder').addEventListener('submit', (e) => {
    e.preventDefault();
    goToSearch({ location: $('hero-search-location').value, occasion: $('hero-search-occasion').value });
  });
  $('btn-see-all-photographers').addEventListener('click', () => goToSearch());

  // Category gallery
  $('occasions-grid-container').addEventListener('click', (e) => {
    const card = e.target.closest('.cat-card');
    if (card) goToSearch({ occasion: card.dataset.occasion });
  });
  $('occasions-grid-container').addEventListener('scroll', updateScrollButtons, { passive: true });
  $('cat-prev').addEventListener('click', () => scrollCategories(-1));
  $('cat-next').addEventListener('click', () => scrollCategories(1));

  // Photographer cards (home + directory)
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-open-profile]');
    if (!trigger) return;
    const card = trigger.closest('.p-card');
    if (card) openProfileModal(card.dataset.id);
  });

  // Directory filters
  $('btn-back-to-home').addEventListener('click', () => switchView('home'));
  $('btn-join-back').addEventListener('click', () => switchView('home'));
  $('filter-location').addEventListener('change', (e) => { state.filters.location = e.target.value; updateFilterInputs(); applyFiltersAndRenderSearch(); });
  $('filter-occasion').addEventListener('change', (e) => { state.filters.occasion = e.target.value; applyFiltersAndRenderSearch(); });
  $('filter-budget').addEventListener('change', (e) => { state.filters.budget = e.target.value; applyFiltersAndRenderSearch(); });
  $('search-town-pills').addEventListener('click', (e) => {
    const pill = e.target.closest('.pill');
    if (!pill) return;
    state.filters.location = pill.dataset.town || '';
    updateFilterInputs();
    applyFiltersAndRenderSearch();
  });
  const clearAll = () => {
    state.filters = { location: '', occasion: '', budget: '' };
    updateFilterInputs();
    applyFiltersAndRenderSearch();
  };
  $('btn-reset-filters').addEventListener('click', clearAll);
  $('btn-empty-clear-filters').addEventListener('click', clearAll);

  // Overlays
  $('btn-close-profile-modal').addEventListener('click', closeProfileModal);
  $('btn-close-lightbox').addEventListener('click', () => closeOverlay($('lightbox-overlay')));
  $('profile-modal').addEventListener('click', (e) => { if (e.target === $('profile-modal')) closeProfileModal(); });
  $('lightbox-overlay').addEventListener('click', (e) => { if (e.target === $('lightbox-overlay')) closeOverlay($('lightbox-overlay')); });
  $('modal-gallery-grid').addEventListener('click', (e) => {
    const item = e.target.closest('.gallery-item');
    if (item) openLightbox(item.dataset.src);
  });

  $('register-photographer-form').addEventListener('submit', handleRegistrationSubmit);
  $('register-photographer-form').addEventListener('input', updateJoinPreview);
  $('register-photographer-form').addEventListener('change', (e) => {
    if (e.target.name === 'reg-category') $('reg-categories-error').hidden = true;
    updateJoinPreview();
  });
  $('enquiry-form').addEventListener('submit', handleEnquirySubmit);

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const top = topOverlay();
      if (top) {
        if (top.id === 'profile-modal') closeProfileModal();
        else closeOverlay(top);
      } else {
        closeMobileDrawer();
      }
    }
    trapFocus(e);
  });

  // Browser back/forward between views
  window.addEventListener('popstate', () => {
    const view = getViewFromHash();
    if (view !== state.activeView) switchView(view, { fromHistory: true });
  });

  // A broken image should never show a broken-image icon
  document.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (img instanceof HTMLImageElement) {
        img.style.visibility = 'hidden';
        img.parentElement && img.parentElement.classList.add('img-missing');
      }
    },
    true
  );
}

// -------------------------------------------------------------
// START
// -------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
  initData();
  populateControls();
  renderCategories();
  renderFeatured();
  updateJoinPreview();
  setupEventListeners();

  const initialView = getViewFromHash();
  if (initialView !== 'home') switchView(initialView, { fromHistory: true });
});