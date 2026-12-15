(function () {
  'use strict';

  var STORAGE_KEY = 'melodihuset-consent-v2';
  var COOKIE_NAME = STORAGE_KEY;
  var CONSENT_VERSION = 2;
  var GA4_ID = 'G-0VWT7KB46J';
  var state = { version: CONSENT_VERSION, necessary: true, statistics: false, media: false, updatedAt: null };
  var savedExists = false;
  var bannerEl = null;
  var lastTrigger = null;
  var openedFromTrigger = false;
  var analyticsLoaded = false;

  var BANNER_HTML =
    '<div class="cc-banner__head">' +
      '<img class="cc-banner__logo" src="/assets/images/1783540313550_original_logo.png" alt="" width="46" height="46">' +
      '<div>' +
        '<p class="cc-banner__eyebrow">Melodihuset AS</p>' +
        '<h2 class="cc-banner__title" id="cc-title">Cookies og personvern</h2>' +
      '</div>' +
    '</div>' +
    '<div data-cc-view="main">' +
      '<p class="cc-banner__text">Vi bruker nødvendig lagring for at siden skal virke og huske valget ditt. Hvis du samtykker, bruker vi Google Analytics for å se hvordan siden brukes, og laster inn videoer fra YouTube. Du bestemmer selv hva du vil tillate.</p>' +
      '<p class="cc-banner__small">Du kan endre valget når som helst.</p>' +
      '<div class="cc-banner__actions">' +
        '<button type="button" class="cc-btn cc-btn--accept" data-cc-accept>Godta alle</button>' +
        '<button type="button" class="cc-btn cc-btn--reject" data-cc-reject>Kun nødvendige</button>' +
      '</div>' +
      '<div class="cc-banner__links">' +
        '<button type="button" class="cc-link-button" data-cc-customize>Tilpass valg</button>' +
        '<a class="cc-policy-link" href="/personvern/">Personvern og cookies</a>' +
      '</div>' +
    '</div>' +
    '<div data-cc-view="settings" hidden>' +
      '<p class="cc-banner__text">Velg hva du vil tillate. Nødvendig lagring kan ikke slås av.</p>' +
      '<div class="cc-category">' +
        '<div class="cc-category__info"><strong>Nødvendige</strong><span>Lagrer samtykkevalget ditt og nødvendig funksjonalitet. Kan ikke slås av.</span></div>' +
        '<span class="cc-always">Alltid på</span>' +
      '</div>' +
      '<label class="cc-category">' +
        '<span class="cc-category__info"><strong>Statistikk</strong><span>Google Analytics 4 hjelper oss å forstå hvordan siden brukes. Lastes bare hvis du samtykker.</span></span>' +
        '<input type="checkbox" class="cc-switch" data-cc-statistics aria-label="Tillat statistikk (Google Analytics 4)">' +
      '</label>' +
      '<label class="cc-category">' +
        '<span class="cc-category__info"><strong>Innhold og video</strong><span>Laster videoer fra YouTube (Google) og lagrer valget. Videoene lastes ikke før du samtykker.</span></span>' +
        '<input type="checkbox" class="cc-switch" data-cc-media aria-label="Tillat innhold og video fra YouTube">' +
      '</label>' +
      '<p class="cc-banner__small">Du kan trekke tilbake samtykket ved å åpne Cookieinnstillinger nederst på siden.</p>' +
      '<div class="cc-banner__actions">' +
        '<button type="button" class="cc-btn cc-btn--accept" data-cc-save>Lagre valg</button>' +
        '<button type="button" class="cc-btn cc-btn--reject" data-cc-cancel>Avbryt</button>' +
      '</div>' +
    '</div>';

  function cookieDomain() {
    var host = String(window.location.hostname || '').toLowerCase();
    if (host === 'melodihuset.no' || host.endsWith('.melodihuset.no')) return '.melodihuset.no';
    return '';
  }

  function readCookie(name) {
    var escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var match = document.cookie.match(new RegExp('(?:^|; )' + escaped + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function writeCookie(name, value) {
    var domain = cookieDomain();
    var parts = [
      name + '=' + encodeURIComponent(value),
      'Path=/',
      'Max-Age=' + 60 * 60 * 24 * 365,
      'SameSite=Lax'
    ];
    if (domain) parts.push('Domain=' + domain);
    if (window.location.protocol === 'https:') parts.push('Secure');
    document.cookie = parts.join('; ');
  }

  function readConsent() {
    var raw = null;
    // Den delte samtykkekapselen vinner når begge finnes: den er felles for
    // melodihuset.no og www.melodihuset.no, mens localStorage bare gjelder én
    // vert. Eldre localStorage uten kapsel virker fortsatt som reserve.
    try {
      raw = readCookie(COOKIE_NAME);
    } catch (error) {
      raw = null;
    }
    if (!raw) {
      try {
        raw = window.localStorage.getItem(STORAGE_KEY);
      } catch (error) {
        raw = null;
      }
    }
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.version !== CONSENT_VERSION) return null;
      return {
        version: CONSENT_VERSION,
        necessary: true,
        statistics: parsed.statistics === true,
        media: parsed.media === true,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null
      };
    } catch (error) {
      return null;
    }
  }

  function persist() {
    var serialized = JSON.stringify(state);
    try {
      window.localStorage.setItem(STORAGE_KEY, serialized);
      window.localStorage.removeItem('gdpr-accepted');
      window.localStorage.removeItem('melodihuset-consent-v1');
    } catch (error) {
      /* Nettleseren kan nekte lagring; valget gjelder da for denne visningen. */
    }
    try {
      writeCookie(COOKIE_NAME, serialized);
    } catch (error) {
      /* En nødvendig samtykkekapsel er et pluss, ikke et krav for å huske valget lokalt. */
    }
  }

  function save(statistics, media) {
    state = {
      version: CONSENT_VERSION,
      necessary: true,
      statistics: statistics === true,
      media: media === true,
      updatedAt: new Date().toISOString()
    };
    savedExists = true;
    persist();
    applyAnalytics();
    applyMedia();
  }

  function ensureBanner() {
    if (bannerEl && document.body.contains(bannerEl)) return bannerEl;
    bannerEl = document.createElement('div');
    bannerEl.className = 'cc-banner';
    bannerEl.id = 'melodihuset-consent';
    bannerEl.setAttribute('role', 'dialog');
    bannerEl.setAttribute('aria-modal', 'false');
    bannerEl.setAttribute('aria-labelledby', 'cc-title');
    bannerEl.setAttribute('tabindex', '-1');
    bannerEl.hidden = true;
    bannerEl.innerHTML = BANNER_HTML;
    document.body.appendChild(bannerEl);
    return bannerEl;
  }

  function showView(view) {
    var banner = ensureBanner();
    var main = banner.querySelector('[data-cc-view="main"]');
    var settings = banner.querySelector('[data-cc-view="settings"]');
    var statisticsCheckbox = banner.querySelector('[data-cc-statistics]');
    var mediaCheckbox = banner.querySelector('[data-cc-media]');
    if (main && settings) {
      main.hidden = view !== 'main';
      settings.hidden = view !== 'settings';
    }
    if (statisticsCheckbox) statisticsCheckbox.checked = state.statistics === true;
    if (mediaCheckbox) mediaCheckbox.checked = state.media === true;
    banner.hidden = false;
  }

  function hideBanner(returnFocus) {
    if (!bannerEl) return;
    bannerEl.hidden = true;
    if (returnFocus && openedFromTrigger && lastTrigger && document.contains(lastTrigger)) {
      try {
        lastTrigger.focus();
      } catch (error) {
        /* fokus er kosmetisk */
      }
    }
    openedFromTrigger = false;
    lastTrigger = null;
  }

  function placeholderMarkup() {
    return (
      '<div class="cc-video-placeholder">' +
        '<p>Videoen fra YouTube er ikke lastet fordi du ikke har samtykket til innhold fra YouTube.</p>' +
        '<button type="button" class="cc-video-button" data-allow-video>Godta og last inn video</button>' +
      '</div>'
    );
  }

  function renderPlaceholder(el) {
    el.classList.add('video-consent');
    el.innerHTML = placeholderMarkup();
  }

  function loadVideo(el) {
    var id = String(el.getAttribute('data-video-id') || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!id) return;
    el.classList.add('video-consent');
    var iframe = document.createElement('iframe');
    iframe.src = 'https://www.youtube-nocookie.com/embed/' + id + '?rel=0';
    iframe.title = el.getAttribute('data-video-title') || 'YouTube-video';
    iframe.loading = 'lazy';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    iframe.setAttribute('frameborder', '0');
    el.textContent = '';
    el.appendChild(iframe);
  }

  function applyMedia() {
    var slots = document.querySelectorAll('[data-video-id]');
    for (var i = 0; i < slots.length; i += 1) {
      var el = slots[i];
      if (state.media) {
        if (!el.querySelector('iframe')) loadVideo(el);
      } else if (!el.querySelector('.cc-video-placeholder')) {
        renderPlaceholder(el);
      }
    }
  }

  function deleteAnalyticsCookies() {
    try {
      var cookies = document.cookie ? document.cookie.split(';') : [];
      var host = window.location.hostname;
      var root = host.replace(/^www\./, '');
      var domains = ['', host, root, '.' + root];
      for (var i = 0; i < cookies.length; i += 1) {
        var name = cookies[i].split('=')[0].trim();
        if (!name || !/^_(ga|gid)/.test(name)) continue;
        for (var j = 0; j < domains.length; j += 1) {
          var cookie = name + '=; Max-Age=0; path=/';
          if (domains[j]) cookie += '; domain=' + domains[j];
          document.cookie = cookie;
        }
      }
    } catch (error) {
      /* rydding er best effort */
    }
  }

  function applyAnalytics() {
    if (!GA4_ID) return;
    if (state.statistics) {
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
      if (!analyticsLoaded) {
        analyticsLoaded = true;
        window.gtag('consent', 'default', {
          ad_storage: 'denied',
          ad_user_data: 'denied',
          ad_personalization: 'denied',
          analytics_storage: 'denied'
        });
        window.gtag('consent', 'update', { analytics_storage: 'granted' });
        window.gtag('js', new Date());
        window.gtag('config', GA4_ID);
        var script = document.createElement('script');
        script.async = true;
        script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(GA4_ID);
        document.head.appendChild(script);
      } else {
        window['ga-disable-' + GA4_ID] = false;
        window.gtag('consent', 'update', { analytics_storage: 'granted' });
        window.gtag('config', GA4_ID);
      }
    } else if (analyticsLoaded) {
      window['ga-disable-' + GA4_ID] = true;
      if (typeof window.gtag === 'function') {
        window.gtag('consent', 'update', { analytics_storage: 'denied' });
      }
      deleteAnalyticsCookies();
    }
  }

  function openFromTrigger(trigger) {
    lastTrigger = trigger;
    openedFromTrigger = true;
    showView('settings');
    if (bannerEl) {
      try {
        bannerEl.focus({ preventScroll: true });
      } catch (error) {
        bannerEl.focus();
      }
    }
  }

  document.addEventListener('click', function (event) {
    var target = event.target && event.target.closest
      ? event.target.closest('[data-cc-accept],[data-cc-reject],[data-cc-customize],[data-cc-save],[data-cc-cancel],[data-cookie-settings],[data-allow-video]')
      : null;
    if (!target) return;

    if (target.hasAttribute('data-cc-accept')) {
      save(true, true);
      hideBanner(true);
      return;
    }
    if (target.hasAttribute('data-cc-reject')) {
      save(false, false);
      hideBanner(true);
      return;
    }
    if (target.hasAttribute('data-cc-customize')) {
      showView('settings');
      var banner = ensureBanner();
      try {
        banner.focus({ preventScroll: true });
      } catch (error) {
        banner.focus();
      }
      return;
    }
    if (target.hasAttribute('data-cc-save')) {
      var statisticsCheckbox = bannerEl ? bannerEl.querySelector('[data-cc-statistics]') : null;
      var mediaCheckbox = bannerEl ? bannerEl.querySelector('[data-cc-media]') : null;
      save(Boolean(statisticsCheckbox && statisticsCheckbox.checked), Boolean(mediaCheckbox && mediaCheckbox.checked));
      hideBanner(true);
      return;
    }
    if (target.hasAttribute('data-cc-cancel')) {
      if (savedExists) {
        hideBanner(true);
      } else {
        showView('main');
      }
      return;
    }
    if (target.hasAttribute('data-cookie-settings')) {
      openFromTrigger(target);
      return;
    }
    if (target.hasAttribute('data-allow-video')) {
      save(state.statistics, true);
      hideBanner(false);
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape' || !bannerEl || bannerEl.hidden) return;
    if (savedExists) hideBanner(true);
  });

  function init() {
    var saved = readConsent();
    if (saved) {
      state = saved;
      savedExists = true;
      applyAnalytics();
      applyMedia();
      return;
    }
    state = { version: CONSENT_VERSION, necessary: true, statistics: false, media: false, updatedAt: null };
    showView('main');
    applyMedia();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
