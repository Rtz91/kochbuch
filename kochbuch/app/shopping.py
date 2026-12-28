"""Einkaufsliste: benutzt eine To-do-Liste aus Home Assistant, das Kochbuch speichert keine eigene."""
import re
import threading
import time

import importer
from errors import ApiError

CREATE, DELETE, UPDATE = 1, 2, 4   # TodoListEntityFeature in Home Assistant


def lists():
    if not importer.TOKEN:
        raise ApiError(503, "Die Einkaufsliste gibt es nur, wenn das Kochbuch in Home Assistant läuft.")
    try:
        states = importer.home_assistant("GET", "states")
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    found = []
    for s in states:
        about = s.get("attributes", {})
        if s["entity_id"].startswith("todo.") and s.get("state") != "unavailable" \
                and about.get("supported_features", 0) & CREATE:
            found.append({"id": s["entity_id"], "name": about.get("friendly_name") or s["entity_id"],
                          "features": about.get("supported_features", 0)})
    return found


def pick(found, chosen):
    """Die gewählte Liste, sonst eine, die nach Einkauf klingt, sonst die einzige."""
    for entry in found:
        if entry["id"] == chosen:
            return entry
    for entry in found:
        if re.search("einkauf|shopping", entry["id"] + entry["name"], re.I):
            return entry
    return found[0] if len(found) == 1 else None


def current(chosen):
    entry = pick(lists(), chosen)
    if not entry:
        raise ApiError(409, "Wähle zuerst unter Mehr eine Liste aus.")
    return entry


def call(action, entry, response=False, **data):
    try:
        return importer.home_assistant("POST", f"services/todo/{action}{'?return_response' if response else ''}",
                                       {"entity_id": entry["id"], **data}, timeout=50)   # Apple Erinnerungen braucht mitunter lange
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant konnte die Einkaufsliste nicht ändern."
                       if not response else "Die Einkaufsliste konnte nicht gelesen werden.") from None


def overview(chosen):
    found = lists()
    entry = pick(found, chosen)
    items = []
    if entry:
        answer = call("get_items", entry, response=True, status=["needs_action", "completed"])
        rows = answer.get("service_response", {}).get(entry["id"], {}).get("items", [])
        items = [{"uid": r.get("uid") or r["summary"], "text": r["summary"], "done": r.get("status") == "completed"}
                 for r in rows if r.get("summary")]
    return {"lists": [{"id": e["id"], "name": e["name"]} for e in found], "list": entry and entry["id"],
            # Umbenennen und Abhaken sind in Home Assistant dieselbe Fähigkeit.
            "canTick": bool(entry and entry["features"] & UPDATE),
            "canClear": bool(entry and entry["features"] & DELETE), "items": items}


REFRESH_EVERY = 30   # Sekunden, für alle Handys zusammen
refreshed, refresh_lock = {}, threading.Lock()


def refresh(chosen):
    """Lässt Home Assistant sofort bei Apple Erinnerungen und ähnlichen Diensten nachsehen, sonst geschieht das nur alle fünf Minuten."""
    entry = current(chosen)
    with refresh_lock:
        if time.monotonic() - refreshed.get(entry["id"], -REFRESH_EVERY) < REFRESH_EVERY:
            return False
        refreshed[entry["id"]] = time.monotonic()
    try:
        importer.home_assistant("POST", "services/homeassistant/update_entity", {"entity_id": entry["id"]}, timeout=50)
    except (OSError, ValueError):
        raise ApiError(502, "Home Assistant antwortet gerade nicht.") from None
    return True


# Bricht die Verbindung mitten in der Übertragung ab, schickt das Handy den Eintrag später noch einmal.
# An seiner Kennung ist zu erkennen, dass er schon auf der Liste steht.
known, known_lock = {}, threading.Lock()


def first_time(mark):
    if not mark:
        return True
    with known_lock:
        if mark in known:
            return False
        known[mark] = True
        for old in list(known)[:-2000]:
            del known[old]
    return True


def add(chosen, items):
    entry = current(chosen)
    for done, item in enumerate(items):
        try:
            if item["uid"]:
                call("update_item", entry, item=item["uid"], rename=item["text"])
            elif first_time(item["id"]):
                try:
                    call("add_item", entry, item=item["text"])
                except ApiError:
                    with known_lock:
                        known.pop(item["id"], None)
                    raise
            else:
                item["key"] = ""   # zählt nicht noch einmal für "Oft gekauft"
        except ApiError as err:
            raise ApiError(502, f"Nur {done} von {len(items)} Zutaten sind auf der Liste angekommen. Versuche es noch einmal."
                           if done else str(err), added=done) from None
        yield item


def tick(chosen, uid, done):
    call("update_item", current(chosen), item=uid, status="completed" if done else "needs_action")


def rename(chosen, uid, name):
    call("update_item", current(chosen), item=uid, rename=name)


def remove(chosen, uid):
    call("remove_item", current(chosen), item=[uid])


def clear(chosen):
    call("remove_completed_items", current(chosen))
