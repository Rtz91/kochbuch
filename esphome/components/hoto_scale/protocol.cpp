#include "protocol.h"

#include <algorithm>
#include <string>

#include "esphome/components/ble_device_base/ble_aes_ccm.h"

namespace esphome::hoto_scale {

namespace {

const std::vector<uint8_t> CMD_LOGIN{0x24, 0x00, 0x00, 0x00};
const std::vector<uint8_t> CMD_SEND_KEY{0x00, 0x00, 0x00, 0x0b, 0x01, 0x00};
const std::vector<uint8_t> CMD_SEND_INFO{0x00, 0x00, 0x00, 0x0a, 0x02, 0x00};
const std::vector<uint8_t> READY{0x00, 0x00, 0x01, 0x01};
const std::vector<uint8_t> OK{0x00, 0x00, 0x01, 0x00};
const std::vector<uint8_t> LOGIN_OK{0x21, 0x00, 0x00, 0x00};
const std::vector<uint8_t> CMD_GET_INFO{0xa2, 0x00, 0x00, 0x00};
const std::vector<uint8_t> CMD_SET_KEY{0x15, 0x00, 0x00, 0x00};
const std::vector<uint8_t> CMD_SEND_PUBLIC{0x00, 0x00, 0x00, 0x03, 0x04, 0x00};
const std::vector<uint8_t> CMD_PAIR{0x13, 0x00, 0x00, 0x00};
const std::vector<uint8_t> PAIR_OK{0x11, 0x00, 0x00, 0x00};

constexpr uint8_t PAIR_FAILED = 0x12;
constexpr uint8_t LOGIN_FAILED = 0x23;
constexpr uint8_t FIRST_ERROR = 0xe0;  // ab hier nur Absagen, die genaue Bedeutung ist nicht belegt

constexpr size_t FRAME_SIZE = 18;
constexpr size_t MAX_PARCEL = 64;
constexpr size_t TAG_SIZE = 4;
constexpr size_t DEVICE_ID_OFFSET = 4;
constexpr size_t WEIGHT_SIZE = 10;
constexpr float MAX_GRAMS = 3000.0f;

bool is(const uint8_t *data, size_t len, const std::vector<uint8_t> &expected) {
  return len == expected.size() && std::equal(expected.begin(), expected.end(), data);
}

uint16_t le16(const uint8_t *data) { return data[0] | (data[1] << 8); }

/// Absagen sind vier Byte lang, nur das erste ist belegt.
bool is_refusal(const uint8_t *data, size_t len) {
  return len == 4 && data[1] == 0 && data[2] == 0 && data[3] == 0 &&
         (data[0] == LOGIN_FAILED || data[0] == PAIR_FAILED || data[0] >= FIRST_ERROR);
}

/// HKDF-SHA256 (RFC 5869), zwei Blöcke reichen für alles hier.
std::array<uint8_t, 64> hkdf(const uint8_t *key, size_t key_len, const uint8_t *salt, size_t salt_len,
                             const std::string &info) {
  const Digest prk = hmac_sha256(salt, salt_len, key, key_len);
  std::vector<uint8_t> block(info.begin(), info.end());
  block.push_back(1);
  const Digest first = hmac_sha256(prk.data(), prk.size(), block.data(), block.size());
  block.back() = 2;
  block.insert(block.begin(), first.begin(), first.end());
  const Digest second = hmac_sha256(prk.data(), prk.size(), block.data(), block.size());
  std::array<uint8_t, 64> out;
  std::copy(first.begin(), first.end(), out.begin());
  std::copy(second.begin(), second.end(), out.begin() + first.size());
  return out;
}

/// AES-128-CCM (RFC 3610) mit 12 Byte Nonce und 4 Byte Prüfwert. ESPHome bringt nur das Entschlüsseln mit.
std::vector<uint8_t> ccm_encrypt(const uint8_t *key, const uint8_t *nonce, const std::string &aad,
                                 const std::vector<uint8_t> &plain) {
  using Block = std::array<uint8_t, 16>;
  const auto encrypt = [key](Block &block) {
    Block out;
    ble_device_base::aes128_encrypt_block(key, block.data(), out.data());
    block = out;
  };
  const auto start = [nonce](uint8_t flags, uint8_t last) {
    Block block{};
    block[0] = flags;
    std::copy_n(nonce, 12, block.begin() + 1);
    block[15] = last;
    return block;
  };
  // Prüfwert über Länge, Zusatzdaten (mit Längenangabe) und Klartext
  Block mac = start(0x40 | ((TAG_SIZE - 2) / 2) << 3 | 2, plain.size());
  encrypt(mac);
  std::vector<uint8_t> text{0, static_cast<uint8_t>(aad.size())};
  text.insert(text.end(), aad.begin(), aad.end());
  text.resize((text.size() + 15) / 16 * 16);
  text.insert(text.end(), plain.begin(), plain.end());
  text.resize((text.size() + 15) / 16 * 16);
  for (size_t i = 0; i < text.size(); i++) {
    mac[i % 16] ^= text[i];
    if (i % 16 == 15)
      encrypt(mac);
  }
  std::vector<uint8_t> out(plain);
  Block stream{};
  for (size_t i = 0; i < out.size(); i++) {
    if (i % 16 == 0) {
      stream = start(2, i / 16 + 1);
      encrypt(stream);
    }
    out[i] ^= stream[i % 16];
  }
  stream = start(2, 0);
  encrypt(stream);
  for (size_t i = 0; i < TAG_SIZE; i++)
    out.push_back(mac[i] ^ stream[i]);
  return out;
}

}  // namespace

void Session::reset() {
  this->state_ = LoginState::IDLE;
  this->outgoing_.clear();
  this->parcel_.clear();
  this->parcel_frames_ = this->parcel_seen_ = 0;
  this->agreement_ = nullptr;
  this->token_ready_ = false;
  this->error_code_ = 0;
}

void Session::start(const Token &token, const Random &app_random) {
  this->reset();
  this->token_ = token;
  std::copy(app_random.begin(), app_random.end(), this->salt_.begin());
  this->state_ = LoginState::RUNNING;
  this->step_ = Step::KEY_READY;
  this->send_(Channel::UPNP, CMD_LOGIN);
  this->send_(Channel::AVDTP, CMD_SEND_KEY);
}

void Session::start_pairing(const PublicKey &own_key, Agreement agreement) {
  this->reset();
  this->own_key_ = own_key;
  this->agreement_ = std::move(agreement);
  this->state_ = LoginState::RUNNING;
  this->step_ = Step::DEVICE_INFO;
  this->send_(Channel::UPNP, CMD_GET_INFO);
}

std::vector<Packet> Session::take_outgoing() {
  std::vector<Packet> out;
  out.swap(this->outgoing_);
  return out;
}

void Session::send_parcel_(const uint8_t *data, size_t len) {
  uint8_t frame = 1;
  for (size_t pos = 0; pos < len; pos += FRAME_SIZE, frame++) {
    std::vector<uint8_t> packet{frame, 0};
    packet.insert(packet.end(), data + pos, data + std::min(pos + FRAME_SIZE, len));
    this->send_(Channel::AVDTP, std::move(packet));
  }
}

void Session::on_message(const uint8_t *data, size_t len) {
  if (this->state_ != LoginState::RUNNING)
    return;
  if (is_refusal(data, len)) {
    this->error_code_ = data[0];
    this->state_ = LoginState::REJECTED;
    return;
  }
  switch (this->step_) {
    case Step::KEY_READY:
      if (is(data, len, READY)) {
        this->send_parcel_(this->salt_.data(), 16);
        this->step_ = Step::KEY_OK;
      }
      break;
    case Step::KEY_OK:
      if (is(data, len, OK))
        this->step_ = Step::RANDOM;
      break;
    case Step::RANDOM:
    case Step::PROOF:
    case Step::DEVICE_INFO:
    case Step::REMOTE_KEY:
      this->on_parcel_message_(data, len);
      break;
    case Step::INFO_READY:
      if (is(data, len, READY)) {
        const Digest info = hmac_sha256(this->app_key_.data(), this->app_key_.size(), this->salt_.data(), 32);
        this->send_parcel_(info.data(), info.size());
        this->step_ = Step::INFO_OK;
      }
      break;
    case Step::INFO_OK:
      if (is(data, len, OK))
        this->step_ = Step::CONFIRM;
      break;
    case Step::CONFIRM:
      this->state_ = is(data, len, LOGIN_OK) ? LoginState::DONE : LoginState::BROKEN;
      break;
    case Step::PUBLIC_READY:
      if (is(data, len, READY)) {
        this->send_parcel_(this->own_key_.data(), this->own_key_.size());
        this->step_ = Step::PUBLIC_OK;
      }
      break;
    case Step::PUBLIC_OK:
      if (is(data, len, OK))
        this->step_ = Step::REMOTE_KEY;
      break;
    case Step::ID_READY:
      if (is(data, len, READY)) {
        this->send_parcel_(this->device_id_.data(), this->device_id_.size());
        this->step_ = Step::ID_OK;
      }
      break;
    case Step::ID_OK:
      if (is(data, len, OK)) {
        this->token_ready_ = true;
        this->send_(Channel::UPNP, CMD_PAIR);
        this->step_ = Step::PAIR_CONFIRM;
      }
      break;
    case Step::PAIR_CONFIRM:
      if (is(data, len, PAIR_OK))
        this->state_ = LoginState::PAIRED;
      break;
  }
}

void Session::on_parcel_message_(const uint8_t *data, size_t len) {
  if (len >= 6 && data[0] == 0 && data[1] == 0) {
    this->parcel_frames_ = le16(data + 4);
    this->parcel_seen_ = 0;
    this->parcel_.clear();
    this->send_(Channel::AVDTP, READY);
    return;
  }
  if (this->parcel_frames_ == 0 || len < 2)
    return;
  if (le16(data) != this->parcel_seen_ + 1 || this->parcel_.size() + len - 2 > MAX_PARCEL) {
    this->state_ = LoginState::BROKEN;
    return;
  }
  this->parcel_seen_++;
  this->parcel_.insert(this->parcel_.end(), data + 2, data + len);
  if (this->parcel_seen_ != this->parcel_frames_)
    return;
  this->parcel_frames_ = 0;
  this->send_(Channel::AVDTP, OK);
  switch (this->step_) {
    case Step::RANDOM:
      this->on_device_random_();
      break;
    case Step::PROOF:
      this->on_device_proof_();
      break;
    case Step::DEVICE_INFO:
      if (this->parcel_.size() <= DEVICE_ID_OFFSET) {
        this->state_ = LoginState::BROKEN;
        break;
      }
      this->device_id_.assign(this->parcel_.begin() + DEVICE_ID_OFFSET, this->parcel_.end());
      this->send_(Channel::UPNP, CMD_SET_KEY);
      this->send_(Channel::AVDTP, CMD_SEND_PUBLIC);
      this->step_ = Step::PUBLIC_READY;
      break;
    default:
      this->on_remote_key_();
      break;
  }
}

void Session::on_remote_key_() {
  PublicKey remote;
  Digest secret;
  if (this->parcel_.size() != remote.size()) {
    this->state_ = LoginState::BROKEN;
    return;
  }
  std::copy(this->parcel_.begin(), this->parcel_.end(), remote.begin());
  if (!this->agreement_(remote, secret)) {
    this->state_ = LoginState::BROKEN;
    return;
  }
  // 12 Byte Token, 16 Byte bindkey (wird nicht gebraucht), 16 Byte Schlüssel für die Gerätekennung
  const Digest no_salt{};
  const auto material = hkdf(secret.data(), secret.size(), no_salt.data(), no_salt.size(), "mible-setup-info");
  std::copy_n(material.begin(), this->token_.size(), this->token_.begin());
  std::array<uint8_t, 12> nonce;
  for (size_t i = 0; i < nonce.size(); i++)
    nonce[i] = 0x10 + i;
  this->device_id_ = ccm_encrypt(material.data() + 28, nonce.data(), "devID", this->device_id_);
  const uint8_t frames = (this->device_id_.size() + FRAME_SIZE - 1) / FRAME_SIZE;
  this->send_(Channel::AVDTP, {0x00, 0x00, 0x00, 0x00, frames, 0x00});
  this->step_ = Step::ID_READY;
}

void Session::on_device_random_() {
  if (this->parcel_.size() != 16) {
    this->state_ = LoginState::BROKEN;
    return;
  }
  std::copy(this->parcel_.begin(), this->parcel_.end(), this->salt_.begin() + 16);

  // device_key, app_key, device_iv, app_iv (wird nicht gebraucht)
  const auto material =
      hkdf(this->token_.data(), this->token_.size(), this->salt_.data(), this->salt_.size(), "mible-login-info");
  std::copy_n(material.begin(), 16, this->device_key_.begin());
  std::copy_n(material.begin() + 16, 16, this->app_key_.begin());
  std::copy_n(material.begin() + 32, 4, this->device_iv_.begin());
  this->step_ = Step::PROOF;
}

void Session::on_device_proof_() {
  std::array<uint8_t, 32> swapped;
  std::copy_n(this->salt_.begin() + 16, 16, swapped.begin());
  std::copy_n(this->salt_.begin(), 16, swapped.begin() + 16);
  const Digest expected = hmac_sha256(this->device_key_.data(), this->device_key_.size(), swapped.data(), 32);
  if (this->parcel_.size() != expected.size() || !std::equal(expected.begin(), expected.end(), this->parcel_.begin())) {
    this->state_ = LoginState::WRONG_TOKEN;
    return;
  }
  this->send_(Channel::AVDTP, CMD_SEND_INFO);
  this->step_ = Step::INFO_READY;
}

bool Session::decode(const uint8_t *packet, size_t len, Weight &weight) const {
  // Zähler (LE16), Geheimtext, Prüfwert
  if (this->state_ != LoginState::DONE || len != 2 + WEIGHT_SIZE + TAG_SIZE)
    return false;
  uint8_t nonce[12] = {};
  std::copy(this->device_iv_.begin(), this->device_iv_.end(), nonce);
  nonce[8] = packet[0];
  nonce[9] = packet[1];
  uint8_t plain[WEIGHT_SIZE];
  if (!ble_device_base::aes_ccm_auth_decrypt(this->device_key_.data(), nonce, sizeof(nonce), nullptr, 0, packet + 2,
                                             WEIGHT_SIZE, plain, packet + 2 + WEIGHT_SIZE, TAG_SIZE))
    return false;
  return decode_weight(plain, sizeof(plain), weight);
}

bool decode_weight(const uint8_t *frame, size_t len, Weight &weight) {
  if (len != WEIGHT_SIZE || frame[0] != 0x55 || frame[1] != 0xaa || frame[2] != 0x01 || frame[9] != 0xfe)
    return false;
  if ((frame[3] != 0x07 && frame[3] != 0x08) || frame[4] != 0x03)
    return false;
  uint8_t sum = 0;
  for (size_t i = 0; i < 8; i++)
    sum += frame[i];
  if (sum != frame[8])
    return false;
  const float grams = le16(frame + 5) / 10.0f;
  if (grams > MAX_GRAMS)
    return false;
  weight = {grams, frame[3] == 0x08};
  return true;
}

}  // namespace esphome::hoto_scale
