/*! play-billing.js — Google Play 결제 · AdMob 공통 어댑터 (웹 미리보기용 virtual provider 포함)
 *  앱: 인연의 결 (kr.maker.inyeongyeol) · 버전 1.0.0
 *  ---------------------------------------------------------------------------
 *  window.PlayBillingAdapter
 *    · init()               결제 준비. Promise<{ok, provider, entitlements}>
 *    · getProducts()        Promise<[{sku, type, title, priceLabel, priceKrw, desc, owned}]>
 *    · purchase(sku)        Promise<{ok, sku, provider, virtual, entitlements, error?}>
 *    · restorePurchases()   Promise<{ok, provider, entitlements, restored}>
 *    · isEntitled(sku)      boolean — 이 기기에서 해당 혜택을 보유하고 있는지
 *  window.AdMobAdapter
 *    · init() / showBanner() / hideBanner() / showRewarded() / isAdFree()
 *
 *  ■ 실제 스토어 빌드에서 연결할 플러그인 (README-BUILD.md 참고)
 *    A) @capgo/native-purchases  →  Capacitor.Plugins.NativePurchases
 *       npm i @capgo/native-purchases && npx cap sync android
 *       사용 API: getPurchases() / purchaseProduct({productIdentifier}) / restorePurchases()
 *    B) cordova-plugin-purchase  →  window.CdvPurchase.store
 *       사용 API: store.ready(cb) / store.order(sku) / store.restore()
 *    위 플러그인이 없는 웹·PWA·미리보기에서는 provider: 'virtual' 로 동작하며,
 *    구매 버튼을 누르면 실제 결제 없이 이 기기의 localStorage 에만 혜택이 기록된다.
 *    (화면에는 항상 "체험 모드 · 실제 결제 연동 전" 이라고 표시된다.)
 *  ■ 중요 — 이 시제품은 실제 결제·서버 영수증 검증이 없다.
 *    실서비스 출시 전에는 Google Play Billing + 서버 측 영수증 검증(Google Play Developer API)이
 *    반드시 필요하며, 그 전까지 모든 구매는 '체험 모드(virtual)'로만 동작한다.
 *  ■ 광고
 *    이 앱은 광고를 표시하지 않는다. AdMobAdapter 는 다른 앱과 같은 인터페이스를 맞추기 위한
 *    안전한 no-op 이며, AD_BANNER_ID 가 비어 있어 어떤 광고도 요청하지 않는다.
 *  ■ 이 파일은 외부로 아무 요청도 보내지 않는다. alert/confirm/prompt 도 쓰지 않는다.
 */
(function (global) {
  'use strict';

  var APP_ID = 'kr.maker.inyeongyeol';
  var APP_VERSION = '1.0.0';
  var STORAGE_KEY = 'pb:entitlements:' + APP_ID;
  var AD_BANNER_ID = '';   /* [AdMob 배너 광고 단위 ID] 로 교체 (비어 있으면 광고 미표시) */
  var AD_REWARDED_ID = '';                 /* 필요할 때 [AdMob 보상형 광고 단위 ID] 로 교체 */

  var PRODUCTS = [
  {
    "sku": "vip_silver_monthly",
    "type": "subs",
    "title": "실버 멤버십 (월)",
    "price_krw": 29000,
    "price_label": "₩29,000 / 월 (예시)",
    "desc": "관심 보내기 무제한 · 읽음 확인 · 가치관 상세 필터 · 슈퍼 하트 월 2개"
  },
  {
    "sku": "vip_gold_monthly",
    "type": "subs",
    "title": "골드 VIP 멤버십 (월)",
    "price_krw": 59000,
    "price_label": "₩59,000 / 월 (예시)",
    "desc": "실버 혜택 전체 · 슈퍼 하트 월 5개 · 매칭 우선 노출 · 프리미엄 프로필 배지"
  },
  {
    "sku": "hearts_10",
    "type": "inapp",
    "title": "하트 10개",
    "price_krw": 3900,
    "price_label": "₩3,900 (예시)",
    "desc": "관심 보내기 1회에 하트 1개를 사용합니다. 하트 10개를 충전합니다."
  },
  {
    "sku": "hearts_30",
    "type": "inapp",
    "title": "하트 30개 (+5 보너스)",
    "price_krw": 9900,
    "price_label": "₩9,900 (예시)",
    "desc": "하트 30개와 보너스 5개, 모두 35개를 충전합니다."
  },
  {
    "sku": "hearts_100",
    "type": "inapp",
    "title": "하트 100개 (+슈퍼 하트 3개)",
    "price_krw": 29000,
    "price_label": "₩29,000 (예시)",
    "desc": "하트 100개와 즉시 매칭되는 슈퍼 하트 3개를 함께 충전합니다."
  },
  {
    "sku": "premium_badge",
    "type": "inapp",
    "title": "프리미엄 프로필 배지",
    "price_krw": 4900,
    "price_label": "₩4,900 (영구 · 예시)",
    "desc": "내 프로필 카드에 금테 '프리미엄' 배지를 영구히 표시합니다."
  }
];

  /* sku 를 보유했을 때 열리는 혜택 목록. (예: pro_pass 를 사면 remove_ads 혜택도 함께 열림) */
  var ENTITLEMENTS = {
  "vip_silver_monthly": [
    "vip_silver_monthly"
  ],
  "vip_gold_monthly": [
    "vip_gold_monthly"
  ],
  "hearts_10": [
    "hearts_10"
  ],
  "hearts_30": [
    "hearts_30"
  ],
  "hearts_100": [
    "hearts_100"
  ],
  "premium_badge": [
    "premium_badge"
  ]
}

  var state = { provider: 'virtual', ready: false };
  var owned = readOwned();

  function logWarn() {
    try { if (global.console && typeof console.warn === 'function') console.warn.apply(console, arguments); } catch (e) {}
  }

  function readOwned() {
    try {
      var ls = global.localStorage;
      if (!ls) return [];
      var raw = ls.getItem(STORAGE_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      var out = [];
      for (var i = 0; i < arr.length; i++) {
        var s = arr[i];
        if (typeof s === 'string' && !findProduct(s)) continue; /* 모르는 sku 는 버린다 */
        if (typeof s === 'string' && out.indexOf(s) === -1) out.push(s);
      }
      return out;
    } catch (e) {
      return [];
    }
  }

  function writeOwned(list) {
    try {
      var ls = global.localStorage;
      if (ls) ls.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) { /* 저장 공간 부족·비공개 모드 등은 조용히 무시 */ }
  }

  function findProduct(sku) {
    for (var i = 0; i < PRODUCTS.length; i++) {
      if (PRODUCTS[i].sku === sku) return PRODUCTS[i];
    }
    return null;
  }

  function emitChange(sku) {
    try {
      if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
        global.dispatchEvent(new global.CustomEvent('pb:change', {
          detail: { sku: sku || null, entitlements: owned.slice(), provider: state.provider }
        }));
      }
    } catch (e) {}
  }

  function grant(sku, silent) {
    if (!findProduct(sku)) return false;
    var changed = false;
    if (owned.indexOf(sku) === -1) {
      owned.push(sku);
      changed = true;
      writeOwned(owned);
    }
    if (changed && !silent) emitChange(sku);
    return changed;
  }

  /* ── 네이티브 결제 플러그인 감지 ───────────────────────────── */
  function detectBridge() {
    try {
      var C = global.Capacitor;
      if (C && C.Plugins) {
        if (C.Plugins.NativePurchases && typeof C.Plugins.NativePurchases.purchaseProduct === 'function') {
          return { kind: 'native-purchases', api: C.Plugins.NativePurchases };
        }
      }
      if (global.CdvPurchase && global.CdvPurchase.store) {
        return { kind: 'cordova-plugin-purchase', store: global.CdvPurchase.store };
      }
    } catch (e) {}
    return null;
  }

  function extractSkus(res) {
    var out = [];
    try {
      var list = res && (res.purchases || res.transactions || res.items || res.data || res);
      if (!Array.isArray(list)) list = [];
      for (var i = 0; i < list.length; i++) {
        var it = list[i] || {};
        var sku = it.productIdentifier || it.productId || it.sku || it.id || it.identifier;
        if (typeof sku === 'string' && sku) out.push(sku);
      }
    } catch (e) {}
    return out;
  }

  function isEntitled(sku) {
    if (typeof sku !== 'string' || !sku) return false;
    var need = ENTITLEMENTS[sku] || [sku];
    for (var i = 0; i < need.length; i++) {
      if (owned.indexOf(need[i]) !== -1) return true;
    }
    return false;
  }

  function getProducts() {
    var list = [];
    for (var i = 0; i < PRODUCTS.length; i++) {
      var p = PRODUCTS[i];
      list.push({
        sku: p.sku, type: p.type, title: p.title, priceKrw: p.priceKrw,
        priceLabel: p.priceLabel, desc: p.desc, owned: isEntitled(p.sku)
      });
    }
    return Promise.resolve(list);
  }

  function init() {
    var bridge = detectBridge();
    state.ready = true;
    if (!bridge) {
      state.provider = 'virtual';
      return Promise.resolve({ ok: true, provider: 'virtual', entitlements: owned.slice() });
    }
    state.provider = bridge.kind;
    if (bridge.kind === 'native-purchases') {
      var call = null;
      try { call = typeof bridge.api.getPurchases === 'function' ? bridge.api.getPurchases() : null; } catch (e) { call = null; }
      if (call && typeof call.then === 'function') {
        return call.then(function (res) {
          var skus = extractSkus(res);
          for (var i = 0; i < skus.length; i++) grant(skus[i], true);
          emitChange(null);
          return { ok: true, provider: 'native-purchases', entitlements: owned.slice() };
        }, function (err) {
          logWarn('[PlayBilling] init: getPurchases failed', err);
          return { ok: false, provider: 'native-purchases', entitlements: owned.slice() };
        });
      }
      return Promise.resolve({ ok: true, provider: 'native-purchases', entitlements: owned.slice() });
    }
    /* cordova-plugin-purchase */
    try {
      var st = bridge.store;
      if (st && typeof st.ready === 'function') {
        st.ready(function () {
          try {
            if (st.products) {
              for (var j = 0; j < PRODUCTS.length; j++) {
                var pr = st.products[PRODUCTS[j].sku];
                if (pr && pr.owned) grant(PRODUCTS[j].sku, true);
              }
            }
            emitChange(null);
          } catch (e) {}
        });
      }
    } catch (e) { logWarn('[PlayBilling] cordova store.ready failed', e); }
    return Promise.resolve({ ok: true, provider: 'cordova-plugin-purchase', entitlements: owned.slice() });
  }

  function purchase(sku) {
    sku = String(sku || '');
    if (!findProduct(sku)) return Promise.resolve({ ok: false, error: 'unknown_sku', sku: sku, entitlements: owned.slice() });
    var bridge = detectBridge();
    if (bridge && bridge.kind === 'native-purchases') {
      var req = null;
      try { req = bridge.api.purchaseProduct({ productIdentifier: sku }); }
      catch (e) {
        logWarn('[PlayBilling] purchaseProduct failed', e);
        return Promise.resolve({ ok: false, provider: 'native-purchases', sku: sku, error: 'bridge_error', entitlements: owned.slice() });
      }
      return Promise.resolve(req).then(function () {
        grant(sku);
        return { ok: true, provider: 'native-purchases', sku: sku, virtual: false, entitlements: owned.slice() };
      }, function (err) {
        return { ok: false, provider: 'native-purchases', sku: sku, error: 'purchase_failed', message: String((err && err.message) || err || ''), entitlements: owned.slice() };
      });
    }
    if (bridge && bridge.kind === 'cordova-plugin-purchase') {
      try {
        bridge.store.order(sku);
        return Promise.resolve({ ok: true, provider: 'cordova-plugin-purchase', sku: sku, virtual: false, pending: true, entitlements: owned.slice() });
      } catch (e) {
        return Promise.resolve({ ok: false, provider: 'cordova-plugin-purchase', sku: sku, error: 'bridge_error', entitlements: owned.slice() });
      }
    }
    /* 체험 모드(virtual): 실제 결제 없이 이 기기에만 혜택을 켠다 */
    grant(sku);
    return Promise.resolve({ ok: true, provider: 'virtual', sku: sku, virtual: true, entitlements: owned.slice() });
  }

  function restorePurchases() {
    var bridge = detectBridge();
    if (bridge && bridge.kind === 'native-purchases') {
      var first = null;
      try { first = typeof bridge.api.restorePurchases === 'function' ? bridge.api.restorePurchases() : null; } catch (e) { first = null; }
      var fetchOwned = function () {
        try { return typeof bridge.api.getPurchases === 'function' ? bridge.api.getPurchases() : null; } catch (e) { return null; }
      };
      return Promise.resolve(first).then(fetchOwned, fetchOwned).then(function (res) {
        var skus = extractSkus(res);
        for (var i = 0; i < skus.length; i++) grant(skus[i], true);
        emitChange(null);
        return { ok: true, provider: 'native-purchases', entitlements: owned.slice(), restored: owned.length };
      }, function (err) {
        logWarn('[PlayBilling] restorePurchases failed', err);
        return { ok: false, provider: 'native-purchases', error: String((err && err.message) || err || ''), entitlements: owned.slice(), restored: owned.length };
      });
    }
    if (bridge && bridge.kind === 'cordova-plugin-purchase') {
      try { bridge.store.restore(); } catch (e) {}
      return Promise.resolve({ ok: true, provider: 'cordova-plugin-purchase', entitlements: owned.slice(), restored: owned.length, pending: true });
    }
    return Promise.resolve({ ok: true, provider: 'virtual', entitlements: owned.slice(), restored: owned.length });
  }

  var PlayBillingAdapter = {
    appId: APP_ID,
    version: APP_VERSION,
    products: PRODUCTS,
    init: init,
    getProducts: getProducts,
    purchase: purchase,
    restorePurchases: restorePurchases,
    isEntitled: isEntitled,
    getOwned: function () { return owned.slice(); },
    getProvider: function () { return state.provider; }
  };

  /* ── AdMob 어댑터 (광고가 없거나 광고 제거 혜택이 있으면 안전한 no-op) ── */
  function admobPlugin() {
    try {
      var C = global.Capacitor;
      if (C && C.Plugins && C.Plugins.AdMob) return C.Plugins.AdMob;
    } catch (e) {}
    return null;
  }

  function asPromise(value) {
    if (value && typeof value.then === 'function') return value;
    return Promise.resolve(value);
  }

  var AdMobAdapter = {
    provider: 'none',
    init: function () {
      var plugin = admobPlugin();
      AdMobAdapter.provider = plugin ? 'capacitor-admob' : 'none';
      if (!plugin) return Promise.resolve({ ok: true, provider: 'none', adFree: isEntitled('remove_ads') });
      if (isEntitled('remove_ads')) {
        try { if (typeof plugin.hideBanner === 'function') plugin.hideBanner(); } catch (e) {}
        return Promise.resolve({ ok: true, provider: 'capacitor-admob', adFree: true });
      }
      if (typeof plugin.initialize === 'function') {
        try {
          return asPromise(plugin.initialize()).then(function () {
            return { ok: true, provider: 'capacitor-admob', adFree: false };
          }, function () {
            return { ok: false, provider: 'capacitor-admob', adFree: false };
          });
        } catch (e) {}
      }
      return Promise.resolve({ ok: true, provider: 'capacitor-admob', adFree: false });
    },
    showBanner: function () {
      if (isEntitled('remove_ads')) return Promise.resolve({ shown: false, reason: 'ad_free' });
      var plugin = admobPlugin();
      if (!plugin || typeof plugin.showBanner !== 'function') return Promise.resolve({ shown: false, reason: 'unavailable' });
      if (!AD_BANNER_ID) return Promise.resolve({ shown: false, reason: 'no_ad_unit_id' });
      try {
        return asPromise(plugin.showBanner({ adId: AD_BANNER_ID, position: 'BOTTOM_CENTER' })).then(function () {
          return { shown: true, provider: 'capacitor-admob' };
        }, function (err) {
          logWarn('[AdMob] showBanner failed', err);
          return { shown: false, reason: 'error' };
        });
      } catch (e) {
        return Promise.resolve({ shown: false, reason: 'error' });
      }
    },
    hideBanner: function () {
      var plugin = admobPlugin();
      if (!plugin || typeof plugin.hideBanner !== 'function') return Promise.resolve({ hidden: false, reason: 'unavailable' });
      try {
        return asPromise(plugin.hideBanner()).then(function () { return { hidden: true }; }, function () { return { hidden: false, reason: 'error' }; });
      } catch (e) {
        return Promise.resolve({ hidden: false, reason: 'error' });
      }
    },
    showRewarded: function () {
      if (isEntitled('remove_ads')) return Promise.resolve({ shown: false, reason: 'ad_free' });
      var plugin = admobPlugin();
      if (!plugin || typeof plugin.showRewardVideoAd !== 'function') return Promise.resolve({ shown: false, reason: 'unavailable' });
      if (!AD_REWARDED_ID) return Promise.resolve({ shown: false, reason: 'no_ad_unit_id' });
      try {
        return asPromise(plugin.showRewardVideoAd({ adId: AD_REWARDED_ID })).then(function (res) {
          return { shown: true, rewarded: Boolean(res && res.rewarded) };
        }, function () {
          return { shown: false, reason: 'error' };
        });
      } catch (e) {
        return Promise.resolve({ shown: false, reason: 'error' });
      }
    },
    isAdFree: function () { return isEntitled('remove_ads'); }
  };

  global.PlayBillingAdapter = PlayBillingAdapter;
  global.AdMobAdapter = AdMobAdapter;

  try {
    if (typeof global.addEventListener === 'function') {
      /* 혜택이 바뀌면(구매·복원) 광고 상태를 다시 맞춘다 */
      global.addEventListener('pb:change', function () {
        if (isEntitled('remove_ads')) {
          try { AdMobAdapter.hideBanner(); } catch (e) {}
        }
      });
    }
  } catch (e) {}
})(typeof window !== 'undefined' ? window : this);
