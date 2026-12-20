# 本能玉設定の実装レポート（2026-12-20）

## 実装範囲

キャラクター詳細画面に本能玉の選択・変更・取り外しとリアルタイム再計算を追加した。
本能→超本能→本能玉→にゃんコンボ→排出ガチャの順序で表示する。
本能玉スロットが0の場合はセクションを表示しない。

- `orb_slots` の非NULL値（0を含む）を優先。NULLは既存の3種の本能取得結果からcharacter_id単位で判定する。
- `talent_type=002` があれば2枠、001のみなら1枠、それ以外は0枠。NP設定レベルには依存しない。
- 既存SQLは有効かつ未削除の本能を取得している。スロット判定用SQLは追加していない。
- 詳細APIに本能玉種別・本能玉・区分007のランク一覧を追加。SQL数は形態数によらず15本（従来12本＋マスタ3本）。
- マスタの有効／削除条件、画像、ゲームバージョン名の扱いは既存詳細APIに準拠。履歴ではなく `is_active=1` の本能玉を使う。
- 本能玉の選択は `CharacterSettings.orbs[character_id:orb:slot]` で保持。既存本能と同じAppのReact stateで、DB保存は行わない。
- 第1・第2形態では選択を保持して効果だけ停止。第2スロットは合計Lv60で解放し、レベル低下時も選択を保持する。
- 同じ本能玉を2枠で選択できる。種別・対象・ランクで絞り込み、実際のorbsの行だけを候補にする。
- `effect_target_id=NULL` と無属性ID10を区別。属性限定なしの玉はスロット上の対象表記を省く。
- 強化玉は現在の効果・対象・本能設定で装備判定。後から条件を失った場合も選択は消さず無効理由を表示する。
- 超生命体特効は元から持つ場合の装備禁止と、本能で獲得した場合の効果停止を分ける。
- 既存AssetImageのNULL／ロード失敗フォールバックを利用。カード、罫線、色、30pxアイコンを既存本能セクションに合わせる。
- キャラクター設定全体の初期化機能は現行コードに存在しない。App初期状態で本能玉も空に初期化する。

## DB確認

読み取り接続で最新の26種・310個のマスタを確認した。効果量と物理パラメータ名はそのデータに従う。
実DBの `characters.orb_slots` は `smallint DEFAULT NULL` でNULL許容だったため、DDL・データ更新は不要であり実施していない。
本能玉所有／装備テーブルは追加していない。マスタの値も変更していない。

## 計算方法

各 `r` は選択中マスタのparameter_valuesの値であり、ランク別の数値はコードに埋め込まない。
表示名・単位はparameter_schemaを使用する。

通常の基礎ステータスは従来どおりレベル、お宝、本能、にゃんコンボの既存関数で計算する。
属性限定の本能玉は基礎体力・基礎攻撃力を変更せず、対象属性ごとの条件付きステータスに反映する。
条件付き能力は単独発動時の値として表示し、生産や戦闘を常時発動とみなさない。

| 種別コード | 計算・表示 | 2個装備 |
| --- | --- | --- |
| attack_up | 補正済みダメージにLv1基準攻撃力×base_attack_add_percent/100を最後に加算。加算分にお宝・本能・攻撃倍率を再適用しない | 加算率を合算 |
| damage_resist | 対象からの被ダメージ倍率に(100−damage_reduction_percent)/100を掛け、実質体力へ換算 | 同種2個は未確認表示 |
| strong_against | 対応するめっぽう強いの与ダメージ倍率へdamage_multiplier_add_percent/100加算。防御にはdamage_reduction_percentを掛ける | 攻撃の加算率は合算。同種防御の重複は未確認 |
| massive_damage | 対応する超ダメージ倍率へdamage_multiplier_add_percent/100加算 | 加算率を合算 |
| resistant | 対応する打たれ強いの被ダメージ倍率に(100−damage_reduction_percent)/100を掛ける | 同種2個は未確認表示 |
| resist_surge / resist_wave / resist_toxic / resist_explosions | 対応するダメージ軽減率を能力・本能の同名パラメータに合算 | 加算、100%上限 |
| resist_knockback | knockback_distance_reduction_percentを合算。距離の残存率を表示 | 加算、100%上限 |
| resist_slow / resist_curse / resist_freeze / resist_weaken | 対応するduration_reduction_percentを合算。持続時間の残存率を表示 | 加算、100%上限 |
| death_mini_surge | production_intervalごとの個体が死亡した場合の小烈波Lvと攻撃力×damage_percent/100 | 高ランク優先 |
| cashback | production_intervalごとの個体が死亡した場合の生産コスト×cashback_percent/100 | 返還率のみ合算。生産間隔は合算しない |
| legend_power_up / true_legend_power_up | 各対象ステージ限定。attack_buff_percent／defense_buff_percentを本能補正率に加算して既存ステータス関数で再計算 | 同種は高ランク優先。異なるステージを同時適用しない |
| colossus_slayer | production_intervalごとの個体について超生命体へのdamage_multiplier_percentとreceived_damage_multiplier_percentを表示 | 高ランク優先 |
| cannon_charge | production_intervalごとの個体が死亡した時の満充填量に対するcharge_percentを表示。Fへ変換しない | 高ランク優先 |
| all_attack_dodge | production_intervalごとの個体のactivation_rate_percentとdodge_duration_framesを表示 | 高ランク優先 |
| one_surge_counter | production_intervalごとの個体が烈波を受けた場合、max_counter_count回まで攻撃力×damage_percent/100 | 高ランク優先 |
| kill_attack_up | required_kills体撃破後の攻撃力×(100＋kill_attack_increase_percent)/100 | 高ランク優先 |
| shortened_cooldown | production_intervalごとの再生産をshortened_cooldown_percent%完了から開始する条件を表示 | 高ランク優先。確定F換算は保留 |
| cost_down | production_intervalごとのcost_down_percent%割引を表示。既存の固定額cost_downとは別に扱う | 高ランク優先。確定金額換算は保留 |
| first_kill_money_up | production_intervalごとの個体で、max_trigger_count回までの撃破時money_increase_percent増加を表示 | 高ランク優先 |

耐性の能力・本能合成には既存 `talentEffectValues` を使用し、元能力とenhance本能を二重加算しない。
元から無効能力がある場合と合算100%以上の場合は「無効」と表示する。
異種の防御玉（例：ダメージ軽減＋めっぽう強い強化）はそれぞれの被ダメージ倍率を掛ける。

## 未確認仕様・未実装機能

推測値は表示せず、以下は明示的に保留した。

1. **同種の属性軽減玉を2個装備した場合の合成**：参照情報に加算と乗算の相違がある。ダメージ軽減・めっぽう強い強化の防御・打たれ強い強化の該当実質体力を「同種軽減玉の重複計算未確認」と表示する。攻撃加算や耐性合算は計算する。
2. **効果強化玉＋対応する効果コンボ**：加算と乗算の順序を確定できず、該当攻撃値／実質体力は「強化玉と効果コンボの計算順未確認」とする。通常の攻撃力／体力コンボは既存処理で反映する。
3. **生産時間短縮・コスト割引の詳細な丸め、再生産下限、割引とコンボの適用順**：割合と発動条件を表示し、確定F／円には換算しない。
4. **複数の異なる条件付き能力が同時発動した値**：既存画面と同様に単独発動値を表示。撃破数、対象ステージ、何体目の生産かの戦闘シミュレーターや期待値合成は追加していない。
5. **連続攻撃・波動等の全内訳**：既存APIに攻撃内訳がないため、その制約を継承。打撃指定の効果を総攻撃力へ掛けない。通常DPSは既存の単純DPS計算であり、実ゲームの全ダメージを保証しない。
6. **実ブラウザでの最終確認**：E2Eコードは追加済みだが完走していない。PC・スマートフォンの実画面、操作、レイアウトの確認が残っている。

参照した仕様資料：

- [アオイのにゃんこDB](https://nyanko-db.aoicream.com/orbs)：装備条件・効果分類・能力玉の重複方式。
- [道場本能玉](https://bc-event.pages.dev/talent/dojo-orb/)：取得できたのはページ見出しのみ。動的本文の確認は未完了で、計算根拠にはしていない。
- [Talent Orbs Guide](https://bc-guides.draconacht.dev/guides/talent-orbs/)：ダメージ加算の基準値、条件付き能力の発動条件。
- [軽減2個を乗算とする回答](https://detail.chiebukuro.yahoo.co.jp/qa/question_detail/q13324588038)と[同種加算を引用する議論](https://www.reddit.com/r/TheBattleCatsReddit/comments/1wdo29y/stat_calculator_for_talent_stat_orbs/)：同種軽減玉の相違を確認したため保留。

## テスト結果

- `npm run build --prefix frontend`：成功（TypeScriptとVite）。既存react-routerのuse clientに関するVite警告あり。
- `npm test --prefix frontend`：14ファイル、171件成功。
- `.venv/bin/pytest backend/tests -q`：154件成功、1件スキップ、12サブテスト成功。スキップは明示実行が必要な実DB統合テスト。
- `git diff --check`：成功。
- 追加テスト：0/1/2枠、3種の本能由来の判定、明示例外、固定SQL数、有効／削除フィルタ、NULLとID10、画像NULL、Lv59/60、選択保持、取り外し、対象属性、効果対象本能、耐性100%、既存無効、重複の加算・高ランク優先、未確認の軽減合成、全26種の実マスタスキーマ、コンポーネント静的描画。
- E2E：初回はサンドボックスのlisten制限。許可された再実行ではJSON import attributeの不足でテスト開始前に停止。修正したが、その後の再実行が許可されなかったため未完了。ブラウザ連携も利用不可だった。

## 今回変更したファイル

API：

- `backend/app/services/character_detail.py`
- `backend/app/services/character_detail_queries.py`
- `frontend/src/features/characters/api/characterDto.ts`
- `frontend/src/features/characters/api/validateCharacter.ts`

画面・状態：

- `frontend/src/app/App.tsx`
- `frontend/src/features/characters/model/state.ts`
- `frontend/src/features/characters/pages/CharacterDetailPage.tsx`
- `frontend/src/features/characters/components/CharacterOrbs.tsx`（追加）
- `frontend/src/features/characters/components/CharacterStats.tsx`
- `frontend/src/styles.css`

計算：

- `frontend/src/features/characters/model/orbs.ts`（追加）
- `frontend/src/features/characters/model/effectiveTraits.ts`（追加、効果・本能の合成を共通化）
- `frontend/src/features/characters/model/orbConditionalEffects.ts`（追加）
- `frontend/src/features/characters/model/conditionalStats.ts`
- `frontend/src/features/characters/model/characterDisplay.ts`

テスト・ドキュメント：

- `backend/tests/test_orbs.py`（追加）
- `frontend/tests/unit/orbs.test.ts`（追加）
- `frontend/tests/unit/characterOrbs.test.tsx`（追加）
- `frontend/tests/unit/orbMaster.fixture.json`（追加、読取取得した26種のSランク例。監査列等は除外）
- `frontend/tests/e2e/orbs.spec.ts`（追加）
- `docs/orb-implementation.md`（このレポート）

作業前から変更されていたCharacterTalents、talentEffectDescription、その既存テスト2件、tools/README.mdには今回の作業で変更を加えていない。
