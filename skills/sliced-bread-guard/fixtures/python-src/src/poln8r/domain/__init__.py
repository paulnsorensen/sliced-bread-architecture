from typing import Protocol as _Protocol

__all__ = ["Port"]


class Port(_Protocol):
    def send(self, size: int) -> None: ...
