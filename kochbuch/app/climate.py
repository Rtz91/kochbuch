"""Temperatursensoren aus Home Assistant, für die Hefe im Pizzateig-Rechner."""
import math

import importer
from errors import ApiError


def degrees(value, unit):
    """Messwert in °C, oder None, wenn der Sensor gerade nichts Brauchbares liefert."""
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(n):
        return None
    return round((n - 32) / 1.8 if unit == "°F" else n, 1)


def sensors():
    """Alle Temperatursensoren und Thermostate mit ihrem aktuellen Wert."""
    if not importer.TOKEN:
        return []
    try:
        states = importer.home_assistant("GET", "states")
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    found = []
    for s in states:
        eid, about = s.get("entity_id", ""), s.get("attributes") or {}
        unit = about.get("unit_of_measurement")
        if eid.startswith("sensor.") and unit in ("°C", "°F"):
            value = degrees(s.get("state"), unit)
        elif eid.startswith("climate.") and "current_temperature" in about:
            value = degrees(about["current_temperature"], about.get("temperature_unit"))
        else:
            continue
        found.append({"id": eid, "name": str(about.get("friendly_name") or eid)[:120], "value": value})
    return sorted(found, key=lambda s: s["name"].casefold())
