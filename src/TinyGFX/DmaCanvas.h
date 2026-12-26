// TinyGFX - a band canvas with two buffers, where SPI can send by DMA
//
// TinyGFXTileCanvas has one buffer: draw a band, wait until it is sent, draw the
// next. This one draws the next band into the second buffer while DMA sends the
// first. Everything else is as in TinyGFXTileCanvas.
//
// It takes a bus that can do that. On a CH32 with the core of ch32-riscv-ug:
//
//   #include <TinyGFX/BusAsyncSPI.h>
//   #include <TinyGFX/DmaCanvas.h>
//   TinyGFXBusAsyncSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
//   TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
//   uint16_t buffer[240 * 1 * 2];                  // two bands of one row: 960 bytes
//   TinyGFXDmaCanvas canvas(panel, bus, buffer, 240 * 1 * 2);
//   TinyGFX lcd(panel);
//
//   canvas.render(lcd, drawMain);                  // after SPI.begin() and lcd.begin()
//
// On an ESP32 the bus is TinyGFXBusDmaSPI (BusDmaSPI.h); more rows are better there.
//
// render() returns when the last band has been sent, so there is nothing to wait
// for before drawing straight to the panel. The same RAM holds half as many rows as
// with one buffer. A band for the whole screen has no next one to draw meanwhile.
//
// The buffer has to be in ordinary RAM: DMA does not reach the PSRAM of an ESP32.
// That works, but the pixels are copied first and little is won.
#pragma once
#include "DmaSender.h"
#include "TileCanvas.h"

class TinyGFXDmaCanvas : public TinyGFXTileCanvasOf<TinyGFXDmaCanvas> {
  typedef TinyGFXTileCanvasOf<TinyGFXDmaCanvas> Base;
  friend Base;

 public:
  /// `bufferPixels` is all of the buffer, half of which is one band. `bus` is the
  /// one `panel` was given.
  TinyGFXDmaCanvas(TinyGFXTarget& panel, TinyGFXDmaSender& bus, uint16_t* buffer, uint32_t bufferPixels)
      : Base(panel, buffer, half(bufferPixels)), _bus(&bus), _spare(buffer + half(bufferPixels)) {}

  /// As in the constructor, for a buffer that is taken in setup().
  void setBuffer(uint16_t* buffer, uint32_t bufferPixels) {
    _spare = buffer + half(bufferPixels);
    Base::setBuffer(buffer, half(bufferPixels));
  }

  /// With auto-clear off, `draw` has to cover everything: a band begins with what
  /// was left of another one.
  using Base::setAutoClear;

 private:
  static uint32_t half(uint32_t pixels) { return (pixels >> 1) & ~(uint32_t)1; }  // both on four bytes

  void send(int16_t x, int16_t y, int16_t w, int16_t rows) {
    uint16_t* const drawn = _mem.buffer();
    const uint32_t count = (uint32_t)(uint16_t)w * (uint32_t)(uint16_t)rows;
    TinyGFXDmaSender::swapBytes(drawn, count);  // while the band before is still being sent
    _bus->finish();
    window(x, y, w, rows);
    _bus->sendInPlace(drawn, count);
    _mem.setBuffer(_spare);
    _spare = drawn;
  }
  void done() { _bus->finish(); }

  TinyGFXDmaSender* _bus;
  uint16_t* _spare;
};
