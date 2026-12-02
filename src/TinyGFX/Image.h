// TinyGFX - images
//
// **There is more than one format.** Which encoding is smallest depends on the
// picture, so the converter tries them all and picks one; this header holds
// the decoders. docs/IMAGES.md has the measurements, and docs/DESIGN.md the
// reasoning.
//
// **The sketch never declares which format it uses.** A generated .h points
// at its own ops, so **only the decoders of the formats in use are linked**
// (this header defines all of them, and the unused ones cost 0 bytes -
// measured). The same mechanism as TinyGFXFontOps for fonts.
//
//   #include <TinyGFX/Image.h>
//   #include "my_icon.h"          // generated; points at its own ops
//   lcd.drawImage(&myIconRef, 10, 10);
//
// Choosing a format is the converter's job, not the user's. But **if you use
// several images, convert them together** - a decoder is paid for once per
// format, so picking the smallest for each image on its own scatters them
// across formats and costs more.
#pragma once
#include <stdint.h>

#include "Font.h"   // tinygfx_rd8 / tinygfx_rd16 / TINYGFX_FONT_PROGMEM
#include "Gfx.h"

/// A generated header checks this to see that the decoders were included first.
///
/// **It is not a compatibility number, and nothing compares its value.** There
/// is no need to: a generated header names its types and symbols, so **a
/// mismatch is caught by C++ first** (measured, CH32V003):
///
///   | Change on the generated side | What the compiler says                      |
///   | uses an unknown format       | 'tinygfxImageRlepal9Ops' was not declared   |
///   | CellImage gained a field     | too many initializers for 'const CellImage' |
///   | this include was forgotten   | 'CellImage' does not name a type            |
///
/// **A number can be forgotten when it should be bumped; a name cannot.** The
/// one change C++ cannot see is swapping two fields of the same type, so
/// **when that happens, rename the type** (`CellImage` -> `CellImage2`). It
/// then fails the same way as the third row above.
#define TINYGFX_IMAGE_SPEC_VERSION 1
#define TINYGFX_IMAGE_PROGMEM TINYGFX_FONT_PROGMEM

/// One image. **The format is not recorded here** - the ops pointer says it.
///
/// The same idea as CellFont expressing "contiguous / sparse" and "fixed /
/// proportional" by whether a pointer is null. Carrying a format tag and
/// branching on it at run time would link the branches nobody takes.
struct CellImage {
  const void* data;         ///< pixel data
  const uint16_t* palette;  ///< NULL means direct colour
  uint16_t width;
  uint16_t height;
  uint16_t dataLen;         ///< size of data in bytes; the RLE decoders stop on it
  /// The transparent value: a colour for direct colour, an index for a
  /// palette. Ignored when `hasTransparent` is 0.
  ///
  /// **Unlike the format, this is checked at run time.** The format is carried
  /// by the ops pointer so unused decoders drop, yet transparency is a run-time
  /// check, because measuring made no real difference (CH32V003, rlepal4):
  ///
  ///   |                     | opaque only | transparent only | both |
  ///   | checked at run time |         576 |              576 |  784 |
  ///   | split by ops        |         544 |              560 |  796 |
  ///
  /// **Within 32 bytes whichever way it is used.** Splitting wins slightly when
  /// all images are alike, the run-time check when they are mixed. The gap is
  /// small, so the side that needs only one decoder was taken.
  ///
  /// The check itself costs, depending on format and MCU: direct colour
  /// +32 to 66, RLE +24 to 54. **In 1bpp a 0 bit is already transparent**, so
  /// this value is not looked at.
  uint16_t transparent;
  uint8_t paletteCount;
  uint8_t hasTransparent;
};

/// The entry point for one format. The same shape as TinyGFXFontOps for fonts.
struct TinyGFXImageOps {
  void (*draw)(TinyGFX& gfx, const CellImage* img, int16_t x, int16_t y);
};

/// What a sketch passes to drawImage().
struct TinyGFXImageRef {
  const CellImage* image;
  const TinyGFXImageOps* ops;
};

namespace tinygfx_image {

/// Reads an image's header. It sits behind PROGMEM, so it is fetched once
/// rather than re-read on every access.
struct Head {
  const uint8_t* data;
  const uint16_t* palette;
  int16_t w;
  int16_t h;
  uint16_t len;
  uint16_t transparent;
  bool hasTransparent;
};

inline Head head(const CellImage* im) {
  Head d;
  d.data = (const uint8_t*)tinygfx_rdptr(&im->data);
  d.palette = (const uint16_t*)tinygfx_rdptr(&im->palette);
  d.w = (int16_t)tinygfx_rd16(&im->width);
  d.h = (int16_t)tinygfx_rd16(&im->height);
  d.len = tinygfx_rd16(&im->dataLen);
  d.transparent = tinygfx_rd16(&im->transparent);
  d.hasTransparent = tinygfx_rd8(&im->hasTransparent) != 0;
  return d;
}

/// Where an RLE walk is. **Row and column are carried along.**
///
/// Deriving the row from a running position as `pos / w` would be simpler,
/// but **division is expensive.** The CH32V003 is rv32ec with no divide
/// instruction, and AVR is 8-bit, so a 32-bit divide becomes a software
/// routine. Adding one each time a row is crossed is all it takes, so no
/// division is needed.
struct Cursor {
  int16_t row;
  int16_t col;
};

/// Fills without crossing a row boundary, advancing the cursor. Shared by the
/// RLE decoders.
inline void emitRun(TinyGFX& g, int16_t x, int16_t y, int16_t w, int16_t h,
                    Cursor& c, int16_t len, uint16_t color, bool skip) {
  while (len > 0 && c.row < h) {
    int16_t run = (int16_t)(w - c.col);
    if (run > len) run = len;
    if (!skip) {
      g.writeFillRect((int16_t)(x + c.col), (int16_t)(y + c.row), run, 1, color);
    }
    c.col = (int16_t)(c.col + run);
    if (c.col >= w) { c.col = 0; ++c.row; }
    len = (int16_t)(len - run);
  }
}

// ---- 1bpp ---------------------------------------------------------------
//
// Horizontal and vertical packing differ only in the one line that extracts
// a bit, so they share one function. **The direction is a constant at the
// call site** (the generated header knows its format), so the compiler
// specialises it and drops the unused side. Measured: using only one costs
// only that one, and it is 156 bytes smaller than two separate functions.
inline void drawBitmap1(TinyGFX& g, const CellImage* im, int16_t x, int16_t y, bool vert) {
  const Head d = head(im);
  if (d.data == nullptr || d.w <= 0 || d.h <= 0) return;
  const uint16_t fg = (d.palette != nullptr) ? tinygfx_rd16(&d.palette[1]) : 0xFFFF;
  const int16_t bpr = (int16_t)((d.w + 7) >> 3);
  g.startWrite();
  for (int16_t r = 0; r < d.h; ++r) {
    const uint8_t* s = vert ? (d.data + (int32_t)(r >> 3) * d.w)
                            : (d.data + (int32_t)r * bpr);
    const uint8_t sh = (uint8_t)(r & 7);
    int16_t runStart = 0;
    bool cur = vert ? (((tinygfx_rd8(s) >> sh) & 1) != 0)
                    : (((tinygfx_rd8(s) >> 7) & 1) != 0);
    for (int16_t c = 1; c < d.w; ++c) {
      const bool on = vert ? (((tinygfx_rd8(&s[c]) >> sh) & 1) != 0)
                           : (((tinygfx_rd8(&s[c >> 3]) >> (7 - (c & 7))) & 1) != 0);
      if (on != cur) {
        if (cur) {
          g.writeFillRect((int16_t)(x + runStart), (int16_t)(y + r),
                     (int16_t)(c - runStart), 1, fg);
        }
        runStart = c;
        cur = on;
      }
    }
    if (cur) {
      g.writeFillRect((int16_t)(x + runStart), (int16_t)(y + r),
                 (int16_t)(d.w - runStart), 1, fg);
    }
  }
  g.endWrite();
}
inline void drawBitmap1H(TinyGFX& g, const CellImage* im, int16_t x, int16_t y) {
  drawBitmap1(g, im, x, y, false);
}
inline void drawBitmap1V(TinyGFX& g, const CellImage* im, int16_t x, int16_t y) {
  drawBitmap1(g, im, x, y, true);
}

// ---- RLE ----------------------------------------------------------------

/// One length byte plus two colour bytes. For pictures with many colours and
/// flat areas.
inline void drawRle565(TinyGFX& g, const CellImage* im, int16_t x, int16_t y) {
  const Head d = head(im);
  if (d.data == nullptr || d.w <= 0 || d.h <= 0) return;
  Cursor c = {0, 0};
  g.startWrite();
  for (uint16_t i = 0; i + 2 < d.len && c.row < d.h; i += 3) {
    const uint16_t col = (uint16_t)((tinygfx_rd8(&d.data[i + 1]) << 8) |
                                    tinygfx_rd8(&d.data[i + 2]));
    const bool skip = d.hasTransparent && col == d.transparent;
    emitRun(g, x, y, d.w, d.h, c, tinygfx_rd8(&d.data[i]), col, skip);
  }
  g.endWrite();
}

/// One byte holds a length (upper 4 bits, 1..16) and a palette index (lower
/// 4 bits). **For UI art this is often the smallest.**
inline void drawRlePal4(TinyGFX& g, const CellImage* im, int16_t x, int16_t y) {
  const Head d = head(im);
  if (d.data == nullptr || d.palette == nullptr || d.w <= 0 || d.h <= 0) return;
  const uint8_t palCount = tinygfx_rd8(&im->paletteCount);
  Cursor c = {0, 0};
  g.startWrite();
  for (uint16_t i = 0; i < d.len && c.row < d.h; ++i) {
    const uint8_t b = tinygfx_rd8(&d.data[i]);
    // **The index never leaves the palette.** Even with a broken header or
    // hand-written data, nothing outside the array is read. Without this a
    // read such as `pal[15]` goes straight through (this actually happened).
    uint8_t idx = (uint8_t)(b & 0x0F);
    if (idx >= palCount) idx = 0;
    const bool skip = d.hasTransparent && idx == (uint8_t)d.transparent;
    emitRun(g, x, y, d.w, d.h, c, (int16_t)((b >> 4) + 1),
            tinygfx_rd16(&d.palette[idx]), skip);
  }
  g.endWrite();
}

// ---- raw RGB565 --------------------------------------------------------

/// Pixel `c` of a raw565 row. Big endian, read through tinygfx_rd8 so the
/// data may sit in PROGMEM.
inline uint16_t px(const uint8_t* row, int16_t c) {
  return (uint16_t)(((uint16_t)tinygfx_rd8(&row[c * 2]) << 8) | tinygfx_rd8(&row[c * 2 + 1]));
}


/// For pictures that do not compress, such as photographs. **On the reference
/// board a 64x64 is 8 KB, which is not realistic** - this is for roomier
/// targets such as the ESP32.
///
/// This one does not go through fillRect, and that is the whole point.
///
/// Every other decoder here emits runs, and a run through fillRect costs one
/// window (CASET + RASET + RAMWR = 11 bytes) plus the pixels. That is the
/// right trade when runs are long, which is exactly what an RLE format
/// guarantees. raw565 guarantees the opposite: a photograph has runs of one.
/// Measured on a 32x32 of pure noise, the run form sent **3,072 commands for
/// 1,024 pixels** - 13 bytes a pixel to move a 2,048-byte image.
///
/// So this opens one window per span and streams into it. Same picture, and
/// the same 32x32 costs one window a row.
///
/// A span ends where a transparent pixel starts, because a window has to be
/// filled completely once it is open - skipping a pixel inside one would shift
/// everything after it. With no transparent colour the span is the whole row.
///
/// The window path does not clip, so the clipping is done here, against
/// g.clipX0() and friends.
inline void drawRaw565(TinyGFX& g, const CellImage* im, int16_t x, int16_t y) {
  const Head d = head(im);
  if (d.data == nullptr || d.w <= 0 || d.h <= 0) return;
  // The surviving column span. The same for every row, so it is found once.
  //
  // In 32 bits, because clipX0 - x overflows int16_t for coordinates that are
  // still perfectly legal to pass: x = -32768 makes the difference 32768.
  // Taking coordinates from outside the screen and clipping them is part of
  // the contract (see TinyGFX::fillRect). Both are back inside int16_t by the
  // time they are used, because the clip rectangle is.
  int32_t c0 = 0;
  int32_t c1 = (int32_t)d.w - 1;
  if ((int32_t)x + c0 < g.clipX0()) c0 = (int32_t)g.clipX0() - x;
  if ((int32_t)x + c1 > g.clipX1()) c1 = (int32_t)g.clipX1() - x;
  if (c0 > c1 || c1 < 0 || c0 >= (int32_t)d.w) return;
  g.startWrite();
  for (int16_t r = 0; r < d.h; ++r) {
    const int32_t py32 = (int32_t)y + r;
    if (py32 < g.clipY0() || py32 > g.clipY1()) continue;
    const int16_t py = (int16_t)py32;
    const uint8_t* s = d.data + (int32_t)r * d.w * 2;
    int16_t c = (int16_t)c0;
    const int16_t cEnd = (int16_t)c1;
    while (c <= cEnd) {
      uint16_t col = px(s, c);
      if (d.hasTransparent && col == d.transparent) { ++c; continue; }
      // How far the opaque span reaches.
      int16_t e = (int16_t)(c + 1);
      while (e <= cEnd) {
        const uint16_t n = px(s, e);
        if (d.hasTransparent && n == d.transparent) break;
        ++e;
      }
      g.setAddrWindow((int16_t)(x + c), py, (int16_t)(e - c), 1);
      // Equal neighbours still collapse into one writeColor - free here, and
      // it is what makes a flat area cheap without a second code path.
      uint16_t cur = col;
      uint16_t run = 1;
      for (int16_t i = (int16_t)(c + 1); i < e; ++i) {
        const uint16_t n = px(s, i);
        if (n == cur) { ++run; continue; }
        g.writeColor(cur, run);
        cur = n;
        run = 1;
      }
      g.writeColor(cur, run);
      c = e;
    }
  }
  g.endWrite();
}

}  // namespace tinygfx_image

// A generated header points at one of these. **Only the ones pointed at are linked.**
static const TinyGFXImageOps tinygfxImageBitmap1hOps = {&tinygfx_image::drawBitmap1H};
static const TinyGFXImageOps tinygfxImageBitmap1vOps = {&tinygfx_image::drawBitmap1V};
static const TinyGFXImageOps tinygfxImageRle565Ops = {&tinygfx_image::drawRle565};
static const TinyGFXImageOps tinygfxImageRlepal4Ops = {&tinygfx_image::drawRlePal4};
static const TinyGFXImageOps tinygfxImageRaw565Ops = {&tinygfx_image::drawRaw565};
