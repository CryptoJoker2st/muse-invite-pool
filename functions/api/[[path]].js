// Pages Functions 入口（与 Worker 共用 src/api.js，二选一部署即可）
import { handleApi, extractCode } from "../../src/api.js";

export { extractCode };

export async function onRequest(context) {
  const route = (context.params.path || []).join("/");
  return handleApi(context.request, context.env, route);
}
