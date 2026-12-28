"""Meldungen auf Handys mit der App von Home Assistant."""
import json
import re
import urllib.request

import importer
from errors import ApiError

PRESSED = "mobile_app_notification_action"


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


def ring(name, title, message, loud=False, tag="", stop=""):
    """loud klingelt auch bei Stummschaltung, sonst nur an „Nicht stören“ vorbei.
    Mit tag ersetzt die nächste Meldung diese, stop ist das Ereignis für den Knopf „Stopp“.

    https://companion.home-assistant.io/docs/notifications/critical-notifications/"""
    push = {"sound": {"name": "default", "critical": 1, "volume": 1.0}} if loud else {
        "sound": "default", "interruption-level": "time-sensitive"}
    data = {"push": push, "ttl": 0, "priority": "high", "channel": "alarm_stream" if loud else "Kochbuch Timer"}
    if tag:
        data["tag"] = tag
    if stop:
        data["actions"] = [{"action": stop, "title": "Stopp"}]
    importer.home_assistant("POST", f"services/notify/{name}", {"title": title, "message": message, "data": data})


def presses():
    """Knöpfe, die gerade auf Meldungen gedrückt werden. Endet, wenn Home Assistant 60 Sekunden schweigt."""
    request = urllib.request.Request(f"{importer.HA_API}/stream?restrict={PRESSED}",
                                     headers={"Authorization": f"Bearer {importer.TOKEN}"})
    with urllib.request.urlopen(request, timeout=60) as res:
        for line in res:
            if not line.startswith(b"data: {"):
                continue
            event = json.loads(line[6:])
            if event.get("event_type") == PRESSED:
                yield str((event.get("data") or {}).get("action", ""))


def show(name, tag, title, end, icon):
    """Laufender Countdown auf dem Sperrbildschirm und in der Dynamic Island. end in Sekunden seit 1970.

    Zählt auf dem Handy selbst herunter, braucht Home Assistant ab 2026.7 und iOS ab 17.2.
    https://companion.home-assistant.io/docs/notifications/live-activities"""
    data = {"tag": tag, "live_update": True, "chronometer": True, "when": end,
            "notification_icon": icon, "notification_icon_color": "#d3f25a", "color": "#d3f25a"}
    if panel := importer.panel():
        data["url"] = f"/{panel}"
    importer.home_assistant("POST", f"services/notify/{name}", {"title": title, "message": "Timer läuft", "data": data})


def hide(name, tag):
    importer.home_assistant("POST", f"services/notify/{name}", {"message": "clear_notification", "data": {"tag": tag}})
