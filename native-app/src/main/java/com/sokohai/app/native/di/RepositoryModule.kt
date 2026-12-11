package com.sokohai.app.mobile.di
import javax.inject.Singleton

import com.sokohai.app.mobile.data.repository.AuthRepository
import com.sokohai.app.mobile.data.repository.ChatRepository
import com.sokohai.app.mobile.data.repository.OrderRepository
import com.sokohai.app.mobile.data.repository.ProductRepository
import com.sokohai.app.mobile.data.repository.UserRepository
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent

/**
 * Hilt module for providing repository dependencies.
 */
@Module
@InstallIn(SingletonComponent::class)
object RepositoryModule {

    @Provides
    @Singleton
    fun provideAuthRepository(): AuthRepository = AuthRepository()

    @Provides
    @Singleton
    fun provideUserRepository(): UserRepository = UserRepository()

    @Provides
    @Singleton
    fun provideProductRepository(): ProductRepository = ProductRepository()

    @Provides
    @Singleton
    fun provideChatRepository(userRepository: UserRepository): ChatRepository = ChatRepository(userRepository = userRepository)

    @Provides
    @Singleton
    fun provideOrderRepository(productRepository: ProductRepository): OrderRepository = OrderRepository(productRepository = productRepository)
}