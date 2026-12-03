// TinyGFX - I2C bus (Arduino Wire)
//
// The SSD1306 style of "control byte + payload". The control bytes are
// configurable, so other controllers that follow the same convention
// (SH1106, SSD1327, ...) work too.
//
// How this differs from SPI:
//   - beginTransaction / endTransaction do not hold the line. They mark a run:
//     between them, consecutive commands share one I2C transmission (control
//     byte 0x00, then the commands back to back), and so do consecutive data
//     writes (0x40, then the bytes), up to `chunk` bytes. init() is ~25
//     commands, and TinyGFXText writes five bytes a character, so without this
//     most of the traffic would be addresses and control bytes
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

  /// A run starts. Commands, and data, share transmissions until endTransaction().
  void beginTransaction() override { _held = true; }
  void endTransaction() override {
    _held = false;
    close();
  }

  void writeCommand(uint8_t cmd) override {
    open(_cmdCtrl);
    _wire->write(cmd);
    ++_pending;
    if (!_held) close();
  }

  void writeData(const uint8_t* data, size_t len) override {
    while (len != 0) {
      open(_dataCtrl);
      const uint8_t room = (uint8_t)(_chunk - _pending);
      const uint8_t take = (len < room) ? (uint8_t)len : room;
      for (uint8_t i = 0; i < take; ++i) _wire->write(data[i]);
      _pending = (uint8_t)(_pending + take);
      data += take;
      len -= take;
    }
    if (!_held) close();
  }

 private:
  /// Make sure a transmission of this kind (command or data) with room in it
  /// is open: carry on with the open one, or close it and start another.
  void open(uint8_t ctrl) {
    if (_pending != 0 && (_openCtrl != ctrl || _pending >= _chunk)) close();
    if (_pending == 0) {
      _wire->beginTransmission(_addr);
      _wire->write(ctrl);
      _openCtrl = ctrl;
    }
  }

  void close() {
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
  uint8_t _openCtrl = 0; // the control byte the open transmission started with
  uint8_t _pending = 0;  // bytes in the open transmission; 0 = none open
  bool _held = false;    // inside beginTransaction / endTransaction
};
