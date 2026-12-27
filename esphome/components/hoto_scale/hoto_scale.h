#pragma once

#ifdef USE_ESP32

#include <deque>
#include <vector>

#include "esphome/components/binary_sensor/binary_sensor.h"
#include "esphome/components/ble_client/ble_client.h"
#include "esphome/components/sensor/sensor.h"
#include "esphome/components/text_sensor/text_sensor.h"
#include "esphome/core/component.h"
#include "protocol.h"

namespace esphome::hoto_scale {

class HotoScale : public Component, public ble_client::BLEClientNode {
 public:
  explicit HotoScale(const Token &token) : token_(token) {}

  void setup() override;
  void loop() override {}
  void dump_config() override;
  void gattc_event_handler(esp_gattc_cb_event_t event, esp_gatt_if_t gattc_if,
                           esp_ble_gattc_cb_param_t *param) override;

  void set_weight_sensor(sensor::Sensor *sensor) { this->weight_sensor_ = sensor; }
  void set_stable_binary_sensor(binary_sensor::BinarySensor *sensor) { this->stable_sensor_ = sensor; }
  void set_connected_binary_sensor(binary_sensor::BinarySensor *sensor) { this->connected_sensor_ = sensor; }
  void set_status_text_sensor(text_sensor::TextSensor *sensor) { this->status_sensor_ = sensor; }

 protected:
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

  Token token_;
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

}  // namespace esphome::hoto_scale

#endif
