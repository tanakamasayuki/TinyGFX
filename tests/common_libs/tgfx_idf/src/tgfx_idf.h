// A stand-in for the SPI driver of ESP-IDF, so that TinyGFXBusQSPI and TinyGFXBusDmaSPI run on the host.
//
// Only what that bus calls, by the names and the rules of Espressif's reference
// ("SPI Master Driver"). What it sends goes out on the pins with digitalWrite, for a
// model of the panel to read.
//
// **A transfer is read from its buffer when it ends, not when it starts**: the worst a
// DMA can do. A bus that writes to a buffer that is still on its way sends the wrong
// thing here, every time and not only now and then. Whatever breaks a rule of the
// driver is counted in tgfxIdf.broken.
//
// Include it before the bus: it is what makes <driver/spi_master.h> be found.
#pragma once
#include <Arduino.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

typedef int esp_err_t;
// The host core has some of these.
#ifndef ESP_OK
#define ESP_OK 0
#endif
#ifndef ESP_ERR_INVALID_STATE
#define ESP_ERR_INVALID_STATE 0x103
#endif
#ifndef portMAX_DELAY
#define portMAX_DELAY 0xFFFFFFFFUL
#endif

enum spi_host_device_t { SPI1_HOST = 0, SPI2_HOST = 1, SPI3_HOST = 2 };
enum { SPI_DMA_CH_AUTO = 3 };

#define SPI_DEVICE_HALFDUPLEX (1 << 4)
#define SPI_TRANS_MODE_QIO (1 << 1)
#define SPI_TRANS_USE_TXDATA (1 << 3)

struct spi_bus_config_t {
  int data0_io_num, data1_io_num, data2_io_num, data3_io_num;
  int data4_io_num, data5_io_num, data6_io_num, data7_io_num;
  int sclk_io_num;
  int max_transfer_sz;
  uint32_t flags;
};
struct spi_device_interface_config_t {
  uint8_t mode;
  int clock_speed_hz;
  int spics_io_num;
  uint32_t flags;
  int queue_size;
};
struct spi_transaction_t {
  uint32_t flags;
  size_t length;  // in bits
  union {
    const void* tx_buffer;
    uint8_t tx_data[4];
  };
};

struct TgfxIdf {
  spi_bus_config_t bus = {};
  spi_device_interface_config_t dev = {};
  spi_host_device_t host = SPI1_HOST;
  bool started = false, added = false, acquired = false;
  spi_transaction_t* going = nullptr;
  uint8_t was[8192];  // what the buffer held when the transfer started

  // Those of spi_device_queue_trans(). Each is sent when its result is fetched, the latest it can be.
  static const int kMost = 8;
  spi_transaction_t* queued[kMost];
  uint8_t* held[kMost];
  int waiting = 0;
  const void* beyond = nullptr;  // memory from here on, up to beyondEnd, is out of reach of DMA
  const void* beyondEnd = nullptr;

  bool noDevice = false;  // let spi_bus_add_device() fail
  long overwritten = 0;  // buffers that changed on their way
  long broken = 0;
  long transfers = 0;

  esp_err_t refuse() { ++broken; return ESP_ERR_INVALID_STATE; }

  static const uint8_t* bytes(const spi_transaction_t* t) {
    return (t->flags & SPI_TRANS_USE_TXDATA) ? t->tx_data : (const uint8_t*)t->tx_buffer;
  }

  esp_err_t start(spi_transaction_t* t) {
    const size_t len = t->length / 8;
    if (!added || !acquired || going != nullptr || waiting) return refuse();
    if (len == 0 || (t->length & 7) || len > (size_t)bus.max_transfer_sz || len > sizeof(was)) return refuse();
    if ((t->flags & SPI_TRANS_USE_TXDATA) && len > 4) return refuse();
    if ((t->flags & SPI_TRANS_MODE_QIO) && !(dev.flags & SPI_DEVICE_HALFDUPLEX)) return refuse();
    memcpy(was, bytes(t), len);
    going = t;
    ++transfers;
    return ESP_OK;
  }

  esp_err_t end() {
    if (going == nullptr) return refuse();
    const size_t len = going->length / 8;
    if (memcmp(was, bytes(going), len)) ++overwritten;
    clockOut(going);
    going = nullptr;
    return ESP_OK;
  }

  esp_err_t queue(spi_transaction_t* t) {
    const size_t len = t->length / 8;
    if (!added || !acquired || going != nullptr || waiting >= dev.queue_size || waiting >= kMost) return refuse();
    if (len == 0 || (t->length & 7) || len > (size_t)bus.max_transfer_sz || len > 32768) return refuse();
    if (!reach(bytes(t)) || ((uintptr_t)bytes(t) & 3)) return refuse();  // would be copied to memory it takes meanwhile
    for (int i = 0; i < waiting; ++i) if (queued[i] == t) return refuse();
    held[waiting] = new uint8_t[len];
    memcpy(held[waiting], bytes(t), len);
    queued[waiting++] = t;
    ++transfers;
    return ESP_OK;
  }
  esp_err_t result(spi_transaction_t** t) {
    if (!waiting) return refuse();
    *t = queued[0];
    if (memcmp(held[0], bytes(*t), (*t)->length / 8)) ++overwritten;
    clockOut(*t);
    delete[] held[0];
    --waiting;
    for (int i = 0; i < waiting; ++i) { queued[i] = queued[i + 1]; held[i] = held[i + 1]; }
    return ESP_OK;
  }
  bool reach(const void* p) const { return p < beyond || p >= beyondEnd; }

  void clockOut(const spi_transaction_t* going) {
    const size_t len = going->length / 8;
    const uint8_t* p = bytes(going);
    const int d[4] = {bus.data0_io_num, bus.data1_io_num, bus.data2_io_num, bus.data3_io_num};
    const bool four = going->flags & SPI_TRANS_MODE_QIO;
    for (size_t i = 0; i < len; ++i) {
      for (int bit = four ? 4 : 7; bit >= 0; bit -= four ? 4 : 1) {
        for (int k = 0; k < (four ? 4 : 1); ++k) digitalWrite((uint8_t)d[k], (p[i] >> (bit + k)) & 1);
        digitalWrite((uint8_t)bus.sclk_io_num, HIGH);
        digitalWrite((uint8_t)bus.sclk_io_num, LOW);
      }
    }
  }
};
inline TgfxIdf tgfxIdf;
typedef TgfxIdf* spi_device_handle_t;

inline esp_err_t spi_bus_initialize(spi_host_device_t host, const spi_bus_config_t* config, int) {
  if (tgfxIdf.started) return ESP_ERR_INVALID_STATE;  // taken, which is no mistake of the bus
  tgfxIdf.host = host;
  tgfxIdf.bus = *config;
  tgfxIdf.started = true;
  return ESP_OK;
}
inline esp_err_t spi_bus_add_device(spi_host_device_t host, const spi_device_interface_config_t* config,
                                    spi_device_handle_t* handle) {
  if (!tgfxIdf.started || tgfxIdf.added || host != tgfxIdf.host) return tgfxIdf.refuse();
  if (tgfxIdf.noDevice) return ESP_ERR_INVALID_STATE;
  tgfxIdf.dev = *config;
  tgfxIdf.added = true;
  *handle = &tgfxIdf;
  return ESP_OK;
}
inline esp_err_t spi_bus_free(spi_host_device_t host) {
  if (!tgfxIdf.started || tgfxIdf.added || host != tgfxIdf.host) return tgfxIdf.refuse();
  tgfxIdf.started = false;
  return ESP_OK;
}
inline esp_err_t spi_device_acquire_bus(spi_device_handle_t dev, uint32_t) {
  if (dev->acquired) return dev->refuse();
  dev->acquired = true;
  return ESP_OK;
}
inline void spi_device_release_bus(spi_device_handle_t dev) {
  if (!dev->acquired || dev->going != nullptr || dev->waiting) dev->refuse();
  dev->acquired = false;
}
inline esp_err_t spi_device_polling_start(spi_device_handle_t dev, spi_transaction_t* t, uint32_t) {
  return dev->start(t);
}
inline esp_err_t spi_device_polling_end(spi_device_handle_t dev, uint32_t) { return dev->end(); }
inline esp_err_t spi_device_polling_transmit(spi_device_handle_t dev, spi_transaction_t* t) {
  const esp_err_t err = dev->start(t);
  return err == ESP_OK ? dev->end() : err;
}
inline esp_err_t spi_device_queue_trans(spi_device_handle_t dev, spi_transaction_t* t, uint32_t) { return dev->queue(t); }
inline esp_err_t spi_device_get_trans_result(spi_device_handle_t dev, spi_transaction_t** t, uint32_t) { return dev->result(t); }
inline bool esp_ptr_dma_capable(const void* p) { return tgfxIdf.reach(p); }
