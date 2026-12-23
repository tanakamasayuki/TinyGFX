# フォントを作る

> English: [FONTS.md](FONTS.md)

**TinyGFX はフォントのデータを 1 バイトも同梱していません。** フォントは
スケッチごとに、**使う文字だけ**を入れて作ります。数字だけの時計なら数百バイト、
ASCII 全部でも 1KB 前後で済みます。

フォントは [LGFXFontToolJs](https://github.com/tanakamasayuki/LGFXFontToolJs) で作ります。
ブラウザで使うページと、コマンドラインのツールがあります（使い分けは §2）。

## 1. 仕組み

フォントは 2 つのもので描きます。

| | 何か | どこにあるか |
| --- | --- | --- |
| **フォントのデータ** | 文字の形を並べた配列 | ツールが出した `.h`。スケッチのフォルダに置く |
| **読み手（デコーダ）** | データを読んで描くコード | TinyGFX の `TinyGFX/FontCell.h` か `TinyGFX/FontU8g2.h` |

スケッチでは、この 2 つを `TinyGFXFontRef` で組にして `setFont()` に渡します。

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontCell.h>   // 読み手
#include "my_font.h"            // データ

static const TinyGFXFontRef font = {&myFont, &tinygfxFontCellOps};

lcd.setFont(&font);
```

include しなかった読み手はフラッシュに載りません。

## 2. ブラウザとコマンドの使い分け

作り方は 2 つあります。どちらも同じ LGFXFontToolJs です。

| 場面 | 使うもの |
| --- | --- |
| **まず試す・1 回だけ作る** | **ブラウザ**のページ。インストール不要 |
| **プロジェクトで管理する・CI で作り直す** | **コマンド**（`npx lgfx-font-tool`）。Node.js が要る |

- **ブラウザ**は、TTF や Google Fonts の書体、手元のフォントファイルから、その場で作って
  ダウンロードできます。出力は u8g2 形式です。
- **コマンド**は、同じコマンドからいつも同じファイルができます。作ったときのコマンドが
  ヘッダに残り、ツールの版も固定でき、`--check` で最新かどうかを CI で確かめられます。
  小さなフォントでいちばん小さくなる CellFont 形式や、ツールに入っている日本語のビットマップフォント
  （`lgfxJapanGothic` など）も、コマンドからだけ使えます。

ブラウザで試して見た目と文字が決まったら、コマンドに移してプロジェクトに入れる、という流れがおすすめです。

パネルの設定や画面の配置も一緒に作るなら [TinyGFXBuilder](BUILDER.ja.md) が手軽です。フォントは CellFont 形式で
ヘッダに入り、日本語のビットマップフォントもブラウザで使えます。

## 3. ブラウザで作る

インストールは要りません。**出力は u8g2 形式**で、TinyGFX では `TinyGFX/FontU8g2.h` で読みます
（ブラウザのページは CellFont を出しません）。

### Generator — TTF や Google Fonts から作る

<https://tanakamasayuki.github.io/LGFXFontToolJs/generator.html>

1. **Typeface** で `Google Fonts` か `Local file`（TTF / OTF / WOFF）を選ぶ
2. **Size & name** で `Em size (px)` と `Font name (C identifier)` を決める
3. **Characters** で使う文字を入れる（`Extra characters` に文字を並べる、`Extra ranges` に範囲）
4. **Generate** の `Output format` で **`u8g2 (uint8_t[])`** を選び、`Generate font` を押す
5. `Download .h` で保存し、スケッチのフォルダに置く

`u8g2 (lgfx::U8g2font)` は LovyanGFX 用なので、TinyGFX では使えません。

ダウンロードしたヘッダには `static const uint8_t <名前>[]` の配列が 1 つ入っています。
その名前を `&` を付けずに渡します（§6）。

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontU8g2.h>
#include "my_font.h"            // Download .h で保存したもの

static const TinyGFXFontRef font = {myFont, &tinygfxFontU8g2Ops};   // myFont は配列の名前
lcd.setFont(&font);
```

### Converter — 既存のフォントを変換する

<https://tanakamasayuki.github.io/LGFXFontToolJs/converter.html>

BDF、u8g2、Adafruit GFX（`GFXfont` の C ヘッダ）などのフォントファイルを読み込み、
`Target` で **`C header (u8g2, uint8_t[])`** を選んで `Download` します。

CellFont に変換したいときや、文字を絞りたいときは、コマンドの `--input` を使います（§4）。

```sh
npx lgfx-font-tool build --input MyFont.bdf --sets ascii --format cellfont --out my_font.h --name myFont
```

### そのほかのページ

| ページ | できること |
| --- | --- |
| [Viewer](https://tanakamasayuki.github.io/LGFXFontToolJs/viewer.html) | ツールに入っているフォントを、文字列を入れて見比べる |
| [Inspector](https://tanakamasayuki.github.io/LGFXFontToolJs/inspector.html) | フォントの収録文字を調べ、描けない文字が無いか文字列で確かめる |

## 4. コマンドで作る

[Node.js](https://nodejs.org/) が入っていれば、インストールせずに `npx` で使えます。

```sh
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --format cellfont --out my_font.h --name myFont
```

できた `my_font.h` をスケッチ（`.ino`）と同じフォルダに置きます。

### コマンドの組み立て

`build` に、**元の書体**・**文字**・**出力**を 1 つずつ指定します。

#### 元の書体（どれか 1 つ）

| オプション | 内容 |
| --- | --- |
| `--font <名前>` | ツールに入っているビットマップフォント。大きさは名前に入っている |
| `--google "<書体名>"` | Google Fonts の書体（SIL OFL / Apache ライセンスのものだけ）。`--em` が要る |
| `--ttf <ファイルか URL>` | 手元の TTF / OTF / WOFF。`--em` が要る。ライセンスは自分で確かめる |
| `--input <ファイル>` | 既存のビットマップフォント（BDF、u8g2、Adafruit GFX の C ソースなど）を変換する |

`--font` で使える主な名前:

| 名前 | 内容 |
| --- | --- |
| `lgfxJapanGothic_8` 〜 `_40`（4 刻み） | 日本語ゴシック（IPA フォント由来）。`P` 付きはプロポーショナル（`lgfxJapanGothicP_16` など） |
| `lgfxJapanMincho_8` 〜 `_40` | 日本語明朝。`P` 付きもある |
| `efontJA_10` / `_12` / `_14` / `_16` / `_24` | efont の日本語。`_b`（太字）・`_i`（斜体）・`_bi` もある。`efontCN` / `efontTW` / `efontKR` も同様 |
| `FreeSans9pt7b` など | Adafruit GFX の FreeFont（Sans / Serif / Mono、9・12・18・24pt） |
| `Font0` / `Font2` / `Font4` など | TFT_eSPI の標準フォント |

`--google` / `--ttf` の `--em <ピクセル>` は文字の大きさです。全角文字の送り幅がちょうど
この値になります。行の高さはこれより少し大きくなるので、高さに上限があるときは
`--max-height 16` のように指定すると、超えたときにエラーで止まります。

#### 文字（組み合わせられる）

| オプション | 例 | 内容 |
| --- | --- | --- |
| `--chars "<文字>"` | `--chars "温度設定 ℃"` | 書いた文字をそのまま |
| `--sets <ID,...>` | `--sets ascii,hiragana` | 名前付きの文字集合 |
| `--template <ID>` | `--template clock` | 用途別の組み合わせ |
| `--charset <ファイル>` | `--charset chars.txt` | 文字の一覧ファイル |

主な `--sets`:

| ID | 内容 | 字数 |
| --- | --- | ---: |
| `digits` | 0〜9 | 10 |
| `ascii` | 英数字と記号（空白〜`~`） | 95 |
| `latinExt` | アクセント付きラテン文字 | 96 |
| `hiragana` / `katakana` / `katakanaHalf` | ひらがな・カタカナ・半角カナ | 91 / 95 / 63 |
| `jaPunct` | 日本語の句読点・括弧 | 31 |
| `hanJaG1` 〜 `hanJaG6` | 小学 1〜6 年で習う漢字（累積） | 80 〜 1,026 |
| `hanJa1` / `hanJa2` | JIS 第 1 水準 / 第 2 水準の漢字 | 2,139 / 3,002 |
| `symUnits` / `symMath` / `symArrows` | 単位・数学記号・矢印 | 44 / 41 / 22 |

`--template` には `clock`、`clockJa`、`sensor`、`latinUi`、`japaneseUi`、`japaneseFull` などがあります。
全部の一覧と字数は次のコマンドで出ます。

```sh
npx lgfx-font-tool charset --list
```

`--charset` のファイルは 1 行ずつ、文字をそのまま書くか、`@ascii`（集合の ID）、
`U+00B0-U+00B1`（範囲）を書きます。`#` で始まる行はコメントです。

#### 出力

| オプション | 内容 |
| --- | --- |
| `--format cellfont` | CellFont で出す（`FontCell.h` で読む） |
| `--format u8g2 --no-wrapper` | u8g2 のデータ配列だけを出す（`FontU8g2.h` で読む）。**`--no-wrapper` を忘れない** |
| `--out <ファイル>.h` | 出力先 |
| `--name <名前>` | C の変数名。省くとファイル名から作られる |
| `--target avr` | Uno などの AVR 向けに大きさを最適化する（CellFont のみ。省略時は 32 ビット MCU 向け） |

### 例

```sh
# 時計（数字と : . と空白）
npx lgfx-font-tool build --font lgfxJapanGothic_24 --template clock --format cellfont --out clock_font.h --name clockFont

# 英数字の UI
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --format cellfont --out ui_font.h --name uiFont

# 日本語のメッセージに使う文字だけ
npx lgfx-font-tool build --font lgfxJapanGothic_12 --sets ascii --chars "温度湿度設定完了エラー℃" --format cellfont --out jp_font.h --name jpFont

# Google Fonts から、大きめの数字
npx lgfx-font-tool build --google "Noto Sans JP" --em 32 --sets digits --chars ".:-" --format cellfont --out big_digits.h --name bigDigits

# 大きな文字で ASCII を全部（u8g2 のほうが小さいことが多い）
npx lgfx-font-tool build --font lgfxJapanGothic_24 --sets ascii --format u8g2 --no-wrapper --out ascii24.h --name ascii24
```

### 仕上がりを確かめる

- `--preview sheet.png` で全文字の一覧画像を、`--preview-text "温度 23℃"` を足すとその文字列の
  見本画像を出します。
- 実行すると、字数・行の高さ・ファイルの大きさが表示されます。データ本体の大きさは、
  生成されたヘッダの `Data :` 行にあります。
- 入っていない文字を指定するとエラーで止まります。無い文字を飛ばして続けるなら
  `--allow-missing`、別の書体で補うなら `--fallback "google:Noto Sans JP"` を付けます。

### 作り直す・CI で確かめる

生成されたヘッダの先頭に、作ったときのコマンドが書いてあります（`Rebuild with:` の行）。
文字を足すときは、そのコマンドの `--chars` などを書き足して実行し直します。

プロジェクトでは、ツールの版を固定します。`npx lgfx-font-tool@3.0.0 build ...` のように版を書き、
`--pin-version` を付けると `Rebuild with:` の行にも版が入ります。版が同じなら、同じコマンドから
1 バイトも違わないファイルができます。

`--check` を付けると、ファイルを書かずに、今あるヘッダがそのコマンドの出力と同じかを確かめます
（違えば終了コード 2）。CI に入れておくと、文字を足したのに作り直し忘れた、といったことに気づけます。

```yaml
# GitHub Actions の例
- uses: actions/setup-node@v4
- run: npx --yes lgfx-font-tool@3.0.0 build --font lgfxJapanGothic_12 --sets ascii --format cellfont --out src/my_font.h --name myFont --check
```

## 5. 形式を選ぶ

読み手は 2 種類あります。どちらも約 0.7〜1KB で、大きさはほぼ同じです。
差が出るのは**データの大きさ**です。

| 形式 | 向いているもの | 作れるツール |
| --- | --- | --- |
| **CellFont**（`FontCell.h`） | 高さ 16 ピクセル以下、または文字数が少ないもの（時計の数字など） | コマンド |
| **u8g2**（`FontU8g2.h`） | 16 ピクセルを超え、かつ文字数が多いもの | コマンド、ブラウザ |

実測の例（データのバイト数）:

| 内容 | CellFont | u8g2 |
| --- | ---: | ---: |
| ASCII 95 字、8 ピクセル | 408 | — |
| ASCII 95 字、12 ピクセル | 883 | — |
| ASCII 95 字、16 ピクセル | 1,548 | **1,282** |
| 日本語 UI 向け 2,473 字、12 ピクセル | **53,026** | 59,629 |
| 時計の数字 15 字、24 ピクセル | **430** | — |

迷ったら CellFont で作り、大きな文字で ASCII 以上を使うときだけ u8g2 と比べてください。
比べるときは、同じ文字で両方の形式を作り、生成されたヘッダの `Data :` 行を見ます。

1 つのスケッチで両方の形式を使うこともできます（読み手が 2 つ載ります）。

## 6. スケッチで使う

### CellFont

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontCell.h>
#include "my_font.h"

static const TinyGFXFontRef font = {&myFont, &tinygfxFontCellOps};
```

CellFont のデータは構造体なので、**`&` を付けて**渡します。

### u8g2

```cpp
#include <TinyGFX.h>
#include <TinyGFX/FontU8g2.h>
#include "ascii24.h"

static const TinyGFXFontRef font = {ascii24, &tinygfxFontU8g2Ops};
```

u8g2 のデータは配列なので、**`&` は付けません**。

U8g2 ライブラリに入っている既製のフォント（`u8g2_font_6x10_tf` など）も、配列を
取り出せばそのまま使えます。u8g2 の配布物の `tools/font/build/single_font_files/` に
1 フォント 1 ファイルの C ソースがあります。`U8G2_FONT_SECTION` を定義してから取り込みます。

```cpp
#define U8G2_FONT_SECTION(name) TINYGFX_FONT_PROGMEM
#include "u8g2_font_6x10_tf.h"   // u8g2 の .c をヘッダにしたもの

static const TinyGFXFontRef font = {u8g2_font_6x10_tf, &tinygfxFontU8g2Ops};
```

フォントごとのライセンスはファイル先頭のコメントで確かめてください。

### 置き方の注意

- **TinyGFX.h を先に include します。** CellFont のヘッダは型が無いとエラーで止まります。
- フォントのヘッダは `static const` の配列を定義します。**1 つの `.ino` / `.cpp` からだけ**
  include してください。複数のファイルから include すると、そのぶんデータが重複します。
- AVR（Uno など）ではデータを PROGMEM に置く必要がありますが、ツールが出したヘッダは
  最初からそうなっています。手で属性を外さないでください。

## 7. 文字の位置と大きさ

```cpp
lcd.drawString("Hello", x, y);   // y は行の上端
```

- `y` は行の上端です。ベースライン（文字の下の線）ではありません。
- `lcd.fontHeight()` は 1 行の高さ（`setTextSize` の倍率込み）、`lcd.getTextAscent()` は
  行の上端からベースラインまでの距離（倍率なし）です。
- ベースラインで位置を決めるコード（U8g2 からの移植など）は、次のように直します。

```cpp
lcd.drawString(s, x, baseline - lcd.getTextAscent() * lcd.getTextSize());
```

- `setTextSize(n)` は整数倍の拡大です。小さな字を拡大すると角張るので、大きな字が
  要るときは大きいフォントを作るほうがきれいです。

## 8. ライセンス

生成されたヘッダの先頭には、元の書体の名前・作者・ライセンスが入っています。
**このコメントは消さないでください。** ファームウェアとして配布するときも、
各ライセンスの表示義務に従います。

| 元 | ライセンスの例 |
| --- | --- |
| `lgfxJapanGothic` / `lgfxJapanMincho` | IPA フォントライセンス v1.0 |
| `efont` | efont のライセンス（BSD 形式） |
| Google Fonts（`--google`） | SIL OFL 1.1 か Apache 2.0（ツールはこの 2 つの書体だけを扱う） |
| `--ttf` / `--input` | 元のファイルのライセンスを自分で確かめる |

## 9. うまくいかないとき

| 症状 | 原因と対処 |
| --- | --- |
| 何も描かれない | `setFont` を呼んでいない。または `TinyGFXFontRef` の読み手が形式と合っていない（CellFont に `tinygfxFontU8g2Ops` を組んだなど） |
| 一部の文字だけ出ない | フォントにその文字が無い。生成されたヘッダの `Coverage :` 行で確かめ、`--chars` に足して作り直す |
| `Include your renderer CellFont header before this font header` | `#include <TinyGFX.h>` をフォントのヘッダより前に書く |
| `tinygfxFontCellOps` が未定義 | `#include <TinyGFX/FontCell.h>` を忘れている |
| 複数定義のエラーや、フラッシュが妙に大きい | フォントのヘッダを複数のファイルから include している |
| u8g2 のヘッダに `lgfx::U8g2font` が出てくる | `--no-wrapper` を付けずに作った。付けて作り直す（ブラウザなら `u8g2 (uint8_t[])`） |
| 文字が別の字に化ける | `TINYGFX_FONT_SPARSE=0` / `TINYGFX_FONT_RECORDS=0` を設定していて、フォントの形式と合っていない（[GUIDE_ADVANCED.ja.md](GUIDE_ADVANCED.ja.md#コンパイル時の設定)） |
