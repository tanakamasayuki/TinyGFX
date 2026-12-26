# API リファレンス

> English: [API.md](API.md)

TinyGFX の公開 API と、それぞれを使うと増えるフラッシュの量（値札）です。
使い方の説明は [GUIDE_BEGINNER.ja.md](GUIDE_BEGINNER.ja.md) と [GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md) にあります。

## 値札

**呼ばなかった API は 1 バイトも載りません。** ヘッダだけのライブラリで、描画のクラスに
仮想関数が無いので、呼ばれなかった関数はコンパイラが消します。

CH32V003（`-Os`）で、バス・パネル・`fillRect` まで載った状態（2,228 B）からの増分です。

| API | 増分（B） | |
| --- | ---: | --- |
| `setRotation` | 32 | パネルの設定を変えるだけ |
| `setClipRect` / `resetClipRect` | 80 | |
| `drawPixel` | 96 | 1x1 の `fillRect` |
| `drawFastHLine` / `drawFastVLine` | 96 | |
| `fillScreen` / `clear` | 112 | `fillRect` の別名 |
| `drawRect` | 112 | |
| `drawLine` | 192 | |
| `drawBitmap`（1bpp） | 256 | |
| `pushImage` | 280 | |
| `fillCircle` | 288 | |
| `drawCircle` | 288 | |
| `fillTriangle` | 288 | |
| `fillRoundRect` | 320 | |
| `drawRoundRect` | 368 | 角を 4 つ別々に描くので、塗りより大きい |
| `drawTriangle` | 496 | |
| `pushImage`（透過色あり） | 504 | |
| 文字（`drawChar` / `drawString` / `textWidth`） | 992〜1,472 | UTF-8 の読み取り 176 B を含む |
| `TinyGFXPrint` の `print(long)` | +448 | 文字の上に |
| `print(float)` | +784 | 文字の上に。下記 |

**足し算にはなりません。** どれも `fillRect` の上に作られていて、互いにコードを共有します。
`drawCircle` と `fillCircle` の両方を使っても 288 + 288 にはならず、`drawString` は
`drawChar` の +256 B で済みます。

**`print(float)` は文字の上に +784 B です**（`print(long)` は +448 B）。小数を出すなら、整数に直して
`v / 100` と `v % 100` を描くほうが小さく済みます。

全部入りの大きさ（空のスケッチからの増分、CH32V003）:

| 使うもの | フラッシュ | RAM |
| --- | ---: | ---: |
| バス + パネル + `fillScreen` | +1,432 | +52 |
| + 矩形・点・水平垂直線 | +1,576 | +52 |
| + 全部の図形 | +3,256 | +56 |
| + 文字 | +4,504 | +80 |
| + `pushImage` | +5,136 | +80 |
| + 帯描画（幅 240 × 1 行） | +6,192 | +632 |
| 文字 + `print`（小数なし） | +5,080 | +96 |
| 文字 + `print`（小数あり） | +5,512 | +96 |

## 約束ごと

### `begin()` の戻り値

```cpp
bool begin();
```

戻り値は**設定が使えるか**です。パネルがつながっているかではありません（SPI のパネルは
応答を返さないので、確かめようがありません）。

`false` になるのは、フレームバッファが `nullptr`・高さが 8 の倍数でない（SSD1306 / SH1106）・寸法が 0、
のようなコンパイラでは見つからない誤りのときだけです。このときは何も送りません。
例外は、返事をするコントローラの付いた IT8951 の電子ペーパーです。返事が無いときも `false` になります。

### 座標は画面の外でもよい

すべての描画 API は、画面やクリップ矩形からはみ出した部分を切り取ります。負の座標も、
`int16_t` の端の値も、極端に大きい幅も受け付けます。

```cpp
lcd.fillRect(-100, -100, 32767, 32767, TFT_RED);   // 画面のぶんだけ塗られる
```

切り取った結果が空なら、何も送りません。

### バスとバッファはスケッチのもの

- TinyGFX は `SPI.begin()` も `Wire.begin()` も呼びません。ピンも選びません。
- バッファに描くパネル（SSD1306 / SH1106、電子ペーパー、AMOLED）のバッファは、スケッチが用意して渡します。
- TinyGFX は動的にメモリを確保しません。

## 描画（`TinyGFX`）

### 基本

| | |
| --- | --- |
| `TinyGFX(TinyGFXTarget& panel)` | |
| `bool begin()` | 上記 |
| `int16_t width()` / `height()` | 回転を反映した大きさ |
| `void setRotation(uint8_t r)` / `uint8_t getRotation()` | 0〜3。1 増えるごとに、絵が時計回りに 90 度回る。1 と 3 は幅と高さが入れ替わる |
| `void startWrite()` / `endWrite()` | バスの転送をまとめる。入れ子にできる（回数を数えている） |
| `static constexpr uint16_t color565(r, g, b)` | 0〜255 の RGB から RGB565 を作る。コンパイル時に計算される |

### 色

| 綴り | 例 | |
| --- | --- | --- |
| `TFT_*` | `TFT_RED` | TFT_eSPI / LovyanGFX と同じ名前。先に定義しているライブラリがあればそちらの値になる |
| `TINYGFX_*` | `TINYGFX_RED` | 常に TinyGFX の値 |

`BLACK` `NAVY` `DARKGREEN` `MAROON` `PURPLE` `OLIVE` `DARKGREY` `BLUE` `GREEN` `CYAN`
`RED` `MAGENTA` `YELLOW` `WHITE` `ORANGE` `PINK` の 16 色。どれもマクロなので 0 バイトです。

SSD1306 / SH1106 では、0 が消灯、それ以外が点灯です。電子ペーパーでは、色の明るさで白・黒・階調が決まります。

### 図形

色はすべて最後の引数（`uint16_t`、RGB565）。座標は `int16_t`。

| | |
| --- | --- |
| `drawPixel(x, y, c)` | |
| `fillRect(x, y, w, h, c)` | ほかの図形のほとんどはこれを通る |
| `fillScreen(c)` / `clear(c = 0)` | 画面全体を塗る |
| `drawFastHLine(x, y, w, c)` / `drawFastVLine(x, y, h, c)` | |
| `drawRect(x, y, w, h, c)` | |
| `drawLine(x0, y0, x1, y1, c)` | |
| `drawCircle(cx, cy, r, c)` / `fillCircle(cx, cy, r, c)` | |
| `drawRoundRect(x, y, w, h, r, c)` / `fillRoundRect(x, y, w, h, r, c)` | `r` は角の半径 |
| `drawTriangle(x0, y0, x1, y1, x2, y2, c)` / `fillTriangle(...)` | |

### クリップ

| | |
| --- | --- |
| `setClipRect(x, y, w, h)` | この矩形の外には描かない |
| `resetClipRect()` / `clearClipRect()` | 解除（2 つは同じもの） |
| `clipX0()` / `clipY0()` / `clipX1()` / `clipY1()` | 今のクリップ矩形（両端を含む）。独自のデコーダを書くとき用 |
| `writeFillRect(x, y, w, h, c)` | `fillRect` のトランザクションを開かない版。`startWrite()` / `endWrite()` の内側で使う（フォントや画像のデコーダ用） |

### 文字

フォントの読み手のヘッダ（`TinyGFX/FontCell.h` か `TinyGFX/FontU8g2.h`）を include します。
フォントの作り方は [FONTS.ja.md](FONTS.ja.md)。

| | |
| --- | --- |
| `setFont(const TinyGFXFontRef*)` / `getFont()` | `setFont` を呼ぶまで文字は描かれない |
| `int16_t drawString(const char* s, x, y)` | 戻り値は描いた幅 |
| `drawCenterString(s, cx, y)` | `cx` を中心に揃える（+116 B。呼ばなければ 0） |
| `drawRightString(s, rx, y)` | 右端を `rx` に揃える（両方使って +232 B） |
| `drawString(s, x, y, w)` / `drawCenterString(s, cx, y, w)` / `drawRightString(s, rx, y, w)` | 幅 `w` の場所に描く。文字が届かない所を、文字の背景色で塗る。変わる値の上書きに使う（呼ばなければ 0）。背景色が無ければ塗らない。`w` より長い文字は切らない |
| `int16_t drawChar(uint16_t cp, x, y)` | 引数は文字コード（Unicode のコードポイント） |
| `int16_t textWidth(const char* s)` | 描いたときの幅 |
| `static uint16_t nextCode(const char*& p)` | UTF-8 を 1 文字読んで `p` を進める |
| `setTextColor(fg)` / `setTextColor(fg, bg)` | 2 引数なら文字の背景も塗る |
| `setTextSize(uint8_t)` / `getTextSize()` | 整数倍の拡大 |
| `setCursor(x, y)` / `getCursorX()` / `getCursorY()` | `TinyGFXPrint` の書き出し位置 |
| `fontHeight()` | 1 行の高さ（`setTextSize` の倍率込み） |
| `getTextLineHeight()` | 1 行の高さ（倍率なし） |
| `getTextAscent()` | 行の上端からベースラインまで（倍率なし） |
| `getTextColor()` / `getTextBgColor()` / `hasTextBg()` | 今の文字色。独自のデコーダを書くとき用 |

- `y` は**行の上端**です。ベースラインではありません。
- 文字列は UTF-8 として読みます。U+FFFF を超える文字は描けません（4 バイトを読み飛ばし、
  U+FFFD として扱います）。壊れた並びも U+FFFD として扱い、終端を越えて読むことはありません。
- フォントに無い文字は U+FFFD（�）で描きます。フォントが U+FFFD を持っていなければ何も描きません。

`TinyGFX/FontCell.h` を include していなければ `tinygfxFontCellOps` が未定義になり、
コンパイルが通りません。似た名前の `TinyGFX/CellFont.h`（型だけ）と `TinyGFX/Font.h`
（`TinyGFXFontRef` など）は `TinyGFX.h` が自動で読み込みます。どちらも 0 バイトです。

### 画像

| | |
| --- | --- |
| `pushImage(x, y, w, h, const uint16_t* data)` | RGB565 を行の順に。AVR では RAM 上の配列のみ |
| `pushImage(x, y, w, h, data, uint16_t transparent)` | その色の画素は飛ばす |
| `drawBitmap(x, y, const uint8_t* bits, w, h, color)` | 1bpp。1 のビットを `color` で描く。PROGMEM に置く |
| `drawImage(const TinyGFXImageRef* img, x, y)` | 変換ツールで作った画像。`TinyGFX/Image.h` が要る |
| `tinygfx_swapBytes565(uint16_t* data, uint32_t count)` | RGB565 のバイト順をその場で入れ替える（+32 B） |

詳しくは [IMAGES.ja.md](IMAGES.ja.md)。

### 窓へ直接送る

| | |
| --- | --- |
| `setAddrWindow(x, y, w, h)` | 書き込む矩形を決める |
| `writeColor(uint16_t c, uint32_t count)` | 同じ色を `count` 個 |
| `writePixels(const uint16_t* data, uint32_t count)` | 画素の並び |

**クリップは効きません。** 画面の中に収まる範囲を自分で保証してください。
`startWrite()` / `endWrite()` で囲んで使います。

## 拡張

### `TinyGFXPrint`（`TinyGFX/Print.h`）

`TinyGFX` に Arduino の `Print` を足したクラスです。`TinyGFX` の代わりに作ります。

```cpp
TinyGFXPrint lcd(panel);
lcd.setCursor(0, 0);
lcd.println("value:");
lcd.println(123);
```

| | |
| --- | --- |
| `print` / `println` | Arduino の `Print` と同じ。`'\n'` で次の行の左端（`setCursor` の x）へ |
| `setTextSize(float)` | 四捨五入して整数倍にする |
| `setTextWrap(bool)` / `getTextWrap()` | `TINYGFX_TEXT_WRAP=1` のときだけ。右端で折り返す（+160 B） |

`printf` は、ボードのコアの `Print` が持っていれば使えます。

### `TinyGFXTileCanvas`（`TinyGFX/TileCanvas.h`）

帯ごとに描いて送る、ちらつき対策（+944 B、RAM は帯のぶん）。

| | |
| --- | --- |
| `TinyGFXTileCanvas(TinyGFXTarget& panel, uint16_t* buffer, uint32_t bufferPixels)` | バッファは幅 × 行数ぶんの画素 |
| `setBuffer(uint16_t* buffer, uint32_t bufferPixels)` | バッファをあとから渡す。ESP32 の PSRAM など、`setup()` に入ってから確保するもの用。`nullptr` なら `render()` は何も描かず `false` を返す |
| `bool begin()` / `setRotation(r)` | パネルの初期化と回転もここで |
| `TinyGFX& gfx()` | フォントや色の設定はここに。`render` をまたいで残る |
| `render(callable)` | `void(TinyGFX&)` で呼べるもの（ラムダなど）を帯の数だけ呼ぶ |
| `render(void (*fn)(TinyGFX&, void*), void* ctx = nullptr)` | 関数ポインタ版 |
| `render(callable, x, y, w, h)` | その範囲だけを描き直して送る。バッファが同じなら、幅が狭いほど 1 帯の行数が増える |
| `render(lcd, callable)` / `render(lcd, callable, x, y, w, h)` | 自分の `lcd`（`TinyGFX` や `TinyGFXPrint`）で帯に描く。フォントと色は直接描画と共通。パネルは `lcd.begin()` で始め、`canvas.begin()` は要らない |
| `setBackgroundColor(c)` / `setAutoClear(bool)` | 各帯を描く前に消す色／消すかどうか |
| `int16_t tileRows()` | 1 帯の行数。バッファが 1 行に足りなければ 0 |

### `TinyGFXDmaCanvas`（`TinyGFX/DmaCanvas.h`）

バッファを 2 枚持つ帯の描画。片方を DMA で送っているあいだに、もう片方へ次の帯を描く。`render()` などは `TinyGFXTileCanvas` と同じ。

```cpp
#include <TinyGFX/BusAsyncSPI.h>     // CH32（ch32-riscv-ug のコア）
#include <TinyGFX/DmaCanvas.h>
TinyGFXBusAsyncSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
uint16_t buffer[240 * 1 * 2];        // 1 行の帯を 2 枚で 960 バイト
TinyGFXDmaCanvas canvas(panel, bus, buffer, 240 * 1 * 2);
```

- `bufferPixels` は 2 枚の合計です。RAM が同じなら、1 帯の行数は `TinyGFXTileCanvas` の半分になります
- ESP32 では `TinyGFXBusDmaSPI bus(/*sck*/ 18, /*mosi*/ 23, /*dc*/ 27, /*cs*/ 14);` を使います
- 全画面を 1 帯にすると、送っているあいだに描くものが無いので、2 枚目が無駄になります
- `setAutoClear(false)` のときは、描く関数で帯の全部を塗ります。前に描いた別の帯が残っているためです
- バッファは普通の RAM に置きます。ESP32 の PSRAM でも動きますが、写してから送るので速くなりません

### `TinyGFXText<Panel>`（`TinyGFX/Text.h`）

モノクロ OLED（SSD1306 / SH1106）に、バッファなしで文字だけを送る `Print`。`TinyGFX` は使わない。
使い方は [GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md#文字だけを出す-tinygfxtext)。

| | |
| --- | --- |
| `TinyGFXText<パネル>(TinyGFXBus& bus)` | パネルは型で渡す（`TinyGFXText<TINYGFX_PANEL>` など） |
| `begin()` | パネルを初期化して全部消す。1 つのパネルに 2 つ置くなら片方だけで呼ぶ |
| `clear()` / `clearLine(uint8_t row)` | 全部／1 行を消す。カーソルはその先頭へ |
| `clearTo(uint8_t col)` | カーソルから `col` 列目の手前までを消す。送るのはその分だけで、右にあるものは残る |
| `clearToEndOfLine()` | カーソルから行末までを消す。カーソルは動かない。反転中なら点灯で埋める |
| `setCursor(uint8_t col, uint8_t row)` | 文字単位の列（5 px）と行（8 px） |
| `setCursorPixel(uint8_t x, uint8_t row)` | ピクセル単位の列と行（8 px） |
| `getCursorX()` / `getCursorY()` | 次の文字のピクセル列と行 |
| `setInverted(bool)` | 反転表示 |
| `setFlip(bool)` | 上下逆さ（パネルのコマンドで回す）。画面を消す |
| `setContrast(uint8_t)` | 明るさ |
| `print` / `println` / `write` | Arduino の `Print`。`'\n'` で次の行、`'\r'` で行の先頭 |
| `kColumns` / `kRows` | 画面に入る文字数と行数 |

| マクロ | 既定 | |
| --- | --- | --- |
| `TINYGFX_TEXT_FIRST` / `TINYGFX_TEXT_LAST` | `0x20` / `0x7E` | 載せる ASCII の範囲（英数字と記号）。空白は範囲の外でも描ける |
| `TINYGFX_TEXT_SYMBOLS` | 0 | 1 で特殊記号 32 字（0x80〜0x9F、`TGFX_SYM_*`）を載せる。`TinyGFXText16` と共通 |

### `TinyGFXText16<Panel>`（`TinyGFX/Text16.h`）

`TinyGFXText` の高さを 2 倍にしたもの。7x14 のフォントを 7x16 のセルで内蔵し、128x64 なら 18 文字 × 4 行。
メンバは `TinyGFXText` と同じで、違うのは次の点だけ。
使い方は [GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md#大きい文字-tinygfxtext16)。

| | |
| --- | --- |
| `setCursor(uint8_t col, uint8_t row)` | 列は 7 px 単位。行は `TinyGFXText` と同じ 8 px 単位で、1 行が 2 行ぶんを使う |
| `clearLine(row)` / `clearTo(col)` / `clearToEndOfLine()` | 2 行ぶんを消す |
| `'\n'` | 2 行下の先頭へ |
| `kRows` | 8 px 単位の行数（128x64 なら 8）。1 行の始まりに使えるのは `kRows - 2` まで |

| マクロ | 既定 | |
| --- | --- | --- |
| `TINYGFX_TEXT16_FIRST` / `TINYGFX_TEXT16_LAST` | `0x20` / `0x7E` | 載せる ASCII の範囲。`TinyGFXText` の範囲とは別 |

### `TinyGFXMemoryTarget`（`TinyGFX/MemoryTarget.h`）

RAM の RGB565 バッファをパネルとして見せます。

| | |
| --- | --- |
| `TinyGFXMemoryTarget(uint16_t* buffer, int16_t w, int16_t h)` | |
| `fillBuffer(color)` | 全体を塗る |
| `uint16_t readPixel(x, y)` | 描いた画素を読む |
| `buffer()` | 渡したバッファ |
| `setBufferRegion(y0, rows)` / `setBufferColumns(x0, cols)` | 画面のうち、バッファが受け持つ行と列。はじめは全部。外に描いたものは捨てられる。独自の帯描画を書くとき用 |
| `bufferY0()` / `bufferRows()` | 今受け持っている行 |
| `setSize(w, h)` | 画面の大きさ。ほかのターゲットに合わせるとき用 |

ふだん使っている `lcd` で描くには、`TinyGFX::setTarget(target)` で描く先を替えます。フォントと色はそのまま使え、戻り値は前の描く先です。
`startWrite()` と `endWrite()` の間では呼べません。クリップ矩形は変わらないので、大きさの違うものに替えたら `resetClipRect()` を呼びます。

```cpp
uint16_t box[32 * 16];
TinyGFXMemoryTarget mem(box, 32, 16);

TinyGFXTarget& was = lcd.setTarget(mem);   // ここから RAM に描く
lcd.resetClipRect();
lcd.fillScreen(TFT_BLACK);
lcd.drawString("12", 0, 0);
lcd.setTarget(was);                        // パネルに戻す
lcd.resetClipRect();
lcd.pushImage(100, 50, 32, 16, box);
```

## パネル

### カラー（ST7789 / ST7735 / ST7796 / ILI9341 / ILI9342 / ILI9342E / GC9A01 / JD9853）

| | バス | |
| --- | --- | --- |
| `setOffset(x, y)` | 触らない | 回転 0 でのガラスの位置 |
| `setGramSize(w, h)` | 触らない | コントローラのメモリの大きさ |
| `setRgbOrder(bool bgr)` | 触らない | 色順。次の `setRotation` で反映 |
| `setMirror(bool mx, bool my)` | 触らない | 鏡像。次の `setRotation` で反映 |
| `invertDisplay(bool)` | 送る | 色の反転 |
| `setSleep(bool)` / `displayOn(bool)` | 送る | |
| `readId(uint8_t out[3])` / `readId4(uint8_t out[4])` | 読む | MISO が要る |
| `readPixels(x, y, w, h, uint16_t* out)` | 読む | 1 画素あたり約 150µs。確認用 |
| `isE()` | 触らない | `TinyGFXDriverILI9342Auto` だけ。`begin()` で調べた結果。ILI9342E なら `true`（[PANEL_TUNING.ja.md](PANEL_TUNING.ja.md#6-つながっているコントローラを調べる)） |

コンストラクタ: `TinyGFXPanel<名前>(TinyGFXBus& bus, int16_t rst = -1)`。
ドライバを直接使うなら `TinyGFXDriverST7789(bus, w, h, rst)` など。

### SSD1306 / SH1106

| | |
| --- | --- |
| `display()` | 変わったページをパネルに送る。呼ぶまで画面は変わらない |
| `render(gfx, draw)` | 帯ごとに消す → `draw(gfx)` → 送る、をくり返して 1 画面描く。`draw` はラムダか関数 |
| `render(gfx, draw, firstPage, pageCount)` | 同じことを `firstPage` から `pageCount` ページ（8 行単位）だけ。範囲の外は送らないので、`TinyGFXText` の文字が残る。1 ページのバッファ専用（ほかのバッファでは何もせず `false` を返す）。画面全体のバッファなら、描いて `display()` で足りる |
| `render(gfx, draw, x, y, w, h)` | ピクセルで指定した範囲だけを描き直す。バッファの大きさも回転も問わない。送るのは範囲がかかる 8 行単位のページ全体。画面全体のバッファでは範囲をクリップで作るので、`draw` の中で `setClipRect` を使わないこと |
| `clearBuffer(bool on = false)` | バッファを消す |
| `setBandPage(int16_t page)` | 帯で描くとき、バッファがどのページを表すか |
| `pushVBitmap(x, y, w, h, const uint8_t* data)` | 縦詰め 1bpp をバッファへそのまま写す。できなければ `false` |
| `setColumnOffset(uint8_t)` | ガラスの横位置 |
| `invertDisplay(bool)` / `setSleep(bool)` / `setContrast(uint8_t)` | すぐに送る |

コンストラクタ: `TinyGFXPanel<名前>(TinyGFXBus& bus, uint8_t* buffer, int16_t bufferPages = 0)`。
`bufferPages` を 0 にすると画面全体（`kBufferBytes` バイト）、1 以上ならそのページ数の帯
（`幅 × bufferPages` バイト）。

### 電子ペーパー

白黒のパネル用です。コントローラごとにヘッダが分かれていて、使い方はどれも同じです。**実機ではまだ確かめていません。**

| ヘッダ | クラス | パネル | 更新の時間（全面 / 速い） | SPI の上限 |
| --- | --- | --- | --- | --- |
| `TinyGFX/DriverSSD1681.h` | `TinyGFXDriverSSD1681` | 1.54 インチ 200x200。GDEH0154D67 / GDEY0154D67 / GDEW0154D67（Waveshare の 1.54inch e-Paper V2、M5Stack CoreInk / AirQ の一部） | 約 2.5 秒 / 1 秒未満 | 20 MHz |
| `TinyGFX/DriverJD79653A.h` | `TinyGFXDriverJD79653A` | 1.54 インチ 200x200。GDEW0154M09（CoreInk / AirQ の残り） | 約 1 秒 / 約 0.3 秒 | 10 MHz |
| `TinyGFX/DriverSSD1677.h` | `TinyGFXDriverSSD1677` | 4.26 インチ 800x480。GDEQ0426T82（Waveshare の 4.26inch e-Paper、M5Stack PaperMono） | 約 1.6 秒 / 約 0.5 秒 | 20 MHz |

CoreInk と AirQ がどちらのパネルかは、外からは分かりません。[`tests/manual/epd/`](../tests/manual/epd/) のスケッチが、調べてシリアルに出します。

| | |
| --- | --- |
| `bool display()` | バッファを送り、全面を点滅させて更新する。更新が始まったら戻る |
| `bool displayFast()` | 点滅なしで、変わった画素だけを動かす。前の絵がうっすら残っていくので、10〜20 回に 1 回は `display()` にする。`begin()` の後の最初の 1 回は、自動で全面更新になる |
| `bool render(gfx, draw)` / `bool renderFast(gfx, draw)` | 白い紙に `draw(gfx)` で描いて、`display()` / `displayFast()` と同じ更新をする。画面より小さいバッファなら、帯の数だけ `draw` を呼び、更新は最後に 1 回 |
| `bool busy()` / `bool waitIdle()` | 更新中か / 終わるまで待つ。`display()` などは自分で待つので、ふつうは要らない |
| `clearBuffer()` | バッファを白にする |
| `bool setSleep(bool)` | `true`: ディープスリープ。**絵は残る**。`false`: 起こす（RST の配線が要る）。その次は全面更新になる |

コンストラクタ: `TinyGFXDriver<名前>(bus, uint8_t* buffer, w, h, busy, rst = -1, bufferRows = 0)`。
バッファは `(幅 + 7) / 8 × 行数` バイトで、画面全体なら 200x200 が 5,000 バイト、800x480 が 48,000 バイト。
小さくするときは、入る行数を `bufferRows` に渡し、`render()` で描きます（200x200 の 8 行なら 200 バイト）。

- 色は明るさで白と黒に分けます。`TFT_BLACK` の字を `TFT_WHITE` に描くのが、紙にインクの見た目です。文字の色の既定は白なので、`lcd.setTextColor(TFT_BLACK)` を忘れずに。赤と青は黒、黄と水色は白になります
- `TinyGFXBusSPI` の速さは、4 つ目の引数で表の上限以下にします（例: `20000000`）
- JD79653A は、更新が終わっても高い電圧を出したままです。次の更新まで間が空くなら `setSleep(true)` にします。SSD1681 と SSD1677 は、更新のたびに自分で切ります
- RST がマイコンではなく I2C のチップなどにつながるボード（PaperMono）では、`rst` を `-1` にします。起こすときは、そのチップで RST を下げて戻してから `setSleep(false)` を呼びます
- 戻り値が `false` なら、BUSY が戻ってきません。配線が違うか、パネルが眠っています

### 電子ペーパー、16 階調（IT8951）

6 インチ以上の電子ペーパーに付いているコントローラです。M5Stack Paper（960x540）や、IT8951 のボードが付いたパネルで使います。
白黒のものと呼び方はほぼ同じで、灰色が出せ、画面の一部だけを更新できます。**実機ではまだ確かめていません。**

```cpp
#include <SPI.h>
#include <TinyGFX.h>
#include <TinyGFX/DriverIT8951.h>

uint8_t buffer[960 / 2 * 48];   // 48 行の帯: 23,040 バイト
TinyGFXDriverIT8951 panel(SPI, buffer, 960, 540, /*cs*/ 15, /*busy*/ 27, /*rst*/ 23, /*rows*/ 48);
TinyGFX lcd(panel);

void draw(TinyGFX& g) {
  g.fillCircle(200, 200, 80, g.color565(128, 128, 128));   // 灰色の円
}

void setup() {
  SPI.begin(14, 13, 12, -1);    // SCK, MISO, MOSI。MISO も要る
  lcd.begin();
  panel.render(lcd, draw);
}
void loop() {}
```

| | |
| --- | --- |
| `bool render(gfx, draw)` | 白い紙に `draw(gfx)` で描いて、16 階調で出す。点滅する。約 0.45 秒 |
| `bool renderFast(gfx, draw)` | 点滅なしで、白と黒だけで出す。約 0.26 秒。前の絵がうっすら残っていくので、ときどき `render()` にする |
| `bool render(gfx, draw, x, y, w, h)` / `bool renderFast(gfx, draw, x, y, w, h)` | その範囲だけを描いて更新する。外は動かない。`draw` は画面全体を描くときと同じものでよい（パネルの横方向は 8 の倍数に広がるため） |
| `bool display()` / `bool displayFast()` | 画面全体のバッファのときだけ使える。好きなときに描いておいて出す。`displayFast()` は、前に出してから描いた範囲だけを送る |
| `busy()`・`waitIdle()`・`clearBuffer()`・`setSleep(bool)` | 白黒のものと同じ |

コンストラクタ: `TinyGFXDriverIT8951(SPI, uint8_t* buffer, w, h, cs, busy, rst = -1, bufferRows = 0, freq = 20000000)`。
バスのクラスは使わず、`SPI` を直接渡します。`w` は 8 の倍数にします。

バッファは `幅 / 2 × 行数` バイトで、960x540 なら次のとおりです。

| バッファ | 大きさ | 描き方 |
| --- | --- | --- |
| 48 行の帯（`bufferRows` に 48） | 23,040 バイト | `render()` / `renderFast()`。`draw` は 1 画面で 12 回呼ばれる |
| 画面全体（`bufferRows` を省く） | 259,200 バイト | 上に加えて `display()` / `displayFast()`。ESP32 では PSRAM に置く |

- **`begin()` の後の最初の 1 回は、先に画面を白く消します。** 約 2 秒かかります。コントローラは前の絵との差で動かしますが、リセットの後は前の絵を知らないためです
- 色は明るさで 16 段に分けます。`renderFast()` の白と黒の境目は、白黒の電子ペーパーと同じです
- SPI の上限は 24 MHz です。読み出しは、`freq` に関係なく 2 MHz です
- `begin()` が `false` なら、コントローラが答えていません。MISO と BUSY の配線を見てください
- SPI のライブラリが無い CH32V003 では使えません

### AMOLED（CO5300、QSPI）

丸や四角の AMOLED に付いているコントローラです（480x480 まで。M5Stack StopWatch など）。データ線が 4 本の QSPI でつなぎます。
**実機ではまだ確かめていません。**

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusQSPI.h>
#include <TinyGFX/DriverCO5300.h>

uint16_t buffer[468 * 16];      // 16 行の帯: 14,976 バイト
TinyGFXBusQSPI bus(/*sck*/ 40, /*d0*/ 41, /*d1*/ 42, /*d2*/ 46, /*d3*/ 45, /*cs*/ 39);
TinyGFXDriverCO5300 panel(bus, buffer, 468, 468, /*rst*/ -1, /*rows*/ 16);
TinyGFX lcd(panel);

void draw(TinyGFX& g) {
  g.fillCircle(234, 234, 80, TFT_RED);
}

void setup() {
  panel.setOffset(6, 0);        // ガラスの始まる位置。begin() より前に
  lcd.begin();
  panel.render(lcd, draw);
}
void loop() {}
```

**このパネルは、縦も横も 2 画素ずつでしか受け取りません。** 1 画素だけを送れないので、直接は描けません。
帯か画面全体のバッファに描いて送ります。はみ出す分は `render()` が広げるので、奇数の位置を渡しても構いません。

| | |
| --- | --- |
| `bool render(gfx, draw)` | 黒い画面に `draw(gfx)` で描く。帯ごとに描き終えてから送るので、ちらつかない |
| `bool render(gfx, draw, x, y, w, h)` | その範囲だけを描き直す。外は動かない。`draw` は画面全体を描くときと同じものにする |
| `bool display()` | 画面全体のバッファのときだけ使える。好きなときに描いておき、前に出してから変わった範囲を送る |
| `setOffset(x, y)` | コントローラの記憶（480 列）の中で、ガラスが始まる位置。偶数。`begin()` より前に |
| `setRgbOrder(bool bgr)` | 赤と青が逆なら変える。`begin()` より前に |
| `setBrightness(uint8_t)` | 明るさ。0 で消え、255 でいちばん明るい。はじめは 128 |
| `invertDisplay(bool)`・`displayOn(bool)` | 色の反転、表示の入り切り |
| `setSleep(bool)` | `true`: 消して、電流をほとんど使わない。`false`: 戻す。0.12〜0.24 秒かかる |

コンストラクタ: `TinyGFXDriverCO5300(bus, uint16_t* buffer, w, h, rst = -1, bufferRows = 0)`。`w` と `h` は偶数にします。

バッファは `幅 × 行数 × 2` バイトで、468x468 なら次のとおりです。

| バッファ | 大きさ | 描き方 |
| --- | --- | --- |
| 16 行の帯（`bufferRows` に 16） | 14,976 バイト | `render()`。`draw` は 1 画面で 30 回呼ばれる。2 行（1,872 バイト）から使える |
| 画面全体（`bufferRows` を省く） | 438,048 バイト | 上に加えて `display()`。ESP32 では PSRAM に置く |

- バスは、ESP32 なら `TinyGFXBusQSPI`、ほかは `TinyGFXBusSoftQSPI` です（[バス](#バス)）。後ろのほうは遅く、小さい画面向きです
- 1 画面分を送るだけで、40 MHz のとき約 22 ミリ秒かかります（計算値）。`draw` の時間はこれに加わります
- `rst` が `-1` なら、命令でリセットします。RST や電源が I2C のチップにつながるボード（StopWatch）では、`begin()` より前に、そのチップで電源を入れてリセットを解きます
- このパネルからは何も読み返さないので、つながっていなくても `begin()` は `true` です。`false` は、バッファの大きさや、奇数の寸法が原因です
- 大きさ: ESP32-S3 では、普通の SPI の ST7789 より約 18.6 KB 増えます。大半は QSPI の処理です。CH32V003 の `TinyGFXBusSoftQSPI` では、`TinyGFXBusSoftSPI` の ST7789 より約 1.5 KB 増えます。帯のほかに、`TinyGFXBusQSPI` が RAM を約 4 KB 使います

### 共通

| | |
| --- | --- |
| `kWidth` / `kHeight` | パネルヘッダのクラスが持つ寸法（回転 0） |
| `kBufferBytes` | SSD1306 / SH1106 の、画面全体のバッファの大きさ |
| `TINYGFX_PANEL` | include したパネルのクラス名。パネルを 2 枚 include すると消える |

## バス

| クラス | コンストラクタ |
| --- | --- |
| `TinyGFXBusSPI` | `(SPIClass& spi, int16_t dc, int16_t cs = -1, uint32_t freq = 24000000)` |
| `TinyGFXBusSoftSPI` | `(int16_t sck, int16_t mosi, int16_t dc, int16_t cs = -1)` |
| `TinyGFXBusI2C` | `(TwoWire& wire, uint8_t address = 0x3C, uint8_t chunk = TINYGFX_I2C_CHUNK)`。`chunk` は 1 回の I2C 送信に詰めるバイト数。既定はコアの `Wire` のバッファ − 1（分からなければ 16） |
| `TinyGFXBusSoftI2C` | `(int16_t sda, int16_t scl, uint8_t address = 0x3C)` |
| `TinyGFXBusQSPI` | `(int16_t sck, int16_t d0, int16_t d1, int16_t d2, int16_t d3, int16_t cs, uint32_t freq = 40000000, host)`。ESP32 専用。データ線が 4 本で DC の無いパネル用 |
| `TinyGFXBusSoftQSPI` | `(int16_t sck, int16_t d0, int16_t d1, int16_t d2, int16_t d3, int16_t cs)`。同じものをどのマイコンでも。遅い |
| `TinyGFXBusAsyncSPI` | `(SPI, int16_t dc, int16_t cs = -1, uint32_t freq = 24000000)`。`TinyGFXBusSPI` に、送りながら描く機能（`TinyGFXDmaCanvas` 用）を足したもの。`SPI` に `transferAsync()` があるコア用。ch32-riscv-ug のコアで確認 |
| `TinyGFXBusDmaSPI` | `(int16_t sck, int16_t mosi, int16_t dc, int16_t cs = -1, uint32_t freq = 40000000, host)`。ESP32 専用。`TinyGFXDmaCanvas` 用。**同じ配線に SD カードなどがあるときは使えない**（M5Stack Core など）。読み出しもできない。SPI の回路は `TinyGFXBusQSPI` と同じ選び方 |
| `TinyGFXBusCapture` | テスト用。送られたコマンドとデータから画像を組み立て直す |

ピン番号は `int16_t` で、`-1` は「つながっていない」です。
`TinyGFXBusSPI::setReadPins(sck, sda)` は、1 本のデータ線で読み書きするボード（M5Stack など）で
読み出しに使うピンを指定します。ESP32 で `SPI.begin()` にピンを渡しているときは
`setReadPins(sck, sda, miso)` を使います（`miso` が無ければ -1）。読み出しの間は SPI をいったん止めるので、
同じピンで始め直すためです。引数 2 つの形では、ボードの既定のピンに戻ります。

`TinyGFXBusQSPI` は、`SPI` とは別の SPI の回路を使います（ESP32 は SPI2、S2・S3・P4 は SPI3）。SD カードなどは、別のピンで `SPI` に
つなげます。C3 や C6 には使える回路が 1 つしか無いので、`SPI` とは一緒に使えません。
同じ回路をほかでも使うと、正しく映りません。S2・S3・P4 では `SPIClass(HSPI)` が SPI3、ESP32 では SPI2 です。Arduino の `SPI` とぶつかっても、エラーにはなりません。
esp_lcd のように ESP-IDF のドライバを使うものが先に取っていたときは、`lcd.begin()` は `true` のまま何も映らず、そのあとの `bus.ready()` が `false` になります。
ほかの回路にするには、最後の引数に `SPI2_HOST` などを渡します。

## コンパイル時の設定

何も定義しなければ既定のままです。TinyGFX のヘッダより前に `#define` するか、`-D` で渡します。

| マクロ | 既定 | 変えると | CH32V003 での差 |
| --- | --- | --- | ---: |
| `TINYGFX_FONT_UTF8` | 1 | 0: 文字列を 1 バイト 1 文字（Latin-1）で読む | −176 B（`TinyGFXPrint` も使うと −328 B） |
| `TINYGFX_FONT_BG` | 1 | 0: `setTextColor` の背景色が効かない | −112 B |
| `TINYGFX_FONT_SCALE` | 1 | 0: `setTextSize(2)` 以上が効かない | −144 B |
| `TINYGFX_FONT_CHAIN` | 1 | 0: 連鎖したフォントの 2 本目以降を探さない | 0 B |
| `TINYGFX_FONT_SPARSE` | 1 | 0: 疎索引の CellFont が描けない | フォント次第 |
| `TINYGFX_FONT_RECORDS` | 1 | 0: 可変幅の CellFont が描けない | フォント次第 |
| `TINYGFX_MONO_FAST_FILL` | 1 | 0: SSD1306 / SH1106 の塗りを 1 画素ずつにする | −192 B |
| `TINYGFX_MONO_BUFFER_PAGES` | なし | SSD1306 / SH1106 に渡す `bufferPages` と同じ数（画面全体なら 0）。ほかの大きさのための処理を省く。数が合わないと `begin()` が `false` を返す | −80〜−128 B |
| `TINYGFX_TILE_FAST_FILL` | AVR と CH32V003 は 0、ほかは 1 | 1: 帯の塗りを速くする | 約 +200 B |
| `TINYGFX_TEXT_WRAP` | 0 | 1: `TinyGFXPrint::setTextWrap()` を使えるようにする | +160 B |
| `TINYGFX_FILL_CHUNK` | 0 | n: `TinyGFXBusSPI` の塗りを n 画素ずつのまとめ書きにする（スタック n × 2 B）。ESP32 では効かない（いつも 64 バイトずつ送る） | 速さのみ |
| `TINYGFX_QSPI_CHUNK` | 1024 | n: `TinyGFXBusQSPI` が 1 回に送る画素の数（RAM n × 4 B） | — |
| `TINYGFX_WINDOW_CACHE` | AVR と CH32V003 は 0、ほかは 1 | 1: カラーパネルに、直前と同じ列や行の範囲を送り直さない（RAM 8 B） | — |
| `TINYGFX_DMA_CHUNK` | 512 | n: `TinyGFXBusDmaSPI` が自分で持つバッファの画素の数（RAM n × 4 B） | — |
| `TINYGFX_EPD_TIMEOUT` | 10000 | 電子ペーパーの BUSY を待つ時間の上限（ミリ秒） | 0 B |
| `TINYGFX_I2C_CHUNK` | コアの `Wire` のバッファ − 1 | `TinyGFXBusI2C` が 1 回の送信に詰めるバイト数の既定値 | — |
| `TINYGFX_SSD1306_*` / `TINYGFX_SH1106_*` | リセット値 | その初期設定（`COM_PINS` `PRECHARGE` `VCOMH` `CONTRAST` `CLOCKDIV`） | — |

`TINYGFX_FONT_SPARSE` / `TINYGFX_FONT_RECORDS` をフォントと合わない値にすると、別の字が描かれます。
フォントヘッダの `Format :` 行で確かめてから変えてください。

## 入れていないもの

小さな MCU に載らないもの、または載せると使わない人まで払うことになるものは入れていません。

| 無いもの | 代わりに |
| --- | --- |
| `drawFloat` | 整数に直して描く。`TinyGFXPrint` の `print(float)` も使える（CH32V003 で文字の上に +784 B） |
| `drawJpg` / `drawPng` / `drawBmp` | 変換ツールで `drawImage` 用に変換する |
| 回転・拡大して貼る（`pushImageRotateZoom`） | — |
| `drawArc` / `drawEllipse` / `drawBezier` | — |
| `setTextPadding` | `drawString(s, x, y, w)` のように幅を渡す。設定にすると、使わない人も約 110 B 払うことになる |
| `setTextDatum` | `drawCenterString` / `drawRightString`。`setTextDatum` は `drawString` が毎回参照する状態になるので、揃えを使わない人も約 200 B 払うことになる |
| `setSwapBytes` | `tinygfx_swapBytes565()`。描画のたびに分岐が入るのを避けるため |
| `createSprite` | `TinyGFXMemoryTarget` に `TinyGFX` を作る |
| 色深度の切り替え | 色はいつも RGB565 |
| `drawNumber` | `snprintf` で文字列にして `drawString` |
| バス・パネル・描画をまとめたクラス（`TinyGFX_ST7789_SoftSPI` のようなもの） | バスをスケッチが持つ設計なので、3 つのオブジェクトを書く |
