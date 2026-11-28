// ApexStream Web / PWA Client — Autonomous Engine

// Fallback & API Endpoints
const PIPED_BASE = 'https://api.piped.private.coffee';
const INVIDIOUS_MIRRORS = [
  'https://invidious.projectsegfau.lt',
  'https://invidious.slipfox.xyz',
  'https://yt.chocolatemoo53.com',
  'https://invidious.nerdvpn.de'
];
const CORS_PROXY = 'https://corsproxy.io/?url=';

// DOM Elements
const feedContainer = document.getElementById('feedContainer');
const searchInput = document.getElementById('searchInput');
const btnSearch = document.getElementById('btnSearch');
const chipsContainer = document.getElementById('chipsContainer');
const playerModal = document.getElementById('playerModal');
const mainIframe = document.getElementById('mainIframe');
const mainVideo = document.getElementById('mainVideo');
const btnClosePlayer = document.getElementById('btnClosePlayer');
const btnShareVideo = document.getElementById('btnShareVideo');
const btnDownloadAudio = document.getElementById('btnDownloadAudio');
const btnPip = document.getElementById('btnPip');
const playerTitle = document.getElementById('playerTitle');
const playerChannel = document.getElementById('playerChannel');
const playerStats = document.getElementById('playerStats');
const playerAvatar = document.getElementById('playerAvatar');
const relatedContainer = document.getElementById('relatedContainer');
const btnRefresh = document.getElementById('btnRefresh');
const homeLogo = document.getElementById('homeLogo');
const iosBanner = document.getElementById('iosBanner');
const btnCloseBanner = document.getElementById('btnCloseBanner');

// Current State
let currentCategory = 'trending';
let activeVideo = null;

// Initialize PWA Service Worker
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js')
    .then(() => console.log('ApexStream SW Registered'))
    .catch((err) => console.log('SW Registration failed:', err));
}

// iOS Standalone Detection
const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent.toLowerCase());
const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
if (isIos && !isStandalone) {
  if (localStorage.getItem('hideIosBanner') !== 'true') {
    iosBanner.style.display = 'flex';
  }
}
btnCloseBanner.addEventListener('click', () => {
  iosBanner.style.display = 'none';
  localStorage.setItem('hideIosBanner', 'true');
});

// Category Search Queries
const CATEGORY_QUERIES = {
  trending: null,
  music: 'musica tendencias oficial',
  gaming: 'videojuegos gameplay tendencias',
  movies: 'trailers de peliculas oficiales',
  news: 'noticias en vivo resumen'
};

// Event Listeners
homeLogo.addEventListener('click', () => {
  setActiveChip('trending');
  loadFeed('trending');
});
btnRefresh.addEventListener('click', () => loadFeed(currentCategory));

btnSearch.addEventListener('click', handleSearch);
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleSearch();
});

chipsContainer.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const cat = chip.dataset.cat;
  setActiveChip(cat);
  loadFeed(cat);
});

function setActiveChip(cat) {
  currentCategory = cat;
  document.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('active', c.dataset.cat === cat);
  });
}

// Close Video Modal
btnClosePlayer.addEventListener('click', () => {
  playerModal.classList.remove('open');
  if (mainIframe) mainIframe.src = '';
  if (mainVideo) {
    mainVideo.pause();
    mainVideo.src = '';
  }
});

// Share Action
if (btnShareVideo) {
  btnShareVideo.addEventListener('click', async () => {
    if (!activeVideo) return;
    const shareUrl = `https://youtu.be/${activeVideo.videoId}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: activeVideo.title,
          text: `Mira "${activeVideo.title}" en ApexStream`,
          url: shareUrl
        });
      } catch (e) {
        // user cancelled or failed
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareUrl);
        showToast('Enlace copiado al portapapeles');
      } catch (e) {
        prompt('Copia el enlace del video:', shareUrl);
      }
    }
  });
}

// Download Audio Action
if (btnDownloadAudio) {
  btnDownloadAudio.addEventListener('click', () => {
    if (!activeVideo) return;
    window.open(`https://cobalt.tools/#${encodeURIComponent('https://youtu.be/' + activeVideo.videoId)}`, '_blank');
  });
}

// Picture-in-Picture
if (btnPip) {
  btnPip.addEventListener('click', async () => {
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (mainVideo && mainVideo.src && mainVideo.requestPictureInPicture) {
        await mainVideo.requestPictureInPicture();
      } else {
        showToast('PiP activo en el reproductor integrado');
      }
    } catch (err) {
      console.log('PiP handler:', err);
    }
  });
}

// Universal Normalizer for Videos
function normalizeVideo(v) {
  if (!v) return null;
  let id = v.videoId;
  if (!id && v.url) {
    const match = v.url.match(/v=([a-zA-Z0-9_-]{11})/);
    if (match) id = match[1];
    else if (v.url.startsWith('/watch?v=')) id = v.url.replace('/watch?v=', '');
  }
  if (!id && typeof v.id === 'string' && v.id.length === 11) {
    id = v.id;
  }
  if (!id) return null;

  let thumb = v.thumbnail;
  if (!thumb && v.videoThumbnails && v.videoThumbnails.length) {
    thumb = v.videoThumbnails[v.videoThumbnails.length - 1].url;
  }
  if (!thumb) thumb = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

  return {
    videoId: id,
    title: v.title || 'Video sin título',
    author: v.uploaderName || v.author || 'YouTube',
    thumbnail: thumb,
    duration: v.duration || v.lengthSeconds || 0,
    views: v.views || v.viewCount || 0,
    publishedText: v.uploadedDate || v.publishedText || ''
  };
}

// Load Feed with 3-tier Fallback
async function loadFeed(category) {
  showSpinner();
  try {
    let videos = [];
    const query = CATEGORY_QUERIES[category];

    // Tier 1: Piped API (CORS natively enabled)
    try {
      if (!query) {
        const res = await fetchWithTimeout(`${PIPED_BASE}/trending?region=US`, 6000);
        if (res.ok) {
          const raw = await res.json();
          videos = raw.map(normalizeVideo).filter(Boolean);
        }
      } else {
        const res = await fetchWithTimeout(`${PIPED_BASE}/search?q=${encodeURIComponent(query)}&filter=all`, 6000);
        if (res.ok) {
          const raw = await res.json();
          const items = raw.items || raw;
          videos = items.map(normalizeVideo).filter(Boolean);
        }
      }
    } catch (e1) {
      console.warn('Piped API tier failed:', e1);
    }

    // Tier 2: Invidious via CORS Proxy
    if (!videos.length) {
      for (const mirror of INVIDIOUS_MIRRORS) {
        try {
          const targetUrl = query
            ? `${mirror}/api/v1/search?q=${encodeURIComponent(query)}&type=video`
            : `${mirror}/api/v1/trending`;
          const proxyUrl = `${CORS_PROXY}${encodeURIComponent(targetUrl)}`;
          const res = await fetchWithTimeout(proxyUrl, 7000);
          if (res.ok) {
            const raw = await res.json();
            const items = Array.isArray(raw) ? raw : (raw.items || []);
            videos = items.map(normalizeVideo).filter(Boolean);
            if (videos.length > 0) break;
          }
        } catch (e2) {
          console.warn('Invidious mirror failed:', mirror, e2);
        }
      }
    }

    // Tier 3: Local Bundled Cache (Zero-failure assurance)
    if (!videos.length) {
      try {
        const localRes = await fetch('./trending.json');
        if (localRes.ok) {
          const cached = await localRes.json();
          videos = cached.map(normalizeVideo).filter(Boolean);
          console.log('Loaded from local fallback cache');
        }
      } catch (e3) {
        console.warn('Local fallback cache failed:', e3);
      }
    }

    if (videos.length > 0) {
      renderVideos(videos, feedContainer);
    } else {
      throw new Error('No se pudo conectar con los servidores.');
    }
  } catch (err) {
    feedContainer.innerHTML = `
      <div style="grid-column: 1/-1; text-align:center; padding:40px 20px;">
        <p style="color:var(--text-secondary); margin-bottom:12px;">Error al conectar con la red: ${err.message}</p>
        <button class="action-btn" onclick="loadFeed(currentCategory);">Reintentar conexión</button>
      </div>`;
  }
}

// Search
async function handleSearch() {
  const q = searchInput.value.trim();
  if (!q) return;
  showSpinner();
  try {
    let videos = [];

    // Tier 1: Piped Search
    try {
      const res = await fetchWithTimeout(`${PIPED_BASE}/search?q=${encodeURIComponent(q)}&filter=all`, 7000);
      if (res.ok) {
        const raw = await res.json();
        const items = raw.items || raw;
        videos = items.map(normalizeVideo).filter(Boolean);
      }
    } catch (e1) {
      console.warn('Piped search failed:', e1);
    }

    // Tier 2: Invidious Search via Proxy
    if (!videos.length) {
      for (const mirror of INVIDIOUS_MIRRORS) {
        try {
          const targetUrl = `${mirror}/api/v1/search?q=${encodeURIComponent(q)}&type=video`;
          const proxyUrl = `${CORS_PROXY}${encodeURIComponent(targetUrl)}`;
          const res = await fetchWithTimeout(proxyUrl, 7000);
          if (res.ok) {
            const raw = await res.json();
            const items = Array.isArray(raw) ? raw : (raw.items || []);
            videos = items.map(normalizeVideo).filter(Boolean);
            if (videos.length > 0) break;
          }
        } catch (e2) {
          // continue
        }
      }
    }

    if (videos.length > 0) {
      renderVideos(videos, feedContainer);
    } else {
      feedContainer.innerHTML = `<p style="text-align:center; padding:40px; color:var(--text-muted); grid-column:1/-1;">No se encontraron resultados para "${escapeHtml(q)}".</p>`;
    }
  } catch (err) {
    feedContainer.innerHTML = `<p style="text-align:center; padding:40px; color:var(--text-secondary); grid-column:1/-1;">Error al buscar: ${err.message}</p>`;
  }
}

// Render Videos
function renderVideos(videos, container) {
  if (!videos || !videos.length) {
    container.innerHTML = `<p style="text-align:center; padding:40px; color:var(--text-muted); grid-column:1/-1;">No hay videos disponibles.</p>`;
    return;
  }
  container.innerHTML = '';
  videos.forEach(v => {
    if (!v.videoId) return;
    const card = document.createElement('div');
    card.className = 'video-card';

    const duration = formatDuration(v.duration);
    const views = formatViews(v.views);

    card.innerHTML = `
      <div class="thumb-wrapper">
        <img class="thumb-img" src="${v.thumbnail}" alt="${escapeHtml(v.title)}" loading="lazy" onerror="this.src='https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg'">
        ${duration ? `<span class="duration-badge">${duration}</span>` : ''}
      </div>
      <div class="video-meta">
        <div class="video-info">
          <div class="video-title">${escapeHtml(v.title)}</div>
          <div class="video-channel">${escapeHtml(v.author)}</div>
          <div class="video-stats">${views ? `${views} vistas` : ''} ${v.publishedText ? `• ${v.publishedText}` : ''}</div>
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      openPlayer(v.videoId, v.title, v.author, v.thumbnail, views);
    });

    container.appendChild(card);
  });
}

// Open Player with 100% Reliable Embed Player
function openPlayer(videoId, title, author, thumb, views) {
  activeVideo = { videoId, title, author, thumb };
  playerTitle.textContent = title || 'Reproduciendo Video';
  playerChannel.textContent = author || 'ApexStream';
  playerStats.textContent = views ? `${views} vistas` : '';
  playerModal.classList.add('open');

  // Load Iframe Player with Ad-Free YouTube NoCookie
  mainVideo.style.display = 'none';
  mainIframe.style.display = 'block';
  mainIframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`;

  // MediaSession API for iOS Dynamic Island & Lockscreen
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'ApexStream Video',
      artist: author || 'ApexStream',
      artwork: [
        { src: thumb || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, sizes: '512x512', type: 'image/jpeg' }
      ]
    });
  }

  // Load Related / Recommended Videos
  loadRelated(videoId, title);
}

// Fetch Related Videos
async function loadRelated(videoId, title) {
  relatedContainer.innerHTML = '<div class="spinner"></div>';
  try {
    // Try searching based on title
    const searchTerms = title.split(' ').slice(0, 4).join(' ');
    const res = await fetchWithTimeout(`${PIPED_BASE}/search?q=${encodeURIComponent(searchTerms)}&filter=all`, 5000);
    if (res.ok) {
      const raw = await res.json();
      const items = (raw.items || raw).map(normalizeVideo).filter(v => v && v.videoId !== videoId);
      if (items.length > 0) {
        renderVideos(items.slice(0, 8), relatedContainer);
        return;
      }
    }
  } catch (e) {
    // fallback
  }

  // Fallback to local trending
  try {
    const localRes = await fetch('./trending.json');
    if (localRes.ok) {
      const cached = await localRes.json();
      const items = cached.map(normalizeVideo).filter(v => v && v.videoId !== videoId);
      renderVideos(items.slice(0, 6), relatedContainer);
    }
  } catch (e) {
    relatedContainer.innerHTML = '';
  }
}

// Helpers
function fetchWithTimeout(url, ms = 6000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), ms);
  return fetch(url, { signal: controller.signal })
    .finally(() => clearTimeout(id));
}

function showSpinner() {
  feedContainer.innerHTML = '<div class="spinner"></div>';
}

function formatDuration(sec) {
  if (!sec) return '';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function formatViews(n) {
  if (!n) return '';
  if (typeof n === 'string') return n;
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
  return n.toLocaleString();
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
  })[m]);
}

function showToast(msg) {
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed;
    bottom: 30px;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(10, 14, 27, 0.95);
    border: 1px solid var(--accent-cyan);
    color: #fff;
    padding: 10px 20px;
    border-radius: 20px;
    font-size: 13px;
    z-index: 9999;
    box-shadow: 0 4px 16px rgba(0,0,0,0.5);
  `;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

// Initial Load
loadFeed('trending');
