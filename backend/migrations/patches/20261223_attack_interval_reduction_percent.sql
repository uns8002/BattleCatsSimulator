-- テスト環境で移行した6件をPK指定で更新する。
-- 数値や他のパラメータは保持し、キー名だけ変更する。
UPDATE form_ability_talents
SET parameter_values = JSON_REMOVE(
    JSON_SET(
        parameter_values,
        '$.attack_interval_reduction_percent',
        JSON_EXTRACT(parameter_values, '$.attack_frequency_reduction_frames')
    ),
    '$.attack_frequency_reduction_frames'
)
WHERE form_ability_talent_id IN (98, 848, 849, 850, 860, 868)
  AND JSON_CONTAINS_PATH(parameter_values, 'one', '$.attack_frequency_reduction_frames') = 1
  AND JSON_CONTAINS_PATH(parameter_values, 'one', '$.attack_interval_reduction_percent') = 0;
