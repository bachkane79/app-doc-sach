import { UnifiedCatalogItem } from "../types";

export async function searchGutendex(query: string, maxResults = 8): Promise<{ items: UnifiedCatalogItem[]; error?: string }> {
  if (!query || !query.trim()) return { items: [] };

  try {
    const encoded = encodeURIComponent(query.trim());
    const url = `https://gutendex.com/books/?search=${encoded}`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: {
        "User-Agent": "READ-Plus-Book-Search/1.0",
      },
    });

    if (!res.ok) {
      return { items: [], error: `Gutendex API HTTP ${res.status}` };
    }

    const data: any = await res.json();
    const rawResults: any[] = data.results || [];

    const items: UnifiedCatalogItem[] = rawResults.slice(0, maxResults).map((b) => {
      const authorList = (b.authors || []).map((a: any) => {
        const parts = (a.name || "").split(", ");
        return parts.length === 2 ? `${parts[1]} ${parts[0]}` : a.name || "Khuyết danh";
      });

      const fullTextUrl =
        b.formats["text/html"] ||
        b.formats["text/plain; charset=utf-8"] ||
        b.formats["application/epub+zip"] ||
        `https://www.gutenberg.org/ebooks/${b.id}`;

      const coverUrl = b.formats["image/jpeg"] || undefined;
      const primaryLang = (b.languages && b.languages[0]) || "en";

      return {
        id: `gutendex-${b.id}`,
        title: b.title,
        authors: authorList.length > 0 ? authorList : ["Khuyết danh"],
        language: primaryLang,
        alternateTitles: [],
        publisher: "Project Gutenberg",
        publishedYear: b.copyright === false ? "Public Domain" : undefined,
        description: `Tác phẩm nguyên tác từ Project Gutenberg (eBook #${b.id}). Tổng lượt tải: ${(b.download_count || 0).toLocaleString("vi-VN")}. Thể loại: ${(b.subjects || []).slice(0, 3).join(", ")}.`,
        coverUrl,
        provider: "gutendex",
        providerId: String(b.id),
        sourceUrl: fullTextUrl,
        accessLevel: "full_text", // Toàn văn công cộng hợp pháp từ Project Gutenberg
        rightsStatus: "public_domain",
        rightsEvidenceUrl: `https://www.gutenberg.org/ebooks/${b.id}`,
        verifiedAt: new Date().toISOString(),
        downloadCount: b.download_count,
      };
    });

    return { items };
  } catch (err: any) {
    console.warn("Gutendex provider error:", err?.message || err);
    return { items: [], error: err?.message || "Lỗi kết nối Gutendex (Project Gutenberg)" };
  }
}
