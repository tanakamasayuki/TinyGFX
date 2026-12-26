# テスト

> English: [README.md](README.md)

TinyGFX のテスト一式。方針と、何を守っているかは [../docs/DEVELOPMENT.ja.md](../docs/DEVELOPMENT.ja.md#3-テスト)。

- [pytest-embedded](https://docs.espressif.com/projects/pytest-embedded/en/latest/) + Arduino CLI バックエンド、`uv` で依存管理
- **Tier 0（`footprint/` / `linkprune/`）はスケッチを実行しない。** ビルドしてサイズと
  シンボル表を見るだけなので `dut` を使わない。実機も要らない
- **Tier 1 は `lang-ship:host` 上でホスト実行**し、描いた結果を
  画素で検証する。SDL2 も LovyanGFX も要らない
- **Tier 2（`build_matrix/`）は** examples を複数のコアでビルドするだけ

## 動かす

```sh
uv sync
uv run pytest -v -s          # 全部（-s でフットプリントの表が出る）
uv run pytest linkprune -v   # 1 つだけ
```

初回は arduino-cli がプラットフォームを取りにいくので時間がかかる。

**同じスケッチを並列にビルドしない。** arduino-cli はビルドディレクトリを
**スケッチのパスで決める**（`~/.cache/arduino/sketches/<hash>`）ので、
別プロファイルであっても同じスケッチを同時にビルドすると互いのファイルを壊す。
`Image does not have a valid ELF header` や `partitions.csv が無い` はこれ。
pytest を走らせている間に手で `arduino-cli compile` しないこと。

**コアはインストールしない。** ビルドだけのテスト（Tier 0 / 2）は、`tinygfx_build.py` の
`PLATFORMS` で版を固定した `sketch.yaml` を `output/profiled/` に作り、`--profile` で組む。
arduino-cli がそのプラットフォームを自分で取ってくる。

別の FQBN で測るときは環境変数で切り替える（そのプラットフォームが `PLATFORMS` に要る）:

```sh
TINYGFX_FQBN='<package>:<arch>:<board>' uv run pytest footprint -s
```

## 構成

```text
tests/
  tinygfx_build.py    arduino-cli を叩いてサイズとシンボルを取る共通ヘルパ
  constructs/         測定用スケッチ。base / a..e / t / p1 / p2（docs/DEVELOPMENT.ja.md §3）
  tgfx_check.py       output/ に残ったものを読む小道具（report / image / lit / 色変換）
  common_libs/
    tgfx_test/        PPM 出力と report.txt への値の記録
    tgfx_font/        つなぎのフォント。ライブラリには同梱しない
    tgfx_idf/         ESP-IDF の SPI ドライバの代わり。TinyGFXBusQSPI をホストで動かす
  footprint/          サイズの回帰。base からの増分が予算内か
  linkprune/          未使用機能が最終バイナリに残っていないか
  capture/            BusCapture が ST7789 のコマンド列から画を復元できるか（Tier 1 の土台）
  window/             ST7789 の回転 MADCTL・幅高さ・原点オフセットの導出
  ili9342/            ILI9342C の MADCTL・色順（BGR）・ミラー
  ili9341/            ILI9341 と、DCS 系 3 パネルが流す init 列そのもの
  ownregs/            専用のレジスタを送るコントローラ（GC9A01・JD9853・ILI9342E）と、ILI9342 の C / E の見分け
  primitive/          全プリミティブと縮退ケース
  clip/               クリップ内はクリップ無しと同じ、外は無傷（不変条件）
  fill/               転送画素数の過不足
  tile/               帯の行数を変えても直接描画と同じ（不変条件）
  text/               文字。戻り値・倍角・収録外・背景色つき・透過
  fontchain/          CellFont の連鎖・U+FFFD 退避・ベースライン揃え
  panels/             パネルのカタログ。プリセットが実際に運んでいる値
  utf8/               UTF-8 の復号。列ごとにコードポイントと消費バイト数を直接見る
  textwrap/           右端での自動折り返し（`TINYGFX_TEXT_WRAP=1`。既定では入っていない）
  panels_seqcom/      `_SeqCom` の検査。同じドライバ・同じ寸法で値だけ違う場合
  image/              pushImage の配置・切り取り・透過・バイト順の入れ替え
  image_fmt/          同じ絵をどの形式で符号化しても 1 画素も違わないこと
  image_oracle/       変換ツールの出力を、ツール自身の期待画像と突き合わせる
  hostbus/            本番の SPI バスが実際に流したバイトを拾って画に戻す
  fillchunk/          まとめ書きを有効にしても線に出るバイトが変わらないこと
  clifont/            **本番の生成器が出した CellFont** を描けること
  scene/              実機と突き合わせるゴールデンをホストで作る
  hw/m5stack/         **実機（Tier 3）。** .env を渡したときだけ走る
  u8g2/               u8g2 形式フォントのデコード
  i2c/                I2C + SSD1306（モノクロ・ページ転送・dirty ページ・寸法契約）
  monospi/            SPI + SSD1306 / SH1106。トランザクションと CS の作法
  softi2c/            ビットバン I2C の波形を復号してバイト列に戻す
  sh1106/             SH1106 の配線。SSD1306 と同じ絵になること
  epd/                電子ペーパー（SSD1681・SSD1677・JD79653A）。2 面の記憶と BUSY を持つ模型に映して、残像まで見る
  epd_it8951/         16 階調の電子ペーパー（IT8951）。絵のメモリを持つ模型に映す。範囲の外が動かないことも見る
  qspi_co5300/        QSPI の AMOLED（CO5300）。6 本のピンを見る模型に映す。窓が 2 画素単位であることも見る。ESP32 用のバスも、ドライバの代わりにつないで流す
  textonly/           バッファ無しの `TinyGFXText`。バスに流れたバイトを画に戻して字形表と比べる
  textonly16/         同じく大きい字の `TinyGFXText16`
  textonly_range/     `TINYGFX_TEXT_FIRST` / `LAST` で、その範囲の字だけが入ること
  builder_tool.py     TinyGFXBuilder の書き出しとプレビューを、Node で呼ぶ小道具
  builder_color/      TinyGFXBuilder のカラーの見本を動かした絵が、ページのプレビューと同じ
  builder_mono/       同じく SSD1306 の見本
  builder_gen/        設定を変えて書き出したスケッチと、ページの操作（Chrome）。文書に載せるページの絵も撮る
  builder_size/       書き出したスケッチが実際のボードでビルドでき、RAM がページの表示どおり
  example_pictures/   examples を 1 本まるごと動かした絵が、文書の `docs/images/examples/` と同じ
  docs/               文書のリンク切れと、英語・日本語の見出しのずれ（Arduino は使わない）
  build_matrix/       examples が ch32v003 / uno / esp32 / m5stack でビルドできるか（実行はしない）
  zz_*/               パネルを 1 つ・別のドライバと 2 つ・同じドライバを 2 つ include したスケッチ（`build_matrix/` がビルドする。最後のものはエラーで止まる）
  manual/m5stack/     **実機検証スケッチ。** pytest では走らない（ビルドだけ検査する）
  manual/m5_boards/   **M5Stack のボードのパネルを実機で確かめるスケッチ。** 丸型・ILI9342E など（ビルドだけ検査する）
  manual/epd/         **電子ペーパーを実機で確かめるスケッチ。** CoreInk・AirQ・PaperMono・モジュール（ビルドだけ検査する）
  manual/it8951/      **同じく 16 階調の電子ペーパー。** M5Stack Paper・モジュール（ビルドだけ検査する）
  manual/co5300/      **QSPI の AMOLED を実機で確かめるスケッチ。** M5Stack StopWatch・モジュール（ビルドだけ検査する）
  manual/builder_*/   **TinyGFXBuilder の出力を実機で見るスケッチ。** 描き方を順に切り替える（ビルドだけ検査する）
```

## 値の受け渡し

スケッチは `output/report.txt` に `key=value` を書き、pytest は `tgfx_check.report()`
でそれを読む。**シリアルには進行（`TEST start` / `SCENE <name>` / `TEST done`）だけ流す。**
`dut.expect` で値まで拾うとテストが不安定になるため。

## 期待画像は持たない

`clip/` と `tile/` は**不変条件**で書いてある — 「クリップ内はクリップ無しと 1 画素も
違わない」「帯の行数を変えても直接描画と同じ」。シーンを変えてもテストが壊れないので、
期待画像のメンテが要らない。

## `linkprune/` が見ているもの

**未使用機能が落ちること自体はリンカ（`--gc-sections`）の仕事。** ここで見るのは
**落ちるはずのものが参照の連鎖で残っていないか**。

たとえば構成 A（`fillScreen` しか呼ばないスケッチ）のバイナリに `drawCircle` や
フォントデータや `Print` が 1 つでも出たら fail する。落ちた場合は
[../docs/DEVELOPMENT.ja.md](../docs/DEVELOPMENT.ja.md#2-決まりごと) の R1〜R9 のどれかを破っている。

判定は **base（空スケッチ）との差**で行う。`_malloc_r` のようにコアが最初から
持ち込んでいるものを TinyGFX のせいにしないため。

## `footprint/` が見ているもの

構成ごとの Flash / RAM が、base からの増分で予算内か。**予算内でも数値は必ず出す**ので、
`-s` を付けて増分を眺めるのが正しい使い方。予算は
[../docs/DEVELOPMENT.ja.md](../docs/DEVELOPMENT.ja.md#サイズの予算) にある。

p1（`print(long)`）と p2（`print(float)`）は予算の外で、値札として数値だけを出す。
