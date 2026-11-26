import type { RequestHandler } from "express";
import { withDocumentTransaction } from "../src/db/documentStore.ts";

/** Send success only after the legacy document transaction has committed. */
export function asyncRoute(handler: (...args: any[]) => any): RequestHandler {
  return (req, res, next) => {
    const sendJson = res.json.bind(res);
    let hasJson = false;
    let payload: unknown;
    res.json = ((body: unknown) => { hasJson = true; payload = body; return res; }) as typeof res.json;
    withDocumentTransaction(async () => handler(req, res, next)).then(() => {
      res.json = sendJson;
      if (hasJson && !res.headersSent) sendJson(payload);
    }).catch((error) => { res.json = sendJson; next(error); });
  };
}
