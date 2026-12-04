# 本能名称の仮マッピングシート

ユーザーの指示で推定した試験用の対応表です。マスタIDは保存せず、実行時にコードから解決します。正本の `mappings.json` を修正・追加してください。下表のIDは初回参照時の確認値です。

| サイト本能名 | DBマスタ名 | コード / 確認ID | parameter_schemaキー | 登録先 |
|---|---|---|---|---|
| 悪魔シールドブレイク | シールドブレイカー | shield_piercing / 9 | activation_rate_percent | form_ability_talents |
| 波動耐性 | 波動ダメージ耐性 | resist_wave / 44 | wave_damage_reduction_percent | form_ability_talents |
| 攻撃力低下耐性 | 攻撃力ダウン耐性 | resist_weaken / 40 | weaken_duration_reduction_percent | form_ability_talents |
| 動きを遅くする耐性 | 動きを遅くする耐性 | resist_slow / 42 | slow_duration_reduction_percent | form_ability_talents |
| 基本攻撃力上昇 | 基本攻撃力アップ | attack_buff / 52 | attack_buff_percent | form_ability_talents |
| 追加対象: 悪魔 | 悪魔 | aku / 9 | なし | form_effect_target_talents |
| 古代呪い無効 | 古代の呪い無効 | immune_to_curse / 37 | なし（action=addのみ） | form_ability_talents |
| 基本体力上昇 | 基本体力アップ | defense_buff / 51 | defense_buff_percent | form_ability_talents |

全件 `provisional: true`。能力は追加型 `action: add`、適用攻撃順は `NULL` と推定しています。名称だけでなくこの対応も目視確認の対象です。キャラクターの形態名には仮マッピングを使わず、無変換の全形態名完全一致を維持しています。

`game_version_id` / `revision_group_id` はユーザー指定によりNULLです。確認・変更後はツールを再実行して登録予定JSON・SQL・レポートを再生成してください。

## catid=272で追加した対応

| サイト本能名 | DBマスタ名 | コード / 確認ID | パラメータキー | 判定 |
|---|---|---|---|---|
| 攻撃力アップ | 攻撃力アップ | strengthen / 1 | strengthen_trigger_hp_percent / strengthen_attack_percent | 全項目を取得。catid=272のみ既知の相違で保留 |
| ふっとばし無効 | ふっとばし無効 | immune_to_knockback / 32 | なし | 仮対応・追加型 |
| 攻撃間隔短縮 | 攻撃間隔短縮 | attack_frequency_up / 57 | attack_frequency_reduction_frames | ユーザー指定式でFへ変換、全Lv検証 |
| 波動ダメージ無効 | 波動ダメージ無効 | immune_to_waves / 33 | なし | 仮対応・追加型 |
| 動きを止める無効 | 動きを止める無効 | immune_to_freeze / 30 | なし | 仮対応・追加型 |

攻撃力アップは仮にenhanceとしていますが、登録対象外です。サイトは「体力が100%未満の時、攻撃力23〜50%上昇」、DBは発動体力80%、攻撃倍率150（第1・2形態）／200（第3形態）です。サイトの上昇率をそのまま既存倍率に置換しません。攻撃間隔短縮はユーザー指定式 `floor((攻撃頻度F - 攻撃発生F) × 短縮率 / 100 + 0.5)` で短縮Fに変換します。279F・80Fの場合、Lv1〜10は6〜60F短縮となり、base=0 / step=6。ゲーム内部の正確な計算式は未確認です。

攻撃力アップの `unresolved_reason` は確認が済むまでSQL生成を止めます。規則確定時にはこの理由欄だけでなく、定数・条件・単位換算の実装も合わせて更新してください。

## catid=194（アキラ）で追加した対応

| サイト本能名 | マスタコード | キー | 扱い |
|---|---|---|---|
| 動きを止める | effects.freeze | activation_rate_percent / freeze_duration_frames | 発動率と時間を独立抽出、1秒=30Fで変換 |
| 生き残る | abilities.survives | activation_rate_percent | 28〜100%、base=20 / step=8 |
| 烈波攻撃 | abilities.surge_attacks | activation_rate_percent / surge_level / surge_start_range / surge_end_range | 確率・Lv・開始位置・終了位置を格納 |

生き残るの「致死ダメージを1回だけ耐える」は能力の説明であり、レベルによって変化するパラメータではありません。この完全一致フレーズだけを数値残存チェックから除外し、原文には保持します。その他の説明内数値は従来どおり未解決として検出します。

攻撃力アップの共通警告からガネーシャ固有の100%・80%を取り除きました。アキラの原文は体力33%未満です。補正機能は保留のままで、サイト原文の補正は行っていません。

停止は「発動率%で動きを止める、持続 最小秒 -> 最大秒」の形式に対応。固定発動率40%はbase=40 / step=0、停止時間1.3〜4秒は39〜120F、base=30 / step=9で保存します。マスタのキー・単位・整数型を検証し、端数Fは推測で丸めません。

全項目検証への更新後、攻撃力アップ・烈波の固定値も抽出します。以前記載した共通のunresolved_reasonによる保留は廃止し、ガネーシャだけsource_issuesで保留しています。

## catid=46（ねこジュラ）で追加した対応

| サイト本能名 | マスタコード | 全パラメータキー | 初回確認結果 |
|---|---|---|---|
| クリティカル | critical | activation_rate_percent | 1〜5%、base=0 / step=1。ただし最大Lv5に対しNPが10レベル分あり未解決 |
| ふっとばし耐性 | resist_knockback | knockback_distance_reduction_percent | 5〜50%、base=0 / step=5 |
| コスト減少 | cost_down | cost_down | ユーザー指定の共通規則で掲載額×1.5。15〜150円減少、base=0 / step=15 |

クリティカルのNPは先頭5件を切り出したり、最大Lvを10に書き換えたりせず掲載の不整合をそのまま報告します。コスト減少は取得原文を保持し、登録用の減少量を1.5倍して円へ変換します。補正機能は保留のままです。

## catid=376（ネコ探査機）で追加した対応

| サイト本能名 | マスタコード | 全パラメータキー | 変換値 |
|---|---|---|---|
| バリアブレイク | barrier_breaker | activation_rate_percent | 1〜10%、base=0 / step=1 |

既存の古代呪い無効・ふっとばし耐性・基本体力上昇・基本攻撃力上昇は共通マッピングを使用します。新規対応は仮マッピングとして警告を付けます。

## catid=199（ネコサーファー）で追加した対応

| サイト本能名 | マスタコード | 全パラメータキー | 変換値 |
|---|---|---|---|
| ワープ無効 | immune_to_warp | なし | action=add |
| 呪い耐性 | resist_curse | curse_duration_reduction_percent | 16〜70%、base=10 / step=6 |

「動きを止める」は発動率2〜20%のみ掲載され、必須のfreeze_duration_framesがありません。停止時間を推測せず未解決とします。既存形態の停止時間を流用する仕様は未導入です。

## catid=417（温泉天国テルマエ）で追加した対応

| サイト本能名 | マスタコード | 全パラメータキー | 変換値 |
|---|---|---|---|
| 動きを止める耐性 | resist_freeze | freeze_duration_reduction_percent | 16〜70%、base=10 / step=6 |
| 魂攻撃 | soulstrike | なし（空schema） | action=add |

攻撃力アップは既存の全項目抽出を使用し、発動体力50%をbase=50 / step=0、上昇率5〜50%をbase=0 / step=5として保持します。サイト原文の補正は行いません。

## catid=439（時空神クロノス）で追加した対応

| サイト本能名 | マスタコード | 全パラメータキー | 変換値 |
|---|---|---|---|
| 移動速度上昇 | move_speed_up | move_speed_increase | 1〜10、単位「速度」、base=0 / step=1 |
| 烈波ダメージ無効 | immune_to_surge | なし | action=add |
| 超生命体特効 | colossus_slayer | なし | action=add |

超生命体特効のschemaは空です。説明の固定倍率「（攻撃ダメージ x1.6、受けるダメージ x0.7）」だけを数値残存チェックから除外し、マスタにないパラメータは作りません。倍率は原文に保持します。別の倍率や数値が掲載された場合は未解決として検出します。烈波は既存処理で発動率5〜50%、Lv1、範囲400〜700の全4項目を抽出します。

## catid=32（ネコザイル）で追加した対応

| サイト本能名 | マスタ | 全パラメータキー | 変換値 |
|---|---|---|---|
| 撃破時お金アップ | abilities.extra_money | なし（空schema） | action=add |
| 追加対象: エイリアン | effect_targets.alien | なし | 属性追加行 |

「お金2倍（撃破時の獲得金額 x2）」は能力の固定説明として完全一致で数値残存チェックから除外します。原文は保持し、空schemaに倍率キーを新設しません。異なる倍率や追加数値は未解決になります。

## catid=13（女王猫・暗黒嬢）で追加した対応

| サイト本能名 | マスタ | 全パラメータキー | 変換値 |
|---|---|---|---|
| 攻撃力低下無効 | abilities.immune_to_weaken | なし（空schema） | action=add |
| 波動 | abilities.wave_attack | activation_rate_percent, wave_level | 発動率5〜15%、波動Lv6固定 |

波動Lvはbase=6 / step=0として抽出します。掲載発動率5〜15%はユーザー指定により、Lvごとの線形計算結果を四捨五入します（5, 6, 7, 8, 9, 11, 12, 13, 14, 15%）。SQLには数値のbase/stepと `rounding: "half_up"` を保存し、各Lvの丸め後の値でinteger定義を検証します。利用側も計算後に四捨五入してください。コスト減少20〜200は既存ルールで1.5倍し30〜300円に換算します。

## catid=149（ねこ人魚・ネコカメラマン）で追加した対応

クリティカルは最大Lv1の解放型と最大Lv2〜10の強化型を`max_level_range`で区別します。
解放型の「2%でクリティカル」はabilities.criticalのactivation_rate_percentにbase=2 / step=0、action=addとして登録します。原文全体・Lv1のみ・確率範囲を検証し、未知の表記を補完しません。既存の強化型はaction=enhanceのままです。
生き残る5〜50%、波動耐性23〜50%、基本体力・基本攻撃力2〜20%は既存処理で変換します。

## catid=25（ネコムート）で追加した対応

| サイト本能名 | マスタ | 全パラメータキー | 変換値 |
|---|---|---|---|
| 爆波 | abilities.explosion | activation_rate_percent, explosion_range | 発動率28〜100%（base=20 / step=8）、発生範囲200（base=200 / step=0） |
| 動きを遅くする無効 | abilities.immune_to_slow | なし（空schema） | action=add |

爆波の「範囲200~200」は両端が一致するため固定の発生範囲200として格納します。両端が異なる場合は単一のexplosion_rangeへ推測変換せず未解決にします。移動速度上昇1〜10は既存処理で変換します。

## catid=362（セイバー）で追加した対応

「追加対象: 古代種」をeffect_targets.relicへ仮マッピングし、form_effect_target_talentsの属性追加行を生成します。パラメータのない対象属性なのでparameter_valuesは作成しません。
波動は既存処理で発動率2〜20%（base=0 / step=2）と波動Lv3（base=3 / step=0）の両方を抽出します。古代呪い無効、基本体力・基本攻撃力2〜20%も既存処理で対応します。

## catid=307（ネコジャンパー・ネコ奥様）で追加した対応

「渾身の一撃」をabilities.savage_blowへ仮マッピングします。マスタ定義の全項目はactivation_rate_percentのみで、3〜30%をbase=0 / step=3、action=addとして登録します。
「、追加ダメージ 200%」は固定説明として完全一致で数値残存チェックから除外し、原文に保持します。マスタにない追加ダメージキーは作成しません。異なる倍率や追加数値は未解決になります。
攻撃力低下耐性・呪い耐性16〜70%、基本体力・基本攻撃力2〜20%は既存処理で対応します。

## catid=57（ネコシュバリエ・ネコパラディン）で追加した対応

ゾンビキラーはabilities.zombie_killer（空schema、action=add）へ対応します。
攻撃無効はeffects.dodge_attackへ対応し、activation_rate_percentは3〜30%（base=0 / step=3）、dodge_duration_framesは2秒×30=60F（base=60 / step=0）を格納候補にします。発動率と持続時間の両方を必須として抽出し、整数Fに変換できない場合は丸めず未解決にします。
攻撃無効のNP配列[150,20,20,20,20,25,25,25,25,25]は参照時のマスタと一致せず、SQL対象外です。NPマスタは変更せず、候補値と理由を確認用出力に残します。

## catid=125（武田信玄）で追加した対応

| サイト本能名 | 対応マスタ |
|---|---|
| 追加対象: 天使 | effect_targets.angel |
| 追加対象: 赤 | effect_targets.red（赤い敵） |
| 追加対象: ゾンビ | effect_targets.zombie |

いずれもform_effect_target_talentsへ属性追加行を生成し、parameter_valuesは作成しません。天使は通常本能、赤・ゾンビは超本能として取得した区分を保持します。追加対象の悪魔は既存マッピングで対応します。
バリアブレイク32〜50%はbase=30 / step=2、基本体力・基本攻撃力2〜20%はbase=0 / step=2、コスト減少100〜1000は1.5倍して150〜1500円（base=0 / step=150）です。

## catid=649（服部半蔵）で追加した対応

小波動をabilities.mini_waveへ仮マッピングします。activation_rate_percentは5〜50%（base=0 / step=5）、mini_wave_levelはLv3固定（base=3 / step=0）、action=addです。発動率・小波動Lvの両方を必須として抽出し、未知の数値や不正な範囲は未解決とします。
攻撃力低下無効、呪い耐性16〜70%、基本体力・基本攻撃力2〜20%は既存処理で対応します。

## catid=174（マンボ王・太平洋の主）で追加した対応

小烈波をabilities.mini_surgeへ仮マッピングします。全4項目を抽出し、activation_rate_percentは28〜100%（base=20 / step=8）、mini_surge_levelは5、mini_surge_start_rangeは500、mini_surge_end_rangeは1000（固定3項目はstep=0）、action=addです。範囲欠落・逆転や余分な数値は未解決にします。
攻撃無効17〜80%（base=10 / step=7）・持続1秒=30F、基本攻撃力2〜20%は既存処理で対応します。

## catid=257（天空神ゼウス）で追加した対応

超獣特効はabilities.behemoth_slayer（空schema、action=add）へ対応します。固定説明「「超獣特効」を獲得（攻撃ダメージ x2.5、受けるダメージ x0.6）、5%で攻撃無効を発動、持続 1秒」全体を完全一致で数値残存チェックから除外し、原文を保持します。マスタにない倍率・無効時間キーや別の攻撃無効行は作成しません。別の数値は未解決になります。
動きを遅くするはeffects.slowのactivation_rate_percent（100固定）とslow_duration_framesに対応します。掲載0.33〜1秒を30倍すると9.9〜30Fとなり、integer定義を満たさないためSQL対象外です。丸めや掲載値の補正は行いません。

## catid=47（ねこファイター・マキシマムファイター）で追加した対応

ワープ耐性をabilities.resist_warpへ仮マッピングします。マスタの全パラメータはwarp_duration_reduction_percent（ワープ時間短縮率、integer、%）で、掲載5〜50%をbase=0 / step=5、action=addとして出力します。
動きを遅くする無効、呪い耐性16〜70%、攻撃力低下無効、基本体力2〜20%は既存処理で対応します。

## catid=21（スモウネコ・ネコにぎり）で追加した対応

毒撃ダメージ無効をabilities.immune_to_toxicへ仮マッピングします。マスタのparameter_schemaは空のため、parameter_valuesはaction=addのみです。毒撃ダメージ耐性とは別の能力として扱います。
動きを止める無効・動きを遅くする無効、基本体力・基本攻撃力8〜80%（base=0 / step=8）は既存処理で対応します。

## catid=86（神龍かむくら）で追加した対応

打たれ強いはeffects.resistant、超賢者特効はabilities.sage_slayerへ仮マッピングします。両方とも空schemaのためaction=addのみです。超賢者特効の固定説明「「超賢者特効」を獲得（超賢者の妨害効果を70%軽減、超賢者の妨害耐性を無視、攻撃ダメージ x1.2、受けるダメージ x0.5）」は完全一致で数値残存チェックから除外し、原文に保持します。
超本能の動きを遅くするは発動率5〜50%のみで、必須のslow_duration_framesが掲載されていないためSQL対象外です。形態の元の効果時間からは補完しません。コスト減少100〜1000は1.5倍して150〜1500円として出力します。

## catid=519（ラスヴォース）の対応

再生産短縮はabilities.recover_speed_upのrecover_speed_reduction_frames（integer、F）に仮マッピングします。ユーザー指定により、掲載の単位省略値もフレームとして扱います。20〜200Fをbase=0 / step=20として格納し、秒換算は行いません。
超生命体特効、移動速度1〜10、基本体力・基本攻撃力2〜20%は既存処理で対応します。実DB接続に失敗した場合は保存済みマスタによる検証を参考扱いとし、現在の登録状況は未確認とします。

## catid=11（Mr.）で追加した対応

ふっとばすはeffects.knockbackに仮マッピングします。全パラメータはactivation_rate_percent（integer、%）で、3〜30%をbase=0 / step=3、action=addとして出力します。他の4件は既存処理で対応し、登録済みならINSERTを省略します。

## catid=12（猫縛り）で追加した対応

攻撃無効の固定発動率・持続時間強化形式を追加します。「40%で攻撃無効を発動、持続0.4〜1秒」はactivation_rate_percent=base40 / step0、dodge_duration_frames=base10 / step2（Lv1=12F、Lv10=30F）です。従来の発動率強化・時間固定形式も維持します。秒からFへ30倍し、整数にならない値は丸めず未解決にします。

## catid=14（ネコの箱詰め）で追加した対応

超ダメージをeffects.massive_damageへ仮マッピングします。parameter_schemaは空のため、parameter_valuesはaction=addのみです。Lv1で解放、NP75。攻撃力低下無効、動きを遅くする耐性16〜70%、基本体力・基本攻撃力8〜80%は既存処理で対応し、登録済みならINSERTを省略します。

## catid=18（ネコ忍者）で追加した対応

追加対象: 黒い敵をeffect_targets.blackへ仮マッピングします。Lv1解放・NP75でform_effect_target_talentsに出力します。攻撃無効は既存の固定発動率・持続時間強化形式で、発動率20%（base20 / step0）、持続24〜60F（base20 / step4）です。移動速度1〜10、基本体力・基本攻撃力8〜80%は既存処理で対応し、登録済みならINSERTを省略します。

## catid=19（ネコゾンビ）で追加した対応

攻撃力ダウンをeffects.weakenへ仮マッピングします。発動率40%はbase40 / step0、持続1.3〜4秒は39〜120F（base30 / step9）、敵の攻撃力を50%まで低下は低下率50%（base50 / step0）です。「X%まで低下」は100−Xをweaken_attack_reduction_percentに格納します。3項目すべて必須とし、不明な値は補完せず、整数Fにならない値も丸めません。他4件は既存処理で対応します。
