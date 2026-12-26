# TinyGFX を使いこなす

> English: [GUIDE_ADVANCED.md](GUIDE_ADVANCED.md)

[GUIDE_BEGINNER.ja.md](GUIDE_BEGINNER.ja.md) の先の話です。ちらつき対策、RAM とフラッシュの
削り方、速くする方法、独自のバスやパネルの作り方を説明します。

## 1. 中の構造

```
スケッチ
  │
TinyGFX（描画）  fillRect・drawString など。画素の窓を作って渡すだけ
  │
ターゲット       窓と画素を受け取るもの（TinyGFXTarget）
  ├─ パネル      ST7789・SSD1306 など。実際の表示器
  └─ メモリ      RAM のバッファ（TinyGFXMemoryTarget）
  │
バス             バイトを運ぶもの（SPI・I2C）
```

- 描画（`TinyGFX`）には仮想関数がありません。呼ばなかった描画関数はコンパイラが消します。
- パネルとバスは小さな仮想インターフェースです。差し替えても描画のコードは変わりません。
- パネルの代わりに RAM のバッファを置けるので、帯描画やオフスクリーン描画が同じ API で書けます。

用語は [GLOSSARY.ja.md](GLOSSARY.ja.md) にまとめてあります。

## 2. バスの持ち主

バスには 2 種類あり、**何を渡したか**で持ち主が決まります。

| | 渡すもの | 初期化 | TinyGFX が動かすピン |
| --- | --- | --- | --- |
| `TinyGFXBusSPI` / `TinyGFXBusAsyncSPI` / `TinyGFXBusI2C` | コアの `SPI` / `Wire` | **スケッチ** | DC と CS だけ |
| `TinyGFXBusSoftSPI` / `TinyGFXBusSoftI2C` / `TinyGFXBusDmaSPI` / `TinyGFXBusQSPI` / `TinyGFXBusSoftQSPI` | ピン番号 | TinyGFX | 渡したピン全部 |

`TinyGFXBusSPI` は、渡された `SPIClass` が本物のハードウェアかどうかを気にしません。
コアがソフトウェアで実装した `SPI` でも、`SPIClass` を継承した独自の実装でも同じように使えます。

### SD カードなどと SPI を共有する

`TinyGFXBusSPI` は転送のたびに `SPI.beginTransaction()` / `endTransaction()` で
自分の設定（速度・モード）を立て、CS を上げ下げします。同じ `SPI` を使うほかの
ライブラリと交互に使えます。

```cpp
TinyGFXBusSPI bus(SPI, /*dc*/ 2, /*cs*/ 15, /*freq*/ 40000000UL);

void setup() {
  SPI.begin(18, 19, 23);   // ESP32 などでピンを指定する場合
  SD.begin(4);             // SD カードも同じ SPI
  lcd.begin();
}
```

4 つ目の引数は SPI のクロック（既定 24MHz）です。配線が長くて絵が乱れるときは下げます。

### ピンバスの注意

- `TinyGFXBusQSPI`（ESP32、データ線 4 本）はソフトではなく、`SPI` とは別の SPI の回路を使います。C3 や C6 では回路が 1 つなので、`SPI` と一緒には使えません。
- `TinyGFXBusSoftI2C` は外部プルアップが必要です（I2C の決まりどおり）。
- ソフトのバスはハードウェアより遅いですが、ボードによっては小さくなります。
  たとえば AVR ではソフト I2C のほうが `Wire` よりフラッシュも RAM も少なく済みます
  （`Wire` が送受信バッファと割り込み処理を持つため）。

## 3. 転送をまとめる

個々の描画関数は、自分でバスのトランザクションを開いて閉じます。短い描画を何十回も
続けるときは、外側で 1 回開いておくと開け閉めが減って速くなります。

```cpp
lcd.startWrite();
for (int i = 0; i < 100; ++i) lcd.drawPixel(i, i, TFT_WHITE);
lcd.endWrite();
```

入れ子にできます。`startWrite()` を 2 回呼んだら `endWrite()` も 2 回呼びます。

## 4. ちらつきを消す（帯描画）

TinyGFX は画面全体のバッファを持たないので、「消してから描く」とその間が見えて
ちらつきます。240x240 の全画面バッファは 115KB あり、小さな MCU には載りません。

`TinyGFXTileCanvas` は、画面を横長の帯に分け、**1 帯ぶんの小さな RAM バッファに描いてから
まとめて送る**ことを帯の数だけくり返します。画面には描き終わった帯しか出ないので、
ちらつきません。

```cpp
#include <TinyGFX/TileCanvas.h>

static uint16_t band[240 * 2];   // 幅 × 行数 ぶんの画素（ここでは 2 行 = 960 バイト）
TinyGFXTileCanvas canvas(panel, band, sizeof(band) / sizeof(band[0]));

void setup() {
  canvas.begin();                      // lcd.begin() の代わり
  canvas.setBackgroundColor(TFT_BLACK);
}

void loop() {
  canvas.render([&](TinyGFX& g) {      // 帯の数だけ呼ばれる
    g.fillCircle(x, y, 16, TFT_CYAN);  // 座標は画面全体のもの
  });
}
```

- 描画関数は帯ごとに呼ばれます。座標は画面全体のもので、帯の位置と切り取りは
  `TinyGFXTileCanvas` が面倒を見ます。重い計算は `render` の外で済ませてください。
- 帯の行数を変えても絵は 1 画素も変わりません。変わるのは速さと RAM だけです。
- 自分の `lcd` も渡せます。直接描画と帯を、同じフォントと色の設定で使い分けられます。

  ```cpp
  TinyGFX lcd(panel);                              // canvas と並べて置く

  lcd.begin();                                     // canvas.begin() は要らない
  canvas.render(lcd, drawMain);                    // 帯で全体
  canvas.render(lcd, drawMain, 180, 6, 52, 16);    // 帯で一部だけ（x, y, 幅, 高さ）
  lcd.setTextColor(TFT_WHITE, TFT_BLACK);          // 単色の上の値は、直接上書きで足りる
  lcd.drawRightString("23.5", 232, 6);
  ```
- 1 帯が何行もあるときは、塗りつぶしを速くする `TINYGFX_TILE_FAST_FILL` が効きます。既定は
  AVR と CH32V003 で 0、ほかは 1 です（CH32V003 では約 200 B）。

| 行数（幅 240） | RAM | 向いているボード |
| --- | --- | --- |
| 1 | 480 B | CH32V003（RAM 2KB） |
| 4 | 1,920 B | Uno（RAM 2KB）では苦しい |
| 16 | 7,680 B | ESP32 など。転送回数が減って速い |

- 各帯は `setBackgroundColor()` の色で消されてから描かれます。消してほしくないときは
  `setAutoClear(false)`。
- フォントや色の設定は `canvas.gfx()` が返す `TinyGFX&` にします。`render` をまたいで残ります。
- 回転は `canvas.setRotation(r)` で変えます。
- 描画を関数にしてあるなら、名前だけ渡せます: `canvas.render(drawMain)`（`void drawMain(TinyGFX& g)`）。
  値を添えて渡す形もあります: `canvas.render(fn, &ctx)`（`void fn(TinyGFX&, void*)`）。
  大きさは同じです。

フラッシュは約 +1,050 バイト、RAM は帯バッファのぶんだけ増えます。

### どのパネルで、どう呼ぶか

`void draw(TinyGFX& g)` を 1 つ書けば、描く中身はどのパネルでも同じです。違うのは呼び方だけです。

| パネル | 直接描く | 帯で全体 | 帯で一部 | 画面全体のバッファ |
| --- | --- | --- | --- | --- |
| カラー（ST7789 など） | `draw(lcd)` | `canvas.render(lcd, draw)` | `canvas.render(lcd, draw, x, y, w, h)` | — |
| SSD1306 / SH1106 | — | `panel.render(lcd, draw)` | `panel.render(lcd, draw, x, y, w, h)` | `draw(lcd); panel.display();` |
| CO5300（AMOLED） | — | `panel.render(lcd, draw)` | `panel.render(lcd, draw, x, y, w, h)` | `draw(lcd); panel.display();` |
| IT8951（電子ペーパー） | — | `panel.render(lcd, draw)` / `renderFast` | `panel.render(lcd, draw, x, y, w, h)` / `renderFast` | `draw(lcd); panel.display();` / `displayFast()` |
| SSD1681 / SSD1677 / JD79653A（電子ペーパー） | — | `panel.render(lcd, draw)` / `renderFast` | — | `draw(lcd); panel.display();` / `displayFast()` |

電子ペーパーの `render()` と `display()` は点滅して全面を更新し、`renderFast()` と `displayFast()` は点滅しません。

## 5. モノクロ OLED の RAM を減らす

SSD1306 / SH1106 は、通常は画面全体のバッファ（128x64 で 1,024 バイト）を持ち、
`display()` で**変わったページ（8 行単位）だけ**を送ります。

RAM が足りないときは、**数ページぶんのバッファ**で描けます。シーン全体をページごとに
描き直して、1 ページずつ送ります。

```cpp
static uint8_t band[128];   // 1 ページ = 幅 128 × 8 行
TinyGFXPanelSSD1306_128x64 panel(bus, band, /*bufferPages*/ 1);

void drawScene(TinyGFX& g) { /* 画面全体の座標で描く */ }

void loop() {
  panel.render(lcd, drawScene);   // 帯ごとに drawScene を呼び、1 帯ずつ送る
}
```

`render` は、帯ごとに「バッファを消す → 描く → 送る」をくり返します。描画関数はラムダでも構いません
（`panel.render(lcd, [&](TinyGFX& g) { ... });`）。帯の外に描いた部分はパネルが捨てるので、
座標は画面全体のままで描けます。画面全体のバッファでも使えて、そのときは 1 回で済みます。

どちらでも絵は同じです。違うのは RAM と転送量です。

| | 画面全体のバッファ | 1 ページのバッファ |
| --- | --- | --- |
| RAM（CH32V003 で文字まで使った場合） | 1,272 B（62%） | **376 B（18%）** |
| 全体を描き直したときの転送 | 1,024 B | 1,024 B |
| 一部だけ変えたときの転送 | **変わったページだけ**（1 ページなら 128 B） | いつも 1,024 B |

時計のように一部だけ書き換えるなら全体バッファ、毎回描き直すか RAM が足りないなら
帯、が目安です。I2C 400kHz で 128 バイトは約 3ms、1,024 バイトは約 23ms です。

SSD1306 / SH1106 のパネルにはほかに次のメソッドがあります。

| | |
| --- | --- |
| `panel.setContrast(v)` | 明るさ（0〜255） |
| `panel.setSleep(true)` | 表示を止める（`false` で戻す） |
| `panel.invertDisplay(true)` | 白黒を反転する |
| `panel.clearBuffer()` | バッファを消す（画面は `display()` まで変わらない） |
| `panel.pushVBitmap(x, y, w, h, data)` | ページに揃った縦詰め 1bpp を直接貼る（[IMAGES.ja.md](IMAGES.ja.md)） |

### 文字だけを出す TinyGFXText

表示するのが数行の文字だけなら、`TinyGFX` もバッファもフォントの用意も要らない
`TinyGFXText` が使えます。SSD1306 / SH1106 のパネルに、文字を 1 字ずつ直接送ります。
CH32V003 のような小さな MCU 向けの、割り切った口です。

```cpp
#define TINYGFX_TEXT_SYMBOLS 1           // 特殊記号を使うなら（使わなければ 0 B）
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>

TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TINYGFX_PANEL> text(bus);   // 128x64 なら 25 文字 × 8 行

void setup() {
  Wire.begin();
  text.begin();                          // パネルの初期化と全消去
  text.setCursor(0, 0);                  // 文字単位の列と行
  text.print("Temp 23.5" TGFX_SYM_DEG "C");
}
```

| | |
| --- | --- |
| フォント | 5x8 の 1 種類を内蔵（X11 misc-fixed 由来、CC0）。ASCII 95 字（英数字と記号）と、特殊記号 32 字 |
| 位置 | `setCursor(列, 行)`。列は 5 ピクセル、行は 8 ピクセル（パネルの 1 ページ）単位 |
| 描き方 | 背景ごと上書き。`setInverted(true)` で反転表示 |
| そのほか | `clear()` / `clearLine(行)` / `clearTo(列)` / `clearToEndOfLine()` / `setFlip(true)`（上下逆さ）/ `setContrast(0〜255)` |
| できないこと | 図形・画像・ほかのフォント・拡大・日本語（UTF-8 は読まない）。大きい文字は次の `TinyGFXText16` |

`print` は `Serial.print` と同じように使えます。`'\n'` で次の行の左端に移り、右端からはみ出す字は
次の行に送られます。フォントに無い文字は何も描きません。1 回の `print` の文字は、I2C では
まとめて送られます。

数値の桁が減ったときは、書いたあとに、いちばん長い値が届く列までを `clearTo()` で消します。行全体を消してから
書き直すより、ちらつきません。

```cpp
text.setCursor(5, 2);
text.print(value);         // 最大 3 文字
text.clearTo(8);           // 5 + 3。前の値の残りを消す
```

長さの上限が決まらない文字なら、`clearToEndOfLine()` で行末まで消します。ただし、値の右に書いたものも消え、
送る量も増えます。上の例で `100` が `99` になったとき、`clearTo(8)` は 5 バイト、`clearToEndOfLine()` は 93 バイトです。

**ASCII の記号**（`!` `.` `:` `-` `%` など）は ASCII の範囲に入っているので、普通に書けば出ます。

**特殊記号**（° → ✓ 電池など、ASCII に無いもの）は 0x80〜0x9F に追加で入っていて、`TGFX_SYM_*` の名前で
書けます。`TINYGFX_TEXT_SYMBOLS` を 1 にしていないと、使ったところでコンパイルが止まり、
「`TGFX_SYM_DEG is a special symbol: add #define TINYGFX_TEXT_SYMBOLS 1 before including TinyGFX/Text.h or Text16.h`」
のように、足すべき 1 行が表示されます。名前は文字列リテラルなので、
`"23" TGFX_SYM_DEG "C"` のように**ほかの文字列と分けて**書きます（`"\x80C"` と続けて書くと
0x80C という 1 つの文字コードとして読まれます）。

| 名前 | 特殊記号 | 名前 | 特殊記号 |
| --- | --- | --- | --- |
| `DEG` | ° | `UP` / `DOWN` / `LEFT` / `RIGHT` | ↑ ↓ ← → |
| `PLUSMINUS` | ± | `TRI_UP` / `TRI_DOWN` / `TRI_LEFT` / `TRI_RIGHT` | ▲ ▼ ◀ ▶ |
| `MICRO` / `OHM` | µ Ω | `BULLET` / `CHECK` | ● ✓ |
| `SQUARED` / `CUBED` | ² ³ | `BLOCK` / `SHADE` | █ ▒ |
| `TIMES` / `DIVIDE` | × ÷ | `NOTE` | ♪ |
| `LE` / `GE` / `NE` | ≤ ≥ ≠ | `BATTERY_EMPTY` / `_HALF` / `_FULL` | 電池（空・半分・満） |
| `SQRT` / `INFINITY` / `MIDDOT` | √ ∞ · | `SIGNAL_LOW` / `SIGNAL_FULL` | 電波（1 本・3 本） |

**使う文字だけを載せる**には、include の前に ASCII の範囲を決めます。範囲の外の字はデータごと消えます。
範囲は 1 つなので、使う記号も含まれるように始めと終わりを選びます。

```cpp
#define TINYGFX_TEXT_FIRST '+'   // 既定 ' '（0x20）
#define TINYGFX_TEXT_LAST  ':'   // 既定 '~'（0x7E）
// → + , - . / 0〜9 : の 16 字（80 B）。数値の表示にちょうどよい
```

**空白は範囲に関係なく描けます。** 範囲が 0x20 を含まないときも、空白は背景で 5 列埋めて進みます。

大きさ（CH32V003、`Wire` で送るだけのスケッチからの増分。コアは使う機能だけをリンクするので、`Wire.begin()` だけの
スケッチには送受信の処理が入りません。そのため、実際に送るスケッチを基準にしています）:

| | フラッシュ | RAM |
| --- | ---: | ---: |
| `TinyGFXText`（ASCII 全部） | 約 +1.5 KB | +40 B |
| 同じ表示を `TinyGFX` と 1 ページの帯で | 約 +3.2 KB | +224 B |

フォントのデータは ASCII 全部で 475 B、数字と `:` だけなら 55 B、特殊記号を足すと +160 B です。

### 大きい文字 TinyGFXText16

`TinyGFXText16`（`TinyGFX/Text16.h`）は、`TinyGFXText` の高さを 2 倍にしたものです。7x14 のフォント
（X11 misc-fixed 由来、CC0）を 7x16 のセルに入れて内蔵していて、128x64 なら 18 文字 × 4 行です。
フォントの高さを 16 に決め打ちしているので、どんな高さにも対応する作りより小さく済みます。
使い方は `TinyGFXText` と同じで、include とクラス名が違うだけです。

**行は `TinyGFXText` と同じ 8 ピクセル単位で数えます。** 1 行は 2 行ぶんの高さを取り、
`setCursor(0, 2)` なら 2 行目と 3 行目に描きます。数え方がそろっているので、`TinyGFXText` と
同じパネルに混ぜて、大きな数字の横に小さな単位やラベルを置けます。

```cpp
#define TINYGFX_TEXT16_FIRST '-'   // 大きい字は - . / 0〜9 : だけ
#define TINYGFX_TEXT16_LAST  ':'
#define TINYGFX_TEXT_SYMBOLS 1     // 特殊記号は両方のフォントに効く
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>
#include <TinyGFX/Text.h>
#include <TinyGFX/Text16.h>

TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TINYGFX_PANEL> small(bus);
TinyGFXText16<TINYGFX_PANEL> big(bus);

void setup() {
  Wire.begin();
  small.begin();                              // 初期化はどちらか片方だけ
  small.setCursor(0, 0);
  small.print("Temperature");
  big.setCursor(0, 2);                        // 2〜3 行目
  big.print("23.5");
  small.setCursorPixel(big.getCursorX(), 3);  // 大きい数字のすぐ右、下半分
  small.print(TGFX_SYM_DEG "C");
}
```

- `begin()` は片方だけで呼びます。もう片方は何もしなくても使えます。
- `setFlip(true)` は**両方**で呼びます。パネルを回すのはどちらでも同じですが、ガラスの位置はそれぞれが覚えています。
- 範囲は `TINYGFX_TEXT16_FIRST` / `TINYGFX_TEXT16_LAST` で、`TinyGFXText` とは別に決めます。小さい字は ASCII 全部、大きい字は数字だけ、のようにできます。
- 特殊記号は同じ 0x80〜0x9F、同じ `TGFX_SYM_*` の名前で、`TINYGFX_TEXT_SYMBOLS` 1 つで両方に入ります。
- 1 文字ごとに上下 2 回の位置指定を送るので、同じ文字数なら `TinyGFXText` より転送が多くなります。

大きさ（CH32V003、`Wire` で送るだけのスケッチからの増分。RAM は +40 B、混ぜると +56 B）:

| | フラッシュ |
| --- | ---: |
| `TinyGFXText16`（ASCII 全部） | 約 +2.4 KB |
| `TinyGFXText16`（`'0'`〜`':'` だけ） | 約 +1.2 KB |
| `TinyGFXText`（ASCII 全部と特殊記号）と `TinyGFXText16`（`'-'`〜`':'`）を混ぜる | 約 +2.8 KB |

フォントのデータは ASCII 全部で 1330 B、`'-'`〜`':'` で 196 B、特殊記号を足すと +448 B です。

### 文字と図形を 1 画面に（上に文字、下にグラフ）

文字は `TinyGFXText`、グラフは普通の `TinyGFX`、と分けて使えます。分けるのは**ページ（8 ピクセルの行）単位の上下**です。
パネルにはページ単位で横幅いっぱいに送るので、同じページに文字と図形は置けません（`setClipRect` で描く範囲を
絞っても、送るときにはページ全体が上書きされます）。

グラフは `render` に**ページの範囲**を渡して描きます。そのページだけを 1 ページずつ描いて送り、範囲の外には
何も送らないので、文字の行はそのまま残ります。バッファは範囲によらず **1 ページ（128 B）にします**。

```cpp
static const int16_t GRAPH_PAGE = 3;    // ページ 3〜7 がグラフ、行 0〜2 が文字
static const int16_t GRAPH_PAGES = 5;
static uint8_t band[128];               // 1 ページ

TINYGFX_PANEL panel(bus, band, /*bufferPages*/ 1);
TinyGFX lcd(panel);
TinyGFXText<TINYGFX_PANEL> text(bus);

void drawGraph(TinyGFX& g) {
  g.drawLine(0, 63, 127, 24, TFT_WHITE);   // 座標は画面全体のまま
}

// setup()
lcd.begin();                     // 初期化は 1 回。text.begin() は呼ばない
text.clear();                    // 画面全体を消す

// グラフを描き直すとき: ページ 3〜7 だけが送られる
panel.render(lcd, [](TinyGFX& g) { drawGraph(g); }, GRAPH_PAGE, GRAPH_PAGES);
```

- 範囲を渡さない `panel.render(lcd, draw)` は使わない。画面の全ページを回るので、文字の行も消します。
- **1 ページの帯専用**です。ほかのバッファでは何も描かず、`false` を返します。画面全体のバッファなら範囲は要りません。
  グラフのページにだけ描いて `display()` すれば、変わったページだけが送られます。
- 関数名をそのまま渡すより、ラムダで包むほうが小さくなります（CH32V003 で約 70 B）。
- 回転は 0 のまま。上下を逆にするなら `text.setFlip(true)`（パネル側で返すので両方に効く）。
- 全体のサンプルは [OledTextGraph](../examples/OledTextGraph)。

## 6. オフスクリーンに描く

`TinyGFXMemoryTarget` は RAM のバッファをパネルとして見せます。そこに `TinyGFX` を作れば、
ふだんの描画 API で描いて、`pushImage` で画面に貼れます（スプライトの代わり）。

```cpp
#include <TinyGFX/MemoryTarget.h>

static uint16_t sprBuf[16 * 16];            // 512 バイト
TinyGFXMemoryTarget sprTarget(sprBuf, 16, 16);
TinyGFX spr(sprTarget);

void setup() {
  // ...
  spr.begin();
  sprTarget.fillBuffer(TFT_BLACK);
  spr.fillCircle(8, 8, 6, TFT_RED);

  lcd.pushImage(10, 10, 16, 16, sprBuf);             // そのまま貼る
  lcd.pushImage(40, 10, 16, 16, sprBuf, TFT_BLACK);  // 黒を透明にして貼る
}
```

1 画素 2 バイトなので、32x32 で 2KB になります。RAM 2KB の MCU では 16x16 が目安です。
画面全体のちらつき対策なら、§4 の帯描画のほうが少ない RAM で済みます。

`sprTarget.readPixel(x, y)` で描いた画素を読めます。

## 7. フラッシュを削る

**呼ばなかった API は載りません。** まずは要らない関数を呼ばないことです。
API ごとの増分は [API.ja.md](API.ja.md) にあります。覚えておくとよいのは次の点です。

- `drawRoundRect`（枠）は `fillRoundRect`（塗り）より大きい（868 B と 612 B）。
- 文字は 1 文字でも描くと約 1KB。そこから先の文字関数はほとんど増えません。
- `print(float)` は文字の上に約 +0.8KB（`print(long)` は約 +0.45KB）。小数は 100 倍した整数で持ち、
  `v / 100` と `v % 100` を分けて描くほうが小さく済みます。
- 画像の索引配列（`images_file_refs[n]`）を実行時の変数で引くと、全画像が載ります
  （[IMAGES.ja.md](IMAGES.ja.md)）。

### コンパイル時の設定

スケッチの先頭（`#include <TinyGFX.h>` より前）で `#define` するか、ビルドオプションで
`-D` を渡します。何も定義しなければ既定のままです。

| マクロ | 既定 | 変えると | CH32V003 での差 |
| --- | --- | --- | ---: |
| `TINYGFX_FONT_UTF8` | 1 | 0: 文字列を 1 バイト 1 文字（Latin-1）で読む | −176 B（`TinyGFXPrint` も使うと −328 B） |
| `TINYGFX_FONT_BG` | 1 | 0: `setTextColor(fg, bg)` の背景が効かない | −112 B |
| `TINYGFX_FONT_SCALE` | 1 | 0: `setTextSize(2)` 以上が効かない | −144 B |
| `TINYGFX_FONT_CHAIN` | 1 | 0: 連鎖したフォントの 2 本目以降を探さない | 0 B |
| `TINYGFX_FONT_SPARSE` | 1 | 0: 文字が飛び飛びのフォント（疎索引）が描けない | フォント次第 |
| `TINYGFX_FONT_RECORDS` | 1 | 0: 可変幅のフォントが描けない | フォント次第 |
| `TINYGFX_MONO_FAST_FILL` | 1 | 0: SSD1306 / SH1106 の塗りを 1 画素ずつにする | −192 B |
| `TINYGFX_MONO_BUFFER_PAGES` | なし | SSD1306 / SH1106 に渡す `bufferPages` と同じ数（画面全体なら 0）。ほかの大きさのための処理を省く。数が合わないと `begin()` が `false` を返す | −80〜−128 B |
| `TINYGFX_TILE_FAST_FILL` | AVR と CH32V003 は 0、ほかは 1 | 1: 帯の塗りを速くする | 約 +200 B |
| `TINYGFX_TEXT_WRAP` | 0 | 1: `TinyGFXPrint::setTextWrap()` が使える | +160 B |
| `TINYGFX_FILL_CHUNK` | 0 | n: `BusSPI` の塗りをまとめ書きにする（§8） | 速さのみ |

`TINYGFX_FONT_SPARSE` と `TINYGFX_FONT_RECORDS` を 0 にしてよいのは、使うフォントが
それに当てはまらないと分かっているときだけです。フォントヘッダの `Format :` 行に
`fixed`（固定幅）/ `variable`（可変幅）、`contiguous`（連続）/ `sparse`（疎）が書いてあります。
合っていないと別の字が描かれます。

Arduino IDE ではビルドオプションを渡しにくいので、`#define` を使うときは
**TinyGFX のヘッダより前**に書いてください。arduino-cli なら
`--build-property "compiler.cpp.extra_flags=-DTINYGFX_FONT_BG=0"` で渡せます。

## 8. 速くする

TinyGFX は標準の Arduino API（`digitalWrite` と `SPI.transfer`）しか使わないので、
DMA を使うライブラリほど速くはありません。M5Stack（ESP32、SPI 24MHz）での実測:

| | |
| --- | --- |
| `fillScreen`（320x240） | 178 ms |
| `fillRect` 100x100 | 23 ms |
| `fillCircle` 半径 100 | 89 ms |
| `drawString` 10 文字（2 倍） | 3 ms |
| 帯描画で全画面 1 枚 | 194 ms |

計器・時計・設定画面のように、変わったところだけ描き直す用途に向いています。

速くする方法は、手軽な順に次のとおりです。

1. **SPI のクロックを上げる。** `TinyGFXBusSPI bus(SPI, dc, cs, 40000000UL);`
2. **`startWrite()` / `endWrite()` でまとめる**（§3）。
3. **帯描画の行数を増やす**（§4）。
4. **バッファを 2 枚にして DMA で送る。** `TinyGFXDmaCanvas` は、送っているあいだに次の帯を描きます。
   CH32（ch32-riscv-ug のコア）と ESP32 で使えます（[API](API.ja.md#tinygfxdmacanvastinygfxdmacanvash)）。
5. **`TINYGFX_FILL_CHUNK` を設定する**（ESP32 以外）。塗りつぶしを `SPI.transfer(buf, len)` の
   まとめ書きにします。値はスタックに置く画素数で、RAM は `値 × 2` バイト使います。
   CH32V003 なら 8〜16 が目安です。コアがまとめ書きを速く実装していない場合は効果がありません。
   ESP32 では、設定しなくても 64 バイトずつ送ります。
6. **バスを自分で書く**（§9）。

上の表は 1.0.0 で測ったものです。そのあと ESP32 では 64 バイトずつ送るようになり、直前と同じ列や行の範囲も
送り直さなくなりました。DC と CS も、`digitalWrite()` ではなくレジスタで動かします。どれだけ速くなったかは、実機ではまだ測っていません。

## 9. 独自のバスを作る

`TinyGFXBus` を継承すれば、ライブラリに手を入れずに DMA などを使えます。

```cpp
class MyDmaBus : public TinyGFXBus {
 public:
  void init() override { /* ピンと周辺機能の準備 */ }
  void beginTransaction() override { /* CS を下げる */ }
  void endTransaction() override { /* CS を上げる */ }
  void writeCommand(uint8_t c) override { /* DC を下げて 1 バイト */ }
  void writeData(const uint8_t* d, size_t n) override { /* DC を上げて n バイト */ }
  // 速くするならこの 2 つ。塗り・画像・文字は最後にここを通る
  void writeColor(uint16_t color, uint32_t count) override { /* 同じ色を count 個 */ }
  void writePixels(const uint16_t* data, uint32_t count) override { /* 画素の並び */ }
};

MyDmaBus bus;
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);
```

- 色は RGB565 の `uint16_t` で渡ってきます。パネルへは上位バイトから送ります。
- `writeColor` と `writePixels` を実装しなければ、何も送られません。

自分のバスが正しいかは、`TinyGFX/BusCapture.h` の `TinyGFXBusCapture` と比べると
確かめられます。流れたコマンドとデータから画像を組み立て直すバスで、同じ絵を
描いて画素を比べれば、実機なしで違いが分かります。

## 10. 一覧に無いパネルを使う

### 値を足して使う

一覧のパネルで絵がずれるだけなら、メソッドで直せます（[PANEL_TUNING.ja.md](PANEL_TUNING.ja.md)）。

一覧に無い寸法なら、ドライバのクラスを直接使って寸法とオフセットを渡します。

```cpp
#include <TinyGFX/DriverST7789.h>

TinyGFXDriverST7789 panel(bus, /*w*/ 240, /*h*/ 284, /*rst*/ 2);

void setup() {
  panel.setGramSize(240, 320);   // コントローラのメモリの大きさ
  panel.setOffset(0, 18);        // ガラスがメモリのどこにあるか（回転 0 で）
  lcd.begin();
}
```

ドライバのクラスは `TinyGFXDriverST7789` / `TinyGFXDriverST7735` / `TinyGFXDriverST7796` /
`TinyGFXDriverILI9341` / `TinyGFXDriverILI9342` / `TinyGFXDriverILI9342E` / `TinyGFXDriverGC9A01` /
`TinyGFXDriverJD9853` / `TinyGFXDriverSSD1306` / `TinyGFXDriverSH1106`
です。回転 1〜3 のオフセットは、メモリの大きさとオフセットから自動で計算されます。

先に専用のレジスタを送る必要があるカラーのコントローラは、`TinyGFXDriverDcs` から小さなクラスを
作ります。`init()` は前半と後半に分かれていて、表はその間に送ります。

```cpp
class MyPanel : public TinyGFXDriverDcs {
 public:
  MyPanel(TinyGFXBus& bus, int16_t rst)
      : TinyGFXDriverDcs(bus, 240, 240, rst, /*bgr*/ true, /*invert*/ true) {}
  bool init() override {
    static const uint8_t kInit[] TINYGFX_FONT_PROGMEM = {
      0xB2, 1, 0x38,          // コマンド、引数の数、引数
      0xC0, 2, 0x22, 0xA2,
    };
    startInit();                        // リセット
    sendTable(kInit, sizeof(kInit));
    finishInit();                       // スリープ解除、16 ビット色、回転 0、表示オン
    return true;
  }
};
```

前半と後半が送るもの（`0x01`・`0x11`・`0x13`・`0x20` / `0x21`・`0x29`・`0x36`・`0x3A`）は表に入れません。
全体の例は `DriverGC9A01.h` にあります。

うまく出た値は、パネルのカタログに 1 行足せば次から include 1 行で使えます
（[DEVELOPMENT.ja.md](DEVELOPMENT.ja.md#4-パネルを追加する)）。

### 同じコントローラのパネルを 2 種類使う

同じドライバのパネルヘッダを 2 つ include するとコンパイルエラーになります
（2 つ目が黙って無視され、1 つ目の値で描かれる事故を防ぐため）。

- **同じパネルを 2 枚**なら、ヘッダは 1 つで、インスタンスを 2 つ作ります。
- **同じコントローラで寸法が違う 2 枚**なら、ドライバのクラスを直接使い、
  それぞれに寸法とオフセットを渡します。
- **違うコントローラ**（TFT と OLED など）なら、それぞれのパネルヘッダを include できます。

### モノクロ OLED の初期設定

SSD1306 / SH1106 の初期化で送る値は、**パネルヘッダより前**の `#define` で変えられます。
既定はデータシートのリセット値です。

| マクロ（SH1106 は `SSD1306` を `SH1106` に） | 既定 | 内容 |
| --- | --- | --- |
| `TINYGFX_SSD1306_COM_PINS` | `0x12`（パネルが別の値を持っていればその値） | COM 線の並び。間違えると 1 行おきの縞になる |
| `TINYGFX_SSD1306_PRECHARGE` | `0x22` | プリチャージ期間 |
| `TINYGFX_SSD1306_VCOMH` | `0x20` | VCOMH の電圧 |
| `TINYGFX_SSD1306_CONTRAST` | `0xCF` | 起動時の明るさ |
| `TINYGFX_SSD1306_CLOCKDIV` | `0x80` | 表示クロック |

## 11. パネルの状態を読む

カラーパネル（DCS 系）で MISO がつながっていれば、コントローラの ID や画素を読めます。
動作の確認用で、遅い（1 画素あたり約 150µs）ので普段の描画には使いません。

```cpp
uint8_t id[3];
panel.readId(id);                       // ILI9341 系なら 00 93 41 など
uint16_t px[4];
panel.readPixels(0, 0, 4, 1, px);       // 左上の 4 画素
```

M5Stack のように 1 本のデータ線で送受信するボードでは、`TinyGFXBusSPI` に
読み出し用のピンを教えます: `bus.setReadPins(/*sck*/ 18, /*sda*/ 23);`

ESP32 で `SPI.begin()` にピンを渡しているときは、MISO も渡します（無ければ -1）。読み出しの間は SPI を
いったん止めるので、渡さないとボードの既定のピンで始め直してしまい、最初に読んだ後の描画がパネルに
届かなくなります。

```cpp
SPI.begin(/*sck*/ 6, /*miso*/ -1, /*mosi*/ 5, /*ss*/ -1);
bus.setReadPins(/*sck*/ 6, /*sda*/ 5, /*miso*/ -1);
```

I2C の SSD1306 / SH1106 は書き込み専用なので読めません。

## 12. 文字の扱い

- 文字列は UTF-8 として読みます。Arduino IDE はスケッチを UTF-8 で保存するので、
  `"25°C"` や日本語はそのまま書けます。
- U+FFFF を超える文字（絵文字など）は描けません。その場合も 4 バイトを正しく読み飛ばすので、
  後ろの文字はずれません。
- フォントに無い文字は、フォントが U+FFFD（�）を持っていればそれを描き、無ければ何も描きません。
- 折り返しや部分的な幅を自分で計算するときは、`TinyGFX::nextCode(p)` で 1 文字ずつ進めます。
  `drawString` と同じ読み方になります。

```cpp
const char* p = text;
while (*p) {
  uint16_t cp = TinyGFX::nextCode(p);   // p が 1 文字ぶん進む
  // ...
}
```

## 13. 色の名前がほかのライブラリとぶつかるとき

`TFT_RED` などは、TFT_eSPI や LovyanGFX と同じ名前です。1 つずつ `#ifndef` で
囲ってあるので、先に定義したライブラリの値が使われます。確実に TinyGFX の値を
使いたいときは `TINYGFX_RED` のような綴りを使います（16 色とも同じ名前があります）。
