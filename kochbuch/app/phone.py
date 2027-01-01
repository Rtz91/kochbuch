"""Meldungen auf Handys mit der App von Home Assistant."""
import re

import importer
from errors import ApiError


def phones():
    """Alle Handys, die Home Assistant benachrichtigen kann."""
    if not importer.TOKEN:
        return []
    try:
        found = importer.home_assistant("GET", "services")
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    names = next((d.get("services", {}) for d in found if d.get("domain") == "notify"), {})
    return [{"id": n, "name": n.removeprefix("mobile_app_").replace("_", " ").title().replace("Iphone", "iPhone")
             .replace("Ipad", "iPad")} for n in sorted(names) if n.startswith("mobile_app_")]


def valid(name):
    return isinstance(name, str) and bool(re.fullmatch(r"mobile_app_[a-z0-9_]{1,100}", name))


def ring(name, title, message, loud=False):
    """loud klingelt auch bei Stummschaltung, sonst nur an „Nicht stören“ vorbei.

    https://companion.home-assistant.io/docs/notifications/critical-notifications/"""
    push = {"sound": {"name": "default", "critical": 1, "volume": 1.0}} if loud else {
        "sound": "default", "interruption-level": "time-sensitive"}
    data = {"push": push, "ttl": 0, "priority": "high", "channel": "alarm_stream" if loud else "Kochbuch Timer"}
    importer.home_assistant("POST", f"services/notify/{name}", {"title": title, "message": message, "data": data})


def show(name, tag, title, end, icon):
    """Laufender Countdown auf dem Sperrbildschirm und in der Dynamic Island. end in Sekunden seit 1970.

    Zählt auf dem Handy selbst herunter, braucht Home Assistant ab 2026.7 und iOS ab 17.2.
    https://companion.home-assistant.io/docs/notifications/live-activities"""
    data = {"tag": tag, "live_update": True, "chronometer": True, "when": end,
            "notification_icon": icon, "notification_icon_color": "#d3f25a", "color": "#d3f25a"}
    if panel := importer.panel():
        data["url"] = f"/{panel}"
    importer.home_assistant("POST", f"services/notify/{name}", {"title": title, "message": "Timer läuft", "data": data})


def ring_live(name, tag, title, icon):
    """Der Countdown ist um: Die Dynamic Island klappt auf und spielt den Mitteilungston. Jeder Aufruf klingelt einmal."""
    data = {"tag": tag, "live_update": True, "critical_text": "Fertig",
            "notification_icon": icon, "notification_icon_color": "#d3f25a", "color": "#d3f25a"}
    if panel := importer.panel():
        data["url"] = f"/{panel}"
    importer.home_assistant("POST", f"services/notify/{name}", {"title": title, "message": "Fertig", "data": data})


def show_oven(name, tag, message, card, silent):
    """Temperatur vom Pizzaofen auf dem Sperrbildschirm. Ohne silent macht sich das Handy bemerkbar."""
    data = {"tag": tag, "live_update": True, **card, "alert_once": True}
    if silent:
        data["silent"] = True
    if panel := importer.panel():
        data["url"] = f"/{panel}"
    importer.home_assistant("POST", f"services/notify/{name}", {"title": "Pizzaofen", "message": message, "data": data})


def hide(name, tag):
    importer.home_assistant("POST", f"services/notify/{name}", {"message": "clear_notification", "data": {"tag": tag}})
