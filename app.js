// ApexStream Web / PWA Client

const INSTANCES = [
  'https://invidious.nerdvpn.de',
  'https://inv.tux.pizza',
  'https://yewtu.be',
  'https://invidious.private.coffee',
  'https://vid.puffyan.us'
];

let currentInstanceIdx = 0;
function getBaseUrl() {
  return INSTANCES[currentInstanceIdx];
}

function rotateInstance() {
  currentInstanceIdx = (currentInstanceIdx + 1) % INSTANCES.length;
  console.log('Switched to Invidious instance:', getBaseUrl());
}

// DOM Elements
const feedContainer = document.getElementById('feedContainer');
const searchInput = document.getElementById('searchInput');
const btnSearch = document.getElementById('btnSearch');
const chipsContainer = document.getElementById('chipsContainer');
const playerModal = document.getElementById('playerModal');
const mainVideo = document.getElementById('mainVideo');
const btnClosePlayer = document.getElementById('btnClosePlayer');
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

// Event Listeners
homeLogo.addEventListener('click', () => loadFeed('trending'));
btnRefresh.addEventListener('click', () => loadFeed(currentCategory));

btnSearch.addEventListener('click', handleSearch);
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleSearch();
});

chipsContainer.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  document.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  const cat = chip.dataset.cat;
  currentCategory = cat;
  loadFeed(cat);
});

btnClosePlayer.addEventListener('click', () => {
  playerModal.classList.remove('open');
  mainVideo.pause();
});

btnPip.addEventListener('click', async () => {
  try {
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else if (mainVideo.requestPictureInPicture) {
      await mainVideo.requestPictureInPicture();
    } else if (mainVideo.webkitSetPresentationMode) {
      // iOS Safari specific PiP
      mainVideo.webkitSetPresentationMode(
        mainVideo.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture'
      );
    }
  } catch (err) {
    alert('PiP no soportado o video no iniciado: ' + err.message);
  }
});

// Load Feed
async function loadFeed(category) {
  showSpinner();
  try {
    let endpoint = '/api/v1/trending';
    if (category === 'music') endpoint += '?type=Music';
    else if (category === 'gaming') endpoint += '?type=Gaming';
    else if (category === 'movies') endpoint += '?type=Movies';
    else if (category === 'news') endpoint += '?type=News';

    const res = await fetchWithFallback(endpoint);
    const data = await res.json();
    renderVideos(data, feedContainer);
  } catch (err) {
    feedContainer.innerHTML = `
      <div style="grid-column: 1/-1; text-align:center; padding:40px 20px;">
        <p style="color:var(--text-secondary); margin-bottom:12px;">Error al conectar con la red: ${err.message}</p>
        <button class="action-btn" onclick="rotateInstance(); loadFeed(currentCategory);">Reintentar con otro servidor</button>
      </div>`;
  }
}

// Search
async function handleSearch() {
  const q = searchInput.value.trim();
  if (!q) return;
  showSpinner();
  try {
    const res = await fetchWithFallback(`/api/v1/search?q=${encodeURIComponent(q)}&type=video`);
    const data = await res.json();
    renderVideos(data, feedContainer);
  } catch (err) {
    feedContainer.innerHTML = `<p style="text-align:center; padding:40px;">Error al buscar: ${err.message}</p>`;
  }
}

// Fetch With Fallback Across Multiple Instances
async function fetchWithFallback(endpoint, options = {}, retries = 3) {
  for (let i = 0; i < retries; i++) {
    const url = getBaseUrl() + endpoint;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeoutId);
      if (res.ok) return res;
      rotateInstance();
    } catch (e) {
      rotateInstance();
    }
  }
  throw new Error('Servidores ocupados. Intenta de nuevo en unos segundos.');
}

// Render Videos
function renderVideos(videos, container) {
  if (!videos || !videos.length) {
    container.innerHTML = `<p style="text-align:center; padding:40px; color:var(--text-muted);">No se encontraron videos.</p>`;
    return;
  }
  container.innerHTML = '';
  videos.forEach(v => {
    if (!v.videoId) return;
    const card = document.createElement('div');
    card.className = 'video-card';
    const thumb = (v.videoThumbnails && v.videoThumbnails.length)
      ? v.videoThumbnails[v.videoThumbnails.length - 1].url
      : `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;

    const duration = formatDuration(v.lengthSeconds);
    const views = formatViews(v.viewCount);

    card.innerHTML = `
      <div class="thumb-wrapper">
        <img class="thumb-img" src="${thumb}" alt="${escapeHtml(v.title)}" loading="lazy">
        ${duration ? `<span class="duration-badge">${duration}</span>` : ''}
      </div>
      <div class="video-meta">
        <div class="video-info">
          <div class="video-title">${escapeHtml(v.title)}</div>
          <div class="video-channel">${escapeHtml(v.author || '')}</div>
          <div class="video-stats">${views ? `${views} vistas` : ''} ${v.publishedText ? `• ${v.publishedText}` : ''}</div>
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      openPlayer(v.videoId, v.title, v.author, thumb, views);
    });

    container.appendChild(card);
  });
}

// Open Player
async function openPlayer(videoId, title, author, thumb, views) {
  activeVideo = { videoId, title, author, thumb };
  playerTitle.textContent = title || 'Cargando...';
  playerChannel.textContent = author || '';
  playerStats.textContent = views ? `${views} vistas` : '';
  playerModal.classList.add('open');
  relatedContainer.innerHTML = '<div class="spinner"></div>';

  // Setup MediaSession for iOS Lock Screen & Dynamic Island
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'ApexStream Video',
      artist: author || 'ApexStream',
      artwork: [
        { src: thumb, sizes: '512x512', type: 'image/jpeg' }
      ]
    });
  }

  try {
    const res = await fetchWithFallback(`/api/v1/videos/${videoId}`);
    const details = await res.json();

    // Find best format stream
    let streamUrl = '';
    if (details.formatStreams && details.formatStreams.length) {
      // Pick 720p or 360p progressive MP4
      const stream720 = details.formatStreams.find(s => s.resolution === '720p');
      const stream360 = details.formatStreams.find(s => s.resolution === '360p');
      const chosen = stream720 || stream360 || details.formatStreams[0];
      streamUrl = chosen.url;
    } else if (details.hlsUrl) {
      streamUrl = details.hlsUrl;
    }

    if (streamUrl) {
      mainVideo.src = streamUrl;
      mainVideo.play().catch(e => console.log('Autoplay prevented:', e));
    } else {
      // Fallback to Invidious proxy stream
      mainVideo.src = `${getBaseUrl()}/latest_version?id=${videoId}&itag=22`;
      mainVideo.play().catch(e => console.log('Autoplay fallback error:', e));
    }

    // Render related videos
    if (details.recommendedVideos) {
      renderVideos(details.recommendedVideos, relatedContainer);
    }
  } catch (err) {
    console.error('Error fetching stream:', err);
    // Direct fallback
    mainVideo.src = `${getBaseUrl()}/latest_version?id=${videoId}&itag=18`;
    mainVideo.play().catch(() => {});
  }
}

// Helpers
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

// Initial Load
loadFeed('trending');
