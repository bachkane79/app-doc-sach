import { readDocument, writeDocument } from "../../src/db/documentStore.ts";
import fs from "fs";
import path from "path";
import { UnifiedCatalogItem } from "./types";

const CATALOG_FILE = path.join(process.cwd(), "src", "data", "imported_catalog.json");

export async function loadImportedCatalog(): Promise<UnifiedCatalogItem[]> {
return await readDocument<UnifiedCatalogItem[]>("imported_catalog", [], CATALOG_FILE);
}

export async function saveImportedCatalog(items: UnifiedCatalogItem[]): Promise<void> {
await writeDocument("imported_catalog", items);
}

export async function addOrUpdateCatalogItem(item: UnifiedCatalogItem): Promise<UnifiedCatalogItem> {
  const current = (await loadImportedCatalog());
  const idx = current.findIndex((c) => c.id === item.id);
  const now = new Date().toISOString();
  const itemWithTime = {
    ...item,
    verifiedAt: item.verifiedAt || now,
  };

  if (idx >= 0) {
    current[idx] = { ...current[idx], ...itemWithTime };
  } else {
    current.unshift(itemWithTime);
  }

  (await saveImportedCatalog(current));
  return itemWithTime;
}

export async function deleteCatalogItem(id: string): Promise<boolean> {
  const current = (await loadImportedCatalog());
  const next = current.filter((c) => c.id !== id);
  if (next.length !== current.length) {
    (await saveImportedCatalog(next));
    return true;
  }
  return false;
}
