/* 아덴 크로니클 — 서비스 워커 (앱 셸 오프라인 캐시) · Play Store 빌드 v18-playstore
 *
 * · 설치는 https / localhost 웹 호스팅에서만 조용히 등록된다. (Capacitor 앱 번들에서는 등록 안 함)
 * · 설치 시 앱 셸(HTML·매니페스트·아이콘·법적 고지 페이지)을 캐시해 인터넷 없이도 게임을 열 수 있습니다.
 * · 모든 HTML 문서 이동은 "네트워크 우선 → 실패 시 같은 경로의 캐시"이며,
 *   캐시는 요청한 경로 그대로 저장한다. (다른 페이지가 index.html 캐시를 덮어쓰지 않음)
 * · 아이콘 같은 정적 파일은 "캐시 우선 + 뒤에서 갱신"입니다.
 * · 파일을 크게 바꿨다면 아래 CACHE_VERSION을 올려 주세요.
 */
const CACHE_PREFIX = 'aden-chronicle-';
const CACHE_VERSION = 'v18-playstore';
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
  './art/title-knight.jpg',
  './art/class-knight.jpg',
  './art/class-elf.jpg',
  './art/class-mage.jpg',
  './art/sprite-knight.png',
  './art/sprite-elf.png',
  './art/sprite-mage.png',
  './art/sprite-knight-walk.png',
  './art/sprite-elf-walk.png',
  './art/sprite-mage-walk.png',
  './art/sprite-knight-back.png',
  './art/sprite-elf-back.png',
  './art/sprite-mage-back.png',
  './art/sprite-knight-front.png',
  './art/sprite-elf-front.png',
  './art/sprite-mage-front.png',
  './art/mon-slime.png',
  './art/mon-slime-walk.png',
  './art/mon-goblin.png',
  './art/mon-goblin-walk.png',
  './art/mon-orc_warrior.png',
  './art/mon-orc_warrior-walk.png',
  './art/mon-skeleton.png',
  './art/mon-skeleton-walk.png',
  './art/mon-werewolf.png',
  './art/mon-werewolf-walk.png',
  './art/mon-dark_elf_scout.png',
  './art/mon-dark_elf_scout-walk.png',
  './art/mon-zombie.png',
  './art/mon-zombie-walk.png',
  './art/mon-ghoul.png',
  './art/mon-ghoul-walk.png',
  './art/mon-lich.png',
  './art/mon-lich-walk.png',
  './art/mon-hellhound.png',
  './art/mon-hellhound-walk.png',
  './art/mon-ogre.png',
  './art/mon-ogre-walk.png',
  './art/mon-flame_golem.png',
  './art/mon-flame_golem-walk.png',
  './art/mon-death_knight.png',
  './art/mon-death_knight-walk.png',
  './art/mon-succubus.png',
  './art/mon-succubus-walk.png',
  './art/mon-balrog.png',
  './art/mon-balrog-walk.png',
  './art/boss-orc_chief.png',
  './art/boss-orc_chief-walk.png',
  './art/boss-forest_guardian.png',
  './art/boss-forest_guardian-walk.png',
  './art/boss-tomb_lord.png',
  './art/boss-tomb_lord-walk.png',
  './art/boss-ifrit.png',
  './art/boss-ifrit-walk.png',
  './art/boss-dark_emperor.png',
  './art/boss-dark_emperor-walk.png'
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

  // 1) 페이지 이동(HTML 문서): 네트워크 우선 → 오프라인이면 같은 경로의 캐시 → index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (res) {
        if (res && res.ok && (res.type === 'basic' || res.type === 'default')) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy).catch(function () {});
          });
        }
        return res;
      }).catch(function () {
        return caches.match(req, { ignoreSearch: true }).then(function (hit) {
          if (hit) return hit;
          return caches.match('./index.html');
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

  // 2) 정적 파일(스크립트·아이콘 등): 캐시 우선, 뒤에서 최신 파일로 갱신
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
