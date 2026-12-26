// TinyGFX - SPI bus of the ESP32 family that sends by DMA
//
//   #include <TinyGFX/BusDmaSPI.h>
//   TinyGFXBusDmaSPI bus(/*sck*/ 18, /*mosi*/ 23, /*dc*/ 27, /*cs*/ 14);
//
// It works with every panel that TinyGFXBusSPI does. What it is for is
// TinyGFXDmaCanvas (DmaCanvas.h), which draws the next band while this one sends
// the last. Without that, pixels go out from two small buffers of its own in turn.
//
// It talks to the SPI driver of ESP-IDF and owns its pins and its controller, which
// is not the one `SPI` uses where the chip has another. So **nothing else can be on
// the same wires**: an SD card there (M5Stack Core) needs TinyGFXBusSPI. The C3, C6
// and the like have one controller only: there, use either this or `SPI`. Nothing
// warns of an SPIClass on the same controller. Reading back is not possible.
#pragma once
#if !defined(ARDUINO_ARCH_ESP32)
#error "TinyGFXBusDmaSPI is for the ESP32 family. TinyGFXBusSPI works on every board."
#endif
#include <Arduino.h>
#include <driver/spi_master.h>
#include <esp_memory_utils.h>
#include <soc/soc_caps.h>

#include "Bus.h"
#include "DmaSender.h"
#include "FastPin.h"

/// Pixels in each of the bus's own two buffers. Takes four times as many bytes of RAM.
#ifndef TINYGFX_DMA_CHUNK
#define TINYGFX_DMA_CHUNK 512
#endif

class TinyGFXBusDmaSPI : public TinyGFXBus, public TinyGFXDmaSender {
 public:
#if defined(CONFIG_IDF_TARGET_ESP32) || SOC_SPI_PERIPH_NUM < 3
  static const spi_host_device_t kHost = SPI2_HOST;
#else
  static const spi_host_device_t kHost = SPI3_HOST;
#endif

  TinyGFXBusDmaSPI(int16_t sck, int16_t mosi, int16_t dc, int16_t cs = -1, uint32_t freq = 40000000UL,
                   spi_host_device_t host = kHost)
      : _freq(freq), _host(host), _sck(sck), _mosi(mosi), _dc(dc), _cs(cs) {}

  void init() override {
    if (_dev != nullptr) return;
    pinMode(_dc, OUTPUT);
    digitalWrite(_dc, HIGH);
    if (_cs >= 0) pinMode(_cs, OUTPUT);
    select(false);
    spi_bus_config_t bus = {};
    bus.data0_io_num = _mosi;
    bus.data1_io_num = bus.data2_io_num = bus.data3_io_num = -1;
    bus.data4_io_num = bus.data5_io_num = bus.data6_io_num = bus.data7_io_num = -1;
    bus.sclk_io_num = _sck;
    bus.max_transfer_sz = kMost * 2;
    if (spi_bus_initialize(_host, &bus, SPI_DMA_CH_AUTO) != ESP_OK) return;
    spi_device_interface_config_t dev = {};
    dev.clock_speed_hz = (int)_freq;
    dev.spics_io_num = -1;  // CS stays low over several transfers
    dev.flags = SPI_DEVICE_HALFDUPLEX;
    dev.queue_size = kQueue;
    if (spi_bus_add_device(_host, &dev, &_dev) == ESP_OK) return;
    _dev = nullptr;
    spi_bus_free(_host);
  }

  /// After lcd.begin(): did ESP-IDF give it the controller? False when another user of
  /// that driver has it, such as esp_lcd. An SPIClass on the same one is not noticed.
  bool ready() const { return _dev != nullptr; }

  void beginTransaction() override {
    if (_dev != nullptr) spi_device_acquire_bus(_dev, portMAX_DELAY);
    select(true);
  }
  void endTransaction() override {
    finish();
    select(false);
    if (_dev != nullptr) spi_device_release_bus(_dev);
  }

  void writeCommand(uint8_t cmd) override {
    finish();
    tinygfxSetPin(_dc, LOW);
    few(&cmd, 1);
    tinygfxSetPin(_dc, HIGH);
  }
  void writeData(const uint8_t* data, size_t len) override {
    finish();
    while (len > 0) {
      const uint8_t n = len < 4 ? (uint8_t)len : 4;
      few(data, n);
      data += n;
      len -= n;
    }
  }

  void writeColor(uint16_t color, uint32_t count) override {
    finish();
    const uint32_t most = count < TINYGFX_DMA_CHUNK ? count : TINYGFX_DMA_CHUNK;
    for (uint32_t i = 0; i < most; ++i) _out[0][i] = color;
    swapBytes(_out[0], most);
    _next = 1;  // for pixels that follow while this one is on its way
    while (count > 0) {
      const uint32_t n = count < TINYGFX_DMA_CHUNK ? count : TINYGFX_DMA_CHUNK;
      queue(_out[0], n);  // the same buffer over and over: nothing to wait for
      count -= n;
    }
  }

  /// `data` is copied: it is the caller's again when this returns.
  void writePixels(const uint16_t* data, uint32_t count) override { copy(data, count, true); }

  /// See DmaSender.h.
  void sendInPlace(uint16_t* data, uint32_t count) override {
    finish();
    // PSRAM and the like cannot be sent from; then they are copied.
    if (!esp_ptr_dma_capable(data)) { copy(data, count, false); return; }
    while (count > 0) {
      const uint32_t n = count < kMost ? count : kMost;
      if (!queue(data, n)) { copy(data, n, false); finish(); }
      data += n;
      count -= n;
    }
  }
  void finish() override { while (_going > 0) collect(); }

 private:
  static const uint32_t kMost = 16000;  // pixels in one transfer; an S3 or a C3 can do 32,768 bytes
  static const uint8_t kQueue = 4;

  void select(bool on) { if (_cs >= 0) tinygfxSetPin(_cs, on ? LOW : HIGH); }

  void copy(const uint16_t* data, uint32_t count, bool swap) {
    while (count > 0) {
      const uint32_t n = count < TINYGFX_DMA_CHUNK ? count : TINYGFX_DMA_CHUNK;
      while (_going > 1) collect();  // the other one may still be on its way
      uint16_t* out = _out[_next];
      _next ^= 1;
      for (uint32_t i = 0; i < n; ++i) out[i] = data[i];
      if (swap) swapBytes(out, n);
      queue(out, n);
      data += n;
      count -= n;
    }
  }

  /// Up to four bytes, when nothing is on its way. No DMA for these.
  void few(const uint8_t* data, uint8_t len) {
    spi_transaction_t t = {};
    t.flags = SPI_TRANS_USE_TXDATA;
    t.length = len * 8U;
    for (uint8_t i = 0; i < len; ++i) t.tx_data[i] = data[i];
    if (_dev != nullptr) spi_device_polling_transmit(_dev, &t);
  }

  bool queue(const uint16_t* pixels, uint32_t count) {
    if (_dev == nullptr) return true;  // nowhere to send it
    if (_going == kQueue) collect();
    spi_transaction_t& t = _t[_slot];
    t = {};
    t.length = count * 16U;
    t.tx_buffer = pixels;
    if (spi_device_queue_trans(_dev, &t, portMAX_DELAY) != ESP_OK) return false;
    _slot = (uint8_t)((_slot + 1) % kQueue);
    ++_going;
    return true;
  }
  void collect() {  // the oldest
    spi_transaction_t* done;
    spi_device_get_trans_result(_dev, &done, portMAX_DELAY);
    --_going;
  }

  alignas(4) uint16_t _out[2][TINYGFX_DMA_CHUNK];
  spi_transaction_t _t[kQueue] = {};
  spi_device_handle_t _dev = nullptr;
  uint32_t _freq;
  spi_host_device_t _host;
  int16_t _sck;
  int16_t _mosi;
  int16_t _dc;
  int16_t _cs;
  uint8_t _next = 0;
  uint8_t _slot = 0;
  uint8_t _going = 0;
};
