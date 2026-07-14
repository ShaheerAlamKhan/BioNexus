const redis = require('redis');
const NodeCache = require('node-cache');
const winston = require('winston');

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  defaultMeta: { service: 'cache-service' }
});

class CacheService {
  constructor() {
    this.redisClient = null;
    this.memoryCache = new NodeCache({ 
      stdTTL: 600, // 10 minutes default
      checkperiod: 120 // Check for expired keys every 2 minutes
    });
    this.isRedisConnected = false;
  }

  async initializeRedis() {
    try {
      this.redisClient = redis.createClient({
        url: process.env.REDIS_URL || 'redis://localhost:6379',
        password: process.env.REDIS_PASSWORD,
        socket: {
          reconnectStrategy: (retries) => {
            if (retries > 10) {
              logger.error('Max Redis reconnection attempts reached');
              return false;
            }
            return Math.min(retries * 100, 3000);
          }
        }
      });

      this.redisClient.on('error', (err) => {
        logger.error('Redis Client Error', err);
        this.isRedisConnected = false;
      });

      this.redisClient.on('connect', () => {
        logger.info('Redis Client Connected');
        this.isRedisConnected = true;
      });

      await this.redisClient.connect();
      return true;
    } catch (error) {
      logger.error('Failed to initialize Redis', error);
      this.isRedisConnected = false;
      return false;
    }
  }

  /**
   * Get value from cache (checks memory first, then Redis)
   */
  async get(key) {
    // Check memory cache first
    const memValue = this.memoryCache.get(key);
    if (memValue !== undefined) {
      logger.debug(`Memory cache hit for key: ${key}`);
      return memValue;
    }

    // Check Redis if connected
    if (this.isRedisConnected && this.redisClient) {
      try {
        const redisValue = await this.redisClient.get(key);
        if (redisValue) {
          logger.debug(`Redis cache hit for key: ${key}`);
          const parsed = JSON.parse(redisValue);
          
          // Store in memory cache for faster access
          this.memoryCache.set(key, parsed, 300); // 5 minutes
          
          return parsed;
        }
      } catch (error) {
        logger.error(`Redis get error for key ${key}:`, error);
      }
    }

    logger.debug(`Cache miss for key: ${key}`);
    return null;
  }

  /**
   * Set value in cache (both memory and Redis)
   */
  async set(key, value, ttlSeconds = 3600) {
    // Store in memory cache
    this.memoryCache.set(key, value, ttlSeconds);

    // Store in Redis if connected
    if (this.isRedisConnected && this.redisClient) {
      try {
        await this.redisClient.setEx(
          key,
          ttlSeconds,
          JSON.stringify(value)
        );
        logger.debug(`Cached key: ${key} with TTL: ${ttlSeconds}s`);
      } catch (error) {
        logger.error(`Redis set error for key ${key}:`, error);
      }
    }

    return true;
  }

  /**
   * Delete value from cache
   */
  async del(key) {
    // Delete from memory cache
    this.memoryCache.del(key);

    // Delete from Redis if connected
    if (this.isRedisConnected && this.redisClient) {
      try {
        await this.redisClient.del(key);
        logger.debug(`Deleted key: ${key}`);
      } catch (error) {
        logger.error(`Redis del error for key ${key}:`, error);
      }
    }

    return true;
  }

  /**
   * Clear all cache entries
   */
  async clear() {
    // Clear memory cache
    this.memoryCache.flushAll();

    // Clear Redis if connected
    if (this.isRedisConnected && this.redisClient) {
      try {
        await this.redisClient.flushAll();
        logger.info('All cache cleared');
      } catch (error) {
        logger.error('Redis flush error:', error);
      }
    }

    return true;
  }

  /**
   * Get cache statistics
   */
  getStats() {
    const memStats = this.memoryCache.getStats();
    
    return {
      memory: {
        keys: this.memoryCache.keys().length,
        hits: memStats.hits,
        misses: memStats.misses,
        ksize: memStats.ksize,
        vsize: memStats.vsize
      },
      redis: {
        connected: this.isRedisConnected
      }
    };
  }

  /**
   * Batch get multiple keys
   */
  async mget(keys) {
    const results = {};
    
    // Check memory cache first
    for (const key of keys) {
      const value = this.memoryCache.get(key);
      if (value !== undefined) {
        results[key] = value;
      }
    }

    // Get remaining keys from Redis
    const missingKeys = keys.filter(key => !(key in results));
    
    if (missingKeys.length > 0 && this.isRedisConnected && this.redisClient) {
      try {
        const redisValues = await this.redisClient.mGet(missingKeys);
        
        missingKeys.forEach((key, index) => {
          if (redisValues[index]) {
            const parsed = JSON.parse(redisValues[index]);
            results[key] = parsed;
            // Store in memory cache
            this.memoryCache.set(key, parsed, 300);
          }
        });
      } catch (error) {
        logger.error('Redis mget error:', error);
      }
    }

    return results;
  }

  /**
   * Cache warmer for frequently accessed data
   */
  async warmCache(keyValuePairs, ttlSeconds = 3600) {
    const promises = [];
    
    for (const [key, value] of Object.entries(keyValuePairs)) {
      promises.push(this.set(key, value, ttlSeconds));
    }
    
    await Promise.all(promises);
    logger.info(`Warmed cache with ${Object.keys(keyValuePairs).length} entries`);
  }

  /**
   * Implements cache-aside pattern with callback
   */
  async getOrSet(key, fetchCallback, ttlSeconds = 3600) {
    // Try to get from cache
    const cached = await this.get(key);
    if (cached !== null) {
      return cached;
    }

    // Fetch fresh data
    try {
      const freshData = await fetchCallback();
      
      // Cache the fresh data
      if (freshData !== null && freshData !== undefined) {
        await this.set(key, freshData, ttlSeconds);
      }
      
      return freshData;
    } catch (error) {
      logger.error(`Error in getOrSet for key ${key}:`, error);
      throw error;
    }
  }
}

// Create singleton instance
const cacheService = new CacheService();

// Export both the instance and the initialization function
module.exports = {
  cacheService,
  initializeRedis: () => cacheService.initializeRedis()
}; 