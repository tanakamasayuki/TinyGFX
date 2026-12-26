# TinyGFX

> English: [README.md](README.md)

**Arduino のグラフィックスライブラリでおなじみの書き味を、フラッシュ 16KB・RAM 2KB の
MCU にも載る大きさにまとめたライブラリです。**

SPI のカラー TFT（ST7789 / ST7735 / ILI9341 など）も、I2C のモノクロ OLED
（SSD1306 / SH1106）も、同じ描画コードで動きます。

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>

TinyGFXBusSPI bus(SPI, /*dc*/ 3, /*cs*/ 4);
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);

void setup() {
  SPI.begin();          // バスはスケッチが用意する
  lcd.begin();
  lcd.fillScreen(TFT_BLACK);
  lcd.fillCircle(120, 120, 60, TFT_CYAN);
}
void loop() {}
```

| [BuilderDisplay](examples/README.ja.md#builderdisplay) | [Shapes](examples/README.ja.md#shapes) | [BuilderScreens](examples/README.ja.md#builderscreens)（OLED） |
| --- | --- | --- |
| ![室内モニターの画面](docs/images/examples/BuilderDisplay.png) | ![枠だけの図形と塗りつぶした図形](docs/images/examples/Shapes.png) | ![OLED に出した今の室温](docs/images/examples/BuilderScreens.png) |

## 特徴

| | |
| --- | --- |
| **使わない機能は 0 バイト** | `fillScreen` しか呼ばないスケッチに、円や文字のコードは載りません。テストでバイナリのシンボルを調べて確かめています |
| **小さい** | CH32V003 で、図形・文字・画像まで全部使っても空のスケッチから **+5.1KB / RAM +80B** |
| **フレームバッファ不要** | 画面へ直接描きます。ちらつきを消したいときだけ、小さな帯バッファを使えます |
| **動的確保なし** | `malloc` / `new` / `String` を使いません。バッファはスケッチが渡します |
| **バスを勝手に初期化しない** | `SPI.begin()` も `Wire.begin()` も呼びません。あなたが設定したピンや速度を上書きせず、SD カードなどと同じバスを共有できます |
| **標準の Arduino API だけで動く** | チップ専用の処理は、速くするためのバスの一部だけです。ほかのボードでは標準の API で動くので、Arduino が動くボードならたいてい動きます |
| **パネルはプリセット** | 買ったパネルのヘッダを 1 つ include すれば、寸法やオフセットは設定済みです |

## できること

- 図形: 点・線・矩形・円・角丸矩形・三角形（枠と塗り）、クリップ、回転
- 文字: UTF-8 の文字列、日本語を含む任意の文字、整数倍の拡大、背景色付き、中央・右揃え、`print` / `printf`
- 画像: RGB565 の配列、1bpp のアイコン、変換ツールで作った圧縮画像（透過あり）
- ちらつき対策: 画面を帯に分けて描く `TinyGFXTileCanvas`
- オフスクリーン描画: RAM バッファに描いてから貼る `TinyGFXMemoryTarget`
- 文字だけのモード: モノクロ OLED に、バッファもフォントの用意もなしで文字を出す `TinyGFXText`（5x8 フォントと特殊記号を内蔵。CH32V003 で約 +1.5 KB）。高さ 2 倍の 7x16 の `TinyGFXText16` もあり、混ぜて使える

**フォントデータは同梱していません。** 使う文字だけを
[LGFXFontToolJs](https://github.com/tanakamasayuki/LGFXFontToolJs) で作って
スケッチに入れます（[docs/FONTS.ja.md](docs/FONTS.ja.md)）。

**[TinyGFXBuilder](https://tanakamasayuki.github.io/TinyGFX/)** を使うと、パネルの設定、フォント、画面の配置をブラウザで決めて、
そのまま動くスケッチを 1 つ作れます。パネルとフォントだけでも使えます（[使い方](docs/BUILDER.ja.md)）。

## 対応しているもの

### パネル

<!-- BEGIN PANEL TABLE -->
| ドライバ | 種類 | パネル（`TinyGFX/panels/<ドライバ>_<寸法>.h`） |
| --- | --- | --- |
| **ST7789** | カラー（RGB565） | `240x240` / `135x240` / `240x320` / `240x280` / `170x320` / `172x320` |
| **ST7735** | カラー（RGB565） | `128x160` / `128x160 (FlushRgb)` / `128x128` / `80x160` / `80x160 (Offset24)` |
| **ST7796** | カラー（RGB565） | `320x480` |
| **ILI9341** | カラー（RGB565） | `240x320` |
| **ILI9342C** | カラー（RGB565） | `320x240` |
| **ILI9342E** | カラー（RGB565） | `320x240` |
| **GC9A01** | カラー（RGB565） | `240x240` |
| **JD9853** | カラー（RGB565） | `240x240` |
| **SSD1306** | モノクロ（1bpp） | `128x64` / `128x64 (SeqCom)` / `128x32` / `96x16` / `96x40` / `72x40` / `64x48` / `64x32` / `48x64` |
| **SH1106** | モノクロ（1bpp） | `128x64` |
<!-- END PANEL TABLE -->

次のパネルのドライバもあります。ピンや大きさは自分で書きます。**実機ではまだ確かめていません。**

| ドライバ | 種類 | 例 |
| --- | --- | --- |
| [SSD1681 / JD79653A / SSD1677](docs/API.ja.md#電子ペーパー) | 白黒の電子ペーパー | 1.54 インチ 200x200（M5Stack CoreInk など）、4.26 インチ 800x480 |
| [IT8951](docs/API.ja.md#電子ペーパー16-階調it8951) | 16 階調の電子ペーパー | 960x540（M5Stack Paper） |
| [CO5300](docs/API.ja.md#amoledco5300qspi) | AMOLED（RGB565） | 468x468（M5Stack StopWatch） |

### バス

| バス | ヘッダ | 使う場面 |
| --- | --- | --- |
| ハードウェア SPI | `TinyGFX/BusSPI.h` | 普通はこれ。コアの `SPI` を渡す |
| ソフト SPI | `TinyGFX/BusSoftSPI.h` | 好きなピン 4 本で。コアに SPI ライブラリが無いとき |
| I2C | `TinyGFX/BusI2C.h` | SSD1306 / SH1106 の OLED。コアの `Wire` を渡す |
| ソフト I2C | `TinyGFX/BusSoftI2C.h` | 好きなピン 2 本で |
| DMA で送る SPI | `TinyGFX/BusAsyncSPI.h`（CH32）、`TinyGFX/BusDmaSPI.h`（ESP32） | [バッファ 2 枚の帯描画](docs/API.ja.md#tinygfxdmacanvastinygfxdmacanvash)で、送りながら次を描くとき |
| QSPI | `TinyGFX/BusQSPI.h` | データ線が 4 本の AMOLED。ESP32 専用 |
| ソフト QSPI | `TinyGFX/BusSoftQSPI.h` | 同じものを、どのマイコンでも |

### ボード

`architectures=*` で、標準の Arduino API だけで動きます。

| 確かめたこと | ボード |
| --- | --- |
| 実機で表示を確認 | M5Stack BASIC（ESP32 + ILI9342C、ハードウェア SPI）、WeAct CH32X035（SH1106 128x64、I2C）、ppvision CH32X035（ST7735 80x160、ハードウェア SPI） |
| ビルドとサイズを毎回テスト | CH32V003、Arduino Uno R3、ESP32 |
| 描画結果を画素単位で毎回テスト | ホスト（PC 上で Arduino スケッチを実行する環境） |

ほかのパネルとバスの組み合わせは、ホスト上のテストで流れるバイト列と描画結果を
確かめています。実機で動いた・動かなかった報告を歓迎します。

## インストール

Arduino IDE のライブラリマネージャで **TinyGFX** を検索して入れます。
arduino-cli なら:

```sh
arduino-cli lib install TinyGFX
```

GitHub の [Releases](https://github.com/tanakamasayuki/TinyGFX/releases) から ZIP を取ってきて、
Arduino IDE の「.ZIP 形式のライブラリをインストール」で入れることもできます。

## ドキュメント

| 読みたいこと | 文書 |
| --- | --- |
| **はじめて使う**（配線・最初の表示・文字・つまずいたとき） | [docs/GUIDE_BEGINNER.ja.md](docs/GUIDE_BEGINNER.ja.md) |
| **もっと使いこなす**（ちらつき対策・容量の削り方・速くする・独自のバスやパネル） | [docs/GUIDE_ADVANCED.ja.md](docs/GUIDE_ADVANCED.ja.md) |
| **ブラウザで設定・フォント・画面を作る**（TinyGFXBuilder） | [docs/BUILDER.ja.md](docs/BUILDER.ja.md) |
| **フォントを作る** | [docs/FONTS.ja.md](docs/FONTS.ja.md) |
| **画像を作る** | [docs/IMAGES.ja.md](docs/IMAGES.ja.md) |
| 絵がずれる・色が違う・何も出ない | [docs/PANEL_TUNING.ja.md](docs/PANEL_TUNING.ja.md) |
| 全 API と、それぞれのフラッシュ増分 | [docs/API.ja.md](docs/API.ja.md) |
| 用語（バス・パネル・ドライバ…） | [docs/GLOSSARY.ja.md](docs/GLOSSARY.ja.md) |
| なぜこういう設計なのか | [docs/DESIGN.ja.md](docs/DESIGN.ja.md) |
| ライブラリの開発・テスト・パネルの追加 | [docs/DEVELOPMENT.ja.md](docs/DEVELOPMENT.ja.md) |
| サンプルスケッチ | [examples/](examples/README.ja.md) |

## ライセンス

MIT。[LICENSE](LICENSE) を見てください。GC9A01・JD9853・ILI9342E・JD79653A のドライバの初期化の値は
[LovyanGFX](https://github.com/lovyan03/LovyanGFX) のもので、BSD ライセンスです: [LICENSE-LovyanGFX.txt](LICENSE-LovyanGFX.txt)。
例 3 つに入っている `tgfx_clock.h` の数字は /efont/ のもので、こちらも BSD 形式です: [LICENSE-efont.txt](LICENSE-efont.txt)。
