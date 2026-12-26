// TinyGFX - software (bit-banged) SPI bus
//
// Needs nothing but pinMode and digitalWrite (on an AVR and on a CH32 of up to
// 48 MHz it writes the pins' registers: FastPin.h), so it works on cores that
// ship no SPI library at all, or where SPI will not link for the target
// variant (the CH32V003 cores, for instance). It is slow, but it is the one
// bus that works on every Arduino core.
//
// **A pin bus, so the pins are TinyGFX's** - the opposite of TinyGFXBusSPI,
// where you hand over a peripheral you already began and TinyGFX only drives
// DC and CS. Here all four pins are made outputs and driven from here, so
// nothing else may use them (docs/GLOSSARY.md).
//
// "Soft" means TinyGFX does the bit-banging. It does not mean TinyGFXBusSPI is
// necessarily hardware: that one takes whatever the core calls SPI, and
// whether the core implements it in hardware is not something TinyGFX can see
// or needs to.
#pragma once
#include <Arduino.h>

#include "Bus.h"
#include "FastPin.h"

class TinyGFXBusSoftSPI : public TinyGFXBus {
 public:
  TinyGFXBusSoftSPI(int16_t sck, int16_t mosi, int16_t dc, int16_t cs = -1)
      : _sck(sck), _mosi(mosi), _dc(dc), _cs(cs) {}

  void init() override {
    pinMode(_sck, OUTPUT);
    pinMode(_mosi, OUTPUT);
    pinMode(_dc, OUTPUT);
    digitalWrite(_sck, LOW);
    digitalWrite(_mosi, LOW);
    digitalWrite(_dc, HIGH);
    if (_cs >= 0) {
      pinMode(_cs, OUTPUT);
      digitalWrite(_cs, HIGH);
    }
  }

  void beginTransaction() override {
    if (_cs >= 0) digitalWrite(_cs, LOW);
  }
  void endTransaction() override {
    if (_cs >= 0) digitalWrite(_cs, HIGH);
  }

  /// Cannot read: this bus is never told a MISO pin, so there is no wire.
  /// Use TinyGFXBusSPI when you need read-back.
  /// It is left empty rather than pure so that __cxa_pure_virtual stays out
  /// of the build (same reason as Bus.h).
  void readSequence(const uint8_t* script, uint8_t scriptLen, uint8_t dummy, uint8_t* buf,
                    size_t len) override {
    (void)script;
    (void)scriptLen;
    (void)dummy;
    (void)buf;
    (void)len;
  }

  void writeCommand(uint8_t cmd) override {
    digitalWrite(_dc, LOW);
    Wires(*this).send(cmd);
    digitalWrite(_dc, HIGH);
  }

  void writeData(const uint8_t* data, size_t len) override {
    const Wires w(*this);
    while (len--) w.send(*data++);
  }

  void writeColor(uint16_t color, uint32_t count) override {
    const uint8_t hi = (uint8_t)(color >> 8);
    const uint8_t lo = (uint8_t)color;
    const Wires w(*this);
    while (count--) { w.send(hi); w.send(lo); }
  }

  void writePixels(const uint16_t* data, uint32_t count) override {
    const Wires w(*this);
    while (count--) {
      const uint16_t c = *data++;
      w.send((uint8_t)(c >> 8));
      w.send((uint8_t)c);
    }
  }

 private:
  /// Clock and data, looked up once for a whole run of bytes.
  struct Wires {
    explicit Wires(const TinyGFXBusSoftSPI& bus) : sck(bus._sck), mosi(bus._mosi) {}
    void send(uint8_t b) const {
      // The bit changes as the clock falls; the work of the loop is done while
      // it is high, which makes that long enough without a wait.
      for (uint8_t i = 0; i < 8; ++i) {
        sck.low();
        if (b & 0x80) mosi.high();
        else mosi.low();
        sck.high();
        b = (uint8_t)(b << 1);
      }
      sck.low();
    }
    TinyGFXFastPin sck;
    TinyGFXFastPin mosi;
  };

  int16_t _sck;
  int16_t _mosi;
  int16_t _dc;
  int16_t _cs;
};
