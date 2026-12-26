// TinyGFX - pins written through their registers instead of digitalWrite()
//
// digitalWrite() looks the pin up, checks it and stops its PWM on every call.
// The buses do that once, with pinMode() and digitalWrite() in init(); after
// that only the level changes. This is used only where it was worth its size
// for what it saves; everywhere else it is digitalWrite().
#pragma once
#include <Arduino.h>

#if defined(ARDUINO_ARCH_ESP32)
#include <hal/gpio_ll.h>
#include <soc/gpio_struct.h>
#endif

/// DC and CS of a hardware bus: a few times per command.
inline void tinygfxSetPin(int16_t pin, uint8_t level) {
#if defined(ARDUINO_ARCH_ESP32)
  gpio_ll_set_level(&GPIO, (uint32_t)digitalPinToGPIONumber(pin), level);
#else
  digitalWrite(pin, level);
#endif
}

/// A line of a software bus, written for every bit. The constructor looks the
/// pin up, so make one before a loop, not in it.
#if defined(ARDUINO_ARCH_CH32RV) && CH32RV_GPIO_PORT_WIDTH <= 16 && F_CPU <= 48000000L
// Not on a faster chip: there the clock would be shorter than panels take.
// OUTDR, and after it BSHR (sets) and BCR (clears): no other pin is touched.
class TinyGFXFastPin {
 public:
  explicit TinyGFXFastPin(int16_t pin)
      : _out(portOutputRegister(digitalPinToPort(pin))), _mask(digitalPinToBitMask(pin)) {}
  void high() const { _out[1] = _mask; }
  void low() const { _out[2] = _mask; }

 private:
  volatile uint32_t* _out;
  uint32_t _mask;
};
#elif defined(ARDUINO_ARCH_AVR)
// An interrupt may write another pin of the same port, so it is held off.
class TinyGFXFastPin {
 public:
  explicit TinyGFXFastPin(int16_t pin)
      : _out(portOutputRegister(digitalPinToPort(pin))), _mask(digitalPinToBitMask(pin)) {}
  __attribute__((always_inline)) void high() const {
    const uint8_t s = SREG;
    cli();
    *_out |= _mask;
    SREG = s;
  }
  __attribute__((always_inline)) void low() const {
    const uint8_t s = SREG;
    cli();
    *_out &= (uint8_t)~_mask;
    SREG = s;
  }

 private:
  volatile uint8_t* _out;
  uint8_t _mask;
};
#else
class TinyGFXFastPin {
 public:
  explicit TinyGFXFastPin(int16_t pin) : _pin(pin) {}
  void high() const { digitalWrite(_pin, HIGH); }
  void low() const { digitalWrite(_pin, LOW); }

 private:
  int16_t _pin;
};
#endif
