# Nesting Program

A Windows desktop app that turns KSS files into a supplier short list, a nested shop cut list and a stock order.

## Install

Download `Nesting-Program-Setup-x.y.z.exe` from the [latest release](https://github.com/braden-dotcom/nesting-program/releases/latest) and run it. Windows may warn that the publisher is unknown, because the installer is not code signed. Choose **More info**, then **Run anyway**.

The app checks for a new version each time it opens and asks before installing it.

## Use

1. **Import KSS file** creates a job. Everything is saved as you go.
2. **Drawings**: choose what goes in the batch, by drawing, quantity or sequence.
3. **Material**: check the list, type PO REF notes, leave lines off, or nest a plate width as flat bar.
4. **Nesting**: set stock lengths and nest. Enter a quantity for steel you already have and it is used first.
5. **Short List PDF** and **Cut List PDF** print in the layout the shop already uses. **Order** lists the bars to buy.

**Settings** has your logo (an image or a PDF), light or dark mode, and the app's colors. The logo is printed on both lists and is saved only on your computer.

Jobs are stored as one file each in the folder shown in Settings.

## Develop

```
npm install
npm start          # build and run
npm test
npm run typecheck
```

- `src/core`: KSS reader, shapes and weights, nesting, report layout, PDF. No Electron code.
- `src/main`: window, saved files, exports, updates.
- `src/renderer`: the interface.

Never commit real job files or a company logo. `.gitignore` blocks KSS and PDF files.

## Release

Raise `version` in `package.json`, commit, then push a matching tag (`v1.0.1`). GitHub Actions builds the installer and publishes the release.
