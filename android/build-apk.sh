#!/usr/bin/env bash
# Builds an installable APK without Android Studio, using Debian/Ubuntu packages:
#   apt-get install aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk
# The signing key android/build/signing.jks is made on first run. Keep it: an update installs
# over an existing app only when it is signed with the same key.
set -euo pipefail
cd "$(dirname "$0")"
main=app/src/main
jar=/usr/lib/android-sdk/platforms/android-23/android.jar
tmp=$(mktemp -d)
mkdir -p build "$tmp/gen" "$tmp/classes"
# Gradle takes the package name from build.gradle; aapt needs it in the manifest.
sed 's/<manifest /<manifest package="app.thoughtmap" /' "$main/AndroidManifest.xml" > "$tmp/AndroidManifest.xml"
aapt package -f -m -J "$tmp/gen" -M "$tmp/AndroidManifest.xml" -S "$main/res" -A ../web -I "$jar" \
  --min-sdk-version 24 --target-sdk-version 34 --version-code 1 --version-name 1.0 -F "$tmp/app.apk"
javac -nowarn -source 8 -target 8 -bootclasspath "$jar" -d "$tmp/classes" \
  "$tmp/gen/app/thoughtmap/R.java" "$main"/java/app/thoughtmap/*.java
dalvik-exchange --dex --min-sdk-version=24 --output="$tmp/classes.dex" "$tmp/classes"
(cd "$tmp" && aapt add app.apk classes.dex)
zipalign -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
[ -f build/signing.jks ] || keytool -genkeypair -keystore build/signing.jks -storepass android -alias key \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Thought map"
apksigner sign --ks build/signing.jks --ks-pass pass:android --out build/thought-map.apk "$tmp/aligned.apk"
echo "Built android/build/thought-map.apk"
