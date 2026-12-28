# JettsTUI for Android

One APK with the full JettsTUI app, a native terminal and a small Debian Linux.
Python, Node and git come with setup; anything else is `apt install` away.

- **App**: the same web app as desktop, packed in the APK, in its phone layout.
- **Server**: `jettstui serve`, running in Debian on the phone, on `127.0.0.1` only.
- **Terminal**: Termux's terminal view, running in Debian.
- **Android tools**: `setup-android-tools` installs the SDK, `new-android-app` starts a project,
  and `open app.apk` hands a file to Android.

Needs a 64-bit ARM phone with Android 8 or newer and about 2 GB of space.
The app targets Android 9 rules (`targetSdk 28`), because later rules forbid running
downloaded programs. That is why it cannot go on the Play Store.

## Build

You need JDK 17, the Android SDK (platform 35, NDK 28.2.13676358) and Python 3. Commit first: the APK carries
the JettsTUI source from `HEAD`.

```bash
npm run build:web --workspace apps/desktop
cd apps/android
./gradlew testDebugUnitTest assembleDebug
```

The APK is `app/build/outputs/apk/debug/app-debug.apk`.

## Other people's work in the APK

| Part | Licence | Source |
|---|---|---|
| PRoot 5.1.107 (Termux fork) | GPL-2.0 | https://github.com/termux/proot |
| talloc 2.6.0 | LGPL-3.0 | https://www.samba.org/ftp/talloc/ |
| libandroid-shmem 0.7 | BSD-3-Clause | https://github.com/termux/libandroid-shmem |
| Termux terminal-view, terminal-emulator 0.118.0 | Apache-2.0 | https://github.com/termux/termux-app |

Build recipes: https://github.com/termux/termux-packages. `prepare.py` pins the exact packages
and changes one library name inside PRoot (`libtalloc.so.2` to `libtalloc.so`), because Android
only unpacks files that end in `.so`. Debian is downloaded on the phone, not shipped.
