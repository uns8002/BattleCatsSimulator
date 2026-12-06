# ColorfulBox リリース手順

この手順は手動リリース用です。スクリプトはローカル資材生成だけを行い、アップロード・DB接続・DDL/DML・マイグレーションは実行しません。現在の業務テーブルを作成するmigration revisionはありません。初回公開前に、別作業としてDB構成・データ・画像キーの整合性を確認してください。

## 1. 環境と配置

| 項目 | 開発 | 本番 |
|---|---|---|
| APP_ENV | development | production（cPanelに明示必須） |
| DB_NAME | lprbxdmg_nyanko_test | lprbxdmg_battlecats_prod |
| DB接続設定 | backend/.env（Flask CLIが読込） | cPanel Environment variables |
| 編集API | localhost制限付きで登録 | 登録しない（404） |
| DEBUG | Flask CLI --debugで有効 | 常に無効（FLASK_DEBUG/CLI --debug指定は起動拒否） |
| LOG_LEVEL | 既定DEBUG | 既定INFO。DEBUG指定は起動エラー |
| フロント編集画面 | Vite devのみ有効 | 本番ビルドから除外 |
| API / 画像 | /api/... /images/... | 同じ相対URL |

APP_ENV未設定時は安全側のproduction、不正値は起動失敗です。Passengerエントリーポイントは未設定も拒否し、明示的なproductionのみ受け付けます。フロントはViteのDEVフラグを使用し、バックエンドのAPP_ENVとは別プロセスで切り替わります。リリーススクリプトはNODE_ENV=production、--mode productionを指定します。公開先パスはソースやZIPに埋め込みません。

本番Pythonは申告値3.12.16。アプリルートは `/home/lprbxdmg/apps/battlecats-sim/production`。想定Document rootは `/home/lprbxdmg/public_html/battlecats-sim.com` ですが、**実際のcPanel設定を先に確認**してください。

```text
production/
├── passenger_wsgi.py
└── backend/
    ├── app/
    ├── migrations/
    ├── pyproject.toml
    └── requirements.txt

<Document root>/
├── index.html
├── assets/
├── images/{allies,abilities,effect_targets,effects,materials}/*.png
└── .htaccess  # cPanel生成設定を保持し、SPAブロックを追加
```

テスト環境は別ドメイン・別Document root・別Pythonアプリ・別仮想環境・別DBユーザーで構成してください。同一cPanelアカウント内ではOS権限レベルの完全隔離にはなりません。本番DBの資格情報を開発用.envに入れないでください。

## 2. Mac / VSCodeでの事前確認

作業ディレクトリ：リポジトリルート。

既存の `backend/.env` に一度だけ `APP_ENV=development` を追記してください。今回の実装では既存.envを読み書きしていません。新規開発環境は `backend/.env.example` をコピーしてDB設定を入力します（既存.envを上書きしないこと）。

```bash
source .venv/bin/activate
cd backend
python -m pip install -e '.[dev]'
flask --app app run --debug --port 5001
```

開発DBへの接続が必要な作業では従来どおりSSHトンネルを用意してください。通常のローカルテストはDB接続せずSQLite/モックを使います。

別ターミナル、リポジトリルート：

```bash
.venv/bin/python -m pytest backend/tests
cd frontend
npm ci
npm test
npm run build
npm run test:e2e -- tests/e2e/production.spec.ts
```

Node.jsはロック済みViteの要件 `^20.19.0 || >=22.12.0` を満たすものを使用。Python実行依存にはNumPy/OpenCVを引き続き含みます。Python依存は既存の範囲指定を維持しており、完全なバージョンロックではありません。検証環境とサーバーで採用バージョンを記録してください。

## 3. Macで資材を生成

作業ディレクトリ：リポジトリルート。frontend/node_modulesは事前にnpm ciで用意します。

```bash
python3 tools/build_release.py
# 必要な資材だけを独立して生成する場合
python3 tools/build_release.py --component backend
python3 tools/build_release.py --component frontend
python3 tools/build_release.py --component images
# 任意の新規出力先も指定可能
python3 tools/build_release.py --output releases/release-001
```

既存出力ディレクトリへの上書きは拒否します。既定はGit管理外の `releases/<日時>/`。任意の出力先を使う場合もGitへ登録しないでください。

| 資材 | 内容・展開先 |
|---|---|
| backend.zip | passenger_wsgi.py と backend/。Pythonアプリルートへ展開 |
| frontend.zip | index.html と assets/。Document rootへ展開 |
| images.zip | images/以下の公開PNG。Document rootへ展開 |
| spa.htaccess | 手動マージ用。ZIPと別で提供し、自動上書きを防止 |
| manifest.json | 各資材のSHA-256とサイズ |

バックエンドはapp内のPythonファイル、migration用ファイル、依存定義だけを選別。画像は公開5ディレクトリ直下の所定名称のPNGだけを含めます。シンボリックリンクを拒否し、.env、Git、仮想環境、テスト、ログ、キャッシュ、開発ツールを含めません。新機能でテンプレート等の実行時ファイルを追加した場合は、スクリプトの許可対象もレビューしてください。ソースへ秘密を直書きしていないこともリリースレビューの対象です。

画像はGit管理外なので、生成元Macに実体が必要です。全5ディレクトリの画像がない場合は生成を失敗させます。保存キー例 `allies/af_md_138_1.png` は `/images/allies/af_md_138_1.png` に対応し、既存キーを変更しません。初回は全画像を展開。次回以降は画像変更時にimages.zipを再生成し、追加・上書きします。自動削除や差分判定は行いません。

## 4. 公開前バックアップ（ColorfulBoxファイルマネージャー / cPanel）

現在のアプリ一式、公開ファイル、.htaccess、環境変数設定、Pythonバージョンと依存一覧を記録・退避してください。バックアップは公開領域外に置き、秘密情報を含む記録へのアクセスを制限します。初回は既存の動作確認用passenger_wsgi.pyも退避します。

今回DBを変更しないため、リリースにDB移行コマンドはありません。将来DB変更が必要になった場合は、別途バックアップ・移行・復旧計画を用意します。

## 5. アップロード・展開（ファイルマネージャー）

1. backend.zipを非公開の一時ディレクトリへアップロードし、内容を確認してPythonアプリルートへ反映します。
2. frontend.zipとimages.zipも非公開の一時領域で展開し、内容を確認して実際のDocument rootへ反映します。公開領域にZIPを放置しません。
3. 更新はメンテナンス時間内に行い、旧ファイルと新ファイルが混在する時間を抑えます。新assetsを先に、index.htmlを最後に反映し、直前リリースのassetsはロールバックと既存クライアントのため保持します。
4. バックエンドは新資材の全体と置き換え、旧版の不要なPythonファイルを残さないようにします。cPanel管理のファイル、仮想環境、環境変数設定は消さないでください。

ZIPにサーバーの絶対パスはありません。Document rootが想定と異なってもソース変更は不要です。

## 6. Python依存（cPanel / サーバーターミナル）

cPanelのSetup Python Appで対象アプリを選択し、表示される仮想環境のactivateコマンドをそのまま使用します。仮想環境パスは推測で固定しません。

作業ディレクトリ：`/home/lprbxdmg/apps/battlecats-sim/production/backend`。

```bash
# 先にcPanel表示のactivateコマンドを実行
cd /home/lprbxdmg/apps/battlecats-sim/production/backend
python --version
python -m pip install -r requirements.txt
python -m pip check
python -c 'import flask, sqlalchemy, pymysql, numpy, cv2; print("imports OK")'
```

開発用の `[dev]` は本番ではインストールしません。requirements.txtは `.` を指すのでbackendで実行してください。Linux上のNumPy/OpenCVのwheel、共有ライブラリ、契約リソース上限は実サーバーで確認が必要です。依存変更時はpip freezeの結果を非公開の運用記録に保管します。

## 7. 環境変数（cPanel Setup Python App）

| 名前 | 値 |
|---|---|
| APP_ENV | production |
| DB_HOST | 契約サーバーのDBホスト（確認した値） |
| DB_PORT | 契約サーバーのDBポート（確認した値） |
| DB_NAME | lprbxdmg_battlecats_prod |
| DB_USER | 本番専用・可能ならSELECTのみのユーザー |
| DB_PASSWORD | 本番ユーザーの秘密値 |
| LOG_LEVEL | INFO（省略時もINFO）。WARNING/ERROR/CRITICALも可 |

DB_*の5項目が空・未設定、ポートが不正、APP_ENVが不正なら起動失敗します。DBユーザーは本番DBだけに権限を付与し、開発DBユーザーと共用しないでください。SQLALCHEMY_DATABASE_URIというOS変数を別に設定する必要はありません。FLASK_DEBUGを本番で設定しないでください。

Passengerは.envを自動読込しません。設定はソース・ZIPに含めずcPanelから供給します。保存後は対象アプリを再起動します。

## 8. PassengerとSPA（cPanel / ファイルマネージャー）

設定：Python 3.12.16、Application rootは上記production、Application URLは `https://battlecats-sim.com/api/`、startup fileは `passenger_wsgi.py`、entry pointは `application`。

Flaskは従来どおり `/api/...` を登録します。WSGIアダプターはSCRIPT_NAMEが `/api`（末尾スラッシュも許容）のときだけ、PATH_INFOが `/health` なら `/api/health` に補正します。既に `/api/health` なら追加しません。補正後SCRIPT_NAMEを空にして二重のプレフィックスを避けます。SCRIPT_NAMEが空ならPATH_INFOを変更しません。

| SCRIPT_NAME | PATH_INFO | Flaskへ渡すパス |
|---|---|---|
| 空 | /api/health | /api/health |
| /api | /health | /api/health |
| /api | /api/health | /api/health |

実サーバーでこの形式になるかは未検証です。想定外の形式で404になる場合、認証ヘッダーや全環境変数を出力せず、管理者の一時診断でSCRIPT_NAMEとPATH_INFOの2項目のみ確認して診断を撤去します。その結果に基づいてアダプターを再検討します。推測でcPanel URLやFlaskプレフィックスを重ねて変更しないでください。

Document rootの既存.htaccessを退避し、cPanel/Passenger生成部分を保持して、spa.htaccessのBEGIN〜ENDブロックを後ろへマージします。ブロックが既にあればその範囲だけ更新します。既存ルールに先行する全面書き換えがある場合は競合を確認してください。設定ファイル全体を置き換えないでください。

SPAルールは `/api`、`/images`、実在ファイル・ディレクトリを除外します。存在しない画像・APIをindex.htmlに変換しません。cPanelでアプリを編集した後もルールが保持されているか確認します。最後にSetup Python AppのRestartを実行します。

## 9. 動作確認（公開後の担当者作業。今回は未実施）

Macターミナル、任意のディレクトリ：

```bash
curl -i https://battlecats-sim.com/api/health
curl -i https://battlecats-sim.com/api/characters
curl -i https://battlecats-sim.com/api/characters/138
curl -i https://battlecats-sim.com/api/characters/138/editor
curl -i -X PUT https://battlecats-sim.com/api/characters/138/editor
curl -i https://battlecats-sim.com/api/api/health
curl -i https://battlecats-sim.com/images/missing.png
```

healthは200/JSON、一覧・存在するIDの詳細は200/JSON。138が本番に存在しなければ確認済みIDを使用。編集GET/PUTは404（DBに書き込まないルートであることを先に確認）、二重apiと存在しない画像も404でHTMLのSPAにならないことを確認します。

healthはDB接続を確認しません。DB接続確認は、cPanelのアプリ環境変数がCLIシェルにも供給されていることを確認した上で、サーバーターミナルのbackendディレクトリから次を実行できます。

```bash
flask --app app check-db
```

これはSELECT 1のみです。cPanelの環境変数はSSHシェルに自動継承されるとは限りません。継承されない場合は安全な運用方法で供給し、パスワードをコマンド履歴へ直書きしないでください。通常の一覧APIが200で実データを返すことでもDB経路を検証できます。db upgrade、db migrate、データ収集ツールはこの手順では実行しません。

ブラウザーで `/characters` と `/characters/<ID>` を直接開き、リロード、画像、形態切替、レベル・本能・超本能・お宝設定を確認。編集リンクがなく、`/characters/<ID>/edit` は「ページが見つかりません」となり、editor API通信が起きないことを確認します。一般ユーザーの計算入力は維持しています。

## 10. ログ / 更新 / ロールバック

ログはFlask標準ハンドラーから通常stderrへ出します。実際のPassengerログパス・cPanelのErrors画面での閲覧可否は契約環境で確認してください。LOG_LEVEL=INFOを基本とし、SQLエコーは無効。DB例外は接続情報を含む生のメッセージを公開しません。ログパスと保管期間を運用記録へ残します。

次回以降：Macでテスト→資材生成→現行版・設定・依存一覧のバックアップ→必要ZIPだけ反映→依存変更があればインストール→Passenger再起動→上記確認。同じソースで環境を切り替えるため、リリースのたびにソースやDB接続先を書き換える必要はありません。

失敗時はメンテナンス中に、退避したバックエンド・フロントエンド・画像・.htaccessを復元します。環境変数と依存バージョンも変更した場合は復元し、PassengerをRestartして再確認します。旧assetsの保持だけでなく、バックエンドとフロントエンドを同じリリースへ戻してください。DBは今回変更しないため復元対象外です。

## 未検証事項

実PassengerのSCRIPT_NAME/PATH_INFO、.htaccessとLiteSpeed/Passengerの処理順、実Document root、cPanel環境変数のCLI継承、Linux上のPython 3.12.16依存導入、実DBのSELECT権限・スキーマ・データ・画像キー、ログ保存先・契約上限はサーバー確認が必要です。ローカルPython 3.12の成功はColorfulBox上での成功を保証するものではありません。

## 今回のローカル検証記録

- macOS Python 3.12.3の独立仮想環境で実行依存と開発テスト依存をインストール、pip check成功。
- バックエンド：66件成功、12 subtests成功、MariaDB統合テスト1件スキップ。SQLite/モックのみ。
- フロントエンド：本番ビルド成功、単体テスト109件成功。
- Chrome E2E：本番シミュレーション、編集URL遮断、開発編集リンクの3件成功。
- backend/frontend/images ZIP生成、画像・backendの単独生成、SHA-256、ZIP整合性、除外ファイル検査、編集コードの本番JSからの除外を確認。
- ZIP展開後のpassenger_wsgi.pyを読み込み、health 200・編集API 404をDB接続なしで確認。
- .htaccessは実Webサーバーでは未検証。E2Eのリロード検証はVite previewを使用。
- 本番DB接続、アップロード、デプロイ、DB変更は実施していません。
