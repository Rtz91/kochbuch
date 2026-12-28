"""Rezepte aus Webseiten, Texten und Fotos übernehmen.

Webseiten mit Rezeptdaten (schema.org/Recipe) werden ohne KI gelesen. Für Fotos und
freien Text fragt die App den KI-Dienst, der in Home Assistant eingerichtet ist (AI Task).
"""
import base64
import gzip
import http.client
import io
import ipaddress
import json
import os
import re
import secrets
import shutil
import socket
import ssl
import time
import urllib.error
import urllib.request
from html import unescape
from pathlib import Path
from urllib.parse import urljoin, urlsplit

HA_API = os.environ.get("HA_API", "http://supervisor/core/api")
TOKEN = os.environ.get("SUPERVISOR_TOKEN", "")
CLOUDFLARE = os.environ.get("CLOUDFLARE_API", "https://api.cloudflare.com/client/v4")
CLOUDFLARE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b"
MEDIA = Path(os.environ.get("MEDIA_DIR", "/media"))
FOLDER = "kochbuch-import"
PROMPT = (Path(__file__).parent / "rezept-auftrag.txt").read_text("utf-8")
IDEA_PROMPT = (Path(__file__).parent / "ideen-auftrag.txt").read_text("utf-8")
LIST_PROMPT = (Path(__file__).parent / "zettel-auftrag.txt").read_text("utf-8")
PICTURE_PROMPT = (Path(__file__).parent / "bild-auftrag.txt").read_text("utf-8")
LOOK_PROMPT = (Path(__file__).parent / "bild-beschreibung.txt").read_text("utf-8")
FOOD_PROMPT = (Path(__file__).parent / "naehrwert-auftrag.txt").read_text("utf-8")
IDEA_NOTE = "Vorschlag der KI, noch nicht nachgekocht."
MAX_PAGE = 6 * 1024 * 1024
MAX_TEXT = 40_000


class ImportFailed(Exception):
    pass


# --- Webseiten holen ------------------------------------------------------
def public_address(host, port):
    """Nur Adressen im Internet: die App soll niemandem Geräte im Heimnetz öffnen."""
    try:
        found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        raise ImportFailed("Diese Webseite wurde nicht gefunden.") from None
    for *_, address in found:
        ip = ipaddress.ip_address(address[0].split("%")[0])
        ip = getattr(ip, "ipv4_mapped", None) or ip
        if not ip.is_global or ip.is_multicast:
            raise ImportFailed("Diese Adresse liegt nicht im Internet.")
    return [address for *_, address in found]


def connect(host, port):
    error = None
    for address in public_address(host, port):
        try:
            return socket.create_connection(address[:2], timeout=15)
        except OSError as err:
            error = err
    raise error or OSError("keine Adresse")


def fetch(url, limit):
    """Lädt eine Seite und prüft bei jeder Weiterleitung erneut die Zieladresse."""
    for _ in range(6):
        parts = urlsplit(url)
        try:
            port = parts.port or (443 if parts.scheme == "https" else 80)
        except ValueError:
            port = 0
        if parts.scheme not in ("http", "https") or not parts.hostname or port not in (80, 443):
            raise ImportFailed("Das ist keine gültige Webadresse.")
        con = http.client.HTTPConnection(parts.hostname, port, timeout=20)
        try:
            con.sock = connect(parts.hostname, port)
            if parts.scheme == "https":
                con.sock = ssl.create_default_context().wrap_socket(
                    con.sock, server_hostname=parts.hostname)
            target = re.sub(r"[^\x21-\x7e]", lambda m: "".join(f"%{b:02X}" for b in m[0].encode()),
                            (parts.path or "/") + (f"?{parts.query}" if parts.query else ""))
            con.request("GET", target, headers={
                "Host": parts.hostname, "User-Agent": "Mozilla/5.0 (compatible; Kochbuch)",
                "Accept": "text/html,image/jpeg,image/png,image/webp;q=0.9,*/*;q=0.5",
                "Accept-Language": "de,en;q=0.5", "Accept-Encoding": "gzip"})
            res = con.getresponse()
            if res.status in (301, 302, 303, 307, 308) and res.getheader("Location"):
                url = urljoin(url, res.getheader("Location"))
                continue
            if res.status != 200:
                raise ImportFailed(f"Die Webseite lässt sich nicht automatisch lesen (Fehler {res.status}). "
                                   "Kopiere den Rezepttext hier hinein oder nimm einen Screenshot.")
            data = res.read(limit + 1)
            if len(data) > limit:
                raise ImportFailed("Diese Seite ist zu groß.")
            if res.getheader("Content-Encoding") == "gzip":
                with gzip.GzipFile(fileobj=io.BytesIO(data)) as packed:
                    data = packed.read(limit * 4)
            return data, res.headers.get_content_charset() or "utf-8", url
        except (OSError, http.client.HTTPException, EOFError):
            raise ImportFailed("Die Webseite antwortet nicht.") from None
        finally:
            con.close()
    raise ImportFailed("Die Webseite leitet zu oft weiter.")


# --- Rezeptdaten auf Webseiten (schema.org) --------------------------------
def plain(value):
    value = re.sub(r"<(br|/p|/li)\b[^>]*>", "\n", str(value or ""), flags=re.I)
    value = unescape(unescape(re.sub(r"<[^>]+>", " ", value))).replace("\xa0", " ")
    return "\n".join(filter(None, (re.sub(r"[ \t]+", " ", line).strip() for line in value.split("\n"))))


def one_line(value):
    return plain(value).replace("\n", " ")


def as_list(value):
    return value if isinstance(value, list) else [] if value in (None, "") else [value]


def find_recipe(node, depth=0):
    if depth > 8:
        return None
    if isinstance(node, dict):
        if any(str(t).split("/")[-1] == "Recipe" for t in as_list(node.get("@type"))):
            return node
        node = list(node.values())
    if isinstance(node, list):
        for item in node:
            if isinstance(item, (dict, list)) and (hit := find_recipe(item, depth + 1)):
                return hit
    return None


def minutes(value):
    m = re.fullmatch(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:[\d.]+S)?)?", str(value or "").strip())
    return int(m[1] or 0) * 1440 + int(m[2] or 0) * 60 + int(m[3] or 0) if m else 0


def steps(value):
    out = []
    for item in as_list(value):
        if isinstance(item, dict):
            if item.get("itemListElement"):
                out += steps(item["itemListElement"])
            else:
                out.append(one_line(item.get("text") or item.get("name")))
        else:
            out += plain(item).split("\n")
    return [s for s in out if s]


def image_url(value):
    for item in as_list(value):
        item = item.get("url") or item.get("contentUrl") if isinstance(item, dict) else item
        if isinstance(item, list):
            item = item[0] if item else None
        if isinstance(item, str) and item:
            return item
    return ""


def from_page(html, url):
    """Gibt (Rezept, Bildadresse) zurück oder None, wenn die Seite keine Rezeptdaten hat."""
    for block in re.findall(r"<script[^>]*application/ld\+json[^>]*>(.*?)</script>", html, re.S | re.I):
        try:
            data = find_recipe(json.loads(block.strip().removeprefix("<!--").removesuffix("-->"), strict=False))
        except (ValueError, RecursionError):
            continue
        if not data:
            continue
        ingredients = [one_line(i) for i in as_list(data.get("recipeIngredient") or data.get("ingredients"))]
        method = steps(data.get("recipeInstructions"))
        if not ingredients and not method:
            continue
        serves = " ".join(one_line(y) for y in as_list(data.get("recipeYield"))[-1:])
        count = re.search(r"\d+", serves)
        unit = re.sub(r"[\d.,\-–]+", "", serves).strip()
        prep, cook, total = (minutes(data.get(k)) for k in ("prepTime", "cookTime", "totalTime"))
        image = image_url(data.get("image"))
        return {
            "title": one_line(data.get("name")) or "Neues Rezept",
            "intro": one_line(data.get("description"))[:300],
            "servings": int(count[0][:3]) if count else 4,
            "unit": unit if 0 < len(unit) <= 20 and "serving" not in unit.lower() else "Portionen",
            "prep": prep, "cook": cook or max(0, total - prep),
            "ingredients": "\n".join(filter(None, ingredients)),
            "steps": "\n".join(method),
            "notes": f"Quelle: {url}",
        }, urljoin(url, image) if image else ""
    return None


def readable(html):
    html = re.sub(r"<(script|style|noscript|svg|nav|footer|header)\b.*?</\1>", " ", html, flags=re.S | re.I)
    return plain(re.sub(r"<(/?(div|h\d|tr|section|ul|ol|li|p))\b[^>]*>", "\n", html, flags=re.I))


# --- KI-Dienst von Home Assistant -------------------------------------------
def home_assistant(method, path, body=None, timeout=20):
    request = urllib.request.Request(
        f"{HA_API}/{path}", method=method, data=json.dumps(body).encode() if body else None,
        headers={"Authorization": f"Bearer {TOKEN}", "Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=timeout) as res:
        return json.load(res)


panel_seen = {"at": -600.0, "slug": ""}


def panel():
    """Adresse des Kochbuchs in der Seitenleiste, zum Beispiel a1b2c3d4_kochbuch. Leer, wenn es dort nicht steht."""
    if TOKEN and time.monotonic() - panel_seen["at"] > 600:
        panel_seen["at"] = time.monotonic()
        try:
            request = urllib.request.Request(f"{HA_API.removesuffix('/core/api')}/addons/self/info",
                                             headers={"Authorization": f"Bearer {TOKEN}"})
            with urllib.request.urlopen(request, timeout=4) as res:
                about = json.load(res)["data"]
            slug = about["slug"] if about.get("ingress_panel") else ""
            panel_seen["slug"] = slug if re.fullmatch(r"[\w-]+", slug) else ""
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass   # der letzte bekannte Stand bleibt
    return panel_seen["slug"]


def ai_services():
    """Alle erreichbaren KI-Dienste mit dem, was sie können: 1 Daten erzeugen, 2 Bilder lesen, 4 Bilder erzeugen."""
    if not TOKEN:
        return {}
    try:
        states = home_assistant("GET", "states")
    except (OSError, ValueError):
        return {}
    return {s["entity_id"]: s.get("attributes", {}).get("supported_features", 0) for s in states
            if s["entity_id"].startswith("ai_task.") and s.get("state") != "unavailable"}


def ai_entities(images=True):
    """KI-Dienste, die Daten erzeugen und Bilder als Anhang lesen können.

    Für reinen Text reicht auch ein Dienst ohne Bilder, wenn es keinen anderen gibt."""
    able = ai_services()
    seeing = [e for e, features in able.items() if features & 3 == 3]
    return seeing or ([] if images else [e for e, features in able.items() if features & 1])


def painters():
    return [e for e, features in ai_services().items() if features & 4]


def field(description, selector=None):
    return {"description": description, "required": True, "selector": selector or {"text": {}}}


STRUCTURE = {
    "gefunden": field("true, wenn ein Gericht oder Rezept erkannt wurde", {"boolean": {}}),
    "nur_gericht": field("true, wenn das Bild nur ein fertiges Gericht ohne Rezepttext zeigt", {"boolean": {}}),
    "titel": field("Name des Gerichts"),
    "kurztext": field("Ein sachlicher Satz oder leer"),
    "portionen": field("Anzahl", {"number": {"min": 1, "max": 200}}),
    "einheit": field("Portionen, Stück, Gläser"),
    "vorbereiten": field("Minuten Vorbereitung", {"number": {"min": 0, "max": 10080}}),
    "kochen": field("Minuten Kochen oder Backen", {"number": {"min": 0, "max": 10080}}),
    "aufwand": field("einfach, mittel oder anspruchsvoll"),
    "kategorien": field("Mit Komma getrennt"),
    "zutaten": field("Eine Zutat pro Zeile, Menge zuerst", {"text": {"multiline": True}}),
    "schritte": field("Ein Schritt pro Zeile", {"text": {"multiline": True}}),
    "notizen": field("Tipps aus dem Material oder leer", {"text": {"multiline": True}}),
}
IDEA_STRUCTURE = {k: v for k, v in STRUCTURE.items() if k != "nur_gericht"} | {
    "gefunden": field("true, wenn sich daraus ein Gericht machen lässt", {"boolean": {}}),
    "notizen": field("Kurze Tipps oder leer", {"text": {"multiline": True}}),
}

LIST_STRUCTURE = {
    "gefunden": field("true, wenn mindestens ein Artikel zu erkennen ist", {"boolean": {}}),
    "artikel": field("Ein Artikel pro Zeile, Menge zuerst", {"text": {"multiline": True}}),
}


FOOD_STRUCTURE = {
    "moeglich": field("true, wenn sich die Zutaten einschätzen lassen", {"boolean": {}}),
    "rechnung": field("Je Zutat eine Zeile: Menge in Gramm, Kilokalorien", {"text": {"multiline": True}}),
    **{key: field(f"{what} im ganzen Rezept", {"number": {"min": 0, "max": 1000000}}) for key, what in (
        ("kcal", "Kilokalorien"), ("eiweiss", "Gramm Eiweiß"), ("fett", "Gramm Fett"),
        ("kohlenhydrate", "Gramm Kohlenhydrate"))},
}


def ask_service(action, call, entities):
    """Ruft einen KI-Dienst auf und gibt seine Antwort zurück."""
    # Bei mehreren Diensten gilt die Auswahl unter Einstellungen > System > KI. Ist dort nichts
    # gewählt, lehnt Home Assistant ab, dann nehmen wir den ersten passenden.
    tries = [{"entity_id": entities[0]}] if len(entities) == 1 else [{}, {"entity_id": entities[0]}]
    try:
        for i, target in enumerate(tries):
            try:
                answer = home_assistant("POST", f"services/ai_task/{action}?return_response", {**call, **target}, 180)
                break
            except urllib.error.HTTPError as err:
                print("KI-FEHLER", err.code, err.read(600).decode("utf-8", "replace"), flush=True)
                if i == len(tries) - 1:
                    raise ImportFailed("Der KI-Dienst hat die Anfrage abgelehnt. Der Grund steht in Home Assistant "
                                       "unter Einstellungen > System > Protokolle.") from None
    except (OSError, ValueError) as err:
        print("KI-FEHLER", repr(err), flush=True)
        raise ImportFailed("Der KI-Dienst hat nicht rechtzeitig geantwortet. Versuche es noch einmal.") from None
    answer = answer.get("service_response") if isinstance(answer, dict) else None
    return answer if isinstance(answer, dict) else {}


def ask_cloudflare(access, path, data=None, kind="", timeout=20):
    """Ruft Workers AI direkt auf: https://developers.cloudflare.com/workers-ai/get-started/rest-api/"""
    request = urllib.request.Request(
        f"{CLOUDFLARE}/accounts/{access['account']}/ai/{path}", data=data,
        headers={"Authorization": f"Bearer {access['token']}", "User-Agent": "Kochbuch",
                 **({"Content-Type": kind} if kind else {})})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as res:
            return json.load(res)
    except urllib.error.HTTPError as err:
        body = err.read(600).decode("utf-8", "replace")
        print("CLOUDFLARE-FEHLER", err.code, body, flush=True)
        if err.code == 429 and ("3036" in body or "daily free" in body):
            raise ImportFailed("Die kostenlosen Bilder für heute sind aufgebraucht. Morgen geht es weiter.") from None
        if err.code in (408, 429) or err.code >= 500:
            raise ImportFailed("Cloudflare hat gerade viel zu tun. Versuche es gleich noch einmal.") from None
        if not data or err.code in (401, 403, 404):
            raise ImportFailed("Cloudflare lehnt den Zugang ab. Prüfe Account ID und API-Token unter „Mehr“.") from None
        raise ImportFailed("Cloudflare konnte dieses Bild nicht erzeugen.") from None
    except (OSError, ValueError) as err:
        print("CLOUDFLARE-FEHLER", repr(err), flush=True)
        raise ImportFailed("Cloudflare antwortet nicht. Versuche es noch einmal.") from None


def check_cloudflare(access):
    """Fragt nur die Modellliste ab, das verbraucht kein Kontingent."""
    ask_cloudflare(access, "models/search?per_page=1")


def draw_free(access, dish):
    # Das Bildmodell versteht Englisch besser. Ohne KI-Dienst in Home Assistant geht es auch auf Deutsch.
    look = dish
    if ai_entities(images=False):
        try:
            look = str(generate("Kochbuch Bild beschreiben", f"{LOOK_PROMPT}\n<gericht>\n{dish}\n</gericht>",
                                {"beschreibung": field("Englische Bildbeschreibung", {"text": {"multiline": True}})}
                                ).get("beschreibung") or dish)
        except ImportFailed:
            pass
    fields = {"prompt": "Photorealistic food photograph of a finished home-cooked dish, natural daylight, simple tableware, "
                        f"calm background, no people, no text. The dish: {look[:1500]}",
              "width": 1280, "height": 800}
    edge = secrets.token_hex(16)
    form = "".join(f'--{edge}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'
                   for k, v in fields.items()) + f"--{edge}--\r\n"
    answer = ask_cloudflare(access, f"run/{CLOUDFLARE_MODEL}", form.encode(),
                            f"multipart/form-data; boundary={edge}", 120)
    result = answer.get("result") if isinstance(answer, dict) else None
    try:
        return base64.b64decode(result["image"].split(",")[-1], validate=True)
    except (TypeError, KeyError, AttributeError, ValueError):
        raise ImportFailed("Cloudflare hat kein Bild geliefert. Versuche es noch einmal.") from None


def draw(title, intro="", ingredients="", cloudflare=None):
    """Lässt ein Bild des Gerichts erzeugen und gibt die Bilddaten zurück."""
    dish = "\n".join(filter(None, [f"Name: {title}", intro and f"Beschreibung: {intro}",
                                   ingredients and f"Zutaten:\n{ingredients}"]))
    if cloudflare:
        return draw_free(cloudflare, dish)
    entities = painters()
    if not entities:
        raise ImportFailed("Es ist noch kein KI-Dienst eingerichtet, der Bilder erzeugen kann.")
    answer = ask_service("generate_image", {
        "task_name": "Kochbuch Bild", "instructions": f"{PICTURE_PROMPT}\n<gericht>\n{dish}\n</gericht>"}, entities)
    # Home Assistant legt das Bild im Medienordner ab, den die App ohnehin sieht.
    name = str(answer.get("media_source_id") or "").rsplit("/", 1)[-1]
    file = MEDIA / "ai_task" / "image" / name
    if not re.fullmatch(r"[\w-][\w.-]*", name) or not file.is_file():
        print("KI-BILD nicht gefunden", answer.get("media_source_id"), flush=True)
        raise ImportFailed("Das Bild wurde erzeugt, liegt aber nicht im Medienordner von Home Assistant.")
    data = file.read_bytes()
    file.unlink(missing_ok=True)   # Das Kochbuch hat jetzt seine eigene Kopie.
    return data


def generate(name, instructions, structure, images=()):
    """Stellt dem KI-Dienst eine Aufgabe und gibt die ausgefüllten Felder zurück."""
    entities = ai_entities(bool(images))
    if not entities:
        raise ImportFailed("In Home Assistant ist noch kein KI-Dienst eingerichtet"
                           + (", der Bilder lesen kann." if images else "."))
    call = {"task_name": name, "structure": structure, "instructions": instructions}
    copies = []
    try:
        if images:
            (MEDIA / FOLDER).mkdir(parents=True, exist_ok=True)
            for source in images:
                copies.append(MEDIA / FOLDER / f"{secrets.token_hex(12)}{source.suffix}")
                shutil.copyfile(source, copies[-1])
            kinds = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
            call["attachments"] = [{
                "media_content_id": f"media-source://media_source/local/{FOLDER}/{c.name}",
                "media_content_type": kinds[c.suffix]} for c in copies]
        data = ask_service("generate_data", call, entities).get("data")
    finally:
        for copy in copies:
            copy.unlink(missing_ok=True)
    if isinstance(data, str):
        try:
            data = json.loads(re.sub(r"^```\w*|```$", "", data.strip()))
        except ValueError:
            data = None
    if not isinstance(data, dict):
        raise ImportFailed("Die Antwort des KI-Dienstes war nicht lesbar. Versuche es noch einmal.")
    return data


def ask_ai(images=(), text=""):
    data = generate("Kochbuch Rezept lesen",
                    PROMPT + (f"\nMaterial:\n<material>\n{text[:MAX_TEXT]}\n</material>" if text else ""),
                    STRUCTURE, images)
    if data.get("gefunden") is False or not (data.get("zutaten") or data.get("schritte")):
        raise ImportFailed("Darin ist kein Gericht oder Rezept zu erkennen.")
    return from_ai(data)


def suggest(wish, staples=()):
    """Denkt sich ein Rezept zu einem Wunsch oder zu vorhandenen Zutaten aus."""
    pantry = f"\nImmer da: {', '.join(staples)}" if staples else ""
    data = generate("Kochbuch Rezeptidee", f"{IDEA_PROMPT}{pantry}\n<wunsch>\n{wish}\n</wunsch>", IDEA_STRUCTURE)
    if data.get("gefunden") is False or not (data.get("zutaten") and data.get("schritte")):
        raise ImportFailed("Daraus konnte die KI kein Gericht machen. Beschreibe es etwas anders.")
    recipe, _ = from_ai(data)
    recipe["notes"] = "\n".join(filter(None, [IDEA_NOTE, recipe["notes"]]))
    return recipe


def estimate(recipe):
    """Schätzt die Nährwerte und gibt sie für eine Portion zurück."""
    about = "\n".join([f"Name: {recipe['title']}", f"Ergibt: {recipe['servings']} {recipe['unit']}",
                       f"Zutaten:\n{recipe['ingredients']}", f"Zubereitung:\n{recipe['steps'][:6000]}"])
    data = generate("Kochbuch Nährwerte", f"{FOOD_PROMPT}\n<rezept>\n{about}\n</rezept>", FOOD_STRUCTURE)
    try:
        each = {ours: float(data.get(theirs) or 0) / recipe["servings"] for ours, theirs in (
            ("kcal", "kcal"), ("protein", "eiweiss"), ("fat", "fett"), ("carbs", "kohlenhydrate"))}
    except (TypeError, ValueError):
        raise ImportFailed("Die Antwort des KI-Dienstes war nicht lesbar. Versuche es noch einmal.") from None
    if data.get("moeglich") is False or not 1 <= each["kcal"] <= 20000 or min(each.values()) < 0:
        raise ImportFailed("Aus diesen Zutaten lassen sich keine Nährwerte schätzen. Ergänze vielleicht Mengen.")
    return {k: round(v / 10) * 10 if k == "kcal" and v >= 50 else round(v) for k, v in each.items()}


def read_list(images=(), text=""):
    """Liest Artikel von einem Einkaufszettel, Screenshot oder Text."""
    data = generate("Kochbuch Einkaufszettel lesen",
                    LIST_PROMPT + (f"\nMaterial:\n<material>\n{text[:MAX_TEXT]}\n</material>" if text else ""),
                    LIST_STRUCTURE, images)
    found = data.get("artikel")
    lines = found if isinstance(found, list) else str(found or "").split("\n")
    items = [re.sub(r"^\s*(?:[-*•]|\d+[.)](?=\s))\s*", "", str(line)).strip()[:150] for line in lines]
    items = [i for i in items if i][:100]
    if data.get("gefunden") is False or not items:
        raise ImportFailed("Darin sind keine Artikel zum Einkaufen zu erkennen.")
    return items


def from_ai(data):
    def lines(key):
        value = data.get(key)
        return "\n".join(map(str, value)) if isinstance(value, list) else str(value or "")
    dish = data.get("nur_gericht") is True
    notes = lines("notizen")
    if dish:
        notes = "\n".join(filter(None, ["Vorschlag anhand eines Fotos. Zutaten und Mengen sind geschätzt.", notes]))
    return {
        "title": lines("titel") or "Neues Rezept", "intro": lines("kurztext"),
        "servings": data.get("portionen"), "unit": lines("einheit"),
        "prep": data.get("vorbereiten"), "cook": data.get("kochen"),
        "difficulty": lines("aufwand").strip().lower(),
        "categories": [c.strip() for c in re.split(r"[,\n]", lines("kategorien")) if c.strip()][:3],
        "ingredients": lines("zutaten"), "steps": lines("schritte"), "notes": notes,
    }, dish


def tidy():
    """Räumt Fotos weg, die nach einem Abbruch im Medienordner liegen geblieben sind."""
    for file in (MEDIA / FOLDER).glob("*"):
        if time.time() - file.stat().st_mtime > 3600:
            file.unlink(missing_ok=True)
