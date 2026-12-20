const STORAGE_KEY = 'nowlastfm-settings';
const DEFAULT_TEMPLATE = '🎶Nowplaying: {track} / {artist}';
const API_ENDPOINT = 'https://api.listenbrainz.org/1/';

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
  const merged = { username: '', template: DEFAULT_TEMPLATE, ...(stored ?? migrateFromCookies()) };
  // Last.fm時代のAPIキーはもう使わない。端末に残さないよう消しておく。
  if ('apiKey' in merged) {
    delete merged.apiKey;
    saveSettings(merged);
  }
  return merged;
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
  const migrated = { username: decode(jar.get('username')) };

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

/** ListenBrainzの曲情報から、表示や投稿に使う形へまとめる。 */
function normalizeListen(listen) {
  const meta = listen?.track_metadata ?? {};
  const info = meta.additional_info ?? {};
  const mapping = meta.mbid_mapping ?? {};
  const recordingMbid = mapping.recording_mbid || info.recording_mbid;

  return {
    name: meta.track_name ?? '',
    artist: meta.artist_name ?? '',
    album: meta.release_name ?? '',
    url: recordingMbid ? `https://musicbrainz.org/recording/${recordingMbid}` : info.origin_url ?? '',
    artwork: artworkUrl(mapping, info),
  };
}

/**
 * ジャケット画像はCover Art Archiveから引く。
 * MusicBrainzと照合済みならcaa_idで確実に、未照合でもリリースMBIDがあれば代表画像を試す。
 */
function artworkUrl(mapping, info) {
  if (mapping.caa_release_mbid && mapping.caa_id) {
    return `https://coverartarchive.org/release/${mapping.caa_release_mbid}/${mapping.caa_id}-250.jpg`;
  }
  const releaseMbid = mapping.release_mbid || info.release_mbid;
  return releaseMbid ? `https://coverartarchive.org/release/${releaseMbid}/front-250` : '';
}

function showArtPlaceholder() {
  el.art.hidden = true;
  el.artPlaceholder.hidden = false;
}

function renderArtwork(track) {
  if (!track.artwork) {
    showArtPlaceholder();
    return;
  }
  el.art.src = track.artwork;
  el.art.hidden = false;
  el.artPlaceholder.hidden = true;
}

function renderTrack(track, isNowPlaying) {
  currentTrack = track;
  el.status.textContent = isNowPlaying ? '再生中' : '最後に聴いた曲';
  el.status.classList.toggle('status--live', isNowPlaying);
  el.title.textContent = track.name || '(タイトル不明)';
  el.artist.textContent = track.artist;
  renderArtwork(track);
  el.postText.value = buildPostText(track);
  updateTweetLink();
}

function buildPostText(track) {
  const template = el.template.value || DEFAULT_TEMPLATE;
  const username = el.username.value.trim();
  const values = {
    '{track}': track.name,
    '{artist}': track.artist,
    '{album}': track.album,
    '{url}': track.url,
    '{profile}': username ? `https://listenbrainz.org/user/${encodeURIComponent(username)}/` : '',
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

class ApiError extends Error {}

/** ListenBrainzのAPIを呼ぶ。エラー時は {code, error} のJSONが返るので、その文言を使う。 */
async function callApi(path, params = {}) {
  const url = new URL(path, API_ENDPOINT);
  url.search = new URLSearchParams(params);

  const response = await fetch(url);
  const data = await response.json().catch(() => null);

  if (response.status === 404) {
    throw new ApiError('ユーザーが見つかりませんでした。ListenBrainzのユーザー名を確認してください。');
  }
  if (response.status === 429) {
    throw new ApiError('アクセスが集中しています。少し待ってから更新してください。');
  }
  if (!response.ok) {
    throw new ApiError(`ListenBrainz: ${data?.error ?? `エラー（HTTP ${response.status}）`}`);
  }
  return data?.payload ?? {};
}

async function fetchNowPlaying() {
  const username = el.username.value.trim();

  if (!username) {
    showError('ListenBrainzのユーザー名を設定してください。');
    el.settings.open = true;
    return;
  }

  clearError();
  el.reload.disabled = true;
  el.status.textContent = '取得中…';

  const userPath = `user/${encodeURIComponent(username)}/`;

  try {
    // まず再生中の曲。なければ最後に聴いた曲（listens）を1件だけ取る。
    const playing = await callApi(`${userPath}playing-now`);
    if (playing.listens?.length) {
      renderTrack(normalizeListen(playing.listens[0]), true);
      return;
    }

    const recent = await callApi(`${userPath}listens`, { count: '1' });
    if (!recent.listens?.length) {
      showError('再生履歴が見つかりませんでした。');
      el.status.textContent = '履歴なし';
      return;
    }
    renderTrack(normalizeListen(recent.listens[0]), false);
  } catch (error) {
    showError(error instanceof ApiError ? error.message : '通信に失敗しました。ネットワークを確認してください。');
    el.status.textContent = '取得できませんでした';
  } finally {
    el.reload.disabled = false;
  }
}

// --- 起動 -------------------------------------------------------------------

const settings = loadSettings();
el.username.value = settings.username;
el.template.value = settings.template;
updateTweetLink();

for (const input of [el.username, el.template]) {
  input.addEventListener('input', () => {
    requestPersistence();
    saveSettings({
      username: el.username.value,
      template: el.template.value,
    });
    // {profile} はユーザー名から作るので、どちらの変更でも作り直す。
    if (currentTrack) {
      el.postText.value = buildPostText(currentTrack);
      updateTweetLink();
    }
  });
}

el.postText.addEventListener('input', updateTweetLink);
el.reload.addEventListener('click', fetchNowPlaying);
// 未照合のリリースだとジャケットがないことがある。そのときは♪に戻す。
el.art.addEventListener('error', showArtPlaceholder);

if (settings.username) {
  fetchNowPlaying();
} else {
  el.settings.open = true;
}
