# はじめての TinyGFX

> English: [GUIDE_BEGINNER.md](GUIDE_BEGINNER.md)

パネルをつないで、図形と文字を出すところまでを順に説明します。
Arduino IDE でスケッチを書き込めることを前提にしています。

**自分で書く前に、まず映してみたいとき**は、ブラウザで使う [TinyGFXBuilder](https://tanakamasayuki.github.io/TinyGFX/) が早道です。
一覧からパネルを選び、ピンの番号と書体を決めると、文字が 1 行出るスケッチがそのままできます
（[使い方](BUILDER.ja.md#1-最初の-1-枚)）。このガイドは、そのスケッチを読むときにも役立ちます。

## 1. 3 つの部品

TinyGFX のスケッチは、いつも同じ 3 行で始まります。

```cpp
TinyGFXBusSPI              bus(SPI, /*dc*/ 3, /*cs*/ 4);   // ① バス: どうやって送るか
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);         // ② パネル: 何をつないだか
TinyGFX                    lcd(panel);                    // ③ 描画: ここに描く
```

| | 何を表すか | 選び方 |
| --- | --- | --- |
| **バス** | パネルまでの通信路（SPI か I2C か、どのピンか） | 配線で決まる（§3） |
| **パネル** | 買った表示器そのもの | コントローラ名と寸法で選ぶ（§2） |
| **描画** | `fillRect` や `drawString` を呼ぶ相手 | いつも `TinyGFX` |

バスとパネルは、それぞれのヘッダを include します。

```cpp
#include <TinyGFX.h>                         // いつも必要
#include <TinyGFX/BusSPI.h>                  // 使うバス
#include <TinyGFX/panels/ST7789_240x240.h>   // 使うパネル
```

include しなかったバスやパネルのコードは、フラッシュに 1 バイトも載りません。

## 2. パネルを選ぶ

パネルのヘッダは `TinyGFX/panels/<コントローラ>_<幅>x<高さ>.h` という名前です。
クラス名は、ファイル名の前に `TinyGFXPanel` を付けたものです。

| 売られている表記の例 | ヘッダ |
| --- | --- |
| 1.3 インチ 240x240 IPS（ST7789） | `panels/ST7789_240x240.h` |
| 1.14 インチ 135x240（ST7789） | `panels/ST7789_135x240.h` |
| 1.8 インチ 128x160（ST7735） | `panels/ST7735_128x160.h` |
| 0.96 インチ 80x160（ST7735） | `panels/ST7735_80x160.h` |
| 2.4〜2.8 インチ 240x320（ILI9341） | `panels/ILI9341_240x320.h` |
| 1.28 インチの丸型 240x240（GC9A01） | `panels/GC9A01_240x240.h` |
| M5Stack Core / BASIC の画面（ILI9342C） | `panels/ILI9342_320x240.h` |
| 0.96 インチ 128x64 OLED（SSD1306） | `panels/SSD1306_128x64.h` |
| 0.91 インチ 128x32 OLED（SSD1306） | `panels/SSD1306_128x32.h` |
| 1.3 インチ 128x64 OLED（SH1106） | `panels/SH1106_128x64.h` |

一覧は [README](../README.ja.md#パネル) にあります。電子ペーパーと QSPI の AMOLED は、ヘッダも使い方も少し違います
（[API.ja.md](API.ja.md#電子ペーパー)）。

- **幅と高さは、縦長に置いたときの値**で書いてあります（`80x160` など）。
  横長で使うなら `lcd.setRotation(1)` で回します。
- 1.3 インチの 128x64 OLED は、「SSD1306」として売られていても **SH1106** のことが
  よくあります。SSD1306 のヘッダで右端に縦縞のゴミが出たら、SH1106 を試してください。
- 名前の後ろに `_SeqCom` や `_Offset24` が付いたものは、同じ寸法の別品種です。
  最初は付いていないほうを使い、絵がおかしいときに試します（[PANEL_TUNING.ja.md](PANEL_TUNING.ja.md)）。

## 3. バスを選ぶ

| パネル | ボードの状況 | バス | ヘッダ |
| --- | --- | --- | --- |
| カラー TFT（SPI） | ハードウェア SPI のピンにつなげる | `TinyGFXBusSPI` | `TinyGFX/BusSPI.h` |
| カラー TFT（SPI） | 好きなピンにつなぎたい／コアに SPI ライブラリが無い | `TinyGFXBusSoftSPI` | `TinyGFX/BusSoftSPI.h` |
| モノクロ OLED（I2C） | ハードウェア I2C のピンにつなげる | `TinyGFXBusI2C` | `TinyGFX/BusI2C.h` |
| モノクロ OLED（I2C） | 好きなピン 2 本でつなぎたい | `TinyGFXBusSoftI2C` | `TinyGFX/BusSoftI2C.h` |

迷ったらハードウェアのほう（`BusSPI` / `BusI2C`）を選びます。速く、ピンの指定も少なくて済みます。

### ハードウェアのバスは、スケッチが `begin()` する

`TinyGFXBusSPI` と `TinyGFXBusI2C` には、コアの `SPI` や `Wire` を渡します。
**TinyGFX は `SPI.begin()` も `Wire.begin()` も呼びません。** スケッチの `setup()` で、
`lcd.begin()` より前に呼んでください。

```cpp
void setup() {
  SPI.begin();      // ← 忘れると何も出ない
  lcd.begin();
}
```

ピンや速度を変えたいときは、いつもどおり `SPI.begin(...)` や `Wire.begin(...)`、
`Wire.setClock(...)` で設定します。TinyGFX がその設定を上書きすることはありません。

### ソフトのバスは、ピン番号を渡す

`TinyGFXBusSoftSPI` と `TinyGFXBusSoftI2C` は、渡したピンを TinyGFX が自分で動かします。
`begin()` は要りません。渡したピンは、ほかの用途には使えません。

```cpp
TinyGFXBusSoftSPI bus(/*sck*/ 5, /*mosi*/ 6, /*dc*/ 3, /*cs*/ 4);
TinyGFXBusSoftI2C bus(/*sda*/ 8, /*scl*/ 9, /*address*/ 0x3C);
```

## 4. 配線

### SPI のカラー TFT

モジュールの端子名はメーカーによって違います。

| モジュールの表記 | 意味 | つなぐ先 |
| --- | --- | --- |
| VCC | 電源 | 3.3V（5V 対応のモジュールなら 5V も可） |
| GND | GND | GND |
| SCL / SCK / CLK | SPI のクロック | ボードの SCK（ソフト SPI なら好きなピン） |
| SDA / MOSI / DIN | SPI のデータ | ボードの MOSI（ソフト SPI なら好きなピン） |
| DC / RS / A0 | コマンドとデータの切り替え | 好きなピン |
| CS | チップセレクト | 好きなピン |
| RES / RST | リセット | 好きなピン |
| BL / BLK / LED | バックライト | 3.3V か、点灯用のピン |

- 「SDA」「SCL」と書いてあっても、SPI のモジュールなら I2C ではありません。
- CS 端子が無いモジュールは、バスの `cs` に `-1` を渡します。
- RST 端子が無い（またはモジュール側でつないである）ときは、パネルの `rst` に `-1` を渡します。
- バックライトのピンは TinyGFX は触りません。点灯用のピンにつないだら、
  スケッチで `digitalWrite(PIN_BL, HIGH)` します。

### I2C のモノクロ OLED

| モジュールの表記 | つなぐ先 |
| --- | --- |
| VCC | 3.3V（5V 対応のモジュールなら 5V も可） |
| GND | GND |
| SDA | ボードの SDA |
| SCL | ボードの SCL |

- アドレスはたいてい `0x3C`、ジャンパーを変えたものは `0x3D` です。
- I2C にはプルアップ抵抗が要ります。多くのモジュールは載せていますが、無ければ
  SDA と SCL を 4.7kΩ で 3.3V に引き上げます。

## 5. 最初のスケッチ

### カラー TFT（ハードウェア SPI）

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>

TinyGFXBusSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);

void setup() {
  SPI.begin();
  lcd.begin();
  lcd.fillScreen(TFT_BLACK);
  lcd.drawRect(0, 0, lcd.width(), lcd.height(), TFT_WHITE);  // 画面の縁
  lcd.fillCircle(120, 120, 60, TFT_CYAN);
}

void loop() {}
```

画面の縁に 1 ピクセルの白い枠が出て、中央に水色の円が出れば成功です。

### カラー TFT（ソフト SPI）

バスの 1 行と、`SPI.begin()` が要らないことだけが違います。描画のコードは同じです。

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusSoftSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>

TinyGFXBusSoftSPI bus(/*sck*/ 5, /*mosi*/ 6, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);

void setup() {
  lcd.begin();
  lcd.fillScreen(TFT_BLACK);
  lcd.fillCircle(120, 120, 60, TFT_CYAN);
}

void loop() {}
```

### モノクロ OLED（I2C）

SSD1306 / SH1106 には、カラーのパネルと違う決まりが 2 つあります。

1. **フレームバッファを用意する。** 128x64 なら 1,024 バイトです。大きさは
   `パネルのクラス::kBufferBytes` で書けば間違えません。
2. **`panel.display()` を呼ぶまで、画面は変わらない。** 描画はバッファに書くだけで、
   `display()` が変わったところをまとめて送ります。

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusI2C.h>
#include <TinyGFX/panels/SSD1306_128x64.h>

static uint8_t fb[TinyGFXPanelSSD1306_128x64::kBufferBytes];  // 1,024 バイト

TinyGFXBusI2C bus(Wire, /*address*/ 0x3C);
TinyGFXPanelSSD1306_128x64 panel(bus, fb);
TinyGFX lcd(panel);

void setup() {
  Wire.begin();
  lcd.begin();
  lcd.drawRect(0, 0, 128, 64, TFT_WHITE);
  lcd.fillCircle(64, 32, 20, TFT_WHITE);
  panel.display();   // ここで画面に出る
}

void loop() {}
```

描画の API はカラーと同じです。色は「0（`TFT_BLACK`）なら消灯、それ以外は点灯」になります。

RAM が足りないときは、1,024 バイトのバッファを持たずに 8 行ずつ描く方法もあります
（[GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md#5-モノクロ-oled-の-ram-を減らす)）。
表示するのが文字だけなら、バッファもフォントの用意も要らない `TinyGFXText` がいちばん小さく済みます
（[GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md#文字だけを出す-tinygfxtext)、サンプルは [OledText](../examples/OledText)）。
大きい文字が要るなら、高さ 2 倍の `TinyGFXText16` もあります（サンプルは [OledText16](../examples/OledText16)）。

### パネルのクラス名を 1 回だけ書く

パネルのヘッダを include すると、`TINYGFX_PANEL` という名前でそのクラスを指せます。
パネルを替えるときに include の 1 行だけ直せば済みます。

```cpp
#include <TinyGFX/panels/SSD1306_128x64.h>

static uint8_t fb[TINYGFX_PANEL::kBufferBytes];
TINYGFX_PANEL panel(bus, fb);
```

パネルを 2 枚使うスケッチでは `TINYGFX_PANEL` は使えません（どちらを指すか決まらないため）。
クラス名を書いてください。

## 6. 図形を描く

座標は左上が `(0, 0)` で、右と下に向かって増えます。`lcd.width()` と `lcd.height()` は
回転を反映した大きさを返します。

```cpp
lcd.fillScreen(TFT_BLACK);                       // 全体を塗る
lcd.drawPixel(10, 10, TFT_WHITE);                // 点
lcd.drawLine(0, 0, 100, 50, TFT_YELLOW);         // 線
lcd.drawRect(10, 20, 80, 40, TFT_GREEN);         // 矩形の枠（x, y, 幅, 高さ）
lcd.fillRect(10, 70, 80, 40, TFT_BLUE);          // 塗りつぶした矩形
lcd.drawCircle(160, 60, 30, TFT_RED);            // 円（中心 x, y, 半径）
lcd.fillCircle(160, 140, 30, TFT_MAGENTA);
lcd.drawRoundRect(10, 120, 80, 40, 8, TFT_CYAN); // 角丸（最後から 2 番目が角の半径）
lcd.fillTriangle(120, 200, 150, 150, 180, 200, TFT_ORANGE);
```

画面の外にはみ出した部分は、自動で切り取られます。

サンプル [Shapes](../examples/README.ja.md#shapes) は、図形を 1 つずつ描きます。左が枠だけ、右が塗りつぶしです。

![Shapes の画面](images/examples/Shapes.png)

### 色

`TFT_BLACK` `TFT_WHITE` `TFT_RED` `TFT_GREEN` `TFT_BLUE` `TFT_CYAN` `TFT_MAGENTA`
`TFT_YELLOW` `TFT_ORANGE` `TFT_PINK` `TFT_NAVY` `TFT_DARKGREEN` `TFT_MAROON`
`TFT_PURPLE` `TFT_OLIVE` `TFT_DARKGREY` の 16 色が使えます。それ以外の色は
`TinyGFX::color565(r, g, b)` で作ります（r, g, b は 0〜255）。

```cpp
const uint16_t SKY = TinyGFX::color565(100, 180, 255);
lcd.fillRect(0, 0, 50, 50, SKY);
```

### 向き

```cpp
lcd.setRotation(1);   // 0..3。1 と 3 は横長になる
```

数が 1 増えるごとに、絵が時計回りに 90 度回ります。上下が逆に見えたら、1 と 3 を入れ替えます。

## 7. 文字を描く

**TinyGFX にはフォントが入っていません。** 文字を描くには、フォントのデータを
1 つ作ってスケッチのフォルダに置きます。

### フォントを作る

いちばん手軽なのは、ブラウザで使う [TinyGFXBuilder](https://tanakamasayuki.github.io/TinyGFX/) です。インストールは要りません。

1. 「パネル」で自分のパネルを選び、ピンの番号を入れます
2. 「フォント」で書体のカードを選びます。大きさと「使う文字」は、あとから変えられます
3. 「コード」で `.ino` を保存し、Arduino IDE で開きます

パネルの初期化とフォントが入り、文字を 1 行出すスケッチになります。続きは `setup()` や `loop()` に書き足します。
フォントは `fontBody` のような名前で入っているので、`lcd.setFont(&fontBody)` で使います。

**すでにあるスケッチに足したいとき**は、フォントを `.h` のファイルで作ります。
[Node.js](https://nodejs.org/) が入っていれば、次の 1 行で英数字と記号のフォントができます。

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --format cellfont --out my_font.h --name myFont
```

日本語も使うなら、使う文字を `--chars` に並べます。使う文字だけを入れるので小さく済みます。

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --chars "温度湿度設定" --format cellfont --out my_font.h --name myFont
```

できた `my_font.h` をスケッチ（`.ino`）と同じフォルダに置きます。
作り方の詳細とほかの方法は [FONTS.ja.md](FONTS.ja.md) にあります。

### 描く

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontCell.h>   // フォントの読み手（CellFont 形式）
#include "my_font.h"            // 作ったフォント

static const TinyGFXFontRef font = {&myFont, &tinygfxFontCellOps};

void setup() {
  // ... バスとパネルと lcd.begin() は上と同じ
  lcd.setFont(&font);
  lcd.setTextColor(TFT_WHITE);
  lcd.drawString("Hello", 10, 10);
  lcd.drawString("温度 23℃", 10, 30);   // UTF-8 のまま書ける
}
```

サンプル [HelloWorld](../examples/README.ja.md#helloworld) は、紺色の四角の中に文字を出します。

![HelloWorld の画面](images/examples/HelloWorld.png)

- `drawString` の `y` は**文字の上端**です。
- `setFont` を呼ぶまでは、文字を描いても何も出ません。

### よく使う文字の機能

```cpp
lcd.setTextColor(TFT_YELLOW);              // 文字だけを描く（背景はそのまま）
lcd.setTextColor(TFT_YELLOW, TFT_BLACK);   // 背景も塗る。数字を上書きで更新するときに
lcd.setTextSize(2);                        // 2 倍（整数倍）
lcd.drawCenterString("OK", lcd.width() / 2, 100);   // x を中心に揃える
lcd.drawRightString("123", lcd.width() - 4, 120);   // 右端を揃える
int16_t w = lcd.textWidth("Hello");        // 描いたときの幅
int16_t h = lcd.fontHeight();              // 1 行の高さ
```

数値をよく更新するなら、背景色付きで上書きすると、消してから描くよりちらつきません。

```cpp
char buf[8];
snprintf(buf, sizeof buf, "%d", count);
lcd.setTextColor(TFT_WHITE, TFT_BLACK);
lcd.drawString(buf, 10, 50, 60);           // 60 は、いちばん長い値の幅
```

最後の `60` を付けると、値が短くなって文字が届かなくなった所も背景色で塗ります。前の値の端が残りません。
`drawCenterString` と `drawRightString` でも同じように書けます。

### `print` を使う

`Serial.print` と同じ書き方をしたいときは、`TinyGFX` の代わりに `TinyGFXPrint` を使います。

```cpp
#include <TinyGFX/Print.h>

TinyGFXPrint lcd(panel);

lcd.setCursor(0, 0);
lcd.println("count:");
lcd.println(42);
```

`print(1.5)` のような小数も表示できます。CH32V003 では整数より約 0.8 KB 多く使います。
`printf` が使えるかどうかはボードのコアによります。

## 8. うまくいかないとき

| 症状 | まず確かめること |
| --- | --- |
| 何も出ない | ハードウェアのバスなら `SPI.begin()` / `Wire.begin()` を呼んだか。SSD1306 / SH1106 なら `panel.display()` を呼んだか |
| 何も出ない | `lcd.begin()` が `true` を返したか（`false` ならバッファの指定が誤り） |
| 何も出ない（I2C） | アドレス（`0x3C` / `0x3D`）とプルアップ |
| 何も出ない（SPI） | DC と CS と RST のピン番号、バックライトの電源 |
| 白黒や色が反転している | `lcd.begin()` の後に `panel.invertDisplay(true)`（または `false`） |
| 赤と青が入れ替わっている | `panel.setRgbOrder(false)`（または `true`） |
| 絵が数ピクセルずれる、端にゴミ | パネルの選び間違い。同じ寸法の別のヘッダを試す |
| 文字が出ない | `setFont` を呼んだか。フォントにその文字が入っているか |

症状から直し方を引ける表は [PANEL_TUNING.ja.md](PANEL_TUNING.ja.md) にあります。

## 9. 次に読むもの

- サンプル: [examples/](../examples/README.ja.md)
- ちらつきを消す・RAM を減らす・速くする: [GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md)
- ブラウザで画面まで作る: [BUILDER.ja.md](BUILDER.ja.md)
- フォントの作り方: [FONTS.ja.md](FONTS.ja.md)
- 画像の描き方: [IMAGES.ja.md](IMAGES.ja.md)
- 全 API: [API.ja.md](API.ja.md)
