# Using TinyGFXBuilder

> 日本語: [BUILDER.ja.md](BUILDER.ja.md)

**<https://tanakamasayuki.github.io/TinyGFX/>**

A browser tool: set up the panel, choose fonts, lay out screens, and export one header for TinyGFX.
Nothing to install, eight languages to use it in, and each of the three works without the others.

- **Panel and fonts only**: choose the wiring and a font, and you get a `begin()` and fonts to pass to `setFont`. You draw the rest
- **Screens too**: place text and shapes on the panel, and you get functions that draw them
- **Fonts and screens only**: use an `lcd` you wrote yourself (choose "None" as the panel)

Graphs, anything that moves, and drawing that depends on state are drawn directly by your sketch with TinyGFX.

It opens on **Start**: the way through, and examples to open and try. Each tab has a "How to" at the top, which stays closed once you close it.

## 1. First, some text

1. Under **Panel**, choose your panel from the list and enter the pin numbers under "Wiring". Connect it as the table there shows. M5Stack Core / BASIC fills in the pins, too
2. Under **Fonts**, choose a card: by purpose, or by typeface
3. Under **Code**, save the header (`MyDisplay.h`) in the sketch folder
4. Copy the example (`MyDisplay_example.ino`) from the same place and upload it. Once you have screens, it is [a sketch to build on](#the-example-sketch)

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

- **Pick by purpose**: "Small Japanese", "Large sensor values", "Clock" and so on. Sets the typeface, the size and the characters together
- **Pick a typeface**: about 30 Google Fonts families, shown in their real shapes. Filter by kind, name or author
- **Use a file of mine**: TTF / OTF / WOFF

Afterwards you can change all of it: typeface, size, weight, italic, ink and characters. Only the weights the typeface has are listed. The preview is the very pixels the panel gets.

- **Only the characters in use go in.** Text placed on a screen is added by itself. For text your sketch draws directly,
  choose by purpose, by kind of character or by level of kanji, or paste in whole sentences
- The number of glyphs and the size in bytes are always shown. Whole sets of kanji are large; on a small MCU, keep to the ones you use
- A Japanese font at 20px with the 2,136 everyday kanji takes about 140 KB: fine on an ESP32, too much for a CH32V003 or an Uno.
  A large font is split into two or more parts inside. You use it the same way
- For small Japanese text, a pixel-style face such as DotGothic16 at 16px reads best. Use that one at multiples of 16
- Characters a typeface lacks can be **filled in from another** ("Fill in what is missing from"). Every typeface used is credited in the header
- For a font made from your own file, **check that the licence lets you pass it on.** The glyphs are in both the project
  file and the header. For Google Fonts, the licence is written into the header for you

## 3. Images and files

Choose PNG, JPEG and other pictures under **Images, files**. They are shrunk to fit the screen, so photos can be chosen as they are.

- Change the size with the width, or with buttons such as "Half". The shape stays
- The format that comes out smallest for the picture is chosen for you. Pictures with few colours are small, photos are large
  (about 150 KB at most for 320×240)
- Transparent parts are not drawn. For a monochrome panel you choose how the picture becomes black and white.
  Only the white parts are drawn there; where it is black, what is below stays

### Other files

A sound, a web page, settings, a certificate: what is not a picture goes in under "Other files" (4 MB each at most). Nothing is converted.

```cpp
MyDisplay::files::jingle        // const uint8_t[]
MyDisplay::files::jingleSize    // in bytes

server.send(200, "text/html", MyDisplay::files::page);   // a file used as a string (const char[])
```

- A text file (UTF-8) becomes a string that can be read in the header, too. A 0 follows it, which `pageSize` does not count.
  Turn off "Use as a string" to have it as bytes
- They are kept in flash, and only the files the sketch uses go into the program
- On an AVR (Uno and the like) they cannot be read directly: use `pgm_read_byte(&MyDisplay::files::jingle[i])`. One array holds 32 KB at most there
- **Put no passwords or private keys in.** They stay readable in the header and in the program
- Sounds are not played and archives not unpacked: hand them to the library that does

## 4. Screens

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
- The `y` of a text or value can be its top, its middle or its bottom ("y is the"). That edge stays put when you change the font size later
- For a **dialog**, turn off "Fill the background" of a screen. It is drawn over what is on the display. To close it, draw the screen below again
- For an item that is **shown only at times** (a warning mark, say), turn on "Drawn from the code". It is left out of `draw()` and gets a function of its own.
  To take it away, fill its place with the background colour, or draw the screen again
- To **test a touch**, turn on "Its place is used in the code". A place named after the item, with `Box` added, is written. Reading the touch is up to your sketch

```cpp
if (hot) MyDisplay::Main::alarm(lcd);               // drawn from the code
if (MyDisplay::Main::startBox.contains(x, y)) start();  // its place is used in the code
```

- "Hide" leaves an item out of the header without deleting it. The "Note" of a screen or an item becomes a comment in the header (for items, only values, reserved places and those drawn from the code)
- Turning numbers into text is up to the sketch. [BuilderDisplay](../examples/BuilderDisplay) shows one way
- The screen functions leave their font, text size and text colour set. Set your own again before drawing on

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

### The example sketch

The example under Code has two functions for each screen.

| Function | What it does | When to call it |
| --- | --- | --- |
| `showMain()` | Draws what does not change, with `draw()`, and all the values on top of it | When the screen is to appear, or a dialog over it closes |
| `updateMain(false)` | Draws only the values that differ from before | As often as you like, from `loop()` |

- A clock and random numbers stand in for the values. Put your own clock and sensors in the lines `v = ...`.
  Decimals are kept as whole tenths or hundredths, because `printf` on small boards cannot print a float
- Several screens are shown in turn, 5 seconds each. In your sketch, call `showSetup()` and the like when a button is pressed, say
- On a monochrome panel whose buffer is smaller than the screen there is only `showMain()`, which draws everything each time

### Asking an AI

The **Ask an AI** tab lets ChatGPT, Claude or another chat lay out the screens.

1. Choose which screen it is about (all of them, one, or a new one), and write what you want in your own words. Coming from Screens, the one that was open is chosen
2. Press "Copy" and paste it into the chat
3. Copy the whole reply and paste it into this tool. The screen now and the screen after are shown side by side. If you like it, press "Take it in"

- What you copy holds the rules, the size of the display, the screens, the fonts and any problems, such as text running over. There is nothing else to hand over
- The rules are in [AI_SCREENS.md](https://tanakamasayuki.github.io/TinyGFX/AI_SCREENS.md), and go in full into the first request only.
  Once you have pasted a reply, the tool changes to "On in the same chat" and leaves out the rules and the list of typefaces. When you start another chat, choose "Into a new chat"
- It can add screens or change the ones you have. If there is no font yet, the AI picks one from Google Fonts
- Before you take it in, you are told how large the added fonts are, what runs off the screen and which names go away. Undo works afterwards as well
- This tool sends nothing to an AI. The AI gets only what you paste into the chat

## 5. Monochrome OLEDs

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

## 6. No flicker (TileCanvas)

The screen functions draw on any `TinyGFX&`, so they work inside a `TinyGFXTileCanvas` as they are.
`MyDisplay::begin()` has already set up the panel, so don't call `canvas.begin()`; only match the rotation.

```cpp
MyDisplay::begin();
canvas.setRotation(MyDisplay::lcd.getRotation());
```

## 7. Saving

- "Save" gives you `MyDisplay.tinygfx.json`. Glyphs and pictures are inside, so this one file is enough to carry on
  and to export the same header again. Keeping it next to the sketch is a good idea
- In Chrome and Edge, the second save onwards **writes over the same file**. Save the header in the sketch folder once, and from then on
  it is change, press, build. To use another place, choose "Save elsewhere" under Code. Other browsers download the file each time
- The header ends with the screen layouts as a comment. Paste the header where the AI's reply goes, and the screens are back, from the header alone.
  The program does not grow. Hidden items and notes are in it as well; to leave it out, turn off "Keep the screen layouts as a comment" under Code
- If there is unsaved work when you open an example or another project, you are asked whether to save it first. ↶ still brings it back afterwards, until you close the page
- Work in progress is also kept in the browser, but is lost if you clear the browser's data
- Your font files and the pictures before shrinking are not included. You choose them again to add characters or to resize a picture
- Your project, font files and pictures are not sent anywhere. The page loads its libraries from a CDN (jsDelivr) and
  typefaces from Google Fonts, so opening the page and making fonts need a connection. Only the parts of a typeface that hold
  your characters are fetched, so Google can tell roughly which kinds of characters you use

## 8. Troubleshooting

| Symptom | Where to look |
| --- | --- |
| `multiple definition of ...` | The header is included from more than one file. Include it from one only; in another `.cpp`, write `#include <TinyGFX.h>` and `namespace MyDisplay { extern TinyGFX lcd; }` |
| Some characters do not appear | The font does not have them. See the warnings under Code, and add them to the characters in use. If a decimal point or the like was too thin to show, raise the ink |
| Part of the old value stays | The value is longer than its box. Widen the box, and check with the longest value as the example |
| It stops working together with a sensor or an SD card | Turn off "Start SPI (Wire) here" and start it yourself before `MyDisplay::begin()`. Put the CS of an SD card on the same bus in "Other CS pins to hold high" |
| Nothing on screen | "Troubleshooting" in [GUIDE_BEGINNER.md](GUIDE_BEGINNER.md) |

One project is for one panel. For another panel, copy the file, choose the panel again and adjust the layout.
