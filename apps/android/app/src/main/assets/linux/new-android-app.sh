#!/bin/bash
# A one-screen app to build on, with ./run to build and install it.
set -euo pipefail
name=${1:-}
[[ $name =~ ^[A-Za-z][A-Za-z0-9]*$ ]] || { echo "usage: new-android-app NAME (letters and digits)" >&2; exit 2; }
[ -d /opt/android-sdk/platforms ] || { echo "Run setup-android-tools first." >&2; exit 1; }
id=com.example.${name,,}
mkdir "$name"
cd "$name"
code=app/src/main/java/${id//.//}
mkdir -p "$code"
echo "sdk.dir=/opt/android-sdk" > local.properties
printf 'local.properties\n.gradle/\nbuild/\n' > .gitignore
echo "org.gradle.jvmargs=-Xmx1g" > gradle.properties
cat > settings.gradle <<GRADLE
pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositories { google(); mavenCentral() } }
rootProject.name = '$name'
include ':app'
GRADLE
cat > app/build.gradle <<GRADLE
plugins { id 'com.android.application' version '8.9.2' }
android {
    namespace = '$id'
    compileSdk = 35
    defaultConfig {
        applicationId = '$id'
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = '1.0'
    }
}
GRADLE
cat > app/src/main/AndroidManifest.xml <<XML
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:label="$name" android:theme="@android:style/Theme.DeviceDefault.DayNight">
        <activity android:name=".MainActivity" android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
XML
cat > "$code/MainActivity.java" <<JAVA
package $id;

import android.app.Activity;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.TextView;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        TextView text = new TextView(this);
        text.setText("Hello from $name");
        text.setTextSize(24);
        text.setGravity(Gravity.CENTER);
        setContentView(text);
    }
}
JAVA
cat > run <<'SH'
#!/bin/sh
# Build, then let Android ask to install it.
cd "$(dirname "$0")" && gradle --no-daemon assembleDebug && open app/build/outputs/apk/debug/app-debug.apk
SH
chmod +x run
echo "Made $name. Next: cd $name && ./run"
