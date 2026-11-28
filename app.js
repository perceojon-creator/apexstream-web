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

// Player Mirrors (Piped Direct/Embed + Web Fallback)
const AD_FREE_PROVIDERS = [
  { name: 'Piped Private Coffee', url: (id) => `https://piped.private.coffee/embed/${id}?autoplay=1` },
  { name: 'Web Embed', url: (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&playsinline=1&rel=0&modestbranding=1` }
];
let currentProviderIdx = 0;

// DOM Elements
const feedContainer = document.getElementById('feedContainer');
const searchInput = document.getElementById('searchInput');
const btnSearch = document.getElementById('btnSearch');
const chipsContainer = document.getElementById('chipsContainer');
const channelsBar = document.getElementById('channelsBar');
const channelsScroll = document.getElementById('channelsScroll');
const historyBar = document.getElementById('historyBar');
const btnClearHistory = document.getElementById('btnClearHistory');
const bottomNav = document.getElementById('bottomNav');

const playerModal = document.getElementById('playerModal');
const mainIframe = document.getElementById('mainIframe');
const mainVideo = document.getElementById('mainVideo');
const btnClosePlayer = document.getElementById('btnClosePlayer');
const btnShareVideo = document.getElementById('btnShareVideo');
const btnDownloadAudio = document.getElementById('btnDownloadAudio');
const btnPip = document.getElementById('btnPip');
const btnSwitchServer = document.getElementById('btnSwitchServer');
const btnSubscribe = document.getElementById('btnSubscribe');
const playerTitle = document.getElementById('playerTitle');
const playerModeBadge = document.getElementById('playerModeBadge');
const playerChannel = document.getElementById('playerChannel');
const playerStats = document.getElementById('playerStats');
const playerAvatar = document.getElementById('playerAvatar');
const relatedContainer = document.getElementById('relatedContainer');
const btnRefresh = document.getElementById('btnRefresh');
const homeLogo = document.getElementById('homeLogo');
const iosBanner = document.getElementById('iosBanner');
const btnCloseBanner = document.getElementById('btnCloseBanner');

// Current State
let currentTab = 'home';
let currentCategory = 'trending';
let activeVideo = null;
let activeChannelFilter = null;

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

// Category Search Queries (Spanish Backend)
const CATEGORY_QUERIES = {
  trending: null,
  music: 'musica tendencias en español oficial',
  gaming: 'videojuegos gameplay tendencias español',
  movies: 'trailers de peliculas oficiales en español',
  news: 'noticias en vivo resumen ultimas noticias'
};

// ==========================================
// LocalStorage Management: Subs & History
// ==========================================
function getSubscriptions() {
  try {
    return JSON.parse(localStorage.getItem('apex_subs') || '[]');
  } catch (e) {
    return [];
  }
}

function saveSubscriptions(subs) {
  localStorage.setItem('apex_subs', JSON.stringify(subs));
}

function isSubscribed(author) {
  if (!author) return false;
  const subs = getSubscriptions();
  return subs.some(s => s.author.toLowerCase() === author.toLowerCase());
}

function toggleSubscription(author, avatar) {
  if (!author) return;
  let subs = getSubscriptions();
  const exists = subs.some(s => s.author.toLowerCase() === author.toLowerCase());
  if (exists) {
    subs = subs.filter(s => s.author.toLowerCase() !== author.toLowerCase());
    saveSubscriptions(subs);
    updateSubscribeButton(false);
    showToast(`Cancelaste la suscripción a ${author}`);
  } else {
    subs.unshift({
      author,
      avatar: avatar || `https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(author)}`,
      date: new Date().toISOString()
    });
    saveSubscriptions(subs);
    updateSubscribeButton(true);
    showToast(`¡Te suscribiste a ${author}!`);
  }

  if (currentTab === 'subscriptions') {
    loadSubscriptionsView();
  }
}

function updateSubscribeButton(subscribed) {
  if (!btnSubscribe) return;
  if (subscribed) {
    btnSubscribe.classList.add('subscribed');
    btnSubscribe.innerHTML = '<span class="sub-text">Suscrito ✓</span>';
  } else {
    btnSubscribe.classList.remove('subscribed');
    btnSubscribe.innerHTML = '<span class="sub-text">Suscribirme</span>';
  }
}

function getHistory() {
  try {
    return JSON.parse(localStorage.getItem('apex_history') || '[]');
  } catch (e) {
    return [];
  }
}

function addToHistory(video) {
  if (!video || !video.videoId) return;
  let history = getHistory();
  // Deduplicate
  history = history.filter(item => item.videoId !== video.videoId);
  history.unshift({
    ...video,
    viewedAt: Date.now()
  });
  if (history.length > 80) history.pop();
  localStorage.setItem('apex_history', JSON.stringify(history));
}

function clearAllHistory() {
  if (confirm('¿Seguro que deseas borrar todo tu historial de reproducción?')) {
    localStorage.removeItem('apex_history');
    showToast('Historial borrado');
    loadHistoryView();
  }
}

// ==========================================
// Tab Switching
// ==========================================
function switchTab(tabId) {
  currentTab = tabId;
  document.querySelectorAll('.nav-item').forEach(item => {
    item.classList.toggle('active', item.dataset.tab === tabId);
  });

  // Toggle Header Sections
  channelsBar.style.display = (tabId === 'subscriptions') ? 'block' : 'none';
  historyBar.style.display = (tabId === 'history') ? 'flex' : 'none';
  chipsContainer.style.display = (tabId === 'trending' || tabId === 'home') ? 'flex' : 'none';

  if (tabId === 'home') {
    loadHomeFeed();
  } else if (tabId === 'subscriptions') {
    loadSubscriptionsView();
  } else if (tabId === 'trending') {
    loadTrendingFeed(currentCategory);
  } else if (tabId === 'history') {
    loadHistoryView();
  }
}

bottomNav.addEventListener('click', (e) => {
  const item = e.target.closest('.nav-item');
  if (!item) return;
  const tab = item.dataset.tab;
  switchTab(tab);
});

// Event Listeners
homeLogo.addEventListener('click', () => switchTab('home'));
btnRefresh.addEventListener('click', () => {
  if (currentTab === 'home') loadHomeFeed();
  else if (currentTab === 'subscriptions') loadSubscriptionsView();
  else if (currentTab === 'trending') loadTrendingFeed(currentCategory);
  else if (currentTab === 'history') loadHistoryView();
});

btnSearch.addEventListener('click', handleSearch);
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleSearch();
});

chipsContainer.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const cat = chip.dataset.cat;
  currentCategory = cat;
  document.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('active', c.dataset.cat === cat);
  });
  loadTrendingFeed(cat);
});

btnClearHistory.addEventListener('click', clearAllHistory);

// Close Video Modal
btnClosePlayer.addEventListener('click', () => {
  playerModal.classList.remove('open');
  if (mainIframe) mainIframe.src = '';
  if (mainVideo) {
    mainVideo.pause();
    mainVideo.src = '';
  }
});

// Subscribe in Player
btnSubscribe.addEventListener('click', () => {
  if (!activeVideo) return;
  toggleSubscription(activeVideo.author, activeVideo.avatar);
});

// Switch Server in Player
if (btnSwitchServer) {
  btnSwitchServer.addEventListener('click', () => {
    if (!activeVideo) return;
    currentProviderIdx = (currentProviderIdx + 1) % AD_FREE_PROVIDERS.length;
    const p = AD_FREE_PROVIDERS[currentProviderIdx];
    mainVideo.pause();
    mainVideo.style.display = 'none';
    mainIframe.style.display = 'block';
    mainIframe.src = p.url(activeVideo.videoId);
    if (playerModeBadge) {
      playerModeBadge.classList.toggle('direct', currentProviderIdx === 0);
      playerModeBadge.textContent = currentProviderIdx === 0
        ? '🛡️ Mirror Sin Anuncios (Piped)'
        : '⚡ Reproductor Web (usa Brave/AdGuard para 0 anuncios)';
    }
    showToast(`Reproductor: ${p.name}`);
  });
}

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
        // user cancelled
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
    avatar: v.uploaderAvatar || null,
    thumbnail: thumb,
    duration: v.duration || v.lengthSeconds || 0,
    views: v.views || v.viewCount || 0,
    publishedText: v.uploadedDate || v.publishedText || ''
  };
}

// ==========================================
// Views: Home, Subscriptions, Trending, History
// ==========================================

// 1. Home Feed (Recomendados & Para Ti)
async function loadHomeFeed() {
  showSpinner();
  try {
    let videos = [];
    // Prioritize trending in Spanish (region=ES / MX)
    try {
      const res = await fetchWithTimeout(`${PIPED_BASE}/trending?region=ES`, 6000);
      if (res.ok) {
        const raw = await res.json();
        videos = raw.map(normalizeVideo).filter(Boolean);
      }
    } catch (e1) {
      console.warn('Piped ES trending failed:', e1);
    }

    // Fallback to Spanish general search/recommendations
    if (!videos.length) {
      try {
        const res = await fetchWithTimeout(`${PIPED_BASE}/search?q=tendencias+populares+español&filter=all`, 6000);
        if (res.ok) {
          const raw = await res.json();
          const items = raw.items || raw;
          videos = items.map(normalizeVideo).filter(Boolean);
        }
      } catch (e2) {}
    }

    // Local fallback
    if (!videos.length) {
      const localRes = await fetch('./trending.json');
      if (localRes.ok) {
        const cached = await localRes.json();
        videos = cached.map(normalizeVideo).filter(Boolean);
      }
    }

    if (videos.length > 0) {
      renderVideos(videos, feedContainer);
    } else {
      throw new Error('No se pudo conectar.');
    }
  } catch (err) {
    feedContainer.innerHTML = `
      <div style="grid-column: 1/-1; text-align:center; padding:50px 20px;">
        <p style="color:var(--text-secondary); margin-bottom:12px;">Error al conectar con la red: ${err.message}</p>
        <button class="action-btn" onclick="loadHomeFeed();">Reintentar</button>
      </div>`;
  }
}

// 2. Subscriptions View
async function loadSubscriptionsView() {
  const subs = getSubscriptions();
  if (subs.length === 0) {
    channelsBar.style.display = 'none';
    feedContainer.innerHTML = `
      <div style="grid-column: 1/-1; text-align:center; padding:60px 20px;">
        <div style="font-size:52px; margin-bottom:16px;">🔔</div>
        <h3 style="margin-bottom:8px; font-size:18px;">No tienes suscripciones todavía</h3>
        <p style="color:var(--text-muted); font-size:14px; max-width:320px; margin:0 auto 24px auto; line-height:1.5;">
          Abre cualquier video que te guste y pulsa el botón <strong>"Suscribirme"</strong>. Tus canales aparecerán aquí organizados sin anuncios.
        </p>
        <button class="action-btn" onclick="switchTab('trending')">Explorar videos</button>
      </div>
    `;
    return;
  }

  // Render Channel Bubbles
  channelsBar.style.display = 'block';
  channelsScroll.innerHTML = '';

  // "Todos" Bubble
  const allBubble = document.createElement('div');
  allBubble.className = `channel-bubble ${!activeChannelFilter ? 'active' : ''}`;
  allBubble.innerHTML = `
    <div class="channel-bubble-avatar" style="display:flex; align-items:center; justify-content:center; background:var(--bg-card); font-size:20px;">✨</div>
    <div class="channel-bubble-name">Todos</div>
  `;
  allBubble.addEventListener('click', () => {
    activeChannelFilter = null;
    loadSubscriptionsView();
  });
  channelsScroll.appendChild(allBubble);

  subs.forEach(s => {
    const bubble = document.createElement('div');
    bubble.className = `channel-bubble ${activeChannelFilter === s.author ? 'active' : ''}`;
    bubble.innerHTML = `
      <img class="channel-bubble-avatar" src="${s.avatar}" alt="${escapeHtml(s.author)}" onerror="this.src='https://api.dicebear.com/7.x/identicon/svg?seed=${encodeURIComponent(s.author)}'">
      <div class="channel-bubble-name">${escapeHtml(s.author)}</div>
    `;
    bubble.addEventListener('click', () => {
      activeChannelFilter = s.author;
      loadSubscriptionsView();
    });
    channelsScroll.appendChild(bubble);
  });

  // Fetch videos for the selected channel or latest videos of all
  showSpinner();
  try {
    const query = activeChannelFilter ? `${activeChannelFilter} videos` : `${subs[0].author} videos`;
    const res = await fetchWithTimeout(`${PIPED_BASE}/search?q=${encodeURIComponent(query)}&filter=all`, 7000);
    if (res.ok) {
      const raw = await res.json();
      const items = (raw.items || raw).map(normalizeVideo).filter(Boolean);
      renderVideos(items, feedContainer);
      return;
    }
  } catch (e) {
    console.warn('Failed to load sub videos:', e);
  }

  // Fallback to trending
  const localRes = await fetch('./trending.json');
  if (localRes.ok) {
    const cached = await localRes.json();
    renderVideos(cached.map(normalizeVideo).filter(Boolean), feedContainer);
  }
}

// 3. Trending Feed
async function loadTrendingFeed(category) {
  showSpinner();
  try {
    let videos = [];
    const query = CATEGORY_QUERIES[category];

    // Tier 1: Piped API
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
    } catch (e1) {}

    // Tier 2: Invidious via Proxy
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
        } catch (e2) {}
      }
    }

    // Tier 3: Local Fallback Cache
    if (!videos.length) {
      const localRes = await fetch('./trending.json');
      if (localRes.ok) {
        const cached = await localRes.json();
        videos = cached.map(normalizeVideo).filter(Boolean);
      }
    }

    if (videos.length > 0) {
      renderVideos(videos, feedContainer);
    } else {
      throw new Error('No se pudo conectar.');
    }
  } catch (err) {
    feedContainer.innerHTML = `
      <div style="grid-column: 1/-1; text-align:center; padding:50px 20px;">
        <p style="color:var(--text-secondary); margin-bottom:12px;">Error al conectar con la red: ${err.message}</p>
        <button class="action-btn" onclick="loadTrendingFeed(currentCategory);">Reintentar</button>
      </div>`;
  }
}

// 4. History View
function loadHistoryView() {
  const history = getHistory();
  if (history.length === 0) {
    historyBar.style.display = 'none';
    feedContainer.innerHTML = `
      <div style="grid-column: 1/-1; text-align:center; padding:60px 20px;">
        <div style="font-size:52px; margin-bottom:16px;">🕒</div>
        <h3 style="margin-bottom:8px; font-size:18px;">Historial vacío</h3>
        <p style="color:var(--text-muted); font-size:14px; max-width:300px; margin:0 auto 20px auto; line-height:1.5;">
          Los videos que reproduzcas se guardarán automáticamente aquí para que no te pierdas nada.
        </p>
        <button class="action-btn" onclick="switchTab('home')">Ir a Inicio</button>
      </div>
    `;
    return;
  }
  historyBar.style.display = 'flex';
  renderVideos(history, feedContainer);
}

// Search
async function handleSearch() {
  const q = searchInput.value.trim();
  if (!q) return;
  showSpinner();
  try {
    let videos = [];
    try {
      const res = await fetchWithTimeout(`${PIPED_BASE}/search?q=${encodeURIComponent(q)}&filter=all`, 7000);
      if (res.ok) {
        const raw = await res.json();
        const items = raw.items || raw;
        videos = items.map(normalizeVideo).filter(Boolean);
      }
    } catch (e1) {}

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
        } catch (e2) {}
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
    const isLive = duration === 'EN VIVO';

    card.innerHTML = `
      <div class="thumb-wrapper">
        <img class="thumb-img" src="${v.thumbnail || v.thumb || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`}" alt="${escapeHtml(v.title)}" loading="lazy" onerror="this.onerror=null;this.src='https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg'">
        ${duration ? `<span class="duration-badge ${isLive ? 'live' : ''}">${duration}</span>` : ''}
      </div>
      <div class="video-meta">
        <div class="video-info">
          <div class="video-title">${escapeHtml(v.title)}</div>
          <div class="video-channel">${escapeHtml(v.author)}</div>
          <div class="video-stats">${views ? `${views} vistas` : ''} ${v.publishedText ? `${views ? '• ' : ''}${v.publishedText}` : ''}</div>
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      openPlayer(v.videoId, v.title, v.author, v.thumbnail, views, v.avatar, v.duration);
    });

    container.appendChild(card);
  });
}

// Open Player: Try 0-Ad Direct MP4 Stream first, fallback cleanly to Web Embed
async function openPlayer(videoId, title, author, thumb, views, avatar, duration) {
  const safeThumb = thumb || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  activeVideo = { videoId, title, author, thumb: safeThumb, thumbnail: safeThumb, views, avatar, duration };
  playerTitle.textContent = title || 'Reproduciendo Video';
  playerChannel.textContent = author || 'ApexStream';
  playerStats.textContent = views ? `${views} vistas` : '';

  // Render Channel Avatar or Initials
  if (playerAvatar) {
    if (avatar) {
      playerAvatar.innerHTML = `<img src="${avatar}" alt="${escapeHtml(author)}" onerror="this.parentElement.textContent='${escapeHtml((author || 'A').charAt(0).toUpperCase())}'">`;
    } else {
      playerAvatar.textContent = (author || 'A').charAt(0).toUpperCase();
    }
  }
  
  // Update Subscribe Button State
  updateSubscribeButton(isSubscribed(author));

  // Save to History automatically
  addToHistory(activeVideo);

  // Reset media elements cleanly
  mainIframe.src = '';
  mainIframe.style.display = 'none';
  mainVideo.pause();
  mainVideo.src = '';
  mainVideo.style.display = 'none';

  if (playerModeBadge) {
    playerModeBadge.classList.remove('direct');
    playerModeBadge.textContent = '🔍 Buscando stream directo sin anuncios...';
  }

  playerModal.classList.add('open');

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

  // Load Related / Recommended Videos in parallel
  loadRelated(videoId, title);

  // Tier 1: Try Direct Ad-Free Progressive Stream via Piped API
  let directUrl = null;
  try {
    const res = await fetchWithTimeout(`${PIPED_BASE}/streams/${videoId}`, 3500);
    if (res.ok) {
      const data = await res.json();
      const streams = (data.videoStreams || []).filter(s => !s.videoOnly && s.url && (s.mimeType || '').includes('mp4'));
      if (streams.length > 0) {
        const hd = streams.find(s => s.quality === '720p') || streams.find(s => s.quality === '360p') || streams[0];
        directUrl = hd.url;
      }
    }
  } catch (e) {
    // Fallback below
  }

  // Guard against user closing or switching videos while waiting
  if (!activeVideo || activeVideo.videoId !== videoId || !playerModal.classList.contains('open')) return;

  if (directUrl) {
    mainIframe.style.display = 'none';
    mainVideo.style.display = 'block';
    mainVideo.src = directUrl;
    mainVideo.play().catch(() => {});
    if (playerModeBadge) {
      playerModeBadge.classList.add('direct');
      playerModeBadge.textContent = '🛡️ Stream Directo HTML5 (0 Anuncios)';
    }
  } else {
    currentProviderIdx = 1; // Reliable Web Embed fallback
    mainVideo.style.display = 'none';
    mainIframe.style.display = 'block';
    mainIframe.src = AD_FREE_PROVIDERS[1].url(videoId);
    if (playerModeBadge) {
      playerModeBadge.classList.remove('direct');
      playerModeBadge.textContent = '⚡ Reproductor Web (usa Brave o AdGuard en iOS para 0 anuncios)';
    }
  }
}

// Fetch Related Videos
async function loadRelated(videoId, title) {
  relatedContainer.innerHTML = '<div class="spinner"></div>';
  try {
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
  } catch (e) {}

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
  if (sec === undefined || sec === null) return '';
  if (sec < 0) return 'EN VIVO';
  if (sec === 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function formatViews(n) {
  if (n === undefined || n === null || n < 0) return '';
  if (typeof n === 'string') return n;
  if (n === 0) return '0';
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
    bottom: calc(70px + env(safe-area-inset-bottom, 16px));
    left: 50%;
    transform: translateX(-50%);
    background: rgba(10, 14, 27, 0.96);
    border: 1px solid var(--accent-cyan);
    color: #fff;
    padding: 10px 20px;
    border-radius: 20px;
    font-size: 13px;
    font-weight: 500;
    z-index: 9999;
    box-shadow: 0 4px 18px rgba(0,0,0,0.6);
    pointer-events: none;
    animation: fadeIn 0.2s ease-out;
  `;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

// Initial Load: Home tab
switchTab('home');
