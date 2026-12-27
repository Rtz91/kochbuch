#include "hoto_scale.h"

#ifdef USE_ESP32

#include <algorithm>
#include <cctype>
#include <cinttypes>
#include <cmath>
#include <cstdio>
#include <string>

#include <psa/crypto.h>

#include "esphome/components/hmac_sha256/hmac_sha256.h"
#include "esphome/core/helpers.h"
#include "esphome/core/log.h"

namespace esphome::hoto_scale {

static const char *const TAG = "hoto_scale";

static constexpr uint16_t UPNP_UUID = 0x0010;
static constexpr uint16_t AVDTP_UUID = 0x0019;
static constexpr uint16_t SERVICE_CHANGED_UUID = 0x2A05;

static constexpr uint16_t XIAOMI_SERVICE_UUID = 0xFE95;
// Produktnummer der QWCFC001, https://home.miot-spec.com/p/hoto.k_scale.qwcfc
static constexpr uint16_t PRODUCT_ID = 4480;

static constexpr uint32_t ANSWER_TIMEOUT = 5000;
static constexpr uint32_t PAIRING_ANSWER_TIMEOUT = 15000;
static constexpr uint32_t SEARCH_TIMEOUT = 60000;
static constexpr uint32_t CANDIDATE_TIMEOUT = 10000;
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

void HotoScale::setup() {
  this->show_disconnected_();
  if (this->fixed_token_)
    return;
  this->preference_ = global_preferences->make_preference<Binding>(fnv1_hash("hoto_scale_binding"), true);
  if (this->preference_.load(&this->binding_) && this->binding_.address != 0) {
    this->parent()->set_address(this->binding_.address);
  } else {
    this->binding_ = {};
    this->show_status_("Noch nicht gekoppelt");
  }
}

void HotoScale::pair() {
  if (this->fixed_token_) {
    this->show_status_("Fester Token eingetragen, Koppeln nicht nötig");
    return;
  }
  if (this->searching_ || this->pairing_)
    return;
  this->end_connection_();
  this->cancel_timeout("pause");
  this->parent()->set_enabled(false);
  this->previous_ = this->binding_;
  this->candidate_ = 0;
  this->several_candidates_ = false;
  this->searching_ = true;
  this->show_status_("Sucht die Waage");
  ESP_LOGI(TAG, "Suche nach einer Waage zum Koppeln");
  this->set_timeout("candidate", CANDIDATE_TIMEOUT, [this]() {
    // Kein Gerät gibt sich als HOTO-Waage zu erkennen: Nur ein einziges, noch freies Xiaomi-Gerät ist eindeutig genug.
    if (this->several_candidates_) {
      this->stop_search_("Mehrere neue Xiaomi-Geräte in der Nähe");
    } else if (this->candidate_ != 0) {
      this->start_pairing_();
    }
  });
  this->set_timeout("search", SEARCH_TIMEOUT, [this]() { this->stop_search_("Keine Waage gefunden"); });
}

void HotoScale::stop_search_(const char *status) {
  this->cancel_timeout("candidate");
  this->cancel_timeout("search");
  this->searching_ = false;
  this->show_status_(status);
  ESP_LOGW(TAG, "%s", status);
  this->pause_(RETRY_AFTER_DISCONNECT);
}

bool HotoScale::parse_device(const esp32_ble_tracker::ESPBTDevice &device) {
  if (!this->searching_)
    return false;
  std::string name = device.get_name().str();
  std::transform(name.begin(), name.end(), name.begin(), [](unsigned char c) { return std::tolower(c); });
  const bool named = name.find("hoto") != std::string::npos || name.find("k_scale") != std::string::npos;
  const auto *data = ble_device_base::find_adv_data(device.get_service_datas(),
                                                    esp32_ble_tracker::ESPBTUUID::from_uint16(XIAOMI_SERVICE_UUID));
  // MiBeacon: Kopf (LE16) mit Bit 8 für "schon gekoppelt", danach die Produktnummer (LE16)
  const bool beacon = data != nullptr && data->size() >= 4;
  const uint16_t head = beacon ? (*data)[0] | ((*data)[1] << 8) : 0;
  const uint16_t product = beacon ? (*data)[2] | ((*data)[3] << 8) : 0;
  if (!named && !beacon)
    return false;
  const bool paired = (head & 0x0100) != 0;
  ESP_LOGI(TAG, "Gesehen: \"%s\", Produkt 0x%04x, Kopf 0x%04x, %d dBm", name.c_str(),
           product, head, device.get_rssi());
  const uint64_t address = device.address_uint64();
  if (named || product == PRODUCT_ID) {
    this->candidate_ = address;
    this->start_pairing_();
  } else if (!paired && this->candidate_ == 0) {
    this->candidate_ = address;
  } else if (!paired && this->candidate_ != address) {
    this->several_candidates_ = true;
  }
  return false;
}

/// Verbindet sich mit dem gefundenen Gerät, der Rest folgt nach dem Verbindungsaufbau.
void HotoScale::start_pairing_() {
  this->cancel_timeout("candidate");
  this->cancel_timeout("search");
  this->searching_ = false;
  this->pairing_ = true;
  this->show_status_("Waage gefunden, koppelt");
  this->parent()->set_address(this->candidate_);
  this->parent()->set_enabled(true);
  this->set_timeout("search", SEARCH_TIMEOUT, [this]() { this->fail_("Verbindung zur Waage klappt nicht"); });
}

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
      this->cancel_timeout("search");
      if (!this->pairing_)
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
  const auto gattc_if = this->parent()->get_gattc_if();
  const auto conn_id = this->parent()->get_conn_id();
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
  const auto err = this->parent()->register_for_notify(this->to_subscribe_.front());
  if (err != ESP_OK)
    ESP_LOGW(TAG, "Abo 0x%x nicht möglich, Fehler %d", this->to_subscribe_.front(), err);
}

void HotoScale::subscribed_all_() {
  if (this->session_.state() == LoginState::DONE) {
    // Ab hier braucht niemand mehr die Liste der Merkmale, ESPHome darf den Speicher freigeben.
    this->node_state = esp32_ble_tracker::ClientState::ESTABLISHED;
    return;
  }
  if (this->pairing_) {
    this->start_key_exchange_();
    return;
  }
  Random app_random;
  if (!random_bytes(app_random.data(), app_random.size())) {
    this->fail_("Anmeldung fehlgeschlagen");
    return;
  }
  this->session_.start(this->binding_.token, app_random);
  this->wait_for_answer_();
  this->queue_outgoing_();
}

void HotoScale::wait_for_answer_() {
  this->set_timeout("answer", this->pairing_ ? PAIRING_ANSWER_TIMEOUT : ANSWER_TIMEOUT,
                    [this]() { this->fail_("Waage antwortet nicht"); });
}

void HotoScale::start_key_exchange_() {
  psa_key_attributes_t attributes = PSA_KEY_ATTRIBUTES_INIT;
  psa_set_key_type(&attributes, PSA_KEY_TYPE_ECC_KEY_PAIR(PSA_ECC_FAMILY_SECP_R1));
  psa_set_key_bits(&attributes, 256);
  psa_set_key_usage_flags(&attributes, PSA_KEY_USAGE_DERIVE);
  psa_set_key_algorithm(&attributes, PSA_ALG_ECDH);
  psa_key_id_t key = 0;
  uint8_t point[65];
  size_t size = 0;
  psa_status_t status = psa_crypto_init();
  if (status == PSA_SUCCESS)
    status = psa_generate_key(&attributes, &key);
  this->own_key_id_ = key;
  if (status == PSA_SUCCESS)
    status = psa_export_public_key(key, point, sizeof(point), &size);
  if (status != PSA_SUCCESS || size != sizeof(point)) {
    ESP_LOGE(TAG, "Schlüssel erzeugen fehlgeschlagen, Fehler %d", (int) status);
    this->fail_("Koppeln fehlgeschlagen");
    return;
  }
  PublicKey own;
  std::copy_n(point + 1, own.size(), own.begin());
  this->session_.start_pairing(own, [key](const PublicKey &remote, Digest &secret) {
    uint8_t peer[65] = {0x04};
    std::copy(remote.begin(), remote.end(), peer + 1);
    size_t len = 0;
    const auto err = psa_raw_key_agreement(PSA_ALG_ECDH, key, peer, sizeof(peer), secret.data(), secret.size(), &len);
    return err == PSA_SUCCESS && len == secret.size();
  });
  this->wait_for_answer_();
  this->queue_outgoing_();
}

void HotoScale::store_binding_() {
  if (!this->preference_.save(&this->binding_) || !global_preferences->sync())
    ESP_LOGE(TAG, "Token konnte nicht gespeichert werden");
}

void HotoScale::on_pairing_message_() {
  // Schon vor der Bestätigung speichern: Bricht die Verbindung jetzt ab, kennt die Waage den Token vielleicht schon.
  if (this->session_.token_ready() && this->binding_.token != this->session_.token()) {
    this->binding_ = {this->parent()->get_address(), this->session_.token()};
    this->store_binding_();
  }
  switch (this->session_.state()) {
    case LoginState::RUNNING:
      this->wait_for_answer_();
      break;
    case LoginState::PAIRED:
      ESP_LOGI(TAG, "Gekoppelt");
      this->pairing_ = false;
      this->end_connection_();
      this->show_status_("Gekoppelt, meldet sich gleich an");
      break;
    case LoginState::REJECTED: {
      ESP_LOGW(TAG, "Absage beim Koppeln: 0x%02x", this->session_.error_code());
      if (this->session_.token_ready()) {
        this->binding_ = this->previous_;
        this->store_binding_();
      }
      char text[80];
      snprintf(text, sizeof(text), "Waage lehnt das Koppeln ab (Code %02X)", this->session_.error_code());
      this->fail_(text);
      break;
    }
    default:
      this->fail_("Koppeln fehlgeschlagen");
      break;
  }
}

void HotoScale::on_login_message_(const uint8_t *data, size_t len) {
  if (this->session_.state() != LoginState::RUNNING)
    return;
  this->session_.on_message(data, len);
  this->queue_outgoing_();
  if (this->pairing_) {
    this->on_pairing_message_();
    return;
  }
  switch (this->session_.state()) {
    case LoginState::RUNNING:
      this->wait_for_answer_();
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
      this->fail_("Token passt nicht, bitte neu koppeln");
      break;
    case LoginState::REJECTED: {
      char text[80];
      snprintf(text, sizeof(text), "Waage lehnt die Anmeldung ab (Code %02X)", this->session_.error_code());
      this->fail_(text);
      break;
    }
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
  const auto err = esp_ble_gattc_write_char(this->parent()->get_gattc_if(), this->parent()->get_conn_id(), handle,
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
  if (this->pairing_) {
    this->pairing_ = false;
    this->cancel_timeout("search");
    this->parent()->set_enabled(false);
    // Hat die Waage den neuen Token schon, gilt er, sonst bleibt alles beim Alten.
    this->parent()->set_address(this->binding_.address);
  }
  this->end_connection_();
  this->show_status_(status);
  this->pause_(RETRY_AFTER_FAILURE);
}

void HotoScale::end_connection_() {
  if (this->own_key_id_ != 0) {
    psa_destroy_key(this->own_key_id_);
    this->own_key_id_ = 0;
  }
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
  if (this->pairing_) {
    this->fail_("Verbindung beim Koppeln abgebrochen");
    return;
  }
  if (!this->failed_)
    this->pause_(RETRY_AFTER_DISCONNECT);
}

/// Trennt, falls nötig, und sucht die Waage erst nach der Pause wieder.
void HotoScale::pause_(uint32_t ms) {
  this->parent()->set_enabled(false);
  this->set_timeout("pause", ms, [this]() { this->parent()->set_enabled(true); });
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
