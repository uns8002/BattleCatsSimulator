# 取得済み敵データの開発DB登録

`import_enemies.py` は `output/enemy-trial/collected.json` と保存済みHTML・PNGを
検証して登録する。ネットワーク収集は行わない。既存の `backend/.env` を使用する。

```sh
.venv/bin/python tools/import_enemies.py \
  --source-ids 0,1,2,3,4 --count 5 \
  --expected-database lprbxdmg_nyanko_test \
  --log output/enemy-trial/validation.json
```

書き込む場合は `--apply` を追加し、別のログ名を指定する。`APP_ENV=development`、
指定DB名との一致、DB名の `_test` 接尾辞を必須とする。接続資格情報はログに出さない。

- anypupilの保存済みHTMLを取得JSONと照合する。
- 攻撃前隙→攻撃頻度F、攻撃後隙→攻撃発生F、コスト→基本撃破金額。
  HP・攻撃力は100%。2026-12-30のユーザー指定に基づく。
- `source/db-????.html` の日本語名で補助データを照合。内部JSONの8ステータスを
  比較し、Version 1.0は1.0.0へ正規化して既存マスタと照合する。
  バージョンが取得できない／マスタにない場合はNULL、一致が複数なら停止する。
- 実PNG、SHA-256、寸法、サイズ、ID+1、保存キーを検証する。
- 全対象を1トランザクションで登録。画像IDはAUTO_INCREMENT、敵IDは明示指定。
- 同じデータの再実行はスキップ。既存敵・画像の相違はロールバックして停止。
  自動上書き・リビジョンの追加は行わない。
- 既存味方・バージョン・既存画像を比較し、コミット後のSELECTをログへ保存する。
- ログ親ディレクトリは事前に用意する。取得キャッシュと画像はGit管理対象外。

## 一覧ページを巡回する全件収集

```sh
.venv/bin/python tools/collect_enemies.py --directory output/enemy-full
.venv/bin/python tools/import_enemies.py \
  --directory output/enemy-full --all-cached --skip-invalid \
  --expected-database lprbxdmg_nyanko_test --log output/enemy-full/validation.json
```

検証ログを確認してから、同じ登録コマンドに `--apply` を追加する。
`--source-ids` と `--count` で小規模な取得／登録も可能。

取得処理は一覧ページの数値ページングリンクを巡回し、掲載された詳細URL・画像URLを
使用する。敵IDの連番や最終IDからの推測はしない。全ページの連続性・ID重複・
一覧と詳細のID／名前を検証する。`page=all` は使用しない。

アクセス間隔は最低1秒。robots.txtを確認し、429/一時的な5xx等は回数を制限して再試行する。
既存キャッシュは再利用し、未取得分から再開する。同じ出力ディレクトリでの並列実行は禁止。
将来の更新取得には新しい出力ディレクトリを指定する。異なる内容の既存画像は上書きしない。

補助サイトは一覧の名前から詳細URLを特定する。曖昧な名前は紐付けず、取得できない任意項目は
NULLにする。ステータスの相違はcomparisonに記録し、登録には指定された主取得元anypupilの
値を使う。登録済みレコードとの相違は引き続き停止する。マスタにない／重複したバージョンは
NULLにしてログに残す。`--skip-invalid` は検証不能な敵を除外して他の検証済みデータを登録する。
攻撃しない敵の明示された0Fは保持する（NULLと混同しない）。

収集ログはcollection.jsonl、catalog.json、collected.json。登録ログには除外理由・
補助サイトとの差分・バージョン不一致・実SELECT結果を含める。既存レコードの更新時の
リビジョン作成は未実装であり、競合時に停止して履歴を保護する。
