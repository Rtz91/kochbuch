#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <functional>
#include <vector>

// Koppeln und Anmelden an einer HOTO-Waage (Xiaomi Mi Service) und Entschlüsselung der Messwerte.
// Ohne Bluetooth und ohne ESPHome, damit sich der Ablauf am Rechner testen lässt.
// Vorlage für Anmeldung und Messwerte: https://github.com/osnwt/ha-hoto-scale-integration (MIT, siehe LICENSE).
// Der Ablauf beim Koppeln folgt der Beschreibung für Xiaomi-Roller: https://github.com/macbury/m365

namespace esphome::hoto_scale {

using Token = std::array<uint8_t, 12>;
using Random = std::array<uint8_t, 16>;
using Digest = std::array<uint8_t, 32>;
using PublicKey = std::array<uint8_t, 64>;  ///< Punkt auf P-256, X und Y ohne das führende 04
/// Berechnet aus dem Schlüssel der Waage und dem eigenen das gemeinsame Geheimnis (ECDH, X-Koordinate).
using Agreement = std::function<bool(const PublicKey &remote, Digest &secret)>;

/// Kommt von der Plattform: auf dem ESP32 aus ESPHome, im Test aus OpenSSL.
Digest hmac_sha256(const uint8_t *key, size_t key_len, const uint8_t *data, size_t len);

enum class Channel : uint8_t { UPNP, AVDTP };

struct Packet {
  Channel channel;
  std::vector<uint8_t> data;
};

struct Weight {
  float grams;
  bool stable;
};

enum class LoginState : uint8_t {
  IDLE,
  RUNNING,
  DONE,
  WRONG_TOKEN,  ///< Die Waage rechnet mit einem anderen Token.
  REJECTED,     ///< Die Waage hat die Anmeldung abgelehnt.
  BROKEN,       ///< Unerwartete Antwort.
  PAIRED,       ///< Koppeln fertig, token() gilt.
};

class Session {
 public:
  /// Beginnt eine neue Anmeldung und vergisst die alte.
  void start(const Token &token, const Random &app_random);
  /// Koppelt die Waage neu. Der Token entsteht dabei auf beiden Seiten und geht nie über Funk.
  void start_pairing(const PublicKey &own_key, Agreement agreement);
  void reset();
  void on_message(const uint8_t *data, size_t len);

  LoginState state() const { return this->state_; }
  /// Erstes Byte der Absage, wenn die Waage abgelehnt hat.
  uint8_t error_code() const { return this->error_code_; }
  /// Beim Koppeln: Die Waage hat alles für den neuen Token, es fehlt nur noch ihre Bestätigung.
  bool token_ready() const { return this->token_ready_; }
  const Token &token() const { return this->token_; }
  /// Holt alles ab, was in dieser Reihenfolge an die Waage zu schreiben ist.
  std::vector<Packet> take_outgoing();

  /// Entschlüsselt eine Nachricht der Waage. Falsch, wenn es kein gültiger Messwert ist.
  bool decode(const uint8_t *packet, size_t len, Weight &weight) const;

 protected:
  enum class Step : uint8_t {
    // Anmelden
    KEY_READY,
    KEY_OK,
    RANDOM,
    PROOF,
    INFO_READY,
    INFO_OK,
    CONFIRM,
    // Koppeln
    DEVICE_INFO,
    PUBLIC_READY,
    PUBLIC_OK,
    REMOTE_KEY,
    ID_READY,
    ID_OK,
    PAIR_CONFIRM,
  };

  void send_(Channel channel, std::vector<uint8_t> data) { this->outgoing_.push_back({channel, std::move(data)}); }
  void send_parcel_(const uint8_t *data, size_t len);
  void on_parcel_message_(const uint8_t *data, size_t len);
  void on_device_random_();
  void on_device_proof_();
  void on_remote_key_();

  LoginState state_{LoginState::IDLE};
  Step step_{Step::KEY_READY};
  Token token_{};
  std::array<uint8_t, 32> salt_{};  // app_random, danach device_random
  std::array<uint8_t, 16> device_key_{};
  std::array<uint8_t, 16> app_key_{};
  std::array<uint8_t, 4> device_iv_{};
  PublicKey own_key_{};
  Agreement agreement_;
  std::vector<uint8_t> device_id_;  // beim Koppeln erst im Klartext, dann verschlüsselt
  bool token_ready_{false};
  uint8_t error_code_{0};
  std::vector<uint8_t> parcel_;
  uint16_t parcel_frames_{0};
  uint16_t parcel_seen_{0};
  std::vector<Packet> outgoing_;
};

/// Prüft und liest einen entschlüsselten Messwert: 55 aa 01 <07|08> 03 <0,1 g, LE16> 00 <Prüfsumme> fe
bool decode_weight(const uint8_t *frame, size_t len, Weight &weight);

}  // namespace esphome::hoto_scale
