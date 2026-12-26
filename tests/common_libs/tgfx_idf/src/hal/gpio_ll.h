// Stand-in for ESP-IDF's hal/gpio_ll.h: a pin set through its register is seen by
// whoever watches digitalWrite().
#pragma once
#include <Arduino.h>
#include <soc/gpio_struct.h>
#ifndef digitalPinToGPIONumber
#define digitalPinToGPIONumber(pin) (pin)
#endif
static inline void gpio_ll_set_level(gpio_dev_t*, uint32_t pin, uint32_t level) { digitalWrite((uint8_t)pin, level ? HIGH : LOW); }
