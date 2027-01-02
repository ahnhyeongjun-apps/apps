/* 이야기 성경 66권 — 서비스 워커 (앱 셸 오프라인 캐시)
 *
 * · 설치 시 앱 셸(HTML·매니페스트·아이콘·수채화 일러스트 26장)을 캐시해 인터넷 없이도 이야기 성경을 읽을 수 있습니다.
 * · 페이지(index.html)는 "네트워크 우선 → 실패 시 캐시"라서 새 버전이 올라오면 바로 반영됩니다.
 * · 아이콘·일러스트 같은 정적 파일은 "캐시 우선 + 뒤에서 갱신"이고, 처음 본 파일도 런타임 캐시에 들어갑니다.
 * · 파일을 크게 바꿨다면 아래 CACHE_VERSION의 숫자를 올려 주세요. (현재: v14-playstore — 15차 본문 자동 스크롤 읽기 모드·감정/상황별 오늘의 구절 추천·신·구약 66권 진행 대시보드 포함)
 */
const CACHE_PREFIX = 'story-bible-';
const CACHE_VERSION = 'v14-playstore';
const CACHE_NAME = CACHE_PREFIX + CACHE_VERSION;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './play-billing.js',
  './privacy.html',
  './terms.html',
  './support.html',
  './images/cover.jpg',
  './images/nt_acts.jpg',
  './images/nt_epistles_reader.jpg',
  './images/nt_letters.jpg',
  './images/nt_miracle.jpg',
  './images/nt_nativity.jpg',
  './images/nt_parable.jpg',
  './images/nt_resurrection.jpg',
  './images/nt_revelation.jpg',
  './images/ot_creation.jpg',
  './images/ot_daniel.jpg',
  './images/ot_david.jpg',
  './images/ot_esther.jpg',
  './images/ot_exodus.jpg',
  './images/ot_isaiah.jpg',
  './images/ot_jericho.jpg',
  './images/ot_job.jpg',
  './images/ot_jonah.jpg',
  './images/ot_judges.jpg',
  './images/ot_nehemiah.jpg',
  './images/ot_prophets.jpg',
  './images/ot_psalms.jpg',
  './images/ot_ruth.jpg',
  './images/ot_tabernacle.jpg',
  './images/ot_temple.jpg',
  './images/ot_wisdom.jpg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        // 이전 버전의 캐시 정리 (이 앱의 캐시만 건드립니다)
        if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) {
          return caches.delete(key);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;

  // 1) 페이지 이동: 네트워크 우선 → 오프라인이면 캐시된 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put('./index.html', copy).catch(function () {});
          });
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          if (hit) return hit;
          return caches.match('./index.html');
        }).then(function (hit) {
          return hit || caches.match('./');
        }).then(function (hit) {
          if (hit) return hit;
          return new Response('<meta charset="utf-8"><p>오프라인 상태예요. 인터넷에 연결한 뒤 다시 열어 주세요.</p>', {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' }
          });
        });
      })
    );
    return;
  }

  // 2) 정적 파일(아이콘·일러스트 등): 캐시 우선, 뒤에서 최신 파일로 갱신 (처음 본 파일도 런타임 캐시)
  event.respondWith(
    caches.match(req).then(function (hit) {
      const network = fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy).catch(function () {});
          });
        }
        return res;
      }).catch(function () {
        return hit;
      });
      return hit || network;
    })
  );
});
