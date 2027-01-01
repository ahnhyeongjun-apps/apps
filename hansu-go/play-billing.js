/* ============================================================
   play-billing.js — Google Play Billing · AdMob 공통 어댑터 + 설정/상점 셸
   ------------------------------------------------------------
   · 외부 네트워크 요청 없음. 이 파일 하나로 오프라인에서도 그대로 동작한다.
   · 실제 결제는 Capacitor 네이티브 결제 플러그인이 연결되었을 때만 일어나며,
     웹/미리보기/플러그인 미연결 빌드에서는 provider 'virtual'(체험 모드)로
     동작해 실제 요금이 절대 청구되지 않는다.
   · 노출 API
       window.PlayBillingAdapter : init · getProducts · purchase(sku) ·
                                   restorePurchases() · isEntitled(sku) · consume(sku)
       window.AdMobAdapter       : init · showBanner · hideBanner · showRewarded · isAdFree
       window.PlayStoreShell     : open · close · isOpen
       window.__hsBack           : Android 하드웨어 뒤로가기 처리 (모달 → 게임 화면 순)
       window.PlayStoreGrants    : (게임 스크립트가 정의) 구매/복원 특전을 게임 상태에 반영
   ------------------------------------------------------------
   Google Play Console 상품 등록 ID 는 아래 CONFIG.skus 의 sku 와 똑같이 맞춘다.
   실제 결제 연동(출시 시):
     1) npm i @capacitor/core @capacitor/android
     2) npm i @capgo/native-purchases   (또는 cordova-plugin-purchase)
     3) npx cap sync android
     4) Play Console > 수익 창출 > 인앱 상품 에서 CONFIG.skus 의 sku 등록
     5) 이 파일은 별도 수정 없이 window.Capacitor.Plugins.NativePurchases 를 자동 감지한다.
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------- 게임별 설정 (빌드 시 주입) ---------- */
  var CONFIG = {
  "slug": "hansu-go",
  "name": "한수 · 정통 바둑",
  "appId": "kr.maker.hansugo",
  "fab": false,
  "adFreeSkus": [
    "noads",
    "pass30"
  ],
  "theme": {
    "accent": "#8a5a26",
    "accent2": "#8a5a26",
    "bg": "#F5EFE2",
    "panel": "#fbf7ee",
    "text": "#2e2113",
    "sub": "#6b5a44",
    "line": "rgba(138,90,38,.32)",
    "font": "Pretendard, \"Noto Sans KR\", system-ui, sans-serif"
  },
  "skus": [
    {
      "sku": "pass30",
      "name": "바둑 패스",
      "desc": "30일간 무제한 힌트·무르기, 광고 제거, 전체 사활팩, 프리미엄 스킨 4종.",
      "priceKRW": 4900,
      "type": "subs",
      "periodDays": 30,
      "badge": "월정액"
    },
    {
      "sku": "noads",
      "name": "광고 제거 영구권",
      "desc": "배너·전면 광고를 영구히 없앱니다.",
      "priceKRW": 5900,
      "type": "inapp",
      "badge": "영구"
    },
    {
      "sku": "board_walnut",
      "name": "바둑판 · 호두나무 다크",
      "desc": "짙은 호두나무 결의 프리미엄 바둑판.",
      "priceKRW": 1900,
      "type": "inapp",
      "badge": "스킨"
    },
    {
      "sku": "board_marble",
      "name": "바둑판 · 백대리석",
      "desc": "서늘한 백대리석 질감의 바둑판.",
      "priceKRW": 2400,
      "type": "inapp",
      "badge": "스킨"
    },
    {
      "sku": "board_cherry",
      "name": "바둑판 · 벚꽃 에디션",
      "desc": "봄날 기원의 벚꽃빛 바둑판.",
      "priceKRW": 2400,
      "type": "inapp",
      "badge": "스킨"
    },
    {
      "sku": "stone_jade",
      "name": "바둑돌 · 비취 옥석",
      "desc": "옥빛이 감도는 비취 바둑돌.",
      "priceKRW": 1900,
      "type": "inapp",
      "badge": "스킨"
    },
    {
      "sku": "stone_celadon",
      "name": "바둑돌 · 청자",
      "desc": "고려청자 빛깔의 바둑돌.",
      "priceKRW": 1900,
      "type": "inapp",
      "badge": "스킨"
    },
    {
      "sku": "coin_500",
      "name": "체험 코인 500",
      "desc": "힌트·무르기·스킨 체험에 쓰는 가상 코인.",
      "priceKRW": 1200,
      "type": "consumable",
      "badge": "소모성",
      "grant": 500
    },
    {
      "sku": "coin_1500",
      "name": "체험 코인 1,500 (+100)",
      "desc": "가상 코인 1,600개 충전 (+보너스 100).",
      "priceKRW": 3300,
      "type": "consumable",
      "badge": "소모성",
      "grant": 1600
    },
    {
      "sku": "coin_4000",
      "name": "체험 코인 4,000 (+600)",
      "desc": "가상 코인 4,600개 충전 (+보너스 600).",
      "priceKRW": 8800,
      "type": "consumable",
      "badge": "소모성",
      "grant": 4600
    }
  ]
};

  var doc = (typeof document !== 'undefined') ? document : null;
  var hasDOM = !!doc;

  function warn() {
    try { if (global.console && global.console.warn) global.console.warn.apply(global.console, arguments); } catch (e) { /* ignore */ }
  }
  function isStr(v) { return typeof v === 'string' && v.length > 0; }
  function toInt(v, d) { var n = Number(v); return isFinite(n) ? Math.floor(n) : d; }

  /* ---------- 안전한 로컬 저장소 (프라이빗 모드 · 용량 초과 대비) ---------- */
  var mem = {};
  function sget(key, def) {
    try {
      if (global.localStorage) {
        var v = global.localStorage.getItem(key);
        if (v !== null && v !== undefined) return v;
      }
    } catch (e) { /* ignore */ }
    return (mem[key] !== undefined) ? mem[key] : def;
  }
  function sset(key, val) {
    mem[key] = val;
    try {
      if (global.localStorage) { global.localStorage.setItem(key, val); return true; }
    } catch (e) { /* ignore */ }
    return false;
  }
  function readJSON(key, def) {
    var raw = sget(key, null);
    if (raw === null || raw === undefined) return def;
    try {
      var v = JSON.parse(raw);
      return (v === null || v === undefined) ? def : v;
    } catch (e) { return def; }
  }
  function writeJSON(key, value) { return sset(key, JSON.stringify(value)); }

  /* ---------- 상품 카탈로그 ---------- */
  var PRODUCTS = [];
  (function () {
    for (var i = 0; i < CONFIG.skus.length; i++) {
      var s = CONFIG.skus[i];
      PRODUCTS.push({
        sku: s.sku,
        name: s.name,
        desc: s.desc || '',
        priceKRW: toInt(s.priceKRW, 0),
        priceText: '₩' + String(toInt(s.priceKRW, 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
        type: (s.type === 'subs' || s.type === 'consumable') ? s.type : 'inapp',
        periodDays: toInt(s.periodDays, 30),
        grant: s.grant || null,
        badge: s.badge || (s.type === 'subs' ? '월정액' : (s.type === 'consumable' ? '소모성' : '영구'))
      });
    }
  })();
  function findProduct(sku) {
    for (var i = 0; i < PRODUCTS.length; i++) if (PRODUCTS[i].sku === sku) return PRODUCTS[i];
    return null;
  }
  var AD_FREE_SKUS = (CONFIG.adFreeSkus && CONFIG.adFreeSkus.length) ? CONFIG.adFreeSkus.slice() : ['remove_ads'];

  var KEY = {
    owned: 'ps:' + CONFIG.slug + ':owned',
    inv: 'ps:' + CONFIG.slug + ':inv',
    subs: 'ps:' + CONFIG.slug + ':subs'
  };

  /* ---------- 엔타이틀먼트 원장 (기기 로컬) ---------- */
  var ledger = { owned: [], inv: {}, subs: {} };

  function loadLedger() {
    var o = readJSON(KEY.owned, []);
    ledger.owned = [];
    if (Array.isArray(o)) { for (var i = 0; i < o.length; i++) if (isStr(o[i]) && ledger.owned.indexOf(o[i]) < 0) ledger.owned.push(o[i]); }
    var inv = readJSON(KEY.inv, {});
    ledger.inv = {};
    if (inv && typeof inv === 'object') {
      for (var k in inv) if (Object.prototype.hasOwnProperty.call(inv, k)) ledger.inv[k] = Math.max(0, toInt(inv[k], 0));
    }
    var subs = readJSON(KEY.subs, {});
    ledger.subs = {};
    var now = Date.now();
    if (subs && typeof subs === 'object') {
      for (var k2 in subs) if (Object.prototype.hasOwnProperty.call(subs, k2)) {
        var until = toInt(subs[k2], 0);
        if (until > now) ledger.subs[k2] = until; /* 만료된 구독은 버린다 */
      }
    }
  }
  function saveLedger() {
    writeJSON(KEY.owned, ledger.owned);
    writeJSON(KEY.inv, ledger.inv);
    writeJSON(KEY.subs, ledger.subs);
  }

  var listeners = [];
  function emit(sku) {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](sku); } catch (e) { warn('[play-billing] listener error', e); }
    }
  }

  function notifyGrant(sku, product, source) {
    try {
      if (typeof global.PlayStoreGrants === 'function') global.PlayStoreGrants(sku, product, source);
    } catch (e) { warn('[play-billing] PlayStoreGrants hook error', e); }
    try {
      if (hasDOM && doc.dispatchEvent && typeof global.CustomEvent === 'function') {
        doc.dispatchEvent(new global.CustomEvent('ps:grant', { detail: { sku: sku, source: source, product: product } }));
      }
    } catch (e) { /* ignore */ }
  }

  /* 특전 지급: 반환값 true = 새로 지급됨(중복 지급 아님) */
  function grant(sku, source) {
    var p = findProduct(sku);
    if (!p) return false;
    var changed = false;
    if (p.type === 'consumable') {
      ledger.inv[sku] = (ledger.inv[sku] || 0) + 1;
      changed = true;
    } else if (p.type === 'subs') {
      var base = Math.max(Date.now(), ledger.subs[sku] || 0);
      ledger.subs[sku] = base + p.periodDays * 86400000;
      if (ledger.owned.indexOf(sku) < 0) ledger.owned.push(sku);
      changed = true;
    } else {
      if (ledger.owned.indexOf(sku) < 0) { ledger.owned.push(sku); changed = true; }
    }
    saveLedger();
    if (changed) { notifyGrant(sku, p, source || 'purchase'); emit(sku); }
    return changed;
  }

  /* ---------- 네이티브 결제 플러그인 감지 ---------- */
  function detectNativePlugin() {
    try {
      var Cap = global.Capacitor;
      if (Cap && Cap.Plugins) {
        if (Cap.Plugins.NativePurchases) return { kind: 'native-purchases', api: Cap.Plugins.NativePurchases };
        if (Cap.Plugins.CdvPurchase) return { kind: 'cdv-purchase', api: Cap.Plugins.CdvPurchase };
      }
      if (global.store && typeof global.store.order === 'function') return { kind: 'cdv-purchase', api: global.store };
      if (global.AndroidBilling && typeof global.AndroidBilling.purchase === 'function') return { kind: 'custom-android', api: global.AndroidBilling };
    } catch (e) { /* ignore */ }
    return null;
  }

  /* ============================================================
     PlayBillingAdapter — 표준 결제 어댑터
     ============================================================ */
  var BillingAdapter = {
    name: 'PlayBillingAdapter',
    provider: 'virtual',          /* 'virtual' | 'google-play' */
    ready: false,
    lastError: null,
    _bridge: null,
    _inflight: {},

    /* init({ provider, bridge }) — 인자 없이 호출하면 네이티브 플러그인을 자동 감지한다. */
    init: function (opts) {
      opts = opts || {};
      loadLedger();
      var native = null;
      if (opts.bridge) native = { kind: 'injected', api: opts.bridge };
      else if (!opts.provider) native = detectNativePlugin();
      if (opts.provider) {
        this.provider = (opts.provider === 'google-play') ? 'google-play' : 'virtual';
        this.ready = (this.provider === 'google-play');
      } else if (native) {
        this.provider = 'google-play';
        this.ready = true;
      } else {
        this.provider = 'virtual';
        this.ready = false;
      }
      this._bridge = native ? native.api : null;
      this.lastError = null;
      return this;
    },
    isReady: function () { return !!this.ready && this.provider === 'google-play'; },
    isVirtual: function () { return this.provider === 'virtual'; },
    getProviderLabel: function () {
      return this.isVirtual() ? '실제 결제 연동 전 · 체험 모드' : 'Google Play 결제 연동';
    },
    getConfig: function () {
      return { slug: CONFIG.slug, name: CONFIG.name, appId: CONFIG.appId, provider: this.provider, virtual: this.isVirtual() };
    },
    /* hansu-go 호환: 동기 상품 목록 */
    listProducts: function () {
      var out = [];
      for (var i = 0; i < PRODUCTS.length; i++) out.push({ id: PRODUCTS[i].sku, sku: PRODUCTS[i].sku, name: PRODUCTS[i].name, priceText: PRODUCTS[i].priceText, type: PRODUCTS[i].type });
      return out;
    },
    getProducts: function () {
      var self = this;
      var out = [];
      for (var i = 0; i < PRODUCTS.length; i++) {
        var p = PRODUCTS[i];
        out.push({
          sku: p.sku, name: p.name, desc: p.desc, priceKRW: p.priceKRW, priceText: p.priceText,
          type: p.type, badge: p.badge, grant: p.grant,
          owned: self.isEntitled(p.sku), count: self.getInventory(p.sku), periodDays: p.periodDays
        });
      }
      return Promise.resolve(out);
    },
    /* 소유 여부: 비소모성=원장 보유, 구독=만료 전, 소모성=남은 수량>0 */
    isEntitled: function (sku) {
      var p = findProduct(sku);
      if (!p) return false;
      if (p.type === 'consumable') return (ledger.inv[sku] || 0) > 0;
      if (p.type === 'subs') return (ledger.subs[sku] || 0) > Date.now();
      return ledger.owned.indexOf(sku) >= 0;
    },
    isOwned: function (sku) {
      var p = findProduct(sku);
      if (!p) return false;
      if (p.type === 'consumable') return false;
      return this.isEntitled(sku);
    },
    getInventory: function (sku) { return Math.max(0, toInt(ledger.inv[sku], 0)); },
    getSubscriptionUntil: function (sku) { return toInt(ledger.subs[sku], 0); },
    /* 소모성 1회 사용: 남아 있을 때만 줄이고 true */
    consume: function (sku) {
      var p = findProduct(sku);
      if (!p || p.type !== 'consumable') return false;
      var n = ledger.inv[sku] || 0;
      if (n <= 0) return false;
      ledger.inv[sku] = n - 1;
      saveLedger();
      emit(sku);
      return true;
    },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); return function () { var i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
    /* 테스트·진단용: 원장을 비우지 않고 저장소에서 다시 읽는다 */
    reload: function () { loadLedger(); emit(null); return this; },

    purchase: function (sku) {
      var self = this;
      return new Promise(function (resolve) {
        var p = findProduct(sku);
        if (!p) { resolve({ ok: false, reason: 'UNKNOWN_SKU', sku: sku, message: '상품을 찾을 수 없습니다.' }); return; }
        if (self._inflight[sku]) { resolve({ ok: false, reason: 'IN_PROGRESS', sku: sku, message: '결제가 진행 중입니다. 잠시만 기다려 주세요.' }); return; }
        if (p.type !== 'consumable' && self.isOwned(sku)) { resolve({ ok: false, reason: 'ALREADY_OWNED', sku: sku, message: '이미 보유하고 있는 상품입니다.' }); return; }
        self._inflight[sku] = true;

        function done(res) {
          delete self._inflight[sku];
          if (res && !res.ok && res.reason !== 'ALREADY_OWNED') self.lastError = res.reason || 'ERROR';
          try { emit(sku); } catch (e) { /* ignore */ }
          resolve(res);
        }

        if (self.isVirtual()) {
          /* 체험 모드: 실제 청구 없이 즉시 특전을 지급한다. */
          var changed = grant(sku, 'purchase');
          if (sku === 'remove_ads' || sku === 'noads' || sku === 'season_pass' || sku === 'pass30') {
            try { AdMobAdapter.onEntitlementChange(); } catch (e) { /* ignore */ }
          }
          done({ ok: true, virtual: true, sku: sku, product: p, granted: changed, message: p.name + ' 체험 구매 완료 · 실제 결제는 이루어지지 않았습니다.' });
          return;
        }

        /* 실제 Google Play Billing 브리지 */
        var bridge = self._bridge;
        if (!bridge || typeof bridge.purchaseProduct !== 'function') {
          done({ ok: false, reason: 'NO_BRIDGE', sku: sku, message: '스토어 결제 모듈을 찾을 수 없습니다. (플러그인 연결 필요)' });
          return;
        }
        var args = { productIdentifier: sku, productType: (p.type === 'subs') ? 'SUBS' : 'INAPP', quantity: 1 };
        var pr;
        try { pr = bridge.purchaseProduct(args); } catch (e) { pr = Promise.reject(e); }
        Promise.resolve(pr).then(function (res) {
          if (res && (res.ok === false || res.error || res.reason)) {
            done({ ok: false, reason: 'PURCHASE_FAILED', sku: sku, message: (res.message || res.error || '결제가 취소되었거나 실패했습니다.') });
            return;
          }
          var changed = grant(sku, 'purchase');
          try { AdMobAdapter.onEntitlementChange(); } catch (e2) { /* ignore */ }
          done({ ok: true, virtual: false, sku: sku, product: p, granted: changed, message: p.name + ' 구매 완료.' });
        }, function (err) {
          var msg = (err && err.message) ? err.message : '결제가 취소되었거나 실패했습니다.';
          done({ ok: false, reason: 'PURCHASE_CANCELLED', sku: sku, message: msg });
        });
      });
    },

    /* 구매 복원: 반환 { ok, virtual, items:[sku...], message } */
    restorePurchases: function () {
      var self = this;
      return new Promise(function (resolve) {
        if (self.isVirtual()) {
          var owned = ledger.owned.slice();
          emit(null);
          resolve({ ok: true, virtual: true, items: owned, restored: [], message: owned.length ? ('체험 모드 보유 내역 ' + owned.length + '건을 확인했습니다. (실제 구매 복원 아님)') : '복원할 구매 내역이 없습니다. (체험 모드)' });
          return;
        }
        var bridge = self._bridge;
        if (!bridge || (typeof bridge.restorePurchases !== 'function' && typeof bridge.getPurchases !== 'function')) {
          resolve({ ok: false, virtual: false, items: [], restored: [], reason: 'NO_BRIDGE', message: '스토어 결제 모듈을 찾을 수 없습니다. (플러그인 연결 필요)' });
          return;
        }
        var pr;
        try {
          if (typeof bridge.restorePurchases === 'function') pr = bridge.restorePurchases({});
          else pr = bridge.getPurchases({});
        } catch (e) { pr = Promise.reject(e); }
        Promise.resolve(pr).then(function (res) {
          var list = (res && (res.purchases || res.transactions || res.items)) || res || [];
          if (!Array.isArray(list)) list = [];
          var restored = [];
          for (var i = 0; i < list.length; i++) {
            var item = list[i] || {};
            var sku = item.productIdentifier || item.productId || item.sku || item.id;
            if (!isStr(sku)) continue;
            var p = findProduct(sku);
            if (!p) continue;
            if (p.type === 'consumable') continue; /* 소모성은 복원 대상이 아니다 */
            if (p.type === 'subs') {
              var until = toInt(item.expirationDate || item.expiryTime || 0, 0);
              if (until > Date.now() && until > (ledger.subs[sku] || 0)) ledger.subs[sku] = until;
              if (ledger.owned.indexOf(sku) < 0) ledger.owned.push(sku);
            } else if (ledger.owned.indexOf(sku) < 0) {
              ledger.owned.push(sku);
              restored.push(sku);
            }
          }
          saveLedger();
          for (var j = 0; j < restored.length; j++) { var pp = findProduct(restored[j]); if (pp) notifyGrant(restored[j], pp, 'restore'); }
          try { AdMobAdapter.onEntitlementChange(); } catch (e3) { /* ignore */ }
          emit(null);
          resolve({ ok: true, virtual: false, items: ledger.owned.slice(), restored: restored, message: restored.length ? ('구매 내역 ' + restored.length + '건을 복원했습니다.') : '새로 복원할 구매 내역이 없습니다.' });
        }, function (err) {
          resolve({ ok: false, virtual: false, items: [], restored: [], reason: 'RESTORE_FAILED', message: (err && err.message) ? err.message : '구매 복원에 실패했습니다. 잠시 후 다시 시도해 주세요.' });
        });
      });
    },
    /* hansu-go 호환: 동기 restore (가상 모드에서만 사용) */
    restore: function () {
      if (this.isVirtual()) return { ok: true, virtual: true, items: ledger.owned.slice() };
      return { ok: false, virtual: false, items: [], message: 'restorePurchases() 를 사용하세요.' };
    }
  };

  /* ============================================================
     AdMobAdapter — 광고 어댑터 (웹/체험 미리보기에서는 아무 일도 하지 않음)
     ============================================================ */
  function detectAdMob() {
    try {
      var Cap = global.Capacitor;
      if (Cap && Cap.Plugins && Cap.Plugins.AdMob) return Cap.Plugins.AdMob;
    } catch (e) { /* ignore */ }
    return null;
  }

  var AdMobAdapter = {
    name: 'AdMobAdapter',
    provider: 'preview',        /* 'preview' | 'admob-native' */
    ready: false,
    bannerVisible: false,
    _api: null,
    init: function (opts) {
      opts = opts || {};
      this._api = opts.bridge || detectAdMob();
      this.provider = opts.provider || (this._api ? 'admob-native' : 'preview');
      this.ready = (this.provider === 'admob-native') && !!this._api;
      return this;
    },
    isAdFree: function () {
      try {
        for (var i = 0; i < AD_FREE_SKUS.length; i++) if (BillingAdapter.isEntitled(AD_FREE_SKUS[i])) return true;
      } catch (e) { /* ignore */ }
      return false;
    },
    onEntitlementChange: function () {
      if (this.isAdFree() && this.bannerVisible) { try { this.hideBanner(); } catch (e) { /* ignore */ } }
    },
    showBanner: function () {
      var self = this;
      if (self.isAdFree()) { self.bannerVisible = false; return Promise.resolve({ shown: false, reason: 'adfree' }); }
      if (self.provider !== 'admob-native' || !self._api || typeof self._api.showBanner !== 'function') {
        self.bannerVisible = false;
        return Promise.resolve({ shown: false, reason: 'preview' });
      }
      try {
        return Promise.resolve(self._api.showBanner({ adId: 'top', position: 'TOP_CENTER' })).then(function () {
          self.bannerVisible = true;
          return { shown: true, reason: 'ok' };
        }, function () { self.bannerVisible = false; return { shown: false, reason: 'error' }; });
      } catch (e) { self.bannerVisible = false; return Promise.resolve({ shown: false, reason: 'error' }); }
    },
    hideBanner: function () {
      var self = this;
      self.bannerVisible = false;
      if (self.provider !== 'admob-native' || !self._api || typeof self._api.hideBanner !== 'function') return Promise.resolve({ hidden: true });
      try { return Promise.resolve(self._api.hideBanner()).then(function () { return { hidden: true }; }, function () { return { hidden: true }; }); }
      catch (e) { return Promise.resolve({ hidden: true }); }
    },
    /* 보상형 광고: 웹/체험 미리보기에서는 절대 보상을 지급하지 않고 no-op */
    showRewarded: function () {
      var self = this;
      if (self.provider !== 'admob-native' || !self._api || typeof self._api.showRewardVideoAd !== 'function') {
        return Promise.resolve({ rewarded: false, reason: 'preview' });
      }
      try {
        return Promise.resolve(self._api.showRewardVideoAd({})).then(function (res) {
          var ok = !!(res && (res.rewarded || res.type === 'rewarded' || res.isRewarded));
          return { rewarded: ok, reason: ok ? 'ok' : 'dismissed' };
        }, function () { return { rewarded: false, reason: 'error' }; });
      } catch (e) { return Promise.resolve({ rewarded: false, reason: 'error' }); }
    }
  };

  global.PlayBillingAdapter = BillingAdapter;
  global.AdMobAdapter = AdMobAdapter;
  global.PlayBillingCatalog = PRODUCTS;

  /* ============================================================
     PlayStoreShell — 설정 · 상점 · 법적 고지 모달 + 오류 가드 + 뒤로가기
     ============================================================ */
  var SHELL_ID = 'ps-shell';
  var shellReady = false;
  var shellOpen = false;
  var shellBusy = false;
  var historyPushed = false;
  var errorCount = 0;
  var nativeBackWired = false;

  function esc(s) {
    return String(s === undefined || s === null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function installGuards() {
    if (!global.addEventListener) return;
    global.addEventListener('error', function (ev) {
      try {
        errorCount++;
        warn('[playstore-guard] runtime error', (ev && (ev.message || ev.error)) || ev);
      } catch (e) { /* ignore */ }
    });
    global.addEventListener('unhandledrejection', function (ev) {
      try {
        errorCount++;
        warn('[playstore-guard] unhandled rejection', ev && ev.reason);
        if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      } catch (e) { /* ignore */ }
    });
  }

  function wireNativeBack() {
    if (nativeBackWired) return;
    try {
      var Cap = global.Capacitor;
      if (!Cap || !Cap.Plugins || !Cap.Plugins.App || typeof Cap.Plugins.App.addListener !== 'function') return;
      nativeBackWired = true;
      Cap.Plugins.App.addListener('backButton', function () {
        var handled = false;
        try { handled = !!(global.__hsBack && global.__hsBack()); } catch (e) { handled = false; }
        if (!handled) {
          try {
            if (typeof Cap.Plugins.App.exitApp === 'function') Cap.Plugins.App.exitApp();
            else if (typeof Cap.Plugins.App.minimizeApp === 'function') Cap.Plugins.App.minimizeApp();
          } catch (e) { /* ignore */ }
        }
      });
    } catch (e) { warn('[playstore-guard] back wire failed', e); }
  }

  /* Android 하드웨어 뒤로가기: 열린 모달 → 게임 자체 화면(__hsBackGame) 순으로 처리 */
  function backHandler() {
    if (shellOpen) { closeShell(); return true; }
    if (typeof global.__hsBackGame === 'function') {
      try { if (global.__hsBackGame()) return true; } catch (e) { warn('[playstore-guard] __hsBackGame error', e); }
    }
    return false;
  }

  var SHELL_CSS = (function () {
    var t = CONFIG.theme || {};
    var accent = t.accent || '#5b8def';
    var accent2 = t.accent2 || accent;
    var bg = t.bg || '#0b0d18';
    var panel = t.panel || '#141826';
    var text = t.text || '#f2f4ff';
    var sub = t.sub || '#9aa4c7';
    var line = t.line || 'rgba(255,255,255,.18)';
    var font = t.font || 'system-ui, -apple-system, sans-serif';
    return [
      '#' + SHELL_ID + '{position:fixed;inset:0;z-index:2147483000;display:none;font-family:' + font + ';color:' + text + ';}',
      '#' + SHELL_ID + '.ps-on{display:block;}',
      '#' + SHELL_ID + ' .ps-backdrop{position:absolute;inset:0;background:rgba(0,0,0,.66);}',
      '#' + SHELL_ID + ' .ps-dialog{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(92vw,420px);max-height:86vh;max-height:86dvh;display:flex;flex-direction:column;background:' + panel + ';border:1px solid ' + line + ';border-radius:16px;box-shadow:0 18px 60px rgba(0,0,0,.6);overflow:hidden;}',
      '#' + SHELL_ID + ' .ps-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px 10px;border-bottom:1px solid ' + line + ';padding-top:calc(14px + env(safe-area-inset-top,0px));}',
      '#' + SHELL_ID + ' .ps-head h2{margin:0;font-size:17px;font-weight:800;color:' + accent2 + ';letter-spacing:.01em;}',
      '#' + SHELL_ID + ' .ps-sub{display:block;margin-top:3px;font-size:11px;color:' + sub + ';}',
      '#' + SHELL_ID + ' .ps-x{flex:0 0 auto;width:44px;height:44px;border:0;border-radius:12px;background:rgba(255,255,255,.06);color:' + text + ';font-size:18px;line-height:1;cursor:pointer;touch-action:manipulation;}',
      '#' + SHELL_ID + ' .ps-x:active{background:rgba(255,255,255,.16);}',
      '#' + SHELL_ID + ' .ps-mode{margin:10px 16px 0;padding:8px 10px;border-radius:10px;font-size:12px;line-height:1.4;border:1px solid ' + line + ';background:rgba(255,255,255,.04);color:' + accent2 + ';}',
      '#' + SHELL_ID + ' .ps-body{padding:10px 16px calc(16px + env(safe-area-inset-bottom,0px));overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;overscroll-behavior:contain;}',
      '#' + SHELL_ID + ' .ps-body h3{margin:12px 0 8px;font-size:12.5px;font-weight:700;color:' + sub + ';letter-spacing:.06em;}',
      '#' + SHELL_ID + ' .ps-items{display:flex;flex-direction:column;gap:8px;}',
      '#' + SHELL_ID + ' .ps-item{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);}',
      '#' + SHELL_ID + ' .ps-info{flex:1 1 auto;min-width:0;}',
      '#' + SHELL_ID + ' .ps-name{display:block;font-size:13.5px;font-weight:700;line-height:1.3;}',
      '#' + SHELL_ID + ' .ps-badge{display:inline-block;margin-left:5px;padding:1px 5px;border-radius:6px;font-size:10px;font-weight:700;color:' + bg + ';background:' + accent + ';vertical-align:1px;}',
      '#' + SHELL_ID + ' .ps-desc{display:block;margin-top:2px;font-size:11px;line-height:1.4;color:' + sub + ';}',
      '#' + SHELL_ID + ' .ps-count{display:block;margin-top:2px;font-size:10.5px;color:' + accent2 + ';}',
      '#' + SHELL_ID + ' .ps-buy{flex:0 0 auto;min-width:74px;height:40px;padding:0 10px;border:0;border-radius:10px;background:' + accent + ';color:' + bg + ';font-size:12.5px;font-weight:800;cursor:pointer;touch-action:manipulation;}',
      '#' + SHELL_ID + ' .ps-buy:disabled{opacity:.55;cursor:default;}',
      '#' + SHELL_ID + ' .ps-buy.ps-owned{background:rgba(255,255,255,.1);color:' + text + ';}',
      '#' + SHELL_ID + ' .ps-row{display:flex;gap:8px;margin-top:10px;}',
      '#' + SHELL_ID + ' .ps-btn{flex:1 1 auto;height:44px;border-radius:12px;border:1px solid ' + line + ';background:rgba(255,255,255,.06);color:' + text + ';font-size:13px;font-weight:700;cursor:pointer;touch-action:manipulation;}',
      '#' + SHELL_ID + ' .ps-btn:active{background:rgba(255,255,255,.15);}',
      '#' + SHELL_ID + ' .ps-msg{min-height:18px;margin:10px 2px 0;font-size:12px;line-height:1.45;color:' + accent2 + ';}',
      '#' + SHELL_ID + ' .ps-msg.ps-err{color:#ff8a7a;}',
      '#' + SHELL_ID + ' .ps-links{display:flex;flex-wrap:wrap;gap:8px;}',
      '#' + SHELL_ID + ' .ps-links a{flex:1 1 30%;min-height:40px;display:flex;align-items:center;justify-content:center;padding:6px 8px;border-radius:10px;border:1px solid ' + line + ';color:' + text + ';text-decoration:none;font-size:12px;font-weight:600;text-align:center;touch-action:manipulation;}',
      '#' + SHELL_ID + ' .ps-links a:active{background:rgba(255,255,255,.12);}',
      '#' + SHELL_ID + ' .ps-fine{margin:10px 0 0;font-size:10.5px;line-height:1.5;color:' + sub + ';}',
      '/* 선택적 플로팅 설정 버튼 (게임이 자체 진입 버튼을 두지 않을 때만) */',
      '#' + SHELL_ID + '-fab{position:fixed;z-index:2147482000;width:44px;height:44px;border-radius:50%;border:1px solid ' + line + ';background:' + panel + ';color:' + accent2 + ';font-size:18px;line-height:1;display:none;align-items:center;justify-content:center;cursor:pointer;touch-action:manipulation;box-shadow:0 6px 18px rgba(0,0,0,.45);opacity:.86;}',
      '#' + SHELL_ID + '-fab.ps-on{display:flex;}',
      '#' + SHELL_ID + '-fab:active{opacity:1;}'
    ].join('\n');
  })();

  function itemRowHtml(p) {
    var owned = BillingAdapter.isOwned(p.sku);
    var count = (p.type === 'consumable') ? BillingAdapter.getInventory(p.sku) : 0;
    var h = '<div class="ps-item" data-ps-sku="' + esc(p.sku) + '">';
    h += '<div class="ps-info"><span class="ps-name">' + esc(p.name) + '<em class="ps-badge">' + esc(p.badge) + '</em></span>';
    h += '<span class="ps-desc">' + esc(p.desc) + '</span>';
    if (p.type === 'consumable' && count > 0) h += '<span class="ps-count">보유 ' + count + '개</span>';
    if (p.type === 'subs' && owned) {
      try { h += '<span class="ps-count">이용 중 · ' + new Date(BillingAdapter.getSubscriptionUntil(p.sku)).toLocaleDateString() + '까지</span>'; } catch (e) { h += '<span class="ps-count">이용 중</span>'; }
    }
    h += '</div>';
    if (owned && p.type !== 'consumable') {
      h += '<button class="ps-buy ps-owned" type="button" disabled>보유</button>';
    } else {
      h += '<button class="ps-buy" type="button" data-ps-buy="' + esc(p.sku) + '"' + (shellBusy ? ' disabled' : '') + '>' + esc(p.priceText) + '</button>';
    }
    h += '</div>';
    return h;
  }

  function buildShell() {
    if (!hasDOM || doc.getElementById(SHELL_ID)) return;
    var style = doc.createElement('style');
    style.id = SHELL_ID + '-css';
    style.textContent = SHELL_CSS;
    (doc.head || doc.documentElement).appendChild(style);

    var root = doc.createElement('div');
    root.id = SHELL_ID;
    root.setAttribute('role', 'presentation');
    root.innerHTML =
      '<div class="ps-backdrop" data-ps="close"></div>' +
      '<section class="ps-dialog" role="dialog" aria-modal="true" aria-labelledby="ps-title">' +
        '<header class="ps-head"><div><h2 id="ps-title">설정 · 상점</h2><span class="ps-sub">' + esc(CONFIG.name) + '</span></div>' +
        '<button class="ps-x" type="button" data-ps="close" aria-label="닫기">✕</button></header>' +
        '<div class="ps-mode" id="ps-mode"></div>' +
        '<div class="ps-body">' +
          '<h3>스토어 상품</h3>' +
          '<div class="ps-items" id="ps-items"></div>' +
          '<div class="ps-row"><button class="ps-btn" type="button" data-ps="restore">구매 복원</button></div>' +
          '<p class="ps-msg" id="ps-msg" role="status" aria-live="polite"></p>' +
          '<h3>법적 고지 · 고객지원</h3>' +
          '<div class="ps-links">' +
            '<a href="./privacy.html">개인정보처리방침</a>' +
            '<a href="./terms.html">이용약관</a>' +
            '<a href="./support.html">고객지원 · FAQ</a>' +
          '</div>' +
          '<p class="ps-fine" id="ps-fine"></p>' +
        '</div>' +
      '</section>';
    (doc.body || doc.documentElement).appendChild(root);

    if (CONFIG.fab) {
      var fab = doc.createElement('button');
      fab.id = SHELL_ID + '-fab';
      fab.type = 'button';
      fab.setAttribute('aria-label', '설정 및 상점 열기');
      fab.textContent = '⚙';
      fab.addEventListener('click', function () { openShell(); });
      (doc.body || doc.documentElement).appendChild(fab);
    }

    root.addEventListener('click', function (ev) {
      var t = ev && ev.target;
      while (t && t !== root && !(t.getAttribute && (t.getAttribute('data-ps') || t.getAttribute('data-ps-buy')))) t = t.parentNode;
      if (!t || t === root) return;
      var buy = t.getAttribute('data-ps-buy');
      if (buy) { doPurchase(buy); return; }
      var act = t.getAttribute('data-ps');
      if (act === 'close') { closeShell(); return; }
      if (act === 'restore') { doRestore(); return; }
    });

    if (global.addEventListener) {
      global.addEventListener('popstate', function () {
        if (shellOpen && historyPushed) { historyPushed = false; hideShell(); }
      });
    }
    BillingAdapter.onChange(function () { if (shellOpen) refreshShell(null); });
  }

  function setMsg(text, isErr) {
    if (!hasDOM) return;
    var m = doc.getElementById('ps-msg');
    if (!m) return;
    m.textContent = text || '';
    m.className = 'ps-msg' + (isErr ? ' ps-err' : '');
  }

  function refreshShell(keepMsg) {
    if (!hasDOM) return;
    var items = doc.getElementById('ps-items');
    var mode = doc.getElementById('ps-mode');
    var fine = doc.getElementById('ps-fine');
    if (mode) mode.textContent = BillingAdapter.getProviderLabel();
    if (items) {
      var h = '';
      for (var i = 0; i < PRODUCTS.length; i++) h += itemRowHtml(PRODUCTS[i]);
      items.innerHTML = h;
    }
    if (fine) {
      var adTxt = AdMobAdapter.isAdFree() ? '광고 제거 적용됨' : (AdMobAdapter.provider === 'admob-native' ? '광고 표시 가능' : '광고 없음 · 미리보기');
      fine.textContent = '광고 상태: ' + adTxt + ' · ' + (BillingAdapter.isVirtual()
        ? '체험 모드에서는 실제 요금이 청구되지 않으며, 결제창이 열리지 않습니다.'
        : '결제는 Google Play 계정으로 청구됩니다. 구독은 Play 스토어에서 언제든 해지할 수 있습니다.');
    }
    if (keepMsg !== undefined && keepMsg !== null) setMsg(keepMsg, false);
  }

  function showShell() {
    if (!hasDOM) return;
    var root = doc.getElementById(SHELL_ID);
    if (!root) { buildShell(); root = doc.getElementById(SHELL_ID); }
    if (!root) return;
    root.className = 'ps-on';
    root.style.display = 'block';
    shellOpen = true;
    BillingAdapter.reload();
    refreshShell('');
  }
  function hideShell() {
    if (!hasDOM) return;
    var root = doc.getElementById(SHELL_ID);
    if (root) { root.className = ''; root.style.display = 'none'; }
    shellOpen = false;
    shellBusy = false;
  }
  function openShell() {
    if (!hasDOM) return;
    if (shellOpen) return;
    showShell();
    try {
      if (global.history && typeof global.history.pushState === 'function') {
        global.history.pushState({ psModal: 1 }, '');
        historyPushed = true;
      }
    } catch (e) { historyPushed = false; }
  }
  function closeShell() {
    if (!shellOpen) return;
    var pushed = historyPushed;
    historyPushed = false;
    hideShell();
    if (pushed) { try { if (global.history && typeof global.history.back === 'function') global.history.back(); } catch (e) { /* ignore */ } }
  }

  function doPurchase(sku) {
    if (shellBusy) return;
    shellBusy = true;
    setMsg('결제 창을 준비하고 있습니다…', false);
    refreshShell();
    BillingAdapter.purchase(sku).then(function (res) {
      shellBusy = false;
      refreshShell();
      setMsg((res && res.message) || (res && res.ok ? '구매가 완료되었습니다.' : '구매하지 못했습니다.'), !(res && res.ok));
    }, function () {
      shellBusy = false;
      refreshShell();
      setMsg('구매를 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.', true);
    });
  }

  function doRestore() {
    if (shellBusy) return;
    shellBusy = true;
    setMsg('구매 내역을 확인하고 있습니다…', false);
    BillingAdapter.restorePurchases().then(function (res) {
      shellBusy = false;
      refreshShell();
      setMsg((res && res.message) || (res && res.ok ? '구매 복원이 완료되었습니다.' : '구매 복원에 실패했습니다.'), !(res && res.ok));
    }, function () {
      shellBusy = false;
      refreshShell();
      setMsg('구매 복원에 실패했습니다. 잠시 후 다시 시도해 주세요.', true);
    });
  }

  var Shell = {
    id: SHELL_ID,
    init: function () {
      if (shellReady) return this;
      shellReady = true;
      installGuards();
      wireNativeBack();
      BillingAdapter.init();
      AdMobAdapter.init();
      buildShell();
      return this;
    },
    open: openShell,
    close: closeShell,
    isOpen: function () { return shellOpen; },
    refresh: function () { if (shellOpen) refreshShell(); },
    setFabVisible: function (on) {
      if (!hasDOM) return;
      var fab = doc.getElementById(SHELL_ID + '-fab');
      if (fab) fab.className = on ? 'ps-on' : '';
    },
    errorCount: function () { return errorCount; }
  };
  global.PlayStoreShell = Shell;
  global.__hsBack = backHandler;

  /* ---------- 부트 ---------- */
  if (hasDOM) {
    if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', function () { Shell.init(); });
    else Shell.init();
  } else {
    installGuards();
    BillingAdapter.init();
    AdMobAdapter.init();
  }
})(typeof window !== 'undefined' ? window : globalThis);
