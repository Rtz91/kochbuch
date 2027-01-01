"""Kochbuch-Server: liefert die Web-App aus und speichert Rezepte und Bilder.

Kommt ohne Zusatzpakete aus. Alles Dauerhafte liegt in DATA_DIR:
  kochbuch.db   Rezepte, Wochenplan, Bewertungen, Einstellungen (SQLite)
  bilder/       hochgeladene Fotos
"""
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import sqlite3
import ssl
import tempfile
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

import importer
import climate
import oven
import phone
import scale
import secure
import shopping
from errors import ApiError

VERSION = "1.13.0"
DATA = Path(os.environ.get("DATA_DIR", "/data"))
PORT = int(os.environ.get("PORT", "8099"))
HERE = Path(__file__).resolve().parent
WEB = HERE / "web"
IMAGES = DATA / "bilder"
MAX_JSON = 512 * 1024
MAX_IMAGE = 12 * 1024 * 1024
MAX_BACKUP = 4 * 1024 ** 3
TRASH_DAYS = 30
PLAN_DAYS = 60
# Von dieser Adresse kommen Anfragen über die Seitenleiste. Dort hat Home Assistant die
# Anmeldung schon geprüft, deshalb gilt die Familien-PIN nur für den direkten Zugang.
INGRESS = os.environ.get("INGRESS_IP", "172.30.32.2")
COOKIE = "kochbuch_zugang"

IMAGE_NAME = re.compile(r"[0-9a-f]{24}\.(jpg|png|webp)")
EXAMPLE_NAME = re.compile(r"beispiele/[a-z-]+\.svg")
DIFFICULTY = ("", "einfach", "mittel", "anspruchsvoll")


def db():
    con = sqlite3.connect(DATA / "kochbuch.db", timeout=15)
    con.row_factory = sqlite3.Row
    return con


class session:
    """Eine Verbindung pro Anfrage: speichert bei Erfolg, verwirft bei Fehlern."""

    def __enter__(self):
        self.con = db()
        return self.con

    def __exit__(self, kind, *_):
        try:
            self.con.rollback() if kind else self.con.commit()
        finally:
            self.con.close()


def now():
    return int(time.time() * 1000)


def setup():
    IMAGES.mkdir(parents=True, exist_ok=True)
    with session() as con:
        con.execute("PRAGMA journal_mode=WAL")
        # user_version zählt mit, was dieses Kochbuch schon bekommen hat. So kommen neue
        # Rezepte auch in bestehende Kochbücher, aber nie ein zweites Mal.
        version = con.execute("PRAGMA user_version").fetchone()[0]
        if version < 1:
            con.execute(
                """CREATE TABLE recipes (
                     id TEXT PRIMARY KEY, data TEXT NOT NULL, image TEXT NOT NULL DEFAULT '',
                     favorite INTEGER NOT NULL DEFAULT 0, example INTEGER NOT NULL DEFAULT 0,
                     rev INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL,
                     updated INTEGER NOT NULL, deleted INTEGER)"""
            )
            for i, recipe in enumerate(json.loads((HERE / "beispiele.json").read_text("utf-8"))):
                insert(con, clean(recipe), example=1, stamp=now() - 1000 - i)
        if version < 2:
            for i, recipe in enumerate(json.loads((HERE / "rezepte-neu.json").read_text("utf-8"))):
                insert(con, clean(recipe), stamp=now() - i)
        if version < 3:
            con.execute("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            con.execute(
                """CREATE TABLE plan (
                     id TEXT PRIMARY KEY, day TEXT NOT NULL, recipe TEXT NOT NULL DEFAULT '',
                     title TEXT NOT NULL, servings INTEGER NOT NULL, created INTEGER NOT NULL)"""
            )
            con.execute(
                """CREATE TABLE ratings (
                     id TEXT PRIMARY KEY, recipe TEXT NOT NULL, stars INTEGER NOT NULL,
                     text TEXT NOT NULL, created INTEGER NOT NULL)"""
            )
        if version < 4:
            # Zählt, was oft auf der Einkaufsliste landet, für die Vorschläge.
            con.execute(
                """CREATE TABLE bought (
                     key TEXT PRIMARY KEY, name TEXT NOT NULL, count INTEGER NOT NULL, last INTEGER NOT NULL)"""
            )
        if version < 5:
            # basis merkt sich, für welche Zutaten die Schätzung gilt. Ändern sie sich, zählt sie nicht mehr.
            con.execute("CREATE TABLE nutrition (recipe TEXT PRIMARY KEY, basis TEXT NOT NULL, data TEXT NOT NULL)")
        if version < 6:
            rewrite(con, water_first)
            con.execute("PRAGMA user_version = 6")
        if version < 7:
            rewrite(con, in_stages)
            con.execute("PRAGMA user_version = 7")
    tidy()


def rewrite(con, change):
    """Verbessert gespeicherte Rezepte einmalig. change liefert das neue Rezept oder None, wenn es nicht passt."""
    for row in con.execute("SELECT id, data FROM recipes").fetchall():
        old = json.loads(row["data"])
        new = change(old)
        if new:
            con.execute("UPDATE recipes SET data = ?, rev = rev + 1 WHERE id = ?", (json.dumps(new, ensure_ascii=False), row["id"]))
            con.execute("UPDATE nutrition SET basis = ? WHERE recipe = ? AND basis = ?", (basis(new), row["id"], basis(old)))


def water_first(recipe):
    """Pizzateig mit Autolyse aus 0.21.0 bis 0.26.0: Dort stand erst nach dem Mischen, dass Wasser übrig bleiben soll."""
    steps, items = recipe.get("steps", ""), recipe.get("ingredients", "")
    mix = "Das Mehl mit dem Wasser grob vermischen, bis kein trockenes Mehl mehr zu sehen ist. Etwa ein Zehntel vom Wasser aufheben."
    water = re.search(r"^(\d+) ml Wasser$", items, re.M)
    if mix not in steps or not water:
        return None
    total = int(water[1])
    later = (total + 5) // 10
    steps = steps.replace(
        mix,
        "Das Wasser zum Anrühren abmessen und beiseitestellen. Es kommt erst nach der Ruhezeit in den Teig.\n"
        "Das Mehl mit dem übrigen Wasser grob vermischen, bis kein trockenes Mehl mehr zu sehen ist.",
    )
    steps = re.sub(r"im aufgehobenen Wasser (auflösen|verrühren)", "mit dem beiseitegestellten Wasser anrühren", steps)
    items = f"{items[:water.start()]}{total - later} ml Wasser\n{later} ml Wasser (zum Anrühren){items[water.end():]}"
    return {**recipe, "steps": steps, "ingredients": items}


def in_stages(recipe):
    """Pizzateig aus dem Rechner bis 0.27.0: Schritte bis zur nächsten Wartezeit zusammenlegen, wie inStages in app.js.
    Teige mit eigenen Schritten bleiben, wie sie sind."""
    lines = [line.strip() for line in recipe.get("steps", "").split("\n") if line.strip()]
    known = (
        "Den Sauerteig ", "Für die Biga ", "Abgedeckt ", "Die Biga in kleine", "Das Wasser zum Anrühren", "Das Mehl mit dem ",
        "Die Hefe ", "Salz ", "Noch einmal ", "Den Teig in ", "Vor dem Backen ", "Den Pizzaofen ", "90 Sekunden backen und die Pizza dabei",
    )
    if len(lines) < 3 or not lines[-1].startswith(known[-1]) or not all(line.startswith(known) for line in lines):
        return None
    stages, waited = [], True
    for line in lines:
        text = line.replace(" In der Pause baut sich das Glutengerüst auf, und der Teig entspannt sich.", "")
        text = text.replace(" Es kommt erst nach der Ruhezeit in den Teig.", "")
        text = text.replace(" ruhen lassen. Bei dieser Autolyse quillt das Mehl, und der Teig lässt sich danach leichter kneten.", " ruhen lassen (Autolyse).")
        if waited:
            stages.append(text)
        else:
            stages[-1] += " " + text
        waited = line.startswith(("Abgedeckt ", "Vor dem Backen ", "Den Sauerteig auffrischen "))
    return {**recipe, "steps": "\n".join(stages)}


def tidy():
    """Entfernt lange gelöschte Rezepte und Fotos, die zu keinem Rezept gehören."""
    with session() as con:
        con.execute("DELETE FROM recipes WHERE deleted < ?", (now() - TRASH_DAYS * 86400_000,))
        con.execute("DELETE FROM ratings WHERE recipe NOT IN (SELECT id FROM recipes)")
        con.execute("DELETE FROM nutrition WHERE recipe NOT IN (SELECT id FROM recipes)")
        con.execute("DELETE FROM plan WHERE day < date('now', ?)", (f"-{PLAN_DAYS} days",))
        used = {r["image"] for r in con.execute("SELECT image FROM recipes")}
    for file in IMAGES.iterdir():
        if file.name not in used and time.time() - file.stat().st_mtime > 7 * 86400:
            file.unlink(missing_ok=True)


def text(value, limit):
    if not isinstance(value, str):
        return ""
    return value.replace("\r\n", "\n").replace("\0", "").strip()[:limit]


def number(value, low, high, default):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value:
        return default
    return int(min(max(value, low), high))


def words(value, count):
    out = []
    for item in value if isinstance(value, list) else []:
        item = text(item, 40)
        if item and item not in out:
            out.append(item)
    return out[:count]


def clean(raw):
    if not isinstance(raw, dict):
        raise ApiError(400, "Das Rezept konnte nicht gelesen werden.")
    recipe = {
        "title": text(raw.get("title"), 120),
        "intro": text(raw.get("intro"), 600),
        "from": text(raw.get("from"), 80),
        "categories": words(raw.get("categories"), 10),
        "tags": words(raw.get("tags"), 20),
        "servings": number(raw.get("servings"), 1, 200, 4),
        "unit": text(raw.get("unit"), 30) or "Portionen",
        "prep": number(raw.get("prep"), 0, 10080, 0),
        "cook": number(raw.get("cook"), 0, 10080, 0),
        "difficulty": raw.get("difficulty") if raw.get("difficulty") in DIFFICULTY else "",
        "ingredients": text(raw.get("ingredients"), 20000),
        "steps": text(raw.get("steps"), 60000),
        "notes": text(raw.get("notes"), 8000),
    }
    if not recipe["title"]:
        raise ApiError(400, "Das Rezept braucht einen Namen.")
    image = raw.get("image") or ""
    if not isinstance(image, str):
        image = ""
    if IMAGE_NAME.fullmatch(image):
        if not (IMAGES / image).is_file():
            raise ApiError(400, "Das Foto fehlt auf dem Server. Bitte noch einmal auswählen.")
    elif not (EXAMPLE_NAME.fullmatch(image) and (WEB / image).is_file()):
        image = ""
    return recipe, image


def insert(con, cleaned, example=0, stamp=None):
    recipe, image = cleaned
    rid, stamp = secrets.token_hex(6), stamp or now()
    con.execute(
        "INSERT INTO recipes (id, data, image, example, created, updated) VALUES (?,?,?,?,?,?)",
        (rid, json.dumps(recipe, ensure_ascii=False), image, example, stamp, stamp),
    )
    return rid


def load(con, rid):
    row = con.execute("SELECT * FROM recipes WHERE id = ? AND deleted IS NULL", (rid,)).fetchone()
    if not row:
        raise ApiError(404, "Dieses Rezept gibt es nicht mehr.")
    return public(row, ratings(con, rid), nutrition(con))


def ratings(con, rid=None):
    """Bewertungen eines Rezepts, ohne rid die aller Rezepte nach Rezept sortiert."""
    where, args = ("WHERE recipe = ?", (rid,)) if rid else ("", ())
    found = {}
    for r in con.execute(f"SELECT * FROM ratings {where} ORDER BY created DESC", args):
        found.setdefault(r["recipe"], []).append({k: r[k] for k in ("id", "stars", "text", "created")})
    return found.get(rid, []) if rid else found


def basis(recipe):
    parts = json.dumps([recipe["servings"], recipe["ingredients"]], ensure_ascii=False)
    return hashlib.sha256(parts.encode()).hexdigest()[:24]


def nutrition(con):
    return {r["recipe"]: r for r in con.execute("SELECT * FROM nutrition")}


def estimate(rid):
    with session() as con:
        recipe = load(con, rid)
    found = importer.estimate(recipe)
    with session() as con:
        con.execute("INSERT OR REPLACE INTO nutrition VALUES (?,?,?)", (rid, basis(recipe), json.dumps(found)))
        return load(con, rid)


def public(row, rated=(), foods=None):
    recipe, food = json.loads(row["data"]), (foods or {}).get(row["id"])
    return {
        **recipe,
        "nutrition": json.loads(food["data"]) if food and food["basis"] == basis(recipe) else None,
        "id": row["id"], "image": row["image"], "favorite": bool(row["favorite"]),
        "example": bool(row["example"]), "rev": row["rev"],
        "created": row["created"], "updated": row["updated"],
        "ratings": list(rated),
    }


# --- Wochenplan ---------------------------------------------------------------
def plan_entry(con, raw):
    raw = raw if isinstance(raw, dict) else {}
    day = text(raw.get("day"), 10)
    try:
        time.strptime(day, "%Y-%m-%d")
    except ValueError:
        raise ApiError(400, "Dieser Tag ist ungültig.") from None
    rid, title = text(raw.get("recipe"), 40), text(raw.get("title"), 120)
    if rid:
        title = load(con, rid)["title"]
    if not title:
        raise ApiError(400, "Wähle ein Rezept oder schreib etwas dazu.")
    return day, rid, title, number(raw.get("servings"), 1, 200, 4)


# --- Einkaufen ------------------------------------------------------------------
STAPLES = ["Salz", "Pfeffer", "Wasser"]


def staples(value):
    out = []
    for item in as_strings(value):
        item = text(item, 60)
        if item and item.lower() not in [o.lower() for o in out]:
            out.append(item)
    return out[:200]


# --- Zugang ---------------------------------------------------------------------
def setting(con, key):
    row = con.execute("SELECT value FROM settings WHERE key=?", (key,)).fetchone()
    return json.loads(row["value"]) if row else None


def set_setting(con, key, value):
    if value is None:
        con.execute("DELETE FROM settings WHERE key=?", (key,))
    else:
        con.execute("INSERT OR REPLACE INTO settings VALUES (?,?)", (key, json.dumps(value)))


def pin_hash(pin, salt):
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 200_000).hex()


def set_pin(con, pin):
    if not pin:
        return set_setting(con, "pin", None)
    if not re.fullmatch(r"[0-9]{4,8}", pin):
        raise ApiError(400, "Die PIN braucht 4 bis 8 Ziffern.")
    salt = secrets.token_hex(16)
    # Ein neuer Schlüssel meldet alle Geräte ab, die noch die alte PIN benutzt haben.
    set_setting(con, "pin", {"salt": salt, "hash": pin_hash(pin, salt), "key": secrets.token_hex(32)})


failures = {}
failures_lock = threading.Lock()


def check_pin(saved, pin, address):
    """Nach fünf Fehlversuchen wächst die Wartezeit von 1 Minute bis 1 Stunde."""
    with failures_lock:
        count, until = failures.get(address, (0, 0))
        left = until - time.time()
        if left > 0:
            raise ApiError(429, f"Zu viele Versuche. Warte noch {int(left // 60) + 1} Min.")
        if hmac.compare_digest(pin_hash(pin, saved["salt"]), saved["hash"]):
            failures.pop(address, None)
            return
        count += 1
        wait = min(3600, 60 * 2 ** (count - 5)) if count >= 5 else 0
        failures[address] = (count, time.time() + wait)
    raise ApiError(403, "Diese PIN stimmt nicht.")


# --- Sicherung --------------------------------------------------------------------
def write_backup(target):
    with session() as con:
        rows = {name: [dict(r) for r in con.execute(f"SELECT * FROM {name}")]
                for name in ("recipes", "plan", "ratings", "bought", "nutrition")}
        rows["settings"] = {key: setting(con, key) for key in ("staples", "aisles")}
    with zipfile.ZipFile(target, "w") as z:
        z.writestr("kochbuch.json", json.dumps({"format": 1, **rows}, ensure_ascii=False))
        for name in sorted({r["image"] for r in rows["recipes"]}):
            if IMAGE_NAME.fullmatch(name) and (IMAGES / name).is_file():
                z.write(IMAGES / name, f"bilder/{name}")


def read_backup(source):
    """Fügt eine Sicherung hinzu. Vorhandene Rezepte werden nie überschrieben."""
    try:
        with zipfile.ZipFile(source) as z:
            with z.open("kochbuch.json") as f:
                data = json.loads(f.read(256 * 1024 * 1024))
            if not isinstance(data, dict) or data.get("format") != 1:
                raise ValueError
            recipes, plan, rated, bought, foods = (
                [r for r in data.get(k, []) if isinstance(r, dict)]
                for k in ("recipes", "plan", "ratings", "bought", "nutrition"))
            extra = data.get("settings") if isinstance(data.get("settings"), dict) else {}
            for name in {r.get("image") for r in recipes}:
                if isinstance(name, str) and IMAGE_NAME.fullmatch(name) and not (IMAGES / name).exists():
                    try:
                        with z.open(f"bilder/{name}") as f:
                            picture = f.read(MAX_IMAGE + 1)
                    except KeyError:
                        continue
                    if len(picture) <= MAX_IMAGE and image_type(picture):
                        (IMAGES / name).write_bytes(picture)
    except (zipfile.BadZipFile, KeyError, ValueError, TypeError):
        raise ApiError(400, "Das ist keine Sicherung aus dem Kochbuch.") from None
    added, same = 0, {}
    with session() as con:
        known = {r["id"] for r in con.execute("SELECT id FROM recipes")}
        twins = {r["data"]: r for r in con.execute("SELECT * FROM recipes WHERE deleted IS NULL")}
        for r in recipes:
            rid = r.get("id")
            if not isinstance(rid, str) or not re.fullmatch(r"\w{1,40}", rid) or rid in known:
                continue
            try:
                raw = json.loads(r.get("data") or "")
                if not (IMAGES / str(r.get("image"))).is_file() and IMAGE_NAME.fullmatch(str(r.get("image"))):
                    r["image"] = ""
                recipe, image = clean({**raw, "image": r.get("image")})
            except (ApiError, ValueError, TypeError):
                continue
            packed = json.dumps(recipe, ensure_ascii=False)
            fav, gone = int(bool(r.get("favorite"))), r.get("deleted") if isinstance(r.get("deleted"), int) else None
            if packed in twins:
                # Beispiele und mitgelieferte Rezepte sind in einem neuen Kochbuch schon da.
                twin = twins[packed]
                same[rid] = twin["id"]
                if gone and twin["rev"] == 1:
                    con.execute("UPDATE recipes SET deleted=? WHERE id=?", (gone, twin["id"]))
                elif fav:
                    con.execute("UPDATE recipes SET favorite=1 WHERE id=?", (twin["id"],))
                continue
            stamp = number(r.get("created"), 0, now(), now())
            con.execute("INSERT INTO recipes VALUES (?,?,?,?,?,?,?,?,?)",
                        (rid, packed, image, fav, int(bool(r.get("example"))), number(r.get("rev"), 1, 10**9, 1),
                         stamp, number(r.get("updated"), 0, now(), stamp), gone))
            added += not gone
        known = {r["id"] for r in con.execute("SELECT id FROM recipes")}
        for p in plan:
            rid = same.get(p.get("recipe"), p.get("recipe"))
            if re.fullmatch(r"\d{4}-\d\d-\d\d", str(p.get("day"))) and text(p.get("title"), 120):
                con.execute("INSERT OR IGNORE INTO plan VALUES (?,?,?,?,?,?)",
                            (str(p.get("id"))[:40], p["day"], rid if rid in known else "", text(p["title"], 120),
                             number(p.get("servings"), 1, 200, 4), number(p.get("created"), 0, now(), now())))
        for n in rated:
            rid = same.get(n.get("recipe"), n.get("recipe"))
            if rid in known:
                con.execute("INSERT OR IGNORE INTO ratings VALUES (?,?,?,?,?)",
                            (str(n.get("id"))[:40], rid, number(n.get("stars"), 0, 5, 0), text(n.get("text"), 1000),
                             number(n.get("created"), 0, now(), now())))
        for f in foods:
            rid = same.get(f.get("recipe"), f.get("recipe"))
            try:
                each = {k: number(json.loads(f.get("data"))[k], 0, 20000, 0) for k in ("kcal", "protein", "fat", "carbs")}
            except (TypeError, KeyError, ValueError):
                continue
            if rid in known:
                con.execute("INSERT OR IGNORE INTO nutrition VALUES (?,?,?)",
                            (rid, text(f.get("basis"), 40), json.dumps(each)))
        for b in bought:
            if text(b.get("key"), 200) and text(b.get("name"), 200):
                con.execute("INSERT OR IGNORE INTO bought VALUES (?,?,?,?)",
                            (text(b["key"], 200), text(b["name"], 200), number(b.get("count"), 1, 10**6, 1),
                             number(b.get("last"), 0, now(), now())))
        if isinstance(extra.get("staples"), list) and setting(con, "staples") is None:
            set_setting(con, "staples", staples(extra["staples"]))
        if isinstance(extra.get("aisles"), dict) and setting(con, "aisles") is None:
            set_setting(con, "aisles", {text(k, 200): text(v, 40) for k, v in list(extra["aisles"].items())[:2000]})
    tidy()
    return added


def image_type(data):
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    raise ApiError(415, "Dieses Bildformat wird nicht unterstützt.")


def store_image(data):
    name = f"{secrets.token_hex(12)}.{image_type(data)}"
    temp = IMAGES / (name + ".tmp")
    temp.write_bytes(data)
    temp.replace(IMAGES / name)
    return name


# --- Import -----------------------------------------------------------------
# Läuft im Hintergrund, weil ein KI-Dienst länger braucht, als eine Anfrage offen bleiben soll.
jobs = {}
jobs_lock = threading.Lock()


def start_import(raw, task=None):
    """Wertet Bilder oder Text aus, als Rezept oder mit read_list als Einkaufszettel."""
    raw = raw if isinstance(raw, dict) else {}
    source = text(raw.get("text"), importer.MAX_TEXT)
    names = [n for n in as_strings(raw.get("images"))[:4] if IMAGE_NAME.fullmatch(n) and (IMAGES / n).is_file()]
    if not source and not names:
        raise ApiError(400, "Wähle ein Foto oder füge einen Link oder Text ein.")
    return start_job(task or import_recipe, source, names)


def read_list(source, names):
    return importer.read_list([IMAGES / n for n in names], source)


def start_idea(raw):
    raw = raw if isinstance(raw, dict) else {}
    wish = text(raw.get("text"), 8000)
    if not wish:
        raise ApiError(400, "Schreib zuerst auf, worauf ihr Lust habt oder was da ist.")
    with session() as con:
        saved = setting(con, "staples")
    return start_job(new_idea, wish, STAPLES if saved is None else saved)


def new_idea(wish, pantry):
    recipe, _ = clean(importer.suggest(wish, pantry))
    return {**recipe, "image": ""}


def start_picture(raw):
    raw = raw if isinstance(raw, dict) else {}
    title = text(raw.get("title"), 120)
    if not title:
        raise ApiError(400, "Gib dem Rezept zuerst einen Namen.")
    return start_job(new_picture, title, text(raw.get("intro"), 300), text(raw.get("ingredients"), 4000))


def new_picture(title, intro, ingredients):
    with session() as con:
        cloudflare = setting(con, "cloudflare")
    return {"image": store_image(importer.draw(title, intro, ingredients, cloudflare))}


def set_cloudflare(raw):
    """Merkt sich den Zugang zu Cloudflare. Er wird nie wieder ausgegeben und fehlt in der Sicherung."""
    raw = raw if isinstance(raw, dict) else {}
    access = None
    if raw.get("account") or raw.get("token"):
        account = re.search(r"[0-9a-f]{32}", text(raw.get("account"), 300).lower())
        token = text(raw.get("token"), 300)
        if not account:
            raise ApiError(400, "Die Account ID hat 32 Zeichen, Ziffern und die Buchstaben a bis f.")
        if not re.fullmatch(r"[\w.-]{20,200}", token, re.ASCII):
            raise ApiError(400, "Das sieht nicht nach einem API-Token von Cloudflare aus.")
        access = {"account": account[0], "token": token}
        try:
            importer.check_cloudflare(access)
        except importer.ImportFailed as err:
            raise ApiError(400, str(err)) from None
    with session() as con:
        set_setting(con, "cloudflare", access)


def start_job(task, *args):
    with jobs_lock:
        for old in [k for k, j in jobs.items() if time.time() - j["start"] > 900]:
            del jobs[old]
        if sum(j["state"] == "läuft" for j in jobs.values()) >= 3:
            raise ApiError(429, "Die KI hat gerade viel zu tun. Warte kurz.")
        job = secrets.token_hex(8)
        jobs[job] = {"state": "läuft", "start": time.time()}
    threading.Thread(target=run_job, args=(job, task, *args), daemon=True).start()
    return job


def as_strings(value):
    return [v for v in value if isinstance(v, str)] if isinstance(value, list) else []


def run_job(job, task, *args):
    try:
        result = {"state": "fertig", "recipe": task(*args)}
    except (importer.ImportFailed, ApiError) as err:
        result = {"state": "fehler", "fehler": str(err)}
    except Exception as err:  # noqa: BLE001
        print("FEHLER Aufgabe", repr(err), flush=True)
        result = {"state": "fehler", "fehler": "Dabei ist etwas schiefgegangen. Versuche es noch einmal."}
    with jobs_lock:
        if job in jobs:
            jobs[job].update(result)


def import_recipe(source, names):
    image = ""
    if names:
        draft, dish = importer.ask_ai([IMAGES / n for n in names])
        image = names[0] if dish else ""
    elif re.fullmatch(r"(https?://)?[\w-]+(\.[\w-]+)+(:\d+)?([/?#]\S*)?", source):
        address = source if source.startswith("http") else f"https://{source}"
        data, charset, address = importer.fetch(address, importer.MAX_PAGE)
        try:
            html = data.decode(charset, "replace")
        except LookupError:
            html = data.decode("utf-8", "replace")
        found = importer.from_page(html, address)
        if found:
            draft, picture = found
            if picture:
                try:
                    image = store_image(importer.fetch(picture, MAX_IMAGE)[0])
                except (importer.ImportFailed, ApiError):
                    image = ""  # Das Rezept ist auch ohne Bild etwas wert.
        elif importer.ai_entities():
            draft, _ = importer.ask_ai(text=importer.readable(html))
            draft["notes"] = "\n".join(filter(None, [draft["notes"], f"Quelle: {address}"]))
        else:
            raise importer.ImportFailed("Auf dieser Seite wurden keine Rezeptdaten gefunden.")
    else:
        draft, _ = importer.ask_ai(text=source)
    recipe, image = clean({**draft, "image": image})
    return {**recipe, "image": image}


# --- Timer aufs Handy ----------------------------------------------------------
# Läuft auf dem Server, damit sich ein Timer auch bei gesperrtem Handy meldet. Die Timer
# stehen in den Einstellungen und überstehen so einen Neustart.
timer_wake = threading.Condition()
# Immer nur eine Countdown-Nachricht auf einmal, damit ein Beenden nie vor seinem Start ankommt.
live_order = threading.Lock()
LIVE_MAX, LIVE_LATE = 8 * 3600_000, 3600_000   # länger als 8 Stunden zeigt iOS nichts an, solche Timer erst in der letzten Stunde


def start_timer(raw):
    raw = raw if isinstance(raw, dict) else {}
    seconds = number(raw.get("seconds"), 0, 7 * 86400, 0)
    if not seconds or not phone.valid(raw.get("phone")):
        raise ApiError(400, "Für diesen Timer fehlt das Handy.")
    timer = {"id": secrets.token_hex(8), "end": now() + seconds * 1000, "length": seconds * 1000, "phone": raw["phone"],
             "loud": raw.get("loud") is True, "live": raw.get("live") is True, "island": raw.get("island") is True, "title": text(raw.get("title"), 60) or "Timer fertig", "label": text(raw.get("label"), 200) or "Fertig"}
    with timer_wake:
        with session() as con:
            waiting = setting(con, "timers") or []
            if len(waiting) >= 50:
                raise ApiError(429, "Es laufen schon sehr viele Timer.")
            set_setting(con, "timers", [*waiting, timer])
        timer_wake.notify()
    return timer["id"]


def stop_timer(tid):
    with timer_wake:
        with session() as con:
            waiting = setting(con, "timers") or []
            set_setting(con, "timers", [t for t in waiting if t["id"] != tid])
        if tid in ringing:
            ringing[tid][1].set()
        timer_wake.notify()   # von einer Reihe ist jetzt vielleicht der nächste Schritt dran
    for timer in waiting:
        if timer["id"] == tid and timer.get("shown"):
            threading.Thread(target=hide_live, args=(timer,), daemon=True).start()


def next_live(waiting, due=()):
    """Timer, deren Countdown jetzt aufs Handy soll. Von den Schritten eines Pizzateigs immer nur der nächste."""
    found, seen, rung = [], set(), {(t["phone"], t.get("title")) for t in due}
    for t in sorted(waiting, key=lambda t: t["end"]):
        if not t.get("live"):
            continue
        row, dough = (t["phone"], t.get("title")), t.get("title") != "Timer fertig"
        if dough:
            if row in seen:
                continue
            seen.add(row)
        left = t["end"] - now()
        # Direkt nach dem vorigen Schritt meldet sich das Handy ohnehin, da darf der nächste gleich dazukommen.
        soon = t.get("length", 0) <= LIVE_MAX or (dough and row in rung)
        if not t.get("shown") and 5000 < left <= (LIVE_MAX if soon else LIVE_LATE):
            found.append(t)
    return found


def live_look(timer):
    """Überschrift und Symbol auf dem Handy."""
    if timer.get("title") != "Timer fertig":
        return f"{timer['title']}: {timer['label']}", "mdi:pizza"
    return timer["label"], "mdi:timer-outline"


def show_live(timer):
    title, icon = live_look(timer)
    for wait in (3, 10, 0):
        with live_order:
            with session() as con:
                if timer["id"] not in [t["id"] for t in setting(con, "timers") or []]:
                    return   # inzwischen beendet
            try:
                return phone.show(timer["phone"], f"kochbuch_{timer['id']}", title, round(timer["end"] / 1000), icon)
            except (OSError, ValueError) as err:
                print("COUNTDOWN-FEHLER", repr(err), flush=True)
        time.sleep(wait)


def hide_live(timer):
    for wait in (3, 10, 30, 0):
        with live_order:
            try:
                return phone.hide(timer["phone"], f"kochbuch_{timer['id']}")
            except (OSError, ValueError) as err:
                print("COUNTDOWN-FEHLER", repr(err), flush=True)
        time.sleep(wait)


# Jeder Ton lässt die Island neu aufklappen. Deshalb kommt er nur einmal, danach steht dort kurz „Fertig“.
ISLAND_STAY = 10                      # Sekunden
ringing = {}                          # klingelnde Timer: Kennung, dazu Handy und das Signal zum Aufhören


def ring(timer):
    for wait in (3, 10, 30, 0):
        try:
            return phone.ring(timer["phone"], timer.get("title", "Timer fertig"), timer["label"], timer["loud"])
        except (OSError, ValueError) as err:
            print("TIMER-FEHLER", repr(err), flush=True)
            time.sleep(wait)


def ring_island(timer, stopped):
    """Klingelt einmal in der Dynamic Island. Sie verschwindet von selbst oder sobald jemand das Kochbuch öffnet."""
    for wait in (2, 0):
        try:
            with live_order:
                phone.ring_live(timer["phone"], f"kochbuch_{timer['id']}", *live_look(timer))
            break
        except (OSError, ValueError) as err:
            print("COUNTDOWN-FEHLER", repr(err), flush=True)
            time.sleep(wait)
    else:
        ring(timer)   # lieber eine normale Meldung als gar keine
    stopped.wait(ISLAND_STAY)
    with timer_wake:
        ringing.pop(timer["id"], None)
    hide_live(timer)


def quiet(phone_id):
    """Das Kochbuch ist auf diesem Handy offen, dort muss nichts mehr klingeln.

    Ohne Angabe nur, wenn gerade ein einziges Handy klingelt. Sonst ginge der Timer eines anderen mit aus."""
    with timer_wake:
        names = {name for name, _ in ringing.values()}
        if not phone_id and len(names) == 1:
            phone_id = names.pop()
        for name, stopped in ringing.values():
            if name == phone_id:
                stopped.set()


def watch_timers():
    while True:
        with timer_wake:
            with session() as con:
                waiting = setting(con, "timers") or []
                due = [t for t in waiting if t["end"] <= now()]
                waiting = [t for t in waiting if t not in due]
                fresh = next_live(waiting, due)
                for t in fresh:
                    t["shown"] = True
                if due or fresh:
                    set_setting(con, "timers", waiting)
            if not due and not fresh:
                # Höchstens eine Minute schlafen, falls sich die Uhr des Geräts verstellt.
                timer_wake.wait(min([60, *(max(.05, (t["end"] - now()) / 1000) for t in waiting)]))
        for timer in due:
            if now() - timer["end"] < 30 * 60_000:   # nach einem langen Ausfall nicht mehr melden
                island = timer.get("island") and timer.get("shown")
                if not island or timer["loud"]:   # die Island bleibt bei Stummschaltung still
                    threading.Thread(target=ring, args=(timer,), daemon=True).start()
                if island:
                    stopped = threading.Event()
                    with timer_wake:
                        ringing[timer["id"]] = timer["phone"], stopped
                    threading.Thread(target=ring_island, args=(timer, stopped), daemon=True).start()
                    continue
            if timer.get("shown"):
                threading.Thread(target=hide_live, args=(timer,), daemon=True).start()
        for timer in fresh:
            threading.Thread(target=show_live, args=(timer,), daemon=True).start()


# --- Pizzaofen ------------------------------------------------------------------
# Der Server liest das Thermometer, auch wenn das Kochbuch zu ist. Es läuft immer höchstens ein Ofen.
oven_wake = threading.Condition()
OVEN_EVERY = 5                                        # Sekunden zwischen zwei Messungen
OVEN_MAX, OVEN_AWAY = 8 * 3600_000, 30 * 60_000       # danach endet die Anzeige von selbst


def oven_state(key="oven_run", value=()):
    """Liest oder speichert den laufenden Ofen (oven_run) oder die letzte Auswahl (oven)."""
    with session() as con:
        if value != ():
            set_setting(con, key, value)
        return setting(con, key)


def oven_public(run):
    if not run:
        return None
    left = max(0, round((run["end"] - now()) / 1000)) if run["end"] else 0
    return {**{k: run[k] for k in ("id", "target", "minutes", "phone")}, "reached": bool(run["reached"]),
            "left": left, "done": bool(run["end"]) and not left}


def start_oven(raw):
    raw = raw if isinstance(raw, dict) else {}
    target, minutes = number(raw.get("target"), 0, 600, 0), number(raw.get("minutes"), 0, 600, 0)
    sensor = text(raw.get("sensor"), 300)
    if target < 30:
        raise ApiError(400, "Trag eine Wunschtemperatur zwischen 30 und 600 °C ein.")
    if not re.fullmatch(r"sensor\.[a-z0-9_]+", sensor):
        raise ApiError(400, "Wähle zuerst das Thermometer aus.")
    if not phone.valid(raw.get("phone")):
        raise ApiError(400, "Wähle zuerst dein Handy aus.")
    run = {"id": f"ofen_{secrets.token_hex(6)}", "sensor": sensor, "target": target, "minutes": minutes,
           "phone": raw["phone"], "loud": raw.get("loud") is True, "start": now(), "temp": None, "seen": now(),
           "reached": 0, "end": 0, "timer": "", "sent": "", "sent_temp": None, "tried": 0, "failed": False, "count": 0,
           "rang": False}
    with oven_wake:
        if oven_state():
            raise ApiError(409, "Der Ofen wird schon beobachtet.")
        oven_state("oven", {"sensor": sensor, "target": target, "minutes": minutes})
        oven_state(value=run)
        oven_wake.notify()
    return run


def stop_oven():
    with oven_wake:
        run = oven_state()
        oven_state(value=None)
    if run:
        end_oven(run)


def end_oven(run):
    if run["timer"] and run["end"] > now():
        stop_timer(run["timer"])
    threading.Thread(target=hide_live, args=(run,), daemon=True).start()


def oven_timer(run):
    """Startet den eingestellten Timer. Das Klingeln am Ende übernehmen die normalen Timer, den Countdown zeigt die Ofenkarte."""
    try:
        run["timer"] = start_timer({"seconds": run["minutes"] * 60, "phone": run["phone"], "loud": run["loud"],
                                    "label": "Pizzaofen"})
        run["end"] = now() + run["minutes"] * 60_000
    except ApiError as err:
        print("OFEN-FEHLER", err.body, flush=True)
        run["timer"], run["end"] = "", 0


def again_oven():
    """Derselbe Timer noch einmal, zum Beispiel für die nächste Pizza."""
    with oven_wake:
        run = oven_state()
        if not run or not run["reached"] or not run["minutes"]:
            raise ApiError(409, "Gerade wartet kein Timer.")
        if run["timer"] and run["end"] > now():
            stop_timer(run["timer"])
        oven_timer(run)
        if not run["end"]:
            raise ApiError(429, "Es laufen schon sehr viele Timer.")
        oven_state(value=run)
        oven_wake.notify()


def measure_oven():
    """Eine Messung: Ziel prüfen, Timer starten und die Karte auf dem Handy nachführen."""
    run = oven_state()
    if not run:
        return
    try:
        temp = oven.reading(run["sensor"])
    except ApiError:
        temp = None
    kept = run["id"]
    with oven_wake:
        run, at = oven_state(), now()
        if not run or run["id"] != kept:
            return   # inzwischen beendet
        if temp is not None:
            run["temp"], run["seen"] = temp, at
            if not run["reached"] and temp >= run["target"]:
                run["reached"] = at
                if run["minutes"]:
                    oven_timer(run)
        # Jemand hat den Timer auf der Timer-Seite beendet. Kurz vor Schluss ist er dort von selbst weg.
        if run["timer"] and at < run["end"] - 3000 and run["timer"] not in [t["id"] for t in oven_state("timers") or []]:
            run["timer"], run["end"] = "", 0
        over = at - run["start"] > OVEN_MAX or (at - run["seen"] > OVEN_AWAY and at > run["end"])
        oven_state(value=None if over else run)
    if over:
        return end_oven(run)
    state, message, card = oven.card(run, now())
    if oven.due(run, state, now()):
        send_oven(run, state, message, card)


def send_oven(run, state, message, card):
    alarm = bool(run["reached"]) and not run["rang"]
    with live_order:
        if (oven_state() or {}).get("id") != run["id"]:
            return
        try:
            phone.show_oven(run["phone"], f"kochbuch_{run['id']}", message, card, silent=not alarm)
            failed = False
        except (OSError, ValueError) as err:
            print("OFEN-FEHLER", repr(err), flush=True)
            failed = True
    if alarm and not failed and run["loud"]:   # die Live-Aktivität bleibt bei stummem iPhone still
        about = {"phone": run["phone"], "title": "Pizzaofen", "label": f"{run['target']} °C erreicht", "loud": True}
        threading.Thread(target=ring, args=(about,), daemon=True).start()
    with oven_wake:
        latest = oven_state()
        if latest and latest["id"] == run["id"]:
            latest.update(tried=now(), failed=failed)
            if not failed:
                latest.update(sent=state, sent_temp=run["temp"], count=run["count"] + 1, rang=run["rang"] or alarm)
            oven_state(value=latest)


def watch_oven():
    while True:
        with oven_wake:
            while not oven_state():
                oven_wake.wait(60)
        try:
            measure_oven()
        except Exception as err:  # noqa: BLE001 - die nächste Messung soll trotzdem kommen
            print("OFEN-FEHLER", repr(err), flush=True)
        with oven_wake:
            oven_wake.wait(OVEN_EVERY)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "Kochbuch"
    timeout = 60

    def log_message(self, fmt, *args):
        if self.command not in ("GET", "HEAD"):
            print(self.log_date_time_string(), fmt % args, flush=True)

    # --- Antworten -------------------------------------------------------
    def reply(self, status, body=b"", kind="application/json; charset=utf-8", cache="no-store", headers=()):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", cache)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        for name, value in headers:
            self.send_header(name, value)
        if self.close_connection:
            self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def file(self, path, cache="no-cache"):
        kind = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        if kind.startswith("text/") or kind.endswith("javascript"):
            kind += "; charset=utf-8"
        self.reply(200, path.read_bytes(), kind, cache)

    def size(self, limit):
        try:
            size = int(self.headers.get("Content-Length", ""))
        except ValueError:
            size = -1
        if size < 0:
            self.close_connection = True
            raise ApiError(411, "Die Anfrage war unvollständig.")
        if size > limit:
            self.close_connection = True
            raise ApiError(413, "Die Datei ist zu groß.")
        return size

    def body(self, limit):
        size = self.size(limit)
        data = self.rfile.read(size)
        if len(data) != size:
            self.close_connection = True
            raise ApiError(400, "Die Übertragung wurde unterbrochen.")
        return data

    def json(self):
        try:
            return json.loads(self.body(MAX_JSON) or b"{}")
        except ValueError:
            raise ApiError(400, "Die Daten konnten nicht gelesen werden.") from None

    # --- Zugang ----------------------------------------------------------
    def inside(self):
        return self.client_address[0] == INGRESS

    def allowed(self, path):
        """Ohne PIN sind nur die leere Oberfläche und die Anmeldung erreichbar."""
        if self.inside() or not path.startswith(("api/", "bilder/")) or path == "api/access":
            return True
        with session() as con:
            pin = setting(con, "pin")
        return not pin or self.has_key(pin)

    def has_key(self, pin):
        found = re.search(rf"(?:^|;\s*){COOKIE}=([0-9a-f]+)", self.headers.get("Cookie", ""))
        return bool(found) and hmac.compare_digest(found[1], pin["key"])

    def send_backup(self):
        with tempfile.TemporaryFile(dir=DATA) as file:
            write_backup(file)
            size = file.tell()
            file.seek(0)
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(size))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Disposition",
                             f'attachment; filename="kochbuch-sicherung-{time.strftime("%Y-%m-%d")}.zip"')
            self.end_headers()
            if self.command != "HEAD":
                shutil.copyfileobj(file, self.wfile)

    def take_backup(self):
        left = self.size(MAX_BACKUP)
        with tempfile.TemporaryFile(dir=DATA) as file:
            while left:
                part = self.rfile.read(min(left, 1 << 20))
                if not part:
                    self.close_connection = True
                    raise ApiError(400, "Die Übertragung wurde unterbrochen.")
                file.write(part)
                left -= len(part)
            return read_backup(file)

    # --- Verteiler -------------------------------------------------------
    def handle_any(self):
        path = unquote(urlsplit(self.path).path).strip("/")
        try:
            if not self.allowed(path):
                self.close_connection = True
                raise ApiError(401, "Bitte gib die Familien-PIN ein.")
            if self.command in ("GET", "HEAD"):
                self.get(path)
            else:
                # Fremde Webseiten können diesen Header nicht ohne Erlaubnis setzen.
                if self.headers.get("X-Kochbuch") != "1":
                    self.close_connection = True
                    raise ApiError(403, "Anfrage abgelehnt.")
                self.change(path)
        except ApiError as err:
            self.reply(err.status, err.body)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as err:  # noqa: BLE001 - Server soll weiterlaufen
            print("FEHLER", self.command, path, repr(err), flush=True)
            self.close_connection = True
            self.reply(500, {"fehler": "Auf dem Server ist etwas schiefgegangen."})

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = handle_any

    def get(self, path):
        if path == "api/recipes":
            with session() as con:
                rows = con.execute(
                    "SELECT * FROM recipes WHERE deleted IS NULL ORDER BY created DESC"
                ).fetchall()
                rated, foods = ratings(con), nutrition(con)
            return self.reply(200, [public(r, rated.get(r["id"], ()), foods) for r in rows])
        if path == "api/trash":
            with session() as con:
                rows = con.execute(
                    "SELECT * FROM recipes WHERE deleted IS NOT NULL ORDER BY deleted DESC").fetchall()
            return self.reply(200, [{**public(r), "deleted": r["deleted"]} for r in rows])
        if path == "api/plan":
            with session() as con:
                rows = con.execute("SELECT * FROM plan ORDER BY day, created").fetchall()
            return self.reply(200, [dict(r) for r in rows])
        if path == "api/shopping":
            with session() as con:
                chosen = setting(con, "list")
                saved = setting(con, "staples")
                extra = {
                    "staples": STAPLES if saved is None else saved,
                    "aisles": setting(con, "aisles") or {},
                    "often": [dict(r) for r in con.execute(
                        "SELECT key, name FROM bought WHERE count > 1 ORDER BY count DESC, last DESC LIMIT 60")],
                }
            return self.reply(200, {**shopping.overview(chosen), **extra})
        if path == "api/access":
            with session() as con:
                pin, free = setting(con, "pin"), setting(con, "cloudflare")
            return self.reply(200, {"pin": bool(pin), "inside": self.inside(), "version": VERSION, "cloudflare": bool(free),
                                    "panel": importer.panel(),
                                    "open": not pin or self.inside() or self.has_key(pin)})
        if path == "api/https":
            return self.reply(200, {"able": secure.available(), "hosts": secure.state()[0]})
        if path == "kochbuch.crt":   # öffentlich, damit ein neues Handy es vor der PIN laden kann
            return self.reply(200, secure.root(), "application/x-x509-ca-cert",
                              headers=[("Content-Disposition", 'attachment; filename="kochbuch.crt"')])
        if path == "api/timers":
            with session() as con:
                waiting = setting(con, "timers") or []
            return self.reply(200, [{**{k: t.get(k) for k in ("id", "label", "title", "phone")},
                                     "left": round((t["end"] - now()) / 1000)} for t in waiting])
        if path == "api/climate":
            with session() as con:
                chosen = setting(con, "climate")
            return self.reply(200, {"chosen": chosen or "", "sensors": climate.sensors()})
        if path == "api/scale":
            with session() as con:
                chosen, fine = setting(con, "scale"), setting(con, "scale_fine")
            try:
                found, away = scale.sensors(), False
            except ApiError:   # die gewählte Waage bleibt trotzdem bekannt
                found, away = [], True
            return self.reply(200, {"chosen": chosen or "", "fine": fine or "", "sensors": found, "away": away})
        if path in ("api/scale/now", "api/scale/fine"):
            with session() as con:
                chosen = setting(con, "scale" if path.endswith("now") else "scale_fine")
            return self.reply(200, scale.reading(chosen))
        if path == "api/oven":
            last, run = oven_state("oven") or {}, oven_state()
            found = oven.sensors()
            return self.reply(200, {"sensor": last.get("sensor") or oven.guess(found), "target": last.get("target") or 400,
                                    "minutes": last.get("minutes", 15), "sensors": found, "run": oven_public(run)})
        if path == "api/oven/now":
            run = oven_state()
            sensor = (run or oven_state("oven") or {}).get("sensor")
            return self.reply(200, {"temp": oven.reading(sensor) if sensor else None, "run": oven_public(run)})
        if path == "api/phones":
            return self.reply(200, phone.phones())
        if path == "api/backup":
            return self.send_backup()
        if path == "api/import":
            with session() as con:
                free = setting(con, "cloudflare")
            return self.reply(200, {"ki": bool(importer.ai_entities()), "ideen": bool(importer.ai_entities(images=False)),
                                    "bilder": bool(free or importer.painters())})
        if path.startswith("api/import/"):
            with jobs_lock:
                job = dict(jobs.get(path[11:]) or {})
            if not job:
                raise ApiError(404, "Diese Anfrage ist abgelaufen. Starte sie bitte neu.")
            return self.reply(200, {k: v for k, v in job.items() if k != "start"})
        if path == "health":
            with session() as con:
                con.execute("SELECT count(*) FROM recipes").fetchone()
            return self.reply(200, {"ok": True, "version": VERSION})
        if path.startswith("bilder/"):
            name = path[7:]
            if IMAGE_NAME.fullmatch(name) and (IMAGES / name).is_file():
                return self.file(IMAGES / name, "private, max-age=31536000, immutable")
            raise ApiError(404, "Bild nicht gefunden.")
        target = (WEB / (path or "index.html")).resolve()
        if target.is_relative_to(WEB) and target.is_file():
            # Schriften und Beispielbilder nicht bei jedem Seitenwechsel neu prüfen.
            fixed = path.startswith(("fonts/", "beispiele/"))
            return self.file(target, "private, max-age=604800" if fixed else "no-cache")
        raise ApiError(404, "Nicht gefunden.")

    def change(self, path):
        route = (self.command, *path.split("/"))
        match route:
            case ("POST", "api", "images"):
                data = self.body(MAX_IMAGE)
                self.reply(201, {"image": store_image(data)})
            case ("POST", "api", "import"):
                self.reply(202, {"job": start_import(self.json())})
            case ("POST", "api", "lists"):
                self.reply(202, {"job": start_import(self.json(), read_list)})
            case ("POST", "api", "ideas"):
                self.reply(202, {"job": start_idea(self.json())})
            case ("POST", "api", "pictures"):
                self.reply(202, {"job": start_picture(self.json())})
            case ("POST", "api", "recipes"):
                cleaned = clean(self.json())
                with session() as con:
                    recipe = load(con, insert(con, cleaned))
                self.reply(201, recipe)
            case ("PUT", "api", "recipes", rid):
                raw = self.json()
                recipe, image = clean(raw)
                with session() as con:
                    # rev verhindert, dass zwei Personen sich gegenseitig überschreiben.
                    done = con.execute(
                        "UPDATE recipes SET data=?, image=?, example=0, updated=?, rev=rev+1 "
                        "WHERE id=? AND rev=? AND deleted IS NULL",
                        (json.dumps(recipe, ensure_ascii=False), image, now(), rid, raw.get("rev")),
                    ).rowcount
                    current = load(con, rid)
                if not done:
                    raise ApiError(409, "Jemand anderes hat dieses Rezept inzwischen geändert.",
                                   aktuell=current)
                self.reply(200, current)
            case ("PATCH", "api", "recipes", rid):
                raw = self.json()
                with session() as con:
                    con.execute("UPDATE recipes SET favorite=? WHERE id=?",
                                (int(isinstance(raw, dict) and raw.get("favorite") is True), rid))
                    recipe = load(con, rid)
                self.reply(200, recipe)
            case ("DELETE", "api", "recipes", rid):
                self.json()
                with session() as con:
                    load(con, rid)
                    con.execute("UPDATE recipes SET deleted=? WHERE id=?", (now(), rid))
                tidy()
                self.reply(200, {"ok": True})
            case ("POST", "api", "recipes", rid, "restore"):
                self.json()
                with session() as con:
                    con.execute("UPDATE recipes SET deleted=NULL WHERE id=?", (rid,))
                    recipe = load(con, rid)
                self.reply(200, recipe)
            case ("DELETE", "api", "trash"):
                self.json()
                with session() as con:
                    con.execute("DELETE FROM recipes WHERE deleted IS NOT NULL")
                tidy()
                self.reply(200, {"ok": True})
            case ("DELETE", "api", "trash", rid):
                self.json()
                with session() as con:
                    con.execute("DELETE FROM recipes WHERE id=? AND deleted IS NOT NULL", (rid,))
                tidy()
                self.reply(200, {"ok": True})
            case ("POST", "api", "timers"):
                self.reply(201, {"id": start_timer(self.json())})
            case ("DELETE", "api", "timers", tid):
                self.json()
                stop_timer(tid)
                self.reply(200, {"ok": True})
            case ("PUT", "api", "https"):
                raw = self.json()
                self.reply(200, {"host": secure.enable(raw.get("host") if isinstance(raw, dict) else "")})
            case ("PUT", "api", "climate"):
                raw = self.json()
                wanted = text(raw.get("id") if isinstance(raw, dict) else "", 300)
                if wanted and wanted not in [s["id"] for s in climate.sensors()]:
                    raise ApiError(400, "Diesen Sensor gibt es in Home Assistant nicht.")
                with session() as con:
                    set_setting(con, "climate", wanted or None)
                self.reply(200, {"ok": True})
            case ("PUT", "api", "oven"):
                raw = self.json()
                wanted = text(raw.get("sensor") if isinstance(raw, dict) else "", 300)
                if wanted and wanted not in [s["id"] for s in oven.sensors()]:
                    raise ApiError(400, "Dieses Thermometer gibt es in Home Assistant nicht.")
                oven_state("oven", {**(oven_state("oven") or {}), "sensor": wanted})
                self.reply(200, {"ok": True})
            case ("POST", "api", "oven"):
                self.reply(201, oven_public(start_oven(self.json())))
            case ("POST", "api", "oven", "timer"):
                self.json()
                again_oven()
                self.reply(200, oven_public(oven_state()))
            case ("DELETE", "api", "oven"):
                self.json()
                stop_oven()
                self.reply(200, {"ok": True})
            case ("PUT", "api", "scale"):
                raw = self.json()
                raw = raw if isinstance(raw, dict) else {}
                wanted = text(raw.get("id"), 300)
                if wanted and wanted not in [s["id"] for s in scale.sensors()]:
                    raise ApiError(400, "Diese Waage gibt es in Home Assistant nicht.")
                with session() as con:
                    set_setting(con, "scale_fine" if raw.get("fine") is True else "scale", wanted or None)
                self.reply(200, {"ok": True})
            case ("POST", "api", "phones", "test"):
                raw = self.json()
                raw = raw if isinstance(raw, dict) else {}
                if not phone.valid(raw.get("phone")):
                    raise ApiError(400, "Wähle zuerst ein Handy aus.")
                try:
                    phone.ring(raw["phone"], "Kochbuch", "So meldet sich ein Timer.", raw.get("loud") is True)
                except (OSError, ValueError) as err:
                    print("TIMER-FEHLER", repr(err), flush=True)
                    raise ApiError(502, "Home Assistant konnte dieses Handy nicht erreichen.") from None
                self.reply(200, {"ok": True})
            case ("POST", "api", "phones", "quiet"):
                raw = self.json()
                quiet(raw.get("phone") if isinstance(raw, dict) else None)
                self.reply(200, {"ok": True})
            case ("POST", "api", "recipes", rid, "nutrition"):
                self.json()
                with session() as con:
                    if not load(con, rid)["ingredients"]:
                        raise ApiError(400, "Trage zuerst Zutaten ein.")
                self.reply(202, {"job": start_job(estimate, rid)})
            case ("POST", "api", "recipes", rid, "ratings"):
                raw = self.json()
                raw = raw if isinstance(raw, dict) else {}
                stars, note = number(raw.get("stars"), 0, 5, 0), text(raw.get("text"), 1000)
                if not stars and not note:
                    raise ApiError(400, "Vergib Sterne oder schreib eine Notiz.")
                with session() as con:
                    load(con, rid)
                    con.execute("INSERT INTO ratings VALUES (?,?,?,?,?)",
                                (secrets.token_hex(6), rid, stars, note, now()))
                    recipe = load(con, rid)
                self.reply(201, recipe)
            case ("DELETE", "api", "recipes", rid, "ratings", nid):
                self.json()
                with session() as con:
                    con.execute("DELETE FROM ratings WHERE id=? AND recipe=?", (nid, rid))
                    recipe = load(con, rid)
                self.reply(200, recipe)
            case ("POST", "api", "plan"):
                raw = self.json()
                with session() as con:
                    con.execute("INSERT INTO plan VALUES (?,?,?,?,?,?)",
                                (secrets.token_hex(6), *plan_entry(con, raw), now()))
                self.reply(201, {"ok": True})
            case ("PATCH", "api", "plan", pid):
                raw = self.json()
                raw = raw if isinstance(raw, dict) else {}
                with session() as con:
                    old = con.execute("SELECT * FROM plan WHERE id=?", (pid,)).fetchone()
                    if not old:
                        raise ApiError(404, "Dieser Eintrag ist nicht mehr im Wochenplan.")
                    day, _, _, count = plan_entry(con, {"title": old["title"], "day": raw.get("day", old["day"]),
                                                        "servings": raw.get("servings", old["servings"])})
                    con.execute("UPDATE plan SET day=?, servings=? WHERE id=?", (day, count, pid))
                self.reply(200, {"ok": True})
            case ("DELETE", "api", "plan", pid):
                self.json()
                with session() as con:
                    con.execute("DELETE FROM plan WHERE id=?", (pid,))
                self.reply(200, {"ok": True})
            case (_, "api", "shopping", *_):
                self.change_shopping(route)
            case ("POST", "api", "access"):
                raw = self.json()
                with session() as con:
                    pin = setting(con, "pin")
                headers = []
                if pin:
                    check_pin(pin, text(raw.get("pin") if isinstance(raw, dict) else "", 20), self.client_address[0])
                    headers = [("Set-Cookie", f"{COOKIE}={pin['key']}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax")]
                self.reply(200, {"ok": True}, headers=headers)
            case ("PUT", "api", "access"):
                raw = self.json()
                if not self.inside():
                    raise ApiError(403, "Die PIN lässt sich nur in Home Assistant über die Seitenleiste ändern.")
                with session() as con:
                    set_pin(con, text(raw.get("pin") if isinstance(raw, dict) else "", 20))
                self.reply(200, {"ok": True})
            case ("PUT", "api", "cloudflare"):
                set_cloudflare(self.json())
                self.reply(200, {"ok": True})
            case ("POST", "api", "backup"):
                self.reply(200, {"added": self.take_backup()})
            case ("DELETE", "api", "examples"):
                self.json()
                with session() as con:
                    con.execute("UPDATE recipes SET deleted=? WHERE example=1 AND deleted IS NULL",
                                (now(),))
                self.reply(200, {"ok": True})
            case _:
                self.close_connection = True
                raise ApiError(404, "Nicht gefunden.")

    def change_shopping(self, route):
        raw = self.json()
        raw = raw if isinstance(raw, dict) else {}
        with session() as con:
            chosen = setting(con, "list")
        match route:
            case ("POST", "api", "shopping"):
                # Mit uid wird ein vorhandener Eintrag ergänzt, ohne uid ein neuer angelegt.
                items = [{"uid": text(i.get("uid"), 500), "id": text(i.get("id"), 60), "text": text(i.get("text"), 200),
                          "key": text(i.get("key"), 200), "name": text(i.get("name"), 200)}
                         for i in (raw.get("items") if isinstance(raw.get("items"), list) else [])[:200]
                         if isinstance(i, dict) and text(i.get("text"), 200)]
                if not items:
                    raise ApiError(400, "Es ist nichts ausgewählt.")
                done = 0
                try:
                    for done, _ in enumerate(shopping.add(chosen, items), 1):
                        pass
                finally:
                    with session() as con:
                        con.executemany(
                            "INSERT INTO bought VALUES (?,?,1,?) ON CONFLICT(key) DO UPDATE "
                            "SET count=count+1, last=excluded.last, name=excluded.name",
                            [(i["key"], i["name"], now()) for i in items[:done] if i["key"] and i["name"]])
                self.reply(200, {"added": done})
            case ("POST", "api", "shopping", "refresh"):
                self.reply(200, {"fresh": shopping.refresh(chosen)})
            case ("PATCH", "api", "shopping"):
                uid = text(raw.get("uid"), 500)
                if "text" in raw:
                    if not text(raw["text"], 200):
                        raise ApiError(400, "Der Eintrag braucht einen Namen.")
                    shopping.rename(chosen, uid, text(raw["text"], 200))
                else:
                    shopping.tick(chosen, uid, raw.get("done") is True)
                self.reply(200, {"ok": True})
            case ("DELETE", "api", "shopping"):
                shopping.remove(chosen, text(raw.get("uid"), 500))
                self.reply(200, {"ok": True})
            case ("PUT", "api", "shopping", "staples"):
                with session() as con:
                    set_setting(con, "staples", staples(raw.get("staples")))
                self.reply(200, {"ok": True})
            case ("PUT", "api", "shopping", "aisle"):
                key, aisle = text(raw.get("key"), 200), text(raw.get("aisle"), 40)
                if key and aisle:
                    with session() as con:
                        set_setting(con, "aisles", {**(setting(con, "aisles") or {}), key: aisle})
                self.reply(200, {"ok": True})
            case ("DELETE", "api", "shopping", "often"):
                with session() as con:
                    con.execute("DELETE FROM bought WHERE key=?", (text(raw.get("key"), 200),))
                self.reply(200, {"ok": True})
            case ("DELETE", "api", "shopping", "done"):
                shopping.clear(chosen)
                self.reply(200, {"ok": True})
            case ("PUT", "api", "shopping"):
                wanted = text(raw.get("list"), 200)
                if wanted not in [entry["id"] for entry in shopping.lists()]:
                    raise ApiError(400, "Diese Liste gibt es in Home Assistant nicht.")
                with session() as con:
                    set_setting(con, "list", wanted)
                self.reply(200, {"ok": True})
            case _:
                raise ApiError(404, "Nicht gefunden.")


class Server(ThreadingHTTPServer):
    """Nimmt auf demselben Port HTTP und HTTPS an. Eine verschlüsselte Verbindung beginnt immer mit dem Byte 0x16."""
    daemon_threads = True

    def finish_request(self, request, client_address):
        request.settimeout(Handler.timeout)
        try:
            if request.recv(1, socket.MSG_PEEK) != b"\x16":
                return super().finish_request(request, client_address)
            context = secure.context()
            if not context:
                return None
            with context.wrap_socket(request, server_side=True) as safe:
                return super().finish_request(safe, client_address)
        except (ssl.SSLError, TimeoutError, ConnectionError):
            return None   # zum Beispiel ein Handy, das dem Zertifikat noch nicht vertraut


if __name__ == "__main__":
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    mimetypes.add_type("font/woff2", ".woff2")
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("image/svg+xml", ".svg")
    mimetypes.add_type("image/webp", ".webp")
    setup()
    importer.tidy()
    threading.Thread(target=watch_timers, daemon=True).start()
    threading.Thread(target=watch_oven, daemon=True).start()
    print(f"Kochbuch läuft auf Port {PORT}, Daten in {DATA}", flush=True)
    Server(("0.0.0.0", PORT), Handler).serve_forever()
