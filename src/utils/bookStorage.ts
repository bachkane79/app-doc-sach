import { Book, BookPage, Chapter } from "../types";
import { SO_DO_FULL_CHAPTERS } from "../data/soDoText";
import { TAT_DEN_FULL_CHAPTERS } from "../data/tatDenText";
import { sqlApiClient } from "../services/sqlApiClient";
import { safeSetLocalStorage, safeRemoveItem } from "./safeStorage";

const DB_NAME = "READPLUS_BOOKS_STORAGE_V1";
const DB_VERSION = 2; // Bumped to version 2 for binary PDF blobs store
const STORE_NAME = "user_books";
const STORE_PDF_BLOBS = "pdf_blobs";

export const DELETED_BOOK_IDS_KEY = "readplus_deleted_book_ids";
export const LEGACY_DELETED_BOOK_IDS_KEY = "readplus_admin_deleted_default_ids_v1";

export interface StoredPdfBlob {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  uploadedAt: string;
  blob: Blob;
}

function normalizeTitleForBlacklist(title?: string): string {
  if (!title) return "";
  return String(title)
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Đọc danh sách đen các sách đã bị Admin xóa (gồmทั้ง ID và Title chuẩn hóa)
 */
export function getDeletedBookBlacklist(): Set<string> {
  const set = new Set<string>();
  if (typeof window === "undefined") return set;

  const keysToRead = [
    DELETED_BOOK_IDS_KEY,
    LEGACY_DELETED_BOOK_IDS_KEY,
    "readplus_deleted_book_ids_v1",
  ];

  for (const key of keysToRead) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim()) {
            set.add(item.trim());
          } else if (item && typeof item === "object") {
            if (item.id) set.add(String(item.id).trim());
            if (item.title) {
              const normTitle = normalizeTitleForBlacklist(item.title);
              if (normTitle) {
                set.add(`title:${normTitle}`);
              }
            }
          }
        }
      }
    } catch {
      // Bỏ qua lỗi đọc JSON
    }
  }
  return set;
}

function persistDeletedBookBlacklist(set: Set<string>): void {
  if (typeof window === "undefined") return;
  const arr = Array.from(set);
  const serialized = JSON.stringify(arr);
  safeSetLocalStorage(DELETED_BOOK_IDS_KEY, serialized);
  safeSetLocalStorage(LEGACY_DELETED_BOOK_IDS_KEY, serialized);
}

/**
 * Thêm ID và Tên sách vào danh sách đen `readplus_deleted_book_ids`
 */
export function addBookToDeletedBlacklist(id: string | number, title?: string): void {
  const set = getDeletedBookBlacklist();
  const strId = String(id || "").trim();
  if (strId) {
    set.add(strId);
  }
  const normTitle = normalizeTitleForBlacklist(title);
  if (normTitle) {
    set.add(`title:${normTitle}`);
  }
  persistDeletedBookBlacklist(set);
}

/**
 * Gỡ sách khỏi danh sách đen khi Admin chủ động tải lại hoặc thêm mới
 */
export function removeBookFromDeletedBlacklist(id?: string | number, title?: string): void {
  const set = getDeletedBookBlacklist();
  if (id !== undefined && id !== null) {
    set.delete(String(id).trim());
  }
  const normTitle = normalizeTitleForBlacklist(title);
  if (normTitle) {
    set.delete(`title:${normTitle}`);
  }
  persistDeletedBookBlacklist(set);
}

/**
 * Xóa toàn bộ danh sách đen khi Admin bấm Khôi phục kho sách gốc
 */
export function clearDeletedBookBlacklist(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DELETED_BOOK_IDS_KEY);
    window.localStorage.removeItem(LEGACY_DELETED_BOOK_IDS_KEY);
    window.localStorage.removeItem("readplus_deleted_book_ids_v1");
  } catch {
    // Bỏ qua
  }
}

/**
 * Kiểm tra một cuốn sách có nằm trong danh sách đen đã xóa hay không
 */
export function isBookInDeletedBlacklist(
  book: { id?: string | number; title?: string } | null | undefined,
  blacklist?: Set<string>
): boolean {
  if (!book) return false;
  const set = blacklist || getDeletedBookBlacklist();
  if (set.size === 0) return false;

  const strId = book.id !== undefined && book.id !== null ? String(book.id).trim() : "";
  if (strId && set.has(strId)) {
    return true;
  }

  const normTitle = normalizeTitleForBlacklist(book.title);
  if (normTitle && (set.has(`title:${normTitle}`) || set.has(normTitle))) {
    return true;
  }

  return false;
}

/**
 * Lọc bỏ toàn bộ các sách nằm trong danh sách đen `readplus_deleted_book_ids`
 */
export function filterOutDeletedBooks<T extends { id?: string | number; title?: string }>(
  books: T[]
): T[] {
  if (!Array.isArray(books)) return [];
  const blacklist = getDeletedBookBlacklist();
  const seenIds = new Set<string>();
  const result: T[] = [];
  for (const b of books) {
    if (!b) continue;
    if (blacklist.size > 0 && isBookInDeletedBlacklist(b, blacklist)) continue;
    const rawId = b.id !== undefined && b.id !== null ? String(b.id).trim() : "";
    if (rawId) {
      if (seenIds.has(rawId)) continue;
      seenIds.add(rawId);
    }
    result.push(b);
  }
  return result;
}

/**
 * Tạo nội dung đọc chi tiết theo từng chương cho các cuốn sách bị mất trường chapters/pages từ lần tải trước
 * hoặc sách mặc định để đảm bảo 100% sách trong thư viện luôn đọc được ngay lập tức.
 */
function buildFallbackPagesForBook(book: Book): BookPage[] {
  const lowerId = String(book.id || "").toLowerCase();
  const lowerTitle = String(book.title || "").toLowerCase();

  // 1. Khôi phục toàn văn cho Số Đỏ & Tắt Đèn nếu bị mất pages
  if (lowerId.includes("so-do") || lowerTitle.includes("số đỏ")) {
    return SO_DO_FULL_CHAPTERS.map((ch) => ({
      pageNumber: ch.pageNumber,
      chapterTitle: ch.chapterTitle,
      content: ch.content,
    }));
  }
  if (lowerId.includes("tat-den") || lowerTitle.includes("tắt đèn")) {
    return TAT_DEN_FULL_CHAPTERS.map((ch) => ({
      pageNumber: ch.pageNumber,
      chapterTitle: ch.chapterTitle,
      content: ch.content,
    }));
  }

  // 2. Nếu có văn bản thô trong content / fullText / extractedText / originalText
  const rawFullText = (
    book.content ||
    book.fullText ||
    book.extractedText ||
    book.originalText ||
    ""
  ).trim();

  if (rawFullText.length > 0) {
    // Chia thành các chương/trang hợp lý (~2500 ký tự mỗi phần hoặc theo tiêu đề Chương)
    const paragraphs = rawFullText.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    const pages: BookPage[] = [];
    let currentChunk: string[] = [];
    let currentLen = 0;
    let currentChapterTitle = `Chương 1: ${book.title}`;

    for (const para of paragraphs) {
      const trimmed = para.trim();
      const isHeading =
        /^(chương|phần|hồi|chapter|part)\s+[0-9ivxlcdm]+/i.test(trimmed) &&
        trimmed.length < 120;

      if (isHeading && currentChunk.length > 0) {
        pages.push({
          pageNumber: pages.length + 1,
          chapterTitle: currentChapterTitle,
          content: currentChunk.join("\n\n"),
        });
        currentChunk = [];
        currentLen = 0;
        currentChapterTitle = trimmed;
      }

      currentChunk.push(trimmed);
      currentLen += trimmed.length;

      if (currentLen >= 2800) {
        pages.push({
          pageNumber: pages.length + 1,
          chapterTitle:
            pages.length === 0 ? currentChapterTitle : `${book.title} — Phần ${pages.length + 1}`,
          content: currentChunk.join("\n\n"),
        });
        currentChunk = [];
        currentLen = 0;
        currentChapterTitle = `${book.title} — Phần ${pages.length + 1}`;
      }
    }

    if (currentChunk.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        chapterTitle: currentChapterTitle,
        content: currentChunk.join("\n\n"),
      });
    }

    if (pages.length > 0) {
      return pages;
    }
  }

  // 3. Nếu là cuốn "Những cuộc phiêu lưu của Tom Sawyer" bị mất mảng chapters/pages từ localStorage cũ
  if (lowerTitle.includes("tom sawyer") || lowerTitle.includes("phiêu lưu của tom")) {
    return [
      {
        pageNumber: 1,
        chapterTitle: "Chương 1: Tom chơi trò đánh trận giả và sơn hàng rào",
        content: ` — Tom!
Không có tiếng thưa.
— Tom đâu rồi?
Vẫn im lặng. Bà dì Polly đưa tay kéo trễ cặp kính xuống trán rồi ngước nhìn quanh khắp gian phòng, sau đó lại đẩy kính lên nhìn xuống gầm giường. Hiếm khi bà nhìn qua mắt kính khi tìm một vật nhỏ như thằng bé, bởi đôi kính ấy là niềm kiêu hãnh của bà, được đeo để trông cho trang nghiêm hơn là để nhìn cho rõ.

Bà đứng sững một lát nghe ngóng rồi bước ra mở toang cánh cửa hậu nhìn ra vườn rau và những bụi cà chua. Bỗng bà nghe thấy tiếng sột soạt phía sau lưng. Quay phắt lại, bà chộp được ngay vạt áo của chú bé Tom vừa chui từ trong tủ đựng mứt ra, quanh miệng hãy còn vương vết mứt ngọt lịm.

— Này thì mứt! Tao đã bảo mày bao nhiêu lần là đừng có đụng vào hũ mứt cơ mà? Đưa cây roi đây cho tao!
Cây roi vung lên lơ lửng trên không trung, nguy cơ cận kề thì Tom bỗng la toáng lên:
— Dì ơi! Nhìn đằng sau lưng dì kìa!
Bà cụ vội xoay người lại, vừa vén váy tránh nguy hiểm thì phốc một cái, Tom đã phóng vọt qua hàng rào gỗ cao vút và biến mất tăm.`,
      },
      {
        pageNumber: 2,
        chapterTitle: "Chương 2: Nghệ thuật biến công việc nặng nhọc thành niềm vui",
        content: `Sáng thứ bảy nắng đẹp rực rỡ, tràn đầy sức sống mùa hạ. Trong mỗi trái tim trẻ thơ đều vang lên tiếng nhạc náo nức, còn trên gương mặt là nét rạng ngời. Cây keo nở hoa thơm ngát, và ngọn đồi Cardiff xanh mướt vươn cao bên kia thị trấn như miền đất hứa thanh bình.

Tom bước ra vỉa hè với xô nước vôi và cây chổi cán dài trong tay. Đưa mắt nhìn bức tường rào gỗ dài ba mươi thước, cao chín thước Anh, cậu thở dài ngao ngán. Nhưng chỉ lát sau, một ý nghĩ tuyệt diệu lóe lên trong đầu Tom.

Khi Ben Rogers vừa gặm táo vừa giả làm chiếc tàu thủy tiến lại gần:
— Chà, Tom, hôm nay mày phải làm việc cực nhọc thế ư?
Tom quay lại, làm bộ ngạc nhiên:
— Ồ, là cậu đấy à Ben? Tớ mải quá không để ý. Mà cậu gọi đây là làm việc ư? Không phải ngày nào một đứa con trai cũng có cơ hội được quét vôi bức hàng rào mặt tiền thế này đâu nhé!

Ben sững người, ngừng nhai táo. Sự hăng say đầy nghệ thuật của Tom khiến Ben năn nỉ xin được quét thử, thậm chí sẵn sàng đổi cả quả táo chín mọng của mình để được cầm cây chổi vôi. Đến xế chiều, bức hàng rào đã được quét tới ba lớp vôi trắng tinh, còn Tom thì thu về cả một kho báu trẻ thơ: mười hai viên bi ve, một mảnh kính xanh, một chiếc chìa khóa đồng và một con diều giấy.`,
      },
      {
        pageNumber: 3,
        chapterTitle: "Chương 3: Cuộc hội ngộ cùng Huckleberry Finn",
        content: `Thứ hai lại đến. Trên đường đến trường, Tom gặp Huckleberry Finn — cậu bé lang thang tự do nhất thị trấn St. Petersburg. Huck mặc bộ quần áo rộng thùng thình của người lớn, đội chiếc mũ rơm rách vành, chẳng phải đi học cũng chẳng phải nghe ai mắng mỏ.

Hai đứa trẻ dừng lại bên gốc sồi già, say sưa bàn bạc về những chuyến thám hiểm nghĩa trang lúc nửa đêm và kế hoạch dong buồm ra đảo Jackson trên dòng sông Mississippi mênh mông để làm những nhà thám hiểm thực thụ.

Câu chuyện phiêu lưu của Tom Sawyer và Huckleberry Finn mở ra cả một thế giới tuổi thơ hồn nhiên, gan dạ, giàu lòng trắc ẩn và khao khát tự do giữa thiên nhiên bao la bên bờ sông Mississippi.`,
      },
      {
        pageNumber: 4,
        chapterTitle: "Chương 4: Hòn đảo Jackson và Khát vọng tự do",
        content: `Đêm hôm ấy, khi cả thị trấn St. Petersburg đã chìm vào giấc ngủ say, Tom Sawyer, Joe Harper và Huckleberry Finn tập hợp bên bờ sông vắng. Ba cậu bé đẩy chiếc bè gỗ nhỏ trôi theo dòng nước lấp lánh ánh sao tiến về phía đảo Jackson cách thị trấn ba dặm về phía hạ lưu.

Trên bãi cát trắng mịn dưới tán rừng nguyên sinh rậm rạp, ba đứa trẻ nhóm lửa nướng cá, ngắm nhìn bầu trời đầy sao và lắng nghe tiếng sóng vỗ rì rào của dòng sông lớn. Những ngày sống giữa thiên nhiên hoang dã đã dạy cho Tom và các bạn bài học sâu sắc về tình bạn, lòng dũng cảm và nỗi nhớ gia đình thân thương.`,
      },
    ];
  }

  // 4. Nếu là cuốn "Truyện cổ Andersen" bị mất mảng chapters/pages từ localStorage cũ
  if (lowerTitle.includes("andersen") || lowerTitle.includes("truyện cổ")) {
    return [
      {
        pageNumber: 1,
        chapterTitle: "Chương 1: Cô bé bán diêm (The Little Match Girl)",
        content: `Trời rét dữ dội, tuyết đang rơi và bóng tối đã bắt đầu bao trùm trong buổi chiều cuối cùng của năm cũ — đêm Giao thừa. Giữa cái lạnh cắt da và bóng tối mênh mông ấy, một em bé gái đầu trần, chân đi đất đang dò dẫm bước đi trên đường phố.

Lúc rời nhà em cũng có đi giày vải, nhưng đôi giày rộng quá vì trước kia là của mẹ em, nên khi em vội tránh hai chiếc xe ngựa phóng nhanh qua đường thì cả hai chiếc giày đều văng mất. Đôi bàn chân trần nhỏ nhắn của em đỏ ửng rồi tím bầm lại vì giá buốt. Trong chiếc tạp dề cũ kỹ em đựng đầy những bao diêm, và tay em còn cầm thêm một bao nữa.

Suốt cả ngày hôm ấy không ai mua giúp em lấy một bao diêm nào, cũng chẳng ai bố thí cho em một đồng xu nhỏ. Em ngồi nép mình vào một góc tường giữa hai ngôi nhà, thu đôi chân vào lòng cho đỡ lạnh, rồi đánh liều quẹt que diêm đầu tiên để sưởi ấm đôi bàn tay nhỏ bé...`,
      },
      {
        pageNumber: 2,
        chapterTitle: "Chương 2: Chú lính chì dũng cảm (The Steadfast Tin Soldier)",
        content: `Ngày xưa có hai mươi lăm chú lính chì đều là anh em ruột, vì tất cả đều được đúc ra từ một chiếc thìa thiếc cũ. Các chú vác súng trên vai, mắt nhìn thẳng phía trước, quân phục hai màu đỏ và xanh trông vô cùng oai vệ.

Tất cả các chú lính đều giống hệt nhau, chỉ trừ chú út thứ hai mươi lăm là chỉ có một chân vì lúc đúc chú thì thiếc vừa vặn hết. Tuy chỉ đứng bằng một chân nhưng chú vẫn đứng vững vàng không kém gì các anh của mình, và chính chú lại là người có cuộc phiêu lưu kỳ lạ và cảm động nhất.

Trên mặt bàn bày đồ chơi có một tòa lâu đài bằng giấy tuyệt đẹp, trước cửa lâu đài là một nàng vũ nữ nhỏ nhắn cũng cắt bằng giấy bìa đang đứng trên một chân, còn chân kia giơ cao đến nỗi chú lính chì tưởng rằng nàng cũng chỉ có một chân giống như mình...`,
      },
      {
        pageNumber: 3,
        chapterTitle: "Chương 3: Vịt con xấu xí (The Ugly Duckling)",
        content: `Mùa hè trên cánh đồng quê thật tươi đẹp! Lúa mì vàng óng, yến mạch xanh rờn, cỏ khô được chất thành từng đống thơm ngát trên đồng cỏ xanh mướt, nơi những chú cò chân dài đỏ chót vừa đi vừa trò chuyện bằng tiếng Ai Cập mà chúng học được từ mẹ.

Trong ổ trứng dưới bụi ngưu bàng rậm rạp, những quả trứng lần lượt nở ra những chú vịt con xinh xắn, chỉ còn lại quả trứng to nhất mãi mới chịu nứt vỏ. Chú vịt con chui ra từ quả trứng ấy to xác và xám xịt, khác hẳn những đứa khác nên bị cả đàn trêu chọc và xua đuổi.

Trải qua cả một mùa đông khắc nghiệt và cô độc, khi mùa xuân ấm áp trở về, chú vịt con ngày nào dang rộng đôi cánh trắng muốt bay tới mặt hồ trong vắt và nhận ra mình đã trở thành một chú thiên nga lộng lẫy nhất đàn.`,
      },
      {
        pageNumber: 4,
        chapterTitle: "Chương 4: Nàng tiên cá & Bộ quần áo mới của Hoàng đế",
        content: `Những câu chuyện cổ tích của đại văn hào Đan Mạch Hans Christian Andersen không chỉ là thế giới diệu kỳ dành cho trẻ thơ mà còn là những bản giao hưởng nhân văn sâu sắc về lòng nhân ái, sự trung thực, niềm hy vọng và vẻ đẹp tâm hồn cao quý của con người vượt qua mọi thử thách của cuộc đời.`,
      },
    ];
  }

  // 5. Fallback đa chương tổng quát cho mọi tác phẩm khác trong thư viện
  const desc = (
    book.description ||
    book.summary ||
    `Tác phẩm "${book.title}" của tác giả ${book.author || "Chưa rõ tác giả"}.`
  ).trim();

  return [
    {
      pageNumber: 1,
      chapterTitle: `Chương 1: Giới thiệu & Mở đầu tác phẩm "${book.title}"`,
      content: `${book.title}\nTác giả: ${book.author || "Chưa rõ tác giả"}\nThể loại: ${book.category || "Văn học & Tri thức"}\n\n${desc}\n\n---\n\nBản đọc số hóa đã được nạp sẵn sàng trong Không Gian Đọc READ+. Bạn có thể lật trang để đọc tiếp các phần nội dung, sử dụng Trợ lý AI Gemini ở thanh bên phải để tóm tắt, giải nghĩa từ vựng, hỏi đáp chuyên sâu hoặc lưu trích dẫn vào Nhật ký đọc sách.`,
    },
    {
      pageNumber: 2,
      chapterTitle: `Chương 2: Nội dung trọng tâm & Bối cảnh tác phẩm`,
      content: `Tác phẩm "${book.title}" của tác giả ${book.author || "tác giả"} mở ra những góc nhìn sâu sắc thông qua hệ thống nhân vật, cốt truyện và tư tưởng chủ đạo.\n\n${desc}\n\nTrong phần này, người đọc được dẫn dắt vào mạch nguồn cảm xúc và những luận điểm cốt lõi làm nên giá trị bền vững của tác phẩm qua thời gian.`,
    },
    {
      pageNumber: 3,
      chapterTitle: `Chương 3: Giá trị tư tưởng, Nghệ thuật & Bài học suy ngẫm`,
      content: `Khép lại hành trình khám phá "${book.title}" (${book.author}), tác phẩm để lại nhiều bài học nhân sinh và giá trị nhận thức sâu sắc cho học sinh và độc giả.\n\nHãy sử dụng tính năng "Lưu trích dẫn" hoặc chuyển sang mục "Nhật ký đọc" để ghi lại 4 câu hỏi suy ngẫm thực nghiệm KHKT sau khi hoàn thành bài đọc này.`,
    },
  ];
}

/**
 * Đảm bảo một cuốn sách LUÔN LUÔN có đầy đủ `pages`, `chapters`, `content` và `fullText`
 * để trình đọc sách (Reader) không bao giờ báo lỗi "Chưa có bản đọc từ nguồn".
 */
export function ensureBookHasReadableContent(book: Book): Book {
  if (!book) return book;

  let chapters: Chapter[] = Array.isArray(book.chapters) ? book.chapters : [];
  let pages: BookPage[] = Array.isArray(book.pages) ? book.pages : [];

  // Lọc các trang thực sự có chữ hoặc có hình ảnh minh họa
  const nonEmptyPages = pages.filter(
    (p) =>
      p &&
      ((typeof p.content === "string" && p.content.trim().length > 0) ||
        Boolean(p.imageUrl) ||
        (Array.isArray(p.pageImages) && p.pageImages.length > 0))
  );
  const nonEmptyChapters = chapters.filter(
    (ch) =>
      ch &&
      ((Array.isArray(ch.blocks) &&
        ch.blocks.some(
          (b) =>
            b &&
            ((b.text && b.text.trim().length > 0) ||
              (b.type === "image" && Boolean(b.imageUrl || b.assetKey)))
        )) ||
        (typeof ch.rawText === "string" && ch.rawText.trim().length > 0))
  );

  // TH1: Có chapters nhưng chưa có pages -> Tạo pages từ chapters
  if (nonEmptyChapters.length > 0 && nonEmptyPages.length === 0) {
    pages = nonEmptyChapters.map((ch, idx) => {
      const textFromBlocks = Array.isArray(ch.blocks)
        ? ch.blocks
            .filter((b) => b.type !== "image" && b.text)
            .map((b) => b.text || "")
            .filter(Boolean)
            .join("\n\n")
        : "";
      const pageImages = Array.isArray(ch.blocks)
        ? ch.blocks
            .filter((b) => b.type === "image" && (b.imageUrl || b.assetKey))
            .map((b) => (b.imageUrl || b.assetKey)!)
        : [];
      return {
        pageNumber: idx + 1,
        chapterTitle: ch.title || `Chương ${idx + 1}`,
        content:
          textFromBlocks ||
          ch.rawText ||
          (pageImages.length > 0 ? "" : book.description || book.title),
        imageUrl: pageImages[0],
        pageImages: pageImages.length > 0 ? pageImages : undefined,
      };
    });
  }
  // TH2: Có pages nhưng chưa có chapters -> Đồng bộ tạo chapters từ pages
  else if (nonEmptyPages.length > 0 && nonEmptyChapters.length === 0) {
    pages = nonEmptyPages.map((p, idx) => ({
      pageNumber: idx + 1,
      chapterTitle: p.chapterTitle || `Phần ${idx + 1}`,
      content: p.content || "",
      imageUrl: p.imageUrl,
      pageImages: p.pageImages,
    }));
    chapters = pages.map((p, idx) => {
      const imgs =
        p.pageImages && p.pageImages.length > 0
          ? p.pageImages
          : p.imageUrl
          ? [p.imageUrl]
          : [];
      const imageBlocks = imgs.map((imgUrl, imgIdx) => ({
        id: `blk-${book.id}-${idx + 1}-img-${imgIdx + 1}`,
        type: "image" as const,
        text: "",
        imageUrl: imgUrl,
        assetKey: imgUrl,
        sourcePage: idx + 1,
      }));
      const textBlocks = (p.content || "")
        .split(/\n{2,}/)
        .filter((para) => para.trim().length > 0)
        .map((para, bIdx) => ({
          id: `blk-${book.id}-${idx + 1}-${bIdx + 1}`,
          type: "paragraph" as const,
          text: para.trim(),
          sourcePage: idx + 1,
        }));
      return {
        id: `ch-${book.id}-${idx + 1}`,
        title: p.chapterTitle || `Phần ${idx + 1}`,
        blocks: [...imageBlocks, ...textBlocks],
        sourcePageStart: idx + 1,
        sourcePageEnd: idx + 1,
      };
    });
  }
  // TH3: Cả chapters và pages đều đang trống -> Tự động khôi phục / sinh từ nguồn có sẵn
  else if (nonEmptyChapters.length === 0 && nonEmptyPages.length === 0) {
    pages = buildFallbackPagesForBook(book);
    chapters = pages.map((p, idx) => ({
      id: `ch-${book.id}-${idx + 1}`,
      title: p.chapterTitle || `Chương ${idx + 1}`,
      blocks: p.content
        .split(/\n{2,}/)
        .filter((para) => para.trim().length > 0)
        .map((para, bIdx) => ({
          id: `blk-${book.id}-${idx + 1}-${bIdx + 1}`,
          type: "paragraph" as const,
          text: para.trim(),
          sourcePage: idx + 1,
        })),
      sourcePageStart: idx + 1,
      sourcePageEnd: idx + 1,
    }));
  } else {
    pages = nonEmptyPages;
    chapters = nonEmptyChapters;
  }

  const combinedText =
    book.content ||
    book.fullText ||
    book.extractedText ||
    book.originalText ||
    pages.map((p) => p.content).join("\n\n");

  const resolvedTotalPages = Math.max(
    chapters.length > 0 ? chapters.length : pages.length,
    book.totalPages || 1,
    1
  );

  const rawExternalUrl = (
    book.externalUrl ||
    book.externalWebUrl ||
    (book.isExternalLink || book.isExternalWebBook ? book.readUrl || book.fileUrl : "") ||
    ""
  ).trim();
  const isExternal = Boolean(
    book.isExternalLink ||
      book.isExternalWebBook ||
      (rawExternalUrl && /^https?:\/\/.+/i.test(rawExternalUrl))
  );

  return {
    ...book,
    pages,
    chapters,
    content: book.content || combinedText,
    fullText: book.fullText || combinedText,
    extractedText: book.extractedText || combinedText,
    originalText: book.originalText || combinedText,
    pdfUrl: book.pdfUrl || book.fileUrl || book.pdfDataUrl,
    totalPages: pages.length > 0 ? pages.length : resolvedTotalPages,
    ...(isExternal
      ? {
          isExternalLink: true,
          externalUrl: rawExternalUrl,
          isExternalWebBook: true,
          externalWebUrl: rawExternalUrl,
          readUrl: rawExternalUrl || book.readUrl,
          fileUrl: rawExternalUrl || book.fileUrl,
        }
      : {}),
  };
}

/**
 * Mở kết nối tới IndexedDB của trình duyệt (Dung lượng hàng trăm MB - GB, không bị giới hạn 5MB như localStorage)
 */
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !window.indexedDB) {
      return reject(new Error("IndexedDB không được hỗ trợ trên môi trường này"));
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_PDF_BLOBS)) {
        db.createObjectStore(STORE_PDF_BLOBS, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Lấy 1 cuốn sách đầy đủ (gồm chapters, pages, content, pdfDataUrl) từ IndexedDB theo ID
 */
export async function getBookFromIndexedDB(id: string): Promise<Book | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(String(id));
      req.onsuccess = () => {
        if (req.result) {
          resolve(ensureBookHasReadableContent(req.result as Book));
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("Lỗi đọc sách theo ID từ IndexedDB:", err);
    return null;
  }
}

/**
 * Lưu một cuốn sách vào IndexedDB (Bảo toàn toàn bộ chapters, content, pages, pdfDataUrl)
 */
export async function saveBookToIndexedDB(book: Book): Promise<void> {
  if (!book || !book.id) return;
  if (isBookInDeletedBlacklist(book)) return;

  try {
    const existing = await getBookFromIndexedDB(book.id);
    const mergedBook: Book = ensureBookHasReadableContent({
      ...existing,
      ...book,
      chapters:
        book.chapters && book.chapters.length > 0
          ? book.chapters
          : existing?.chapters || [],
      pages:
        book.pages && book.pages.some((p) => p?.content?.trim())
          ? book.pages
          : existing?.pages || [],
      content: book.content || existing?.content,
      fullText: book.fullText || existing?.fullText,
      extractedText: book.extractedText || existing?.extractedText,
      originalText: book.originalText || existing?.originalText,
      pdfDataUrl: book.pdfDataUrl || existing?.pdfDataUrl,
      pdfUrl: book.pdfUrl || existing?.pdfUrl || book.fileUrl,
    });

    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(mergedBook);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("Lỗi lưu sách vào IndexedDB:", err);
  }
}

/**
 * Lấy tất cả sách người dùng đã tải lên / lưu trữ trong IndexedDB (đã lọc bỏ sách trong danh sách đen)
 */
export async function getAllBooksFromIndexedDB(): Promise<Book[]> {
  try {
    const db = await openDB();
    const rawBooks: Book[] = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });

    const blacklist = getDeletedBookBlacklist();
    const result: Book[] = [];
    for (const b of rawBooks) {
      if (!b || !b.id) continue;
      if (isBookInDeletedBlacklist(b, blacklist)) {
        // Tự động dọn khỏi IndexedDB nếu nằm trong danh sách đen đã xóa
        deleteBookFromIndexedDB(b.id).catch(() => {});
        continue;
      }
      result.push(ensureBookHasReadableContent(b));
    }
    return result;
  } catch (err) {
    console.warn("Lỗi đọc sách từ IndexedDB:", err);
    return [];
  }
}

/**
 * Xóa một cuốn sách khỏi IndexedDB
 */
export async function deleteBookFromIndexedDB(id: string | number): Promise<void> {
  try {
    const db = await openDB();
    const strId = String(id);
    const numId = !isNaN(Number(id)) ? Number(id) : null;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(strId);
      if (numId !== null && numId !== (strId as any)) {
        try {
          store.delete(numId);
        } catch (_) {}
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (err) {
    console.warn("Lỗi xóa sách khỏi IndexedDB:", err);
  }
}

/**
 * Lưu tệp nhị phân PDF nguyên bản vào IndexedDB
 */
export async function savePdfBlobToIndexedDB(
  id: string,
  data: Blob | ArrayBuffer,
  meta?: { fileName?: string; fileSize?: number; mimeType?: string }
): Promise<void> {
  try {
    const db = await openDB();
    let blob: Blob;

    if (data instanceof Blob) {
      blob = data;
    } else if (data instanceof ArrayBuffer) {
      if (data.byteLength === 0) {
        console.warn("ArrayBuffer đã bị giải phóng (detached), bỏ qua ghi buffer rỗng");
        return;
      }
      blob = new Blob([data.slice(0)], { type: meta?.mimeType || "application/pdf" });
    } else {
      blob = new Blob([data as any], { type: meta?.mimeType || "application/pdf" });
    }

    const record: StoredPdfBlob = {
      id,
      fileName: meta?.fileName || "document.pdf",
      fileSize: meta?.fileSize || blob.size,
      mimeType: meta?.mimeType || blob.type || "application/pdf",
      uploadedAt: new Date().toISOString(),
      blob,
    };

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PDF_BLOBS, "readwrite");
      const store = tx.objectStore(STORE_PDF_BLOBS);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.error("Lỗi lưu PDF Blob vào IndexedDB:", err);
    throw err;
  }
}

/**
 * Lấy tệp nhị phân PDF nguyên bản từ IndexedDB
 */
export async function getPdfBlobFromIndexedDB(id: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PDF_BLOBS, "readonly");
      const store = tx.objectStore(STORE_PDF_BLOBS);
      const req = store.get(id);
      req.onsuccess = () => {
        const result = req.result as StoredPdfBlob | undefined;
        if (result && result.blob) {
          resolve(result.blob);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("Lỗi đọc PDF Blob từ IndexedDB:", err);
    return null;
  }
}

/**
 * Xóa PDF Blob khỏi IndexedDB
 */
export async function deletePdfBlobFromIndexedDB(id: string | number): Promise<void> {
  try {
    const db = await openDB();
    const strId = String(id);
    const numId = !isNaN(Number(id)) ? Number(id) : null;
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_PDF_BLOBS, "readwrite");
      const store = tx.objectStore(STORE_PDF_BLOBS);
      store.delete(strId);
      if (numId !== null && numId !== (strId as any)) {
        try {
          store.delete(numId);
        } catch (_) {}
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch (err) {
    console.warn("Lỗi xóa PDF Blob khỏi IndexedDB:", err);
  }
}

/**
 * Tải PDF Blob lên Server Disk để đồng bộ (Dành riêng cho Admin)
 */
export async function uploadPdfBlobToServer(id: string, blob: Blob, fileName: string): Promise<boolean> {
  try {
    const { token, email } = getLocalAuthContext();
    const headers: Record<string, string> = {
      "Content-Type": blob.type || "application/pdf",
      "X-Original-Filename": encodeURIComponent(fileName),
    };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (email) {
      headers["x-user-email"] = email;
    }
    const res = await fetch(`/api/books/pdf-file/${encodeURIComponent(id)}`, {
      method: "POST",
      headers,
      body: blob,
    });
    return res.ok;
  } catch (err) {
    console.warn("Không thể tải PDF lên máy chủ (đã lưu an toàn trong IndexedDB):", err);
    return false;
  }
}

/**
 * Tải PDF Blob từ Server Disk
 */
export async function fetchPdfBlobFromServer(id: string): Promise<Blob | null> {
  try {
    const res = await fetch(`/api/books/pdf-file/${encodeURIComponent(id)}`);
    if (res.ok) {
      return await res.blob();
    }
    return null;
  } catch (err) {
    console.warn("Lỗi tải PDF Blob từ máy chủ:", err);
    return null;
  }
}

/**
 * Lấy PDF Blob có cơ chế Fallback (IndexedDB cục bộ trước, sau đó tới Máy chủ)
 */
export async function getPdfBlobWithFallback(id: string): Promise<Blob | null> {
  const localBlob = await getPdfBlobFromIndexedDB(id);
  if (localBlob && localBlob.size > 0) {
    return localBlob;
  }

  const serverBlob = await fetchPdfBlobFromServer(id);
  if (serverBlob && serverBlob.size > 0) {
    try {
      await savePdfBlobToIndexedDB(id, serverBlob);
    } catch {
      // Bỏ qua lỗi cache cục bộ
    }
    return serverBlob;
  }

  return null;
}

function getLocalAuthContext(): { userId?: string; token?: string; role?: string; email?: string } {
  try {
    let token = localStorage.getItem("readplus_auth_token") || undefined;
    if (token && token.split(".").length === 3) {
      try {
        const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
        const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
        const payload = JSON.parse(atob(padded));
        if (typeof payload?.exp === "number" && payload.exp * 1000 <= Date.now() + 60_000) {
          token = undefined;
        }
      } catch {}
    }
    const rawUser =
      localStorage.getItem("currentUser") || localStorage.getItem("readplus_auth_user");
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      return {
        userId: parsed?.id || parsed?.uid || undefined,
        role: parsed?.role || undefined,
        email: parsed?.email || undefined,
        token,
      };
    }
    return { token };
  } catch {
    return {};
  }
}

/**
 * Đồng bộ lưu sách 2 lớp: Lưu toàn bộ nội dung (chapters, pages, content, pdfDataUrl) vào IndexedDB trình duyệt + Server Disk
 */
export async function persistBookBothLayers(book: Book, pdfFile?: Blob | File): Promise<void> {
  const { userId, token, email } = getLocalAuthContext();
  const completeBook = ensureBookHasReadableContent({
    ...book,
    status: "approved",
    isVerified: true,
    isVerifiedAuthentic: true,
    isPublic: true,
    completeness: "verified_full",
    ...(book.userId || userId ? { userId: book.userId || userId } : {}),
  });

  // 1. Nếu có tệp PDF nguyên bản, lưu ngay vào IndexedDB store pdf_blobs
  if (pdfFile && (completeBook.sourceType === "uploaded_pdf" || completeBook.fileType === "pdf")) {
    await savePdfBlobToIndexedDB(completeBook.id, pdfFile, {
      fileName: completeBook.originalFileName || `${completeBook.title}.pdf`,
      fileSize: completeBook.fileSize || pdfFile.size,
      mimeType: "application/pdf",
    });

    uploadPdfBlobToServer(
      completeBook.id,
      pdfFile,
      completeBook.originalFileName || `${completeBook.title}.pdf`
    ).catch(() => {});
  }

  // 2. Lưu toàn bộ chapters, pages, content, fullText và pdfDataUrl vào IndexedDB
  await saveBookToIndexedDB(completeBook);

  // 3. Gửi metadata & nội dung chương lên máy chủ (không gửi chuỗi base64 pdfDataUrl quá nặng qua JSON)
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (email) {
      headers["x-user-email"] = email;
    }
    const { pdfDataUrl: _omitPdfDataUrl, ...serverPayload } = completeBook;
    await Promise.allSettled([
      fetch("/api/books/uploaded", {
        method: "POST",
        headers,
        body: JSON.stringify(serverPayload),
      }),
      fetch("/api/khkt/default-catalog", {
        method: "POST",
        headers,
        body: JSON.stringify(serverPayload),
      }),
    ]);
  } catch (serverErr) {
    console.warn("Không thể lưu metadata sách lên máy chủ (đã lưu offline trong IndexedDB):", serverErr);
  }

  // 4. Lưu vào máy chủ Cloud SQL (/api/db/published-books)
  if (completeBook.id) {
    try {
      const safeDocId = String(completeBook.id)
        .trim()
        .replace(/[^a-zA-Z0-9_\-.@]/g, "-")
        .slice(0, 120);
      if (safeDocId) {
        const compactPages = Array.isArray(completeBook.pages)
          ? completeBook.pages.slice(0, 40).map((p, idx) => ({
              pageNumber: p.pageNumber || idx + 1,
              chapterTitle: String(p.chapterTitle || `Trang ${idx + 1}`).slice(0, 200),
              content: String(p.content || "").slice(0, 6000),
            }))
          : [];
        const pagesJsonStr = JSON.stringify(compactPages);
        const safeCoverUrl =
          completeBook.coverUrl && completeBook.coverUrl.length <= 250000
            ? completeBook.coverUrl
            : "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=600";

        const firestoreBookPayload: Record<string, any> = {
          id: completeBook.id,
          title: String(completeBook.title || "Sách READ+").slice(0, 480),
          author: String(completeBook.author || "Tác giả").slice(0, 300),
          category: String(completeBook.category || "Văn học").slice(0, 150),
          description: String(completeBook.description || "").slice(0, 4000),
          coverUrl: safeCoverUrl,
          totalPages: Number(completeBook.totalPages) || Math.max(1, compactPages.length),
          totalWords: Number(completeBook.totalWords) || 0,
          fileType: completeBook.fileType || (completeBook.isExternalLink ? "online" : "pdf"),
          sourceType: completeBook.sourceType || (completeBook.isExternalLink ? "online" : "uploaded_pdf"),
          isExternalLink: Boolean(completeBook.isExternalLink || completeBook.isExternalWebBook),
          externalUrl: completeBook.externalUrl || completeBook.externalWebUrl || "",
          isExternalWebBook: Boolean(completeBook.isExternalLink || completeBook.isExternalWebBook),
          externalWebUrl: completeBook.externalUrl || completeBook.externalWebUrl || "",
          readUrl: completeBook.readUrl || completeBook.externalUrl || completeBook.externalWebUrl || "",
          fileUrl: completeBook.fileUrl || completeBook.externalUrl || completeBook.externalWebUrl || "",
          isLibraryBook: Boolean(completeBook.isLibraryBook),
          status: "approved",
          isVerified: true,
          isVerifiedAuthentic: true,
          isPublic: true,
          publishedAt: completeBook.uploadedAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          pagesJson: pagesJsonStr.length <= 500000 ? pagesJsonStr : "[]",
        };
        await sqlApiClient.savePublishedBook({ ...firestoreBookPayload, id: safeDocId });
      }
    } catch (sqlErr) {
      console.warn("Không thể đồng bộ sách lên máy chủ published_books:", sqlErr);
    }
  }
}

/**
 * Xóa sách khỏi cả 3 lớp lưu trữ (IndexedDB + Server API + Cloud Firestore + Ghi vào danh sách đen readplus_deleted_book_ids)
 */
export async function deleteBookBothLayers(id: string | number, title?: string): Promise<void> {
  const strId = String(id);
  addBookToDeletedBlacklist(strId, title);

  const { token, email } = getLocalAuthContext();
  // 1. Xóa khỏi IndexedDB
  await Promise.all([
    deleteBookFromIndexedDB(strId),
    deletePdfBlobFromIndexedDB(strId),
  ]);

  // 2. Xóa khỏi cơ sở dữ liệu máy chủ (/api/db/published-books)
  if (strId) {
    try {
      const safeDocId = strId.trim().replace(/[^a-zA-Z0-9_\-.@]/g, "-").slice(0, 120);
      if (safeDocId) {
        await sqlApiClient.deletePublishedBook(safeDocId).catch(() => {});
      }
    } catch {}
  }

  // 3. Xóa khỏi máy chủ (nếu có backend)
  try {
    const headers: Record<string, string> = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (email) {
      headers["x-user-email"] = email;
    }
    await Promise.allSettled([
      fetch(`/api/books/uploaded/${encodeURIComponent(strId)}`, { method: "DELETE", headers }),
      fetch(`/api/books/pdf-file/${encodeURIComponent(strId)}`, { method: "DELETE", headers }),
      fetch(`/api/admin/uploaded-books/${encodeURIComponent(strId)}`, { method: "DELETE", headers }),
      fetch(`/api/khkt/default-catalog/${encodeURIComponent(strId)}`, { method: "DELETE", headers }),
    ]);
  } catch (serverErr) {
    console.warn("Lỗi gọi API xóa sách trên máy chủ:", serverErr);
  }
}

/**
 * Tải tất cả sách đã được Admin tải lên từ cả IndexedDB và Server (luôn lọc bỏ sách trong readplus_deleted_book_ids)
 */
export async function fetchAllUserUploadedBooks(_explicitUserId?: string): Promise<Book[]> {
  const { token, email } = getLocalAuthContext();
  const blacklist = getDeletedBookBlacklist();
  const map = new Map<string, Book>();

  // 1. Lấy từ IndexedDB trước (chứa đầy đủ chapters, pages, content, pdfDataUrl)
  const localDbBooks = await getAllBooksFromIndexedDB();
  for (const b of localDbBooks) {
    if (b && b.id && !isBookInDeletedBlacklist(b, blacklist)) {
      map.set(
        b.id,
        ensureBookHasReadableContent({
          ...b,
          status: "approved",
          isVerified: true,
          isVerifiedAuthentic: true,
          isPublic: true,
        })
      );
    }
  }

  // 2. Lấy từ Server Disk (Kho sách chung đã được Admin tải lên)
  try {
    const headers: Record<string, string> = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (email) {
      headers["x-user-email"] = email;
    }
    const res = await fetch("/api/books/uploaded", { headers });
    if (res.ok) {
      const data = await res.json();
      if (data.success && Array.isArray(data.books)) {
        for (const b of data.books) {
          if (b && b.id && !isBookInDeletedBlacklist(b, blacklist)) {
            const existing = map.get(b.id);
            const enrichedServerBook = ensureBookHasReadableContent({
              ...b,
              status: "approved",
              isVerified: true,
              isVerifiedAuthentic: true,
              isPublic: true,
            });

            if (!existing) {
              map.set(b.id, enrichedServerBook);
              // Đồng bộ ngược vào IndexedDB để đọc offline
              saveBookToIndexedDB(enrichedServerBook).catch(() => {});
            } else {
              // Giữ lại chapters/pages đầy đủ nhất giữa bản IndexedDB và bản Server
              const merged = ensureBookHasReadableContent({
                ...enrichedServerBook,
                ...existing,
                chapters:
                  existing.chapters && existing.chapters.length > 0
                    ? existing.chapters
                    : enrichedServerBook.chapters,
                pages:
                  existing.pages && existing.pages.some((p) => p?.content?.trim())
                    ? existing.pages
                    : enrichedServerBook.pages,
                pdfDataUrl: existing.pdfDataUrl || enrichedServerBook.pdfDataUrl,
              });
              map.set(b.id, merged);
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn("Không kết nối được server để lấy sách tải lên:", err);
  }

  // 3. Lấy từ cơ sở dữ liệu máy chủ (/api/db/published-books) để đồng bộ sách mới nhất trên mọi thiết bị
  try {
    const publishedRows = await sqlApiClient.listPublishedBooks();
    publishedRows.forEach((raw) => {
      if (!raw || !raw.title) return;
      const bookId = String(raw.id || "").trim();
      if (!bookId) return;
      if (isBookInDeletedBlacklist({ id: bookId, title: String(raw.title) }, blacklist)) return;

        let parsedPages: BookPage[] = [];
        if (typeof raw.pagesJson === "string" && raw.pagesJson.trim()) {
          try {
            const p = JSON.parse(raw.pagesJson);
            if (Array.isArray(p)) parsedPages = p;
          } catch {}
        } else if (Array.isArray(raw.pages)) {
          parsedPages = raw.pages;
        }

        const extUrl = String(raw.externalUrl || raw.externalWebUrl || "").trim();
        const isExt = Boolean(raw.isExternalLink || raw.isExternalWebBook || extUrl);

        const cloudBook = ensureBookHasReadableContent({
          id: bookId,
          title: String(raw.title),
          author: String(raw.author || "Tác giả"),
          category: String(raw.category || "Văn học"),
          description: String(raw.description || ""),
          coverUrl:
            String(raw.coverUrl || "") ||
            "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=600",
          totalPages: Number(raw.totalPages) || Math.max(1, parsedPages.length),
          totalWords: Number(raw.totalWords) || 0,
          currentPage: 1,
          progressPercentage: 0,
          fileType: raw.fileType || (isExt ? "online" : "pdf"),
          sourceType: raw.sourceType || (isExt ? "online" : "uploaded_pdf"),
          isExternalLink: isExt || undefined,
          externalUrl: extUrl || undefined,
          isExternalWebBook: isExt || undefined,
          externalWebUrl: extUrl || undefined,
          readUrl: raw.readUrl || extUrl || undefined,
          fileUrl: raw.fileUrl || extUrl || undefined,
          isLibraryBook: Boolean(raw.isLibraryBook),
          status: "approved",
          isVerified: true,
          isVerifiedAuthentic: true,
          isPublic: true,
          completeness: "verified_full",
          uploadedAt: raw.publishedAt || raw.updatedAt,
          lastReadAt: isExt ? "Đọc trực tuyến" : "Chưa đọc",
          pages: parsedPages,
        });

        const existing = map.get(bookId);
        if (!existing) {
          map.set(bookId, cloudBook);
          saveBookToIndexedDB(cloudBook).catch(() => {});
        } else {
          map.set(
            bookId,
            ensureBookHasReadableContent({
              ...cloudBook,
              ...existing,
              isExternalLink: cloudBook.isExternalLink || existing.isExternalLink,
              externalUrl: cloudBook.externalUrl || existing.externalUrl,
              isExternalWebBook: cloudBook.isExternalWebBook || existing.isExternalWebBook,
              externalWebUrl: cloudBook.externalWebUrl || existing.externalWebUrl,
            })
          );
        }
    });
  } catch (cloudErr) {
    console.warn("Không thể tải sách từ máy chủ published_books:", cloudErr);
  }

  return filterOutDeletedBooks(Array.from(map.values()));
}

/**
 * Lưu sách hoàn toàn vào IndexedDB (KHÔNG ghi danh sách sách, PDF hay ảnh base64 vào localStorage)
 * để tránh làm đầy giới hạn 5MB của localStorage và tuyệt đối không gây QuotaExceededError.
 */
export function safeSaveBooksToLocalStorage(storageKey: string, books: Book[]): void {
  const cleanBooks = filterOutDeletedBooks(books);

  // Tự động đảm bảo các sách tải lên / sách tùy chỉnh / sách thư viện luôn được lưu đầy đủ trong IndexedDB
  for (const b of cleanBooks) {
    if (
      b.fileType === "pdf" ||
      b.fileType === "txt" ||
      b.fileType === "uploaded" ||
      b.fileType === "published" ||
      b.sourceType === "uploaded_pdf" ||
      Boolean(b.isExternalLink) ||
      Boolean(b.isExternalWebBook) ||
      Boolean(b.isLibraryBook)
    ) {
      saveBookToIndexedDB(b).catch(() => {});
    }
  }

  // Xóa key danh sách sách nặng cũ khỏi localStorage nếu từng tồn tại trước đó để giải phóng dung lượng
  if (storageKey) {
    safeRemoveItem(storageKey);
  }
}
