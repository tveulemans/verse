# Verse

Learn song lyrics by heart. Paste the lyrics, pick how many lines to focus on, and practise them from memory: read them, climb a line at a time (Ladder), fade the words out, rebuild lines, or type the hidden words. Lines you get right become "solid"; the weak ones come back.

It runs in the browser, needs no server and no account, and can be installed on a phone like an app. Songs and progress are kept on the device and can be synced between devices (see **Sync**). You can also use **Backup and restore** on the song list: copy the backup on one device, paste it on the other. (The backup of the old By Heart page restores here too.)

## Use it

Open the published page (see **Hosting**), then use the browser menu and choose **Add to Home screen** or **Install app**. After the first visit it also works offline.

## Sync

Songs and progress can be kept in a private GitHub repository so your phone and computer share them. Under **Sync between devices** on the song list, enter the repository (`owner/name`, by default `tveulemans/verse-data`), paste a fine-grained access token limited to that repository with "Contents: read and write", and tap **Save and sync**. Repeat on each device.

Verse syncs when it opens, a few seconds after a change, and when you come back to it. Devices are merged: the newest result for each line and word is kept, and deletions and progress resets carry over. Display preferences stay on each device. Restoring a backup replaces the synced data too.

## Android app

Verse can also be built as an Android app (a Capacitor wrapper around the same files). GitHub builds the APK for free; you never need Android Studio.

One-time setup: under the repository's **Settings, Secrets and variables, Actions**, add four secrets. They hold the signing key that all your apps share, so every new APK installs over the previous one:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the key file, encoded as one line of text |
| `ANDROID_KEYSTORE_PASSWORD` | the key file's password |
| `ANDROID_KEY_ALIAS` | the key's name inside the file |
| `ANDROID_KEY_PASSWORD` | the key's password |

Then open the **Actions** tab, press **Run workflow** on **Build APK**, and download the **verse-debug-apk** artifact from the finished run. It is a zip with `app-debug.apk` inside. The APK is uploaded only for runs started with **Run workflow**, and is kept for 1 day. Copy it to the phone, open it and allow the install once.

Keep the key file out of the repository: this repository is public, and anyone with the key could sign an app that replaces yours. The website is served from the repository root as before; `scripts/prepare_www.sh` copies the files the app needs into `www/` for the build.

## Hosting

1. Open the repository's **Settings, Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, then branch `main` and folder `/ (root)`.
3. The app appears at `https://<your-user>.github.io/verse/` after a minute.

To run it on your computer instead: `python3 -m http.server` in this folder, then open `http://localhost:8000`.

## Files

- `index.html`, `app.js`, `styles.css`: the app. `app.js` starts with the pure helpers (parsing lyrics, scoring a line), then the screens.
- `sync.js`: merging and the GitHub calls. Test with `node tests/sync.test.js`.
- `kit/`: the shared style kit (colours, bundled fonts, common components), the same one Tempo and Pitch use. The accent is the kit's default teal; set `<html data-accent="blue">` (or `violet`, `rose`) to change it.
- `sw.js`, `manifest.webmanifest`, `icons/`: offline use and installing.
- `capacitor.config.json`, `scripts/`, `.github/workflows/build-apk.yml`: the Android build.
