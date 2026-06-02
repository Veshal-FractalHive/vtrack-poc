import NodeCache from 'node-cache';
import crypto from 'crypto';

// Create a singleton instance of NodeCache
// stdTTL: default TTL in seconds (1 hour)
// checkperiod: interval in seconds to check for expired keys (600 seconds = 10 minutes)
const cache = new NodeCache({
  stdTTL: 3600, // Default TTL: 1 hour
  checkperiod: 600, // Check for expired keys every 10 minutes
  useClones: false, // Better performance, but be careful with object mutations
});

/**
 * Generate a cache key from a string
 * @param key - The key string to hash
 * @returns Hashed key string
 */
export function generateKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

/**
 * Set a value in the cache
 * @param key - Cache key
 * @param value - Value to cache (will be JSON stringified)
 * @param ttl - Time to live in seconds (default: 3600)
 * @returns true if successful
 */
export function setCache(
  key: string,
  value: unknown,
  ttl: number = 3600
): boolean {
  try {
    return cache.set(key, value, ttl);
  } catch (error) {
    console.error(`Error setting cache for key ${key}:`, error);
    return false;
  }
}

/**
 * Get a value from the cache
 * @param key - Cache key
 * @returns Cached value or null if not found
 */
export function getCache<T = unknown>(key: string): T | null {
  try {
    const value = cache.get<T>(key);
    return value !== undefined ? value : null;
  } catch (error) {
    console.error(`Error getting cache for key ${key}:`, error);
    return null;
  }
}

/**
 * Delete a value from the cache
 * @param key - Cache key
 * @returns Number of deleted keys (0 or 1)
 */
export function deleteCache(key: string): number {
  try {
    return cache.del(key);
  } catch (error) {
    console.error(`Error deleting cache for key ${key}:`, error);
    return 0;
  }
}

/**
 * Delete multiple keys from the cache
 * @param keys - Array of cache keys
 * @returns Number of deleted keys
 */
export function deleteMultipleCache(keys: string[]): number {
  try {
    return cache.del(keys);
  } catch (error) {
    console.error(`Error deleting multiple cache keys:`, error);
    return 0;
  }
}

/**
 * Clear all cache entries
 */
export function flushCache(): void {
  try {
    cache.flushAll();
  } catch (error) {
    console.error('Error flushing cache:', error);
  }
}

/**
 * Get cache statistics
 * @returns Object with cache stats
 */
export function getCacheStats() {
  return cache.getStats();
}

/**
 * Check if a key exists in the cache
 * @param key - Cache key
 * @returns true if key exists
 */
export function hasCache(key: string): boolean {
  return cache.has(key);
}

// Export the cache instance for advanced usage if needed
export { cache };
