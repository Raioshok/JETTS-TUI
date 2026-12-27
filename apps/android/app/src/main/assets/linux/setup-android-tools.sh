#!/bin/bash
# Java, Gradle and Google's Android SDK, with the few programs Google only
# builds for PCs replaced by arm64 builds of the same sources.
set -euo pipefail
SDK=/opt/android-sdk
GRADLE=gradle-8.14.3

fetch() { # address sha256 file
    curl -fL --retry 3 --progress-bar -o "$3" "$1"
    echo "$2  $3" | sha256sum -c --quiet -
}

apt-get update
apt-get install -y --no-install-recommends openjdk-21-jdk-headless adb unzip
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

if [ ! -x "/opt/$GRADLE/bin/gradle" ]; then
    fetch "https://services.gradle.org/distributions/$GRADLE-bin.zip" \
        bd71102213493060956ec229d946beee57158dbd89d0e62b91bca0fa2c5f3531 "$tmp/gradle.zip"
    unzip -qo "$tmp/gradle.zip" -d /opt
    ln -sf "/opt/$GRADLE/bin/gradle" /usr/local/bin/gradle
fi
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
    fetch https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip \
        7ec965280a073311c339e571cd5de778b9975026cfcbe79f2b1cdcb1e15317ee "$tmp/tools.zip"
    unzip -qo "$tmp/tools.zip" -d "$tmp"
    mkdir -p "$SDK/cmdline-tools"
    mv "$tmp/cmdline-tools" "$SDK/cmdline-tools/latest"
fi

cat > /etc/profile.d/android.sh <<SH
export ANDROID_HOME=$SDK
export PATH="\$PATH:$SDK/cmdline-tools/latest/bin"
SH
export ANDROID_HOME=$SDK

echo
echo "Google's Android SDK licence comes next. Read it and answer y to accept."
"$SDK/cmdline-tools/latest/bin/sdkmanager" --licenses
"$SDK/cmdline-tools/latest/bin/sdkmanager" "platforms;android-35" "build-tools;35.0.0"

fetch https://github.com/lzhiyong/android-sdk-tools/releases/download/35.0.2/android-sdk-tools-static-aarch64.zip \
    db1cea2c4454d5f9c5a802646b2d1cf560b4ee7badbe23e51ab8e1881bb50fc2 "$tmp/arm64.zip"
unzip -qo "$tmp/arm64.zip" 'build-tools/*' -d "$tmp"
for tool in aapt aapt2 aidl dexdump split-select zipalign; do
    install -m 755 "$tmp/build-tools/$tool" "$SDK/build-tools/35.0.0/$tool"
done
mkdir -p ~/.gradle
touch ~/.gradle/gradle.properties
sed -i '/^android.aapt2FromMavenOverride=/d' ~/.gradle/gradle.properties
echo "android.aapt2FromMavenOverride=$SDK/build-tools/35.0.0/aapt2" >> ~/.gradle/gradle.properties
echo
echo "Ready. Try: new-android-app Hello"
