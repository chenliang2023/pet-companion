async function requestBytes(fetcher, url, maxBytes) {
  let result;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      result = await fetcher({ url, method: 'GET', headers: { Accept: 'application/octet-stream' }, responseType: 'base64', maxResponseBytes: maxBytes, timeoutMs: 20000, redirect: 'error' });
      break;
    } catch (error) {
      if (error?.code === 'PERMISSION_DENIED' || /permission|not allowed|denied/i.test(error?.message || '')) throw error;
      const transient = /ERR_CONNECTION_(?:CLOSED|RESET|ABORTED)|ERR_NETWORK_CHANGED|ECONNRESET|EPIPE/.test(error?.message || '') || ['ECONNRESET', 'EPIPE'].includes(error?.code);
      if (transient && attempt === 0) {
        await new Promise(resolve => setTimeout(resolve, 350));
        continue;
      }
      if (transient || /net::ERR_|fetch failed|timed?\s*out/i.test(error?.message || '') || error?.code === 'TIMEOUT') {
        throw Object.assign(new Error('社区宠物连接暂时中断，请检查 PI-Desktop 的网络或代理后重试。本机宠物仍可使用。'), { code: 'PET_NETWORK_UNAVAILABLE' });
      }
      throw error;
    }
  }
  if (!result || !Number.isInteger(result.status) || result.status < 200 || result.status >= 300) throw new Error(`宠物源请求失败 (${result?.status ?? '无响应'})`);
  const encoded = result.bodyBase64;
  if (typeof encoded !== 'string' || encoded.length > Math.ceil(maxBytes / 3) * 4 || encoded.length % 4 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) throw new Error('宠物源返回了无效的数据');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length > maxBytes || (Number.isSafeInteger(result.byteLength) && result.byteLength !== bytes.length)) throw new Error('宠物源响应大小无效');
  return bytes;
}

module.exports = { requestBytes };
