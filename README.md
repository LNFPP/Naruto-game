# Naruto Fighter

Personal 3rd-person arena ninja fighter. Runs in the browser and as an Android app (built for a Galaxy S10e).

## Install on Android (one click)

Works on any Android phone: install, open, enter the access code once.

**https://github.com/LNFPP/naruto-fighter/releases/latest/download/NarutoFighter.apk**

Open that link on your phone, then open the downloaded file. The first time, Android will ask you to allow installs from Chrome (or your Files app). Every new build installs over the old one and keeps your saves. The **Update game** button in the main menu opens the same link.

## Play in the browser

**https://lnfpp.github.io/naruto-fighter/**

## Access code

The 3D model files in `www/models/*.bin` are encrypted. The game asks for an access code the first time it opens on each phone or browser, and remembers it after that. Without the code nothing loads, so the public repo, APK and web page can't be used by anyone else. The code is not stored anywhere in this repo.

## How builds work

Every push to `main` runs `.github/workflows/build.yml`, which:
1. stamps the version as `1.0.<build number>`,
2. wraps `www/` in an Android app with Capacitor and builds a signed APK,
3. publishes it as the latest GitHub Release (`NarutoFighter.apk`),
4. deploys `www/` to GitHub Pages.

`android-overrides/release.keystore` signs every build with the same key so updates install over the old app. It is only for this personal app.

## Edit the game

All game code is in `www/` (plain JavaScript modules + three.js). Test locally with `npm run serve` and open http://localhost:8080.
