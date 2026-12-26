// TinyGFX - QSPI bus of the ESP32 family (four data lines and no DC)
//
// For AMOLED panels and the like that are wired with SCK, CS and D0 to D3:
//
//   #include <TinyGFX/BusQSPI.h>
//   TinyGFXBusQSPI bus(/*sck*/ 40, /*d0*/ 41, /*d1*/ 42, /*d2*/ 46, /*d3*/ 45, /*cs*/ 39);
//
// Without a DC line, every transfer opens with four bytes that say what it is:
// 02h and a command, whose arguments follow on D0 alone, or 32h and the command
// to write pixels, which follow on all four lines.
//
// Arduino's SPI has no transfer on four lines, so this one talks to the SPI driver
// of ESP-IDF and owns its pins and its controller. That is not the controller
// `SPI` uses where the chip has another one, so an SD card stays on `SPI`. The
// C3, C6 and the like have only one: there, use one or the other. **Nothing warns
// of an SPIClass on the same controller**: Arduino's SPI does not tell ESP-IDF what
// it uses, and the two disturb each other.
//
// Pixels go out by DMA from two small buffers in turn: one is filled while the
// other is sent. Elsewhere than on an ESP32 use TinyGFXBusSoftQSPI.
#pragma once
#if !defined(ARDUINO_ARCH_ESP32)
#error "TinyGFXBusQSPI is for the ESP32 family. TinyGFXBusSoftQSPI works on every board."
#endif
#include <Arduino.h>
#include <driver/spi_master.h>
#include <soc/soc_caps.h>

#include "Bus.h"

/// Pixels in one transfer. Takes four times as many bytes of RAM.
#ifndef TINYGFX_QSPI_CHUNK
#define TINYGFX_QSPI_CHUNK 1024
#endif

class TinyGFXBusQSPI : public TinyGFXBus {
 public:
#if defined(CONFIG_IDF_TARGET_ESP32) || SOC_SPI_PERIPH_NUM < 3
  static const spi_host_device_t kHost = SPI2_HOST;
#else
  static const spi_host_device_t kHost = SPI3_HOST;
#endif

  TinyGFXBusQSPI(int16_t sck, int16_t d0, int16_t d1, int16_t d2, int16_t d3, int16_t cs,
                 uint32_t freq = 40000000UL, spi_host_device_t host = kHost)
      : _freq(freq), _host(host), _sck(sck), _cs(cs) {
    _d[0] = d0; _d[1] = d1; _d[2] = d2; _d[3] = d3;
  }

  void init() override {
    if (_dev != nullptr) return;
    pinMode(_cs, OUTPUT);
    digitalWrite(_cs, HIGH);
    spi_bus_config_t bus = {};
    bus.data0_io_num = _d[0];
    bus.data1_io_num = _d[1];
    bus.data2_io_num = _d[2];
    bus.data3_io_num = _d[3];
    bus.data4_io_num = bus.data5_io_num = bus.data6_io_num = bus.data7_io_num = -1;
    bus.sclk_io_num = _sck;
    bus.max_transfer_sz = sizeof(_out[0]);
    if (spi_bus_initialize(_host, &bus, SPI_DMA_CH_AUTO) != ESP_OK) return;
    spi_device_interface_config_t dev = {};
    dev.clock_speed_hz = (int)_freq;
    dev.spics_io_num = -1;  // a transfer is several of the driver's
    dev.flags = SPI_DEVICE_HALFDUPLEX;
    dev.queue_size = 1;
    if (spi_bus_add_device(_host, &dev, &_dev) == ESP_OK) return;
    _dev = nullptr;
    spi_bus_free(_host);
  }

  /// After lcd.begin(): did ESP-IDF give it the controller? False when another user of
  /// that driver has it, such as esp_lcd. An SPIClass on the same one is not noticed.
  bool ready() const { return _dev != nullptr; }

  void beginTransaction() override {
    if (_dev != nullptr) spi_device_acquire_bus(_dev, portMAX_DELAY);
  }
  void endTransaction() override {
    finish();
    digitalWrite(_cs, HIGH);
    if (_dev != nullptr) spi_device_release_bus(_dev);
  }

  void writeCommand(uint8_t cmd) override {
    finish();
    digitalWrite(_cs, HIGH);  // the one before ends here
    digitalWrite(_cs, LOW);
    const uint8_t open[4] = {(uint8_t)(cmd == 0x2C ? 0x32 : 0x02), 0, cmd, 0};
    few(open, 4);
  }

  void writeData(const uint8_t* data, size_t len) override {
    while (len > 0) {
      const uint8_t n = len < 4 ? (uint8_t)len : 4;
      few(data, n);
      data += n;
      len -= n;
    }
  }

  void writeColor(uint16_t color, uint32_t count) override {
    finish();
    const uint16_t c = swapped(color);
    const uint32_t most = count < TINYGFX_QSPI_CHUNK ? count : TINYGFX_QSPI_CHUNK;
    for (uint32_t i = 0; i < most; ++i) _out[0][i] = c;
    _next = 1;  // for pixels that follow while this one is on its way
    while (count > 0) {
      const uint32_t n = count < TINYGFX_QSPI_CHUNK ? count : TINYGFX_QSPI_CHUNK;
      many(_out[0], n);
      count -= n;
    }
  }

  void writePixels(const uint16_t* data, uint32_t count) override {
    while (count > 0) {
      const uint32_t n = count < TINYGFX_QSPI_CHUNK ? count : TINYGFX_QSPI_CHUNK;
      uint16_t* out = _out[_next];  // not the one that is on its way
      _next ^= 1;
      for (uint32_t i = 0; i < n; ++i) out[i] = swapped(data[i]);
      many(out, n);
      data += n;
      count -= n;
    }
  }

 private:
  static uint16_t swapped(uint16_t c) { return (uint16_t)((c >> 8) | (c << 8)); }

  /// Up to four bytes on one line, from inside the transfer: no DMA for these.
  void few(const uint8_t* data, uint8_t len) {
    finish();
    _t = {};
    _t.flags = SPI_TRANS_USE_TXDATA;
    _t.length = len * 8U;
    for (uint8_t i = 0; i < len; ++i) _t.tx_data[i] = data[i];
    if (_dev != nullptr) spi_device_polling_transmit(_dev, &_t);
  }

  /// A buffer of pixels on four lines. Returns while it is still being sent.
  void many(const uint16_t* pixels, uint32_t count) {
    finish();
    _t = {};
    _t.flags = SPI_TRANS_MODE_QIO;
    _t.length = count * 16U;
    _t.tx_buffer = pixels;
    _sending = _dev != nullptr && spi_device_polling_start(_dev, &_t, portMAX_DELAY) == ESP_OK;
  }
  void finish() {
    if (_sending) spi_device_polling_end(_dev, portMAX_DELAY);
    _sending = false;
  }

  alignas(4) uint16_t _out[2][TINYGFX_QSPI_CHUNK];
  spi_transaction_t _t = {};
  spi_device_handle_t _dev = nullptr;
  uint32_t _freq;
  spi_host_device_t _host;
  int16_t _d[4];
  int16_t _sck;
  int16_t _cs;
  uint8_t _next = 0;
  bool _sending = false;
};
