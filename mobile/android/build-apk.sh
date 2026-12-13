#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
if [[ -n ${JAVA_HOME:-} ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to the Android build-tools directory}"
: "${ANDROID_PLATFORM_JAR:?Set ANDROID_PLATFORM_JAR to the Android API 35 android.jar}"
: "${MOSS_ANDROID_KEYSTORE:?Set MOSS_ANDROID_KEYSTORE to the signing keystore}"
: "${MOSS_ANDROID_KEYSTORE_PASSWORD_FILE:?Set MOSS_ANDROID_KEYSTORE_PASSWORD_FILE to the file with the keystore password}"
output=${1:-"$root/output/moss-mobile/Moss-Android.apk"}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/res/xml" "$work/generated" "$work/classes" "$work/dex" "$(dirname "$output")"
cp -R "$root/mobile/android/res/." "$work/res/"
cp "$root/ui/build/icon.png" "$work/res/drawable/moss.png"
cat > "$work/res/xml/network_security_config.xml" <<'XML'
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="system" /><certificates src="user" /></trust-anchors>
  </base-config>
</network-security-config>
XML

"$ANDROID_BUILD_TOOLS/aapt2" compile --dir "$work/res" -o "$work/resources.zip"
manifest="$root/mobile/android/AndroidManifest.xml"
test_package=()
if [[ ${MOSS_ANDROID_TEST_BUILD:-0} == 1 ]]; then
  # Allow USB testing alongside a release-signed installation and its saved logins.
  sed 's/android:label="Moss"/android:label="Moss 测试"/' "$manifest" > "$work/AndroidManifest.xml"
  manifest="$work/AndroidManifest.xml"
  test_package=(--rename-manifest-package ai.moss.cloudmobile.test)
fi
"$ANDROID_BUILD_TOOLS/aapt2" link ${test_package[@]+"${test_package[@]}"} -I "$ANDROID_PLATFORM_JAR" --manifest "$manifest" --java "$work/generated" -o "$work/base.apk" "$work/resources.zip"
"${JAVA_HOME:+$JAVA_HOME/bin/}javac" --release 8 -cp "$ANDROID_PLATFORM_JAR" -d "$work/classes" \
  "$root/mobile/android/"*.java "$work/generated/ai/moss/cloudmobile/R.java"
jar cf "$work/classes.jar" -C "$work/classes" .
"$ANDROID_BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_PLATFORM_JAR" --output "$work/dex" "$work/classes.jar"
(cd "$work/dex" && zip -q "$work/base.apk" classes.dex)
"$ANDROID_BUILD_TOOLS/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" sign --v4-signing-enabled false --ks "$MOSS_ANDROID_KEYSTORE" --ks-key-alias moss-mobile \
  --ks-pass "file:$MOSS_ANDROID_KEYSTORE_PASSWORD_FILE" --out "$output" "$work/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" verify "$output"
