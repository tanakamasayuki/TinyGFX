// The controllers that have to be sent registers of their own before they wake
// up: GC9A01, JD9853 and ILI9342E.
//
// A wrong byte in those tables, or a wrong count, is a black screen on real
// glass and nothing at all anywhere else. So everything init() puts on the bus
// is written out here, and test_ownregs.py holds it against the table in the
// driver's header.
#include <TinyGFX.h>
#include <TinyGFX/BusCapture.h>
#include <TinyGFX/panels/GC9A01_240x240.h>
#include <TinyGFX/panels/ILI9342E_320x240.h>
#include <TinyGFX/panels/JD9853_240x240.h>
#include <tgfx_test.h>

/// Keeps every byte sent: a command as 0x100 + the byte, data as the byte.
class RecordingBus : public TinyGFXBusCapture {
 public:
  RecordingBus(uint16_t* gram, uint16_t w, uint16_t h) : TinyGFXBusCapture(gram, w, h) {}
  void writeCommand(uint8_t cmd) override {
    put((uint16_t)(0x100 | cmd));
    TinyGFXBusCapture::writeCommand(cmd);
  }
  void writeData(const uint8_t* data, size_t len) override {
    for (size_t i = 0; i < len; ++i) put(data[i]);
    TinyGFXBusCapture::writeData(data, len);
  }
  void start() { n = 0; }
  void report(const char* name) const {
    char key[24];
    snprintf(key, sizeof(key), "%s_n", name);
    tgfxReport(key, (long)n);
    for (int i = 0; i < n && i < MAX; ++i) {
      snprintf(key, sizeof(key), "%s_%d", name, i);
      tgfxReport(key, (long)sent[i]);
    }
  }

 private:
  static const int MAX = 400;
  void put(uint16_t v) {
    if (n < MAX) sent[n] = v;
    ++n;
  }
  uint16_t sent[MAX];
  int n = 0;
};

static uint16_t gram[1];
static RecordingBus bus(gram, 1, 1);

static void probe(const char* name, TinyGFXTarget& panel) {
  char key[24];
  bus.start();
  panel.init();
  snprintf(key, sizeof(key), "%s_init", name);
  bus.report(key);
  tgfxReport2(name, "open", (long)bus.txnDepth());
  for (int r = 0; r < 4; ++r) {
    panel.setRotation((uint8_t)r);
    tgfxReport2(name, r == 0 ? "w0" : r == 1 ? "w1" : r == 2 ? "w2" : "w3", (long)panel.width());
    bus.start();
    panel.setWindow(1, 2, 3, 4);
    snprintf(key, sizeof(key), "%s_win%d", name, r);
    bus.report(key);
  }
}

void setup() {
  Serial.begin(115200);
  tgfxTestBegin("ownregs");
  {
    TinyGFXPanelGC9A01_240x240 panel(bus);
    probe("GC9A01", panel);
  }
  {
    TinyGFXPanelJD9853_240x240 panel(bus);
    probe("JD9853", panel);
  }
  {
    TinyGFXPanelILI9342E_320x240 panel(bus);
    probe("ILI9342E", panel);
  }
  tgfxTestDone();
}
void loop() {}
