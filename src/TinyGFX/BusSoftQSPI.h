// TinyGFX - software (bit-banged) QSPI bus (four data lines and no DC)
//
// The same bytes on the wire as TinyGFXBusQSPI, from nothing but pinMode and
// digitalWrite: slow, but it works on every Arduino core. A pin bus: all six pins
// are TinyGFX's.
//
//   #include <TinyGFX/BusSoftQSPI.h>
//   TinyGFXBusSoftQSPI bus(/*sck*/ 2, /*d0*/ 3, /*d1*/ 4, /*d2*/ 5, /*d3*/ 6, /*cs*/ 7);
//
// Without a DC line, every transfer opens with four bytes that say what it is:
// 02h and a command, whose arguments follow on D0 alone, or 32h and the command
// to write pixels, which follow on all four lines.
#pragma once
#include <Arduino.h>

#include "Bus.h"

class TinyGFXBusSoftQSPI : public TinyGFXBus {
 public:
  TinyGFXBusSoftQSPI(int16_t sck, int16_t d0, int16_t d1, int16_t d2, int16_t d3, int16_t cs)
      : _sck(sck), _cs(cs) {
    _d[0] = d0; _d[1] = d1; _d[2] = d2; _d[3] = d3;
  }

  void init() override {
    pinMode(_cs, OUTPUT);
    digitalWrite(_cs, HIGH);
    pinMode(_sck, OUTPUT);
    digitalWrite(_sck, LOW);
    for (uint8_t i = 0; i < 4; ++i) {
      pinMode(_d[i], OUTPUT);
      digitalWrite(_d[i], LOW);
    }
  }

  void endTransaction() override { digitalWrite(_cs, HIGH); }

  void writeCommand(uint8_t cmd) override {
    digitalWrite(_cs, HIGH);  // the one before ends here
    digitalWrite(_cs, LOW);
    onOne(cmd == 0x2C ? 0x32 : 0x02);
    onOne(0);
    onOne(cmd);
    onOne(0);
  }

  void writeData(const uint8_t* data, size_t len) override {
    while (len--) onOne(*data++);
  }

  void writeColor(uint16_t color, uint32_t count) override {
    while (count--) pixel(color);
  }
  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count--) pixel(*data++);
  }

 private:
  void clock() {
    digitalWrite(_sck, HIGH);
    digitalWrite(_sck, LOW);
  }
  void onOne(uint8_t b) {
    for (uint8_t i = 0; i < 8; ++i, b = (uint8_t)(b << 1)) {
      digitalWrite(_d[0], (b & 0x80) ? HIGH : LOW);
      clock();
    }
  }
  /// The upper bits first, and of the four the highest on D3.
  void pixel(uint16_t c) {
    for (uint8_t i = 0; i < 4; ++i, c = (uint16_t)(c << 4)) {
      digitalWrite(_d[3], (c & 0x8000) ? HIGH : LOW);
      digitalWrite(_d[2], (c & 0x4000) ? HIGH : LOW);
      digitalWrite(_d[1], (c & 0x2000) ? HIGH : LOW);
      digitalWrite(_d[0], (c & 0x1000) ? HIGH : LOW);
      clock();
    }
  }

  int16_t _d[4];
  int16_t _sck;
  int16_t _cs;
};
