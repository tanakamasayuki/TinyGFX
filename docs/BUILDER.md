# Using TinyGFXBuilder

> 日本語: [BUILDER.ja.md](BUILDER.ja.md)

**<https://tanakamasayuki.github.io/TinyGFX/>**

A browser tool: set the wiring of the panel, the fonts and the layout of the screens, and get **one sketch (`.ino`) that runs as it is**.
It holds plain TinyGFX calls and nothing else, so from there on it is yours to change.
Nothing to install, and eight languages to use it in.

- **The panel and a font alone** are enough. The sketch starts the display and draws one line of text; you go on from there
- **With screens**, each one becomes a function such as `drawMain()`, or if you prefer [a class](#choosing-the-form); they can also go into [files of their own](#choosing-the-files)
- **For a panel that is not in the list (AMOLED, e-paper)**, or to set up `lcd` yourself, choose "None (I set up lcd myself)" as the panel ([example 13](#example-13-use-a-panel-that-is-not-in-the-list-amoled-e-paper))

| What you want | Where |
| --- | --- |
| To see some text first | [1. The first picture](#1-the-first-picture) |
| To read the sketch that comes out | [2. The sketch you get](#2-the-sketch-you-get) |
| **To change a value, switch screens, draw a graph** | **[3. Making it yours, by example](#3-making-it-yours-by-example)** |
| To choose fonts, images and files | [4. Fonts](#4-fonts), [5. Images and files](#5-images-and-files) |
| To leave the layout to an AI | [6. Asking an AI](#6-asking-an-ai) |
| Items and keys | [7. Laying out a screen](#7-laying-out-a-screen) |
| It does not work | [9. Troubleshooting](#9-troubleshooting) |

## 1. The first picture

1. Under **Panel**, choose your panel from the list and enter the pin numbers under "Wiring". Connect it as the table there shows. M5Stack Core / BASIC fills in the pins, too
2. Under **Fonts**, choose a card: by purpose, or by typeface
3. Under **Code**, save `MyDisplay.ino`, open it in the Arduino IDE and upload it

![The Panel tab: the pin numbers on the left, a table of what to connect on the right](images/builder/panel.en.png)

When the characters you chose appear, the wiring and the font are right. No screen is needed for that.
`MyDisplay` is the project name, set at the top of the page. It is the name of the file.

If the picture is shifted, mirrored or in the wrong colours, use "When the picture is wrong, and other settings"
under Panel. [PANEL_TUNING.md](PANEL_TUNING.md) tells you which one to change.

## 2. The sketch you get

The example "A colour screen" becomes this (shortened here).

```cpp
#include <TinyGFX.h>
#include <TinyGFX/BusSoftSPI.h>
#include <TinyGFX/panels/ST7789_240x240.h>
#include <TinyGFX/FontCell.h>

TinyGFXBusSoftSPI bus(/*sck*/ 5, /*mosi*/ 6, /*dc*/ 3, /*cs*/ 4);   // (1) the wiring
TinyGFXPanelST7789_240x240 panel(bus, /*rst*/ 2);
TinyGFX lcd(panel);

extern const TinyGFXFontRef fontBody;                              // (2) fonts; their data is at the end of the file
extern const TinyGFXFontRef fontBig;

const int16_t graphX = 8, graphY = 140, graphW = 224, graphH = 92;

void drawMain(TinyGFX& g) {                                        // (3) one screen, one function
  g.fillScreen(0x0000);
  g.drawRoundRect(8, 36, 224, 96, 6, 0x4A69);
  g.setFont(&fontBody);
  g.setTextColor(0xFFFF);
  g.drawString("温度", 20, 44);
  g.setFont(&fontBig);
  g.setTextColor(0xFFFF, 0x0000);
  g.drawRightString("-12.5", 200, 50);  // temp                       (4) text that changes
  // graph: left free for your own drawing (graphX, graphY, ...)       (5) yours to draw in
}

void setup() {
  lcd.begin();
  drawMain(lcd);
}

void loop() {
  // When temp has changed, write it over the old one, ...            (6) how to change it
}
```

1. **The wiring** is at the top. To move a pin, change it right here if you like
2. **The data of fonts and images**, long tables of numbers, is at the end. You need not look at it
3. **One screen is one function**, and one item is one line, in the order they have on the page. What comes later is on top
4. **A value** has its example text in it and its name behind it. Put your own variable there
5. **A reserved place** draws nothing. Where it is comes as constants (`graphX`, `graphY`, `graphW`, `graphH`), ready to draw with
6. `loop()` holds a commented example of how to change a value, for the way of drawing you chose

### Choosing how to draw

Choose it with "**Drawing**", in "How it is made" on the Code tab. It changes the declarations and how `drawMain` is called. What is inside `drawMain` stays the same.

What is drawn gets to the display in one of three ways.

- **Direct drawing**: it goes to the display at once, in the order it is drawn
- **Whole-screen buffer**: everything is drawn in RAM as large as the screen, and sent when it is finished
- **Band buffer**: the screen is divided into bands. One band is drawn in a small piece of RAM and sent, again and again from top to bottom

With a buffer, what is still being drawn is not seen, so nothing flickers. There is one buffer in either case; for bands the same one is used again.

| Drawing | The call, colour | The call, OLED | RAM | Good for |
| --- | --- | --- | --- | --- |
| **Direct drawing** | `drawMain(lcd);` | (not possible) | 0 B | The usual choice. The smallest, and a value written over the old one hardly flickers |
| **Whole-screen buffer** | `canvas.render(lcd, drawMain);` | `drawMain(lcd);` and `panel.display();` | Colour: width × height × 2 B<br>OLED 128x64: 1,024 B | RAM to spare. Things on top of each other, animation |
| **Band buffer** | `canvas.render(lcd, drawMain);` | `panel.render(lcd, drawMain);` | Colour: width × rows × 2 B<br>OLED: from 128 B | Little RAM, and things on top of each other that are drawn again and again |

- For a colour panel the whole screen is large: 115,200 B for 240x240, 153,600 B for 320x240. The ordinary RAM of the original ESP32 has room for about 100 KB.
  An ESP32-S3 takes 320x240, too
- Where it does not fit, choose large bands, such as those that go "3 times over": 80 rows of a 320x240 are 51,200 B. There is little to repeat, so it works much like a buffer for the whole screen
- There is no setting here for a buffer in PSRAM. To use one, hand it over yourself with `canvas.setBuffer()` ([API](API.md#tinygfxtilecanvas-tinygfxtilecanvash)).
  PSRAM is slower than ordinary RAM, so try large bands first

With a panel you set up yourself (AMOLED, e-paper and so on) there are other choices ([example 13](#example-13-use-a-panel-that-is-not-in-the-list-amoled-e-paper)).

- With bands, `drawMain` is called once for each band. Only draw in it: no sensors, no `delay()`
- "**RAM, roughly**" below it is what a CH32V003 and an Arduino Uno need with all the screens in use, to within about 20 B.
  Of the 2,048 B both have, 512 B are left for the stack that functions use, so keep within 1,536 B.
  To see the flash it takes, build it in the IDE
- "OLED" here is an SSD1306 or SH1106. One byte of it is 8 dots, one above the other, so its bands come in steps of 8 rows
- `#define TINYGFX_MONO_BUFFER_PAGES`, at the top for an OLED, leaves out code that is not needed.
  When you change the size of the buffer, change it together with the number given to `panel(...)`. If they differ, nothing appears

### Choosing the form

"**Form**" in "How it is made" makes a screen a **function** or a **class**. To begin with it is a function.

| Form | Good for |
| --- | --- |
| **A function for each screen** | Changing whatever you like in what comes out. The shortest. The examples in this guide use it |
| **A class for each screen** | Many values that change, several screens, or a way of drawing you may still change |

Either can be [all in one file](#choosing-the-files) or divided. What follows is divided.

The class has a function for each value, so that one line changes it. That line is the same drawing straight, in bands or on an OLED.

```cpp
#include "Screens.h"

void setup() {
  startDisplay();                    // starts the panel
  mainScreen.show();                 // shows the screen "Main"
}

void loop() {
  char text[8];
  const int16_t t = readTenths();    // 215 for 21.5 degrees
  snprintf(text, sizeof text, "%d.%d", t / 10, t % 10);   // a number into text (example 3)
  mainScreen.temp(text);             // changes the value "temp"; the same value again draws nothing
  delay(500);
}
```

| The call | What it does |
| --- | --- |
| `mainScreen.show()` | Shows the screen, with the values given last |
| `mainScreen.temp("21.5")` | Changes a value. **While another screen is showing it is only remembered**, and appears with the next `show()` |
| `mainScreen.redraw(x, y, w, h)` | Draws that part again. Does nothing while the screen is not showing |

- `temp` is the name you gave the value under Screens. A name that cannot be used, or is taken, comes out slightly changed
- A value has a longest length. `char tempText[8]` holds 7 bytes, and **the rest is cut off** (a Japanese character takes 3 bytes).
  Raise the number if you need more. With your longest value as the "Example", it comes out large enough
- A screen without a background, such as a dialog, is written to go over the first screen. Close it with `mainScreen.show()`.
  Values of the screen below that changed meanwhile are there when it closes
- Compared with writing the same by hand, the examples take 48 to 120 B more on a CH32V003 and up to 170 B more on an Uno (with bands it can be less)
- [examples/BuilderScreens](../examples/BuilderScreens) is a complete sketch: two screens and a warning over them. It is the example "Several screens and a dialog" of the page, saved into that folder

### Choosing the files

"**Files**" in "How it is made" goes with either form, functions or classes. To begin with there is only the `.ino`.

| Files | What you get | Good for |
| --- | --- | --- |
| **The .ino alone** | `MyDisplay.ino` | Copying and pasting, and changing whatever you like in what comes out. The examples in this guide use it |
| **One file beside it** | `MyDisplay.ino` and `Screens.h` | Changing the screens later on without touching what you wrote |
| **A file for each screen** | `MyDisplay.ino` and `Screens.h`, `MainScreen.h` and so on, `Display.h`, `DisplayData.h` | Several screens, and looking at the differences in Git |

Once divided, the `.ino` is **yours**: it is made once and then left alone. The other files are the tool's, and new each time you save.
The Code tab shows what is in them.

![The Code tab: the files of the sketch, and what is in the chosen one](images/builder/files.en.png)

| File | What is in it (a file for each screen) | Written by |
| --- | --- | --- |
| `MyDisplay.ino` | `setup()`, `loop()`, and the functions that draw into "Reserved" places | **You** |
| `Screens.h` | Includes all the files below. With **one file beside it**, all of them are in here | The tool |
| `MainScreen.h` and so on, one for each screen | The function or the class of that screen | The tool |
| `Display.h` | The wiring, `lcd`, `startDisplay()`, the `#define` lines | The tool |
| `DisplayData.h` | The data of fonts, images and files | The tool |
| `OwnDisplay.h` | Only with "None (I set up lcd myself)" as the panel: your own `lcd` goes here | **You** |

With a file for each screen, **only the file of what you changed** is written again.

| You changed | The file that changes |
| --- | --- |
| A position, a colour or a text on a screen | The `.h` of that screen alone |
| The characters used, a font, an image | `DisplayData.h` |
| Pins, rotation, the way of drawing | `Display.h` (the way of drawing also changes the `.h` of the screens) |

**With functions**, a value that changes becomes a variable, so that there is nothing to change in the tool's files.

```cpp
#include "Screens.h"

void setup() {
  startDisplay();                    // starts the panel
  drawMain(lcd);                     // draws the screen "Main"
}

void loop() {
  const int16_t t = readTenths();    // 215 for 21.5 degrees
  snprintf(tempText, sizeof(tempText), "%d.%d", t / 10, t % 10);   // the text of the value "temp"
  drawTemp(lcd);                     // writes it over the old one
  delay(500);
}
```

- The line `drawTemp(lcd)` depends on the way of drawing. In bands it is `canvas.render(lcd, drawMain, tempX, tempY, tempW, tempH);`.
  The lines to use are in `loop()` as comments
- A function draws whenever you call it. To have equal values skipped, and values of another screen only remembered, take the [class](#choosing-the-form)

For a **"Reserved" place**, write a function such as `drawGraph(TinyGFX& g)` in the `.ino`; it is called whenever the screen is drawn ([example 8](#example-8-draw-a-graph-in-the-place-kept-free)).
Without the function, the place stays empty.

**How to save**

1. In Chrome or Edge, press "Save" and choose your sketchbook (the `Arduino` folder). The folder `MyDisplay` is made in it
2. Open `MyDisplay.ino` in the Arduino IDE and write your `loop()`
3. After a change to a screen, press "Save" in the tool again. Go back to the IDE and upload: there is the new screen

- When you come back another day, or want screens in a sketch you already have, choose the folder of that sketch. Its `.ino` is left as it is.
  If `#include "Screens.h"` is not in it yet, the Code tab shows the line to add
- **If you changed one of the tool's files by hand, it asks before it writes over it.** If you keep yours, the new one can be copied from the Code tab.
  The last line, `// TinyGFXBuilder …`, is how it tells; leave that line in
- Another screen changes nothing in the `#include` of the `.ino`. Files that are not used any more are named on the Code tab once you have saved
- After choosing another form or way of drawing, change the calls in your `.ino` as well. The new ones are in the `.ino` on the Code tab
- Other browsers give a ZIP. From the second time on, replace everything but the `.ino`. Single files can be saved or copied, too
- Keep `#include "Screens.h"` at the very top of the `.ino`: the `#define` lines in it have to come before any other header of TinyGFX
- Include these files from the `.ino` only. From a second `.cpp` everything would be there twice, and linking fails
- One file beside the `.ino` or one for each screen: the program is about as large (within 16 B in the examples). Compared with the `.ino` alone, it depends on the form
  - Classes: about the same (within 16 B)
  - Functions: 24 to 88 B more on a CH32V003 and 38 to 292 B more on an Uno in the examples. Each value that changes also takes RAM, from 8 B up,
    because a text that stood in the `.ino` is now a variable

### Choosing what goes into the sketch

"How it is made" has these choices as well. The sketch runs with all of them left alone, and changes on the page as soon as you change one.

| Setting | What changes | When to use it |
| --- | --- | --- |
| **Examples in loop()** | The commented examples: one, all of the first screen, or none | With many things that change, take "All" and remove the `//` from the lines you need |
| **Make print() available** | `lcd` becomes a `TinyGFXPrint`, for `lcd.print(25)` and `printf()` | For something quick, such as debug output. About 0.5 KB; on a CH32V003, printing a number adds about 0.5 KB, or 0.8 KB with decimals |
| **Leave out what is not used** | Looks through the screens and fonts, and takes out what they do not need by a `#define` at the top | When flash is short. Saves about 100 to 160 B |
| **Fills** | Speed or size | See below |

`print()` always aligns left, and leaves the end of a longer value behind. For numbers aligned right that change, write them as in [example 1](#example-1-change-a-temperature) and [example 2](#example-2-clear-what-a-shorter-value-leaves).

"Fills" is there only when it has an effect.

| Used with | The choice | What it does |
| --- | --- | --- |
| SSD1306 / SH1106 | Smaller program | Fills pixel by pixel. Slower, but about 200 B less on a CH32V003 and 570 B less on an Uno |
| Colour, bands | Faster | Fills a band in larger steps, for about 200 B more. Only for AVR and the CH32V003; others do so anyway |
| Colour, straight, hardware SPI | Faster | Sends 32 pixels at a time. For an ESP32 and the like. Takes 64 B of stack |

**Look at the `#define` lines at the top when you add to the sketch.** With `TINYGFX_FONT_SCALE 0` in it, for example, `setTextSize(2)` does not make text larger. Delete the line of what you want to use.
`TINYGFX_FONT_SPARSE 0` and `TINYGFX_FONT_RECORDS 0` have to go whenever you add or replace a font: with them, it may show the wrong characters.

### Changing a screen after you have changed the sketch

A changed sketch cannot be read back into this tool. **The layout lives in the project file** (`.tinygfx.json`).
Keep it, and change it there.

With the [files divided](#choosing-the-files), save again and that is all.

With **the `.ino` alone**, copy over what has changed.

- You moved something or changed a colour → copy the `draw…()` of that screen, or its class
- You changed characters, a font or an image → copy everything below `// ---- data` as well

This is easiest when `draw…()` holds only what never changes, and the values are written by functions of their own ([example 1](#example-1-change-a-temperature)).

## 3. Making it yours, by example

They all use `lcd`, `drawMain`, `fontBody` and `fontBig` of the example "A colour screen".
With the [class](#choosing-the-form) form, the class takes care of examples 1, 2, 4, 5, 6, 7 and 10 for you.
[examples/BuilderDisplay](../examples/BuilderDisplay) is a complete sketch made of examples 1 to 4 and 8, and
[examples/BuilderScreens](../examples/BuilderScreens) one that switches screens and a dialog with classes.

| Example | When |
| --- | --- |
| [1](#example-1-change-a-temperature) | Text that changes, such as a temperature |
| [2](#example-2-clear-what-a-shorter-value-leaves) | `100` becomes `99` and nothing of the old one may stay |
| [3](#example-3-turn-a-number-into-text) | Turning a number into text, without growing on a small MCU |
| [4](#example-4-draw-only-what-has-changed) | Drawing only when something has changed |
| [5](#example-5-change-a-value-on-a-picture) | No plain colour behind the value, and no flicker |
| [6](#example-6-switch-screens-with-a-button) | Switching screens with a button |
| [7](#example-7-open-and-close-a-dialog) | Opening and closing a dialog |
| [8](#example-8-draw-a-graph-in-the-place-kept-free) | Drawing a graph in the place kept free for it |
| [9](#example-9-show-and-hide-a-warning) | Showing and hiding a warning |
| [10](#example-10-change-a-value-on-an-oled) | A value on an OLED (SSD1306 / SH1106) |
| [11](#example-11-find-out-what-was-touched) | Finding out what was touched |
| [12](#example-12-share-the-spi-bus-with-an-sd-card) | Sharing the SPI bus with an SD card |

### Example 1: change a temperature

**What to do:** draw `drawMain()` once, and from then on write only the temperature, over the old one.

```cpp
void drawTemp(TinyGFX& g, const char* text) {
  g.setFont(&fontBig);
  g.setTextColor(0xFFFF, 0x0000);      // the letters, and what is behind them
  g.drawRightString(text, 200, 50);    // where the temp line of drawMain() has it
}

void setup() {
  lcd.begin();
  drawMain(lcd);
  drawTemp(lcd, "21.5");
}
```

**How to get there:** move the line marked `// temp`, and the `setFont` and `setTextColor` before it, from `drawMain()` into a function, and make `"-12.5"` a parameter.

**Why the old value goes away:** with two colours, `setTextColor` fills behind the letters as they are drawn. The new value covers the old one,
so nothing has to be cleared first. Clearing first is what flickers: you see the moment it is gone.

**Mind:** the second colour has to be the colour of the background at that place. The battery level of the example is on the bar, so it is the colour of the bar (`0x1945`), not black.
Turn on "Paint behind the text" on the page and it comes out like this.

### Example 2: clear what a shorter value leaves

**The trouble:** write `5.0` after `-12.5`, aligned right, and some of `-1` stays on the left. Only what is behind the new letters gets filled.

```cpp
void drawTemp(TinyGFX& g, const char* text) {
  g.setFont(&fontBig);
  g.setTextColor(0xFFFF, 0x0000);
  g.drawRightString(text, 200, 50, 132);   // the 132 is how wide the place of the value is
}
```

Given a width, it also fills what the letters do not reach with the background colour. `132` is the width of the longest value:
the width of the box you gave it on the page. Only the rest is filled, so nothing flickers.

Left and centre are written the same way. Which side is filled follows from the alignment.

```cpp
g.drawString(text, 68, 50, 132);          // left: the rest is on the right
g.drawCenterString(text, 134, 50, 132);   // centre: the rest is on both sides
```

**Mind:** with only one colour in `setTextColor` there is no colour to fill with, and nothing is filled. Text longer than the width is not cut.

A value that always has as many digits (`12:34`, say) needs none of this.

### Example 3: turn a number into text

**Whole numbers:** `snprintf` is the easy way.

```cpp
char text[8];
snprintf(text, sizeof text, "%d%%", percent);   // "87%"
drawTemp(lcd, text);
```

**Decimals (ESP32 and the like):** change `TinyGFX lcd(panel);` to `TinyGFXPrint lcd(panel);`, and `print` works.

```cpp
#include <TinyGFX/Print.h>

lcd.setFont(&fontBig);
lcd.setTextColor(0xFFFF, 0x0000);
lcd.setCursor(80, 50);
lcd.print(temperature, 1);       // one decimal
```

**Decimals (CH32V003 or Uno):** keep ten times the value, as a whole number.

```cpp
int16_t tenths = 215;                            // 21.5 degrees
int16_t a = tenths < 0 ? -tenths : tenths;
snprintf(text, sizeof text, "%s%d.%d", tenths < 0 ? "-" : "", a / 10, a % 10);
```

Decimal arithmetic is heavy on a small MCU: `print(value, 1)` alone adds about 2 KB of flash on a CH32V003.
And `snprintf` on an Uno does not know `%f`; it prints `?`.
`oneDecimal()` in [BuilderDisplay](../examples/BuilderDisplay) does without `snprintf`, and is smaller still.

### Example 4: draw only what has changed

**What to do:** remember what is on the display, and draw only when it differs.

```cpp
void loop() {
  static int16_t shown = -32768;       // nothing is shown yet
  const int16_t now = readTenths();    // your sensor
  if (now != shown) {
    shown = now;
    char text[8];
    int16_t a = now < 0 ? -now : now;
    snprintf(text, sizeof text, "%s%d.%d", now < 0 ? "-" : "", a / 10, a % 10);
    drawTemp(lcd, text);
  }
}
```

Less is sent, and `loop()` has time for other work. Let `shown` start with a number that never comes.
When you draw the whole screen again (examples 6 and 7), the value is gone as well and has to be drawn again.

### Example 5: change a value on a picture

**The trouble:** with a photo or several colours behind the value, filling with one colour damages the picture, and not filling leaves the new letters on top of the old ones.

**What to do:** set "Drawing" to bands, and draw that part again **with its background**.

```cpp
char tempText[8] = "21.5";                      // out here, where the screen's function can see it

void drawMain(TinyGFX& g) {
  g.drawImage(&imagePhoto, 0, 0);
  g.setFont(&fontBig);
  g.setTextColor(0xFFFF);                       // nothing filled behind
  g.drawRightString(tempText, 200, 50);         // the variable in place of "..."
}

void showTemp() {                               // call it after changing tempText
  canvas.render(lcd, drawMain, 68, 50, 132, 40);   // x, y, width, height
}
```

**What happens:** the part you name is drawn from scratch in RAM, and only the finished picture is sent. Nothing half drawn is ever on the display, so it does not flicker.
Nothing is sent outside that part.

**Mind:** `drawMain` is called several times for one `render`. Have `tempText` ready before it, and do not change it inside `drawMain`.

**On a plain colour, stay with example 1:** it is the same `lcd`, so `drawTemp(lcd, ...)` can write straight onto a screen that was drawn in bands.

### Example 6: switch screens with a button

**What to do:** two screens give you `drawMain()` and `drawSetup()`. Keep which one is showing in a variable.

```cpp
bool inSetup = false;

void show() {
  if (inSetup) {
    drawSetup(lcd);
  } else {
    drawMain(lcd);
    drawTemp(lcd, tempText);     // the value went with the screen: draw it again
  }
}

void loop() {
  static bool was = HIGH;
  const bool now = digitalRead(BUTTON);     // pinMode(BUTTON, INPUT_PULLUP);
  if (was == HIGH && now == LOW) {          // only at the moment it is pressed
    inSetup = !inSetup;
    show();
  }
  was = now;
  delay(10);                                // the contact bounces
}
```

**Mind:** call `show()` **only when something changes**, or it draws all the time while the button is down.
If you mind seeing the new screen come in from the top, set "Drawing" to bands and use `canvas.render(lcd, drawSetup)`.

### Example 7: open and close a dialog

**How to make one:** add a screen, turn off "Fill the background", put a filled rectangle on it and the text on top.
It has no `fillScreen`, so it goes over what is on the display.

```cpp
drawAlert(lcd);        // open: over the screen that is there

drawMain(lcd);         // close: draw the screen below again
drawTemp(lcd, tempText);
```

**With bands, draw both:** a band starts empty every time, so with `drawAlert` alone everything else turns black.

```cpp
canvas.render(lcd, [](TinyGFX& g) { drawMain(g); drawAlert(g); });
```

The sketch you get has this in a comment, too.

**To close it cheaply,** draw only the place of the dialog again (x, y, width and height as of its rectangle).

```cpp
canvas.render(lcd, drawMain, 30, 70, 180, 100);
```

### Example 8: draw a graph in the place kept free

**What to do:** put a "Reserved" item on the screen, and its place comes out as constants such as `graphX`, named after the item.

```cpp
const int16_t graphX = 8, graphY = 140, graphW = 224, graphH = 92;   // already in the sketch

void addBar(TinyGFX& g, int16_t percent) {      // 0 to 100
  static int16_t column = 0;
  const int16_t h = percent * graphH / 100;
  g.fillRect(graphX + column, graphY, 4, graphH - h, TFT_BLACK);        // above the bar: takes the old one away
  g.fillRect(graphX + column, graphY + graphH - h, 3, h, TFT_GREEN);    // the bar
  column += 4;
  if (column >= graphW) column = 0;                                     // at the right edge, start again on the left
}
```

Only one bar is touched at a time, so it is quick and does not flicker, even drawn straight to the panel.

**A graph that moves to the left** keeps its values in an array and is drawn again as a whole. That is a lot to redraw, so use bands.

```cpp
uint8_t samples[224];

void drawGraph(TinyGFX& g) {
  g.fillRect(graphX, graphY, graphW, graphH, TFT_BLACK);
  for (int16_t i = 1; i < graphW; ++i) {
    g.drawLine(graphX + i - 1, graphY + graphH - 1 - samples[i - 1] * (graphH - 1) / 100,
               graphX + i,     graphY + graphH - 1 - samples[i] * (graphH - 1) / 100, TFT_GREEN);
  }
}

canvas.render(lcd, drawGraph, graphX, graphY, graphW, graphH);   // the place of the graph only
```

**With the [files divided](#choosing-the-files)**, writing this `drawGraph` in the `.ino` is all there is to do. Its name is `draw` and the name of the place.
The class calls it when the screen is shown, and whenever that part is drawn again.

```cpp
mainScreen.redraw(graphX, graphY, graphW, graphH);               // the place of the graph only
```

If you use `setTextSize()` in it, set the old size again at the end. The font and the colour of the text are set again after it.

### Example 9: show and hide a warning

**What to do:** make a screen with "Fill the background" off and only the mark on it, or cut the line of the mark out of `drawMain()` into a function.

```cpp
void drawWarning(TinyGFX& g, bool on) {
  if (on) g.fillCircle(222, 50, 6, TFT_RED);
  else    g.fillRect(216, 44, 13, 13, 0x0000);   // a circle of radius 6 is 13x13
}
```

**Mind:** to take it away, fill its place with the background colour. With a picture or lines behind it, draw that place again in bands, as in example 5.

### Example 10: change a value on an OLED

This is the example "A small OLED screen" (SSD1306 128x64, bands of 8 rows).

```cpp
char tempText[8] = "21.5";                       // out here, where the screen's function can see it

void drawMain(TinyGFX& g) {
  g.fillScreen(0x0000);
  g.drawFastHLine(0, 16, 128, 0xFFFF);
  g.setFont(&fontBody);
  g.setTextColor(0xFFFF);
  g.drawString("室温", 0, 0);
  g.drawRightString(tempText, 112, 0);           // the variable in place of "-12.5"
}

void showTemp() {                                // call it after changing tempText
  panel.render(lcd, drawMain, 64, 0, 48, 14);    // the place of the value only
}
```

**Not as on a colour panel:** this one is written 8 dots at a time, one above the other, so `lcd.drawString()` alone puts nothing on the display.
`render` draws into the buffer and sends it. What it sends is every band of 8 rows that the part touches: rows 0 to 15 here.

**With a buffer for the whole screen** you can also work as in example 1. The difference is `display()` at the end.

```cpp
drawTemp(lcd, "21.5");
panel.display();        // sends only what has changed
```

**For plain ASCII text** there is `TinyGFXText`, which needs neither a buffer nor a font ([OledText](../examples/OledText)).
It is a different way of drawing from what this tool writes.

### Example 11: find out what was touched

Reading the touch differs from panel to panel and is up to your sketch. Then see whether the point is inside a rectangle of the page.

```cpp
// in drawSetup():  g.drawRoundRect(20, 180, 90, 40, 6, 0xFFFF);  // start
bool in(int16_t x, int16_t y, int16_t left, int16_t top, int16_t w, int16_t h) {
  return x >= left && x < left + w && y >= top && y < top + h;
}

if (in(touchX, touchY, 20, 180, 90, 40)) start();
```

Give the item a name on the page: it comes out as a comment behind the line, so you can tell which rectangle is which.

### Example 12: share the SPI bus with an SD card

**On the page:** under Panel, "When the picture is wrong, and other settings", put the CS pin of the SD card into "Other CS pins to hold high".
The sketch then sets that CS high first thing in `setup()`. Without it, the card may take what is meant for the panel.

```cpp
void setup() {
  pinMode(4, OUTPUT);  // on the same bus: not selected
  digitalWrite(4, HIGH);
  SPI.begin();
  lcd.begin();
  drawMain(lcd);

  SD.begin(4);         // after lcd.begin()
}
```

**Mind:** read the card before drawing, not inside a drawing function. In bands that function is called several times, and the SPI bus stays in use while they are drawn.

<a id="own-panel"></a>

### Example 13: use a panel that is not in the list (AMOLED, e-paper)

Choose "None (I set up lcd myself)" as the panel and enter its width and height. Choose what suits it under "Drawing", right below (it can be changed later, too, in "How it is made" on the Code tab).
Both the line that shows a screen and the lines that change a value come out to match.

| Drawing | Panels | To show a screen | To change a value |
| --- | --- | --- | --- |
| Direct drawing | Those that show things as they are drawn, such as an ST7789 | `drawMain(lcd);` | Written over the old one |
| Whole-screen buffer | SSD1306, CO5300 | `panel.display();` | `panel.display();` |
| E-paper | SSD1681, SSD1677, JD79653A, IT8951 | `panel.display();` (flashes) | `panel.displayFast();` (does not) |
| Band buffer | SSD1306, IT8951, CO5300 | `panel.render(lcd, drawMain);` | `render()` of that place only |

"Whole-screen buffer" and "E-paper" are for a panel that was given a buffer for the whole screen.

`panel` and `lcd` you write yourself: in `OwnDisplay.h` with the [files divided](#choosing-the-files), or else in the `.ino`, where it says
`// Your own display goes here` (what is in `startDisplay()` then goes into `setup()`).

**AMOLED (CO5300, 468x468)**: width 468, height 468, "Round" (where the glass is, as on M5Stack's StopWatch), "Band buffer"

```cpp
#include <TinyGFX/BusQSPI.h>
#include <TinyGFX/DriverCO5300.h>

uint16_t buffer[468 * 16];                    // a band of 16 rows
TinyGFXBusQSPI bus(40, 41, 42, 46, 45, 39);   // SCK, D0, D1, D2, D3, CS
TinyGFXDriverCO5300 panel(bus, buffer, 468, 468, /*rst*/ -1, /*rows*/ 16);
TinyGFX lcd(panel);

void startDisplay() {
  panel.setOffset(6, 0);
  lcd.begin();
}
```

**E-paper (SSD1681, 200x200)**: width 200, height 200, "Monochrome", "E-paper"

```cpp
#include <SPI.h>
#include <TinyGFX/BusSPI.h>
#include <TinyGFX/DriverSSD1681.h>

uint8_t buffer[200 / 8 * 200];                // the whole screen: 5,000 bytes
TinyGFXBusSPI bus(SPI, /*dc*/ 17, /*cs*/ 5, 20000000UL);
TinyGFXDriverSSD1681 panel(bus, buffer, 200, 200, /*busy*/ 4, /*rst*/ 16);
TinyGFX lcd(panel);

void startDisplay() {
  SPI.begin();
  lcd.begin();
}
```

- A screen made after choosing "E-paper" begins as black on white. In one made before, and with an IT8951 drawn "Band buffer", make the background white and the text black
- With `displayFast()` again and again, faint traces of old pictures build up on e-paper. Every 10 to 20 times use `panel.display()`, or `mainScreen.show()` with a class
- What the constructors take is in [API.md](API.md#e-paper). **None of these panels has been checked on hardware yet**

## 4. Fonts

- **Pick by purpose**: "Small Japanese", "Large sensor values", "Clock" and so on. Sets the typeface, the size and the characters together
- **Pick a typeface**: about 30 Google Fonts families, shown in their real shapes. Filter by kind, name or author
- **Use a file of mine**: TTF / OTF / WOFF

Afterwards you can change all of it: typeface, size, weight, italic, ink and characters. Only the weights the typeface has are listed. The preview is the very pixels the panel gets.

**Only the characters you put in can be drawn.** This is what people trip over most, so here it is by example.

| What you want to show | What to put in |
| --- | --- |
| "Temp" placed on a screen | Nothing: it is added by itself |
| A value such as `-12.5` | Under "Characters it may show", all it may ever show: `0123456789.-` |
| A clock, `12:34` | Choose "Clock" by purpose, or `0123456789:` |
| "Connecting" drawn by your sketch | Add those letters to the characters under Fonts |

- `12.5` as the example of a value does not bring in `3` or `9`. A ⚠ tells you when some are missing
- The number of glyphs and the size in bytes are always shown. Whole sets of kanji are large: about 140 KB at 20px for the 2,136 everyday ones.
  Fine on an ESP32, too much for a CH32V003 or an Uno
- For small Japanese text, a pixel-style face such as DotGothic16 at 16px reads best. Use that one at multiples of 16
- Characters a typeface lacks can be **filled in from another** ("Fill in what is missing from"). Every typeface used is credited in the sketch
- For a font made from your own file, **check that the licence lets you pass it on.** The glyphs are in both the project
  file and the sketch. For Google Fonts, the licence is written into the sketch for you

## 5. Images and files

Choose PNG, JPEG and other pictures under **Images, files**. They are shrunk to fit the screen, so photos can be chosen as they are.
A picture named `photo` is `imagePhoto` in the sketch. It need not be on a screen to be used.

```cpp
lcd.drawImage(&imagePhoto, 0, 0);
```

- Change the size with the width, or with buttons such as "Half". The shape stays
- The format that comes out smallest for the picture is chosen for you. Pictures with few colours are small, photos are large
  (about 150 KB at most for 320×240)
- Transparent parts are not drawn. For a black-and-white panel you choose how the picture becomes black and white.
  Only the white parts are drawn there; where it is black, what is below stays

### Other files

A sound, a web page, settings, a certificate: what is not a picture goes in under "Other files" (4 MB each at most). Nothing is converted.
A file named `page` is `filePage`, and its size in bytes is `filePageSize`.

**Example: serve a web page from an ESP32** (a file with "Use as a string" on)

```cpp
server.on("/", [] { server.send(200, "text/html", filePage); });
```

**Example: hand a sound to a library** (the bytes as they are)

```cpp
play(fileBeep, fileBeepSize);     // play() stands for what your sound library has
```

- A text file (UTF-8) becomes a string that can be read in the sketch, too. A 0 follows it, which `filePageSize` does not count.
  Turn off "Use as a string" to have it as bytes
- They are kept in flash, and only the files the sketch uses go into the program
- On an AVR (Uno and the like) they cannot be read directly: use `pgm_read_byte(&fileBeep[i])`. One array holds 32 KB at most there
- **Put no passwords or private keys in.** They stay readable in the sketch and in the program

## 6. Asking an AI

The **Ask an AI** tab lets ChatGPT, Claude or another chat lay out the screens.

1. Choose which screen it is about (all of them, one, or a new one), and write what you want in your own words. Coming from Screens, the one that was open is chosen
2. Press "Copy" and paste it into the chat
3. Copy the whole reply and paste it into this tool. The screen now and the screen after are shown side by side. If you like it, press "Take it in"

- What you copy holds the rules, the size of the display, the screens, the fonts and any problems, such as text running over. There is nothing else to hand over
- The rules are in [AI_SCREENS.md](https://tanakamasayuki.github.io/TinyGFX/AI_SCREENS.md), and go in full into the first request only.
  Once you have pasted a reply, the tool changes to "On in the same chat" and leaves out the rules and the list of typefaces. When you start another chat, choose "Into a new chat"
- It can add screens or change the ones you have. If there is no font yet, the AI picks one from Google Fonts
- Before you take it in, you are told how large the added fonts are, what runs off the screen and which items go away. Undo works afterwards as well
- This tool sends nothing to an AI. The AI gets only what you paste into the chat

**What you might ask for**

| Request | What you get |
| --- | --- |
| Temperature large, humidity below it. Keep the lower half free for a graph | Two values and a reserved place |
| Add a small dialog saying "Connection lost" | A screen without a background ([example 7](#example-7-open-and-close-a-dialog)) |
| Add a settings screen with three buttons to choose by touch | Three named rectangles (testing them: [example 11](#example-11-find-out-what-was-touched)) |

Say **what moves**, such as "this value changes all the time" or "I draw this part myself", and it will use values and reserved places accordingly.

## 7. Laying out a screen

Add a screen under **Screens** and place items on it. Drag to move them; the fields on the right take exact numbers.

![The Screens tab: the screens and their items on the left, the panel in the middle, the settings of the chosen item on the right](images/builder/screens.en.png)

| Item | In the sketch |
| --- | --- |
| Rectangle, circle, line, text, image | One line that draws it |
| **Value** | One line, with the example text in it and the name behind it. The width of its box serves to warn you of long text, and for the example in `loop()` |
| **Reserved** | One line of constants that say where it is, and a comment |

- Items are drawn in the order of the list, and the last is on top. That holds for every kind
- For a **value**, enter the longest one as the "Example", and every character it may show under "Characters it may show". You are warned when the example is wider than its box
- "**Paint behind the text**" is off to begin with. Turn it on for a value you mean to write over, and choose the colour behind it ([example 1](#example-1-change-a-temperature)).
  The colour fills the whole width of the box. When it differs from what is behind, the line that draws the value is given the width too
- The `y` of a text or value can be its top, its middle or its bottom ("y is the"). That edge stays put when you change the font size later
- "Hide" leaves an item out of the sketch without deleting it. The "Note" of a screen or an item becomes a comment

**When there is a ⚠**, something needs a look: text that leaves the screen or its box, characters the font does not have, two
signals on one pin. The item has a ⚠ in the list, and the reason stands in the fields on the right once you select it. The
bottom of the page always tells how many there are, such as "⚠ 2 to check": press it for the list, and "Go there" to get to
the place (straight away when there is only one). You can save the sketch all the same.

On a **round panel** (GC9A01, or your own with "Round" ticked), the four corners that cannot be seen are grey. Text that reaches into them gets a ⚠.

The panel is shown as large as fits. "−" and "＋" change that, and "Fit" goes back to it.
Below the screen, **showing the grid** and **snapping** (to the grid / to items and the screen) are switched separately.

| Action | Keys |
| --- | --- |
| Move by 1 / 8 pixels | Arrow / Shift + arrow |
| Resize by 1 / 8 pixels | Ctrl + arrow / Ctrl + Shift + arrow |
| Stop snapping for a moment | Alt while dragging |
| Duplicate / delete | Ctrl + D / Delete |
| Copy / paste (to another screen too) | Ctrl + C / Ctrl + V |
| Zoom | Ctrl + wheel |
| Undo / redo | Ctrl + Z / Ctrl + Y |
| Save the project / somewhere else | Ctrl + S / Ctrl + Shift + S |

(Command instead of Ctrl on a Mac.)

## 8. Saving

- "Save" gives you `MyDisplay.tinygfx.json`. Glyphs and pictures are inside, so this one file is enough to carry on
  and to export the same sketch again. **There is no way back from a changed sketch, so keep this file with it**
- In Chrome and Edge, the second save onwards **writes over the same file**. So as not to overwrite a sketch you have changed,
  use "Save elsewhere" or "Copy" under Code. Other browsers download the file each time
- A sketch of several files is saved into a folder, and an `.ino` you have changed is not written over ([the files](#choosing-the-files))
- If there is unsaved work when you open an example or another project, you are asked whether to save it first. ↶ still brings it back afterwards, until you close the page
- Work in progress is also kept in the browser, but is lost if you clear the browser's data
- Your font files and the pictures before shrinking are not included. You choose them again to add characters or to resize a picture
- Your project, font files and pictures are not sent anywhere. The page loads its libraries from a CDN (jsDelivr) and
  typefaces from Google Fonts, so opening the page and making fonts need a connection. Only the parts of a typeface that hold
  your characters are fetched, so Google can tell roughly which kinds of characters you use

One project is for one panel. For another panel, copy the file, choose the panel again and adjust the layout.

## 9. Troubleshooting

| Symptom | Where to look |
| --- | --- |
| Some characters do not appear | The font does not have them. Open "⚠ … to check" at the bottom, and add them ([4. Fonts](#4-fonts)). If a decimal point or the like was too thin to show, raise the ink |
| A value is drawn on top of the old one | `setTextColor` was given one colour only. Give it the one behind as well ([example 1](#example-1-change-a-temperature)) |
| The end of the old value stays | The new one is shorter. Fill the rest ([example 2](#example-2-clear-what-a-shorter-value-leaves)) |
| It flickers | The whole screen is drawn again and again. Write only the value (example 1), or use bands ([example 5](#example-5-change-a-value-on-a-picture)) |
| Everything around a dialog turns black | With bands, draw the screen below as well ([example 7](#example-7-open-and-close-a-dialog)) |
| Nothing I draw on the OLED appears | It was not drawn through `panel.render(...)`, or, with a whole-screen buffer, `panel.display()` was not called ([example 10](#example-10-change-a-value-on-an-oled)) |
| The OLED went blank when I changed its buffer | Make `TINYGFX_MONO_BUFFER_PAGES` at the top the same number as `panel(...)` is given |
| Out of RAM on an Uno | Fewer rows to a band. The buffer is width × rows × 2 B |
| Text does not get larger, has no colour behind it, or shows wrong characters | A `#define TINYGFX_FONT_… 0` is still at the top. Delete it ([Choosing what goes into the sketch](#choosing-what-goes-into-the-sketch)) |
| A decimal comes out as `?` | `snprintf` on an Uno and the like does not know `%f` ([example 3](#example-3-turn-a-number-into-text)) |
| With the files divided, nothing appears in a "Reserved" place | The function in the `.ino` needs the name and the parameter it is declared with in the `.h` of the screen. With `print()` that is `TinyGFXPrint& g` |
| `mainScreen` or `drawMain` was not declared | `#include "Screens.h"` has to be at the very top of the `.ino`. After choosing another form, function or class, the calls change too |
| I want to draw from another `.cpp` | Write `#include <TinyGFX.h>` and `extern TinyGFX lcd;` in it |
| It stops working together with an SD card | Put the card's CS into "Other CS pins to hold high" ([example 12](#example-12-share-the-spi-bus-with-an-sd-card)) |
| Nothing on screen | "Troubleshooting" in [GUIDE_BEGINNER.md](GUIDE_BEGINNER.md) |
