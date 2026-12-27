"""HOTO-Küchenwaage QWCFC001 direkt über Bluetooth, ohne Erweiterung in Home Assistant."""

import esphome.codegen as cg
from esphome.components import binary_sensor, ble_client, sensor, text_sensor
import esphome.config_validation as cv
from esphome.const import (
    CONF_ID,
    CONF_STATUS,
    CONF_WEIGHT,
    DEVICE_CLASS_CONNECTIVITY,
    DEVICE_CLASS_WEIGHT,
    ENTITY_CATEGORY_DIAGNOSTIC,
    STATE_CLASS_MEASUREMENT,
)

DEPENDENCIES = ["ble_client"]
AUTO_LOAD = ["ble_device_base", "binary_sensor", "hmac_sha256", "sensor", "text_sensor"]
MULTI_CONF = True

CONF_CONNECTED = "connected"
CONF_STABLE = "stable"
CONF_TOKEN = "token"

hoto_scale_ns = cg.esphome_ns.namespace("hoto_scale")
HotoScale = hoto_scale_ns.class_("HotoScale", cg.Component, ble_client.BLEClientNode)


def token(value):
    """Das Token aus dem Xiaomi-Konto. Die Meldungen nennen es nicht, damit es in keinem Protokoll steht."""
    value = cv.string_strict(value).strip()
    try:
        raw = bytes.fromhex(value)
    except ValueError:
        raise cv.Invalid("Das Token darf nur aus 0 bis 9 und a bis f bestehen") from None
    if len(raw) != 12:
        raise cv.Invalid(f"Das Token hat 24 Zeichen, hier sind es {len(value)}")
    return value


CONFIG_SCHEMA = (
    cv.Schema(
        {
            cv.GenerateID(): cv.declare_id(HotoScale),
            cv.Required(CONF_TOKEN): cv.sensitive(token) if hasattr(cv, "sensitive") else token,
            cv.Optional(CONF_WEIGHT): sensor.sensor_schema(
                unit_of_measurement="g",
                accuracy_decimals=1,
                device_class=DEVICE_CLASS_WEIGHT,
                state_class=STATE_CLASS_MEASUREMENT,
            ),
            cv.Optional(CONF_STABLE): binary_sensor.binary_sensor_schema(),
            cv.Optional(CONF_CONNECTED): binary_sensor.binary_sensor_schema(
                device_class=DEVICE_CLASS_CONNECTIVITY,
                entity_category=ENTITY_CATEGORY_DIAGNOSTIC,
            ),
            cv.Optional(CONF_STATUS): text_sensor.text_sensor_schema(
                entity_category=ENTITY_CATEGORY_DIAGNOSTIC,
            ),
        }
    )
    .extend(cv.COMPONENT_SCHEMA)
    .extend(ble_client.BLE_CLIENT_SCHEMA)
)


async def to_code(config):
    raw = cg.ArrayInitializer(*bytes.fromhex(config[CONF_TOKEN]))
    var = cg.new_Pvariable(config[CONF_ID], raw)
    await cg.register_component(var, config)
    await ble_client.register_ble_node(var, config)

    if CONF_WEIGHT in config:
        cg.add(var.set_weight_sensor(await sensor.new_sensor(config[CONF_WEIGHT])))
    if CONF_STABLE in config:
        cg.add(var.set_stable_binary_sensor(await binary_sensor.new_binary_sensor(config[CONF_STABLE])))
    if CONF_CONNECTED in config:
        cg.add(var.set_connected_binary_sensor(await binary_sensor.new_binary_sensor(config[CONF_CONNECTED])))
    if CONF_STATUS in config:
        cg.add(var.set_status_text_sensor(await text_sensor.new_text_sensor(config[CONF_STATUS])))
