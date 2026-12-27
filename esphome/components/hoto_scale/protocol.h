#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

// Anmeldung an einer HOTO-Waage (Xiaomi Mi Service) und Entschlüsselung der Messwerte.
// Ohne Bluetooth und ohne ESPHome, damit sich der Ablauf am Rechner testen lässt.
// Vorlage: https://github.com/osnwt/ha-hoto-scale-integration (MIT, siehe LICENSE).

namespace esphome::hoto_scale {

using Token = std::array<uint8_t, 12>;
using Random = std::array<uint8_t, 16>;
using Digest = std::array<uint8_t, 32>;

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
};

class Session {
 public:
  /// Beginnt eine neue Anmeldung und vergisst die alte.
  void start(const Token &token, const Random &app_random);
  void reset();
  void on_message(const uint8_t *data, size_t len);

  LoginState state() const { return this->state_; }
  /// Holt alles ab, was in dieser Reihenfolge an die Waage zu schreiben ist.
  std::vector<Packet> take_outgoing();

  /// Entschlüsselt eine Nachricht der Waage. Falsch, wenn es kein gültiger Messwert ist.
  bool decode(const uint8_t *packet, size_t len, Weight &weight) const;

 protected:
  enum class Step : uint8_t { KEY_READY, KEY_OK, RANDOM, PROOF, INFO_READY, INFO_OK, CONFIRM };

  void send_(Channel channel, std::vector<uint8_t> data) { this->outgoing_.push_back({channel, std::move(data)}); }
  void send_parcel_(const uint8_t *data, size_t len);
  void on_parcel_message_(const uint8_t *data, size_t len);
  void on_device_random_();
  void on_device_proof_();

  LoginState state_{LoginState::IDLE};
  Step step_{Step::KEY_READY};
  Token token_{};
  std::array<uint8_t, 32> salt_{};  // app_random, danach device_random
  std::array<uint8_t, 16> device_key_{};
  std::array<uint8_t, 16> app_key_{};
  std::array<uint8_t, 4> device_iv_{};
  std::vector<uint8_t> parcel_;
  uint16_t parcel_frames_{0};
  uint16_t parcel_seen_{0};
  std::vector<Packet> outgoing_;
};

/// Prüft und liest einen entschlüsselten Messwert: 55 aa 01 <07|08> 03 <0,1 g, LE16> 00 <Prüfsumme> fe
bool decode_weight(const uint8_t *frame, size_t len, Weight &weight);

}  // namespace esphome::hoto_scale
