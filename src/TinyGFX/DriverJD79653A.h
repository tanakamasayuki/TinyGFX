// TinyGFX - JD79653A (black and white e-paper, 200x200, SPI)
//
// The controller of the 1.54 inch 200x200 panel GDEW0154M09: the other one of
// the two an M5Stack CoreInk or AirQ comes with (DriverSSD1681.h is for the one
// that says GDEW0154D67). It is used in the same way:
//
//   #include <SPI.h>
//   #include <TinyGFX.h>
//   #include <TinyGFX/BusSPI.h>
//   #include <TinyGFX/DriverJD79653A.h>
//
//   uint8_t buffer[200 / 8 * 200];
//   TinyGFXBusSPI bus(SPI, /*dc*/ 15, /*cs*/ 9, 10000000);   // 10 MHz at most
//   TinyGFXDriverJD79653A panel(bus, buffer, 200, 200, /*busy*/ 4, /*rst*/ 0);
//   TinyGFX lcd(panel);
//
//   lcd.begin();                       // all white in the buffer, screen as it was
//   lcd.setTextColor(TFT_BLACK);
//   lcd.drawString("Hello", 10, 10);
//   panel.display();                   // shows it: flashes, about 1 s
//   ...
//   panel.displayFast();               // no flash, about 0.3 s
//   panel.setSleep(true);              // before a long wait
//
// **Its high voltage stays on between refreshes**, where an SSD1681 turns its
// own off. So put it to sleep when the next picture is not due soon.
// Its waveforms are fixed as well: they do not follow the temperature.
//
// NOT SEEN ON REAL GLASS YET. The commands are from the JD79653A datasheet (rev
// 0.01); the settings and waveforms are those of GxEPD2, which M5GFX 0.3.2 has
// too. What is new here is how the picture shown is kept track of, see refresh():
// if every second displayFast() goes wrong, that is why.
#pragma once
#include <stdint.h>

#include "DriverEpd.h"

class TinyGFXDriverJD79653A : public TinyGFXDriverEpdOf<TinyGFXDriverJD79653A> {
 public:
  /// `buffer` is 5,000 bytes for the whole 200x200. With less, give the rows it
  /// holds as `bufferRows` (25 bytes each) and draw with render().
  TinyGFXDriverJD79653A(TinyGFXBus& bus, uint8_t* buffer, int16_t w, int16_t h, int16_t busy,
                        int16_t rst = -1, int16_t bufferRows = 0)
      : TinyGFXDriverEpdOf(bus, buffer, w, h, busy, rst, bufferRows, /*busyLevel*/ 0) {}

 private:
  friend class TinyGFXDriverEpdOf<TinyGFXDriverJD79653A>;

  bool wake() {
    resetPanel();
    if (!waitIdle()) return false;
    // Command, number of arguments, arguments.
    const uint8_t setup[] = {
        0x00, 2, 0xFF, 0x0E,                      // black and white, waveforms from here
        0x01, 4, 0x03, 0x06, 0x2A, 0x2A,          // gates 16 V, sources 12 V
        0x4D, 1, 0x55,                            // these five are not in the datasheet;
        0xAA, 1, 0x0F,                            // everyone sends them
        0xE9, 1, 0x02,
        0xB6, 1, 0x11,
        0xF3, 1, 0x0A,
        0x06, 3, 0xC7, 0x0C, 0x0C,                // soft start of the booster
        0x61, 3, (uint8_t)(_stride << 3), 0x00, (uint8_t)_natH,
        0x60, 1, 0x00,
        0x82, 1, 0x12,                            // VCOM -1.0 V
        0xE3, 1, 0x00,
        0x04, 0,                                  // power on
    };
    sendTable(setup, sizeof(setup));
    settle();
    return waitIdle();
  }

  bool sleep() {
    const uint8_t off[] = {0x50, 1, 0xF7,   // the border left alone
                           0x02, 0};        // power off
    sendTable(off, sizeof(off));
    settle();
    if (!waitIdle()) return false;
    const uint8_t deep[] = {0x07, 1, 0xA5};
    sendTable(deep, sizeof(deep));
    return true;
  }

  void sendBuffer(bool both) {
    const uint8_t window[7] = {0x00, (uint8_t)((_stride << 3) - 1), 0x00, (uint8_t)_bandTop,
                               0x00, (uint8_t)(bandEnd() - 1), 0x01};
    _bus->beginTransaction();
    cmdData(0x91, nullptr, 0);
    cmdData(0x90, window, 7);
    if (both || _swapped) sendRows(0x10);
    if (both || !_swapped) sendRows(0x13);
    cmdData(0x92, nullptr, 0);
    _bus->endTransaction();
  }
  void sendRows(uint8_t memory) {
    _bus->writeCommand(memory);
    _bus->writeData(_buf, bufferBytes());
  }

  // The controller has two memories, 10h for the picture shown and 13h for the
  // one to come, and leaves them as they are after a refresh. Others send the
  // picture once more then, to 10h. That means waiting for the refresh to end,
  // and with a buffer smaller than the screen, drawing it all again.
  //
  // Here **the two memories change places instead**. 50h can say that a 1 in them
  // is black. Say so, and "10h white, 13h black" - turn black - reads as the
  // opposite: what is in 10h is what comes. So the next picture goes to
  // whichever memory holds the older one, and nothing has to be waited for.
  void refresh(bool full) {
    if (full) _swapped = false;  // both hold the picture
    const uint8_t polarity = _swapped ? 0xC7 : 0xD7;
    _bus->beginTransaction();
    if (full) {
      // Every pixel to one side and back. Both memories are the same, so only
      // "white stays white" and "black stays black" come into it.
      static const uint8_t kFlash[3][9] TINYGFX_FONT_PROGMEM = {
          {0x05, 0x05, 0x05, 0x05, 0x05, 0x05, 0x05, 0x05, 0x01},   // VCOM
          {0x45, 0x45, 0x43, 0x44, 0x87, 0x83, 0x87, 0x06, 0x01},   // white
          {0x85, 0x85, 0x85, 0x83, 0x45, 0x45, 0x04, 0x48, 0x01},   // black
      };
      waveform(0x20, kFlash[0], 9);
      waveform(0x21, kFlash[1], 9);
      waveform(0x24, kFlash[2], 9);
    } else {
      // Eleven frames in one direction, for the pixels that change.
      static const uint8_t kRest[4] TINYGFX_FONT_PROGMEM = {0x04, 0x04, 0x03, 0x01};
      static const uint8_t kToWhite[4] TINYGFX_FONT_PROGMEM = {0x84, 0x84, 0x83, 0x01};
      static const uint8_t kToBlack[4] TINYGFX_FONT_PROGMEM = {0x44, 0x44, 0x43, 0x01};
      waveform(0x20, kRest, 4);
      waveform(0x21, kRest, 4);
      waveform(0x22, kToWhite, 4);
      waveform(0x23, kToBlack, 4);
      waveform(0x24, kRest, 4);
    }
    cmdData(0x50, &polarity, 1);
    cmdData(0x12, nullptr, 0);
    _bus->endTransaction();
    if (!full) _swapped = !_swapped;
    settle();
  }

  /// 20h VCOM, 21h white to white, 22h black to white, 23h white to black, 24h
  /// black to black. A waveform is groups of four phases, each a voltage in the
  /// top two bits (01 towards black, 10 towards white) and a number of frames.
  /// All of it is sent, the unused groups as zeros.
  void waveform(uint8_t reg, const uint8_t* phases, uint8_t n) {
    _bus->writeCommand(reg);
    for (uint8_t group = reg == 0x21 ? 6 : 8; group > 0; --group) {
      uint8_t row[7] = {0, 0, 0, 0, 0, 0, 0};
      if (n) row[0] = row[5] = row[6] = 1;  // once each
      for (uint8_t k = 1; k <= 4 && n; ++k, --n) row[k] = tinygfx_rd8(phases++);
      _bus->writeData(row, 7);
    }
  }

  bool _swapped = false;  // the next picture goes to 10h, not 13h
};
