export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/data') return handle(request, env);
    return env.ASSETS.fetch(request);
  }
};
