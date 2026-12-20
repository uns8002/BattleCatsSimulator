# 開発準備・データ整備ツール

## 本能玉スロット数の保存ルール

`characters.orb_slots` は、レベル・形態による装備条件を除いたキャラクターの最大装備数を保持する。ユーザー指定により、確認できない場合と装備不可（0枠）の場合はどちらも `NULL` とし、確認できた1枠・2枠のみ `1` / `2` を登録する。`0` は保存しない。型はsmallint、デフォルトはNULLを維持する。NULLだけでは「装備不可」と「未確認」を区別できないため、取得・検証レポートには判定理由を残す。

本能・超本能の有無だけからスロット数を推定しない。取得失敗・古い取得元・照合失敗の場合、既に確認して登録した1/2は消去せず保持し、今回の確認状態をレポートに記録する。更新対象はテスト環境の未削除の既存キャラクターのみとし、トランザクション内でorb_slotsと既存ルールの監査列だけを変更する。

2026-12-20の調査時点では全861体がNULL。装備可能一覧を取得できていないため、スロット数の取得・更新処理は未実装。

## にゃんコンボの取得・登録

`tools/data_collection/form_combos.py` は指定サイトの全コンボを取得し、掲載総件数・キャラクター参照総数・各コンボの人数・名称と取得元IDの重複を検証する。取得元HTMLとJSONを保存する。既存の取得クライアントのrobots.txt確認・取得間隔・TLS検証を共用する。

```bash
SSL_CERT_FILE=/etc/ssl/cert.pem .venv/bin/python -m tools.data_collection.form_combos --output output/form-combos-new.json --database lprbxdmg_nyanko_test --apply
```

`APP_ENV=development` と `--database` が実際の接続設定と一致することが必須。既存の `backend/.env` とSSHトンネルを使用する。本番には実行しない。`--apply` を省略すると照合のみ、`--database` も省略すると取得のみ。`--html output/combos-source.html` で保存済みHTMLを再検証できる。出力JSONは既存ファイルを上書きしないため、実行ごとに異なる名前を指定する。

実DBは `combo` / `forms` / `form_combo` を使用する。旧論理設計の `combo_versions` は存在しないため導入しない。既存 `form_combo` の行・IDは保持し、名称のVARCHAR(255)化、combo_id、必須form_id_1、監査列、名称一意制約、6つのFKと索引、サイズCHECK制約を整備する。既存行に必須列が欠ける場合は推測で埋めず停止する。MariaDBのDDLは暗黙コミットされるため、テーブル整備とデータ登録は別処理。登録・更新・登録結果検証は単一トランザクションで行う。

形態名のNFKC正規化・前後空白除去と形態番号の完全一致で、未削除・有効な形態を一意に照合する。元サイトのIDは監査情報にだけ保存する。効果種別は明示マッピングと `combo_code` で照合し、001/small・002/medium・003/large・004/ultimate・005/grantの対応キーがマスタJSONに存在することを検証する。効果量は保存・推測しない。未解決コンボを除いて照合済み行だけ登録する。形態データとコンボマスタは変更しない。

名称を再実行時の照合キーとし、内容が同じなら監査日時も変更しない。更新時はIDを維持する。元サイトで名称が変更された場合は新規として扱い、旧名は差分のextra_namesとして報告する（自動削除・自動改名しない）。名前付きロックとDB一意制約で重複を防止する。

JSONの `database` に新規・更新・変更なし・未登録・照合失敗件数、全未解決データ、掲載とDBの名称差分、効果別/サイズ別登録数、重複・FK・サイズの検証結果を記録する。未解決または件数差が残ると終了コード2。`complete=true` の場合だけ完了。究極は004、付与は005。指定8件は名称による明示マッピングでcombo_id 23〜30を参照し、モモパワー・ブルーパワーも通常マスタへ戻さない。未定義のコードは自動採番しない。

```bash
.venv/bin/python -m pytest tools/data_collection/test_form_combos.py -q
```

このディレクトリは、Battle Cats SimulatorのWebアプリを作るために使うツールの置き場です。サイト利用者向けのAPI・画面・シミュレーション処理はbackend/・frontend/に置きます。

```text
tools/
└── data_collection/
    └── character_images.py  # 外部サイトから形態画像を収集してDBへ登録
```

今後のデータ収集・変換・インポート用ツールも、必要になった時点で用途別にここへ追加します。Webアプリの起動や本番配布には含めません。画像認識はWebアプリの正式機能なのでbackend/app/recognition/に維持します。

## キャラクター形態画像の取得

既存のPython環境・backend/.env・SSHトンネルを使用する。リポジトリルートで実行する。初回セットアップは [ルートREADME](../README.md) を参照。バックエンドをeditable installした既存の仮想環境（`pip install -e "./backend[dev]"`）を使う。ツールが `backend/.env` を明示的に読み込み、既存の環境変数を優先する。

ID指定なしでは全キャラクターが対象になる。

```bash
.venv/bin/python -m tools.data_collection.character_images
```

通常実行で画像を `images/allies/af_md_{character_id}_{form_number}.png` に保存し、実DBの `image_assets` と `forms.image_id` を更新する。確認プロンプトや必須ドライランはない。DBの監査日時はUTC、更新者は `batch`。日時・結果・IDは `output/character-images-*.csv` から追跡できる。

1キャラクターの全形態を取得する場合は `character_id` を指定する。

```bash
.venv/bin/python -m tools.data_collection.character_images --character-id 138
```

指定キャラクターのDB上の未削除形態すべてを事前照合する。一意に照合できない形態があれば画像取得・登録を開始せず停止する。照合後の取得・登録エラーは形態単位で記録して継続する。既存画像参照がある形態はスキップする。`--form-id` との同時指定は不可。

1形態だけ試す場合はDBの `form_id` を指定する（取得元の番号ではない）。例えば提供JSONのかさじぞう第1形態は393。実DBでも対象IDを確認して使用する。

```bash
.venv/bin/python -m tools.data_collection.character_images --form-id 393
```

一覧HTMLは全体を1回取得するが、画像取得・DB登録は指定の1形態だけ。取得元・DBで一意に照合できない場合は停止し、別形態へ切り替えない。画像参照が既にある場合はスキップする。この実行も画像保存とDB更新を伴う。

オプション：`--interval 2` でリクエスト間隔を変更（最低1秒）。`--image-dir PATH` でalliesの実保存先、`--log-file PATH` でCSV出力先を指定できる。既存ログは上書きしない。

macOSで `CERTIFICATE_VERIFY_FAILED` が出る場合は、確認済みのシステムCA証明書を指定する。証明書検証は無効化しない。

```bash
SSL_CERT_FILE=/etc/ssl/cert.pem .venv/bin/python -m tools.data_collection.character_images --character-id 138
```

以前の `flask --app app import-character-images` は廃止。ツールはFlaskアプリを生成せず、`app.config.database_url_from_env()` だけを共用してSQLAlchemy接続を作る。

## 取得・照合

- 対象は https://battlecats.anypupil.com/catsuni.php?page=all&lang=ja の1ページのみ。各カードの画像src・日本語名称・明示された形態番号を使用する。
- 形態名をNFKC正規化・前後空白除去して `forms.form_name` と完全一致照合する。一意一致し、形態番号も一致するものだけを登録する。元サイトのCAT番号はDBのIDに使用しない。
- 論理削除されたキャラクター・形態は除外する。版違い等で複数候補がある場合も推測せずスキップする。
- 取得元に独立した系列名の項目がないため、キャラクター名＋形態番号による補助照合は行わない。第1形態名を系列名と決めつけない。実DBに別名テーブルもないため別名照合は未対応。CSVの取得元キャラクター名は空欄になる。
- robots.txtを実行時に確認し、禁止URLは取得しない。取得間隔・Crawl-delay・Request-rateを尊重し、並列取得や自動リトライは行わない。

## 登録と再実行

`storage_key` の一意制約とInnoDBを必須とする。同一DBの本バッチはMariaDBの名前付きロックで同時実行を防ぐ。形態行もロックして既存画像参照を再確認し、設定済みなら上書きせずスキップする。

OpenCVでPNG化し、完成ファイルを上書きなしで公開する。同じ保存先・同じ内容のファイルは再利用する。異なる内容や削除済みの同一保存キーは競合エラー。同一保存キーの登録済み画像が同じハッシュなら再利用する。別形態の保存キーまでハッシュだけで統合しない。

保存後のPNGからSHA256・寸法・サイズを取得する。画像INSERTと形態UPDATEは同一トランザクション。DB失敗時はロールバックするが、ファイルシステムとの完全なトランザクションはないためPNGを残す。再実行時に同一内容であることを検証して登録を再開できる。

個別の取得・登録エラーはCSVに記録して継続する。DB・HTTP例外は資格情報やSQL内容を漏らさないよう例外種別を記録する。全体の接続・HTML構造・事前確認エラーはバッチを停止する。正常終了でも個別エラーがあり得るため集計とCSVを確認する。

## 利用条件・対象外

2026-11-03確認時、一般クローラー向けrobots.txtでは対象パスを禁止していない。サイト説明には画像等の権利がPONOSに帰属する旨があり、画像転載の明示的な許諾は確認できていない。robots.txtの許可は転載許諾ではない。

- https://battlecats.anypupil.com/robots.txt
- https://battlecats.anypupil.com/about.php?lang=ja

このバッチはDB・画像保存のみを扱う。フロントエンドのJSONや画像配信対応表は自動更新しない。DBスキーマ・既存画像・別名定義の追加変更もしない。

## 指定8コンボの追加登録

2026-12-15対応。全件取得したHTMLから指定8件だけを抽出し、既存形態の名称・番号を照合する。通常の取得は上記 `form_combos` を使用する。

```bash
.venv/bin/python -m tools.data_collection.special_form_combos --html output/combos-eight-source.html --database lprbxdmg_nyanko_test --output output/combos-eight-registration-new.json --apply
```

`--apply` なしは事前照合のみ。全8件が照合できなければ登録しない。004/005を許可するCHECK制約へ更新し、登録は単一トランザクションで実施する。ユーザーが許可したマスタ23・24の不足ultimateキーに限り、取得元の「究極 +400%」とunit=percentを確認して400を追加する（既存キーは保持、既存ultimateが異なる場合は停止）。その他のマスタは更新・INSERTしない。

登録後にSELECTで全項目・形態とマスタの参照・キー・サイズ別件数（004が5件、005が3件）を確認し、対象外の既存行・監査日時・キャラクター情報が完全一致することを検証する。コミット後に再登録して全8件が変更なしになることも確認する。出力JSONに登録行、マスタ修正、既存不変件数、再実行結果を保存する。DDLはMariaDBの暗黙コミットとなる。
