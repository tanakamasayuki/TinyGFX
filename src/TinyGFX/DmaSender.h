// TinyGFX - what TinyGFXDmaCanvas needs of a bus: to send pixels while the sketch
// goes on drawing. TinyGFXBusDmaSPI (ESP32) and TinyGFXBusAsyncSPI (CH32) can.
#pragma once
#include <stdint.h>

class TinyGFXDmaSender {
 public:
  /// Send `count` pixels from where they are, and return while they are on their way.
  /// They have been through swapBytes(), may be written over by it, and are not to be
  /// touched before finish(). Nothing else may be sent until then, either.
  virtual void sendInPlace(uint16_t* data, uint32_t count) = 0;
  /// Wait until everything has been sent.
  virtual void finish() = 0;

  /// Into the order the panel takes them in, high byte first.
  static void swapBytes(uint16_t* p, uint32_t count) {
    for (; count > 0; --count, ++p) *p = (uint16_t)((*p >> 8) | (*p << 8));
  }

 protected:
  ~TinyGFXDmaSender() = default;
};
