# Using TinyGFXBuilder

> 日本語: [BUILDER.ja.md](BUILDER.ja.md)

**<https://tanakamasayuki.github.io/TinyGFX/builder/>**

A browser tool: set up the panel, choose fonts, lay out screens, and export one header for TinyGFX.
Nothing to install, and each of the three works without the others.

- **Panel and fonts only**: choose the wiring and a font, and you get a `begin()` and fonts to pass to `setFont`. You draw the rest
- **Screens too**: place text and shapes on the panel, and you get functions that draw them
- **Fonts and screens only**: use an `lcd` you wrote yourself (choose "None" as the panel)

Graphs, anything that moves, and drawing that depends on state are drawn directly by your sketch with TinyGFX.

## 1. First, some text

1. Under **Panel**, choose your panel and enter the pin numbers under "Wiring". For an M5Stack Core / BASIC, choosing it under "Board" fills in the pins too
2. Under **Fonts and images**, choose a typeface and size and press "Add". With no screens yet, it starts with ASCII
3. Under **Code**, download the header (`MyDisplay.h`) and put it in the sketch folder
4. Copy the "Example sketch" from the same place and upload it

```cpp
#include "MyDisplay.h"
using MyDisplay::lcd;

void setup() {
  MyDisplay::begin();                        // bus, panel, backlight
  lcd.setFont(&MyDisplay::fonts::body);
  lcd.drawString("Hello", 8, 8);
}

void loop() {}
```

`MyDisplay` is the project name, set at the top of the page. Changing it changes the file name and the name in the code.

If the picture is shifted, mirrored or in the wrong colours, use "When the picture is wrong, and other settings"
under Panel. [PANEL_TUNING.md](PANEL_TUNING.md) tells you which one to change.

## 2. Fonts

| From | Good for |
| --- | --- |
| Bitmap fonts | Small screens. Sharp; Japanese included |
| Google Fonts | Large text. Many typefaces |
| A file of mine | TTF / OTF / WOFF |

- **Only the characters in use go in.** Text placed on a screen is added by itself. For text your sketch draws directly,
  paste it into "Characters for your own drawing" or tick a set such as "Digits"
- Each font shows its number of glyphs and its size in bytes. Whole sets of kanji are large; on a small MCU, keep to the ones you use
- For a font made from your own file, **check that the licence lets you pass it on.** The glyphs are in both the project
  file and the header. For the other two, the licence is written into the header for you

## 3. Screens

Add a screen under **Screens** and place items on it. Drag to move them; the fields on the right take exact numbers.

| Item | Use |
| --- | --- |
| Rectangle, circle, line, text, image | What does not change. `draw()` draws all of it |
| **Value** | Text that changes, such as a temperature or the time. Each gets a function that redraws only its own box |
| **Reserved** | A place your sketch draws in. Only the coordinates are written |

```cpp
MyDisplay::Main::draw(lcd);              // background and fixed items: once, when the screen appears
MyDisplay::Main::temp(lcd, "24.5");      // a value: whenever it changes

const MyDisplay::Area a = MyDisplay::Main::graph;   // reserved
lcd.drawRect(a.x, a.y, a.w, a.h, TFT_WHITE);
```

- For a **value**, enter the longest value as the "Example", and every character it may show under "Characters it may show".
  Text longer than the box is not cut off; it runs over. You are warned when the example does
- The background of a value is one colour. Set "Behind the text" to the colour of the rectangle under it
- Turning numbers into text is up to the sketch. [BuilderDisplay](../examples/BuilderDisplay) shows one way
- The screen functions leave their font, text size and text colour set. Set your own again before drawing on

| Action | Keys |
| --- | --- |
| Move by 1 / 8 pixels | Arrow / Shift + arrow |
| Turn snapping off for a moment | Alt while dragging |
| Duplicate / delete | Ctrl + D / Delete |
| Undo / redo | Ctrl + Z / Ctrl + Y |
| Save the project | Ctrl + S |

(Command instead of Ctrl on a Mac.)

## 4. Monochrome OLEDs

Wrap the drawing in `panel.render()`. This works whether the "Buffer" is the whole screen or smaller.

```cpp
MyDisplay::panel.render(MyDisplay::lcd, [&](TinyGFX& g) {
  MyDisplay::Main::draw(g);
  MyDisplay::Main::temp(g, temperature);
});
```

With a smaller buffer the inside runs several times, so prepare the values first and only draw in there.
With a whole-screen buffer you can also draw on `lcd` and then call `MyDisplay::panel.display()`, which lets you
redraw only the values that changed ([GUIDE_ADVANCED.md](GUIDE_ADVANCED.md)).

## 5. No flicker (TileCanvas)

The screen functions draw on any `TinyGFX&`, so they work inside a `TinyGFXTileCanvas` as they are.
`MyDisplay::begin()` has already set up the panel, so don't call `canvas.begin()`; only match the rotation.

```cpp
MyDisplay::begin();
canvas.setRotation(MyDisplay::lcd.getRotation());
```

## 6. Saving

- "Save" gives you `MyDisplay.tinygfx.json`. Glyphs and pictures are inside, so this one file is enough to carry on
  and to export the same header again. Keeping it next to the sketch is a good idea
- Work in progress is also kept in the browser, but is lost if you clear the browser's data
- Your font files and the pictures before shrinking are not included. You choose them again to add characters or to resize a picture
- Your project, font files and pictures are not sent anywhere. The page loads its libraries from a CDN (jsDelivr) and
  fonts from where they are published, so opening the page and adding fonts need a connection

## 7. Troubleshooting

| Symptom | Where to look |
| --- | --- |
| `multiple definition of ...` | The header is included from more than one file. Include it from one only; in another `.cpp`, write `#include <TinyGFX.h>` and `namespace MyDisplay { extern TinyGFX lcd; }` |
| Some characters do not appear | The font does not have them. See the warnings under Code, and add them to the characters in use |
| Part of the old value stays | The value is longer than its box. Widen the box, and check with the longest value as the example |
| It stops working together with a sensor or an SD card | Turn off "Start SPI (Wire) here" and start it yourself before `MyDisplay::begin()`. Put the CS of an SD card on the same bus in "Other CS pins to hold high" |
| Nothing on screen | "Troubleshooting" in [GUIDE_BEGINNER.md](GUIDE_BEGINNER.md) |

One project is for one panel. For another panel, copy the file, choose the panel again and adjust the layout.
