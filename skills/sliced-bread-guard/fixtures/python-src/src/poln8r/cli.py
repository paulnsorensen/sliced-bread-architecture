import poln8r.services.execution as execution
from .transports import Osc


def main():
    execution.run(Osc())
