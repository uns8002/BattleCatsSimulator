import pytest

from app.services.level_limits import resolve_level_limits


@pytest.mark.parametrize('code,normal,plus', [
    ('basic', 20, 90), ('ex', 50, 0), ('rare', 50, 80),
    ('super_rare', 50, 70), ('uber_rare', 60, 70), ('legend_rare', 50, 9),
])
def test_defaults(code, normal, plus):
    assert resolve_level_limits({'rarity_code': code, 'max_level': None, 'max_plus': None}) == {
        'max_level': normal, 'max_plus': plus, 'max_total_level': normal + plus,
    }


@pytest.mark.parametrize('normal,plus,expected', [
    (60, None, (60, 80)), (None, 60, (50, 60)),
    (None, 0, (50, 0)), (40, 10, (40, 10)),
])
def test_independent_overrides(normal, plus, expected):
    result = resolve_level_limits({'rarity_code': 'rare', 'max_level': normal, 'max_plus': plus})
    assert result == dict(zip(('max_level', 'max_plus', 'max_total_level'), (*expected, sum(expected))))


def test_unknown_rarity_is_not_guessed():
    assert resolve_level_limits({})['max_total_level'] is None
    assert resolve_level_limits({'max_level': 40, 'max_plus': 0})['max_total_level'] == 40


@pytest.mark.parametrize('key,value', [('max_level', 0), ('max_plus', -1), ('max_plus', 1.5)])
def test_invalid_override(key, value):
    with pytest.raises(ValueError):
        resolve_level_limits({'rarity_code': 'ex', key: value})
