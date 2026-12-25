# examples

> 日本語: [README.ja.md](README.ja.md)

| Example | What it shows | Added on CH32V003 (flash / RAM) |
| --- | --- | --- |
| [HelloWorld](#helloworld) | A rectangle and some text. Start here | +2.8 KB / +80 B |
| [Shapes](#shapes) | Every shape, plus clipping | +3.4 KB / +56 B |
| [FlickerFree](#flickerfree) | Drawing in bands to get rid of flicker | +2.7 KB / +616 B |
| [HardwareSPI](#hardwarespi) | The hardware SPI version | +2.7 KB / +112 B |
| [OledI2C](#oledi2c) | Shapes and text on an I2C OLED (SSD1306) | +5.6 KB / +1.2 KB |
| [OledText](#oledtext) | Text only on an OLED. No buffer, font built in (`TinyGFXText`) | +4.5 KB / +180 B |
| [OledText16](#oledtext16) | Big digits and small labels on one screen (`TinyGFXText16` with `TinyGFXText`) | +5.8 KB / +200 B |
| [OledTextGraph](#oledtextgraph) | Text above and a graph below on an OLED | +6.3 KB / +496 B |
| [BuilderDisplay](#builderdisplay) | A screen made in [TinyGFXBuilder](../docs/BUILDER.md), with changing values and a graph added | +5.7 KB / +92 B |
| [BuilderScreens](#builderscreens) | Two screens and a warning on an OLED, each screen a class | +8.9 KB / +416 B |
| [M5StackBasic](#m5stackbasic) | M5Stack Core / BASIC only. Try it with no wiring | — |

Features you don't use are not put in flash, so the cost differs from example to example. The cost is over an empty
sketch, and the I2C examples (Oled...) include what sending over `Wire` takes (about 2.5 KB).

The pictures below are what the sketches draw, taken from a run of each on the test bench. The OLED ones are three times the
size, pixel for pixel.

## Which one to look at

| You want to | Example |
| --- | --- |
| See something on the screen first | [HelloWorld](#helloworld), or [M5StackBasic](#m5stackbasic) if you have an M5Stack |
| Make a screen whose values change (colour) | [BuilderDisplay](#builderdisplay) |
| Switch between screens, or open a dialog | [BuilderScreens](#builderscreens) |
| Show something moving, without flicker | [FlickerFree](#flickerfree) |
| Put only text on an OLED | [OledText](#oledtext), or [OledText16](#oledtext16) for big digits |
| Put shapes or your own font on an OLED | [OledI2C](#oledi2c) |
| Put text and a graph on an OLED | [OledTextGraph](#oledtextgraph) |

## Wiring

Every example sets its pins at the top of the sketch. Change them to match your wiring.

| Signal | Role |
| --- | --- |
| SCK / MOSI | SPI. Not set in the hardware SPI example (the board's default pins are used) |
| DC | Switches between command and data |
| CS | Chip select. `-1` if there is no pin for it |
| RST | Reset. `-1` if there is no pin for it |

Wiring is explained in detail in [GUIDE_BEGINNER.md](../docs/GUIDE_BEGINNER.md#4-wiring).
The colour examples are for an ST7789 240x240 and the OLED examples for an SSD1306 128x64. For another panel,
change the `panels/` include and the panel's class name. If colours come out inverted or the picture is mirrored,
see [PANEL_TUNING.md](../docs/PANEL_TUNING.md).

---

## HelloWorld

[HelloWorld.ino](HelloWorld/HelloWorld.ino) — draws a navy rectangle with a white outline and writes `12:34` in it.

![12:34 in a navy rectangle](../docs/images/examples/HelloWorld.png)

```cpp
TinyGFXBusSoftSPI bus(PIN_SCK, PIN_MOSI, PIN_DC, PIN_CS);   // how to send
TinyGFXPanelST7789_240x240 panel(bus, PIN_RST);             // what to send to
TinyGFX lcd(panel);                                         // what draws
```

Every example stands on these three lines. The bus or the panel may change; the part that draws with `lcd` does not.
This bus is software SPI, which needs nothing but `digitalWrite`, so any pins will do.

- **Text needs a font.** `tgfx_clock.h` is the font's data, and `clockFont` pairs it with the functions that read it.
  Until `setFont()` is called, no text appears.
- This font holds **only the digits, `:`, `.` and space**. `"Hello"` would not show; for other characters,
  [make another font](#fonts).
- `setTextSize(6)` is six times both ways: digits of 6 pixels come out 36 pixels high.

**To change a value**, give `setTextColor()` a second colour, the background. It fills behind each character as it
writes, so the old text is overwritten without being cleared first. To show the time since power-on, make `loop()`:

```cpp
void loop() {
  static uint16_t shown = 0xFFFF;
  const uint16_t m = (uint16_t)(millis() / 60000UL % 1440);   // minutes from 0:00
  if (m == shown) return;                                     // draw only on a change
  shown = m;
  const char text[] = {(char)('0' + m / 600), (char)('0' + m / 60 % 10), ':',
                       (char)('0' + m % 60 / 10), (char)('0' + m % 10), 0};
  lcd.setTextColor(TFT_WHITE, TFT_NAVY);                      // the rectangle's colour behind
  lcd.drawString(text, 45, 102);
}
```

If the number of digits changes, pass the width of the longest value last: `lcd.drawString(text, 45, 102, 150);`.
What a shorter one leaves uncovered is filled with the background too, so nothing of the old one remains.

Clearing with `fillRect()` and then writing lets the empty moment show, as a flicker. Overwriting has no such moment.

## Shapes

[Shapes.ino](Shapes/Shapes.ino) — a line, rectangles, rounded rectangles, circles and triangles, outlined and filled.
Use it to look up what the arguments are.

![Outlined and filled shapes](../docs/images/examples/Shapes.png)

| Shape | Arguments |
| --- | --- |
| `drawLine` | start x, y, end x, y, colour |
| `drawRect` / `fillRect` | top left x, y, width, height, colour |
| `drawRoundRect` / `fillRoundRect` | top left x, y, width, height, **corner radius**, colour |
| `drawCircle` / `fillCircle` | **centre** x, y, radius, colour |
| `drawTriangle` / `fillTriangle` | x, y of the three corners, colour |

The last circle shows clipping. Between `setClipRect()` and `clearClipRect()`, nothing is drawn outside the
rectangle given. A circle of radius 60 is seen through a 100x30 window.

```cpp
lcd.setClipRect(10, 200, 100, 30);
lcd.fillCircle(60, 215, 60, TFT_BLUE);
lcd.clearClipRect();                     // forget this and all later drawing stays inside
```

Shapes you don't call are not put in flash. The +3.4 KB of this example is for calling them all, so copy only the
ones you use. What each one costs is under [Price tags in API.md](../docs/API.md#price-tags).

## FlickerFree

[FlickerFree.ino](FlickerFree/FlickerFree.ino) — a circle bounces around inside a frame. The whole screen is drawn
again every time, yet it does not flicker.

![A circle inside a frame](../docs/images/examples/FlickerFree.png)

When you draw straight to the panel, the moment between clearing and drawing can be seen. `TinyGFXTileCanvas` splits
the screen into horizontal bands and sends each one **after it has been finished in RAM**, so there is nothing
half-done to see.

```cpp
static uint16_t band[WIDTH * BAND_ROWS];
TinyGFXTileCanvas canvas(panel, band, sizeof(band) / sizeof(band[0]));   // pixels, not bytes

canvas.render([&](TinyGFX& g) {          // called once per band
  g.drawRect(0, 0, WIDTH, HEIGHT, TFT_DARKGREY);
  g.fillCircle(ball.x, ball.y, 16, TFT_CYAN);
});
```

- Coordinates are **always those of the whole screen**. You never need to know which band is being drawn.
- The body runs once per band: 240 times a screen with 1-row bands, 15 times with 16 rows. **Read sensors and move
  things along outside `render`.** Done inside, the value changes from band to band and the picture is torn.
- The number of rows does not change the picture, only the RAM and the speed.

| Band | RAM (width 240) | Suits |
| --- | ---: | --- |
| 1 row | 480 B | CH32V003 (2 KB of RAM) |
| 4 rows | 1,920 B | Leaves next to nothing on an Uno with 2 KB of RAM |
| 16 rows | 7,680 B | ESP32 and the like |

**To send only what moved**, give the area; only that is drawn again and sent. The circle moves 3 pixels at most, so
39x39 also covers where it was. That is 3,042 bytes to send instead of 115,200.

```cpp
static void drawScene(TinyGFX& g) {      // the same drawing as for the whole screen
  g.drawRect(0, 0, WIDTH, HEIGHT, TFT_DARKGREY);
  g.fillCircle(ball.x, ball.y, 16, TFT_CYAN);
}

canvas.render(drawScene);                                      // once in setup(), the whole screen
canvas.render(drawScene, ball.x - 19, ball.y - 19, 39, 39);    // in loop(), only around the circle
```

If only text and numbers change, you don't need bands. Overwriting with a background colour, as in
[HelloWorld](#helloworld), takes less RAM and less flash.

## HardwareSPI

[HardwareSPI.ino](HardwareSPI/HardwareSPI.ino) — draws rectangles inside each other in changing colours. Only the bus
declaration and `SPI.begin()` differ from [HelloWorld](#helloworld).

![Rectangles inside each other](../docs/images/examples/HardwareSPI.png)

```cpp
TinyGFXBusSPI bus(SPI, /*dc*/3, /*cs*/4, /*freq*/24000000UL);

void setup() {
  SPI.begin();     // the bus is the sketch's; TinyGFX neither begins nor ends it
  lcd.begin();
```

- **Forget `SPI.begin()` and nothing appears.** TinyGFX does not call it so that an SD card, say, can use the same
  wires ([sharing SPI](../docs/GUIDE_ADVANCED.md#sharing-spi-with-an-sd-card-or-similar)).
- SCK and MOSI are the board's default pins. On cores that let you choose, such as ESP32, pass them:
  `SPI.begin(sck, miso, mosi);`.
- If the picture is garbled, lower the frequency first. Long jumper wires may not carry 24 MHz.
- Between `startWrite()` and `endWrite()`, CS stays low, which is faster when you draw many small shapes.
  **Don't use anything else on the same SPI bus in between.**

On some CH32V003 cores hardware SPI does not work yet. Use the software SPI of HelloWorld there.

## OledI2C

[OledI2C.ino](OledI2C/OledI2C.ino) — a frame, a rectangle, a circle and `12:34` on a 128x64 OLED. The drawing
functions are the same as for colour. Two things differ.

![A frame, a rectangle, a circle and 12:34](../docs/images/examples/OledI2C.png)

```cpp
static uint8_t framebuffer[TinyGFXPanelSSD1306_128x64::kBufferBytes];   // 1,024 bytes
TinyGFXPanelSSD1306_128x64 panel(bus, framebuffer);

lcd.drawString("12:34", 12, 40);   // drawn in RAM only
panel.display();                   // now it is on the screen
```

1. **It needs RAM for the whole screen.** This panel takes 8 pixels, one above the other, as one byte, so a single
   pixel cannot be sent. Drawing goes to RAM first.
2. **Nothing appears until `panel.display()`.** It sends only the pages (rows of 8 pixels) that changed, so calling
   it every time costs almost nothing when nothing has.

Colours are "0 is off, anything else is on". `TFT_RED` lights up just like white.

**To change a value**, overwrite it on the unlit colour and call `display()`. What happens in between stays in RAM,
so even clearing first does not flicker.

```cpp
lcd.setTextColor(TFT_WHITE, TFT_BLACK);
lcd.drawString("12:35", 12, 40);
panel.display();                         // this text fits in one page: 128 bytes at most
```

**When RAM is short**, use a buffer of one page (128 bytes) and draw with `panel.render()`. Put the drawing in a
function, which is called once per page. `display()` is not needed.

```cpp
static uint8_t band[128];
TinyGFXPanelSSD1306_128x64 panel(bus, band, /*bufferPages*/ 1);

static void drawScene(TinyGFX& g) {      // draws the whole screen, every time
  g.drawRect(0, 0, WIDTH, HEIGHT, TFT_WHITE);
  g.drawString("12:34", 12, 40);
}

panel.render(lcd, drawScene);
```

If nothing appears, try `0x3D` as the address. 1.3-inch modules are often SH1106; use `panels/SH1106_128x64.h` for
those.

## OledText

[OledText.ino](OledText/OledText.ino) — text only on an OLED. It needs neither a screen buffer nor a font of your own,
and is the smallest way there is. What you `print()` goes straight to the panel.

![Lines of text, a battery and a signal mark](../docs/images/examples/OledText.png)

```cpp
TinyGFXBusI2C bus(Wire, 0x3C);
TinyGFXText<TINYGFX_PANEL> text(bus);   // TINYGFX_PANEL is the panel you included

text.setCursor(0, 2);                   // a column and a row of characters, not pixels
text.print("Temp 23.5" TGFX_SYM_DEG "C");
```

- A 128x64 holds **25 characters x 8 rows**. `setCursor()` counts in characters; a row is 8 pixels.
- There is no `display()` to call. What is behind a character is sent with it, so **writing over the old text
  removes it**.
- `TGFX_SYM_...` are symbols such as batteries and arrows. They are there only if
  `#define TINYGFX_TEXT_SYMBOLS 1` comes **before the include**.
- If you know which characters you use, narrowing the range with `TINYGFX_TEXT_FIRST` / `LAST` saves flash. For
  numbers alone, `'+'` to `':'`.

**To clear what a shorter value leaves behind**: write `99` over `100` and the last `0` stays. After writing, clear
up to the column where the longest value ends.

```cpp
text.setCursor(5, 2);
text.print(value);      // 3 characters at most
text.clearTo(8);        // 5 + 3; column 8 and beyond stay
```

If there is no telling how long the text can get, `clearToEndOfLine()` clears to the end of the row. That removes
what stands to the right as well, and sends more.

Shapes, other scripts and text of any size are not possible here. Use the way of [OledI2C](#oledi2c) for those.
The symbols are listed in [GUIDE_ADVANCED.md](../docs/GUIDE_ADVANCED.md#text-only-with-tinygfxtext).

## OledText16

[OledText16.ino](OledText16/OledText16.ino) — a big temperature in the middle with small labels above and below.
The temperature changes every half second.

![A big 23.5 with small labels](../docs/images/examples/OledText16.png)

```cpp
TinyGFXText<TINYGFX_PANEL> small(bus);     // 25 characters x 8 rows
TinyGFXText16<TINYGFX_PANEL> big(bus);     // 18 characters x 4 lines

small.begin();                             // the same panel, so only one of them starts it
```

- `TinyGFXText16` is text of twice the height. **It counts rows in 8 pixels, like the small one**, so
  `big.setCursor(0, 2)` takes rows 2 and 3.
- The big font is cut down to `'-'` to `':'`. With numbers alone, the letters need not take up flash.
- If the module is mounted upside down, call `setFlip(true)` on **both** `small` and `big`.

The unit is written where the big number ended, so it stays in place however many digits there are.

```cpp
big.print(tenths % 10);
small.setCursorPixel(big.getCursorX(), 3);   // right after the big text, on its lower half
small.print(TGFX_SYM_DEG "C");
small.clearToEndOfLine();                    // clears what more digits left behind
```

`clearToEndOfLine()` is called on `small`, so it clears row 3 only. If your value changes in length, call
`big.clearToEndOfLine()` before writing the unit, so that row 2 is cleared as well.

The temperature is kept as an integer ten times the size (`tenths`) because `print()` of a `float` takes about 2 KB
on a CH32V003.

## OledTextGraph

[OledTextGraph.ino](OledTextGraph/OledTextGraph.ino) — the current value with its minimum and maximum in the top three
rows, and a moving graph below. The text is `TinyGFXText`, the graph `TinyGFX`.

![Three lines of text above a graph](../docs/images/examples/OledTextGraph.png)

| Pages | Pixels | What is there |
| --- | --- | --- |
| 0-2 | 0-23 | Text. `TinyGFXText` sends it straight to the panel |
| 3-7 | 24-63 | The graph. `panel.render()` draws and sends one page at a time |

The two can use one panel because **they divide it by pages, rows of 8 pixels**. Given a range of pages, `render()`
sends only those and never touches the text.

```cpp
static uint8_t band[WIDTH];                                    // one page, 128 bytes
TINYGFX_PANEL panel(bus, band, /*bufferPages*/ 1);

panel.render(lcd, [](TinyGFX& g) { drawGraph(g); }, GRAPH_PAGE, GRAPH_PAGES);
```

- `panel.render(lcd, draw)` without a range sends every page, and **the text is gone**.
- `drawGraph()` is called five times, for five pages. Read the value in `loop()`, beforehand.
- The panel is started once, by `lcd.begin()`. Don't call `text.begin()`; `text.clear()` clears the screen.

**To plot your own value**, replace `readLevel()` with a function that returns 0 to 100.

```cpp
static uint8_t readLevel() {
  return (uint8_t)((uint32_t)analogRead(A0) * 100 / 1023);   // a 10-bit ADC; 4095 on ESP32
}
```

`GRAPH_PAGE` (the first page) and `GRAPH_PAGES` (how many) set where the graph goes. Keep it clear of the text rows.

## BuilderDisplay

[BuilderDisplay.ino](BuilderDisplay/BuilderDisplay.ino) — a room monitor with battery, temperature, humidity and a bar
graph. It is a sketch written by [TinyGFXBuilder](../docs/BUILDER.md) and finished by hand. Open the sample
"A colour screen" on the page to see where it began. There is no buffer; everything is drawn straight to the panel.

![A room monitor with a bar graph](../docs/images/examples/BuilderDisplay.png)

Three things were changed.

| Function | Was | Now |
| --- | --- | --- |
| `drawMain()` | As the page wrote it | Less the three lines for the values. Draws what never changes, once at the start |
| `drawTemp()` etc. | The lines for the values in `drawMain()` | Functions of their own, drawing the text they are given in place of the `...` |
| `addToGraph()` | An area kept free (only a comment) | Drawn by hand |

**Values are overwritten, not cleared.** Give the colour behind and how wide the longest value is.

```cpp
g.setTextColor(0x9F35, 0x1945);         // the text, and what is behind it
g.drawRightString(text, 232, 6, 52);    // the 52 is the width
```

The colour behind is that of the place the value is in: `0x1945` for the battery, which is on the bar at the top, and
`0x0000` for the temperature, which is on black. With the width given, what is left over on the left when `100%`
becomes `9%` is filled as well, so nothing of the old value remains.

**The graph draws only the column of the new bar.** It fills black above and green below, so the old bar need not be
cleared.

- Values are drawn only when they change (`if (temp != shown)`), so there is less to send.
- The temperature is an integer ten times the size, and `oneDecimal()` turns it into `21.5`.
- The font data is at the end of the file. It holds **only the characters this screen uses**. To show others, add
  them on the page and export again.

Dialogs, switching with a button, a value on a picture and more: there are 12 such changes in
[the examples of BUILDER.md](../docs/BUILDER.md#3-making-it-yours-by-example).

## BuilderScreens

[BuilderScreens.ino](BuilderScreens/BuilderScreens.ino) — an OLED shows the room now, and the highest and lowest so far,
5 seconds each. Above 28 degrees a warning opens over them. The temperature goes up and down by itself, so the OLED is
all you connect.

| The room now | Highest and lowest | The warning |
| --- | --- | --- |
| ![The temperature now, on an OLED](../docs/images/examples/BuilderScreens.png) | ![The highest and the lowest, on an OLED](../docs/images/examples/BuilderScreens-2.png) | ![A warning, on an OLED](../docs/images/examples/BuilderScreens-3.png) |

**Only `BuilderScreens.ino` is written by hand.** The rest is the example "Several screens and a dialog" of
[TinyGFXBuilder](../docs/BUILDER.md), saved into this folder. To change a screen, change it there and save again; the
`.ino` stays as it is.

| File | What is in it |
| --- | --- |
| `BuilderScreens.ino` | Working out the values, and switching screens |
| `Screens.h` | Includes the files below |
| `MainScreen.h`, `RecordsScreen.h`, `AlertScreen.h` | One screen each |
| `Display.h` | The wiring and the panel |
| `DisplayData.h` | The fonts |

Each screen is a class. There are two things to call.

```cpp
mainScreen.show();         // puts this screen on the display
mainScreen.temp("21.5");   // changes a value
```

**Give the values without asking which screen is showing.** One that is not showing only remembers them, and has them
right when it comes back. The same value again draws nothing. `giveValues()` simply gives everything to every screen,
each time.

```cpp
mainScreen.temp(text);
alertScreen.over(text);
recordsScreen.highest(oneDecimal(highest, text));
```

**Which screen to show is decided in `chooseScreen()`.** Put your buttons there. `shown` is the screen on the display;
`show()` is called only when it is another one, so calling this again and again does not flicker.

```cpp
if (shown != &alertScreen) alertScreen.show();
```

**To close the dialog, `show()` the screen below.** A temperature that changed while it was open is there when it closes.

- The buffer is 128 B, for 8 rows. When a value changes, only the bands it is in are drawn and sent again.
- To change the screens, change them on the page, export again, and replace what is above `// ---- by hand` and the data
  at the end of the file.

## M5StackBasic

[M5StackBasic.ino](M5StackBasic/M5StackBasic.ino) — for M5Stack Core / BASIC only. With no wiring to do, it is a good
first thing to try on real hardware.

![Color bars, digits and shapes](../docs/images/examples/M5StackBasic.png)

```sh
arduino-cli compile --profile m5stack -u -p /dev/ttyUSB0 examples/M5StackBasic
```

One screen checks all the settings. How to fix what comes out wrong is also printed over serial (115200 bps).

| Look at | It should be | If not |
| --- | --- | --- |
| The whole screen | A black background | Dark: the backlight (GPIO32). Black and white swapped: `panel.invertDisplay(false);` **after** `lcd.begin()` |
| The border | A white line on all four sides | A side missing: the panel's size or offset |
| The three bars | Red, green, blue from the left | Blue, green, red: `panel.setRgbOrder(false);` before `lcd.begin()` |
| The digits | They read `0123456789` | Mirrored or upside down: `panel.setMirror(true, false)` or similar, before `lcd.begin()` |
| The shapes below | A circle, a triangle, crossing lines | — |

For your own sketch, copy these two as well:

- **Drive the backlight (GPIO32) `HIGH`.** TinyGFX does not touch the backlight.
- **Drive the SD card's CS (GPIO4) `HIGH`.** It is on the same SPI bus as the screen and gets in the way if it stays
  selected.

---

## Fonts

TinyGFX contains no fonts, so HelloWorld, OledI2C and M5StackBasic include `tgfx_clock.h`.
It is a font of just 13 characters — the digits, `:`, `.` and space (97 bytes of data) —
made with this command:

```sh
npx lgfx-font-tool build --font efontJA_10 --chars ':. ' --sets digits --format cellfont --out tgfx_clock.h --name tgfxClock
```

To show other characters, make a font as described in [FONTS.md](../docs/FONTS.md) and swap it in.
The text of OledText, OledText16 and OledTextGraph is a built-in font, so there is nothing to prepare.

## sketch.yaml

Each example's `sketch.yaml` contains build profiles for CH32V003, Uno, ESP32 and others.

```sh
arduino-cli compile --profile uno examples/Shapes
```
