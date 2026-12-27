#pragma once

#ifdef USE_ESP32

#include <deque>
#include <vector>

#include "esphome/components/binary_sensor/binary_sensor.h"
#include "esphome/components/button/button.h"
#include "esphome/components/ble_client/ble_client.h"
#include "esphome/components/esp32_ble_tracker/esp32_ble_tracker.h"
#include "esphome/components/sensor/sensor.h"
#include "esphome/components/text_sensor/text_sensor.h"
#include "esphome/core/component.h"
#include "esphome/core/preferences.h"
#include "protocol.h"

namespace esphome::hoto_scale {

/// Was nach dem Koppeln im Flash des ESP32 steht.
struct Binding {
  uint64_t address;
  Token token;
};

class HotoScale : public Component, public ble_client::BLEClientNode, public esp32_ble_tracker::ESPBTDeviceListener {
 public:
  /// Fester Token aus dem Xiaomi-Konto, die Adresse steht dann beim ble_client. Ohne ihn wird gekoppelt.
  void set_token(const Token &token) {
    this->binding_.token = token;
    this->fixed_token_ = true;
  }
  /// Sucht eine Waage in der Nähe und koppelt sie neu.
  void pair();

  void setup() override;
  void loop() override {}
  void dump_config() override;
  void gattc_event_handler(esp_gattc_cb_event_t event, esp_gatt_if_t gattc_if,
                           esp_ble_gattc_cb_param_t *param) override;

  bool parse_device(const esp32_ble_tracker::ESPBTDevice &device) override;

  void set_weight_sensor(sensor::Sensor *sensor) { this->weight_sensor_ = sensor; }
  void set_stable_binary_sensor(binary_sensor::BinarySensor *sensor) { this->stable_sensor_ = sensor; }
  void set_connected_binary_sensor(binary_sensor::BinarySensor *sensor) { this->connected_sensor_ = sensor; }
  void set_status_text_sensor(text_sensor::TextSensor *sensor) { this->status_sensor_ = sensor; }

 protected:
  void stop_search_(const char *status);
  void start_pairing_();
  void start_key_exchange_();
  void on_pairing_message_();
  void store_binding_();
  void wait_for_answer_();
  void find_characteristics_();
  void subscribe_next_();
  void subscribed_all_();
  void on_login_message_(const uint8_t *data, size_t len);
  void queue_outgoing_();
  void write_next_();
  void fail_(const char *status);
  void end_connection_();
  void pause_(uint32_t ms);
  void show_status_(const char *status);
  void show_disconnected_();

  Binding binding_{};
  Binding previous_{};  // gilt wieder, wenn das Koppeln misslingt
  ESPPreferenceObject preference_;
  uint32_t own_key_id_{0};
  uint64_t candidate_{0};
  bool several_candidates_{false};
  bool fixed_token_{false};
  bool searching_{false};
  bool pairing_{false};
  Session session_;
  uint16_t upnp_handle_{0};
  uint16_t avdtp_handle_{0};
  std::vector<uint16_t> data_handles_;
  std::deque<uint16_t> to_subscribe_;
  std::deque<Packet> to_write_;
  bool writing_{false};
  bool active_{false};
  bool failed_{false};

  sensor::Sensor *weight_sensor_{nullptr};
  binary_sensor::BinarySensor *stable_sensor_{nullptr};
  binary_sensor::BinarySensor *connected_sensor_{nullptr};
  text_sensor::TextSensor *status_sensor_{nullptr};
  float last_grams_{-1.0f};
};

class PairButton final : public button::Button {
 public:
  void set_scale(HotoScale *scale) { this->scale_ = scale; }

 protected:
  void press_action() override { this->scale_->pair(); }
  HotoScale *scale_{nullptr};
};

}  // namespace esphome::hoto_scale

#endif
