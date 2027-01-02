# スマートフォンのコンテンツ内広告

## 実装

キャラクター・敵キャラの一覧はタイトル直下、詳細はパンくず直下に、共通の `InlineAd` セクションを配置する。トップ・設定・管理・エラー画面には追加しない。ステージ画面は未実装。SPA遷移と計算処理は変更していない。

表示領域は最大350px幅、広告本体は320×50を中央配置する。上下の余白は6px／5px。固定表示・閉じるボタン・フッター下の予約余白はない。320pxの本体が収まらない狭い領域では実広告を読み込まず、切り抜きや拡大縮小はしない。

- `frontend/src/shared/ads/InlineAd.tsx`: 共通セクション、成功画面での表示、ローカルプレビュー、読み込み失敗時のセクション撤去。
- `config.ts`: 環境・スマートフォンUA・画面短辺767px以下・本番ホストの判定。
- `ninjaAdmax.ts`: サービス固有のキュー登録とSDKのライフサイクル。
- `inlineAd.css`: 広告領域と余白。広告内部のCSSは変更しない。

ページ内の検索・レアリティ絞り込み・レベル・本能変更で広告を再初期化しない。別ページへSPA遷移した場合は新しいページのバナー枠を初期化する。対象外ページでは広告枠と入口のSDKタグを撤去する。読み込み失敗時の自動再試行、タイマー更新、広告クリック操作は行わない。

## 提供タグと配信設定

使用する広告IDは `73ff6ed74620b1fac30b15ce2cbb8dc7`。提供された非同期タグの `admax-ads` div、`data-admax-id`、`display:inline-block`、`type:banner`、公式 `https://adm.shinobi.jp/st/t.js`、`async`、`charset:utf-8` を使用する。

配信側の設定応答を再取得し、`type:b, width:320, height:50` のみが返り、`type:o`（オーバーレイ）が含まれないことを確認済み。広告クリエイティブの配信・クリックは行っていない。今後も管理画面のオーバーレイ設定は無効のまま運用する。

SPAでの再初期化は、[忍者AdMax公式ヘルプ](https://www.ninja.co.jp/admax/help/faq/13947/)が案内する[Reactサンプル](https://github.com/ninjatools/admax-spa-examples/tree/main/react)の方式を参考にした。SDKの初期化インスタンスとキューをページ単位で管理し、同時に入口のSDKタグを重複挿入しない。公式ヘルプではSPAはサポート・動作保証の対象外と明記されているため、実配信環境での最終確認は必要。

## ローカル

`frontend/.env.local`:

```ini
VITE_ADS_ENABLED=true
VITE_ADS_PREVIEW=true
```

`npm run dev` で起動し、スマホ実機／スマホUAのシミュレータで確認する。ローカルの「広告プレビュー」は意図した動作で、実広告配信用JavaScriptには通信しない。PCは幅を狭めるだけでは表示されない。

## 本番用ビルド

```sh
cd frontend
npm run build:ads
```

このコマンドは `.env.local` のプレビュー設定より優先して、広告有効・プレビュー無効・許可ホスト `battlecats-sim.com,www.battlecats-sim.com` を指定する。成果物は `frontend/dist`。本作業では本番への配置・アップロードは行っていない。

任意のホスト用にビルドする場合:

```sh
VITE_ADS_ENABLED=true VITE_ADS_PREVIEW=false VITE_ADS_LIVE_HOSTS=example.com npm run build
```

既存のZIP作成ツールを使う場合、ツール内で再ビルドされるため、プロジェクトルートで次のように設定を渡す。

```sh
VITE_ADS_ENABLED=true VITE_ADS_PREVIEW=false VITE_ADS_LIVE_HOSTS=battlecats-sim.com,www.battlecats-sim.com python3 tools/build_release.py --component frontend
```

Viteの設定はビルド時に確定する。配備先の環境変数だけを変更しても既存のJavaScriptには反映されない。停止する場合は `VITE_ADS_ENABLED=false npm run build` で再ビルドする。`build:ads` は必ず有効化するコマンドなので停止には使用しない。

設定項目は `frontend/.env.example` を参照。`VITE_ADS_PROVIDER` は現状 `ninja_admax` のみ対応。不明なプロバイダー、広告無効、許可ホスト不一致、HTTP、PCでは読み込まない。開発モード・localhost・プライベートIPv4等では本番ビルドでも実広告を読み込まない。

## 検証

```sh
cd frontend
npm run test:ads -- --workers=1
```

本番用ビルドをローカルの5190番ポートで起動する。テストでは公開ホスト宛ての通信をローカル成果物に差し替え、SDKもモックする。他の外部通信は遮断し、実広告を配信しない。

実配信での広告在庫、審査、広告ブロッカー、CSP、第三者広告内の挙動はモックでは確認できない。SDK自体の通信失敗はセクションごと除去するが、SDKが正常に読み込まれた後の在庫なしでは50pxの予約領域が残る場合がある。

ads.txt・DB・ステータス計算・ユーザー設定は変更していない。
