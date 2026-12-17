plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.gaonnuri.aimessenger"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.gaonnuri.aimessenger"
        minSdk = 26          // multi-package 세션은 API 29+에서만, 그 아래는 순차 설치
        targetSdk = 34
        versionCode = 3
        versionName = "1.0.3"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // 서명키는 저장소에 넣지 않는다. 배포 빌드에서 keystore를 주입할 것.
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
