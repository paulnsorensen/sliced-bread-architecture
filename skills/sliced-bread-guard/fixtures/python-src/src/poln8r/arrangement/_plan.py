from ..domain.change_plans import Plan


def build(size):
    if size is None:
        size = 0
    return Plan(size)
