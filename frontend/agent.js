'use strict';

// This module prepares and parses requests. It has no archive, storage, or UI dependency.
globalThis.LifelineAgent = (() => {
  function config(endpoint, model, key) {
    let url;
    try { url = new URL(endpoint); } catch { throw new Error('请输入完整的 HTTPS Chat Completions 请求地址'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        !url.pathname.endsWith('/chat/completions'))
      throw new Error('地址须为 HTTPS，路径以 /chat/completions 结尾，且不含账号、查询参数或片段');
    if (!model.trim() || !key.trim()) throw new Error('请输入模型名和 API 密钥');
    return {endpoint: url.href, model: model.trim(), key: key.trim()};
  }
  const instruction = '从用户原话整理一条忠于原文的回忆。只返回 JSON 对象，字段 title、happened 为字符串，inferences 为最多五条字符串的数组。猜测只能放 inferences，不得写进 happened。不要返回其它字段。';
  function requestBody(model, text) {
    return {model, messages: [{role: 'system', content: instruction}, {role: 'user', content: text}], stream: false};
  }
  function parse(content, key) {
    try {
      const value = JSON.parse(content);
      if (value === null || typeof value !== 'object' || typeof value.title !== 'string' ||
          typeof value.happened !== 'string' || !value.happened.trim()) throw Error();
      const redact = text => (key ? text.split(key).join('［密钥已移除］') : text);
      return {title: redact(value.title).slice(0, 160), happened: redact(value.happened).slice(0, 30000),
        inferences: Array.isArray(value.inferences) ?
          value.inferences.filter(x => typeof x === 'string' && x.trim()).slice(0, 5).map(x => redact(x).slice(0, 1200)) : []};
    } catch {
      throw new Error('模型没有返回可识别的草稿。原话已留在收件箱。');
    }
  }
  async function suggest(settings, text, send = fetch) {
    let response;
    try {
      response = await send(settings.endpoint, {method: 'POST', credentials: 'omit', redirect: 'error',
        referrerPolicy: 'no-referrer', cache: 'no-store', signal: AbortSignal.timeout(40000),
        headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.key},
        body: JSON.stringify(requestBody(settings.model, text))});
      if (!response.ok) throw Error();
      const body = await response.json();
      return parse(body.choices?.[0]?.message?.content, settings.key);
    } catch {
      throw new Error('草稿请求失败。请检查接口地址、密钥、模型名及服务商的浏览器 CORS 配置。原话已留在收件箱。');
    }
  }
  return {config, requestBody, parse, suggest};
})();
