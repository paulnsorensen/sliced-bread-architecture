"""Launcher for sliced-bread-guard. Needs Python 3.11+ (tomllib)."""

import sys
from pathlib import Path

MINIMUM = (3, 11)

if __name__ == '__main__':
    if sys.version_info < MINIMUM:
        sys.exit(f'sliced-bread-guard needs Python {MINIMUM[0]}.{MINIMUM[1]} or newer')

    sys.dont_write_bytecode = True  # A fresh install must not dirty the consumer tree.
    sys.path.insert(0, str(Path(__file__).resolve().parent))

    from sbguard_lib.cli import main

    sys.exit(main())
