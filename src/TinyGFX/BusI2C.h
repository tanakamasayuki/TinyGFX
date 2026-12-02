// TinyGFX - I2C bus (Arduino Wire)
//
// The SSD1306 style of "control byte + payload". The control bytes are
// configurable, so other controllers that follow the same convention
// (SH1106, SSD1327, ...) work too.
//
// How this differs from SPI:
//   - beginTransaction / endTransaction do not hold the line. They mark a run
//     of commands: the commands between them go out in one I2C transmission
//     (control byte 0x00, then the commands back to back), instead of one
//     transmission each. init() is ~26 commands and every page of display()
//     three, so this is most of the I2C traffic that is not pixels
//   - the Wire instance must already be begun; TinyGFX never calls Wire.begin(),
//     so other devices on the same bus are left alone
//   - Wire has a bounded transmit buffer (32 bytes on AVR), so long payloads
//     are split into chunks
//   - writeColor and writePixels go unused; a monochrome panel only needs
//     writeData
#pragma once
#include <Arduino.h>
#include <Wire.h>

#include "Bus.h"

/// How many payload bytes go into one transmission: the core's Wire buffer
/// less the control byte. Cores publish the buffer under different names
/// (I2C_BUFFER_LENGTH on ESP32 and CH32RV, BUFFER_LENGTH on AVR); a core that
/// publishes neither gets 16, which fits any buffer seen so far.
#ifndef TINYGFX_I2C_CHUNK
#if defined(I2C_BUFFER_LENGTH)
#define TINYGFX_I2C_CHUNK ((I2C_BUFFER_LENGTH) - 1 > 255 ? 255 : (I2C_BUFFER_LENGTH) - 1)
#elif defined(BUFFER_LENGTH)
#define TINYGFX_I2C_CHUNK ((BUFFER_LENGTH) - 1 > 255 ? 255 : (BUFFER_LENGTH) - 1)
#else
#define TINYGFX_I2C_CHUNK 16
#endif
#endif

class TinyGFXBusI2C : public TinyGFXBus {
 public:
  /// `wire` must already be begun. Call Wire.begin() - with whatever pins your
  /// board needs - before lcd.begin().
  ///
  /// `chunk` is how many payload bytes go into one transmission. The default
  /// follows the core's Wire buffer (TINYGFX_I2C_CHUNK above).
  /// `chunk` of 0 is normalised to 1 rather than accepted: writeData() would
  /// otherwise take 0 bytes a round and never finish - a hang, not a wrong
  /// picture.
  TinyGFXBusI2C(TwoWire& wire, uint8_t address = 0x3C, uint8_t chunk = TINYGFX_I2C_CHUNK)
      : _wire(&wire), _addr(address), _chunk(chunk ? chunk : (uint8_t)1) {}

  /// Control bytes. Defaults are the SSD1306 family (command 0x00, data 0x40).
  void setControlBytes(uint8_t cmd, uint8_t data) { _cmdCtrl = cmd; _dataCtrl = data; }

  /// Nothing to do: the Wire instance is yours, already begun.
  void init() override {}

  /// A run of commands starts. They share transmissions until endTransaction().
  void beginTransaction() override { _held = true; }
  void endTransaction() override {
    _held = false;
    closeCommands();
  }

  void writeCommand(uint8_t cmd) override {
    if (_pending == 0 || _pending >= _chunk) {
      closeCommands();
      _wire->beginTransmission(_addr);
      _wire->write(_cmdCtrl);
    }
    _wire->write(cmd);
    ++_pending;
    if (!_held) closeCommands();
  }

  void writeData(const uint8_t* data, size_t len) override {
    closeCommands();
    while (len != 0) {
      const uint8_t take = (len < _chunk) ? (uint8_t)len : _chunk;
      _wire->beginTransmission(_addr);
      _wire->write(_dataCtrl);
      for (uint8_t i = 0; i < take; ++i) _wire->write(data[i]);
      _wire->endTransmission();
      data += take;
      len -= take;
    }
  }

 private:
  void closeCommands() {
    if (_pending != 0) {
      _wire->endTransmission();
      _pending = 0;
    }
  }

  TwoWire* _wire;
  uint8_t _addr;
  uint8_t _chunk;
  uint8_t _cmdCtrl = 0x00;
  uint8_t _dataCtrl = 0x40;
  uint8_t _pending = 0;  // commands in the open transmission; 0 = none open
  bool _held = false;    // inside beginTransaction / endTransaction
};
