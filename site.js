/* ==========================================================================
   外卖呢 · Takeout Odyssey — Flagship Site Controller
   5-Lang I18n · 4 Circadian Moods · Opt-In Cozy Radio + SFX · Receipt Atelier
   Planned-Channel Popovers · Screenshot Lightbox · Invite Code Validator
   ========================================================================== */
(function () {
  "use strict";

  const STORAGE_LANG = "takeout_odyssey_lang_v2";
  const STORAGE_MOOD = "takeout_odyssey_mood_v2";
  const STORAGE_SFX  = "takeout_odyssey_sfx_v2";

  const I18N = window.TAKEOUT_I18N || { LANG_META: {}, DICT: {} };
  const SUPPORTED_LANGS = ["zh-Hans", "en", "ko", "ja", "zh-Hant"];
  const MOODS = ["dawn", "noon", "dusk", "midnight"];
  const MOOD_AUDIO = {
    dawn: "bgm-dawn-cafe.mp3",
    noon: "bgm-noon-street.mp3",
    dusk: "bgm-dusk-radio.mp3",
    midnight: "bgm-midnight-rain.mp3"
  };
  const KITCHEN_IMAGES = {
    m01: "m01-curry.webp",
    m04: "m04-noodles.webp",
    m05: "m05-dimsum.webp",
    m06: "m06-chicken.webp",
    m09: "m09-patisserie.webp",
    m10: "m10-congee.webp",
    m32: "m32-kingcrab.webp",
    m46: "m46-jewelcake.webp"
  };
  const WORTHII_URL_CN = "https://apps.apple.com/cn/app/apple-store/id6759552701?pt=128446670&ct=worthii_cn_site_xpromo&mt=8";
  const WORTHII_URL_GLOBAL = "https://apps.apple.com/app/apple-store/id6758259130?pt=128446670&ct=worthii_us_site_xpromo&mt=8";
  const PRESS_KITCHEN_IDS = ["m01", "m05", "m32", "m46"];
  const DOUYIN_ID = "990588775";
  const PRESS_EMAIL = "moyuziya@163.com";

  let currentLang = "en";
  let currentMood = "noon";
  let currentFilter = "all";
  let currentPaper = "foil";
  let currentReceiptIdx = 0;
  let currentSealIdx = 0;
  const SEAL_COLORS = ["crimson", "gold", "emerald"];

  // Audio state (STRICTLY MUTED ON LOAD per LAUNCH-SITE-AUDIO-01)
  let radioPlaying = false;
  let sfxEnabled = true;
  let radioVolume = 0.36;
  let bgmAudio = null;
  let fadeTimer = null;

  // Lightbox state
  let lightboxIdx = 0;
  let lastLightboxTrigger = null;

  // Invite state
  let parsedInviteCode = "";

  function assetBase() {
    if (window.__TAKEOUT_BASE__) return window.__TAKEOUT_BASE__;
    return (document.body && document.body.getAttribute("data-asset-base")) || "./";
  }

  function t() {
    return I18N.DICT[currentLang] || I18N.DICT["en"];
  }

  function meta() {
    return I18N.LANG_META[currentLang] || I18N.LANG_META["en"];
  }

  function normalizeLang(raw) {
    if (!raw) return null;
    const s = String(raw).trim().toLowerCase().replace(/_/g, "-");
    if (!s) return null;
    if (s === "hant" || s === "tw" || s === "hk" || s === "mo") return "zh-Hant";
    if (s === "hans" || s === "cn" || s === "sg") return "zh-Hans";
    if (s === "jp") return "ja";
    if (s === "kr") return "ko";
    if (s === "zh" || s.indexOf("zh-") === 0) {
      const parts = s.split("-");
      if (
        parts.indexOf("hant") !== -1 ||
        parts.indexOf("tw") !== -1 ||
        parts.indexOf("hk") !== -1 ||
        parts.indexOf("mo") !== -1
      ) {
        return "zh-Hant";
      }
      return "zh-Hans";
    }
    if (s === "ko" || s.indexOf("ko-") === 0) return "ko";
    if (s === "ja" || s.indexOf("ja-") === 0) return "ja";
    if (s === "en" || s.indexOf("en-") === 0) return "en";
    return null;
  }

  function detectSystemLang() {
    try {
      const candidates = [];
      if (Array.isArray(navigator.languages)) {
        for (let i = 0; i < navigator.languages.length; i++) candidates.push(navigator.languages[i]);
      }
      if (navigator.language) candidates.push(navigator.language);
      if (navigator.userLanguage) candidates.push(navigator.userLanguage);
      for (let j = 0; j < candidates.length; j++) {
        const hit = normalizeLang(candidates[j]);
        if (hit) return hit;
      }
    } catch (_) {}
    return "en";
  }

  function hasExplicitLangOverride() {
    try {
      const q = new URLSearchParams(window.location.search).get("lang");
      if (normalizeLang(q)) return true;
    } catch (_) {}
    try {
      if (normalizeLang(localStorage.getItem(STORAGE_LANG))) return true;
    } catch (_) {}
    return false;
  }

  function detectInitialLang() {
    try {
      const q = new URLSearchParams(window.location.search).get("lang");
      const fromUrl = normalizeLang(q);
      if (fromUrl) return fromUrl;
    } catch (_) {}
    try {
      const saved = normalizeLang(localStorage.getItem(STORAGE_LANG));
      if (saved) return saved;
    } catch (_) {}
    return detectSystemLang();
  }

  function detectInitialMood() {
    try {
      const saved = localStorage.getItem(STORAGE_MOOD);
      if (MOODS.includes(saved)) return saved;
    } catch (_) {}
    return "noon";
  }

  /* ========================================================================
     Audio & Tactile SFX Engine (Default Muted — Opt-In Only)
     ======================================================================== */
  function playSfx(name) {
    if (!radioPlaying || !sfxEnabled) return;
    try {
      const src = assetBase() + "assets/audio/" + name + ".mp3";
      const el = new Audio(src);
      el.volume = Math.min(1, Math.max(0.18, radioVolume * 1.15));
      el.play().catch(function () {});
    } catch (_) {}
  }

  function fadeVolume(audio, targetVol, durationMs, onDone) {
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
    const startVol = audio.volume;
    const steps = 16;
    let step = 0;
    const stepMs = Math.max(15, Math.round(durationMs / steps));
    fadeTimer = setInterval(function () {
      step += 1;
      const ratio = Math.min(1, step / steps);
      audio.volume = Math.max(0, Math.min(1, startVol + (targetVol - startVol) * ratio));
      if (step >= steps) {
        clearInterval(fadeTimer);
        fadeTimer = null;
        if (onDone) onDone();
      }
    }, stepMs);
  }

  function startOrSwitchBgm(mood) {
    const src = assetBase() + "assets/audio/" + (MOOD_AUDIO[mood] || MOOD_AUDIO.noon);
    if (!bgmAudio) {
      bgmAudio = new Audio();
      bgmAudio.loop = true;
      bgmAudio.preload = "none";
    }
    const alreadySame = bgmAudio.getAttribute("data-track-mood") === mood && !bgmAudio.paused;
    if (alreadySame) return;

    const loadAndFade = function () {
      bgmAudio.src = src;
      bgmAudio.setAttribute("data-track-mood", mood);
      bgmAudio.volume = 0.01;
      const p = bgmAudio.play();
      if (p && typeof p.then === "function") {
        p.then(function () {
          fadeVolume(bgmAudio, radioVolume, 450);
        }).catch(function () {
          radioPlaying = false;
          updateRadioUI();
        });
      }
    };

    if (!bgmAudio.paused && bgmAudio.currentTime > 0) {
      fadeVolume(bgmAudio, 0.01, 220, function () {
        bgmAudio.pause();
        loadAndFade();
      });
    } else {
      loadAndFade();
    }
  }

  function stopBgm() {
    if (!bgmAudio) return;
    fadeVolume(bgmAudio, 0.0, 260, function () {
      if (bgmAudio) bgmAudio.pause();
    });
  }

  function toggleRadio() {
    radioPlaying = !radioPlaying;
    if (radioPlaying) {
      const previewVideo = document.getElementById("preview-video");
      if (previewVideo && !previewVideo.paused && !previewVideo.muted) {
        previewVideo.muted = true;
      }
      startOrSwitchBgm(currentMood);
      playSfx("sfx-stamp-click");
    } else {
      stopBgm();
    }
    updateRadioUI();
  }

  function pauseRadioForVideo() {
    const video = document.getElementById("preview-video");
    if (!video) return;
    if (!video.paused && !video.muted && video.volume > 0 && radioPlaying) {
      radioPlaying = false;
      stopBgm();
      updateRadioUI();
    }
  }

  function updateRadioUI() {
    const dict = t();
    const toggleBtn = document.getElementById("radio-toggle-btn");
    const labelEl = document.getElementById("radio-label-text");
    const sfxBtn = document.getElementById("radio-sfx-btn");
    const trackNow = document.getElementById("radio-now-track");

    if (toggleBtn) {
      toggleBtn.classList.toggle("playing", radioPlaying);
      toggleBtn.setAttribute("aria-pressed", radioPlaying ? "true" : "false");
      toggleBtn.setAttribute("aria-label", radioPlaying ? dict.audioOn : dict.audioOff);
    }
    if (labelEl) {
      labelEl.textContent = radioPlaying ? dict.audioOn : dict.audioOff;
    }
    if (sfxBtn) {
      sfxBtn.classList.toggle("active", sfxEnabled);
      sfxBtn.textContent = sfxEnabled ? dict.audioSfxOn : dict.audioSfxOff;
    }
    if (trackNow && dict.moods && dict.moods[currentMood]) {
      trackNow.textContent = dict.moods[currentMood].track;
    }
    document.querySelectorAll(".radio-track-btn[data-mood]").forEach(function (btn) {
      const m = btn.getAttribute("data-mood");
      const active = m === currentMood;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      if (dict.moods && dict.moods[m]) {
        btn.textContent = dict.moods[m].label;
      }
    });
  }

  /* ========================================================================
     Circadian Time-of-Day Lighting Engine
     ======================================================================== */
  function applyMood(mood, persist) {
    if (!MOODS.includes(mood)) mood = "noon";
    currentMood = mood;
    document.documentElement.setAttribute("data-mood", mood);

    if (persist) {
      try { localStorage.setItem(STORAGE_MOOD, mood); } catch (_) {}
    }

    const dict = t();
    const info = dict.moods && dict.moods[mood];

    document.querySelectorAll(".mood-pill[data-mood]").forEach(function (btn) {
      const m = btn.getAttribute("data-mood");
      const active = m === mood;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const weatherEl = document.getElementById("hero-weather-text");
    if (weatherEl && info) weatherEl.textContent = info.weather;

    const stripWeather = document.getElementById("mood-strip-weather");
    if (stripWeather && info) stripWeather.textContent = info.weather;

    if (radioPlaying) {
      startOrSwitchBgm(mood);
    }
    updateRadioUI();
  }

  /* ========================================================================
     Curated Kitchens Gallery
     ======================================================================== */
  function renderKitchens() {
    const grid = document.getElementById("kitchen-grid");
    if (!grid) return;
    const dict = t();
    const base = assetBase();

    grid.innerHTML = "";
    dict.kitchens.forEach(function (k, idx) {
      const card = document.createElement("article");
      card.className = "kitchen-card";
      if (currentFilter !== "all" && k.cat !== currentFilter) {
        card.classList.add("hidden");
      }
      card.setAttribute("data-cat", k.cat);
      card.innerHTML =
        '<div class="kitchen-media">' +
          '<img src="' + base + 'assets/kitchens/' + KITCHEN_IMAGES[k.id] + '" alt="' + escapeHtml(k.name) + '" width="900" height="600" loading="lazy" />' +
          '<span class="kitchen-tag">' + escapeHtml(k.tag) + '</span>' +
          '<span class="kitchen-time-badge">' + escapeHtml(k.time) + '</span>' +
        '</div>' +
        '<div class="kitchen-body">' +
          '<h3>' + escapeHtml(k.name) + '</h3>' +
          '<p class="kitchen-sub">' + escapeHtml(k.sub) + '</p>' +
          '<div class="kitchen-dish-row">' +
            '<span class="kitchen-dish-name">' + escapeHtml(k.dish) + '</span>' +
            '<span class="kitchen-price">' + escapeHtml(k.price) + '</span>' +
          '</div>' +
          '<button type="button" class="kitchen-print-btn" data-kitchen-id="' + k.id + '">' + escapeHtml(dict.kitchenAction) + '</button>' +
        '</div>';

      const btn = card.querySelector(".kitchen-print-btn");
      btn.addEventListener("click", function () {
        const presetIndex = dict.receiptPresets.findIndex(function (p) { return p.kitchenId === k.id; });
        currentReceiptIdx = presetIndex >= 0 ? presetIndex : idx % dict.receiptPresets.length;
        renderReceipt(true);
        playSfx("sfx-printer-whirr");
        const sec = document.getElementById("receipt");
        if (sec) sec.scrollIntoView({ behavior: "smooth", block: "center" });
      });

      grid.appendChild(card);
    });
  }

  /* ========================================================================
     Interactive Collector Foil Receipt Atelier
     ======================================================================== */
  function formatClock() {
    const d = new Date();
    const pad = function (n) { return n < 10 ? "0" + n : String(n); };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function randomSerial() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let out = "#";
    for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function renderReceipt(animateFeed) {
    const paper = document.getElementById("receipt-paper");
    if (!paper) return;
    const dict = t();
    const presets = dict.receiptPresets || [];
    if (!presets.length) return;
    const p = presets[currentReceiptIdx % presets.length];
    const base = assetBase();

    paper.setAttribute("data-paper", currentPaper);
    const badgeText = currentPaper === "foil" ? dict.receiptBadgeFoil
                    : currentPaper === "midnight" ? dict.receiptBadgeMidnight
                    : dict.receiptBadgeClassic;

    setText("rcpt-badge", badgeText);
    setText("rcpt-visit", dict.receiptVisit);
    if (animateFeed || !document.getElementById("rcpt-serial").textContent) {
      setText("rcpt-serial", randomSerial());
    }
    setText("rcpt-shop", p.shop);
    setText("rcpt-meta", formatClock() + " · " + dict.receiptRiderPrefix + " " + p.rider + " · " + dict.receiptMins);

    const img = document.getElementById("rcpt-photo");
    if (img && KITCHEN_IMAGES[p.kitchenId]) {
      img.src = base + "assets/kitchens/" + KITCHEN_IMAGES[p.kitchenId];
      img.alt = p.shop;
    }

    const list = document.getElementById("rcpt-items");
    if (list) {
      list.innerHTML = p.items.map(function (it) {
        return '<li><span>' + escapeHtml(it.name) + '</span><span class="r-val">' + escapeHtml(it.price) + '</span></li>';
      }).join("");
    }

    setText("rcpt-pack-label", dict.receiptPackFee);
    setText("rcpt-pack-val", p.pack);
    setText("rcpt-deliv-label", dict.receiptDelivFee);
    setText("rcpt-deliv-val", p.deliv);
    setText("rcpt-coupon-label", dict.receiptCoupon);
    setText("rcpt-coupon-val", p.coupon);
    setText("rcpt-total-label", dict.receiptTotalLabel);
    setText("rcpt-total-val", p.total);
    setText("rcpt-motto", p.motto);
    setText("rcpt-stamp-line", dict.receiptStampLine);
    setText("rcpt-nocash", dict.receiptNoCash);

    const seal = document.getElementById("rcpt-seal");
    if (seal) {
      seal.textContent = p.sealText;
      seal.setAttribute("data-seal-color", SEAL_COLORS[currentSealIdx % SEAL_COLORS.length]);
    }

    if (animateFeed) {
      paper.classList.remove("printing");
      void paper.offsetWidth;
      paper.classList.add("printing");
    }
  }

  /* ========================================================================
     Real App Store Screenshots Gallery + Lightbox
     ======================================================================== */
  function renderScreenshots() {
    const grid = document.getElementById("screens-grid");
    if (!grid) return;
    const dict = t();
    const shotLoc = meta().shotLocale || "en-US";
    const base = assetBase();

    grid.innerHTML = "";
    dict.screens.forEach(function (sc, idx) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "screen-card";
      btn.innerHTML =
        '<div class="screen-shot-wrap">' +
          '<img src="' + base + 'assets/screenshots/' + shotLoc + '/' + sc.file + '" alt="' + escapeHtml(sc.title) + '" width="660" height="1434" loading="lazy" />' +
        '</div>' +
        '<div>' +
          '<h3>' + escapeHtml(sc.title) + '</h3>' +
          '<p>' + escapeHtml(sc.desc) + '</p>' +
        '</div>';

      btn.addEventListener("click", function () {
        openLightbox(idx, btn);
      });
      grid.appendChild(btn);
    });

    const lb = document.getElementById("gallery-lightbox");
    if (lb && lb.classList.contains("open")) {
      renderLightbox();
    }
  }

  function renderLightbox() {
    const dict = t();
    const shotLoc = meta().shotLocale || "en-US";
    const base = assetBase();
    const sc = dict.screens[lightboxIdx];
    if (!sc) return;

    const img = document.getElementById("lightbox-img");
    if (img) {
      img.src = base + "assets/screenshots/" + shotLoc + "/" + sc.file;
      img.alt = sc.title;
    }
    setText("lightbox-counter", dict.screensTag + " · " + (lightboxIdx + 1) + " / " + dict.screens.length);
    setText("lightbox-title", sc.title);
    setText("lightbox-desc", sc.desc);
  }

  function openLightbox(idx, trigger) {
    const lb = document.getElementById("gallery-lightbox");
    if (!lb) return;
    const dict = t();
    lightboxIdx = (idx + dict.screens.length) % dict.screens.length;
    lastLightboxTrigger = trigger || null;
    renderLightbox();
    lb.classList.add("open");
    lb.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    playSfx("sfx-stamp-click");
    const closeBtn = document.getElementById("lightbox-close");
    if (closeBtn) closeBtn.focus();
  }

  function closeLightbox() {
    const lb = document.getElementById("gallery-lightbox");
    if (!lb || !lb.classList.contains("open")) return;
    lb.classList.remove("open");
    lb.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    if (lastLightboxTrigger && typeof lastLightboxTrigger.focus === "function") {
      lastLightboxTrigger.focus();
    }
  }

  /* ========================================================================
     Dynamic Page Sections: Pillars, Support FAQ, Privacy Legal, Invite / 404
     ======================================================================== */
  function renderPillars() {
    const wrap = document.getElementById("pillars-grid");
    if (!wrap) return;
    const dict = t();
    wrap.innerHTML = dict.pillars.map(function (p) {
      return '<article class="pillar-card">' +
        '<span class="pillar-num">' + escapeHtml(p.num) + '</span>' +
        '<h3>' + escapeHtml(p.title) + '</h3>' +
        '<p>' + escapeHtml(p.desc) + '</p>' +
      '</article>';
    }).join("");
  }

  function renderFaqs() {
    const list = document.getElementById("faq-list");
    if (!list) return;
    const dict = t();
    list.innerHTML = dict.supFaqs.map(function (f, i) {
      return '<details class="faq-item"' + (i === 0 ? ' open' : '') + '>' +
        '<summary>' + escapeHtml(f.q) + '</summary>' +
        '<p>' + escapeHtml(f.a) + '</p>' +
      '</details>';
    }).join("");
  }

  function renderPrivacySections() {
    const wrap = document.getElementById("privacy-sections");
    if (!wrap) return;
    const dict = t();
    wrap.innerHTML = dict.priSections.map(function (sec) {
      let body = "";
      if (sec.p) {
        body += sec.p.map(function (para) { return "<p>" + escapeHtml(para) + "</p>"; }).join("");
      }
      if (sec.list) {
        body += "<ul>" + sec.list.map(function (li) { return "<li>" + escapeHtml(li) + "</li>"; }).join("") + "</ul>";
      }
      return '<section class="legal-section"><h2>' + escapeHtml(sec.h) + '</h2>' + body + '</section>';
    }).join("");
  }

  function initInviteAnd404() {
    const inviteRoot = document.getElementById("invite-root");
    const err404Root = document.getElementById("err404-root");
    if (!inviteRoot && !err404Root) return;

    let raw = "";
    let isInvitePath = false;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("code")) {
        raw = params.get("code");
        isInvitePath = true;
      } else {
        const m = window.location.pathname.match(/\/invite\/([^\/]+)/i);
        if (m && m[1]) {
          raw = decodeURIComponent(m[1]);
          isInvitePath = true;
        } else if (/\/invite\/?$/i.test(window.location.pathname)) {
          isInvitePath = true;
        }
      }
    } catch (_) {}

    parsedInviteCode = (raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);

    // Dual-purpose 404.html: if URL is /invite/<code> show invite UI, else show 404 UI
    if (err404Root && inviteRoot) {
      if (isInvitePath) {
        inviteRoot.style.display = "block";
        err404Root.style.display = "none";
      } else {
        inviteRoot.style.display = "none";
        err404Root.style.display = "block";
        return;
      }
    }

    const validBox = document.getElementById("inv-valid");
    const invalidBox = document.getElementById("inv-invalid");
    const codeEl = document.getElementById("inv-code");
    const openLink = document.getElementById("inv-open");

    if (parsedInviteCode.length >= 8) {
      if (codeEl) codeEl.textContent = parsedInviteCode;
      if (openLink) openLink.href = "jwm://invite/" + encodeURIComponent(parsedInviteCode);
      if (validBox) validBox.style.display = "block";
      if (invalidBox) invalidBox.style.display = "none";
    } else {
      if (validBox) validBox.style.display = "none";
      if (invalidBox) invalidBox.style.display = "block";
    }

    const copyBtn = document.getElementById("inv-copy");
    if (copyBtn && !copyBtn.dataset.bound) {
      copyBtn.dataset.bound = "1";
      copyBtn.addEventListener("click", function () {
        if (!parsedInviteCode) return;
        const onCopied = function () {
          copyBtn.textContent = t().invCopied;
          playSfx("sfx-stamp-click");
          setTimeout(function () { copyBtn.textContent = t().invCopy; }, 1900);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(parsedInviteCode).then(onCopied).catch(function () {
            fallbackCopy(parsedInviteCode);
            onCopied();
          });
        } else {
          fallbackCopy(parsedInviteCode);
          onCopied();
        }
      });
    }
  }

  function updateInviteTexts() {
    const inviteRoot = document.getElementById("invite-root");
    if (!inviteRoot || inviteRoot.style.display === "none") return;
    const dict = t();
    if (parsedInviteCode.length >= 8) {
      setText("inv-title", dict.invTitleValid);
      setText("inv-sub", dict.invSubValid);
    } else {
      setText("inv-title", dict.invTitleInvalid);
      setText("inv-sub", dict.invSubInvalid);
    }
  }

  function fallbackCopy(str) {
    try {
      const ta = document.createElement("textarea");
      ta.value = str;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    } catch (_) {}
  }

  /* ========================================================================
     Live iOS Video Preview Theater + Cross-Promo Links + Press Kit Renderer
     ======================================================================== */
  function renderVideoPreview() {
    const dict = t();
    const base = assetBase();
    const video = document.getElementById("preview-video");
    if (video) {
      const isZh = currentLang === "zh-Hans" || currentLang === "zh-Hant";
      const targetVariant = isZh ? "zh" : "en";
      const nextPoster = base + "assets/video/preview-" + targetVariant + "-poster.webp";
      const nextSrc = base + "assets/video/preview-" + targetVariant + ".mp4";
      if (video.getAttribute("data-video-lang") !== targetVariant) {
        const wasPlaying = !video.paused;
        video.pause();
        video.setAttribute("data-video-lang", targetVariant);
        video.poster = nextPoster;
        video.src = nextSrc;
        video.load();
        if (wasPlaying) {
          video.muted = true;
          video.play().catch(function () {});
        }
      }
    }

    const beatsWrap = document.getElementById("preview-beats");
    if (beatsWrap && Array.isArray(dict.previewBeats)) {
      beatsWrap.innerHTML = dict.previewBeats.map(function (b) {
        return '<article class="preview-beat-card">' +
          '<span class="preview-beat-num">' + escapeHtml(b.num) + '</span>' +
          '<div>' +
            '<h3>' + escapeHtml(b.title) + '</h3>' +
            '<p>' + escapeHtml(b.desc) + '</p>' +
          '</div>' +
        '</article>';
      }).join("");
    }
  }

  function updateDynamicLinks() {
    const worthiiHref = currentLang === "zh-Hans" ? WORTHII_URL_CN : WORTHII_URL_GLOBAL;
    document.querySelectorAll("[data-worthii-store]").forEach(function (a) {
      a.setAttribute("href", worthiiHref);
    });
  }

  function renderPressPage() {
    const dict = t();
    const base = assetBase();
    const shotLoc = meta().shotLocale || "en-US";
    const dlLabel = dict.pressDownloadBtn || "Download";

    const factGrid = document.getElementById("press-fact-grid");
    if (factGrid && Array.isArray(dict.pressFacts)) {
      factGrid.innerHTML = dict.pressFacts.map(function (item) {
        return '<div class="fact-item">' +
          '<dt>' + escapeHtml(item.label) + '</dt>' +
          '<dd>' + escapeHtml(item.value) + '</dd>' +
        '</div>';
      }).join("");
    }

    const highlightsList = document.getElementById("press-highlights-list");
    if (highlightsList && Array.isArray(dict.pressHighlights)) {
      highlightsList.innerHTML = dict.pressHighlights.map(function (line) {
        return '<li>' + escapeHtml(line) + '</li>';
      }).join("");
    }

    const screensGrid = document.getElementById("press-screens-grid");
    if (screensGrid && Array.isArray(dict.screens)) {
      screensGrid.innerHTML = dict.screens.map(function (sc) {
        const fileUrl = base + "assets/screenshots/" + shotLoc + "/" + sc.file;
        const dlName = "takeout-odyssey-" + shotLoc + "-" + sc.file;
        return '<article class="press-asset-card">' +
          '<div class="press-asset-thumb portrait">' +
            '<img src="' + fileUrl + '" alt="' + escapeHtml(sc.title) + '" width="660" height="1434" loading="lazy" />' +
          '</div>' +
          '<div class="press-asset-info">' +
            '<h3>' + escapeHtml(sc.title) + '</h3>' +
            '<div class="press-asset-meta">' + escapeHtml(shotLoc) + ' · WebP</div>' +
            '<div class="press-dl-btn">' +
              '<a class="press-dl-link" href="' + fileUrl + '" download="' + escapeHtml(dlName) + '">' + escapeHtml(dlLabel) + ' ↓</a>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join("");
    }

    const kitchensGrid = document.getElementById("press-kitchens-grid");
    if (kitchensGrid && Array.isArray(dict.kitchens)) {
      const picks = PRESS_KITCHEN_IDS.map(function (id) {
        return dict.kitchens.find(function (k) { return k.id === id; });
      }).filter(Boolean);
      kitchensGrid.innerHTML = picks.map(function (k) {
        const imgFile = KITCHEN_IMAGES[k.id];
        const fileUrl = base + "assets/kitchens/" + imgFile;
        return '<article class="press-asset-card">' +
          '<div class="press-asset-thumb cover">' +
            '<img src="' + fileUrl + '" alt="' + escapeHtml(k.name) + '" width="900" height="600" loading="lazy" />' +
          '</div>' +
          '<div class="press-asset-info">' +
            '<h3>' + escapeHtml(k.name) + '</h3>' +
            '<div class="press-asset-meta">900 × 600 px · WebP</div>' +
            '<div class="press-dl-btn">' +
              '<a class="press-dl-link" href="' + fileUrl + '" download="takeout-odyssey-' + escapeHtml(imgFile) + '">' + escapeHtml(dlLabel) + ' ↓</a>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join("");
    }

    const rightsList = document.getElementById("press-rights-list");
    if (rightsList && Array.isArray(dict.pressRightsList)) {
      rightsList.innerHTML = dict.pressRightsList.map(function (line) {
        return '<li>' + escapeHtml(line) + '</li>';
      }).join("");
    }
  }

  function copyTextWithFeedback(text, btn, labelEl, copiedText, getRestoreText) {
    const done = function () {
      if (labelEl) labelEl.textContent = copiedText;
      if (btn) btn.classList.add("copied");
      playSfx("sfx-stamp-click");
      if (btn && btn._copyTimer) clearTimeout(btn._copyTimer);
      if (btn) {
        btn._copyTimer = setTimeout(function () {
          btn.classList.remove("copied");
          if (labelEl && typeof getRestoreText === "function") {
            labelEl.textContent = getRestoreText();
          }
        }, 2000);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () {
        fallbackCopy(text);
        done();
      });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  /* ========================================================================
     Master 5-Language Applicator
     ======================================================================== */
  function applyLanguage(lang, persistAndSync) {
    const norm = normalizeLang(lang) || "en";
    currentLang = SUPPORTED_LANGS.includes(norm) ? norm : "en";
    const dict = t();
    const m = meta();

    document.documentElement.lang = m.htmlLang;

    // Page title
    const pageType = (document.body && document.body.getAttribute("data-page")) || "home";
    const titleKey = pageType === "privacy" ? "titlePrivacy"
                   : pageType === "support" ? "titleSupport"
                   : pageType === "press"   ? "titlePress"
                   : pageType === "invite"  ? "titleInvite"
                   : pageType === "404"     ? (parsedInviteCode.length >= 8 ? "titleInvite" : "title404")
                   : "titleHome";
    if (dict[titleKey]) document.title = dict[titleKey];

    // Static text elements
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      const key = el.getAttribute("data-i18n");
      const val = resolveKey(dict, key);
      if (typeof val === "string") el.textContent = val;
    });

    // Mood pill labels
    document.querySelectorAll(".mood-pill[data-mood]").forEach(function (btn) {
      const moodKey = btn.getAttribute("data-mood");
      const labelSpan = btn.querySelector(".mood-pill-text");
      if (labelSpan && dict.moods && dict.moods[moodKey]) {
        labelSpan.textContent = dict.moods[moodKey].label;
      }
    });

    // Update language switchers (both desktop inline & mobile dropdown)
    document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      const active = btn.getAttribute("data-set-lang") === currentLang;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    const mobileLangShort = document.getElementById("mobile-lang-short");
    if (mobileLangShort) mobileLangShort.textContent = m.short;

    // Re-render dynamic blocks
    applyMood(currentMood, false);
    renderVideoPreview();
    renderKitchens();
    renderReceipt(false);
    renderScreenshots();
    renderPillars();
    renderFaqs();
    renderPrivacySections();
    renderPressPage();
    updateDynamicLinks();
    updateInviteTexts();
    updateRadioUI();

    if (persistAndSync) {
      try { localStorage.setItem(STORAGE_LANG, currentLang); } catch (_) {}
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("lang", currentLang);
        window.history.replaceState({}, "", url.toString());
      } catch (_) {}
    }
  }

  function resolveKey(obj, path) {
    if (!obj || !path) return undefined;
    if (Object.prototype.hasOwnProperty.call(obj, path)) return obj[path];
    return path.split(".").reduce(function (acc, k) {
      return acc && acc[k] !== undefined ? acc[k] : undefined;
    }, obj);
  }

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el && typeof val === "string") el.textContent = val;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ========================================================================
     Planned-Channel Popovers (Hover + Keyboard Focus + Mobile Tap)
     ======================================================================== */
  function closeAllChannelPopovers(exceptEl) {
    document.querySelectorAll(".planned-channel.open").forEach(function (wrap) {
      if (wrap !== exceptEl) {
        wrap.classList.remove("open");
        const btn = wrap.querySelector(".btn-store-planned");
        if (btn) btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  function clampPopoverDesktop(wrap) {
    if (window.innerWidth <= 640) return;
    const pop = wrap.querySelector(".channel-popover");
    if (!pop) return;
    pop.style.left = "50%";
    pop.style.transform = "";
    const rect = pop.getBoundingClientRect();
    const pad = 16;
    if (rect.left < pad) {
      const shift = pad - rect.left;
      pop.style.left = "calc(50% + " + shift + "px)";
    } else if (rect.right > window.innerWidth - pad) {
      const shift = rect.right - (window.innerWidth - pad);
      pop.style.left = "calc(50% - " + shift + "px)";
    }
  }

  function initPlannedChannels() {
    document.querySelectorAll(".planned-channel").forEach(function (wrap) {
      const btn = wrap.querySelector(".btn-store-planned");
      const closeBtn = wrap.querySelector(".popover-close-btn");
      if (btn) {
        btn.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          const willOpen = !wrap.classList.contains("open");
          closeAllChannelPopovers(willOpen ? wrap : null);
          wrap.classList.toggle("open", willOpen);
          btn.setAttribute("aria-expanded", willOpen ? "true" : "false");
          if (willOpen) {
            clampPopoverDesktop(wrap);
            playSfx("sfx-stamp-click");
          }
        });
        wrap.addEventListener("mouseenter", function () {
          clampPopoverDesktop(wrap);
        });
      }
      if (closeBtn) {
        closeBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          wrap.classList.remove("open");
          if (btn) btn.setAttribute("aria-expanded", "false");
        });
      }
    });
  }

  /* ========================================================================
     Bind All Interactive Controls
     ======================================================================== */
  function bindControls() {
    // Language buttons (desktop + mobile)
    document.querySelectorAll("[data-set-lang]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyLanguage(btn.getAttribute("data-set-lang"), true);
        playSfx("sfx-stamp-click");
        const dd = document.getElementById("lang-dropdown");
        if (dd) dd.classList.remove("open");
        const trigger = document.getElementById("mobile-lang-btn");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
      });
    });

    // Mobile language dropdown toggle
    const mobileLangBtn = document.getElementById("mobile-lang-btn");
    const langDropdown = document.getElementById("lang-dropdown");
    if (mobileLangBtn && langDropdown) {
      mobileLangBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const open = !langDropdown.classList.contains("open");
        closeDropdowns();
        langDropdown.classList.toggle("open", open);
        mobileLangBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    // Mobile menu drawer toggle
    const menuBtn = document.getElementById("mobile-menu-btn");
    const menuDrawer = document.getElementById("mobile-nav-drawer");
    if (menuBtn && menuDrawer) {
      menuBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const open = !menuDrawer.classList.contains("open");
        closeDropdowns();
        menuDrawer.classList.toggle("open", open);
        menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
      menuDrawer.querySelectorAll("a").forEach(function (a) {
        a.addEventListener("click", function () {
          menuDrawer.classList.remove("open");
          menuBtn.setAttribute("aria-expanded", "false");
        });
      });
    }

    // Cozy Radio toggle + drawer
    const radioToggle = document.getElementById("radio-toggle-btn");
    const radioDrawerBtn = document.getElementById("radio-drawer-btn");
    const radioDrawer = document.getElementById("radio-drawer");
    if (radioToggle) {
      radioToggle.addEventListener("click", function (e) {
        e.stopPropagation();
        toggleRadio();
      });
    }
    if (radioDrawerBtn && radioDrawer) {
      radioDrawerBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        const open = !radioDrawer.classList.contains("open");
        closeDropdowns();
        radioDrawer.classList.toggle("open", open);
        radioDrawerBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    // Radio drawer track buttons
    document.querySelectorAll(".radio-track-btn[data-mood]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const m = btn.getAttribute("data-mood");
        applyMood(m, true);
        if (!radioPlaying) {
          radioPlaying = true;
          startOrSwitchBgm(m);
          updateRadioUI();
        }
      });
    });

    // Radio SFX switch & volume slider
    const sfxBtn = document.getElementById("radio-sfx-btn");
    if (sfxBtn) {
      sfxBtn.addEventListener("click", function () {
        sfxEnabled = !sfxEnabled;
        try { localStorage.setItem(STORAGE_SFX, sfxEnabled ? "1" : "0"); } catch (_) {}
        updateRadioUI();
        if (sfxEnabled) playSfx("sfx-stamp-click");
      });
    }
    const volSlider = document.getElementById("radio-vol-slider");
    if (volSlider) {
      volSlider.addEventListener("input", function () {
        radioVolume = Math.max(0.05, Math.min(1, parseFloat(volSlider.value) || 0.36));
        if (bgmAudio && !bgmAudio.paused) bgmAudio.volume = radioVolume;
      });
    }

    // Circadian Time-of-Day pills
    document.querySelectorAll(".mood-pill[data-mood]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyMood(btn.getAttribute("data-mood"), true);
        playSfx("sfx-stamp-click");
      });
    });

    // Kitchen filter tabs
    document.querySelectorAll(".filter-tab[data-filter]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        currentFilter = tab.getAttribute("data-filter") || "all";
        document.querySelectorAll(".filter-tab[data-filter]").forEach(function (el) {
          const active = el === tab;
          el.classList.toggle("active", active);
          el.setAttribute("aria-pressed", active ? "true" : "false");
        });
        renderKitchens();
        playSfx("sfx-stamp-click");
      });
    });

    // Receipt paper theme tabs
    document.querySelectorAll(".paper-tab[data-paper]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        currentPaper = tab.getAttribute("data-paper") || "foil";
        document.querySelectorAll(".paper-tab[data-paper]").forEach(function (el) {
          const active = el === tab;
          el.classList.toggle("active", active);
          el.setAttribute("aria-pressed", active ? "true" : "false");
        });
        renderReceipt(false);
        playSfx("sfx-paper-tear");
      });
    });

    // Receipt action buttons
    const printBtn = document.getElementById("btn-print-receipt");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        const len = (t().receiptPresets || []).length || 1;
        currentReceiptIdx = (currentReceiptIdx + 1) % len;
        renderReceipt(true);
        playSfx("sfx-printer-whirr");
      });
    }

    const blindboxBtn = document.getElementById("btn-blindbox-receipt");
    if (blindboxBtn) {
      blindboxBtn.addEventListener("click", function () {
        const len = (t().receiptPresets || []).length || 1;
        let next = Math.floor(Math.random() * len);
        if (len > 1 && next === currentReceiptIdx) next = (next + 1) % len;
        currentReceiptIdx = next;
        renderReceipt(true);
        playSfx("sfx-blindbox-open");
      });
    }

    const stampBtn = document.getElementById("btn-stamp-seal");
    if (stampBtn) {
      stampBtn.addEventListener("click", function () {
        currentSealIdx = (currentSealIdx + 1) % SEAL_COLORS.length;
        const seal = document.getElementById("rcpt-seal");
        if (seal) {
          seal.setAttribute("data-seal-color", SEAL_COLORS[currentSealIdx]);
          seal.classList.remove("stamped");
          void seal.offsetWidth;
          seal.classList.add("stamped");
        }
        playSfx("sfx-stamp-click");
      });
    }

    // Lightbox controls
    const lb = document.getElementById("gallery-lightbox");
    const lbClose = document.getElementById("lightbox-close");
    const lbPrev = document.getElementById("lightbox-prev");
    const lbNext = document.getElementById("lightbox-next");
    if (lbClose) lbClose.addEventListener("click", closeLightbox);
    if (lbPrev) lbPrev.addEventListener("click", function () {
      const len = t().screens.length;
      lightboxIdx = (lightboxIdx - 1 + len) % len;
      renderLightbox();
    });
    if (lbNext) lbNext.addEventListener("click", function () {
      const len = t().screens.length;
      lightboxIdx = (lightboxIdx + 1) % len;
      renderLightbox();
    });
    if (lb) {
      lb.addEventListener("click", function (e) {
        if (e.target === lb) closeLightbox();
      });
    }

    // Video preview vs Cozy Radio audio clash guard
    const previewVideo = document.getElementById("preview-video");
    if (previewVideo) {
      previewVideo.addEventListener("play", pauseRadioForVideo);
      previewVideo.addEventListener("volumechange", pauseRadioForVideo);
    }

    // Verified Social Hub Douyin ID 1-click copy chips
    document.querySelectorAll("[data-copy-douyin]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const label = btn.querySelector("[data-copy-label]") || btn;
        copyTextWithFeedback(DOUYIN_ID, btn, label, t().socialDouyinCopied, function () {
          return t().socialDouyinLabel;
        });
      });
    });

    // Press Kit 1-click copy email, pitch, and highlights
    document.querySelectorAll("[data-copy-email]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const label = btn.querySelector("[data-copy-label]") || btn;
        copyTextWithFeedback(PRESS_EMAIL, btn, label, t().pressEmailCopied, function () {
          return t().pressCopyEmail;
        });
      });
    });

    const copyPitchBtn = document.getElementById("btn-copy-pitch");
    if (copyPitchBtn) {
      copyPitchBtn.addEventListener("click", function () {
        const payload = t().pressPitchHook + "\n\n" + t().pressPitchBody;
        copyTextWithFeedback(payload, copyPitchBtn, copyPitchBtn, t().pressPitchCopied, function () {
          return t().pressCopyPitch;
        });
      });
    }

    const copyHighlightsBtn = document.getElementById("btn-copy-highlights");
    if (copyHighlightsBtn) {
      copyHighlightsBtn.addEventListener("click", function () {
        const payload = (t().pressHighlights || []).map(function (line) { return "- " + line; }).join("\n");
        copyTextWithFeedback(payload, copyHighlightsBtn, copyHighlightsBtn, t().pressHighlightsCopied, function () {
          return t().pressCopyHighlights;
        });
      });
    }

    // Global click-outside and keyboard Escape handlers
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".planned-channel")) {
        closeAllChannelPopovers(null);
      }
      if (!e.target.closest(".lang-mobile-wrap") && !e.target.closest(".radio-wrap") && !e.target.closest(".site-header")) {
        closeDropdowns();
      }
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        closeLightbox();
        closeAllChannelPopovers(null);
        closeDropdowns();
      } else if (lb && lb.classList.contains("open")) {
        const len = t().screens.length;
        if (e.key === "ArrowLeft") {
          lightboxIdx = (lightboxIdx - 1 + len) % len;
          renderLightbox();
        } else if (e.key === "ArrowRight") {
          lightboxIdx = (lightboxIdx + 1) % len;
          renderLightbox();
        }
      }
    });
  }

  function closeDropdowns() {
    ["lang-dropdown", "radio-drawer", "mobile-nav-drawer"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.classList.remove("open");
    });
    ["mobile-lang-btn", "radio-drawer-btn", "mobile-menu-btn"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.setAttribute("aria-expanded", "false");
    });
  }

  function initScrollReveal() {
    const items = document.querySelectorAll(".reveal");
    if (!items.length) return;
    if (!("IntersectionObserver" in window)) {
      items.forEach(function (el) { el.classList.add("visible"); });
      return;
    }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: "0px 0px -24px 0px" });
    items.forEach(function (el) { io.observe(el); });
  }

  function boot() {
    try {
      const savedSfx = localStorage.getItem(STORAGE_SFX);
      if (savedSfx === "0") sfxEnabled = false;
    } catch (_) {}

    currentLang = detectInitialLang();
    currentMood = detectInitialMood();

    initInviteAnd404();
    initPlannedChannels();
    bindControls();
    applyLanguage(currentLang, false);
    window.addEventListener("languagechange", function () {
      if (!hasExplicitLangOverride()) applyLanguage(detectSystemLang(), false);
    });
    initScrollReveal();
  }

  window.TAKEOUT_SITE = {
    normalizeLang: normalizeLang,
    detectSystemLang: detectSystemLang,
    applyLanguage: applyLanguage
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
