// Führt protocol.cpp am Rechner aus. Eingabe je Zeile, Bytes in Hex:
//   start <token> <zufall>   pair <eigener öffentlicher schlüssel> <eigener geheimer schlüssel>   m <nachricht>   d <verschlüsselte nachricht>   w <entschlüsselter messwert>
#include <openssl/bn.h>
#include <openssl/ec.h>
#include <openssl/hmac.h>
#include <openssl/obj_mac.h>

#include <algorithm>
#include <cstdio>
#include <iostream>
#include <string>

#include "../components/hoto_scale/protocol.h"

using namespace esphome::hoto_scale;

namespace esphome::hoto_scale {
Digest hmac_sha256(const uint8_t *key, size_t key_len, const uint8_t *data, size_t len) {
  Digest out;
  unsigned int size = out.size();
  HMAC(EVP_sha256(), key, key_len, data, len, out.data(), &size);
  return out;
}
}  // namespace esphome::hoto_scale

static std::vector<uint8_t> unhex(const std::string &text) {
  std::vector<uint8_t> out;
  for (size_t i = 0; i + 1 < text.size(); i += 2)
    out.push_back(std::stoi(text.substr(i, 2), nullptr, 16));
  return out;
}

static bool agree(const std::vector<uint8_t> &own, const PublicKey &remote, Digest &secret) {
  EC_GROUP *group = EC_GROUP_new_by_curve_name(NID_X9_62_prime256v1);
  EC_POINT *point = EC_POINT_new(group);
  BIGNUM *key = BN_bin2bn(own.data(), own.size(), nullptr), *x = BN_new(), *y = BN_new();
  uint8_t raw[65] = {0x04};
  std::copy(remote.begin(), remote.end(), raw + 1);
  const bool ok = EC_POINT_oct2point(group, point, raw, sizeof(raw), nullptr) == 1 &&
                  EC_POINT_mul(group, point, nullptr, point, key, nullptr) == 1 &&
                  EC_POINT_get_affine_coordinates(group, point, x, y, nullptr) == 1 &&
                  BN_bn2binpad(x, secret.data(), secret.size()) == (int) secret.size();
  BN_free(x);
  BN_free(y);
  BN_free(key);
  EC_POINT_free(point);
  EC_GROUP_free(group);
  return ok;
}

int main() {
  Session session;
  std::string command, a, b;
  while (std::cin >> command >> a) {
    const auto bytes = unhex(a == "-" ? "" : a);
    Weight weight;
    if (command == "start") {
      std::cin >> b;
      const auto seed = unhex(b);
      Token token;
      Random random;
      std::copy_n(bytes.begin(), token.size(), token.begin());
      std::copy_n(seed.begin(), random.size(), random.begin());
      session.start(token, random);
    } else if (command == "pair") {
      std::cin >> b;
      PublicKey own;
      std::copy_n(bytes.begin(), own.size(), own.begin());
      session.start_pairing(own, [key = unhex(b)](const PublicKey &remote, Digest &secret) {
        return agree(key, remote, secret);
      });
    } else if (command == "t") {
      for (uint8_t byte : session.token())
        printf("%02x", byte);
      printf(" %d %02x\n", session.token_ready(), session.error_code());
      fflush(stdout);
      continue;
    } else if (command == "m") {
      session.on_message(bytes.data(), bytes.size());
    } else {
      const bool ok = command == "d" ? session.decode(bytes.data(), bytes.size(), weight)
                                     : decode_weight(bytes.data(), bytes.size(), weight);
      if (ok) {
        printf("%.1f %d\n", weight.grams, weight.stable);
      } else {
        printf("-\n");
      }
      fflush(stdout);
      continue;
    }
    printf("%d", static_cast<int>(session.state()));
    for (const auto &packet : session.take_outgoing()) {
      printf(" %d:", static_cast<int>(packet.channel));
      for (uint8_t byte : packet.data)
        printf("%02x", byte);
    }
    printf("\n");
    fflush(stdout);
  }
}
