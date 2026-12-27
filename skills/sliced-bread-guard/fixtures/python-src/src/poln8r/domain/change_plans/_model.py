class Plan:
    def __init__(self, size):
        if size < 0:
            raise ValueError(size)
        self.size = size
