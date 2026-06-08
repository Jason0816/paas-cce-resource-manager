/** 请求去重与缓存工具 */

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

interface PendingEntry {
  promise: Promise<any>;
  timestamp: number;
}

const cache = new Map<string, CacheEntry<any>>();
const pending = new Map<string, PendingEntry>();

const DEFAULT_TTL = 5 * 60 * 1000; // 5分钟默认缓存

/**
 * 去重 + 缓存包装器
 * - 相同key的并发请求自动去重（共享同一个promise）
 * - 完成的请求在TTL内缓存，过期自动淘汰
 */
export async function cachedRequest<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttl: number = DEFAULT_TTL,
): Promise<T> {
  // 1. 检查缓存
  const cached = cache.get(key);
  if (cached && Date.now() - cached.timestamp < cached.ttl) {
    return cached.data as T;
  }

  // 2. 检查是否有正在进行的相同请求（去重）
  const pendingEntry = pending.get(key);
  if (pendingEntry) {
    return pendingEntry.promise as Promise<T>;
  }

  // 3. 发起新请求
  const promise = fetcher()
    .then((data) => {
      pending.delete(key);
      cache.set(key, { data, timestamp: Date.now(), ttl });
      return data;
    })
    .catch((err) => {
      pending.delete(key);
      throw err;
    });

  pending.set(key, { promise, timestamp: Date.now() });
  return promise;
}

/** 清除指定key的缓存 */
export function invalidateCache(key: string): void {
  cache.delete(key);
}

/** 清除匹配前缀的缓存 */
export function invalidateCacheByPrefix(prefix: string): void {
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
}

/** 清除所有缓存 */
export function clearAllCache(): void {
  cache.clear();
  pending.clear();
}

/** 获取缓存状态（调试用） */
export function getCacheStats(): { cacheSize: number; pendingSize: number } {
  return { cacheSize: cache.size, pendingSize: pending.size };
}
