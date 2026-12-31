plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.gms.google-services")
}

android {
    namespace = "com.wisla.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.wisla.app"
        minSdk = 24
        targetSdk = 36
        versionCode = 11
        versionName = "1.16.0-polish"
        val apiBaseUrl = (project.findProperty("wisla.apiBaseUrl") as String?) ?: "https://wisla-api.amramr9112000.workers.dev/"
        buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
        // معرّف OAuth العام (مش سر) — بيستخدمه زر الدخول بجوجل
        buildConfigField("String", "GOOGLE_WEB_CLIENT_ID", "\"312356209463-67fvnd9ob40bq3jp5etv5lnk69ncfg3j.apps.googleusercontent.com\"")
    }

    signingConfigs {
        create("release") {
            val storePath = project.findProperty("wisla.storeFile") as String?
            storeFile = if (storePath != null) file(storePath) else rootProject.file("keystore/wisla-upload.jks")
            storePassword = (project.findProperty("wisla.storePassword") as String?) ?: ""
            keyAlias = (project.findProperty("wisla.keyAlias") as String?) ?: "wisla-upload"
            keyPassword = (project.findProperty("wisla.keyPassword") as String?) ?: ""
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
            // مفيش applicationIdSuffix: اسم الحزمة لازم يفضل com.wisla.app
            // عشان يطابق الـOAuth client المسجّل في Google
            versionNameSuffix = "-debug"
        }
        release {
            // مطفّي التصغير عن قصد: مفيش جهاز لاختبار سلوك R8، ومكتبة WebRTC حساسة للـobfuscation.
            isMinifyEnabled = false
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    splits {
        abi {
            // مقفول: الـAAB بيتقسم لوحده، والـsplits مع الـbundle بتضاعف الذاكرة وقت البناء.
            isEnable = false
            reset()
            include("arm64-v8a", "armeabi-v7a")
            isUniversalApk = false
        }
    }
    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-compose:1.9.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.6")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.6")
    implementation(platform("androidx.compose:compose-bom:2024.09.03"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.security:security-crypto:1.1.0-alpha06")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("io.coil-kt:coil-compose:2.6.0")
    implementation("io.getstream:stream-webrtc-android:1.1.3")
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    implementation(platform("com.google.firebase:firebase-bom:33.5.1"))
    implementation("com.google.firebase:firebase-messaging-ktx")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
