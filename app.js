const STORAGE_KEY = 'nowlastfm-settings';
const DEFAULT_TEMPLATE = '🎶Nowplaying: {track} / {artist}';
const API_ENDPOINT = 'https://ws.audioscrobbler.com/2.0/';

const el = {
  art: document.getElementById('art'),
  artPlaceholder: document.getElementById('art-placeholder'),
  status: document.getElementById('status'),
  title: document.getElementById('title'),
  artist: document.getElementById('artist'),
  error: document.getElementById('error'),
  postText: document.getElementById('post-text'),
  reload: document.getElementById('reload'),
  tweet: document.getElementById('tweet'),
  settings: document.getElementById('settings'),
  username: document.getElementById('username'),
  apikey: document.getElementById('apikey'),
  template: document.getElementById('template'),
};

/** 直近に取得した曲。テンプレート変更時の再描画に使う。 */
let currentTrack = null;

// --- 設定の保存 -------------------------------------------------------------

function loadSettings() {
  let stored = null;
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    stored = null;
  }
  return { username: '', apiKey: '', template: DEFAULT_TEMPLATE, ...(stored ?? migrateFromCookies()) };
}

function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    showError('設定を保存できませんでした。ブラウザのプライベートモードでは保存されないことがあります。');
  }
}

/**
 * 旧バージョンは90日期限のcookieに保存していた。残っていれば引き継いで消す。
 */
function migrateFromCookies() {
  const jar = new Map(
    document.cookie
      .split(';')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const separator = entry.indexOf('=');
        return separator === -1
          ? [entry, '']
          : [entry.slice(0, separator), entry.slice(separator + 1)];
      })
  );

  if (!jar.has('username') && !jar.has('apikey')) return null;

  const decode = (value) => {
    try {
      return decodeURIComponent(value ?? '');
    } catch {
      return value ?? '';
    }
  };
  const migrated = { username: decode(jar.get('username')), apiKey: decode(jar.get('apikey')) };

  for (const name of ['username', 'apikey']) {
    document.cookie = `${name}=;Max-Age=0;Path=/;SameSite=Lax`;
  }
  saveSettings({ template: DEFAULT_TEMPLATE, ...migrated });
  return migrated;
}

/** ブラウザによるストレージ退避を予防する。拒否されても実害はないので黙って進む。 */
let persistenceRequested = false;
function requestPersistence() {
  if (persistenceRequested || !navigator.storage?.persist) return;
  persistenceRequested = true;
  navigator.storage.persist().catch(() => {});
}

// --- 表示 -------------------------------------------------------------------

function showError(message) {
  el.error.textContent = message;
  el.error.hidden = false;
}

function clearError() {
  el.error.textContent = '';
  el.error.hidden = true;
}

function renderArtwork(track) {
  const images = Array.isArray(track?.image) ? track.image : [];
  const bySize = (size) => images.find((image) => image.size === size)?.['#text'];
  const url = bySize('extralarge') || bySize('large') || bySize('medium');

  el.art.hidden = !url;
  el.artPlaceholder.hidden = Boolean(url);
  if (url) el.art.src = url;
}

function renderTrack(track, isNowPlaying) {
  currentTrack = track;
  el.status.textContent = isNowPlaying ? '再生中' : '最後に聴いた曲';
  el.status.classList.toggle('status--live', isNowPlaying);
  el.title.textContent = track.name || '(タイトル不明)';
  el.artist.textContent = track.artist?.['#text'] || '';
  renderArtwork(track);
  el.postText.value = buildPostText(track);
  updateTweetLink();
}

function buildPostText(track) {
  const template = el.template.value || DEFAULT_TEMPLATE;
  const username = el.username.value.trim();
  const values = {
    '{track}': track.name ?? '',
    '{artist}': track.artist?.['#text'] ?? '',
    '{album}': track.album?.['#text'] ?? '',
    '{url}': track.url ?? '',
    '{profile}': username ? `https://www.last.fm/user/${encodeURIComponent(username)}` : '',
  };
  // 知らない記法はそのまま残す。打ち間違いが消えるより気づきやすい。
  return template.replace(/\{\w+\}/g, (key) => values[key] ?? key);
}

function updateTweetLink() {
  const url = new URL('https://x.com/intent/post');
  url.searchParams.set('text', el.postText.value);
  el.tweet.href = url.toString();
}

// --- 取得 -------------------------------------------------------------------

async function fetchNowPlaying() {
  const username = el.username.value.trim();
  const apiKey = el.apikey.value.trim();

  if (!username || !apiKey) {
    showError('ユーザー名とAPIキーを設定してください。');
    el.settings.open = true;
    return;
  }

  clearError();
  el.reload.disabled = true;
  el.status.textContent = '取得中…';

  try {
    const url = new URL(API_ENDPOINT);
    url.search = new URLSearchParams({
      method: 'user.getrecenttracks',
      user: username,
      api_key: apiKey,
      format: 'json',
      limit: '1',
    });

    const response = await fetch(url);
    const data = await response.json().catch(() => null);

    // Last.fmはエラーもJSONで返す（APIキー不正なら403など）ので、まず中身を見る。
    if (data?.error) {
      showError(`Last.fm: ${data.message ?? `エラー ${data.error}`}`);
      el.status.textContent = '取得できませんでした';
      return;
    }
    if (!response.ok) {
      showError(`取得に失敗しました（HTTP ${response.status}）。`);
      el.status.textContent = '取得できませんでした';
      return;
    }

    const tracks = data?.recenttracks?.track;
    const track = Array.isArray(tracks) ? tracks[0] : tracks;
    if (!track) {
      showError('再生履歴が見つかりませんでした。');
      el.status.textContent = '履歴なし';
      return;
    }

    renderTrack(track, track['@attr']?.nowplaying === 'true');
  } catch {
    showError('通信に失敗しました。ネットワークを確認してください。');
    el.status.textContent = '取得できませんでした';
  } finally {
    el.reload.disabled = false;
  }
}

// --- 起動 -------------------------------------------------------------------

const settings = loadSettings();
el.username.value = settings.username;
el.apikey.value = settings.apiKey;
el.template.value = settings.template;
updateTweetLink();

for (const input of [el.username, el.apikey, el.template]) {
  input.addEventListener('input', () => {
    requestPersistence();
    saveSettings({
      username: el.username.value,
      apiKey: el.apikey.value,
      template: el.template.value,
    });
    // {profile} はユーザー名から作るので、どちらの変更でも作り直す。
    if (input !== el.apikey && currentTrack) {
      el.postText.value = buildPostText(currentTrack);
      updateTweetLink();
    }
  });
}

el.postText.addEventListener('input', updateTweetLink);
el.reload.addEventListener('click', fetchNowPlaying);

if (settings.username && settings.apiKey) {
  fetchNowPlaying();
} else {
  el.settings.open = true;
}
