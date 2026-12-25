// TinyGFX - SSD1681 (black and white e-paper, 200x200, SPI)
//
// The controller of the 1.54 inch 200x200 panels GDEH0154D67 / GDEY0154D67 /
// GDEW0154D67: Waveshare's 1.54inch e-Paper V2, one of the two an M5Stack
// CoreInk or AirQ comes with. The older GDEW0154M09 is another controller.
//
//   #include <SPI.h>
//   #include <TinyGFX.h>
//   #include <TinyGFX/BusSPI.h>
//   #include <TinyGFX/DriverSSD1681.h>
//
//   uint8_t buffer[200 / 8 * 200];
//   TinyGFXBusSPI bus(SPI, /*dc*/ 15, /*cs*/ 9, 20000000);   // 20 MHz at most
//   TinyGFXDriverSSD1681 panel(bus, buffer, 200, 200, /*busy*/ 4, /*rst*/ 0);
//   TinyGFX lcd(panel);
//
//   lcd.begin();                       // all white in the buffer, screen as it was
//   lcd.setTextColor(TFT_BLACK);
//   lcd.drawString("Hello", 10, 10);
//   panel.display();                   // shows it: flashes, about 2.5 s
//   ...
//   panel.displayFast();               // no flash, under a second
//   panel.setSleep(true);              // before a long wait
//
// NOT SEEN ON REAL GLASS YET. The commands are from the SSD1681 datasheet (rev
// 0.13) and agree with M5GFX 0.3.2 and GxEPD2, but one thing rests on M5GFX
// alone: that the panel swaps its two pictures by itself after a fast refresh.
// If a second displayFast() leaves traces of the picture before, it does not.
#pragma once
#include <stdint.h>

#include "DriverEpd.h"

class TinyGFXDriverSSD1681 : public TinyGFXDriverEpd {
 public:
  /// `buffer` is 5,000 bytes for the whole 200x200. With less, give the rows it
  /// holds as `bufferRows` (25 bytes each) and draw with render().
  TinyGFXDriverSSD1681(TinyGFXBus& bus, uint8_t* buffer, int16_t w, int16_t h, int16_t busy,
                       int16_t rst = -1, int16_t bufferRows = 0)
      : TinyGFXDriverEpd(bus, buffer, w, h, busy, rst, bufferRows, /*busyLevel*/ 1) {}

  bool init() override {
    if (!configOk()) return false;
    _bus->init();
    clearBuffer();
    return wake();
  }

  /// Show the buffer. The whole screen flashes black and white and ends up
  /// clean. Returns as soon as the refresh has started; false when the panel
  /// does not answer, or the buffer is only a band (use render()).
  bool display() { return showBuffer(*this, true); }

  /// Show the buffer without the flash: only the pixels that change are driven.
  /// Traces of old pictures build up, so do a display() now and then - every
  /// 10 to 20 times, say. The first one after begin() is a display().
  bool displayFast() { return showBuffer(*this, false); }

  /// Draw a frame and show it, with a buffer of any size: `draw(gfx)` is called
  /// once per band on white, in whole-screen coordinates, and the refresh comes
  /// once at the end.
  ///
  ///   panel.render(lcd, [](TinyGFX& g) { g.drawString("Hello", 10, 10); });
  template <class G, class F>
  bool render(G& gfx, F draw) {
    Call<G, F> call = {&gfx, &draw};
    return showBands(*this, &Call<G, F>::go, &call, true);
  }
  /// The same without the flash, as displayFast().
  template <class G, class F>
  bool renderFast(G& gfx, F draw) {
    Call<G, F> call = {&gfx, &draw};
    return showBands(*this, &Call<G, F>::go, &call, false);
  }

  /// true: deep sleep, about 1 uA. **The picture stays.** Waits for a refresh
  /// that is still going on. false: wake up again, which needs RST connected;
  /// the next refresh is a full one.
  bool setSleep(bool sleep) {
    if (!sleep) return wake();
    if (!waitIdle()) return false;
    const uint8_t mode = 0x01;
    _bus->beginTransaction();
    cmdData(0x10, &mode, 1);
    _bus->endTransaction();
    return true;
  }

 private:
  friend class TinyGFXDriverEpd;

  bool wake() {
    resetPanel();
    if (!waitIdle()) return false;
    _bus->beginTransaction();
    cmdData(0x12, nullptr, 0);  // SWRESET
    _bus->endTransaction();
#if defined(ARDUINO)
    delay(10);
#endif
    if (!waitIdle()) return false;
    // Command, number of arguments, arguments. The size of the panel is put in
    // on the way out: 01h and 45h end with the last row, 44h with the last byte.
    const uint8_t rowL = (uint8_t)(_natH - 1);
    const uint8_t rowH = (uint8_t)((uint16_t)(_natH - 1) >> 8);
    const uint8_t setup[] = {
        0x01, 3, rowL, rowH, 0x00,                // gate lines, top to bottom
        0x11, 1, 0x03,                            // x then y, both counting up
        0x44, 2, 0x00, (uint8_t)(_stride - 1),    // columns, in bytes
        0x45, 4, 0x00, 0x00, rowL, rowH,          // rows
        0x3C, 1, 0x05,                            // the border stays white
        0x18, 1, 0x80,                            // the temperature sensor inside
    };
    _bus->beginTransaction();
    for (uint8_t i = 0; i < sizeof(setup);) {
      const uint8_t n = setup[i + 1];
      cmdData(setup[i], &setup[i + 2], n);
      i = (uint8_t)(i + 2 + n);
    }
    _bus->endTransaction();
    return true;
  }

  /// The rows in the buffer, as the picture to come, and as the one shown too
  /// when `both`.
  void sendBuffer(bool both) {
    _bus->beginTransaction();
    if (both) sendRows(0x26);
    sendRows(0x24);
    _bus->endTransaction();
  }
  void sendRows(uint8_t memory) {
    const uint8_t at[3] = {0x00, (uint8_t)_bandTop, (uint8_t)((uint16_t)_bandTop >> 8)};
    cmdData(0x4E, at, 1);
    cmdData(0x4F, at + 1, 2);
    _bus->writeCommand(memory);
    _bus->writeData(_buf, bufferBytes());
  }

  /// Clock and high voltage on, temperature read and waveform loaded, show, all
  /// off again: nothing is left running between refreshes.
  void refresh(bool full) {
    const uint8_t what = full ? 0xF7 : 0xFF;  // display mode 1 or 2
    _bus->beginTransaction();
    cmdData(0x22, &what, 1);
    cmdData(0x20, nullptr, 0);
    _bus->endTransaction();
#if defined(ARDUINO)
    delay(1);  // BUSY needs a moment to rise
#endif
  }
};
