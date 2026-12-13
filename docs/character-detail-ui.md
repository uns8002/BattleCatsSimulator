# キャラクター詳細画面

## 研究力Lv1から短縮を適用（2026-11-25・最新仕様）

ユーザー指定の計算仕様に変更し、研究力・研究力＋Lvを再生産表示に接続した。体力・攻撃力は引き続きお宝補正前のLv1基礎値として扱う。DBの格納値は変更しない。

- 中国の伝統: `floor(発動率 × 3 / 10)` F。
- 研究力: `(Lv + プラスLv) × 6` F。Lv1＋0で6F、Lv20＋10で180F。
- 再生産: `max(60, DB再生産F - お宝短縮F - 研究力短縮F - コンボ追加短縮F)`。
- 最大設定・コンボなしは270F短縮。かさじぞう396F→126F（4.20秒）。
- 研究力の入力範囲はLv1〜20／＋Lv0〜10のまま。

コンボ追加分には今回の6Fを含めない。従来の計算で `B = お宝率×0.3 + (Lv合計−1)×6` としたときの `floor(B×(1+コンボ率/100)) - floor(B)` を維持する。最大時の追加は26／52／79F、合計短縮は296／322／349Fとなる。お宝率に端数Fが発生する場合も、従来関数のコンボあり／なしの差分を維持する。コンボの実画面設定・集計は未実装であり、これは既存計算関数の引数とテストでの対応。

検証: 単体テスト57件、型チェック・本番ビルド成功。研究力1＋0、10＋0、20＋0、20＋10、端数切り捨て、コンボ小中大、60F下限、果実の非干渉、表示への接続を確認。比較用の計算結果は、ねこジュラ496→226F、召し豚のカイ2416→2146F、ホワイトラビット4516→4246F、ガネーシャ3716→3446F、ネコ166→60F。これらは保存DBスナップショットを基にした指定式の検証で、にゃんこ大戦争DBとの実測比較完了を意味しない。

変更箇所: `treasureModifiers.ts`、`characterDisplay.ts`、`TreasureSettingsFields.tsx`、単体テスト2ファイル、本記録。以下の保留・264F・中国の伝統のみ適用の記述は過去の仕様・調査履歴。

## 中国の伝統のみ再生産へ反映（2026-11-25・最新）

ユーザーの追加指示により、中国の伝統だけを詳細画面の再生産計算に接続した。
式は `max(60, DB再生産F - floor(発動率 × 3 / 10))`。短縮量を整数比で計算して切り捨て、表示の秒換算は従来どおり。
かさじぞうは0%で396F（13.20秒）、100%で366F、200%で336F、300%で306F（10.20秒）。
研究力・研究力＋Lvは引き続き保存のみ。固定6F補正、コンボ、本能による再生産短縮は追加していない。DB値は変更しない。
モーダルの説明文も中国の伝統は反映、研究力は保留と明記した。
以下の「再生産全体を保留」はこの追加指示より前の調査記録。

## お宝設定の反映・再生産調査（2026-11-25・現在の状態）

体力・攻撃力が「お宝補正前のLv1基礎値」であるというユーザー確認に基づき、お宝設定を `CharacterStats` → `statValues` → `applyTreasureStatModifiers` に接続した。設定確定時に体力・攻撃力・DPSを再計算する。形態・キャラレベル・本能の設定は保持する。再生産への接続はユーザー指示で保留し、固定6Fの調整もDB更新も行っていない。中国の伝統・研究力・果実は入力・保存・復元のみで、画面にも明記している。

体力／攻撃力の順序は既存レベル成長→お宝→本能／超本能。中間では丸めず、最終値を有理数演算で切り捨て、その整数攻撃力から既存DPS関数で再計算する。既存コンボUI・集計処理は未実装のため、コンボは計算関数の引数と単体テストのみで、実画面に新規コンボ機能は追加していない。連続攻撃の内訳は現行DTOにないため、従来の総攻撃力による単純DPSを維持し、各段の丸めを新たに推測しない。

### 再生産の追加調査

以下は保存済みDBスナップショットと保存HTMLの第一形態の比較。6キャラクター全20形態を照合し、HTMLに対するDB差はすべて+6Fだった。現在公開されているbattlecatsinfoの生データとも比較した。

| キャラクター | battlecatsinfo `catstat.tsv` のcd | anypupilの生産時間 | DBのrespawn_frames | DB−HTML |
| --- | ---: | ---: | ---: | ---: |
| ねこジュラ | 480 | 490 | 496 | 6 |
| 召し豚のカイ | 2400 | 2410 | 2416 | 6 |
| かさじぞう | 380 | 390 | 396 | 6 |
| ホワイトラビット | 4500 | 4510 | 4516 | 6 |
| 繁栄神ガネーシャ | 3700 | 3710 | 3716 | 6 |
| ネコ探査機 | 380 | 390 | 396 | 6 |

確認した事実:

- 保存済みanypupilのaboutページは、数値の出典をbattlecatsinfoとしている。公開ページのかさじぞう390、ガネーシャ3710も再確認した。一部ページは403となったため、保存HTMLを使用し、制限の回避はしていない。
- anypupilの保存HTMLでは生産時間が静的な数値として出力される。ページ内スクリプトのレベル比較計算はHP・ATK・DPSのみを対象としており、生産時間に研究力や6Fを適用する処理は確認できなかった。外部JSの取得は不可、サーバー側PHPの実装・登録時変換コードは確認できていない。
- [battlecatsinfoの生データ](https://github.com/battlecatsinfo/battlecatsinfo.github.io/blob/master/data/catstat.tsv) には上表のcdがある。[データ生成処理](https://github.com/battlecatsinfo/battlecatsinfo.github.io/blob/master/js/unit.js) は `Number(form.cd)` をそのまま格納する。
- [battlecatsinfoの表示計算](https://github.com/battlecatsinfo/battlecatsinfo.github.io/blob/master/template/js/unit.mjs) の `cd_r` は `(研究Lv−1)×6`、`cd_t` は `発動率×0.3`、`CatForm.cd` はそれらとコンボ短縮を引き60F下限を適用する。この部分に固定6Fや10Fの加算はない。
- [BCUの公開計算](https://github.com/battlecatsultimate/BCU_java_util_common/blob/slow_kotlin/battle/Treasure.java) も研究力をLv−1基準とし、最大短縮264Fと記載する。BCUは第三者実装であり、現行DBの基準を保証する資料ではない。

**未確定の点:** anypupilの表示が現在のbattlecatsinfoのcdより+10F、現行DBがHTMLより+6Fとなる理由。異なるデータ版や独自変換の可能性はあるが、変換コードがないため固定補正の存在・意味は断定しない。したがって「DB値から一律6Fを引く」処理は採用しない。かさじぞう396Fから指定の264Fを引くと132Fとなり、ユーザー提示の126Fとの整合性は未確認のまま。

保留中の計算候補関数は当初式を保持する: 中国の伝統 `率×0.3`、研究力 `(Lv＋プラスLv−1)×6`、最大264F。アプリからは呼ばない。再開にはDB登録元の再生産値の変換処理または基準条件の確認が必要。

### 今回の検証

単体テスト40件成功。0/100/200/300%の実表示、体力・攻撃力の独立設定、レベル・本能・形態との組合せ、整数化後のDPS、果実・研究力変更で再生産が変わらないことを追加検証した。型チェック・本番ビルド・変更したフロントファイルのPrettierチェック・git diff --check成功。UI/E2Eテストは新規作成せず、既存の詳細画面E2Eだけを新しい倍率・モーダル導線に合わせて更新した。既存 `character.spec.ts` は4件成功（390px／1280pxの表示、モーダル開閉、レベル・本能・形態保持、欠落値の表示）。390pxの結果画像も目視確認済み。既存の本番プレビューテストは今回は実行対象外。

今回追加で変更したファイル: `CharacterStats.tsx`、`characterDisplay.ts`、`TreasureSettingsFields.tsx`、`treasureModifiers.ts`、`tests/unit/characterDisplay.test.ts`、`tests/e2e/character.spec.ts`、本ドキュメント。保存構造・入力UIのファイル一覧は下記の2026-11-24記録を参照。以下の「未接続」はその時点の記録であり、現在未接続なのは再生産のみ。

## お宝設定の追加（2026-11-24・計算への接続は確認待ち）

詳細画面のお宝設定ボタンは画面遷移からネイティブdialogに変更。右上の×、Escape、背景クリックで閉じる。基本ステータス5項目と果実7項目をグループ表示し、＋／−と直接入力に対応する。直接入力はフォーカスを外すかEnterで確定し、整数の範囲外値は上下限に補正、小数・空欄・不正文字列は直前の確定値に戻す。スライダー、保存／適用／キャンセル、フッタは設けない。既存stepper等のスタイルを再利用し、狭い画面では行を折り返し、モーダル内をスクロールする。

全キャラクター共通のProviderをルーターの外側に置く。確定時に状態更新とLocalStorage保存を行い、キャラクター・形態・レベル・本能の状態とは独立する。従来の `/settings/treasures` も同じ入力コンポーネントを使用する。果実は入力・保存・復元のみ。保存APIが使えない場合はメモリー上で保持して画面に通知する。

### 元データ・既存処理の調査結果

- 実DBから保存された `tools/talent_scraper/db_snapshot.json` と `output/catid_106/schema_snapshot.json` を確認した。今回ライブDBへの接続・更新は行っていない。
- 現行テーブルは `forms.hp` / `attack_power` / `respawn_frames`。DDLのコメントは体力／攻撃力／再生産時間のみで、基準レベル、お宝、施設、下限適用の条件は記録されていない。`docs/database/04-stats.md` の補正前保存という方針は将来設計であり、現行データの証明にはならない。
- 保存DBのネコは体力100、攻撃力8、再生産166F。提供JSONのかさじぞうは体力900、攻撃力400、再生産396F。これらの数値だけから補正条件は断定しない。再生産値への264Fの加算による逆算も行わない。
- 既存画像収集ツールは画像・識別情報、本能スクレイパーは本能を取得する。基本ステータスの登録時に使用した変換処理はリポジトリで見つからなかった。
- APIはDB値をそのまま返す。既存 `calculateBaseStats` は暫定式 `保存値 × (level + 4) / 5`。お宝の固定倍率や研究力の固定短縮はない。
- 本能・超本能は同じ解析処理で、体力／攻撃力の率を加算後に一度乗算し、中間丸めなし。既存DPSは `floor(攻撃力 × 30 / 攻撃頻度F)`。現コードの単純DPS判定は全形態trueで、連続攻撃の内訳はDTOにない（上記の古い記録との差異）。今回これを推測で修正していない。
- 再生産は既存では保存値をそのまま表示する。マスターに `recover_speed_up` / `recover_speed_reduction_frames` はあるが、保存スナップショットに該当する本能行はなく、フロントの適用処理もない。適用順序は未確定。
- にゃんコンボは未実装。補正率の既存集計処理もない。今回コンボ設定・集計機能は追加していない。

### 独立計算関数と未接続の理由

`treasureModifiers.ts` に、**補正前と確認済みの入力専用**の関数と単体テストを追加した。DB保存値の条件が未確定のため、`statValues` にはまだ接続していない。UIにも「元データの補正条件を確認中」と表示しており、設定変更によるステータス再計算は未完了。

- 体力／攻撃力: `floor(レベル補正済み値 × (200 + お宝率) / 200 × (100 + 本能合計率) / 100 × (100 + コンボ率) / 100)`。
- 適用順はレベル→お宝→本能・超本能→コンボ。既存の中間値を丸めない方針を保ち、最終整数化だけ切り捨てる。倍率を十進有理数としてBigIntで計算し、浮動小数点誤差による1の欠落を防ぐ。
- 再生産短縮: `floor((お宝率 × 0.3 + (研究Lv + 研究＋Lv - 1) × 6) × (1 + コンボ率 / 100))`。
- 再生産結果: `max(60, 補正前F - 直接短縮本能F - 上記短縮量)`。直接短縮本能Fは独立関数の引数のみで、既存本能パーサーには未接続。ゲーム仕様としてこの順序が確認済みという意味ではない。
- 既存のDPS・攻撃間隔本能・コスト計算・フレーム表示は変更していない。攻撃間隔本能を取得する際の既存の四捨五入も今回の変更対象外。

### LocalStorage

キーは `battle-cats-simulator:treasure-settings`。初期値はお宝がすべて300、研究力20＋10。欠落・型不正・小数は項目ごとの初期値、不正JSONは全初期値へ戻す。範囲外整数は上下限に補正する。

```json
{
  "treasures": {
    "health": 300, "attack": 300, "production": 300,
    "red": 300, "floating": 300, "black": 300, "angel": 300,
    "metal": 300, "alien": 300, "zombie": 300
  },
  "research": { "level": 20, "plusLevel": 10 }
}
```

### 変更・追加ファイル

- `frontend/src/features/settings/model/treasureSettings.ts`: 定義・正規化・入力確定・復元。
- `frontend/src/features/settings/state/TreasureSettingsProvider.tsx`: 全体状態・LocalStorage保存。
- `frontend/src/features/settings/components/TreasureSettingsFields.tsx`: 共通入力。
- `frontend/src/features/settings/components/TreasureSettingsDialog.tsx`: モーダル。
- `frontend/src/features/settings/pages/SettingsPage.tsx`: 既存設定ルートにも共通入力を配置。
- `frontend/src/app/App.tsx`: Providerの配置。
- `frontend/src/features/characters/components/CharacterLevelControl.tsx`: モーダルへの導線。
- `frontend/src/features/characters/model/treasureModifiers.ts`: 未接続の純粋計算関数。
- `frontend/src/styles.css`: モーダル・設定行の表示。
- `frontend/tests/unit/treasureSettings.test.ts` / `treasureModifiers.test.ts`: 単体テスト。
- 本ドキュメント。DB・API・保存済みマスターの変更はない。

### 検証と残る確認事項

`npm test` は5ファイル32件成功。お宝0/100/200/300%、本能とコンボの乗算、端数、最大研究力、コンボ小中大、60F下限、直接短縮量との組合せ、初期値・上下限・欠落・不正値・JSON復元を検証した。`npm run build` は型チェック・本番ビルド成功（React Router由来の既存use client警告あり）。UI／E2Eテストは新規作成しておらず、ブラウザでの目視確認は未実施。

残る確認: 現行DBの体力／攻撃力のお宝補正有無、再生産の研究力・お宝条件および下限処理の有無、直接再生産短縮本能の適用順序。ユーザー要件の「特定できない場合は推測で変更しない」に従い、これらの回答後にステータス表示への接続を行う。

## 現在のデータソース（2026-10-27）

`frontend/src/features/characters/fixtures/kasajizou_character_detail_display_v3.json` は提供されたJSONの原本コピーです。プロパティ名・値・ID・`parameter_values` を変更していません。過去の画面用ダミーデータと仮の成長・補正計算は削除しました。

`npm run dev` で `/characters/138` を開くと、バックエンドなしで表示できます。ビルド・プレビューも同じJSONを読み込みます。今回の提供レスポンスは以前の開発用ダミーとは別物で、ビルドにも含めます。

## 構成

| 場所（frontend/src/配下） | 役割 |
| --- | --- |
| `features/characters/fixtures/*.json` | 将来のAPIレスポンスに相当する提供データ |
| `features/characters/api/characterDto.ts` | JSONと同じプロパティ名のDTO型 |
| `features/characters/api/validateCharacter.ts` | 取得JSONの型・null・配列・IDの検証。データは加工しない |
| `features/characters/api/characters.ts` | JSONの取得と検証。将来は取得先URLだけをAPIへ変更 |
| `features/characters/state/CharacterProvider.tsx` | 非同期取得、読み込み中・失敗・取得結果の管理 |
| `features/characters/pages/CharacterDetailPage.tsx` と `features/characters/components/` | 既存カード・形態切替・ステータス・本能の表示 |
| `features/characters/model/state.ts` | 入力レベルと本能レベルの画面状態 |
| `features/characters/model/characterDisplay.ts` | 表示値・本能の表示用投影・NP集計。ステータス補正を行わない |
| `shared/images/imageUrl.ts` / `shared/ui/AssetImage.tsx` | URL解決と画像欠損時のプレースホルダー |

DTOに画面の状態を混ぜません。`form_id` と各関連IDはそのまま保持し、本能選択は「形態ID・分類・本能ID」をキーとして画面側に保存します。同名の本能でも異なる形態間で同一設定だとは推測しません。形態・設定画面の往復では保持し、再読み込みで初期化します。

## 表示ルール

- 形態ボタンは `forms` の順序・件数どおりです。初期表示は末尾の形態で、番号やIDを決め打ちしません。
- キャラクター名・レアリティ・略称・限定区分・コラボはJSONから取得します。任意項目がnullなら表示を省略します。
- 形態名・説明・初登場バージョン・ステータス・対象・効果・能力・本能を選択形態に連動させます。第3形態のバージョンは過去の依頼文ではなく今回のJSONの `13.4.0` を表示します。
- 体力・攻撃力はLv1基準。初期選択レベルは1です。レベルを変更しても基準値は変えず、その旨を表示します。
- 時間は30F=1秒で換算します。DPSは未対応、独立した攻撃範囲フィールドはないため「未提供」とします。「範囲攻撃」「全方位攻撃」はJSONどおり能力に表示します。
- 本能は3分類（効果対象・効果・能力）を扱い、本能/超本能のカードに分けて表示します。各項目の区分・分類ラベルは省略し、縦幅を抑えます。提供JSONには能力本能だけが存在し、超本能の実データはありません。
- `effect_targets` / `effects` の本能配列は原本で空のため、非空データのID・名称プロパティは能力本能と対称の暫定型です。正式な非空レスポンスが届いた際に契約を照合してください。テスト内だけで3分類を検証し、原本へ架空データは追加していません。
- 使用NPは `np_costs` の選択レベルまでの和、次NPは次の要素です。最大レベル・費用がnull/欠損なら「未提供」とし、架空の費用を補いません。
- `parameter_values` のaction/base/step等は保持するだけで、ステータス補正や能力追加を計算しません。
- 配列が空なら「登録なし」、nullなら「未提供」と表示します。本能がない形態にも空状態のカードを表示します。

## 画像

画像はJSONの `image_url` をそのまま `/images/{storage_key}` として参照します。能力画像のキーは実ファイルに合わせて `abilities/ab_cl_*.png` に統一しました。

対応表は不要です。Viteは `allies/`・`abilities/`・`effect_targets/`・`effects/`・`materials/` 直下のPNGのみ配信します。PoC用スクリーンショットは公開しません。null・読込失敗はプレースホルダーになります。画像を追加する際は、公開用ディレクトリに配置し、JSONまたはDBの保存キーをその相対パスに合わせてください。

画像はGit管理外かつ `dist/` に含まれません。別PCでは元画像を用意し、本番では `/images/` の配信設定を行う必要があります。画像が不足する環境ではプレースホルダーになります。

## 今回の対象外

お宝設定・にゃんコンボ設定・参加コンボ・排出ガチャのダミー値は撤去しました。カードと設定画面への導線は残し、未提供・未対応を明記しています。DB・API・認識コード・DB設計は変更していません。

## 確認方法

```bash
cd frontend
npm test
npm run build
npm run test:e2e -- --workers=1
npm run format:check
```

E2EはChromeと専用ポート5183/5184を使用し、サーバーを自動起動・終了します。390px/1280pxの画面操作・NP集計・画像読込・コンソールエラー・横幅と、本番ビルドでのJSON表示を確認します。スクリーンショットは `output/ui-verification/json-390.png` と `json-1280.png` に保存されます。

### 2026-10-27 検証結果

- 提供JSONと配置ファイルはバイト単位で一致。
- 型チェック・本番ビルド成功（React Routerの既存 `use client` ビルド警告あり）。
- 単体テスト10件成功、E2E4件成功。
- 390px/1280pxで4形態・NP操作・画像読込・設定画面往復・横はみ出しなし・コンソールエラーなしを確認。
- JSONの配列順変更・null・未知画像キーと、本番ビルドでAPI不要の表示を確認。
- favicon未配置による404は、空のdata URLを明示して解消。
- Prettierチェック・`git diff --check` 成功。バックエンド・DB・既存画像の変更なし。

### 実装とテストの配置

`frontend/src/` はアプリ本体です。テストコードはすべて `frontend/tests/` にまとめています。

```text
frontend/
├── src/            # アプリ本体
└── tests/
    ├── unit/       # 関数・データ取得のテスト（npm test）
    └── e2e/        # ブラウザ操作テスト（npm run test:e2e）
```

単体テストの型チェックも従来どおりビルド時に実行します。

## 進化情報の追加（2026-10-30）

v3原本に切り替え、選択形態の `required_level`・`required_stage_id`・`materials` を既存エリアに表示します。Lv0は表示しません。ステージ条件はIDだけが提供されるため「ステージID … のクリア」と表示し、nullなら非表示です。素材はJSONの順序で画像と個数を表示し、名前はホバーのtitle、画像欠損時は代替テキストとして表示します。画像は既存 `images/materials/` の9種類を直接配信します。

今回の確認は `tsc --noEmit` のみ成功。新規テストは作成せず、既存テストは参照ファイル名をv3に更新しただけです。画面・操作確認はユーザーによる手動確認とし、ビルド・テスト・ブラウザ確認は今回実行していません。

## 基本ステータスと本能補正（2026-10-30）

Lv1〜60の基本値を `model/baseStats.ts` で計算後、`model/talentModifiers.ts` が `attack_buff_percent` / `defense_buff_percent` のbase＋step×本能レベルを解析・適用します。Lv0はbase値に関係なく未適用。ID・名称・NPでは分岐しません。同じステータスの補正率は加算して一度乗算する暫定仕様で、中間値は丸めず、表示形式は既存処理を維持しています。実ゲームの成長・端数処理との一致は未検証です。

DPSは補正後の攻撃力から `model/dps.ts` で再計算し、小数点以下を暫定的に切り捨てます。第3形態は連続攻撃の内訳がないため引き続き未対応です。未対応パラメータ・不正な係数は適用せず、解析結果の `unsupportedParameters` / `invalidParameters` にキーを保持します。actionだけでは補正しません。本能玉・お宝・コンボ・耐性等の戦闘処理は対象外です。

今回の確認は型チェックのみ。新規テスト・モックは追加せず、既存E2Eの体力本能適用後の期待値1箇所だけ更新しました。

## 本能の形態別適用

`model/talentApplication.ts` の `canApplyTalents` / `applicableTalents` を適用側の共通入口とする。APIの `form_number` が仕様の `form_no` に相当し、整数かつ3以上の場合のみ通常本能・超本能を適用する。キャラクターID・能力コードによる例外は設けない。

`statValues` は共通入口を通した本能だけを計算に渡す。第1・第2形態では本能による体力・攻撃力・コスト・攻撃頻度の補正が無効になる。お宝・研究力・レベル補正の入力や計算式は変更しない。既存の本能レベル上限・Lv0未解放の扱いも維持する。

設定は従来の `CharacterSettings.talents` にキャラクターIDと本能IDのキーで保持する。形態切り替えはこの設定を書き換えない。本能欄の設定レベル・使用NPは保持し、第1・第2形態では補正表示を「この形態では適用されません」とする。

能力・効果・対象属性の表示は現在、選択形態が元から持つデータのみを使用している。本能による能力追加・パラメータ強化・属性追加、再生産の本能補正は未実装であり、今回新たな計算式を追加していない。今後これらの適用処理を実装するときも `applicableTalents` を通した本能情報を使用する。未実装の能力が第3・第4形態で反映できるようになったことを意味しない。

移動速度上昇は `move_speed_increase` の `base + step × 本能Lv` を基礎移動速度へ加算する。割合計算や丸めは行わず、Lv0は未適用。共通の形態判定で第3形態以降だけに適用し、設定値は形態切り替えで保持する。

## キャラクター登録内容の編集

詳細画面の「登録内容を編集」から `/characters/:characterId/edit` を開きます。
キャラクター名・略称、既存の各形態の基礎ステータス・解説、形態別の対象属性・効果・特殊能力、キャラクター共通の通常本能・超本能を編集できます。対象属性・効果・特殊能力・本能は追加と削除にも対応します。

パラメータ入力は能力・効果マスタのparameter_schemaを参照します。本能は適用方法（追加／強化）と基準値・レベル増分を入力します。NPは既存マスタから選択します。時間はF、ステータスはレベル・お宝等の補正前のDB保存値を入力してください。

GET/PUT `/api/characters/:characterId/editor` を使用します。保存はトランザクションで一括実施し、取得時のバージョンハッシュが変わっていれば409で拒否します。許可した項目のみ更新でき、他キャラクターの行ID・未登録マスタ・不正なパラメータは拒否します。削除は論理削除、既存行の編集は同じ行を更新し、版・改訂IDは維持します。新規追加行の版・改訂IDはDBの既定値です。

開発時はlocalhost接続に限り認証なしで利用できます。本番ではADMIN_KEYとADMIN_ORIGINを設定し、ログイン画面の「管理者用」からキーを入力すると4時間有効な管理者Cookieを発行します。編集GET/PUTはサーバー側で認証し、PUTはOriginと専用ヘッダーも検証します。一般ユーザー向けログインは引き続き未提供です。実DBへの保存は利用者が「変更を保存」を押した時にのみ行います。

今回の編集対象外: キャラクター・形態の新規作成／削除、レアリティ・コラボ分類、画像、進化素材・進化条件、版・改訂の履歴管理、マスタ自体の編集。

生産スピードアップは `recover_speed_reduction_frames` のbase＋step×本能Lvを短縮Fとして再生産時間に適用します。お宝・研究力の短縮と合算した後、既存の60F下限を適用します。本能は第3形態以降のみ、Lv0は未適用です。本能欄では0の場合も「再生産時間 −0F」を表示します。DBの基礎値・設定レベルは変更しません。


## 2026-12-12 合計レベル入力と上限

詳細APIの `level_limits` に解決済み `max_level` / `max_plus` / `max_total_level` を追加。
共通定義は `backend/app/services/level_limits.py` の `RARITY_LEVEL_LIMITS`。
既存の共通区分定義の `value_code`（basic / ex / rare / super_rare / uber_rare / legend_rare）を使用する。
通常上限とプラス上限をそれぞれ独立してNULL時だけ既定値で補完する。0は明示値として保持。
元のDB値は詳細API直下の `max_level` / `max_plus` に保持し、解決済み値と区別する。
未登録・未知のレアリティで片方でも解決できなければ合計上限はNULL、画面は「上限未提供」として入力を無効化する。両方明示されていればレアリティ未登録でも使用可能。
既存の区分マスタ文書は設計例のため、適用環境のvalue_codeとの一致を配備前に確認する。

単一入力と既存の増減ボタンを維持し、通常上限を超えた分だけプラス値に割り当てる。
追加要望により、プラス上限0でも上段に入力と連動する `Lv.50`、下段に `最大 50` を表示（`+ 0` は省略）。初期値1を維持し、保持値が新しい上限を超えれば補正する。
空文字・負数・小数などはblur/Enter時に直前の有効値へ戻し、上限超過は入力時に合計上限へ補正。
形態切り替えではレベルを変更しない。入力右側の補足表示以外の周辺UIは維持。

### 合計レベルの成長計算

ユーザー確認により、既存の式 `base * (total_level + 4) / 5` を60超にも適用する。
`baseStats.ts` の固定60上限を削除し、正の安全な整数の合計レベルを受け付ける。入力上限は引き続きAPIのキャラクター別上限で制限する。
体力・攻撃力を既存の順序で補正し、整数化後の攻撃力からDPSを計算する。60超の計算未対応メッセージは削除。
キャラクター固有の成長係数・成長テーブル・参照キーは既存実装に存在せず、全キャラに共通式を使用する。

本能・超本能の既存適用条件は第3形態以降と本能Lv>0であり、キャラLvによる解放判定は存在しない。
通常レベルと合計レベルのどちらを使うか確認できていないため変更していない。
基本体力・攻撃力アップ、お宝、その他本能の既存計算順序と設定保持は維持する。
本能玉は未実装。にゃんコンボの画面も未実装で、既存計算関数の単体テストのみ存在する。
これらは今回新規実装しない。

### 変更ファイル

- backend/app/services/level_limits.py: 既定値と独立した上書き解決。
- backend/app/services/character_detail_queries.py / character_detail.py: DBカラム取得とAPI組み立て。
- backend/migrations/patches/20261212_character_level_limits.sql: 追加SQL。
- frontend/src/features/characters/api/characterDto.ts / validateCharacter.ts: 上限DTOと整合性検証。
- frontend/src/features/characters/model/state.ts: 入力補正に合計上限を渡す。
- frontend/src/features/characters/model/baseStats.ts: 計算の固定60上限を削除し、合計レベルに既存式を適用。
- frontend/src/features/characters/components/CharacterLevelControl.tsx: 入力・補足表示。
- frontend/src/features/characters/pages/CharacterDetailPage.tsx: 上限とレベル保持・補正。
- frontend/src/styles.css: 小さな内訳表示。
- backend/tests/test_level_limits.py / test_character_detail.py: 上限・API検証。
- frontend/tests/unit/state.test.ts / characters.test.ts / characterDisplay.test.ts: 入力・API・60超の体力・攻撃力・DPSと本能・お宝補正を検証。
- frontend/tests/e2e/character.spec.ts: 合計上限・内訳・形態保持・画面幅の検証。
- docs/character-detail-ui.md / backend-database.md: 実装と適用手順。


### 検証結果

- バックエンド: 92 passed / 1 skipped（実DB接続テスト）/ 12 subtests passed。
- フロントエンド単体: 115 passed。上限補正、DTO、Lv61/80/130の体力・攻撃力・DPS、Lv130の本能・お宝補正、既存のコンボ関数のテストを含む。
- TypeScript・本番ビルド・変更TS/CSSのPrettier・git diff --check成功。
- ブラウザ: 既存4シナリオとプラスなし1シナリオ、合計レベルの320px/390px/1280pxの3シナリオが成功（再実行を含む計8シナリオ）。各幅の画面を目視確認。
- 320px: レベル欄は画面内に収まる。第1形態の既存本能説明・NP表示が361pxまで横にはみ出すが、同じ形態のLv1と130で横幅が増えないことを確認。今回と無関係な本能欄の変更は保留。
- 実DBへのSQL適用・ゲームの正式成長倍率との照合は未実施。開発DBの既存6レアリティコードは定義との一致を確認。追加の「精霊」も `legend_rare` を使用している。


### 開発DBの500エラー調査

詳細APIを実DBで確認し、SQL01がMariaDBエラー1054、HTTP 500になることを再現。
`characters.max_level` が未追加で、`max_plus` だけSMALLINT / NULL許容で存在していた。
SQLパッチを片方追加済みでも実行可能な形へ修正し、既存SMALLINTを要求仕様のINTへ拡張する処理を追加。
ユーザーがカラムのスペルを修正した後、両カラムの存在を読み取り確認。エージェントによるDB変更は未実行。
character_id=138は両カラムNULLで、詳細APIはHTTP 200に復旧。解決済み上限は通常60・プラス70・合計130であることを確認した。
現行開発DBの型は両方SMALLINT / NULL許容。アプリはカラムの存在を前提とし、NULLをレアリティ既定値で補完する。

### 編集画面のレベル上限

`character_editor.py` の基本情報の許可項目に `max_level` / `max_plus` を追加。
編集画面の「基本情報」に「通常レベル上限」「プラス値上限」を表示し、DB保存値を編集する。
空欄はNULLとして保存し、それぞれレアリティ既定値に戻る。プラス値上限の0は明示値として保存する。
通常上限は1以上、プラス上限は0以上の整数をバックエンドでも検証する。
DBがSMALLINTの場合は32767、INTの場合は2147483647を保存上限とし、同じ範囲を編集APIのフィールド情報でフロントへ渡す。
保存は既存のトランザクション・競合チェック・認証を使用。カラム追加や実DBデータ変更は行っていない。

変更ファイル: `backend/app/services/character_editor.py`、`frontend/src/features/characters/pages/CharacterEditPage.tsx`、
`backend/tests/test_character_editor.py`、`frontend/tests/e2e/character-editor.spec.ts`、この文書。
バックエンド全体108件成功、1件スキップ、12 subtests成功。型チェック・本番ビルド成功。
開発DBへの読み取り確認で編集APIがHTTP 200を返し、NULLの両上限と有効範囲を取得できることを確認。
ブラウザテストは390px・1280pxの2件成功（モックAPI）。数値・0の送信、NULLへの戻し、再読み込み後の表示、最小値の入力制約を確認した。

### 編集入力エラーの詳細表示

入力チェック用の `EditorValidationError` を追加し、APIの既存 `error` 文字列に
「セクション / 画面の行番号 / 形態・能力名 / 項目名: 修正理由」を返す。
本能パラメータはマスタの表示名を用い、基準値・レベル増分のどちらが不正か区別する。
未入力の項目、マスタにない項目、必須・整数・範囲・文字数・選択値のエラーも具体化した。
最初に見つかった入力エラーを1件返し、保存は全体を取り消す。入力中の値は画面に保持する。
既存フロントはAPIの `error` を表示するため、実装変更はバックエンドのみで反映可能。
一般のValueError・TypeErrorやDB例外の内部情報は公開しない。

変更: `backend/app/services/editor_validation.py`（新規）、`character_editor.py`、
`backend/app/routes/editor.py`、バックエンドおよびブラウザの編集画面テスト。
バックエンド119件成功、1件スキップ、12 subtests成功。
本番反映には新規ファイルを含むバックエンド一式の更新とPythonアプリの再起動が必要。

### 波動本能の既存丸め設定と編集検証

本番公開APIのcharacter_id=312（ちびネコフィッシュ）の波動攻撃に、
`activation_rate_percent: {base: 0.0, step: 2.0, rounding: "half_up"}` があることを確認。
既存の編集検証がbase/stepの2項目だけを許可していたため、正しく入力されていても
「基準値とレベル増分の両方を入力してください」と誤表示していた。
既存の収集処理で使用している任意の `rounding: "half_up"` を許可し、保存時も保持するよう修正。
未知の追加項目・丸め指定は別の明確なエラーとし、検証を無制限に緩めない。
バックエンド123件成功、1件スキップ、12 subtests成功。編集APIの更新・再取得で丸め設定を保持するテストを追加。
本番への変更は未実施。フロント変更・DBデータ修正は不要。
