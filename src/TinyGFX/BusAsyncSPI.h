// TinyGFX - Arduino SPI bus that can also send in the background, by DMA
//
//   #include <TinyGFX/BusAsyncSPI.h>
//   TinyGFXBusAsyncSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
//
// The same as TinyGFXBusSPI, for a core whose SPI has transferAsync() and
// finishedAsync(): that of ch32-riscv-ug, for the CH32. What it adds is for
// TinyGFXDmaCanvas (DmaCanvas.h), which draws the next band meanwhile. It is
// Arduino's own SPI, so other devices can be on it.
//
// On an ESP32, which has no such functions, it is TinyGFXBusDmaSPI.
#pragma once
#include "BusSPI.h"
#include "DmaSender.h"

class TinyGFXBusAsyncSPI : public TinyGFXBusSPI, public TinyGFXDmaSender {
 public:
  typedef decltype(::SPI) Spi;

  /// `spi` must already be begun, as for TinyGFXBusSPI.
  TinyGFXBusAsyncSPI(Spi& spi, int16_t dc, int16_t cs = -1, uint32_t freq = 24000000UL)
      : TinyGFXBusSPI(spi, dc, cs, freq), _async(&spi) {}

  void sendInPlace(uint16_t* data, uint32_t count) override {
    finish();
    _going = _async->transferAsync(data, nullptr, count * 2);
    // No DMA channel to be had: then the sketch waits, as with TinyGFXBusSPI.
    if (!_going) _async->transfer(data, count * 2);
  }
  void finish() override {
    if (!_going) return;
    while (!_async->finishedAsync()) {}
    _going = false;
  }

 private:
  Spi* _async;
  bool _going = false;
};
