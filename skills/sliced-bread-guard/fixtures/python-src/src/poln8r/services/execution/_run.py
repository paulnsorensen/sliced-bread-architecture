from ...arrangement import plan
from ...domain import Port


def run(port: Port):
    port.send(plan(2).size)
