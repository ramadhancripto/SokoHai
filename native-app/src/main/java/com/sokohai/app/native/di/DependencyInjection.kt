package com.sokohai.app.mobile.di

import android.content.Context
import dagger.hilt.android.HiltAndroidApp

/**
 * Dependency injection initialization.
 * Hilt automatically generates the dependency graph at compile time.
 * This object provides a simple initialization point.
 */
object DependencyInjection {

    fun initialize(context: Context) {
        // Hilt initialization happens automatically via @HiltAndroidApp on Application class
        // This method exists for explicit initialization if needed
    }
}