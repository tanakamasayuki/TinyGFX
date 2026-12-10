# Changelog / 変更履歴

## Unreleased

- (EN) The reference board's core is now ch32-riscv-ug's ArduinoCore-CH32RV (`ch32-riscv-ug:ch32rv:CH32V003`, 0.34.0) instead of ch32-riscv-arduino 1.4.0: the examples' `ch32v003` profile, the tests and CI. Every CH32V003 figure in the docs is measured again on it (an empty sketch is 812 B instead of 5,892 B; everything, shapes to images, is +5.1 KB / +80 B instead of +6.7 KB / +72 B). On this core `print(float)` fits (+784 B over text) and `HardwareSPI` builds, so both are now documented and built instead of recorded as failing. `OledTextGraph` uses `random()` again.
- (JA) 基準機のコアを ch32-riscv-arduino 1.4.0 から ch32-riscv-ug の ArduinoCore-CH32RV（`ch32-riscv-ug:ch32rv:CH32V003`、0.34.0）に変えた。examples の `ch32v003` プロファイル、テスト、CI が対象。ドキュメントの CH32V003 の数字はすべてこのコアで測り直した（空のスケッチは 5,892 B → 812 B、図形から画像まで全部で +6.7 KB / +72 B → +5.1 KB / +80 B）。このコアでは `print(float)` が載り（文字の上に +784 B）、`HardwareSPI` もビルドできるので、失敗の記録をやめてドキュメントとビルドの対象にした。`OledTextGraph` は `random()` に戻した。
- (EN) New example `OledTextGraph`: text above with `TinyGFXText`, a graph below with `TinyGFX`, split by page; the buffer is a band over the graph's pages only, so drawing cannot reach the text. `GUIDE_ADVANCED` explains how.
- (JA) サンプル `OledTextGraph` を追加。上に `TinyGFXText` の文字、下に `TinyGFX` のグラフを、ページ単位で分けて出す。バッファはグラフのページだけの帯なので、描画が文字に届かない。やり方は `GUIDE_ADVANCED` に追記。

## 0.4.0
- (EN) Added `TinyGFXText16` (`TinyGFX/Text16.h`): `TinyGFXText` at twice the height, with a built-in 7x14 font (from X11 misc-fixed, CC0) in a 7x16 cell - 18 characters x 4 lines on a 128x64. Rows count 8 pixels in both, so the two can share a panel (big digits, small labels); `setCursorPixel()` and `getCursorX()` / `getCursorY()` line them up. Its range is `TINYGFX_TEXT16_FIRST` / `TINYGFX_TEXT16_LAST`; `TINYGFX_TEXT_SYMBOLS` covers both fonts. About +2.5 KB flash for all of ASCII, +1.3 KB for digits only, on a CH32V003. `TinyGFXText` is unchanged in size. New example: `OledText16`.
- (JA) `TinyGFXText16`（`TinyGFX/Text16.h`）を追加。`TinyGFXText` の高さを 2 倍にしたもので、7x14 のフォント（X11 misc-fixed 由来、CC0）を 7x16 のセルで内蔵する。128x64 なら 18 文字 × 4 行。行はどちらも 8 ピクセル単位で数えるので、同じパネルに混ぜられる（大きな数字と小さなラベル）。位置合わせ用に `setCursorPixel()` と `getCursorX()` / `getCursorY()` を追加。範囲は `TINYGFX_TEXT16_FIRST` / `TINYGFX_TEXT16_LAST` で別に決め、`TINYGFX_TEXT_SYMBOLS` は両方に効く。CH32V003 でフラッシュ約 +2.5 KB（ASCII 全部）、数字だけなら約 +1.3 KB。`TinyGFXText` の大きさは変わらない。サンプル `OledText16` を追加。

## 0.3.0
- (EN) `TinyGFXText`: the characters of one `print` go out in one bus transaction, and the I2C buses join consecutive data writes into full transmissions (as they already did for commands) - about a fifth less traffic for text. Added `clearToEndOfLine()`. `TGFX_SYM_*` (the special symbols) are now defined only with `TINYGFX_TEXT_SYMBOLS 1`, so using one without it stops the build with a message saying what to add, instead of drawing nothing. With `TINYGFX_TEXT_FIRST` above 0x20, a space still draws as five blank columns.
- (JA) `TinyGFXText`: 1 回の `print` の文字を 1 つのバスのトランザクションで送り、I2C のバスは続くデータの書き込みを（コマンドと同じく）1 回の送信につなげるようにした。文字の転送量が約 2 割減る。`clearToEndOfLine()` を追加。特殊記号の `TGFX_SYM_*` は `TINYGFX_TEXT_SYMBOLS 1` のときだけ定義するようにし、設定せずに使うと、黙って何も出ないのではなく、足すべき 1 行を示すメッセージでコンパイルが止まる。`TINYGFX_TEXT_FIRST` が 0x20 より大きくても、空白は 5 列の空きとして描く。

## 0.2.0
- (EN) Added `TinyGFXText` (`TinyGFX/Text.h`): text only on an SSD1306 / SH1106, with no framebuffer and no font to prepare. A 5x8 font is built in (from X11 misc-fixed, CC0), stored the way the panel takes it, with ASCII and 32 symbols at 0x80-0x9F (`TGFX_SYM_*`); `TINYGFX_TEXT_FIRST` / `TINYGFX_TEXT_LAST` / `TINYGFX_TEXT_SYMBOLS` choose what is compiled in. About +1.5 KB flash and +40 B RAM on a CH32V003. New example: `OledText`.
- (JA) `TinyGFXText`（`TinyGFX/Text.h`）を追加。SSD1306 / SH1106 に、フレームバッファもフォントの用意もなしで文字だけを出す。5x8 フォント（X11 misc-fixed 由来、CC0）をパネルに送る形のまま内蔵し、ASCII と 0x80〜0x9F の記号 32 字（`TGFX_SYM_*`）を持つ。載せる範囲は `TINYGFX_TEXT_FIRST` / `TINYGFX_TEXT_LAST` / `TINYGFX_TEXT_SYMBOLS` で選べる。CH32V003 でフラッシュ約 +1.5 KB、RAM +40 B。サンプル `OledText` を追加。
- (EN) Added `render(gfx, draw)` to the SSD1306 / SH1106 panels: it runs the per-band loop (clear, draw, send) for you.
- (JA) SSD1306 / SH1106 のパネルに `render(gfx, draw)` を追加。帯ごとに「消す → 描く → 送る」をくり返すループを肩代わりする。
- (EN) I2C: commands sent between `beginTransaction` and `endTransaction` now share one transmission, so the panel's init goes out in one transmission instead of about 25. `TinyGFXBusI2C`'s default chunk follows the core's Wire buffer (`TINYGFX_I2C_CHUNK`; 16 when the core does not say). The SSD1306 / SH1106 init is a single table.
- (JA) I2C: `beginTransaction` 〜 `endTransaction` の間のコマンドを 1 回の送信にまとめるようにした。パネルの初期化は約 25 回の送信から 1 回になった。`TinyGFXBusI2C` の 1 回に送るバイト数の既定値を、コアの Wire のバッファに合わせた（`TINYGFX_I2C_CHUNK`。分からなければ 16）。SSD1306 / SH1106 の初期化を表 1 つにまとめた。
- (EN) The deepest text path uses less stack: font and image decoders draw with the new `writeFillRect()` inside the caller's transaction, and the CellFont glyph loop holds less across calls. On a CH32V003: 208 to 192 B (ch32rv core), 180 to 160 B (ch32-riscv-arduino core).
- (JA) 文字を描く経路のスタックを浅くした。フォントと画像のデコーダは新しい `writeFillRect()` で呼び出し側のトランザクションの中で描き、CellFont のグリフのループが呼び出しをまたいで保持する値を減らした。CH32V003 で 208 → 192 B（ch32rv コア）、180 → 160 B（ch32-riscv-arduino コア）。

## 0.1.0
- (EN) Initial release of TinyGFX: a header-only graphics library for microcontrollers with very little flash and RAM, built as a bus, a panel and the drawing core. Primitives, text, images and band rendering, with panel presets for colour TFT and monochrome OLED controllers over SPI and I2C, in both hardware and bit-banged form. No dynamic allocation and no framebuffer, and features that are not used are not linked.
- (JA) TinyGFX 初回リリース。フラッシュと RAM が極端に少ない MCU 向けのヘッダオンリーのグラフィックスライブラリで、バス・パネル・描画コアの 3 つで構成する。プリミティブ・文字・画像・帯レンダリングを備え、カラー TFT とモノクロ OLED のコントローラ向けにパネルプリセットを用意し、SPI と I2C（ハードとビットバンの両方）に対応。動的確保もフレームバッファも持たず、使わない機能はリンクされない。
