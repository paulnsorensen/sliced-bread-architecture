from ._plan import build as _build

__all__ = ["plan"]


def plan(size):
    return _build(size)
