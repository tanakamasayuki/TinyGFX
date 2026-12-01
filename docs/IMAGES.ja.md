# 画像を描く

> English: [IMAGES.md](IMAGES.md)

画像を描く方法は 3 つあります。データをどこから持ってくるかで選びます。

| 方法 | 渡すもの | ツール | 向いているもの |
| --- | --- | --- | --- |
| `pushImage` | RGB565 の配列（RAM 上） | 要らない | 実行時に作った画像、オフスクリーンに描いたもの |
| `drawBitmap` | 1bpp のビット配列 | 要らない（ネットのアイコン変換ツールの出力がそのまま使える） | 単色のアイコン |
| `drawImage` | 変換ツールが作った画像 | **gfx-image-tool** | PNG などから作る画像全般。圧縮・透過あり |

PNG や JPEG の画像を載せたいなら `drawImage` を使います。

## 1. `drawImage` — 変換ツールで作った画像

[gfx-image-tool](https://www.npmjs.com/package/gfx-image-tool) は、画像ファイルを C の配列に
変換するツールです。TinyGFX 向けに出力すると、**画像ごとに一番小さくなる符号化を自動で選びます**。

| 符号化 | 向いている絵 |
| --- | --- |
| RGB565 そのまま | 写真、色数の多い絵 |
| RLE | 色数が多く、同じ色が続く絵 |
| RLE + 16 色パレット | アイコンや UI の部品（いちばん小さくなりやすい） |
| 1bpp（横詰め / 縦詰め） | 2 色の絵 |

どの符号化を選んでも、スケッチの書き方は同じです。使った符号化の読み手だけがフラッシュに載ります
（1 つあたり約 400 バイト）。

### 手順

[Node.js](https://nodejs.org/) が要ります。スケッチのフォルダで:

```sh
npx gfx-image-tool init .
```

`images/` フォルダと設定ファイル `images/.imagesconfig` ができます。設定ファイルの
`target` を **`tinygfx`** に書き換えます。

```ini
[general]
target = tinygfx
```

`images/` に PNG などを入れて、変換します。

```sh
npx gfx-image-tool build .
```

スケッチのフォルダに `images.h` ができます。

```
MySketch/
  MySketch.ino
  images.h              ← できたもの。全部の画像が入っている
  images/
    .imagesconfig
    logo.png
    icon_ok.png
```

スケッチでは `<TinyGFX/Image.h>` の後に `images.h` を include し、
`<ファイル名>Ref` を `drawImage` に渡します。

```cpp
#include <TinyGFX.h>
#include <TinyGFX/Image.h>
#include "images.h"

void setup() {
  // ... バスとパネルと lcd.begin()
  lcd.drawImage(&logoRef, 0, 0);
  lcd.drawImage(&icon_okRef, 100, 40);
}
```

- 画像を足したり替えたりしたら、もう一度 `build` します。
- ファイル名の記号は C の名前に直されます（`my icon.png` → `my_iconRef`、
  `sub/icon.png` → `sub_iconRef`）。
- 画像は**まとめて変換**してください。読み手は符号化ごとに 1 回しか載らないので、
  ツールはプロジェクト全体で合計が小さくなるように選びます。
- `images.h` は 1 つの `.ino` / `.cpp` からだけ include します。

### 透明な部分

PNG の透明（アルファ）は、そのまま透明として扱われます。透明な画素は描かず、
下の絵が残ります。

アルファの無い画像で特定の色を透明にしたいときは、設定ファイルで画像ごとに指定します。

```ini
[image "icon_ok.png"]
source_key = 000000     # 黒を透明にする
```

1bpp の画像は、0 のビットが透明です。1 のビットは元の画像の明るいほうの色で描かれます。

### 画像ごとの設定

`images/.imagesconfig` に `[image "<パターン>"]` の節を書くと、画像ごとに変換を変えられます。

```ini
[image "icons/*.png"]
mode = monochrome          # 2 値にして 1bpp にする
threshold = 128

[image "photo.png"]
dither = floyd-steinberg   # 減色のときのディザ（none / floyd-steinberg / bayer2 / bayer4 / bayer8）
```

変換後の見た目を確かめるには、`[preview]` の `output_dir` を有効にするか、
`build` に `--preview <フォルダ>` を付けます。変換後の画素が PNG で出ます。

### 1 枚だけ変換する

プロジェクトを作らずに、1 枚だけ変換することもできます。

```sh
npx gfx-image-tool build logo.png --target tinygfx --out logo.h
```

### 番号で画像を選ぶ

`images.h` には、全画像の一覧 `images_file_refs[]` も入っています。

```cpp
lcd.drawImage(images_file_refs[2], 0, 0);   // 3 枚目の画像（添字は 0 から）
```

**添字が定数なら、使った画像だけが載ります。** 添字が実行時の変数だと、どれが選ばれるか
分からないので**全部の画像がフラッシュに載ります**。CH32V003 では、画像 11 枚の一覧を
変数で引いただけで 6KB 以上増えました。

### ツールの版を固定する

生成した `images.h` をリポジトリに入れて共有するなら、版を書いて実行すると
いつも同じ出力になります。

```sh
npx gfx-image-tool@1.0.1 build .
npx gfx-image-tool@1.0.1 build . --check   # 作り直さずに、images.h が最新か確かめる
```

## 2. `drawBitmap` — 1bpp のアイコン

1 ピクセル 1 ビットの配列を、指定した色で描きます。0 のビットは描きません（透明）。

```cpp
static const uint8_t heart[] TINYGFX_FONT_PROGMEM = {
  0x66, 0xFF, 0xFF, 0xFF, 0x7E, 0x3C, 0x18, 0x00,
};

lcd.drawBitmap(10, 10, heart, 8, 8, TFT_RED);
```

- ビットの並びは Adafruit GFX・U8g2（XBM ではない形式）・LovyanGFX の `drawBitmap` と同じです。
  各行の左端が最上位ビットで、行はバイト単位で始まります（1 行 `(幅 + 7) / 8` バイト）。
- 配列には `TINYGFX_FONT_PROGMEM` を付けます。AVR ではこれが無いと化けます。
- 背景も塗りたいときは、先に `fillRect` で塗ります。

## 3. `pushImage` — RGB565 の配列

RGB565 の `uint16_t` 配列を、そのまま描きます。

```cpp
lcd.pushImage(x, y, w, h, pixels);                // 全部描く
lcd.pushImage(x, y, w, h, pixels, TFT_BLACK);     // TFT_BLACK の画素は飛ばす
```

- 配列は行ごとに左から右、上から下の順です。
- **AVR では配列を RAM に置いてください。** AVR 以外（ESP32、CH32V など）では
  `static const` の配列（フラッシュ）でもそのまま渡せます。AVR でフラッシュの画像を
  描きたいときは `drawImage` を使います。
- バイト順が逆の配列（上位と下位が入れ替わっている）は、`tinygfx_swapBytes565(data, count)` で
  その場で入れ替えてから渡します。

オフスクリーンに描いたものを貼る使い方は [GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md#6-オフスクリーンに描く) にあります。

## 4. モノクロ OLED に全画面の絵を貼る

SSD1306 / SH1106 のバッファは「1 バイトが縦 8 ピクセル」の縦詰めです。gfx-image-tool で
縦詰めの 1bpp（`bitmap1v`）にした画像は、ページの境目（y が 8 の倍数）に置くなら
バッファへそのまま写せます。

```cpp
if (!panel.pushVBitmap(0, 0, 128, 64, splash_vData)) {
  lcd.drawImage(&splash_vRef, 0, 0);   // 揃っていなければ普通の経路で
}
panel.display();
```

`pushVBitmap` は、位置がページに揃っていない・回転している・画面からはみ出す、のどれかで
`false` を返します。そのときは `drawImage` で描けば、結果は同じです。

縦詰めを選ばせるには、設定ファイルで `format = bitmap1v` と `mode = monochrome` を指定します。

## 5. 大きさの目安

読み手（デコーダ）の大きさ。どれも使わなければ 0 バイトです。

| | CH32V003 | AVR | ESP32 |
| --- | ---: | ---: | ---: |
| RGB565 そのまま | 400 | 638 | 492 |
| RLE | 387 | 663 | 467 |
| RLE + パレット | 395 | 679 | 483 |
| 1bpp | 392〜400 | 654〜690 | 592 |
| `drawBitmap` | 308 | 368 | — |

1 枚の画像の大きさの上限は、RLE 系で 64KB、それ以外はフラッシュの容量までです。
