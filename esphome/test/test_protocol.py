"""Prüft protocol.cpp gegen eine nachgestellte Waage und gegen den Code der HACS-Erweiterung.

Aufruf: python test_protocol.py ORDNER_DER_ERWEITERUNG ORDNER_MIT_ESPHOME
Die nachgestellte Waage muss zuerst die Erweiterung selbst anmelden, erst dann zählt sie als Maßstab.
"""
import asyncio
import hashlib
import hmac
import importlib.util
import pathlib
import random
import secrets
import subprocess
import sys
import tempfile
import types

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESCCM
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

HERE = pathlib.Path(__file__).resolve().parent
EXT = pathlib.Path(sys.argv[1]) / "custom_components/hoto_scale"
SITE = pathlib.Path(sys.argv[2])
RUNNING, DONE, WRONG_TOKEN, REJECTED, BROKEN, PAIRED = 1, 2, 3, 4, 5, 6


def load(name):
    spec = importlib.util.spec_from_file_location(name, EXT / f"{name}.py")
    mod = sys.modules[name] = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


# Die Bluetooth-Bibliothek der Erweiterung braucht der Test nicht, die Verbindung stellt er nach.
sys.modules["bleak_retry_connector"] = types.SimpleNamespace(BleakClientWithServiceCache=object)
auth, protocol = load("auth"), load("protocol")


def mac(key, data):
    return hmac.new(key, data, hashlib.sha256).digest()


class Scale:
    """Die Seite der Waage. feed() nimmt eine geschriebene Nachricht und gibt die Antworten zurück."""

    def __init__(self, token, reject=False, frame=18):
        self.token, self.reject, self.frame = token, reject, frame
        self.stage, self.parcel, self.log = "idle", b"", []

    def send_parcel(self, data):
        self.frames = [data[i:i + self.frame] for i in range(0, len(data), self.frame)]
        return bytes(4) + len(self.frames).to_bytes(2, "little")

    def feed(self, channel, data):
        self.log.append((channel, data))
        if self.stage == "idle":
            assert (channel, data) == (0, bytes.fromhex("24000000"))
            self.stage = "key"
        elif self.stage == "key":
            assert (channel, data) == (1, bytes.fromhex("0000000b0100"))
            self.stage = "app_random"
            return [bytes.fromhex("00000101")]
        elif self.stage == "app_random":
            assert channel == 1 and data[:2] == b"\1\0" and len(data) == 18
            self.app_random, self.device_random = data[2:], secrets.token_bytes(16)
            salt = self.app_random + self.device_random
            prk = mac(salt, self.token)
            one = mac(prk, b"mible-login-info\1")
            two = mac(prk, one + b"mible-login-info\2")
            self.key, self.app_key, self.iv, self.salt = one[:16], one[16:], two[:4], salt
            self.stage = "random_header"
            return [bytes.fromhex("00000100"), self.send_parcel(self.device_random)]
        elif self.stage in ("random_header", "proof_header"):
            assert (channel, data) == (1, bytes.fromhex("00000101"))
            self.stage = self.stage.replace("header", "ok")
            return [(i + 1).to_bytes(2, "little") + f for i, f in enumerate(self.frames)]
        elif self.stage == "random_ok":
            assert (channel, data) == (1, bytes.fromhex("00000100"))
            self.stage = "proof_header"
            return [self.send_parcel(mac(self.key, self.device_random + self.app_random))]
        elif self.stage == "proof_ok":
            assert (channel, data) == (1, bytes.fromhex("00000100"))
            self.stage = "info"
        elif self.stage == "info":
            assert (channel, data) == (1, bytes.fromhex("0000000a0200"))
            self.stage = "app_proof"
            return [bytes.fromhex("00000101")]
        elif self.stage == "app_proof":
            assert channel == 1 and data[0] == (2 if self.parcel else 1) and data[1] == 0
            self.parcel += data[2:]
            if len(self.parcel) == 32:
                good = self.parcel == mac(self.app_key, self.salt) and not self.reject
                self.stage = "done"
                return [bytes.fromhex("00000100"), bytes.fromhex("21000000" if good else "23000000")]
        else:
            raise AssertionError(f"unerwartet in {self.stage}: {data.hex()}")
        return []

    def encrypt(self, count, plain):
        c = count.to_bytes(2, "little")
        return c + AESCCM(self.key, tag_length=4).encrypt(self.iv + bytes(4) + c + bytes(2), plain, None)


def point(key):
    return key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)[1:]


class NewScale(Scale):
    """Die Seite der Waage beim Koppeln, nach der Beschreibung für Xiaomi-Roller (nicht an echten Geräten geprüft)."""

    def __init__(self, refuse=None, device_id=b"blt.3.testtesttest00", remote=None):
        super().__init__(b"")
        self.refuse, self.device_id, self.remote, self.expect = refuse, device_id, remote, []
        self.key_pair = ec.generate_private_key(ec.SECP256R1())

    def feed(self, channel, data):
        self.log.append((channel, data))
        h = bytes.fromhex
        if self.stage == "idle":
            assert (channel, data) == (0, h("a2000000"))
            self.stage = "info_header"
            return [self.send_parcel(b"\1\0\0\0" + self.device_id)]
        if self.stage in ("info_header", "key_header"):
            assert (channel, data) == (1, h("00000101"))
            self.stage = self.stage.replace("header", "ok")
            return [(i + 1).to_bytes(2, "little") + f for i, f in enumerate(self.frames)]
        if self.stage == "info_ok":
            assert (channel, data) == (1, h("00000100"))
            self.stage = "set_key"
        elif self.stage == "set_key":
            assert (channel, data) == (0, h("15000000"))
            self.stage = "public"
            if self.refuse == "key":
                return [h("e1000000")]
        elif self.stage == "public":
            assert (channel, data) == (1, h("000000030400"))
            self.stage, self.want = "public_data", 4
            return [h("00000101")]
        elif self.stage in ("public_data", "id_data"):
            assert channel == 1 and data[1] == 0 and data[0] == len(self.expect) + 1
            self.expect.append(data[2:])
            if len(self.expect) < self.want:
                return []
            got, self.expect = b"".join(self.expect), []
            if self.stage == "public_data":
                peer = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), b"\4" + got)
                secret = self.key_pair.exchange(ec.ECDH(), peer)
                keys = HKDF(SHA256(), 64, None, b"mible-setup-info").derive(secret)
                self.token, self.id_key = keys[:12], keys[28:44]
                self.stage = "key_header"
                return [h("00000100"), self.send_parcel(self.remote or point(self.key_pair))]
            plain = AESCCM(self.id_key, tag_length=4).decrypt(bytes(range(0x10, 0x1c)), got, b"devID")
            assert plain == self.device_id
            self.stage = "pair"
            return [h("00000100")]
        elif self.stage == "key_ok":
            assert (channel, data) == (1, h("00000100"))
            self.stage = "id"
        elif self.stage == "id":
            assert channel == 1 and data[:4] == bytes(4) and len(data) == 6
            self.stage, self.want = "id_data", int.from_bytes(data[4:], "little")
            return [h("00000101")]
        elif self.stage == "pair":
            assert (channel, data) == (0, h("13000000"))
            self.stage = "paired"
            return [h("12000000" if self.refuse == "end" else "11000000")]
        else:
            raise AssertionError(f"unerwartet in {self.stage}: {data.hex()}")
        return []


class Host:
    def __init__(self, exe):
        self.p = subprocess.Popen([exe], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def ask(self, line):
        self.p.stdin.write(line + "\n")
        self.p.stdin.flush()
        return self.p.stdout.readline().split()

    def step(self, line):
        state, *out = self.ask(line)
        return int(state), [(int(o[0]), bytes.fromhex(o[2:])) for o in out]

    def login(self, token, scale, change=lambda n, m: [m]):
        return self.run(f"start {token.hex()} {secrets.token_hex(16)}", scale, change)

    def pair(self, scale, change=lambda n, m: [m]):
        key = ec.generate_private_key(ec.SECP256R1())
        return self.run(f"pair {point(key).hex()} {key.private_numbers().private_value:064x}", scale, change)

    def token(self):
        token, ready, code = self.ask("t -")
        return bytes.fromhex(token), ready == "1", int(code, 16)

    def run(self, line, scale, change):
        state, out = self.step(line)
        todo, n = list(out), 0
        while todo and state == RUNNING:
            for answer in scale.feed(*todo.pop(0)):
                for msg in change(n, answer):
                    state, out = self.step("m " + (msg.hex() or "-"))
                    todo += out
                n += 1
        return state


async def reference_login(token, scale):
    """Meldet die Erweiterung selbst an der nachgestellten Waage an."""
    class Client:
        async def start_notify(self, uuid, handler):
            self.handler = handler

        async def write_gatt_char(self, uuid, data, response):
            assert response is False
            for answer in scale.feed(0 if uuid == auth.UPNP_UUID else 1, bytes(data)):
                self.handler(None, bytearray(answer))

    return await auth.XiaomiMiServiceLogin(Client(), token.hex()).async_login()


def frame(tenths, state=8):
    f = bytes([0x55, 0xAA, 1, state, 3]) + tenths.to_bytes(2, "little") + b"\0"
    return f + bytes([sum(f) & 255, 0xFE])


def expected(plain):
    w = protocol.decode_weight_frame(plain)
    return ["-"] if w is None else [f"{w.weight_grams:.1f}", str(int(w.is_stable))]


def order(log):
    """Reihenfolge der Nachrichten ohne die zufälligen Inhalte."""
    return [(c, d[:2] if len(d) > 6 else d) for c, d in log]


tmp = pathlib.Path(tempfile.mkdtemp())
(tmp / "esphome/core").mkdir(parents=True)
(tmp / "esphome/core/helpers.h").write_text(
    "#pragma once\n#include <cstdint>\n#include <cstddef>\nnamespace esphome {\n"
    "inline void put_be16(uint8_t *p, uint16_t v) { p[0] = v >> 8; p[1] = v & 255; }\n}\n")
subprocess.run(["g++", "-std=gnu++20", "-Wall", "-Wextra", "-fsanitize=address,undefined", "-g",
                f"-I{tmp}", f"-I{SITE}", HERE / "host.cpp", HERE / "../components/hoto_scale/protocol.cpp",
                SITE / "esphome/components/ble_device_base/ble_aes_ccm.cpp", "-lcrypto", "-o", tmp / "host"], check=True)
host = Host(tmp / "host")
rnd = random.Random(1)

for _ in range(50):
    token = secrets.token_bytes(12)
    scale = Scale(token)
    session = asyncio.run(reference_login(token, scale))
    assert (session.device_key, session.device_iv) == (scale.key, scale.iv)
    theirs = order(scale.log)

    scale = Scale(token)
    assert host.login(token, scale) == DONE and scale.stage == "done"
    assert theirs == order(scale.log), "andere Reihenfolge als die Erweiterung"
    ref = auth.XiaomiSession(scale.key, scale.app_key, scale.iv, b"")
    for count in (0, 1, 255, 256, 65535):
        plain = frame(rnd.randrange(0, 30001), rnd.choice((7, 8)))
        packet = scale.encrypt(count, plain)
        assert ref.decrypt_device_message(packet) == plain
        assert host.ask("d " + packet.hex()) == expected(plain) != ["-"]
        bad = bytearray(packet)
        bad[rnd.randrange(len(bad))] ^= 1 << rnd.randrange(8)
        assert host.ask("d " + bad.hex()) == ["-"]
    assert host.ask("d " + scale.encrypt(3, b"kurz").hex()) == ["-"]
print("Anmeldung und Entschlüsselung wie die Erweiterung: ok")

assert host.ask("w " + frame(2200).hex()) == ["220.0", "1"]
for tenths in (*range(0, 65536, 7), 30000, 30001):
    assert host.ask("w " + frame(tenths).hex()) == expected(frame(tenths)), tenths
for _ in range(5000):
    f = bytearray(frame(rnd.randrange(30001), rnd.choice((7, 8))))
    f[rnd.randrange(10)] = rnd.randrange(256)
    f = f[:rnd.choice((10, 10, 10, 9))]
    assert host.ask("w " + f.hex()) == expected(bytes(f)), f.hex()
print("Messwerte wie die Erweiterung: ok")

token = secrets.token_bytes(12)
assert host.login(secrets.token_bytes(12), Scale(token)) == WRONG_TOKEN
assert host.ask("d " + "00" * 16) == ["-"], "ohne Anmeldung kein Messwert"
assert host.login(token, Scale(token, reject=True)) == REJECTED
assert host.login(token, Scale(token, frame=8)) == DONE, "kleinere Teilstücke"
noise = bytes.fromhex("0102030405")
assert host.login(token, Scale(token), lambda n, m: [noise, m] if n < 2 else [m]) == DONE, "fremde Nachricht vorab"
assert host.login(token, Scale(token), lambda n, m: [m] if n != 3 else [b"\5\0" + m[2:]]) == BROKEN
assert host.login(token, Scale(token), lambda n, m: [] if n == 2 else [m]) == RUNNING, "wartet, bis die Zeit abläuft"
assert host.login(token, Scale(token)) == DONE, "nach Abbruch neu anmelden"
for _ in range(3000):  # beliebiger Müll darf nichts zum Absturz bringen
    start = host.step(f"start {token.hex()} {secrets.token_hex(16)}")
    for _ in range(rnd.randrange(12)):
        host.step("m " + (rnd.choice((rnd.randbytes(rnd.randrange(24)), bytes.fromhex("00000101"),
                                      bytes.fromhex("00000100"), bytes(4) + b"\2\0")).hex() or "-"))
assert host.login(token, Scale(token)) == DONE

for size in (20, 1, 13, 14, 15, 16, 17, 31, 32, 33, 60):
    for _ in range(5):
        scale = NewScale(device_id=secrets.token_bytes(size))
        assert host.pair(scale) == PAIRED and scale.stage == "paired"
        token, ready, _ = host.token()
        assert ready and token == scale.token
        # Mit dem neuen Token kommt auch die Erweiterung an die Waage
        assert host.login(token, Scale(token)) == DONE
        asyncio.run(reference_login(token, Scale(token)))
assert host.pair(NewScale(refuse="key")) == REJECTED and host.token()[1:] == (False, 0xE1)
assert host.pair(NewScale(refuse="end")) == REJECTED and host.token()[1:] == (True, 0x12)
assert host.pair(NewScale(remote=bytes(63) + b"\1")) == BROKEN, "Punkt liegt nicht auf der Kurve"
assert host.pair(NewScale(device_id=b"")) == BROKEN
assert host.pair(NewScale(), lambda n, m: [] if n == 5 else [m]) == RUNNING and not host.token()[1]
assert host.login(token, Scale(token)) == DONE
print("Koppeln an der nachgestellten Waage: ok")
host.p.stdin.close()
assert host.p.wait() == 0
print("Falsches Token, Ablehnung, Aussetzer und Müll: ok")
