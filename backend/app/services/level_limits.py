"""既存rarity.value_codeに対応するレベル上限。NULLと0を区別する。"""

RARITY_LEVEL_LIMITS = {
    'basic': (20, 90),
    'ex': (50, 0),
    'rare': (50, 80),
    'super_rare': (50, 70),
    'uber_rare': (60, 70),
    'legend_rare': (50, 9),
}


def resolve_level_limits(character):
    defaults = RARITY_LEVEL_LIMITS.get(character.get('rarity_code'), (None, None))
    normal, plus = (
        character.get(key) if character.get(key) is not None else default
        for key, default in zip(('max_level', 'max_plus'), defaults)
    )
    for value, minimum in ((normal, 1), (plus, 0)):
        if value is not None and (type(value) is not int or value < minimum):
            raise ValueError('キャラクターのレベル上限が不正です')
    return {
        'max_level': normal,
        'max_plus': plus,
        'max_total_level': normal + plus if normal is not None and plus is not None else None,
    }
