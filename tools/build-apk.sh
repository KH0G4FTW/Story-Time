#!/bin/bash
# Compile l'APK sans Gradle, avec les outils Android d'Ubuntu :
#   apt-get install aapt apksigner zipalign dalvik-exchange libandroid-23-java
# Usage : KEYSTORE=cle.p12 KEYSTORE_PASS=... tools/build-apk.sh <version web> <sortie.apk>
set -euo pipefail
cd "$(dirname "$0")/.."
WEB=${1:-0}; OUT=$(realpath -m "${2:-StoryTime.apk}")
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
CODE=$(tr -d '[:space:]' < android/VERSION)
mkdir -p "$T"/{gen,cls,stub,assets}
cp -r web "$T/assets/web"; echo "$WEB" > "$T/assets/web/version.txt"
aapt2 compile --dir android/res -o "$T/res.zip"
aapt2 link -I $JAR --manifest android/AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 34 \
  --version-code "$CODE" --version-name "1.$CODE" -A "$T/assets" -0 woff2 -0 png \
  --java "$T/gen" -o "$T/base.apk" "$T/res.zip"
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath $JAR -d "$T/stub" android/stubs/android/webkit/*.java 2>&1 | grep -v -E 'warning|Picked up' || true
javac -nowarn -source 8 -target 8 -encoding UTF-8 -bootclasspath $JAR -cp "$T/stub" -d "$T/cls" \
  $(find android/src "$T/gen" -name '*.java') 2>&1 | grep -v -E '^(warning|Note|Picked up|[0-9]+ warning)' || true
test -f "$T/cls/fr/khoga/storytime/MainActivity.class"
dalvik-exchange --dex --min-sdk-version=26 --output="$T/classes.dex" "$T/cls"
(cd "$T" && zip -q base.apk classes.dex)
zipalign -f 4 "$T/base.apk" "$T/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-type PKCS12 --ks-pass env:KEYSTORE_PASS --min-sdk-version 26 --out "$OUT" "$T/aligned.apk"
apksigner verify --min-sdk-version 26 --print-certs "$OUT" | head -3
ls -la "$OUT"
