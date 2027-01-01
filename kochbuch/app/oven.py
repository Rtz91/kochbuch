"""Pizzaofen-Thermometer: Messwert lesen und die Karte für den Sperrbildschirm bauen.

Jeder Temperatursensor aus Home Assistant geht. Das Ooni-Thermometer bringt https://github.com/RookieIVG/ha-ooni dorthin."""
import re
import urllib.error

import climate
import importer
from errors import ApiError

YELLOW, RED = ("#ffd21f", "#15181a"), ("#c4121a", "#ffffff")   # Hintergrund und Schrift
LOST = 60_000                      # so lange ohne Messwert, dann steht das auf der Karte
STEP = 10                          # °C. Home Assistant erlaubt 500 Meldungen am Tag, iOS bremst bei zu vielen.
PAUSE, PAUSE_HOT, PAUSE_MANY, MANY = 30_000, 60_000, 180_000, 150


def sensors():
    """Alle Temperatursensoren, die vom Ooni zuerst."""
    found = [s for s in climate.sensors() if s["id"].startswith("sensor.")]
    return sorted(found, key=lambda s: "ooni" not in f"{s['id']} {s['name']}".casefold())


def guess(found):
    """Der Ofenfühler vom Ooni, solange noch niemand etwas gewählt hat. Die Sonden fürs Fleisch zählen nicht."""
    for s in found:
        name = f"{s['id']} {s['name']}".casefold()
        if "ooni" in name and re.search("ambient|umgebung", name):
            return s["id"]
    return ""


def reading(sensor):
    """Temperatur in °C, oder None, wenn das Thermometer aus oder außer Reichweite ist."""
    try:
        state = importer.home_assistant("GET", f"states/{sensor}", timeout=6)
    except urllib.error.HTTPError as err:
        if err.code == 404:
            return None
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    return climate.degrees(state.get("state"), (state.get("attributes") or {}).get("unit_of_measurement"))


def lost(run, at):
    return run["temp"] is None or at - run["seen"] > LOST


def card(run, at):
    """Was gerade auf dem Sperrbildschirm stehen soll: Kennung des Zustands, Text und Angaben zur Live-Aktivität.

    Bei laufendem Countdown zeigt iOS den Text nicht an, die Temperatur steht deshalb immer in critical_text."""
    hot, away = run["reached"], lost(run, at)
    ground, ink = RED if hot else YELLOW
    data = {"critical_text": "–" if away else f"{round(run['temp'])} °C", "background_color": ground, "text_color": ink,
            "notification_icon": "mdi:fire" if hot else "mdi:thermometer", "notification_icon_color": ink, "color": ground}
    if run["end"] and at < run["end"]:
        state, message = f"timer{run['end']}", f"{run['target']} °C erreicht, Timer läuft"
        data.update(chronometer=True, when=round(run["end"] / 1000))
    elif away:
        state, message = "weg", "Keine Verbindung zum Thermometer"
    elif run["end"]:
        state, message = "fertig", "Timer fertig"
    elif hot:
        state, message = "heiss", f"{run['target']} °C erreicht"
    else:
        state, message = "heizt", f"Ziel {run['target']} °C"
        data.update(progress=max(0, round(run["temp"])), progress_max=run["target"])
    return ("rot-" if hot else "gelb-") + state + ("-weg" if away else ""), message, data


def due(run, state, at):
    """Ob die Karte jetzt neu geschickt wird: bei jedem neuen Zustand sofort, sonst nur bei deutlich anderer Temperatur."""
    if at - run["tried"] < 15_000 and run["failed"]:
        return False
    if state != run["sent"]:
        return True
    if lost(run, at) or run["sent_temp"] is None or abs(run["temp"] - run["sent_temp"]) < STEP:
        return False
    return at - run["tried"] >= (PAUSE_MANY if run["count"] > MANY else PAUSE_HOT if run["reached"] else PAUSE)
