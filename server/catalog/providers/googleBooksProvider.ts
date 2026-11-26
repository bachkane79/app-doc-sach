import { UnifiedCatalogItem } from "../types";

export async function searchGoogleBooks(query: string, maxResults = 8): Promise<{ items: UnifiedCatalogItem[]; error?: string }> {
  if (!query || !query.trim()) return { items: [] };

  try {
    const encoded = encodeURIComponent(query.trim());
    const apiKey = process.env.GOOGLE_BOOKS_API_KEY ? `&key=${process.env.GOOGLE_BOOKS_API_KEY}` : "";
    const url = `https://www.googleapis.com/books/v1/volumes?q=${encoded}&maxResults=${maxResults}${apiKey}`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: {
        "User-Agent": "READ-Plus-Book-Search/1.0",
      },
    });

    if (!res.ok) {
      return { items: [], error: `Google Books API HTTP ${res.status}` };
    }

    const data: any = await res.json();
    const rawItems: any[] = data.items || [];

    const items: UnifiedCatalogItem[] = rawItems.map((item) => {
      const vi = item.volumeInfo || {};
      const ai = item.accessInfo || {};

      // Parse ISBN
      let isbn: string | undefined;
      if (Array.isArray(vi.industryIdentifiers)) {
        const isbn13 = vi.industryIdentifiers.find((i: any) => i.type === "ISBN_13");
        const isbn10 = vi.industryIdentifiers.find((i: any) => i.type === "ISBN_10");
        isbn = isbn13?.identifier || isbn10?.identifier;
      }

      // Determine Access Level honestly
      const isPublicDomain = ai.publicDomain === true || ai.accessViewStatus === "FULL_PUBLIC_DOMAIN";
      const hasEpubDownload = Boolean(ai.epub?.isAvailable && ai.epub?.downloadLink);
      const hasPdfDownload = Boolean(ai.pdf?.isAvailable && ai.pdf?.downloadLink);
      const hasWebReader = Boolean(ai.webReaderLink);
      const isPartialView = ai.viewability === "PARTIAL" || ai.viewability === "SAMPLE";

      let accessLevel: UnifiedCatalogItem["accessLevel"] = "metadata_only";
      if (hasEpubDownload || hasPdfDownload || (isPublicDomain && hasWebReader)) {
        accessLevel = "external_source";
      } else if (isPartialView || vi.previewLink) {
        accessLevel = "preview";
      } else {
        accessLevel = "metadata_only";
      }

      const publishedYear = vi.publishedDate ? vi.publishedDate.split("-")[0] : undefined;
      const coverUrl =
        vi.imageLinks?.thumbnail ||
        vi.imageLinks?.smallThumbnail ||
        undefined;

      return {
        id: `google-books-${item.id}`,
        title: vi.title || query,
        authors: Array.isArray(vi.authors) ? vi.authors : ["Không rõ tác giả"],
        language: vi.language || "vi",
        alternateTitles: vi.subtitle ? [vi.subtitle] : [],
        publisher: vi.publisher,
        publishedYear,
        isbn,
        description: vi.description || `Thông tin chính thức từ Google Books cho tác phẩm "${vi.title}".`,
        coverUrl,
        provider: "google_books",
        providerId: item.id,
        sourceUrl: vi.previewLink || vi.infoLink || ai.webReaderLink,
        accessLevel,
        rightsStatus: isPublicDomain ? "public_domain" : "copyrighted",
        rightsEvidenceUrl: vi.infoLink,
        verifiedAt: new Date().toISOString(),
      };
    });

    return { items };
  } catch (err: any) {
    console.warn("Google Books provider error:", err?.message || err);
    return { items: [], error: err?.message || "Lỗi kết nối Google Books API" };
  }
}
