"""HTTPS im Heimnetz mit einem eigenen Zertifikat.

Beim Einrichten entsteht einmal ein Stammzertifikat, dem jedes Handy von Hand vertraut. Damit unterschreibt das
Kochbuch das Zertifikat für seine Adresse und erneuert es rechtzeitig selbst. Die Schlüssel bleiben in DATA_DIR/https
und sind nicht Teil der Sicherung, die man im Kochbuch herunterlädt.

Das Stammzertifikat gilt nur für Adressen im Heimnetz (Name Constraints). Wer den Schlüssel stiehlt, kann damit
also keine Seiten aus dem Internet nachmachen.

Vorgaben von Apple: https://support.apple.com/103769
"""
import ipaddress
import json
import os
import re
import shutil
import ssl
import subprocess
import tempfile
import threading
import time
from pathlib import Path

from errors import ApiError

FOLDER = Path(os.environ.get("DATA_DIR", "/data")) / "https"
NETS = [ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]
NAMES = ("local", "lan", "home", "internal", "home.arpa", "fritz.box", "homeassistant")
DAYS = 397
RENEW = 30 * 86400
MAX_HOSTS = 8

lock = threading.Lock()
current = {"context": None, "until": 0}


def available():
    return bool(shutil.which("openssl"))


def at_home(host):
    """Nur Adressen, die es im Heimnetz gibt."""
    try:
        address = ipaddress.IPv4Address(host)
    except ValueError:
        return bool(re.fullmatch(r"(?=.{1,253}$)[a-z0-9]([a-z0-9-]{0,62})(\.[a-z0-9][a-z0-9-]{0,62})*", host)) and any(
            host == name or host.endswith("." + name) for name in NAMES)
    return any(address in net for net in NETS)


def openssl(*args):
    done = subprocess.run(["openssl", *args], capture_output=True, text=True, timeout=60)
    if done.returncode:
        print("HTTPS-FEHLER", args[0], done.stderr[-600:], flush=True)
        raise ApiError(500, "Das Zertifikat ließ sich nicht erstellen.")


def new_key(path):
    openssl("genpkey", "-algorithm", "EC", "-pkeyopt", "ec_paramgen_curve:P-256", "-out", str(path))
    path.chmod(0o600)


def make_root(folder):
    allowed = [f"permitted;IP:{n.network_address}/{n.netmask}" for n in NETS] + [f"permitted;DNS:{n}" for n in NAMES]
    (folder / "root.cnf").write_text(
        "[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n"
        "[dn]\nCN=Kochbuch Heimnetz\nO=Kochbuch\n"
        "[ext]\nbasicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n"
        f"subjectKeyIdentifier=hash\nnameConstraints={','.join(allowed)}\n", "utf-8")
    new_key(folder / "root.key")
    openssl("req", "-x509", "-new", "-sha256", "-days", "3650", "-config", str(folder / "root.cnf"),
            "-key", str(folder / "root.key"), "-out", str(folder / "root.crt"))


def make_site(folder, hosts):
    names = ",".join(("IP:" if re.fullmatch(r"[\d.]+", h) else "DNS:") + h for h in hosts)
    (folder / "site.cnf").write_text(
        "[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=Kochbuch\n"
        "[ext]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\n"
        f"subjectKeyIdentifier=hash\nauthorityKeyIdentifier=keyid\nsubjectAltName={names}\n", "utf-8")
    new_key(folder / "site.key")
    openssl("req", "-new", "-sha256", "-config", str(folder / "site.cnf"), "-key", str(folder / "site.key"),
            "-out", str(folder / "site.csr"))
    openssl("x509", "-req", "-sha256", "-days", str(DAYS), "-in", str(folder / "site.csr"),
            "-CA", str(folder / "root.crt"), "-CAkey", str(folder / "root.key"),
            "-set_serial", "0x" + os.urandom(15).hex(), "-extfile", str(folder / "site.cnf"), "-extensions", "ext",
            "-out", str(folder / "site.crt"))
    (folder / "hosts.json").write_text(json.dumps({"hosts": hosts, "until": int(time.time()) + DAYS * 86400}), "utf-8")


def state():
    try:
        saved = json.loads((FOLDER / "hosts.json").read_text("utf-8"))
        return list(saved["hosts"]), int(saved["until"])
    except (OSError, ValueError, KeyError, TypeError):
        return [], 0


def build(hosts):
    """Baut alles in einem Ordner daneben und tauscht die fertigen Dateien aus."""
    FOLDER.mkdir(parents=True, exist_ok=True)
    FOLDER.chmod(0o700)
    with tempfile.TemporaryDirectory(dir=FOLDER) as name:
        work = Path(name)
        roots = ("root.key", "root.crt")
        fresh = not all((FOLDER / f).is_file() for f in roots)
        if fresh:
            make_root(work)
        else:
            for f in roots:
                shutil.copyfile(FOLDER / f, work / f)
        make_site(work, hosts)
        for f in (*(roots if fresh else ()), "site.key", "site.crt", "hosts.json"):
            os.replace(work / f, FOLDER / f)
    current["context"] = None


def enable(host):
    """Nimmt eine Adresse ins Zertifikat auf. Das Stammzertifikat bleibt dabei gleich."""
    host = host.strip().lower().rstrip(".") if isinstance(host, str) else ""
    if not at_home(host):
        raise ApiError(400, "Öffne das Kochbuch über seine Adresse im Heimnetz, zum Beispiel http://192.168.…:8099.")
    if not available():
        raise ApiError(503, "HTTPS fehlt in dieser Installation. Baue das Kochbuch in Home Assistant einmal neu.")
    with lock:
        hosts, until = state()
        if host not in hosts or until - time.time() < RENEW or not (FOLDER / "root.crt").is_file():
            build([host, *(h for h in hosts if h != host)][:MAX_HOSTS])
    return host


def root():
    """Das Stammzertifikat fürs Handy, ohne Schlüssel."""
    try:
        return ssl.PEM_cert_to_DER_cert((FOLDER / "root.crt").read_text("ascii"))
    except (OSError, ValueError):
        raise ApiError(404, "HTTPS ist noch nicht eingerichtet.") from None


def context():
    """Der Schlüssel für neue Verbindungen, None vor dem Einrichten."""
    with lock:
        if current["context"] and current["until"] - time.time() > RENEW:
            return current["context"]
        hosts, until = state()
        if not hosts:
            return None
        if until - time.time() < RENEW and available():
            try:
                build(hosts)
                until = state()[1]
            except (ApiError, OSError, subprocess.SubprocessError) as err:
                print("HTTPS-FEHLER beim Erneuern", repr(err), flush=True)
        made = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        made.minimum_version = ssl.TLSVersion.TLSv1_2
        made.load_cert_chain(FOLDER / "site.crt", FOLDER / "site.key")
        current.update(context=made, until=until)
        return made
