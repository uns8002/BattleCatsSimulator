"""提供された詳細取得SQL。JOIN・カラム・順序は原文を維持。"""

from sqlalchemy import text

QUERIES = {
    1: text("""
SELECT c.character_id, c.character_name, c.character_short_name,
       rarity.value_name AS rarity_name, rarity.value_code AS rarity_code,
       c.max_level, c.max_plus, c.orb_slots,
       limited.value_name AS limited_name,
       collaboration.value_name AS collaboration_name
FROM characters c
LEFT JOIN category_values rarity ON rarity.group_id = '001' AND rarity.value_id = c.rarity_id AND rarity.is_deleted = 0
LEFT JOIN category_values limited ON limited.group_id = '002' AND limited.value_id = c.limited_id AND limited.is_deleted = 0
LEFT JOIN category_values collaboration ON collaboration.group_id = '003' AND collaboration.value_id = c.collaboration_id AND collaboration.is_deleted = 0
WHERE c.character_id = :character_id AND c.is_deleted = 0;
"""),
    2: text("""
SELECT f.form_id, f.character_id, f.form_number, f.form_name, f.form_short_name,
       f.hp, f.attack_power, f.knockbacks, f.movement_speed, f.attack_range,
       f.attack_frequency_frames, f.attack_startup_frames, f.respawn_frames,
       f.production_cost, ia.storage_key AS image_url, f.description_body,
       gv.game_version AS game_version_name,
       f.required_level, NULL AS required_stage_id
FROM forms f
LEFT JOIN image_assets ia ON ia.image_id = f.image_id AND ia.is_deleted = 0
LEFT JOIN game_versions gv ON gv.game_version_id = f.game_version_id AND gv.is_deleted = 0
WHERE f.character_id = :character_id AND f.is_active = '1' AND f.is_deleted = 0
ORDER BY f.form_number, f.form_id;
"""),
    3: text("""
SELECT fet.form_id, fet.form_effect_target_id, et.effect_target_id,
       et.effect_target_code, et.effect_target_name, et.effect_target_short_name,
       ia.storage_key AS image_url
FROM form_effect_targets fet
JOIN forms f ON f.form_id = fet.form_id
LEFT JOIN effect_targets et ON et.effect_target_id = fet.effect_target_id AND et.is_deleted = 0
LEFT JOIN image_assets ia ON ia.image_id = et.image_id AND ia.is_deleted = 0
WHERE f.character_id = :character_id AND f.is_active = '1' AND f.is_deleted = 0
  AND fet.is_active = '1' AND fet.is_deleted = 0
ORDER BY fet.form_id, fet.form_effect_target_id;
"""),
    4: text("""
SELECT fe.form_id, fe.form_effect_id, e.effect_id, e.effect_code,
       e.effect_name, e.effect_short_name, e.parameter_schema,
       fe.attack_order, fe.parameter_values, ia.storage_key AS image_url
FROM form_effects fe
JOIN forms f ON f.form_id = fe.form_id
LEFT JOIN effects e ON e.effect_id = fe.effect_id AND e.is_deleted = 0
LEFT JOIN image_assets ia ON ia.image_id = e.image_id AND ia.is_deleted = 0
WHERE f.character_id = :character_id AND f.is_active = '1' AND f.is_deleted = 0
  AND fe.is_active = '1' AND fe.is_deleted = 0
ORDER BY fe.form_id, fe.form_effect_id;
"""),
    5: text("""
SELECT fa.form_id, fa.form_ability_id, a.ability_id, a.ability_code,
       a.ability_name, a.ability_short_name, a.parameter_schema,
       fa.parameter_values, ia.storage_key AS image_url
FROM form_abilities fa
JOIN forms f ON f.form_id = fa.form_id
LEFT JOIN abilities a ON a.ability_id = fa.ability_id AND a.is_deleted = 0
LEFT JOIN image_assets ia ON ia.image_id = a.image_id AND ia.is_deleted = 0
WHERE f.character_id = :character_id AND f.is_active = '1' AND f.is_deleted = 0
  AND fa.is_active = '1' AND fa.is_deleted = 0
ORDER BY fa.form_id, fa.form_ability_id;
"""),
    6: text("""
SELECT
    fm.form_id,
    fm.form_material_id,
    m.material_id,
    m.material_code,
    m.material_name,
    m.material_short_name,
    m.material_type,
    fm.required_quantity,
    ia.storage_key AS image_url
FROM form_materials fm
INNER JOIN forms f
    ON f.form_id = fm.form_id
LEFT JOIN materials m
    ON m.material_id = fm.material_id
   AND m.is_deleted = 0
LEFT JOIN image_assets ia
    ON ia.image_id = m.image_id
   AND ia.is_deleted = 0
WHERE f.character_id = :character_id
  AND f.is_active = '1'
  AND f.is_deleted = 0
  AND fm.is_active = '1'
  AND fm.is_deleted = 0
ORDER BY fm.form_id, fm.form_material_id;
"""),
    7: text("""
SELECT t.character_id, t.form_effect_target_talent_id AS talent_id, t.effect_target_id,
       et.effect_target_code, et.effect_target_name, et.effect_target_short_name,
       ia.storage_key AS image_url, t.talent_type, cv.value_name AS talent_type_name,
       t.np_id, np.max_level, np.lv1, np.lv2, np.lv3, np.lv4, np.lv5,
       np.lv6, np.lv7, np.lv8, np.lv9, np.lv10
FROM form_effect_target_talents t
LEFT JOIN effect_targets et ON et.effect_target_id = t.effect_target_id AND et.is_deleted = 0
LEFT JOIN image_assets ia ON ia.image_id = et.image_id AND ia.is_deleted = 0
LEFT JOIN category_values cv ON cv.group_id = '004' AND cv.value_id = t.talent_type AND cv.is_deleted = 0
LEFT JOIN np ON np.np_id = t.np_id AND np.is_deleted = 0
WHERE t.character_id = :character_id
  AND t.is_active = '1' AND t.is_deleted = 0
ORDER BY t.form_effect_target_talent_id;
"""),
    8: text("""
SELECT t.character_id, t.form_effect_talent_id AS talent_id, t.effect_id,
       e.effect_code, e.effect_name, e.effect_short_name, e.parameter_schema,
       ia.storage_key AS image_url, t.attack_order, t.parameter_values,
       t.talent_type, cv.value_name AS talent_type_name, t.np_id,
       np.max_level, np.lv1, np.lv2, np.lv3, np.lv4, np.lv5,
       np.lv6, np.lv7, np.lv8, np.lv9, np.lv10
FROM form_effect_talents t
LEFT JOIN effects e ON e.effect_id = t.effect_id AND e.is_deleted = 0
LEFT JOIN image_assets ia ON ia.image_id = e.image_id AND ia.is_deleted = 0
LEFT JOIN category_values cv ON cv.group_id = '004' AND cv.value_id = t.talent_type AND cv.is_deleted = 0
LEFT JOIN np ON np.np_id = t.np_id AND np.is_deleted = 0
WHERE t.character_id = :character_id
  AND t.is_active = '1' AND t.is_deleted = 0
ORDER BY t.form_effect_talent_id;
"""),
    9: text("""
SELECT t.character_id, t.form_ability_talent_id AS talent_id, t.ability_id,
       a.ability_code, a.ability_name, a.ability_short_name, a.parameter_schema,
       ia.storage_key AS image_url, t.attack_order, t.parameter_values,
       t.talent_type, cv.value_name AS talent_type_name, t.np_id,
       np.max_level, np.lv1, np.lv2, np.lv3, np.lv4, np.lv5,
       np.lv6, np.lv7, np.lv8, np.lv9, np.lv10
FROM form_ability_talents t
LEFT JOIN abilities a ON a.ability_id = t.ability_id AND a.is_deleted = 0
LEFT JOIN image_assets ia ON ia.image_id = a.image_id AND ia.is_deleted = 0
LEFT JOIN category_values cv ON cv.group_id = '004' AND cv.value_id = t.talent_type AND cv.is_deleted = 0
LEFT JOIN np ON np.np_id = t.np_id AND np.is_deleted = 0
WHERE t.character_id = :character_id
  AND t.is_active = '1' AND t.is_deleted = 0
ORDER BY t.form_ability_talent_id;
"""),
    10: text("""
SELECT effect_target_id, effect_target_code, effect_target_name, effect_target_short_name
FROM effect_targets
WHERE is_deleted = 0
ORDER BY effect_target_id;
"""),
    11: text("""
SELECT f.form_id, fc.form_combo_id, fc.form_combo_name,
       c.combo_id, c.combo_name, c.combo_short_name, c.parameter_values, fc.effect_size
FROM forms f
JOIN form_combo fc ON EXISTS (
    SELECT 1 FROM forms required_form
    WHERE required_form.form_id IN
        (fc.form_id_1, fc.form_id_2, fc.form_id_3, fc.form_id_4, fc.form_id_5)
      AND required_form.character_id = f.character_id
      AND required_form.form_number <= f.form_number
      AND required_form.is_active = '1' AND required_form.is_deleted = '0'
)
JOIN combo c ON c.combo_id = fc.combo_id AND c.is_deleted = '0'
WHERE f.character_id = :character_id AND f.is_active = '1' AND f.is_deleted = '0'
  AND fc.is_deleted = '0'
ORDER BY f.form_id, fc.form_combo_id;
"""),
    12: text("""
SELECT fc.form_combo_id, slots.slot_number, m.form_id, m.character_id, m.form_name,
       ia.storage_key AS image_url
FROM form_combo fc
JOIN (SELECT 1 AS slot_number UNION ALL SELECT 2 UNION ALL SELECT 3
      UNION ALL SELECT 4 UNION ALL SELECT 5) slots ON 1 = 1
JOIN forms m ON m.form_id = CASE slots.slot_number
    WHEN 1 THEN fc.form_id_1 WHEN 2 THEN fc.form_id_2 WHEN 3 THEN fc.form_id_3
    WHEN 4 THEN fc.form_id_4 WHEN 5 THEN fc.form_id_5 END
    AND m.is_deleted = '0' AND m.is_active = '1'
LEFT JOIN image_assets ia ON ia.image_id = m.image_id AND ia.is_deleted = '0'
WHERE fc.is_deleted = '0' AND EXISTS (
    SELECT 1 FROM forms f
    WHERE f.character_id = :character_id AND f.is_active = '1' AND f.is_deleted = '0'
      AND EXISTS (
          SELECT 1 FROM forms required_form
          WHERE required_form.form_id IN
              (fc.form_id_1, fc.form_id_2, fc.form_id_3, fc.form_id_4, fc.form_id_5)
            AND required_form.character_id = f.character_id
            AND required_form.form_number <= f.form_number
            AND required_form.is_active = '1' AND required_form.is_deleted = '0'
      )
)
ORDER BY fc.form_combo_id, slots.slot_number;
"""),
    13: text("""
SELECT orb_type_id, orb_type_code, orb_type_name, orb_type_short_name, parameter_schema
FROM orb_types WHERE is_deleted = '0' ORDER BY orb_type_id;
"""),
    14: text("""
SELECT o.orb_id, o.orb_type_id, o.effect_target_id, o.orb_rank_id,
       o.parameter_values, o.image_id, ia.storage_key AS image_url,
       gv.game_version AS game_version_name
FROM orbs o
JOIN orb_types ot ON ot.orb_type_id = o.orb_type_id AND ot.is_deleted = '0'
JOIN category_values rank_value ON rank_value.group_id = '007'
 AND rank_value.value_id = o.orb_rank_id AND rank_value.is_deleted = '0'
LEFT JOIN effect_targets et ON et.effect_target_id = o.effect_target_id AND et.is_deleted = '0'
LEFT JOIN image_assets ia ON ia.image_id = o.image_id AND ia.is_deleted = '0'
LEFT JOIN game_versions gv ON gv.game_version_id = o.game_version_id AND gv.is_deleted = '0'
WHERE o.is_active = '1' AND o.is_deleted = '0'
 AND (o.effect_target_id IS NULL OR et.effect_target_id IS NOT NULL)
ORDER BY o.orb_type_id, o.effect_target_id, o.orb_rank_id, o.orb_id;
"""),
    15: text("""
SELECT value_id AS orb_rank_id, value_name AS orb_rank_name
FROM category_values WHERE group_id = '007' AND is_deleted = '0' ORDER BY value_id;
"""),
}
