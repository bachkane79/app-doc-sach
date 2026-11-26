import { GoogleGenAI } from "@google/genai";
import { UnifiedCatalogItem } from "./types";
import { unifiedBookSearch } from "./catalogService";
import { searchGoogleBooks } from "./providers/googleBooksProvider";
import { searchGutendex } from "./providers/gutendexProvider";

function getSafeGeminiClient(): GoogleGenAI | null {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return null;
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  } catch {
    return null;
  }
}

/**
 * Endpoint helper 1: Xác minh thông tin chính xác của cuốn sách
 * Trả về đúng định dạng JSON:
 * {
 *   "book_title": string,
 *   "author": string,
 *   "publish_year": string | number,
 *   "isbn_13": string,
 *   "search_query_for_files": string
 * }
 */
export async function verifyBookMetadata(bookTitle: string): Promise<{
  book_title: string;
  author: string;
  publish_year: string | number;
  isbn_13: string;
  search_query_for_files: string;
}> {
  const cleanTitle = (bookTitle || "").trim();

  // 1. First look up Google Books
  const gb = await searchGoogleBooks(cleanTitle, 3);
  if (gb.items.length > 0) {
    const top = gb.items[0];
    const author = top.authors.join(", ");
    const publishYear = top.publishedYear || "Không rõ";
    const isbn13 = top.isbn || "";
    const fileQuery = `"${top.title}" "${author}" filetype:epub OR filetype:pdf`;

    return {
      book_title: top.title,
      author,
      publish_year: publishYear,
      isbn_13: isbn13,
      search_query_for_files: fileQuery,
    };
  }

  // 2. Lookup local / Gutenberg
  const searchRes = await unifiedBookSearch(cleanTitle);
  if (searchRes.results.length > 0) {
    const top = searchRes.results[0];
    const author = top.authors.join(", ");
    return {
      book_title: top.title,
      author,
      publish_year: top.publishedYear || "Không rõ",
      isbn_13: top.isbn || "",
      search_query_for_files: `"${top.title}" "${author}" filetype:epub`,
    };
  }

  return {
    book_title: cleanTitle,
    author: "Không rõ",
    publish_year: "Không rõ",
    isbn_13: "",
    search_query_for_files: `"${cleanTitle}" filetype:epub OR filetype:pdf`,
  };
}

/**
 * Endpoint helper 2: Tìm link trực tiếp dẫn đến file (.pdf hoặc .epub) công khai
 * Trả về đúng định dạng JSON:
 * {
 *   "status": "success" | "not_found",
 *   "book_title": string,
 *   "author": string,
 *   "file_type": "pdf" | "epub",
 *   "download_url": string
 * }
 */
export async function findDirectBookFileLink(bookTitle: string): Promise<{
  status: "success" | "not_found";
  book_title: string;
  author: string;
  file_type?: "pdf" | "epub";
  download_url?: string;
}> {
  const cleanTitle = (bookTitle || "").trim();

  // Check Gutendex for real public domain epub
  const guten = await searchGutendex(cleanTitle, 3);
  for (const item of guten.items) {
    if (item.sourceUrl && (item.sourceUrl.includes(".epub") || item.sourceUrl.includes("gutenberg.org"))) {
      const epubUrl = item.sourceUrl.endsWith(".epub")
        ? item.sourceUrl
        : `https://www.gutenberg.org/ebooks/${item.providerId}.epub3.images`;
      return {
        status: "success",
        book_title: item.title,
        author: item.authors.join(", "),
        file_type: "epub",
        download_url: epubUrl,
      };
    }
  }

  // Check Google Books public domain downloads
  const gb = await searchGoogleBooks(cleanTitle, 3);
  for (const item of gb.items) {
    if (item.sourceUrl && item.rightsStatus === "public_domain") {
      return {
        status: "success",
        book_title: item.title,
        author: item.authors.join(", "),
        file_type: "pdf",
        download_url: item.sourceUrl,
      };
    }
  }

  return {
    status: "not_found",
    book_title: cleanTitle,
    author: "Không rõ",
  };
}

/**
 * Bộ quy tắc phát hiện nhanh các tài liệu KHÔNG PHẢI SÁCH (Đề thi, bài tập, slide, hóa đơn...)
 */
export function detectNonBookContent(fileName: string, sampleText: string): {
  isNonBook: boolean;
  category?: string;
  reason?: string;
} {
  const norm = (str: string) =>
    (str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d");

  const fNorm = norm(fileName);
  const tNorm = norm(sampleText).slice(0, 5000);

  // 1. Đề thi, đề kiểm tra, phiếu bài tập, câu hỏi trắc nghiệm, đáp án
  const examKeywords = [
    "de thi",
    "de kiem tra",
    "kiem tra 15 phut",
    "kiem tra 1 tiet",
    "kiem tra hoc ky",
    "kiem tra hoc ki",
    "kiem tra giua ky",
    "kiem tra cuoi ky",
    "de thi hoc ky",
    "de thi hoc ki",
    "de thi thu",
    "de thi tuyen sinh",
    "de thi tot nghiep",
    "de thi hsg",
    "hoc sinh gioi",
    "phieu bai tap",
    "bai tap ve nha",
    "cau hoi trac nghiem",
    "dap an chi tiet",
    "bang dap an",
    "phieu tra loi",
    "so bao danh",
    "ma de",
    "ma de thi",
    "ho va ten thi sinh",
    "giam thi",
    "thoi gian lam bai",
    "mon tin hoc",
    "mon toan",
    "mon vat ly",
    "mon hoa hoc",
    "mon ngu van",
    "mon sinh hoc",
    "mon lich su",
    "mon dia ly",
    "mon tieng anh",
    "phan i: trac nghiem",
    "phan ii: tu luan",
    "cau 1:",
    "cau 2:",
    "cau 3:",
    "cau 4:",
    "cau 5:",
  ];

  const hasEducationalHeader =
    (tNorm.includes("so giao duc") ||
      tNorm.includes("phong giao duc") ||
      tNorm.includes("truong thpt") ||
      tNorm.includes("truong thcs") ||
      tNorm.includes("truong tieu hoc")) &&
    (tNorm.includes("de thi") ||
      tNorm.includes("kiem tra") ||
      tNorm.includes("mon:") ||
      tNorm.includes("lop:"));

  for (const kw of examKeywords) {
    if (fNorm.includes(kw) || tNorm.includes(kw) || hasEducationalHeader) {
      const isPublishedCollection = fNorm.includes("tuyen tap") && fNorm.includes("nha xuat ban");
      if (!isPublishedCollection) {
        return {
          isNonBook: true,
          category: "Đề thi / Bài tập / Trắc nghiệm",
          reason:
            "Tệp bị từ chối vì đây là đề thi, đề kiểm tra hoặc phiếu câu hỏi bài tập, không phải tác phẩm sách hoặc xuất bản phẩm văn học/học thuật chính thức.",
        };
      }
    }
  }

  // 2. Slide bài giảng, giáo án, tóm tắt bài học, ghi chép cá nhân
  const slideKeywords = [
    "slide",
    "powerpoint",
    "bai giang dien tu",
    "giao an",
    "giao an dien tu",
    "de cuong on tap",
    "ghi chep",
    "vo ghi",
    "thoi khoa bieu",
    "lich hoc",
    "ke hoach bai day",
    "giao trinh noi bo",
  ];
  for (const kw of slideKeywords) {
    if (fNorm.includes(kw) || (tNorm.includes(kw) && tNorm.includes("tiet:"))) {
      return {
        isNonBook: true,
        category: "Slide / Giáo án / Ghi chú cá nhân",
        reason:
          "Tệp bị từ chối vì đây là slide bài giảng, giáo án hoặc ghi chép nội bộ, không phải ấn phẩm sách.",
      };
    }
  }

  // 3. Văn bản hành chính, hóa đơn, chứng từ tài chính, hợp đồng
  const adminDocKeywords = [
    "hoa don",
    "bien lai",
    "hop dong kinh te",
    "hop dong lao dong",
    "bao cao tai chinh",
    "bang luong",
    "chung tu",
    "to trinh",
    "quyet dinh so",
    "cong hoa xa hoi chu nghia viet nam",
    "doc lap - tu do - hanh phuc",
    "uy ban nhan dan",
    "thue gia tri gia tang",
    "so thue",
  ];
  for (const kw of adminDocKeywords) {
    if (fNorm.includes(kw) || tNorm.includes(kw)) {
      return {
        isNonBook: true,
        category: "Văn bản hành chính / Tài chính",
        reason:
          "Tệp bị từ chối vì đây là văn bản hành chính, hóa đơn hoặc tài liệu tài chính, không thuộc danh mục sách đọc.",
      };
    }
  }

  // 4. Mã nguồn lập trình / Tệp cấu hình kỹ thuật
  const codeKeywords = [
    "package.json",
    "dockerfile",
    "tsconfig.json",
    "import react from",
    "export default function",
    "public class",
    "def main():",
    "select * from",
    "<?php",
    "<!doctype html>",
  ];
  for (const kw of codeKeywords) {
    if (fNorm.includes(kw) || tNorm.includes(kw)) {
      return {
        isNonBook: true,
        category: "Mã nguồn / Cấu hình kỹ thuật",
        reason:
          "Tệp bị từ chối vì đây là mã nguồn lập trình hoặc tệp cấu hình kỹ thuật, không phải sách.",
      };
    }
  }

  // 5. Hướng dẫn thiết bị (manual)
  const manualKeywords = [
    "huong dan su dung",
    "user manual",
    "quick start guide",
    "huong dan cai dat",
    "so bao hanh",
  ];
  for (const kw of manualKeywords) {
    if (fNorm.includes(kw) || tNorm.includes(kw)) {
      return {
        isNonBook: true,
        category: "Hướng dẫn sử dụng thiết bị",
        reason:
          "Tệp bị từ chối vì đây là tài liệu hướng dẫn thiết bị/phần mềm, không phải sách văn học hay sách chuyên khảo.",
      };
    }
  }

  return { isNonBook: false };
}

/**
 * Endpoint helper 3: Kiểm định và tra cứu sách qua Internet bằng Google Search Grounding
 */
export async function verifyBookWithInternetSearch(sampleText: string, fileName: string): Promise<{
  isBook: boolean;
  confidence: number;
  detectedTitle?: string;
  detectedAuthor?: string;
  searchVerificationResult: string;
  reason: string;
}> {
  // BƯỚC 1: Kiểm định Heuristic trực tiếp (Không thể bị qua mặt bởi quota hay AI hallucination)
  const heuristic = detectNonBookContent(fileName, sampleText);
  if (heuristic.isNonBook) {
    return {
      isBook: false,
      confidence: 99,
      detectedTitle: "",
      detectedAuthor: "",
      searchVerificationResult: `Từ chối trực tiếp: ${heuristic.category}`,
      reason: heuristic.reason || "Từ chối vì tệp không phải sách.",
    };
  }

  try {
    const prompt = `
Bạn là một chuyên gia kiểm định thư viện và biên tập sách cực kỳ khắt khe cho nền tảng đọc sách "READ+".
Nhiệm vụ của bạn là xác định xem nội dung trích xuất từ file tải lên (Tên file: "${fileName}") có phải là MỘT QUYỂN SÁCH, TIỂU THUYẾT, SÁCH CHUYÊN KHẢO hoặc TÁC PHẨM XUẤT BẢN chính thức hay không.

HÃY ÁP DỤNG CÁC QUY TẮC PHÂN LOẠI SAU:
1. SÁCH HỢP LỆ (isBook: true): Phải là một tác phẩm hoàn chỉnh có tên sách, tác giả rõ ràng, đã hoặc có đủ tiêu chuẩn xuất bản thành sách (sách văn học, kỹ năng, kinh tế, giáo khoa nguyên bản, nghiên cứu).
2. CỰC KỲ LƯU Ý - CÁC TRƯỜNG HỢP SAU PHẢI BỊ TỪ CHỐI TỨC THÌ (isBook: false):
   - Đề thi, đề kiểm tra, phiếu bài tập, câu hỏi trắc nghiệm, đáp án (Ví dụ: "Đề thi môn Tin học", "Kiểm tra 15 phút", "Đề ôn tập"...).
   - Slide bài giảng, ghi chép cá nhân (notes), tài liệu tóm tắt ngắn của giáo viên/học sinh.
   - Văn bản hành chính, hóa đơn, hợp đồng, tài liệu nội bộ công ty.
   - Bài báo khoa học rời rạc, tài liệu hướng dẫn sử dụng thiết bị (manual) không phải dạng sách.

Hãy dùng Google Search để tra cứu tiêu đề. Nếu đây chỉ là một đề thi, tài liệu học tập nội bộ hoặc không tìm thấy là sách xuất bản trên thị trường, hãy kiên quyết trả về isBook: false.

Đoạn văn bản trích xuất từ file:
"""
${sampleText.slice(0, 3000)}
"""

Yêu cầu trả về kết quả thuần dạng JSON (không kèm markdown rườm rà) với cấu trúc sau:
{
  "isBook": true hoặc false,
  "confidence": từ 0 đến 100,
  "detectedTitle": "Tên sách thực tế trên mạng (hoặc chuỗi rỗng nếu là đề thi/tài liệu khác)",
  "detectedAuthor": "Tác giả thực tế (hoặc chuỗi rỗng)",
  "searchVerificationResult": "Kết quả tra cứu trên internet",
  "reason": "Giải thích rõ lý do (ví dụ: Từ chối vì đây là đề thi môn tin học, không phải sách xuất bản)."
}
    `.trim();

    // Khởi tạo Gemini an toàn bên trong hàm xử lý
    const ai = getSafeGeminiClient();
    if (!ai) {
      const hasEnoughText = sampleText.length > 500;
      return {
        isBook: hasEnoughText,
        confidence: 70,
        searchVerificationResult: "Kiểm định cục bộ (Chưa cấu hình GEMINI_API_KEY)",
        reason: hasEnoughText
          ? "Hệ thống đã tự động duyệt dựa trên mật độ và cấu trúc văn bản xuất bản phẩm."
          : "Từ chối do tài liệu quá ít chữ hoặc không đủ cấu trúc sách.",
      };
    }

    let response;
    try {
      response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }], // Kích hoạt tính năng tra cứu Internet thông minh
        },
      });
    } catch (modelErr: any) {
      console.warn("Thử fallback sang gemini-3.1-flash-lite cho verifyBookWithInternetSearch:", modelErr?.message);
      response = await ai.models.generateContent({
        model: "gemini-3.1-flash-lite",
        contents: prompt,
      });
    }

    const textResult = response.text || "{}";
    const cleanedJson = textResult.replace(/```json/gi, "").replace(/```/g, "").trim();
    const jsonMatch = cleanedJson.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleanedJson);

    return {
      isBook: Boolean(parsed.isBook),
      confidence: Number(parsed.confidence || 50),
      detectedTitle: parsed.detectedTitle || "",
      detectedAuthor: parsed.detectedAuthor || "",
      searchVerificationResult: parsed.searchVerificationResult || "Đã tra cứu internet",
      reason: parsed.reason || "Hoàn tất kiểm duyệt thông minh.",
    };
  } catch (err: any) {
    // Kiểm tra nếu lỗi là 429 Quota Exceeded / Resource Exhausted
    const isQuotaError = 
      err?.status === 429 || 
      err?.message?.includes('RESOURCE_EXHAUSTED') || 
      err?.message?.includes('quota') ||
      err?.code === 429;

    if (isQuotaError) {
      console.warn("⚠️ Google AI Studio Free Tier Quota Exceeded (429). Kích hoạt cơ chế fallback dự phòng cục bộ.");
      // Tái kiểm tra kỹ qua heuristic để KHÔNG BAO GIỜ duyệt đề thi, slide, hóa đơn
      const hCheck = detectNonBookContent(fileName, sampleText);
      if (hCheck.isNonBook) {
        return {
          isBook: false,
          confidence: 99,
          searchVerificationResult: "Từ chối trực tiếp: Không phải sách xuất bản",
          reason: hCheck.reason || "Từ chối do tệp là đề thi hoặc tài liệu không phải sách.",
        };
      }

      const hasEnoughText = sampleText.length > 500;
      return {
        isBook: hasEnoughText,
        confidence: 65,
        searchVerificationResult: "Bỏ qua tra cứu mạng do đạt giới hạn quota API (429)",
        reason: hasEnoughText 
          ? "Hệ thống đã tự động duyệt dựa trên mật độ văn bản xuất bản phẩm (Tài khoản AI đang đạt giới hạn hạn mức miễn phí)."
          : "Từ chối do tài liệu quá ít chữ hoặc không đủ cấu trúc sách.",
      };
    }

    console.error("Lỗi khi gọi Gemini kiểm duyệt qua Internet:", err);
    const hCheck = detectNonBookContent(fileName, sampleText);
    if (hCheck.isNonBook) {
      return {
        isBook: false,
        confidence: 99,
        searchVerificationResult: "Từ chối trực tiếp: Không phải sách xuất bản",
        reason: hCheck.reason || "Từ chối do tệp là đề thi hoặc tài liệu không phải sách.",
      };
    }

    return {
      isBook: false,
      confidence: 30,
      searchVerificationResult: "Lỗi kết nối tra cứu internet",
      reason: "Không thể xác minh nguồn gốc xuất bản phẩm qua Internet: " + (err?.message || "Lỗi kết nối"),
    };
  }
}
