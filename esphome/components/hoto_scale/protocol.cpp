#include "protocol.h"

#include <algorithm>
#include <cstring>

#include "esphome/components/ble_device_base/ble_aes_ccm.h"

namespace esphome::hoto_scale {

namespace {

const std::vector<uint8_t> CMD_LOGIN{0x24, 0x00, 0x00, 0x00};
const std::vector<uint8_t> CMD_SEND_KEY{0x00, 0x00, 0x00, 0x0b, 0x01, 0x00};
const std::vector<uint8_t> CMD_SEND_INFO{0x00, 0x00, 0x00, 0x0a, 0x02, 0x00};
const std::vector<uint8_t> READY{0x00, 0x00, 0x01, 0x01};
const std::vector<uint8_t> OK{0x00, 0x00, 0x01, 0x00};
const std::vector<uint8_t> LOGIN_OK{0x21, 0x00, 0x00, 0x00};
const std::vector<uint8_t> LOGIN_FAILED{0x23, 0x00, 0x00, 0x00};

constexpr size_t FRAME_SIZE = 18;
constexpr size_t MAX_PARCEL = 64;
constexpr size_t TAG_SIZE = 4;
constexpr size_t WEIGHT_SIZE = 10;
constexpr float MAX_GRAMS = 3000.0f;

bool is(const uint8_t *data, size_t len, const std::vector<uint8_t> &expected) {
  return len == expected.size() && std::equal(expected.begin(), expected.end(), data);
}

uint16_t le16(const uint8_t *data) { return data[0] | (data[1] << 8); }

}  // namespace

void Session::reset() {
  this->state_ = LoginState::IDLE;
  this->outgoing_.clear();
  this->parcel_.clear();
  this->parcel_frames_ = this->parcel_seen_ = 0;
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
  if (is(data, len, LOGIN_FAILED)) {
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
  if (this->step_ == Step::RANDOM) {
    this->on_device_random_();
  } else {
    this->on_device_proof_();
  }
}

void Session::on_device_random_() {
  if (this->parcel_.size() != 16) {
    this->state_ = LoginState::BROKEN;
    return;
  }
  std::copy(this->parcel_.begin(), this->parcel_.end(), this->salt_.begin() + 16);

  // HKDF-SHA256 mit 40 Byte Ergebnis: device_key, app_key, device_iv, app_iv (wird nicht gebraucht).
  static const char INFO[] = "mible-login-info";
  const Digest prk = hmac_sha256(this->salt_.data(), this->salt_.size(), this->token_.data(), this->token_.size());
  std::vector<uint8_t> block(INFO, INFO + sizeof(INFO) - 1);
  block.push_back(1);
  const Digest first = hmac_sha256(prk.data(), prk.size(), block.data(), block.size());
  block.back() = 2;
  block.insert(block.begin(), first.begin(), first.end());
  const Digest second = hmac_sha256(prk.data(), prk.size(), block.data(), block.size());
  std::copy_n(first.begin(), 16, this->device_key_.begin());
  std::copy_n(first.begin() + 16, 16, this->app_key_.begin());
  std::copy_n(second.begin(), 4, this->device_iv_.begin());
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
