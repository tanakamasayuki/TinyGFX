# examples

> English: [README.md](README.md)

| 例 | 内容 | CH32V003 での増分（フラッシュ / RAM） |
| --- | --- | --- |
| [HelloWorld](#helloworld) | 矩形と文字。最初に見るならこれ | +2.8 KB / +80 B |
| [Shapes](#shapes) | 図形を一通りとクリップ | +3.4 KB / +56 B |
| [FlickerFree](#flickerfree) | 帯描画でちらつきを消す | +2.7 KB / +616 B |
| [HardwareSPI](#hardwarespi) | ハードウェア SPI を使う版 | +2.7 KB / +112 B |
| [OledI2C](#oledi2c) | I2C の OLED（SSD1306）に図形と文字 | +5.6 KB / +1.2 KB |
| [OledText](#oledtext) | OLED に文字だけ。バッファなし・フォント内蔵（`TinyGFXText`） | +4.5 KB / +180 B |
| [OledText16](#oledtext16) | 大きな数字と小さなラベルを 1 画面に（`TinyGFXText16` と `TinyGFXText`） | +5.8 KB / +200 B |
| [OledTextGraph](#oledtextgraph) | OLED の上に文字、下にグラフ | +6.3 KB / +496 B |
| [BuilderDisplay](#builderdisplay) | [TinyGFXBuilder](../docs/BUILDER.ja.md) で作った画面に、値の更新とグラフを足したもの | +5.7 KB / +92 B |
| [BuilderScreens](#builderscreens) | OLED の画面 2 枚と警告のダイアログを、画面ごとのクラスで切り替える | +8.9 KB / +416 B |
| [M5StackBasic](#m5stackbasic) | M5Stack Core / BASIC 専用。配線なしで試せる | — |

使っていない機能はフラッシュに載らないので、増分は例によって違います。増分は空のスケッチからで、
I2C の例（Oled〜）には `Wire` で送る処理のぶん（約 2.5 KB）も入っています。

下に載せた絵は、スケッチをテスト環境で動かして取り出した、実際に描かれるものです。OLED の絵は縦横 3 倍にしてあります。

## どれから見るか

| やりたいこと | 例 |
| --- | --- |
| まず何か出したい | [HelloWorld](#helloworld)。M5Stack があるなら [M5StackBasic](#m5stackbasic) |
| 値が変わる画面を作りたい（カラー） | [BuilderDisplay](#builderdisplay) |
| 画面を何枚か切り替えたい、ダイアログを出したい | [BuilderScreens](#builderscreens) |
| 動くものを、ちらつかせずに出したい | [FlickerFree](#flickerfree) |
| OLED に文字だけ出したい | [OledText](#oledtext)。数字を大きくしたいなら [OledText16](#oledtext16) |
| OLED に図形や好きなフォントを出したい | [OledI2C](#oledi2c) |
| OLED に文字とグラフを出したい | [OledTextGraph](#oledtextgraph) |

## 配線

どの例もスケッチの先頭でピンを決めています。手元の配線に合わせて変えてください。

| 信号 | 役割 |
| --- | --- |
| SCK / MOSI | SPI。ハードウェア SPI の例では書かない（ボードの既定のピン） |
| DC | コマンドとデータの切り替え |
| CS | チップセレクト。端子が無ければ `-1` |
| RST | リセット。端子が無ければ `-1` |

配線の詳しい説明は [GUIDE_BEGINNER.ja.md](../docs/GUIDE_BEGINNER.ja.md#4-配線) にあります。
カラーの例は ST7789 240x240、OLED の例は SSD1306 128x64 用です。違うパネルなら、`panels/` の
include とパネルのクラス名を替えます。色が反転する、左右が逆になるといったときは
[PANEL_TUNING.ja.md](../docs/PANEL_TUNING.ja.md) を見てください。

---

## HelloWorld

[HelloWorld.ino](HelloWorld/HelloWorld.ino) — 紺色の四角に白い枠を付け、その中に `12:34` と書きます。

![紺色の四角に 12:34](../docs/images/examples/HelloWorld.png)

```cpp
TinyGFXBusSoftSPI bus(PIN_SCK, PIN_MOSI, PIN_DC, PIN_CS);   // どうやって送るか
TinyGFXPanelST7789_240x240 panel(bus, PIN_RST);             // 何に送るか
TinyGFX lcd(panel);                                         // 描く人
```

どの例もこの 3 行が土台です。バスやパネルが変わっても、`lcd` で描く部分は変わりません。
バスは `digitalWrite` だけで動くソフトウェア SPI なので、どのピンでも使えます。

- **文字にはフォントが要ります。** `tgfx_clock.h` がフォントのデータ、`clockFont` がそれを読む関数との
  組です。`setFont()` を呼ぶまで、文字は何も出ません。
- このフォントには**数字と `:` `.` と空白しか入っていません**。`"Hello"` と書いても出ないので、
  ほかの文字を使うときは[フォントを作り直します](#フォント)。
- `setTextSize(6)` は縦横 6 倍です。高さ 6 ドットの数字が 36 ドットになります。

**値を書き換えるには。** `setTextColor()` に 2 つ目の色（背景）を渡すと、文字の後ろを塗りながら書くので、
前の字を消さずに上書きできます。起動からの時間を出すなら、`loop()` を次のようにします。

```cpp
void loop() {
  static uint16_t shown = 0xFFFF;
  const uint16_t m = (uint16_t)(millis() / 60000UL % 1440);   // 0:00 からの分
  if (m == shown) return;                                     // 変わったときだけ描く
  shown = m;
  const char text[] = {(char)('0' + m / 600), (char)('0' + m / 60 % 10), ':',
                       (char)('0' + m % 60 / 10), (char)('0' + m % 10), 0};
  lcd.setTextColor(TFT_WHITE, TFT_NAVY);                      // 四角の色を背景に
  lcd.drawString(text, 45, 102);
}
```

桁数が変わる値なら、`lcd.drawString(text, 45, 102, 150);` のように、いちばん長いときの幅を最後に渡します。
短くなって余った所も背景の色で塗るので、前の字が残りません。

`fillRect()` で消してから書くと、消えた瞬間が見えてちらつきます。上書きならそれがありません。

## Shapes

[Shapes.ino](Shapes/Shapes.ino) — 線・四角・角丸・円・三角を、枠だけのものと塗りつぶしで 1 つずつ描きます。
図形の引数を調べるときの見本です。

![枠だけの図形と塗りつぶした図形](../docs/images/examples/Shapes.png)

| 図形 | 引数 |
| --- | --- |
| `drawLine` | 始点 x, y、終点 x, y、色 |
| `drawRect` / `fillRect` | 左上 x, y、幅、高さ、色 |
| `drawRoundRect` / `fillRoundRect` | 左上 x, y、幅、高さ、**角の半径**、色 |
| `drawCircle` / `fillCircle` | **中心** x, y、半径、色 |
| `drawTriangle` / `fillTriangle` | 頂点 3 つの x, y、色 |

最後の円はクリップの例です。`setClipRect()` から `clearClipRect()` までの間は、指定した四角の外に
何も描かれません。半径 60 の円が、100x30 の窓からのぞいた形になります。

```cpp
lcd.setClipRect(10, 200, 100, 30);
lcd.fillCircle(60, 215, 60, TFT_BLUE);
lcd.clearClipRect();                     // 戻し忘れると、以後の描画が全部この中だけになる
```

呼んでいない図形はフラッシュに載りません。この例の +3.4 KB は全部呼んだときの大きさなので、
使うものだけを書き写せば小さくなります。図形ごとの大きさは [API.ja.md の値札](../docs/API.ja.md#値札)にあります。

## FlickerFree

[FlickerFree.ino](FlickerFree/FlickerFree.ino) — 枠の中を円が跳ね回ります。毎回画面全体を描き直していますが、
ちらつきません。

![枠の中の円](../docs/images/examples/FlickerFree.png)

直接描くと「消す → 描く」の途中がパネルに見えます。`TinyGFXTileCanvas` は画面を横長の帯に分け、
**RAM の中で 1 帯ぶんを描き終えてから**送るので、途中が見えません。

```cpp
static uint16_t band[WIDTH * BAND_ROWS];
TinyGFXTileCanvas canvas(panel, band, sizeof(band) / sizeof(band[0]));   // バイト数でなく画素数

canvas.render([&](TinyGFX& g) {          // 帯の数だけ呼ばれる
  g.drawRect(0, 0, WIDTH, HEIGHT, TFT_DARKGREY);
  g.fillCircle(ball.x, ball.y, 16, TFT_CYAN);
});
```

- 座標は**いつも画面全体**で考えます。どの帯を描いているかは気にしません。
- 中身は 1 画面につき帯の数だけ呼ばれます（1 行の帯なら 240 回、16 行なら 15 回）。
  **センサーを読む、値を進めるといった処理は `render` の外**に置いてください。中に書くと、帯ごとに
  値が変わって絵がずれます。
- 帯の行数を変えても絵は同じです。変わるのは RAM と速さだけです。

| 帯 | RAM（幅 240） | 向いているマイコン |
| --- | ---: | --- |
| 1 行 | 480 B | CH32V003（RAM 2 KB） |
| 4 行 | 1,920 B | RAM 2 KB の Uno では、ほとんど残らない |
| 16 行 | 7,680 B | ESP32 など |

**動いた所だけを送るには。** 範囲を渡すと、そこだけを描き直して送ります。円は 1 回に最大 3 ドット動くので、
前の位置も入る 39x39 で足ります。送る量は 115,200 バイトから 3,042 バイトに減ります。

```cpp
static void drawScene(TinyGFX& g) {      // 描く内容は全体のときと同じ
  g.drawRect(0, 0, WIDTH, HEIGHT, TFT_DARKGREY);
  g.fillCircle(ball.x, ball.y, 16, TFT_CYAN);
}

canvas.render(drawScene);                                      // setup() で 1 回、全体を描く
canvas.render(drawScene, ball.x - 19, ball.y - 19, 39, 39);    // loop() では円のまわりだけ
```

文字や数値が変わるだけの画面なら、帯は要りません。[HelloWorld](#helloworld) のように背景色つきで
上書きするほうが、RAM もフラッシュも小さく済みます。

## HardwareSPI

[HardwareSPI.ino](HardwareSPI/HardwareSPI.ino) — 色を変えながら四角を入れ子に描きます。
[HelloWorld](#helloworld) と違うのはバスの宣言と、`SPI.begin()` だけです。

![入れ子の四角](../docs/images/examples/HardwareSPI.png)

```cpp
TinyGFXBusSPI bus(SPI, /*dc*/3, /*cs*/4, /*freq*/24000000UL);

void setup() {
  SPI.begin();     // バスはスケッチのもの。TinyGFX は始めも終わりもしない
  lcd.begin();
```

- **`SPI.begin()` を忘れると何も出ません。** TinyGFX が呼ばないのは、SD カードなどと同じ線を使えるようにする
  ためです（[SPI の共有](../docs/GUIDE_ADVANCED.ja.md#sd-カードなどと-spi-を共有する)）。
- SCK と MOSI はボードの既定のピンです。ESP32 のようにピンを選べるコアでは
  `SPI.begin(sck, miso, mosi);` と渡します。
- 絵が乱れるときは、まず周波数を下げてください。長いジャンパー線では 24 MHz が通らないことがあります。
- `startWrite()` 〜 `endWrite()` で挟むと、その間 CS を下げたままにします。小さい図形をたくさん描くときに
  速くなります。**挟んでいる間は、同じ SPI のほかの機器を使わない**でください。

CH32V003 では、コアによってハードウェア SPI がまだ使えません。そのときは HelloWorld のソフトウェア SPI を使います。

## OledI2C

[OledI2C.ino](OledI2C/OledI2C.ino) — 128x64 の OLED に、枠・四角・円・`12:34` を出します。描く関数は
カラーと同じです。違いは 2 つあります。

![枠、四角、円、12:34](../docs/images/examples/OledI2C.png)

```cpp
static uint8_t framebuffer[TinyGFXPanelSSD1306_128x64::kBufferBytes];   // 1,024 バイト
TinyGFXPanelSSD1306_128x64 panel(bus, framebuffer);

lcd.drawString("12:34", 12, 40);   // RAM に描いただけ
panel.display();                   // ここで初めて画面に出る
```

1. **画面のぶんの RAM が要ります。** このパネルは縦 8 ドットをまとめて 1 バイトで受け取るので、1 ドットだけを
   送れません。そのためいったん RAM に描きます。
2. **`panel.display()` を呼ぶまで何も出ません。** 送るのは変わった段（8 行単位）だけなので、
   毎回呼んでも、変わっていなければほとんど送りません。

色は「0 なら消灯、それ以外は点灯」です。`TFT_RED` でも白でも同じように光ります。

**値を書き換えるには。** 消灯色を背景にして上書きし、`display()` を呼びます。途中は RAM の中なので、
消してから描いてもちらつきません。

```cpp
lcd.setTextColor(TFT_WHITE, TFT_BLACK);
lcd.drawString("12:35", 12, 40);
panel.display();                         // この文字は 1 段に収まるので、送るのは最大 128 バイト
```

**RAM が足りないときは**、1 段ぶん（128 バイト）のバッファにして `panel.render()` で描きます。描く内容を
関数にまとめ、段の数だけ呼んでもらいます。`display()` は要りません。

```cpp
static uint8_t band[128];
TinyGFXPanelSSD1306_128x64 panel(bus, band, /*bufferPages*/ 1);

static void drawScene(TinyGFX& g) {      // 毎回、画面の全部を描く
  g.drawRect(0, 0, WIDTH, HEIGHT, TFT_WHITE);
  g.drawString("12:34", 12, 40);
}

panel.render(lcd, drawScene);
```

何も出ないときは、アドレスを `0x3D` に変えてみてください。1.3 インチのモジュールは SH1106 のことが多く、
そのときは `panels/SH1106_128x64.h` を使います。

## OledText

[OledText.ino](OledText/OledText.ino) — OLED に文字だけを出します。画面のバッファもフォントの用意も要らない、
いちばん小さい方法です。`print()` した文字がそのままパネルに送られます。

![文字の行と、電池と電波の印](../docs/images/examples/OledText.png)

```cpp
TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TINYGFX_PANEL> text(bus);   // TINYGFX_PANEL は include したパネルを指す

text.setCursor(0, 2);                   // ドットではなく、文字の列と行
text.print("Temp 23.5" TGFX_SYM_DEG "C");
```

- 128x64 に **25 文字 × 8 行**入ります。`setCursor()` は文字単位で、行は 8 ドットごとです。
- `display()` は要りません。書いた文字の後ろも一緒に送るので、**上書きすれば前の字は消えます**。
- `TGFX_SYM_〜` は電池や矢印などの記号です。`#define TINYGFX_TEXT_SYMBOLS 1` を
  **include より前に**書いたときだけ使えます。
- 使う文字が決まっているなら、`TINYGFX_TEXT_FIRST` / `LAST` で範囲を絞るとフラッシュが減ります。
  数字だけでよければ `'+'` 〜 `':'` にします。

**短くなった値の跡を消すには。** `100` の上に `99` と書くと、最後の `0` が残ります。書いた後に、
いちばん長い値が届く列までを消してください。

```cpp
text.setCursor(5, 2);
text.print(value);      // 最大 3 文字
text.clearTo(8);        // 5 + 3。8 列目より右は残る
```

長さが決まらない文字なら `clearToEndOfLine()` で行末まで消せます。右に書いたものも消え、送る量も増えます。

図形、日本語、好きな大きさの文字は出せません。それが要るなら [OledI2C](#oledi2c) の方法を使います。
使える記号の一覧は [GUIDE_ADVANCED.ja.md](../docs/GUIDE_ADVANCED.ja.md#文字だけを出す-tinygfxtext) にあります。

## OledText16

[OledText16.ino](OledText16/OledText16.ino) — 真ん中に大きな温度、上下に小さなラベルを出します。
温度は 0.5 秒ごとに変わります。

![大きな 23.5 と小さなラベル](../docs/images/examples/OledText16.png)

```cpp
TinyGFXText<TINYGFX_PANEL> small(bus);     // 25 文字 × 8 行
TinyGFXText16<TINYGFX_PANEL> big(bus);     // 18 文字 × 4 行

small.begin();                             // 同じパネルなので、始めるのは片方だけ
```

- `TinyGFXText16` は高さが 2 倍の文字です。**行の数え方は小さい文字と同じ 8 ドット単位**なので、
  `big.setCursor(0, 2)` は 2 行目と 3 行目を使います。
- 大きい文字に使う範囲を `'-'` 〜 `':'` に絞っています。数字だけなら英字のぶんのフラッシュが要りません。
- 上下を逆に取り付けたときの `setFlip(true)` は、`small` と `big` の**両方に**呼びます。

単位は、大きい数字の終わった所に続けて書きます。桁数が変わっても位置が合います。

```cpp
big.print(tenths % 10);
small.setCursorPixel(big.getCursorX(), 3);   // 大きい文字のすぐ右、下半分の行
small.print(TGFX_SYM_DEG "C");
small.clearToEndOfLine();                    // 桁が減ったときの跡を消す
```

`clearToEndOfLine()` を `small` で呼んでいるので、消えるのは 3 行目だけです。桁数が変わる値なら、
2 行目も消えるように `big.clearToEndOfLine()` を、単位を書く前に呼んでください。

温度を 10 倍の整数（`tenths`）で持つのは、`float` の `print()` が CH32V003 で約 2 KB かかるためです。

## OledTextGraph

[OledTextGraph.ino](OledTextGraph/OledTextGraph.ino) — 上の 3 行に今の値と最小・最大、その下に流れるグラフを
出します。文字は `TinyGFXText`、グラフは `TinyGFX` です。

![3 行の文字の下にグラフ](../docs/images/examples/OledTextGraph.png)

| 段 | ドット | 描くもの |
| --- | --- | --- |
| 0〜2 | 0〜23 | 文字。`TinyGFXText` がパネルに直接送る |
| 3〜7 | 24〜63 | グラフ。`panel.render()` が 1 段ずつ描いて送る |

2 つが同じパネルを使えるのは、**縦 8 ドットの段で場所を分けている**からです。`render()` に段の範囲を渡すと、
その段だけを送り、文字の段には触りません。

```cpp
static uint8_t band[WIDTH];                                    // 1 段ぶん、128 バイト
TINYGFX_PANEL panel(bus, band, /*bufferPages*/ 1);

panel.render(lcd, [](TinyGFX& g) { drawGraph(g); }, GRAPH_PAGE, GRAPH_PAGES);
```

- 範囲を付けない `panel.render(lcd, draw)` は全部の段を送るので、**文字が消えます**。
- `drawGraph()` は 5 段ぶん、5 回呼ばれます。値の読み取りは `loop()` で済ませておきます。
- 初期化は `lcd.begin()` の 1 回だけです。`text.begin()` は呼ばず、`text.clear()` で画面を消します。

**自分の値をグラフにするには**、`readLevel()` を 0〜100 を返す関数に替えます。

```cpp
static uint8_t readLevel() {
  return (uint8_t)((uint32_t)analogRead(A0) * 100 / 1023);   // 10 ビットの ADC。ESP32 なら 4095
}
```

グラフの高さは `GRAPH_PAGE`（始まる段）と `GRAPH_PAGES`（段の数）で変えられます。文字の行と
重ならないようにしてください。

## BuilderDisplay

[BuilderDisplay.ino](BuilderDisplay/BuilderDisplay.ino) — 電池・温度・湿度と棒グラフの室内モニターです。
[TinyGFXBuilder](../docs/BUILDER.ja.md) が書き出したスケッチを、手で書き換えて仕上げました。ページで
見本の「カラーの画面」を開くと、元の画面を見られます。バッファは使わず、パネルに直接描いています。

![棒グラフの付いた室内モニター](../docs/images/examples/BuilderDisplay.png)

書き換えたのは次の 3 つです。

| 関数 | 元 | 変えたこと |
| --- | --- | --- |
| `drawMain()` | ページが出したまま | 値の 3 行を抜いた。変わらない部分だけを最初に 1 回描く |
| `drawTemp()` など | `drawMain()` にあった値の行 | 関数に分け、`...` の代わりに受け取った文字を描く |
| `addToGraph()` | 空けておいた場所（コメントだけ） | 自分で描いた |

**値は、消さずに上書きします。** 後ろの色と、いちばん長い値の幅を渡します。

```cpp
g.setTextColor(0x9F35, 0x1945);         // 文字の色, 後ろの色
g.drawRightString(text, 232, 6, 52);    // 最後の 52 が幅
```

後ろの色には、その値がある場所の色を渡します。電池は上の帯の上なので `0x1945`、温度は黒の上なので `0x0000` です。
幅を渡しておくと、`100%` が `9%` になって余った左側も塗られるので、前の字が残りません。

**グラフは、新しい棒の列だけを描きます。** 上の空きを黒、下を緑で塗るので、前の棒を消す必要がありません。

- 値が変わったときだけ描くので（`if (temp != shown)`）、送る量も減ります。
- 温度は 10 倍の整数で持ち、`oneDecimal()` で `21.5` の形にします。
- フォントのデータはファイルの最後にあります。入っているのは**この画面で使う文字だけ**です。
  ほかの文字を出したいときは、ページで文字を足して書き出し直します。

ダイアログ、ボタンでの切り替え、画像の上の値など、ほかの書き換え方は
[BUILDER.ja.md の例](../docs/BUILDER.ja.md#3-例で覚える書き換え方)に 12 個あります。

## BuilderScreens

[BuilderScreens.ino](BuilderScreens/BuilderScreens.ino) — OLED に「今の室温」と「最高と最低」を 5 秒ずつ出します。
28 度を超えると、上に警告が開きます。センサーの代わりに温度を上げ下げしているので、つなぐのは OLED だけです。

| 今の室温 | 最高と最低 | 警告 |
| --- | --- | --- |
| ![OLED に出した今の室温](../docs/images/examples/BuilderScreens.png) | ![OLED に出した最高と最低](../docs/images/examples/BuilderScreens-2.png) | ![OLED に出した警告](../docs/images/examples/BuilderScreens-3.png) |

**手で書いたのは `BuilderScreens.ino` だけです。** ほかは [TinyGFXBuilder](../docs/BUILDER.ja.md) の見本「何枚かの画面とダイアログ」を、
このフォルダーに保存したものです。画面を直すときは、ツールで直してもう一度保存します。`.ino` はそのまま残ります。

| ファイル | 中身 |
| --- | --- |
| `BuilderScreens.ino` | 値の計算と、画面の切り替え |
| `Screens.h` | 下のファイルを読み込むだけ |
| `MainScreen.h`、`RecordsScreen.h`、`AlertScreen.h` | 画面 1 枚ずつ |
| `Display.h` | 配線とパネル |
| `DisplayData.h` | フォント |

画面 1 枚がクラス 1 つになっています。使うのは次の 2 つだけです。

```cpp
mainScreen.show();         // この画面を出す
mainScreen.temp("21.5");   // 値を変える
```

**値は、どの画面が出ているかを気にせずに渡します。** 出ていない画面は覚えるだけで、次に出たときに今の値が出ます。
同じ値なら何も描きません。`giveValues()` は、毎回すべての画面に渡しているだけです。

```cpp
mainScreen.temp(text);
alertScreen.over(text);
recordsScreen.highest(oneDecimal(highest, text));
```

**画面の切り替えは `chooseScreen()` にまとめてあります。** ボタンで切り替えるなら、ここを書き換えます。
`shown` は今出ている画面で、違うときだけ `show()` を呼ぶので、何度呼んでもちらつきません。

```cpp
if (shown != &alertScreen) alertScreen.show();
```

**ダイアログを閉じるときは、下の画面を `show()` するだけです。** 開いているあいだに変わった温度も、閉じると反映されています。

- バッファは 8 行分の 128 B です。値が変わると、その場所に掛かる帯だけを描き直して送ります。
- 画面を直したいときは、ページで直して書き出し直し、`// ---- by hand` より上とファイルの最後のデータを差し替えます。

## M5StackBasic

[M5StackBasic.ino](M5StackBasic/M5StackBasic.ino) — M5Stack Core / BASIC 専用です。配線が要らないので、
実機で最初に試すのに向いています。

![色の帯、数字、図形](../docs/images/examples/M5StackBasic.png)

```sh
arduino-cli compile --profile m5stack -u -p /dev/ttyUSB0 examples/M5StackBasic
```

1 画面で、設定が合っているかを一通り確かめられます。違っていたときの直し方はシリアル（115200 bps）にも出ます。

| 見る所 | 正しい絵 | 違っていたら |
| --- | --- | --- |
| 画面全体 | 黒い背景 | 真っ暗ならバックライト（GPIO32）。白黒が逆なら `panel.invertDisplay(false);` を `lcd.begin()` の**後**に |
| 外枠 | 四辺とも白い線が見える | 欠けていれば、パネルの寸法かオフセット |
| 上の 3 本 | 左から赤・緑・青 | 青・緑・赤なら `panel.setRgbOrder(false);` を `lcd.begin()` の前に |
| 数字 | `0123456789` と読める | 鏡文字や逆さなら `panel.setMirror(true, false)` などを `lcd.begin()` の前に |
| 下の図形 | 円・三角・交差する線 | — |

自分のスケッチに使うときは、次の 2 つも忘れずに写してください。

- **バックライト（GPIO32）を `HIGH` にする。** TinyGFX はバックライトを操作しません。
- **SD カードの CS（GPIO4）を `HIGH` にする。** 画面と同じ SPI につながっているので、選ばれたままだと
  じゃまをします。

---

## フォント

TinyGFX にはフォントが入っていないので、HelloWorld・OledI2C・M5StackBasic は `tgfx_clock.h` を同梱しています。
数字と `:` `.` 空白の 13 文字だけのフォント（データ 97 バイト）で、次のコマンドで作ったものです。

```sh
npx lgfx-font-tool build --font efontJA_10 --chars ':. ' --sets digits --format cellfont --out tgfx_clock.h --name tgfxClock
```

ほかの文字を出したいときは、[FONTS.ja.md](../docs/FONTS.ja.md) の手順で作って差し替えてください。
OledText・OledText16・OledTextGraph の文字は内蔵のフォントなので、用意は要りません。

## sketch.yaml

各例の `sketch.yaml` に CH32V003・Uno・ESP32 などのビルド設定が入っています。

```sh
arduino-cli compile --profile uno examples/Shapes
```
