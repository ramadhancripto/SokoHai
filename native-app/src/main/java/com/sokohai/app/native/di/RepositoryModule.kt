package com.sokohai.app.mobile.di

/**
 * Repository bindings come from @Inject constructors on each repository plus
 * [AppModule] Firebase providers. A second @Provides set here duplicated those
 * bindings and failed Hilt (Dagger/DuplicateBindings).
 */
object RepositoryModule