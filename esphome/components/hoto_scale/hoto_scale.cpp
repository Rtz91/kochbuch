#include "hoto_scale.h"

#ifdef USE_ESP32

#include <algorithm>
#include <cmath>

#include "esphome/components/hmac_sha256/hmac_sha256.h"
#include "esphome/core/helpers.h"
#include "esphome/core/log.h"

namespace esphome::hoto_scale {

static const char *const TAG = "hoto_scale";

static constexpr uint16_t UPNP_UUID = 0x0010;
static constexpr uint16_t AVDTP_UUID = 0x0019;
static constexpr uint16_t SERVICE_CHANGED_UUID = 0x2A05;

static constexpr uint32_t ANSWER_TIMEOUT = 5000;
static constexpr uint32_t SUBSCRIBE_TIMEOUT = 1000;
static constexpr uint32_t RETRY_AFTER_FAILURE = 30000;
static constexpr uint32_t RETRY_AFTER_DISCONNECT = 5000;

Digest hmac_sha256(const uint8_t *key, size_t key_len, const uint8_t *data, size_t len) {
  esphome::hmac_sha256::HmacSHA256 hmac;
  Digest digest;
  hmac.init(key, key_len);
  hmac.add(data, len);
  hmac.calculate();
  hmac.get_bytes(digest.data());
  return digest;
}

void HotoScale::setup() { this->show_disconnected_(); }

void HotoScale::dump_config() {
  ESP_LOGCONFIG(TAG, "HOTO-Waage:");
  LOG_SENSOR("  ", "Gewicht", this->weight_sensor_);
  LOG_BINARY_SENSOR("  ", "Ruhig", this->stable_sensor_);
  LOG_BINARY_SENSOR("  ", "Verbunden", this->connected_sensor_);
  LOG_TEXT_SENSOR("  ", "Status", this->status_sensor_);
}

void HotoScale::gattc_event_handler(esp_gattc_cb_event_t event, esp_gatt_if_t gattc_if,
                                    esp_ble_gattc_cb_param_t *param) {
  switch (event) {
    case ESP_GATTC_SEARCH_CMPL_EVT:
      this->active_ = true;
      this->failed_ = false;
      this->show_status_("Meldet sich an");
      this->find_characteristics_();
      break;
    case ESP_GATTC_WRITE_DESCR_EVT:
      // Erst wenn die Waage das Abo bestätigt hat, geht es mit dem nächsten weiter.
      if (this->active_ && !this->to_subscribe_.empty()) {
        this->to_subscribe_.pop_front();
        this->subscribe_next_();
      }
      break;
    case ESP_GATTC_WRITE_CHAR_EVT:
      this->writing_ = false;
      if (param->write.status != ESP_GATT_OK)
        ESP_LOGW(TAG, "Schreiben fehlgeschlagen, Status %d", param->write.status);
      this->write_next_();
      break;
    case ESP_GATTC_NOTIFY_EVT: {
      const auto &notify = param->notify;
      if (notify.handle == this->upnp_handle_ || notify.handle == this->avdtp_handle_) {
        this->on_login_message_(notify.value, notify.value_len);
        break;
      }
      Weight weight;
      if (!this->session_.decode(notify.value, notify.value_len, weight))
        break;
      if (this->weight_sensor_ != nullptr && weight.grams != this->last_grams_)
        this->weight_sensor_->publish_state(weight.grams);
      this->last_grams_ = weight.grams;
      if (this->stable_sensor_ != nullptr)
        this->stable_sensor_->publish_state(weight.stable);
      break;
    }
    case ESP_GATTC_DISCONNECT_EVT:
    case ESP_GATTC_CLOSE_EVT:
      this->end_connection_();
      break;
    default:
      break;
  }
}

void HotoScale::find_characteristics_() {
  this->upnp_handle_ = this->avdtp_handle_ = 0;
  this->data_handles_.clear();
  const auto gattc_if = this->parent_->get_gattc_if();
  const auto conn_id = this->parent_->get_conn_id();
  for (uint16_t offset = 0;; offset++) {
    esp_gattc_char_elem_t found;
    uint16_t count = 1;
    if (esp_ble_gattc_get_all_char(gattc_if, conn_id, 0x0001, 0xFFFF, &found, &count, offset) != ESP_GATT_OK ||
        count == 0)
      break;
    const uint16_t uuid = found.uuid.len == ESP_UUID_LEN_16 ? found.uuid.uuid.uuid16 : 0;
    if (uuid == UPNP_UUID) {
      this->upnp_handle_ = found.char_handle;
    } else if (uuid == AVDTP_UUID) {
      this->avdtp_handle_ = found.char_handle;
    } else if (uuid != SERVICE_CHANGED_UUID &&
               (found.properties & (ESP_GATT_CHAR_PROP_BIT_NOTIFY | ESP_GATT_CHAR_PROP_BIT_INDICATE))) {
      this->data_handles_.push_back(found.char_handle);
    }
  }
  if (this->upnp_handle_ == 0 || this->avdtp_handle_ == 0) {
    this->fail_("Keine passende Waage unter dieser Adresse");
    return;
  }
  this->to_subscribe_ = {this->upnp_handle_, this->avdtp_handle_};
  this->subscribe_next_();
}

void HotoScale::subscribe_next_() {
  this->cancel_timeout("subscribe");
  if (this->to_subscribe_.empty()) {
    this->subscribed_all_();
    return;
  }
  this->set_timeout("subscribe", SUBSCRIBE_TIMEOUT, [this]() {
    ESP_LOGW(TAG, "Keine Bestätigung für das Abo 0x%x", this->to_subscribe_.front());
    this->to_subscribe_.pop_front();
    this->subscribe_next_();
  });
  const auto err = this->parent_->register_for_notify(this->to_subscribe_.front());
  if (err != ESP_OK)
    ESP_LOGW(TAG, "Abo 0x%x nicht möglich, Fehler %d", this->to_subscribe_.front(), err);
}

void HotoScale::subscribed_all_() {
  if (this->session_.state() == LoginState::DONE) {
    // Ab hier braucht niemand mehr die Liste der Merkmale, ESPHome darf den Speicher freigeben.
    this->node_state = esp32_ble_tracker::ClientState::ESTABLISHED;
    return;
  }
  Random app_random;
  if (!random_bytes(app_random.data(), app_random.size())) {
    this->fail_("Anmeldung fehlgeschlagen");
    return;
  }
  this->session_.start(this->token_, app_random);
  this->set_timeout("answer", ANSWER_TIMEOUT, [this]() { this->fail_("Waage antwortet nicht"); });
  this->queue_outgoing_();
}

void HotoScale::on_login_message_(const uint8_t *data, size_t len) {
  if (this->session_.state() != LoginState::RUNNING)
    return;
  this->session_.on_message(data, len);
  this->queue_outgoing_();
  switch (this->session_.state()) {
    case LoginState::RUNNING:
      this->set_timeout("answer", ANSWER_TIMEOUT, [this]() { this->fail_("Waage antwortet nicht"); });
      break;
    case LoginState::DONE:
      this->cancel_timeout("answer");
      ESP_LOGI(TAG, "Angemeldet");
      this->show_status_("Bereit");
      if (this->connected_sensor_ != nullptr)
        this->connected_sensor_->publish_state(true);
      if (this->data_handles_.empty())
        ESP_LOGW(TAG, "Die Waage bietet keine Messwerte an");
      this->to_subscribe_.assign(this->data_handles_.begin(), this->data_handles_.end());
      this->subscribe_next_();
      break;
    case LoginState::WRONG_TOKEN:
      this->fail_("Token passt nicht");
      break;
    case LoginState::REJECTED:
      this->fail_("Waage lehnt die Anmeldung ab");
      break;
    default:
      this->fail_("Anmeldung fehlgeschlagen");
      break;
  }
}

void HotoScale::queue_outgoing_() {
  for (auto &packet : this->session_.take_outgoing())
    this->to_write_.push_back(std::move(packet));
  this->write_next_();
}

void HotoScale::write_next_() {
  if (this->writing_ || this->to_write_.empty())
    return;
  Packet packet = std::move(this->to_write_.front());
  this->to_write_.pop_front();
  const uint16_t handle = packet.channel == Channel::UPNP ? this->upnp_handle_ : this->avdtp_handle_;
  const auto err = esp_ble_gattc_write_char(this->parent_->get_gattc_if(), this->parent_->get_conn_id(), handle,
                                            packet.data.size(), packet.data.data(), ESP_GATT_WRITE_TYPE_NO_RSP,
                                            ESP_GATT_AUTH_REQ_NONE);
  if (err != ESP_OK) {
    // Ohne diese Nachricht kommt keine Antwort, die Wartezeit beendet dann den Versuch.
    ESP_LOGW(TAG, "Schreiben nicht möglich, Fehler %d", err);
    return;
  }
  this->writing_ = true;
}

void HotoScale::fail_(const char *status) {
  ESP_LOGW(TAG, "%s", status);
  this->failed_ = true;
  this->end_connection_();
  this->show_status_(status);
  this->pause_(RETRY_AFTER_FAILURE);
}

void HotoScale::end_connection_() {
  if (!this->active_)
    return;
  this->active_ = false;
  this->cancel_timeout("subscribe");
  this->cancel_timeout("answer");
  this->session_.reset();
  this->to_subscribe_.clear();
  this->to_write_.clear();
  this->writing_ = false;
  this->show_disconnected_();
  if (!this->failed_)
    this->pause_(RETRY_AFTER_DISCONNECT);
}

/// Trennt, falls nötig, und sucht die Waage erst nach der Pause wieder.
void HotoScale::pause_(uint32_t ms) {
  this->parent_->set_enabled(false);
  this->set_timeout("pause", ms, [this]() { this->parent_->set_enabled(true); });
}

void HotoScale::show_status_(const char *status) {
  if (this->status_sensor_ != nullptr)
    this->status_sensor_->publish_state(status);
}

/// Ohne Verbindung ist das Gewicht unbekannt, sonst stünde der letzte Wert weiter da.
void HotoScale::show_disconnected_() {
  this->last_grams_ = -1.0f;
  if (this->weight_sensor_ != nullptr)
    this->weight_sensor_->publish_state(NAN);
  if (this->connected_sensor_ != nullptr)
    this->connected_sensor_->publish_state(false);
  if (this->stable_sensor_ != nullptr)
    this->stable_sensor_->publish_state(false);
  this->show_status_("Waage ist aus");
}

}  // namespace esphome::hoto_scale

#endif
