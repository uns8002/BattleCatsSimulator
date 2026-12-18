"""公開してよい編集入力エラー。DB例外や内部例外とは区別する。"""

FIELD_LABELS = {
    'character_name': 'キャラクター名', 'character_short_name': '略称',
    'max_level': '通常レベル上限', 'max_plus': 'プラス値上限',
    'form_number': '形態番号', 'form_name': '形態名', 'form_short_name': '形態の略称',
    'required_level': '進化に必要なレベル',
    'hp': '体力', 'attack_power': '攻撃力', 'knockbacks': 'ノックバック回数',
    'movement_speed': '移動速度', 'attack_range': '射程',
    'attack_frequency_frames': '攻撃頻度（F）', 'attack_startup_frames': '攻撃発生（F）',
    'respawn_frames': '再生産時間（F）', 'production_cost': '生産コスト（円）',
    'description_body': '解説', 'form_id': '対象形態', 'effect_target_id': '対象属性',
    'effect_id': '効果', 'ability_id': '特殊能力', 'talent_type': '本能区分',
    'np_id': 'NPパターン', 'attack_order': '攻撃順',
}


class EditorValidationError(ValueError):
    def __init__(self, message, field=None):
        super().__init__(message)
        self.field = field


def row_context(section_label, index, row, choices):
    parts = [section_label, f'{index + 1}行目']
    if isinstance(row, dict):
        for key in ('form_name', 'character_name'):
            if isinstance(row.get(key), str) and row[key].strip():
                parts.append(row[key][:100])
                break
        for key in ('form_id', 'effect_target_id', 'effect_id', 'ability_id'):
            option = next((o for o in choices.get(key, []) if o['value'] == row.get(key)), None)
            if option:
                parts.append(str(option['label'])[:100])
    return ' / '.join(parts)
