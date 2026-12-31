// Host stand-in for src/core_banner.h: a line of text on the LEDs, gone by
// itself after a time.
#pragma once
#include "Arduino.h"
#include <cstdio>

namespace PatternflowBanner {
inline char text[80] = {};
inline uint32_t expiresMs = 0;

inline void clear() { text[0] = '\0'; expiresMs = 0; }
inline void show(const char* body, uint32_t durationMs) {
  snprintf(text, sizeof(text), "%s", body);
  expiresMs = millis() + durationMs;
}
inline bool active() { return text[0] && millis() < expiresMs; }
inline const char* message() { return text; }
}  // namespace PatternflowBanner
