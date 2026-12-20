# NowLastfmJS

- 自分のListenBrainzアカウントからNowPlayingを取得して、Xに投稿するWebアプリ。
- 公開場所：https://salty-7.github.io/NowLastfmJS/
- ビルド不要。HTML / CSS / JavaScript（ES Modules）だけで動きます。
- もとはLast.fm用でしたが、ListenBrainzに乗り換えました（リポジトリ名はそのままです）。

## 使い方

1. 「設定」を開いて、[ListenBrainz](https://listenbrainz.org/)のユーザー名を入力します。APIキーやトークンは不要です。入力すると自動で保存されるので、次回からは開くだけで取得します。
2. 「更新」で今の曲を取得し、「Xに投稿」で投稿画面を開きます（Xへのログインが必要です）。

再生中の曲がなければ、最後に聴いた曲を表示します。ジャケット画像は[Cover Art Archive](https://coverartarchive.org/)から取得します。MusicBrainzと照合されていない曲は♪の表示になります。

## 投稿文のテンプレート

設定でテンプレートを変えられます。初期値は `🎶Nowplaying: {track} / {artist}` です。

| 記法 | 置き換わるもの |
| --- | --- |
| `{track}` | 曲名 |
| `{artist}` | アーティスト名 |
| `{album}` | アルバム名 |
| `{url}` | 曲のページURL（MusicBrainzの曲ページ。照合されていなければ再生元のURL、それもなければ空） |
| `{profile}` | 自分のListenBrainzプロフィールURL（`https://listenbrainz.org/user/ユーザー名/`） |

投稿前にテキストを直接編集することもできます。知らない記法はそのまま残るので、書き間違えても文字が消えることはありません。

## 設定の保存について

ユーザー名とテンプレートは、ブラウザの localStorage に保存されます。有効期限はなく、ブラウザのデータを消すまで残ります（旧バージョンのcookieに保存していた設定は、初回起動時に自動で引き継ぎます）。

Last.fm版で保存していたAPIキーは、初回起動時に端末から削除します。ユーザー名はそのまま引き継ぐので、ListenBrainzのユーザー名が違う場合は設定から書き換えてください。

iOSのSafariでは、しばらく使わないとブラウザがデータを消すことがあります。ホーム画面に追加しておくと消えにくくなります。

## ローカルでの動作確認

ES Modulesを使っているので、簡易サーバー経由で開いてください。

```bash
python -m http.server 8000
```

## ライセンス

MIT
