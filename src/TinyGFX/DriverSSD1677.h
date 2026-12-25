// TinyGFX - SSD1677 (black and white e-paper, 800x480, SPI)
//
// The controller of the 4.26 inch 800x480 panel GDEQ0426T82: Waveshare's 4.26inch
// e-Paper, M5Stack's PaperMono. The panel shows four greys as well; this driver
// does black and white.
//
//   #include <SPI.h>
//   #include <TinyGFX.h>
//   #include <TinyGFX/BusSPI.h>
//   #include <TinyGFX/DriverSSD1677.h>
//
//   uint8_t buffer[800 / 8 * 48];      // a band of 48 rows, a tenth of the screen
//   TinyGFXBusSPI bus(SPI, /*dc*/ 17, /*cs*/ 5, 20000000);   // 20 MHz at most
//   TinyGFXDriverSSD1677 panel(bus, buffer, 800, 480, /*busy*/ 4, /*rst*/ 16, /*rows*/ 48);
//   TinyGFX lcd(panel);
//
//   void draw(TinyGFX& g) { g.setTextColor(TFT_BLACK); g.drawString("Hello", 10, 10); }
//
//   lcd.begin();                       // the screen stays as it was
//   panel.render(lcd, draw);           // shows it: flashes, about 1.6 s
//   ...
//   panel.renderFast(lcd, draw);       // no flash, about 0.5 s
//   panel.setSleep(true);              // before a long wait
//
// The whole screen is 48,000 bytes. With that much, leave the rows out, draw
// whenever you like and call display() or displayFast().
//
// NOT SEEN ON REAL GLASS YET. The commands are from the SSD1677 datasheet (rev
// 1.0) and agree with M5GFX 0.3.2, GxEPD2 and Waveshare's own example. That the
// panel swaps its two pictures by itself after a fast refresh is from M5GFX: if a
// second displayFast() leaves traces of the picture before, it does not.
#pragma once
#include <stdint.h>

#include "DriverEpd.h"

class TinyGFXDriverSSD1677 : public TinyGFXDriverEpdOf<TinyGFXDriverSSD1677> {
 public:
  /// `buffer` is 48,000 bytes for the whole 800x480. With less, give the rows it
  /// holds as `bufferRows` (100 bytes each) and draw with render().
  TinyGFXDriverSSD1677(TinyGFXBus& bus, uint8_t* buffer, int16_t w, int16_t h, int16_t busy,
                       int16_t rst = -1, int16_t bufferRows = 0)
      : TinyGFXDriverEpdOf(bus, buffer, w, h, busy, rst, bufferRows, /*busyLevel*/ 1) {}

 private:
  friend class TinyGFXDriverEpdOf<TinyGFXDriverSSD1677>;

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
    // Command, number of arguments, arguments. Columns are counted in pixels
    // here, and the rows from the bottom: this panel's gates run the other way.
    const uint8_t rowL = (uint8_t)(_natH - 1);
    const uint8_t rowH = (uint8_t)((uint16_t)(_natH - 1) >> 8);
    const uint16_t col = (uint16_t)(_stride * 8 - 1);
    const uint8_t setup[] = {
        0x18, 1, 0x80,                            // the temperature sensor inside
        0x0C, 5, 0xAE, 0xC7, 0xC3, 0xC0, 0x40,    // soft start; ends in 80h, stronger, elsewhere
        0x01, 3, rowL, rowH, 0x02,                // gate lines, not interlaced
        0x3C, 1, 0x01,                            // the border
        0x11, 1, 0x01,                            // x counts up, y down
        0x44, 4, 0x00, 0x00, (uint8_t)col, (uint8_t)(col >> 8),
        0x45, 4, rowL, rowH, 0x00, 0x00,
    };
    sendTable(setup, sizeof(setup));
    return true;
  }

  bool sleep() {
    const uint8_t deep[] = {0x10, 1, 0x01};
    sendTable(deep, sizeof(deep));
    return true;
  }

  void sendBuffer(bool both) {
    _bus->beginTransaction();
    if (both) sendRows(0x26);
    sendRows(0x24);
    _bus->endTransaction();
  }
  void sendRows(uint8_t memory) {
    const uint16_t y = (uint16_t)(_natH - 1 - _bandTop);
    const uint8_t at[4] = {0x00, 0x00, (uint8_t)y, (uint8_t)(y >> 8)};
    cmdData(0x4E, at, 2);
    cmdData(0x4F, at + 2, 2);
    _bus->writeCommand(memory);
    _bus->writeData(_buf, bufferBytes());
  }

  /// Clock and high voltage on, temperature read and waveform loaded, show, all
  /// off again: nothing is left running between refreshes.
  void refresh(bool full) {
    const uint8_t go[] = {0x21, 1, (uint8_t)(full ? 0x40 : 0x00),  // look at 26h too?
                          0x22, 1, (uint8_t)(full ? 0xF7 : 0xFF),  // display mode 1 or 2
                          0x20, 0};
    sendTable(go, sizeof(go));
    settle();
  }
};
