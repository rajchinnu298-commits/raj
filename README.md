# raj
https://vscode-18525f13-88d7-4ad6-8739-32b849ca20ee.preview.emergentagent.com/


## Thought map

A mind map that links your thoughts, finds patterns in them and suggests what is likely to come next.
It runs offline, on the web and on Android, and keeps every thought on your own device.

- **Links**: thoughts that share key words are connected automatically. Add or remove links by hand.
- **Edit on the map**: tap a box, then use the bar under it to change its text, add a thought, sub-thought or branch, or delete it.
  Tap a box twice to edit its text straight away. Undo and Redo cover every change.
- **Date of entry**: filled in for you and editable, so past thoughts can be added. Drag the slider under the map to replay how it grew.
- **Patterns**: themes going in circles, recurring words, mood by theme, and when you think most.
- **Likely next thoughts**: starts from a general pattern and adapts to your own history as it grows. Each percentage comes with what it is based on.
- **Steps to clarity**: name it, ask, list options, choose, act, look back. Steps tick off as you write them.

It works by word matching and counting, not AI. Automatic kinds and themes recognise English only;
set them by hand for other languages. It is a thinking aid, not medical or psychological advice.

### Run

- **Web**: open `web/index.html` in a browser. There is nothing to install.
- **Android**: open the `android` folder in Android Studio and press Run, or run `android/build-apk.sh` on Ubuntu/Debian
  and install `android/build/thought-map.apk`. Requires Android 7 or later.
- **Tests**: `node --test`

### Code

- `web/engine.js`: linking, patterns and predictions
- `web/app.js`: map, panels and storage
- `android/`: a small native shell that bundles `web/` and handles backup files
