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
// 0.01). The settings and their order, five of them not in the datasheet, are
// those of LovyanGFX, by way of M5GFX 0.3.2
// (src/lgfx/v1/panel/Panel_GDEW0154M09.hpp); its licence is in
// LICENSE-LovyanGFX.txt. So is that eleven frames turn a pixel over, out of which
// the waveforms are made here. New is how the picture shown is kept track of, see
// refresh(): if every second displayFast() goes wrong, that is why.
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
        0x00, 2, 0xDF, 0x0E,                      // black and white, by its own settings
        0x4D, 1, 0x55,                            // these five are not in the datasheet
        0xAA, 1, 0x0F,
        0xE9, 1, 0x02,
        0xB6, 1, 0x11,
        0xF3, 1, 0x0A,
        0x61, 3, (uint8_t)(_stride << 3), 0x00, (uint8_t)_natH,
        0x60, 1, 0x00,
        0xE3, 1, 0x00,
        0x04, 0,                                  // power on
    };
    sendTable(setup, sizeof(setup));
    settle();
    if (!waitIdle()) return false;
    const uint8_t ours[] = {0x00, 2, 0xFF, 0x0E};  // from now on by the waveforms below
    sendTable(ours, sizeof(ours));
    return true;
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
      // Every pixel to the other side and back, twice. Both memories are the same,
      // so only "white stays white" and "black stays black" come into it.
      waveform(0x20, REST, REST, 2);
      waveform(0x21, BLACK, WHITE, 2);
      waveform(0x24, WHITE, BLACK, 2);
    } else {
      // Once in one direction, for the pixels that change.
      waveform(0x20, REST, NONE, 1);
      waveform(0x21, REST, NONE, 1);
      waveform(0x22, WHITE, NONE, 1);
      waveform(0x23, BLACK, NONE, 1);
      waveform(0x24, REST, NONE, 1);
    }
    cmdData(0x50, &polarity, 1);
    cmdData(0x12, nullptr, 0);
    _bus->endTransaction();
    if (!full) _swapped = !_swapped;
    settle();
  }

  /// A phase of a waveform: a voltage in the top two bits (01 towards black, 10
  /// towards white) and a number of frames. Eleven take a pixel from one side to
  /// the other.
  enum Phase : uint8_t { NONE = 0, REST = 11, BLACK = 0x40 | 11, WHITE = 0x80 | 11 };

  /// 20h VCOM, 21h white to white, 22h black to white, 23h white to black, 24h
  /// black to black: one phase and then the other, `times` over, and a frame of 0 V
  /// so that no charge is left on the pixels. There is room for seven or five
  /// groups more, and all of it is sent, as zeros.
  void waveform(uint8_t reg, Phase first, Phase second, uint8_t times) {
    // How often; two phases and two more; how often each two.
    uint8_t group[7] = {1, first, second, 1, 0, times, 1};
    _bus->writeCommand(reg);
    for (uint8_t left = reg == 0x21 ? 6 : 8; left > 0; --left) {
      _bus->writeData(group, 7);
      for (uint8_t i = 0; i < 7; ++i) group[i] = 0;
    }
  }

  bool _swapped = false;  // the next picture goes to 10h, not 13h
};
