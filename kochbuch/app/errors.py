"""Fehler, die als verständliche Antwort beim Kochbuch ankommen."""


class ApiError(Exception):
    def __init__(self, status, message, **extra):
        super().__init__(message)
        self.status, self.body = status, {"fehler": message, **extra}
