// Cloudflare Worker 入口：/api/* 走码池 API，其余交给静态资源（public/）
import { handleApi } from "./api.js";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, env, url.pathname.slice("/api/".length));
    }
    return env.ASSETS.fetch(request);
  },
};
