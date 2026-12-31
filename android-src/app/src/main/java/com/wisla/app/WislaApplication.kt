package com.wisla.app

import android.app.Application
import com.wisla.app.data.ApiClient
import com.wisla.app.data.SessionStore

class WislaApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        val session = SessionStore(this)
        AppGraph.init(this, session, ApiClient(BuildConfig.API_BASE_URL, session))
    }
}
