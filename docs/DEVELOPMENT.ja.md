# 開発ガイド

> English: [DEVELOPMENT.md](DEVELOPMENT.md)

TinyGFX そのものに手を入れる人向けです。テストの回し方、パネルの追加、生成物の作り直し、
実機での確認、リリースの手順をまとめます。

## 1. リポジトリの構成

```
src/
  TinyGFX.h               入口。描画・型・色を読み込む
  TinyGFX/                バス・ドライバ・フォントと画像の読み手・拡張
  TinyGFX/panels/         パネルのヘッダ（生成物。手で直さない）
examples/                 サンプル。各フォルダに sketch.yaml
tests/                    pytest のテスト一式
tools/
  gen_panels.py           パネルのカタログ → panels/*.h・README の表・keywords.txt・web/src/panels.js
  gen_text_font.py        TinyGFXText / TinyGFXText16 の内蔵フォント（misc-fixed 5x8 / 7x14）
  gen_u8g2_ref.mjs        u8g2 デコーダのテストの参照画像を作る
  bump_version.py         リリース時の版上げ（共通ツールキット）
  release_hooks/          リリース用のブランチと ZIP から web/ を外す
docs/                     利用者向けの文書（日英）
docs/emu/                 組込み検証プラットフォームの設計（内部の記録、日本語のみ）
docs/builder/             TinyGFXBuilder の方針（内部の記録、日本語のみ）
web/                      TinyGFXBuilder（ES モジュール、ビルドなし）。そのまま GitHub Pages に公開する
```

## 2. 決まりごと

- **大きさは実測で決めます。** 機能やスイッチを足すときは、CH32V003 での増分を測り、
  [API.ja.md](API.ja.md) の値札か [DESIGN.ja.md](DESIGN.ja.md) に数字を載せます。測っていないスイッチは入れません。
- **使わないものが載らない形を壊さない。** 未使用の関数はリンカ（`--gc-sections`）が消しますが、
  参照の連鎖がつながると消えなくなります。次の規則を守ってください。`tests/linkprune/` が
  構成ごとに「載っていてはいけないシンボル」を最終バイナリで検査します。

| # | 規則 | 破るとどうなるか |
| --- | --- | --- |
| R1 | 描画のメソッドを仮想関数にしない | vtable が全メソッドを参照し、1 つ使うと全部載る |
| R2 | 関数ポインタの表を持たない | vtable と同じ。表に並べたものが全部載る |
| R3 | コアから拡張ヘッダを参照しない（参照は拡張 → コアの一方向） | `Print` やフォントの読み手を全員が払う |
| R4 | コアで `Serial` を参照しない（デバッグ出力・アサートも） | 1 行で `Print` 一式、書式によっては浮動小数点まで載る |
| R5 | コンストラクタや `begin()` で全機能を初期化しない | 既定フォントを設定するだけでフォントのデータが載る |
| R6 | パネルを自動判別しない（使うパネルは型で指定する） | 全パネルの初期化の表が載る |
| R7 | 共通の小道具に重い依存を持たせない | 軽い機能が小道具経由で重いものを引く |
| R8 | `switch` や表で全機能を並べる入口を作らない | 1 つの入口から全部がたどれる |
| R9 | 関数内 `static` を使わない | ガード変数と初期化のコードが載り、消えなくなる |
- **Arduino のコアはインストールしません。** ビルドはすべて `sketch.yaml` のプロファイルで行い、
  arduino-cli が版を固定したプラットフォームを取ってきます。
- **作業は `main` で行います。**
- 文書は日本語版を正とし、英語版を合わせます（利用者向けの文書は両方）。コード中のコメントは英語です。

## 3. テスト

[uv](https://docs.astral.sh/uv/) と arduino-cli が要ります。実機は要りません。

```sh
cd tests
uv sync
uv run pytest -v -s          # 全部（-s でサイズの表が出る）
uv run pytest linkprune -v   # 1 つだけ
```

初回は arduino-cli がプラットフォームを取ってくるので時間がかかります。
同じスケッチを並行してビルドしないでください（arduino-cli のビルドフォルダが衝突します）。

### 段階

| 段階 | 何を見るか | 例 |
| --- | --- | --- |
| **大きさ** | ビルドして、サイズとシンボル表を見る。実行しない | `footprint/`・`linkprune/` |
| **描画** | PC 上で Arduino スケッチを動かし（`lang-ship:host`）、描いた画素やバスに流れたバイトを検査する | `primitive/`・`clip/`・`tile/`・`text/`・`i2c/`・`hostbus/` など |
| **移植性** | examples とパネルとヘッダが CH32V003 / Uno / ESP32 でビルドできるか | `build_matrix/` |
| **実機** | M5Stack で描いた絵が、ホストで作った正解と 1 画素も違わないか | `hw/m5stack/`（`.env` を渡したときだけ） |

ビルドだけのテストは `tests/tinygfx_build.py` の `PLATFORMS` で版を固定したプロファイルを
自動で作ります（`tests/output/profiled/`）。プラットフォームを足すときはそこに 1 行足します。

### サイズの予算

`footprint/` は、CH32V003 で空のスケッチからの増分が予算内かを検査します。
予算を超えたら、まず増えた理由を調べてください。予算を上げるのは、理由が説明できて、
それに見合う機能が入ったときだけです。

| 構成 | 内容 | フラッシュの予算 | RAM の予算 |
| --- | --- | ---: | ---: |
| A | バス + パネル + `fillScreen` | 1,900 | 96 |
| B | + 矩形・点・線 | 2,200 | 96 |
| C | + 全部の図形 | 5,200 | 96 |
| D | + 文字 | 6,400 | 96 |
| E | + `pushImage` | 7,200 | 96 |
| T | + 帯描画 | 8,400 | 700 |

構成のスケッチは `tests/constructs/` にあります。

### 主なテスト

| テスト | 守っているもの |
| --- | --- |
| `linkprune/` | 使っていない機能・フォント形式・画像が最終バイナリに残らない |
| `footprint/` | 構成ごとの増分が予算内。`print(long)` と `print(float)` の値札も出す |
| `clip/` | クリップの内側はクリップ無しと同じ絵、外側は無傷 |
| `tile/` | 帯の行数を変えても、直接描いた絵と 1 画素も違わない |
| `text/`・`fontchain/`・`utf8/` | 文字の描画、連鎖、U+FFFD、UTF-8 の読み取り |
| `textonly/`・`textonly16/`・`textonly_range/` | `TinyGFXText` / `TinyGFXText16` がバスに流したバイトを画に戻し、字形の表と比べる。使う範囲の字だけが入る |
| `clifont/`・`u8g2/` | 実際のフォントツールが出したフォントを描ける |
| `image_fmt/`・`image_oracle/` | どの符号化でも同じ絵。変換ツールの出力がツール自身の画素と一致 |
| `hostbus/`・`monospi/`・`softi2c/`・`i2c/` | 本物のバスが流したバイトを拾って画に戻す。トランザクションの作法 |
| `epd/` | 電子ペーパーに送ったバイトを、2 面の記憶と BUSY を持つコントローラの模型（SSD1681・SSD1677・JD79653A）に映す。前の絵の跡が残らない、更新中や睡眠中に何も送らない |
| `epd_it8951/` | IT8951 に送った語を、絵のメモリを持つコントローラの模型に映す。階調が合っている、範囲の外が動かない、BUSY の間と更新中に何も送らない |
| `qspi_co5300/` | CO5300 に送った信号を、6 本のピンを見るコントローラの模型に映す。4 つの向き、帯、一部だけの描き直しで絵が合い、窓が必ず 2 画素単位 |
| `builder_color/`・`builder_mono/` | TinyGFXBuilder の見本のスケッチを、PC 上のコアで `setup()` から動かした絵。ページのプレビューと 1 画素も違わない、値を短くしても前の字が残らない |
| `builder_size/` | 設定をいろいろ変えて書き出したスケッチが、各マイコンでそのままビルドできる |
| `builder_gen/` | 見本のスケッチが最新。設定をいろいろ変えて書き出したスケッチが、直接でも帯でもプレビューと同じ絵を描く。ページを Chrome で最初から最後まで操作する（Node か Chrome が無ければ飛ばす） |
| `example_pictures/` | サンプルを 1 本まるごと動かした絵が、文書に載せている `docs/images/examples/` と 1 画素も違わない |
| `docs/` | 文書の中のリンク・見出し・絵が切れていない。英語と日本語の文書で、見出しの並びが同じ |
| `window/`・`ili9341/`・`ili9342/`・`ownregs/`・`panels/` | 回転の MADCTL、原点オフセット、初期化の列、カタログの値 |

## 4. パネルを追加する

パネルのヘッダは `tools/gen_panels.py` のカタログから生成します。**ヘッダを手で直すと、
次の生成で消えます**（テストが食い違いを検出します）。

カタログに 1 行足します。

```python
dict(driver="SSD1306", w=128, h=64, suffix="MyModule", com_pins=SEQUENTIAL,
     note="どこで買えるか、どう見分けるか"),
```

| 項目 | 省略したとき |
| --- | --- |
| `driver` / `w` / `h` | 必須 |
| `suffix` | なし（同じドライバ・同じ寸法で中身が違うときに付ける。`SeqCom`・`Offset24` など） |
| `com_pins`（SSD1306 / SH1106） | `0x12` |
| `col0`（SSD1306 / SH1106） | ガラスがメモリの中央にあるとして計算 |
| `gram` / `offset`（カラー） | パネルの寸法と同じ / `(0, 0)` |
| `rgb` / `invert`（カラー） | ドライバの既定（`True` で RGB の並び／反転あり） |
| `note` | ヘッダの説明 |

```sh
python3 tools/gen_panels.py          # ヘッダ・README の表・keywords.txt を書き直す
python3 tools/gen_panels.py --check  # 最新か確かめるだけ
```

名前は `<ドライバ>_<幅>x<高さ>[_<suffix>]` です。寸法は縦長に置いたとき（回転 0）の値にします。

新しいコントローラ（ドライバ）を足すときは、`src/TinyGFX/Driver*.h` に DCS かページの
共通部分を継承したクラスを書き、初期化の列はデータシートのリセット値から外れるものだけを送ります。

## 5. 生成物を作り直す

テストと examples のフォントや画像は、すべて本物のツールの出力です。

### フォント

各ヘッダの先頭の `Rebuild with:` の行が、そのまま作り直すコマンドです。CI は
`.github/workflows/tests.yml` で、`--check` を付けて最新かどうかを確かめています。

### 画像

```sh
cd tests
python3 regen_images.py           # 全部
python3 regen_images.py --check   # 最新か確かめるだけ
```

gfx-image-tool の版は `regen_images.py` の `TOOL_VERSION` で固定しています。上げるときは
書き換えて作り直し、テストが通ったものをコミットします。

### TinyGFXText / TinyGFXText16 の内蔵フォント

`src/TinyGFX/TextFont5x8.h`・`TextFont7x14.h`・`TextSymbols.h` は `tools/gen_text_font.py` が、
X11 misc-fixed 5x8 と 7x14（パブリックドメイン）の BDF から作ります。BDF は初回に `tools/cache/` へ
取ってきます。特殊記号の割り当てと、元のフォントに無い特殊記号（✓・電池・電波）の絵はフォントごとに
生成器の中にあります。生成物は CC0-1.0 です。

```sh
python3 tools/gen_text_font.py           # 書き直す
python3 tools/gen_text_font.py --check   # 最新か確かめるだけ
```

### TinyGFXBuilder の見本

`web/samples/` のプロジェクトから書き出した `tests/builder_color/`（`ColorDisplay.h`・`ColorBands.h`）と
`tests/builder_mono/MonoDisplay.h` は、`web/src/` を変えたら作り直します。中身はページが出すスケッチそのままで、
テストから include できるように拡張子だけを `.h` にしてあります（画面ごとのクラスの `MonoClass.h` などは、複数のファイルを 1 つにつないだもの）。
`examples/BuilderScreens` は、`.ino` だけが手書きで、残りの `.h` は同じコマンドで作り直されます。
`examples/BuilderDisplay` は、書き出したスケッチを手で書き換えたものなので、作り直しません。

```sh
cd tests/builder_gen
npm ci                               # 初回だけ
node builder.mjs samples             # 書き直す
node builder.mjs samples --check     # 最新か確かめるだけ
```

ページが使う `lgfx-font-tool` と `gfx-image-tool` は CDN から読みます。版は `web/index.html` と
`tests/builder_gen/package.json` の両方で固定しているので、上げるときは両方を変えます（テストが食い違いを検出します）。
手元で動かすには `python3 -m http.server -d web` として <http://localhost:8000/> を開きます。

### 文書の絵

サンプルやページの見た目を変えたら、文書の絵を作り直して、目で確かめてからコミットします。

```sh
cd tests
TINYGFX_UPDATE_PICTURES=1 uv run pytest example_pictures                       # docs/images/examples/
TINYGFX_UPDATE_PICTURES=1 uv run pytest builder_gen/test_builder_pictures.py   # docs/images/builder/
```

サンプルの絵は、変えたのに作り直していないとテストが落ちます。ページの絵は、撮ったマシンの書体で映るので比べません。

### AI に渡すルール

AI に渡すルールは `web/AI_SCREENS.md` だけに書きます。ページが読んで、チャットごとに最初の依頼文へ全文を入れます。部品や項目を増やしたら、ここも直します
（名前の抜けと、例がそのまま取り込めるかはテストが見ます）。

`web/` を変えて `main` に push すると、`.github/workflows/pages.yml` がページのテストを通してから公開します
（Settings → Pages の Source は「GitHub Actions」）。

### u8g2 の参照画像

`tools/gen_u8g2_ref.mjs` が、LGFXFontToolJs で描いた参照画像（`tests/u8g2/*.ref.txt`）を作ります。

## 6. 実機で確かめる

ホストのテストでは分からないのは、初期化の列と待ち時間、SPI のモードとクロック、
MADCTL とオフセットの表が実物と合っているか、の 3 つです。

### 新しいパネルの立ち上げ — `tests/manual/bringup/`

スケッチの先頭の 3 か所だけを直します。

1. **パネル**: include するヘッダと、そのクラス名
2. **バス**: `USE_SPI` / `USE_SOFT_SPI` / `USE_I2C` のどれか 1 つ
3. **ピン**: 使うバスのぶんだけ

画面に枠・角のブロック・対角線・RGB の帯が出て、3 秒ごとに回転します。
シリアルに寸法とバスと `begin()` の結果を出すので、画面が真っ暗でも
スケッチが動いているかは分かります。

| 絵 | 分かること |
| --- | --- |
| 1 ピクセルの枠 | ガラス全面が使えているか（端に縦縞のゴミ = オフセット） |
| 角のブロック | 原点がどの角か（ミラー・回転） |
| 対角線 | 向きと、両軸が端まで届いているか |
| RGB の帯（上が赤） | 色順 |
| 黒地に白枠 | 反転 |

直した値は [PANEL_TUNING.ja.md](PANEL_TUNING.ja.md) の方法で確かめてから、カタログに入れます。

### M5Stack のボードのパネル — `tests/manual/m5_boards/`

GC9A01・JD9853・ILI9342E は、まだ実物で確かめていません。次のボードがあれば、配線なしで確かめられます。

| ボード | プロファイル | パネル |
| --- | --- | --- |
| Dial | `dial` | GC9A01（丸型） |
| ChainCaptain | `chaincaptain`。先頭の `#define BOARD_CHAINCAPTAIN` も有効にする | JD9853 |
| Core2 / Tough / CoreS3 | `core2` / `tough` / `cores3` | ILI9342C か ILI9342E。どちらかは起動時に調べて、画面とシリアルに出す |

```sh
cd tests/manual/m5_boards
arduino-cli compile --profile dial . && arduino-cli upload --profile dial -p <ポート> .
```

5 秒ごとに画面が替わります。

| 画面 | 見るところ |
| --- | --- |
| 0〜3（回転） | 枠が 4 辺とも端に付いている（Dial は円）。四角いブロックが左上。数字が正しく読める。色の帯が、書いてある字（R・G・B）のとおり |
| 4（明暗） | 灰・赤・緑・青が暗い側からなめらかに明るくなり、右端の灰は白い |
| 5（読み戻し） | 4 つの回転がどれも `ok`。`cannot be read` は、読み出しの線がつながっていないパネル |

電源の IC の設定は M5GFX と同じ順番で送ります。知らない IC だったときは何も送りません。

### 電子ペーパー — `tests/manual/epd/`・`tests/manual/it8951/`

白黒の電子ペーパーの 3 つのドライバも、まだ実物で確かめていません。CoreInk と AirQ には 2 種類のパネルのどちらかが付いていて、
外からは分かりません。スケッチが起動時に調べ、合うほうのドライバ（SSD1681 か JD79653A）で進めます。

| ボード | プロファイル | 準備 |
| --- | --- | --- |
| CoreInk | `coreink` | なし |
| AirQ | `airq` | 先頭の `#define BOARD_AIRQ` を有効にする |
| PaperMono | `papermono` | 先頭の `#define BOARD_PAPERMONO` を有効にする |
| 1.54 インチのモジュール | `module` | スケッチの `// a module` の下にピンを書く |
| 4.26 インチのモジュール | `module` | `#define MODULE_426` を有効にし、その下にピンを書く |

パネルを傷めないように、1 周で止まります。もう一度見るときはリセットを押します。

| 段階 | 見るところ |
| --- | --- |
| 1 回転 | 枠が 4 辺とも端に付いている。ブロックが左上。数字が正しく読める |
| 2 速い更新 8 回 | **輪が動き、前の輪の跡が残らない。** 点滅しない |
| 3 全面のあと速い更新 | 斜めの線と、右の輪だけになる |
| 4 帯 | 3 と同じ絵がもう一度出る |
| 5 スリープ | 10 秒間、絵が消えない。そのあと `5 awake` に変わる |

いちばん知りたいのは 2 です。跡が残るなら、パネルの 2 面の記憶がドライバの思うとおりに入れ替わっていないので、ドライバを直します。
シリアル（115200）には、更新にかかった時間が出ます。

`it8951/` は、16 階調の IT8951 用です。M5Stack Paper なら `paper` プロファイルで、準備は要りません。ほかは `module` にし、
`// a module` の下にピンと大きさを書きます。回転とスリープのほかに、次の 2 つを見ます。

| 段階 | 見るところ |
| --- | --- |
| 2 階調 | 黒から白まで 16 段あり、隣と同じ段が無い |
| 4 一部だけの更新 | 枠の中の数字だけが変わり、**枠の外は動かず、点滅もしない** |

### AMOLED（QSPI）— `tests/manual/co5300/`

CO5300 のドライバも、まだ実物で確かめていません。M5Stack StopWatch は、先頭の `#define BOARD_STOPWATCH` を有効にし、`stopwatch` プロファイルで
ビルドします。電源とリセットに TinyM5Board を使うので、このリポジトリの隣に置いておきます。モジュールは `module` にし、
`// a module` の下にピンと大きさを書きます。5 秒ごとに切り替わります。

| 画面 | 見るところ |
| --- | --- |
| 0〜3（回転） | 枠（丸いパネルは円）が端に付いている。ブロックが左上。数字が正しく読める。色の帯が、書いてある字（R・G・B）のとおり |
| 4（明暗） | 暗い側からなめらかに明るくなる |
| 5（一部だけ） | 枠の中の数字だけが変わり、枠の外は動かない。**枠に入る斜めの線が、境目で切れない** |
| 6（動き） | 玉がちらつかずに動く。1 画面の時間がシリアル（115200）に出る |
| 7（パネル） | 明るい・半分・暗い、反転、3 秒消えて戻る |

絵が横に 1〜2 画素ずれるなら `setOffset()`、赤と青が逆なら `setRgbOrder()` を直します。

### TinyGFXBuilder の出力を目で見る — `tests/manual/builder_m5stack/`・`builder_oled/`

ビルダーが書き出したクラスを、描き方を変えながら順に出します。ちらつきと速さは、PC の検査では分かりません。
6 秒ごとに切り替わり、画面の上に描き方と 1 回にかかった時間を出します。同じものがシリアル（115200）にも出ます。

```sh
cd tests/manual/builder_m5stack      # M5Stack Core / BASIC。配線は不要。ボタン A で次、C で前
arduino-cli compile . && arduino-cli upload -p <ポート> .

cd tests/manual/builder_oled         # ESP32 と 128x64 の I2C OLED（SDA 21、SCL 22）
arduino-cli compile . && arduino-cli upload -p <ポート> .
```

| 描き方 | 見るところ |
| --- | --- |
| 画面全体を直接（M5Stack） | **ちらつくのが正しい**（比べるための画面） |
| 画面全体を帯で / OLED の両方 | ちらつかない |
| 値だけを直接（M5Stack） | 黒地の値はちらつかない。球の上の値は、球ごと描き直すのでまたたく |
| 値だけを帯で / OLED の両方 | ちらつかない。全体より速い |
| ダイアログ | 閉じたあとに跡が残らず、下の値が進んでいる |

どの画面でも、値が短くなったときに前の字が残らないことを見ます。OLED の絵が横に 2 ドットずれるときは SH1106 なので、
スケッチの先頭の `IS_SH1106` を有効にします。

### M5Stack での自動テスト — `tests/hw/m5stack/`

M5Stack Core / BASIC に書き込み、描いた絵を読み戻して、ホストで作った正解
（`tests/scene/golden/scene.ppm`）と比べます。

```sh
cp .env.example .env    # シリアルポートを書く
uv run --env-file .env pytest hw
```

`.env` を渡さなければスキップされます。

### 確かめた構成

| 構成 | 状況 |
| --- | --- |
| M5Stack BASIC（ESP32、ILI9342C、ハードウェア SPI） | 表示・回転・文字・読み戻しを確認 |
| WeAct CH32X035（SH1106 128x64、I2C） | 表示を確認 |
| ppvision CH32X035（ST7735 80x160、ハードウェア SPI） | 表示・色・向きを確認（回転 1） |
| GC9A01・JD9853・ILI9342E | 未確認。送る内容がドライバの表と同じことだけをホストのテストで見ている。値は LovyanGFX のもの |
| それ以外 | ホストのテストとビルドのみ |

確かめたら、この表と README の表を更新してください。

## 7. リリース

GitHub Actions の **Release** ワークフローを手動で実行します（`workflow_dispatch`）。
上げる桁（`patch` / `minor` / `major`）を選ぶと、次のことを行います。

1. `tools/bump_version.py` で `library.properties` と `src/tinygfx_version.h` の版を上げる
2. `CHANGELOG.md` とあわせて `main` にコミットする
3. `tests/` を除いた `release` ブランチを作り、タグを付けて GitHub の Release を作る

リリースの前に:

- `CHANGELOG.md` の `Unreleased` に変更点を書く（英語と日本語）
- テストを全部通す（`uv run pytest`）
- 実機で確かめた構成があれば §6 の表を更新する

`release.yml` と `bump_version.py` は共通のツールキット
（[arduino-library-release-toolkit](https://github.com/tanakamasayuki/arduino-library-release-toolkit)）で
管理しています。このリポジトリでは直さず、ツールキット側で直して同期します。
