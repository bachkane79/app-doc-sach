import { UnifiedCatalogItem } from "../types";
import { UNABRIDGED_BOOKS } from "../../../src/data/unabridgedBooks";
import { VIETNAMESE_CLASSICS } from "../../../src/data/vietnameseClassics";
import { loadImportedCatalog } from "../adminStore";
import { normalizeVietnamese, scoreMatch } from "../fuzzyMatcher";

// Curated reference metadata for standard Vietnamese works that might not yet have full-text in public domain
const VERIFIED_VIETNAMESE_WORKS_METADATA: UnifiedCatalogItem[] = [
  {
    id: "work-vo-chong-a-phu",
    title: "Vợ chồng A Phủ",
    authors: ["Tô Hoài"],
    language: "vi",
    alternateTitles: ["Vo chong A Phu", "Truyện Tây Bắc - Vợ chồng A Phủ"],
    publishedYear: 1952,
    publisher: "Hội Văn nghệ Việt Nam (Tập Truyện Tây Bắc)",
    description: "Kiệt tác truyện ngắn trong tập 'Truyện Tây Bắc' của nhà văn Tô Hoài (giải Nhất giải thưởng Hội Văn nghệ Việt Nam 1954-1955), khắc họa sâu sắc số phận đau khổ của Mị và A Phủ dưới ách thống trị tàn bạo của cha con thống lý Pá Tra, cùng sức sống tiềm tàng và khát vọng tự do cháy bỏng của người dân tộc Mông.",
    coverUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
    provider: "local_catalog",
    providerId: "vn-lit-vo-chong-a-phu",
    accessLevel: "metadata_only", // Chưa có bản đọc trong kho (trung thực, không tạo nội dung giả)
    rightsStatus: "copyrighted",
    rightsEvidenceUrl: "https://nxbkimdong.com.vn",
    verifiedAt: "2024-01-01T00:00:00.000Z",
  },
  {
    id: "work-de-men-phieu-luu-ky",
    title: "Dế Mèn phiêu lưu ký",
    authors: ["Tô Hoài"],
    language: "vi",
    alternateTitles: ["De Men phieu luu ky", "Con Dế Mèn"],
    publishedYear: 1941,
    publisher: "Nhà xuất bản Tân Dân (Hà Nội, 1941)",
    description: "Tác phẩm văn học thiếu nhi kinh điển nhất của Việt Nam, kể lại hành trình phiêu lưu khám phá thế giới, tinh thần trượng nghĩa và bài học đường đời đầu tiên thấm thía của Dế Mèn cùng người anh em kết nghĩa Dế Trũi.",
    coverUrl: "https://images.unsplash.com/photo-1532012164546-f432f2e3777a?auto=format&fit=crop&q=80&w=800",
    provider: "local_catalog",
    providerId: "vn-lit-de-men",
    accessLevel: "preview", // Có bản xem trước / trích đoạn hợp pháp
    rightsStatus: "copyrighted",
    rightsEvidenceUrl: "https://nxbkimdong.com.vn",
    verifiedAt: "2024-01-01T00:00:00.000Z",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Chương 1: Bài học đường đời đầu tiên (Trích đoạn hợp pháp)",
        content: `Tôi sống độc lập từ thuở bé. Ấy là tục lệ lâu đời trong họ dế chúng tôi: vả lại, mẹ thường bảo chúng tôi rằng: "Phải như thế để các con biết kiếm ăn một mình cho quen đi". Mới lớn, tôi đã là một chàng dế thanh niên cường tráng. Đôi càng tôi mẫm bóng. Những cái vuốt ở chân, ở khoeo cứ cứng dần và nhọn hoắt... Nhưng sự hung hăng, trêu chị Cốc đã dẫn đến cái chết oan uổng của Dế Choắt tội nghiệp... Bài học đường đời đầu tiên thấm thía giọt nước mắt ân hận suốt đời.`
      }
    ],
    totalPages: 1
  }
];

export async function getLocalCatalogItems(): Promise<UnifiedCatalogItem[]> {
  const result: UnifiedCatalogItem[] = [];
  const seenIds = new Set<string>();

  // 1. From UNABRIDGED_BOOKS (Verified full-text classical books)
  for (const b of UNABRIDGED_BOOKS) {
    if (!seenIds.has(b.id)) {
      seenIds.add(b.id);
      const isFull = Array.isArray(b.pages) && b.pages.length > 0;
      result.push({
        id: b.id,
        title: b.title,
        authors: [b.author],
        language: "vi",
        alternateTitles: [b.title.replace(/\s*\(.*?\)/g, "").trim()],
        publishedYear: b.publishedAt || (b.title.includes("1941") ? 1941 : b.title.includes("1936") ? 1936 : 1900),
        description: b.description,
        coverUrl: b.coverUrl,
        provider: "local_catalog",
        providerId: b.id,
        sourceUrl: b.readUrl || `/api/books/unabridged/${b.id}`,
        accessLevel: isFull ? "full_text" : "metadata_only",
        rightsStatus: b.copyrightStatus === "free_public_domain" ? "public_domain" : "copyrighted",
        rightsEvidenceUrl: b.originalSource || "Wikisource / Văn học Việt Nam",
        verifiedAt: "2024-01-01T00:00:00.000Z",
        totalPages: b.totalPages,
        totalWords: b.totalWords,
        pages: b.pages,
      });
    }
  }

  // 2. From VIETNAMESE_CLASSICS
  for (const b of VIETNAMESE_CLASSICS) {
    if (!seenIds.has(b.id)) {
      seenIds.add(b.id);
      const isFull = Array.isArray(b.pages) && b.pages.length > 0;
      result.push({
        id: b.id,
        title: b.title,
        authors: [b.author],
        language: "vi",
        alternateTitles: [b.title.replace(/\s*\(.*?\)/g, "").trim()],
        publishedYear: b.publishedAt || 1940,
        description: b.description,
        coverUrl: b.coverUrl,
        provider: "local_catalog",
        providerId: b.id,
        sourceUrl: b.readUrl || `/api/books/unabridged/${b.id}`,
        accessLevel: isFull ? "full_text" : "metadata_only",
        rightsStatus: b.copyrightStatus === "free_public_domain" ? "public_domain" : "copyrighted",
        rightsEvidenceUrl: b.verificationSource || b.originalSource,
        verifiedAt: "2024-01-01T00:00:00.000Z",
        totalPages: b.totalPages,
        totalWords: b.totalWords,
        pages: b.pages,
      });
    }
  }

  // 3. From verified reference works (Vợ chồng A Phủ, Dế Mèn phiêu lưu ký)
  for (const w of VERIFIED_VIETNAMESE_WORKS_METADATA) {
    if (!seenIds.has(w.id)) {
      seenIds.add(w.id);
      result.push(w);
    }
  }

  // 4. From Admin imported catalog
  const imported = (await loadImportedCatalog());
  for (const item of imported) {
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id);
      result.push({
        ...item,
        provider: "admin_imported",
      });
    }
  }

  return result;
}

export async function searchLocalCatalog(query: string): Promise<{ items: UnifiedCatalogItem[]; exactFound: boolean }> {
  if (!query || !query.trim()) {
    return { items: (await getLocalCatalogItems()).slice(0, 20), exactFound: false };
  }

  const catalog = (await getLocalCatalogItems());
  const scored: { item: UnifiedCatalogItem; score: number }[] = [];

  for (const item of catalog) {
    let maxScore = scoreMatch(query, item.title);

    // Check alternate titles
    if (item.alternateTitles && item.alternateTitles.length > 0) {
      for (const alt of item.alternateTitles) {
        const altScore = scoreMatch(query, alt);
        if (altScore > maxScore) maxScore = altScore;
      }
    }

    // Check authors
    for (const a of item.authors) {
      const aScore = scoreMatch(query, a);
      if (aScore > 75) {
        maxScore = Math.max(maxScore, aScore - 5);
      }
    }

    // Priority for celebrated works (Chí Phèo, Số Đỏ, Truyện Kiều, Tắt Đèn, Vợ chồng A Phủ)
    const qNorm = normalizeVietnamese(query);
    if (
      (qNorm.includes("chi pheo") && item.id.includes("chi-pheo")) ||
      (qNorm.includes("so do") && item.id.includes("so-do")) ||
      (qNorm.includes("truyen kieu") && item.id.includes("truyen-kieu")) ||
      (qNorm.includes("tat den") && item.id.includes("tat-den")) ||
      (qNorm.includes("vo chong a phu") && item.id.includes("vo-chong-a-phu")) ||
      (qNorm.includes("de men") && item.id.includes("de-men"))
    ) {
      maxScore = Math.max(maxScore, 95);
    }

    if (maxScore > 0) {
      scored.push({ item, score: maxScore });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const items = scored.map((s) => s.item);
  const exactFound = scored.length > 0 && scored[0].score >= 90;

  return { items, exactFound };
}
