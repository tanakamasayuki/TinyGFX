# パネルが合わないとき

> English: [PANEL_TUNING.md](PANEL_TUNING.md)

パネルのヘッダには、寸法・オフセット・初期設定が入っています。たいていは include するだけで
正しく出ます。この文書は、**出ないときに症状から直し方を引く**ためのものです。

直し方は 3 種類あります。

| | 手間 | 例 |
| --- | --- | --- |
| **実行時のメソッド** | 1 行 | 反転・ミラー・色順・オフセット |
| **ヘッダを替える** | include を 1 行 | 同じ寸法の別品種（`_SeqCom` など） |
| **`#define`** | パネルのヘッダより前に 1〜2 行 | COM ピン配置・プリチャージ・VCOMH |

COM ピン配置・プリチャージ・VCOMH は実行時には変えられません。ビルドし直します。

## 1. 何も出ないとき

まずこちらを確かめてください。設定ではなく、ここで止まっていることが多いです。

| 確かめること | どうやって |
| --- | --- |
| バスを `begin()` したか | `TinyGFXBusSPI` / `TinyGFXBusI2C` なら、スケッチが `SPI.begin()` / `Wire.begin()` を呼ぶ必要があります |
| `lcd.begin()` が `true` を返したか | `false` は設定の誤りです（バッファが `nullptr`、高さが 8 の倍数でない、寸法が 0） |
| バッファの大きさ | `static uint8_t fb[TINYGFX_PANEL::kBufferBytes];` と書けば間違えません。手で計算して足りないと、`begin()` は通ったまま RAM を壊します |
| `display()` を呼んだか（カラー TFT 以外） | SSD1306 / SH1106 と電子ペーパーは、`panel.display()` か `panel.render()` を呼ぶまで何も送りません |
| I2C のアドレス | `0x3C` か `0x3D`。モジュール裏のジャンパーで決まっています |
| 配線 | SPI なら DC・CS・RST のピン番号、I2C ならプルアップ |
| バックライト | TFT のバックライト（BL / LED）が電源かピンにつながっているか。TinyGFX はバックライトを操作しません |

`lcd.begin()` の戻り値は「設定が使えるか」です。パネルがつながっているかは分かりません
（SPI のパネルは応答を返さないため）。

## 2. 症状から引く

目で判断しやすい順に並べてあります。

| 見え方 | 直すところ | 書き方 |
| --- | --- | --- |
| 白黒（明暗）が反転している | 反転 | `panel.invertDisplay(true);` か `false`（今と逆を試す）を `lcd.begin()` の**後**に |
| 赤と青が入れ替わっている（カラー） | 色順 | `panel.setRgbOrder(false);` か `true` |
| 左右が鏡像（カラー） | ミラー X | `panel.setMirror(true, false);` |
| 上下が逆さま（カラー） | ミラー Y | `panel.setMirror(false, true);` |
| 回転 0 は合うが、1〜3 で位置がずれる（カラー） | メモリの大きさ | `panel.setGramSize(w, h);` |
| 数ピクセルずれ、端にゴミの縦縞が出る | 原点のオフセット | カラー: `panel.setOffset(x, y);` SSD1306 / SH1106: `panel.setColumnOffset(n);` |
| 1.3 インチ OLED で右端に縦縞のゴミ | コントローラの違い | `SSD1306_128x64` → `SH1106_128x64` に替える |
| 1 行おきの縞になる、上下半分が入れ替わる（OLED） | COM ピン配置 | `_SeqCom` 付きのヘッダを試す（§3） |
| 絵が上半分につぶれる（OLED） | 高さ | パネルの寸法の選び間違い。`128x32` と `128x64` を確かめる |
| 0.96 インチ 80x160 で数ピクセルずれる | 品種の違い | `ST7735_80x160` → `ST7735_80x160_Offset24` に替える |
| 新しい M5Stack Core2 / Tough / CoreS3 で正しく表示されない | コントローラの違い | `ILI9342_320x240` → `ILI9342E_320x240` に替えるか、スケッチに調べさせる（§6）。実機では未確認 |
| 丸いパネルで、四隅に描いたものが見えない（GC9A01） | 直す所はない | 四隅はガラスが無い所。中心から半径 120 の円の中に描く |
| 暗い・ちらつく（OLED） | プリチャージ・VCOMH | §4。目で判断しにくいので最後に |

### いつ呼ぶか

- `invertDisplay` / `setSleep` / `displayOn` / `setContrast` は**すぐにコマンドを送ります**。
  `lcd.begin()` の後に呼んでください。前に呼ぶと、`begin()` の初期化で上書きされます。
- `setOffset` / `setGramSize` / `setColumnOffset` はバスに触らないので、`begin()` の前でも後でも、
  どの順でも構いません。
- `setMirror` / `setRgbOrder` も `begin()` の前に呼べます。`begin()` の後で変えたときは、
  `lcd.setRotation()` を呼び直すと反映されます。

## 3. COM ピン配置（モノクロ OLED）

SSD1306 のガラスは、COM 線のつなぎ方が 2 通りあります。外から見ても分からず、
寸法からも決まりません（128x32 は Sequential、同じ 32 行の 64x32 は Alternative）。

| 値 | 意味 | 間違えたときの症状 |
| --- | --- | --- |
| `0x12` | Alternative（交互）。データシートのリセット値で、多くの品種 | — |
| `0x02` | Sequential（順番） | 1 行おきの縞、または上下半分の入れ替わり |

128x64 は両方が出回っているので、ヘッダが 2 つあります。

| ヘッダ | 配置 |
| --- | --- |
| `panels/SSD1306_128x64.h` | Alternative（多数派） |
| `panels/SSD1306_128x64_SeqCom.h` | Sequential |

縞が出たらもう一方を試してください。ほかの寸法で合わないときは、パネルのヘッダより前に
`#define TINYGFX_SSD1306_COM_PINS 0x02`（SH1106 は `TINYGFX_SH1106_COM_PINS`）と書きます。

## 4. 明るさとちらつき（モノクロ OLED）

明るさは、まず `panel.setContrast(0〜255)` で変えます。

それでも暗い・ちらつくときは、プリチャージと VCOMH を変えます。パネルのヘッダより前に書きます。

```cpp
#define TINYGFX_SSD1306_PRECHARGE 0xF1   // 既定 0x22（データシートのリセット値）
#define TINYGFX_SSD1306_VCOMH     0x40   // 既定 0x20（データシートのリセット値）
#include <TinyGFX/panels/SSD1306_128x64.h>
```

TinyGFX の既定はデータシートのリセット値です。ほかのライブラリの多くは `0xF1` / `0x40` を
送っていて、そちらのほうが明るく見えることがあります（`0x40` はデータシートの VCOMH の表に
無い値です）。

## 5. 一覧に無いパネル

ドライバのクラスを直接使い、寸法とオフセットを渡します
（[GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md#10-一覧に無いパネルを使う)）。

設定項目のうち、パネルごとに決める必要があるのは次のものだけです。ほかは寸法から計算するか、
コントローラのリセット値を使います。

| パネル | 決める項目 |
| --- | --- |
| カラー（DCS 系） | コントローラのメモリの大きさ（`setGramSize`）、ガラスの位置（`setOffset`）。必要なら色順・反転・ミラー |
| SSD1306 / SH1106 | COM ピン配置。ガラスがメモリの中央に無い品種は列オフセット（`setColumnOffset`） |

直った値をカタログに入れる方法は [DEVELOPMENT.ja.md](DEVELOPMENT.ja.md#4-パネルを追加する) にあります。
直った値を教えてもらえれば、カタログに追加します。

## 6. つながっているコントローラを調べる

### ILI9342C か ILI9342E か（M5Stack Core2 / Tough / CoreS3）

同じ製品でも、時期によってどちらかが付いていて、外からは分かりません。`DriverILI9342Auto.h` は、起動のときに読み出して調べ、
合うほうの設定を送ります。1 つのスケッチでどちらにも対応できます（実機では未確認）。

```cpp
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/DriverILI9342Auto.h>

TinyGFXBusSPI bus(SPI, /*dc*/ 15, /*cs*/ 5);   // Core2
TinyGFXDriverILI9342Auto panel(bus);
TinyGFX lcd(panel);

void setup() {
  SPI.begin();
  bus.setReadPins(/*sck*/ 18, /*sda*/ 23);     // 調べるのに使う。lcd.begin() より前に
  lcd.begin();
  // panel.isE() で、どちらだったか分かる
}
```

`setReadPins()` を忘れると読めないので、ILI9342C として動きます。ILI9342C 専用のドライバより、ESP32 で約 0.4 KB 大きくなります。
パネルの電源とバックライトは、ボードごとの電源 IC で入れます。

### ID を読む

カラーパネルで MISO（SDO）がつながっていれば、コントローラの ID を読めます。

```cpp
uint8_t id[3];
panel.readId(id);   // ILI9341 系なら 00 93 41 など
```

全部 `00` か全部 `FF` なら、データ線がつながっていません。I2C の SSD1306 / SH1106 は
書き込み専用なので読めません。

ILI9342 のほかは、TinyGFX がこの値でパネルを自動判別することはありません。どのパネルをつないだか分からないときの調べもの用です。
