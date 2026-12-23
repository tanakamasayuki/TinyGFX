# examples

> English: [README.md](README.md)

| 例 | 内容 | CH32V003 での増分（フラッシュ / RAM） |
| --- | --- | --- |
| [HelloWorld](HelloWorld) | 矩形と文字。最初に見るならこれ | +2.8 KB / +80 B |
| [Shapes](Shapes) | 図形を一通りとクリップ | +3.4 KB / +56 B |
| [FlickerFree](FlickerFree) | 帯描画でちらつきを消す | +2.7 KB / +616 B |
| [HardwareSPI](HardwareSPI) | ハードウェア SPI を使う版 | +2.7 KB / +112 B |
| [OledI2C](OledI2C) | I2C のモノクロ OLED（SSD1306） | +5.6 KB / +1.2 KB |
| [OledText](OledText) | モノクロ OLED に文字だけ。バッファなし・フォント内蔵（`TinyGFXText`） | +4.5 KB / +180 B |
| [OledText16](OledText16) | 大きな数字と小さなラベルを 1 画面に（`TinyGFXText16` と `TinyGFXText`） | +5.8 KB / +200 B |
| [OledTextGraph](OledTextGraph) | 上に文字（`TinyGFXText`）、下にグラフ（`TinyGFX` をページの範囲を指定して `render`） | +6.3 KB / +496 B |
| [BuilderDisplay](BuilderDisplay) | [TinyGFXBuilder](../docs/BUILDER.ja.md) で作った画面。値の文字の更新と、予約した場所への直接描画 | +5.7 KB / +92 B |
| [M5StackBasic](M5StackBasic) | M5Stack Core / BASIC 専用。配線なしで試せる | — |

使っていない機能はフラッシュに載らないので、増分は例によって違います。増分は空のスケッチからで、
I2C の例（Oled〜）には `Wire` で送る処理のぶん（約 2.5 KB）も入っています。

## 配線

どの例も先頭でピンを決めています（BuilderDisplay だけは `ColorDisplay.h` の中）。手元の配線に合わせて変えてください。

| 信号 | 役割 |
| --- | --- |
| SCK / MOSI | SPI。ハードウェア SPI の例では書かない（ボードの既定のピン） |
| DC | コマンドとデータの切り替え |
| CS | チップセレクト。端子が無ければ `-1` |
| RST | リセット。端子が無ければ `-1` |

配線の詳しい説明は [GUIDE_BEGINNER.ja.md](../docs/GUIDE_BEGINNER.ja.md#4-配線) にあります。

## 配線なしで試すなら M5StackBasic

[M5StackBasic](M5StackBasic) は M5Stack Core / BASIC 専用で、配線が要りません。
画面の枠・色の並び・文字の向き・図形を 1 画面に出し、違っていたときの直し方を
画面とシリアルに出します。

```sh
arduino-cli compile --profile m5stack -u -p /dev/ttyUSB0 examples/M5StackBasic
```

## フォント

TinyGFX にはフォントが入っていないので、文字を描く例は `tgfx_clock.h` を同梱しています。
数字と `:` `.` 空白の 13 文字だけのフォント（データ 71 バイト）で、次のコマンドで作ったものです。

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_8 --chars ':. ' --sets digits --format cellfont --out tgfx_clock.h --name tgfxClock
```

ほかの文字を出したいときは、[FONTS.ja.md](../docs/FONTS.ja.md) の方法でフォントを作って差し替えます。

## sketch.yaml

各例の `sketch.yaml` には、CH32V003・Uno・ESP32 などのビルド用プロファイルが入っています。

```sh
arduino-cli compile --profile uno examples/Shapes
```
