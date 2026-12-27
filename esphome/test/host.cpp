// Führt protocol.cpp am Rechner aus. Eingabe je Zeile, Bytes in Hex:
//   start <token> <zufall>   m <nachricht>   d <verschlüsselte nachricht>   w <entschlüsselter messwert>
#include <openssl/hmac.h>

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
