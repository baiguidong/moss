#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
if [[ -n ${JAVA_HOME:-} ]]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
: "${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS to the Android build-tools directory}"
: "${ANDROID_PLATFORM_JAR:?Set ANDROID_PLATFORM_JAR to the Android API 35 android.jar}"
: "${MOSS_ANDROID_KEYSTORE:?Set MOSS_ANDROID_KEYSTORE to the signing keystore}"
: "${MOSS_ANDROID_KEYSTORE_PASSWORD_FILE:?Set MOSS_ANDROID_KEYSTORE_PASSWORD_FILE to the file with the keystore password}"
host=${MOSS_ANDROID_HOST:-10.0.1.181}
output=${1:-"$root/output/moss-mobile/Moss-Android.apk"}
[[ $host =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$ ]] || { echo 'MOSS_ANDROID_HOST must contain only the HTTPS hostname or IPv4 address.' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/res"/{drawable,values,xml,raw} "$work/classes" "$work/dex" "$(dirname "$output")"
cp "$root/ui/build/icon.png" "$work/res/drawable/moss.png"
cat > "$work/res/values/styles.xml" <<'XML'
<resources>
  <style name="MossTheme" parent="android:style/Theme.Material.Light.NoActionBar">
    <item name="android:windowOptOutEdgeToEdgeEnforcement">true</item>
  </style>
</resources>
XML
if [[ -n ${MOSS_ANDROID_CERT:-} ]]; then
  openssl x509 -in "$MOSS_ANDROID_CERT" -out "$work/res/raw/moss_server.pem"
  cat > "$work/res/xml/network_security_config.xml" <<XML
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors><certificates src="system" /><certificates src="user" /></trust-anchors>
  </base-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain>$host</domain>
    <trust-anchors><certificates src="@raw/moss_server" /><certificates src="system" /><certificates src="user" /></trust-anchors>
  </domain-config>
</network-security-config>
XML
else
  printf '<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors><certificates src="system"/><certificates src="user"/></trust-anchors></base-config></network-security-config>\n' > "$work/res/xml/network_security_config.xml"
fi
cat > "$work/BuildConfig.java" <<JAVA
package ai.moss.cloudmobile;
final class BuildConfig {
  static final String HOST = "$host";
}
JAVA

"${JAVA_HOME:+$JAVA_HOME/bin/}javac" --release 8 -cp "$ANDROID_PLATFORM_JAR" -d "$work/classes" "$root/mobile/android/MainActivity.java" "$work/BuildConfig.java"
jar cf "$work/classes.jar" -C "$work/classes" .
"$ANDROID_BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_PLATFORM_JAR" --output "$work/dex" "$work/classes.jar"
"$ANDROID_BUILD_TOOLS/aapt2" compile --dir "$work/res" -o "$work/resources.zip"
"$ANDROID_BUILD_TOOLS/aapt2" link -I "$ANDROID_PLATFORM_JAR" --manifest "$root/mobile/android/AndroidManifest.xml" -o "$work/base.apk" "$work/resources.zip"
(cd "$work/dex" && zip -q "$work/base.apk" classes.dex)
"$ANDROID_BUILD_TOOLS/zipalign" -f 4 "$work/base.apk" "$work/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" sign --v4-signing-enabled false --ks "$MOSS_ANDROID_KEYSTORE" --ks-key-alias moss-mobile \
  --ks-pass "file:$MOSS_ANDROID_KEYSTORE_PASSWORD_FILE" --out "$output" "$work/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" verify "$output"
