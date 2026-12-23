package com.wisla.app

import android.content.Context
import com.wisla.app.data.ApiClient
import com.wisla.app.data.SessionStore

/** حقن بسيط للتبعيات — بدل ما نضيف مكتبة DI في المرحلة ١. */
object AppGraph {
    lateinit var session: SessionStore
        private set
    lateinit var api: ApiClient
        private set

    lateinit var appContext: Context
        private set

    fun init(context: Context, session: SessionStore, api: ApiClient) {
        this.appContext = context.applicationContext
        this.session = session
        this.api = api
    }
}
