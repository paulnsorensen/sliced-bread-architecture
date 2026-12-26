from poln8r.domain.change_plans._model import Plan


def test_plan():
    assert Plan(1).size == 1
