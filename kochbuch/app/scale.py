"""Küchenwaage aus Home Assistant. Jeder Gewichtssensor geht, die Waage selbst bindet Home Assistant ein."""
import math
import urllib.error

import importer
from errors import ApiError

GRAMS = {"g": 1, "kg": 1000, "oz": 28.349523, "lb": 453.59237}


def weight(state):
    """Gewicht in Gramm, oder None, wenn der Sensor gerade nichts Brauchbares liefert."""
    try:
        n = float(state.get("state")) * GRAMS[(state.get("attributes") or {}).get("unit_of_measurement")]
    except (KeyError, TypeError, ValueError):
        return None
    return round(n, 1) if math.isfinite(n) else None


def sensors():
    if not importer.TOKEN:
        return []
    try:
        states = importer.home_assistant("GET", "states")
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    found = [{"id": s["entity_id"], "name": str((s.get("attributes") or {}).get("friendly_name") or s["entity_id"])[:120]}
             for s in states if s.get("entity_id", "").startswith("sensor.")
             and (s.get("attributes") or {}).get("unit_of_measurement") in GRAMS]
    return sorted(found, key=lambda s: s["name"].casefold())


def reading(chosen):
    """Was gerade auf der Waage liegt. live ist falsch, wenn sie schläft: Der Sensor behält dann den letzten Wert."""
    if not chosen or not importer.TOKEN:
        raise ApiError(409, "Wähle zuerst unter Mehr eine Waage aus.")
    try:
        state = importer.home_assistant("GET", f"states/{chosen}", timeout=6)
    except urllib.error.HTTPError as err:
        if err.code == 404:
            raise ApiError(409, "Home Assistant findet die Waage nicht mehr. Wähle sie unter Mehr neu aus.") from None
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    grams, link = weight(state), None
    # Die HOTO-Erweiterung sagt in einem zweiten Sensor, ob die Waage verbunden ist.
    if chosen.endswith("_weight"):
        try:
            other = f"binary_sensor.{chosen.removeprefix('sensor.').removesuffix('_weight')}_connected"
            link = importer.home_assistant("GET", f"states/{other}", timeout=6).get("state")
        except (OSError, ValueError):
            link = None
    return {"grams": grams, "live": grams is not None and link in (None, "on")}
