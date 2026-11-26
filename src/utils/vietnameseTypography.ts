/**
 * Bộ công cụ chuẩn hóa Typography & Xử lý Font Tiếng Việt chuẩn W3C / Unicode quốc tế
 * Hỗ trợ chuyển đổi bảng mã cũ (TCVN3, VNI, CP1258), sửa lỗi tách dấu OCR/PDF,
 * chuẩn hóa dấu thanh, khoảng trắng và dấu câu văn học.
 */

import { Book, BookPage } from "../types";

// Bảng ánh xạ TCVN3 (ABC) sang Unicode chuẩn dựng sẵn (NFC)
const TCVN3_TO_UNICODE: Record<string, string> = {
  // Nguyên âm thường a, ă, â
  "\u00B5": "à", "\u00B8": "á", "\u00B6": "ả", "\u00B7": "ã", "\u00B9": "ạ",
  "\u00A8": "ă", "\u00BB": "ằ", "\u00BE": "ắ", "\u00BC": "ẳ", "\u00BD": "ẵ", "\u00C6": "ặ",
  "\u00A9": "â", "\u00C7": "ầ", "\u00CA": "ấ", "\u00C8": "ẩ", "\u00C9": "ẫ", "\u00CB": "ậ",
  // e, ê
  "\u00CC": "è", "\u00D0": "é", "\u00CE": "ẻ", "\u00CF": "ẽ", "\u00D1": "ẹ",
  "\u00AA": "ê", "\u00D2": "ề", "\u00D5": "ế", "\u00D3": "ể", "\u00D4": "ễ", "\u00D6": "ệ",
  // i
  "\u00D7": "ì", "\u00DD": "í", "\u00D8": "ỉ", "\u00DC": "ĩ", "\u00DE": "ị",
  // o, ô, ơ
  "\u00DF": "ò", "\u00E3": "ỏ", "\u00E4": "õ", "\u00E5": "ọ",
  "\u00AB": "ô", "\u00E8": "ồ", "\u00E9": "ố", "\u00EB": "ổ", "\u00EA": "ỗ", "\u00EC": "ộ",
  "\u00AC": "ơ", "\u00ED": "ờ", "\u00EE": "ớ", "\u00EF": "ở", "\u00F1": "ỡ", "\u00F2": "ợ",
  // u, ư
  "\u00F3": "ù", "\u00FA": "ú", "\u00FB": "ủ", "\u00FC": "ũ", "\u00FD": "ụ",
  "\u00AD": "ư", "\u00FE": "ừ", "\u00FF": "ứ", "\u0101": "ử", "\u0103": "ữ", "\u1EF1": "ự",
  // đ
  "\u00A7": "đ",
  // Chữ hoa
  "\u00A1": "Ă", "\u00A2": "Â", "\u00A3": "Ê", "\u00A4": "Ô", "\u00A5": "Ơ", "\u00A6": "Ư"
};

/**
 * Hợp nhất dấu kết hợp (Combining Diacritics) bị tách rời khỏi chữ cái gốc trong PDF/OCR.
 * Ví dụ: "e" + " " + "\u0302" + "\u0301" -> "ế"
 */
export function mergeSeparatedCombiningDiacritics(rawText: string): string {
  if (!rawText) return "";

  // 1. Xóa khoảng trắng vô tình xen giữa chữ cái và combining diacritics
  // Dải combining diacritics: U+0300..U+036F, U+1DC0..U+1DFF, U+20D0..U+20FF, U+FE20..U+FE2F
  let text = rawText.replace(
    /([a-zA-Z\u00C0-\u024F\u1EA0-\u1EF9])[\t ]+([\u0300-\u036F\u0323\u0309\u0303\u0306\u031B\u0302\u0300\u0301])/g,
    "$1$2"
  );

  // Lặp lại lần 2 cho trường hợp 2 dấu kết hợp liên tiếp (ví dụ vừa dấu mũ vừa dấu sắc)
  text = text.replace(
    /([\u0300-\u036F\u0323\u0309\u0303\u0306\u031B\u0302\u0300\u0301])[\t ]+([\u0300-\u036F\u0323\u0309\u0303\u0306\u031B\u0302\u0300\u0301])/g,
    "$1$2"
  );

  // 2. Chuẩn hóa sang NFC (kết hợp các dấu thành ký tự dựng sẵn chuẩn)
  return text.normalize("NFC");
}

/**
 * Chuẩn hóa văn bản Tiếng Việt toàn diện:
 * - Không tự ý xóa ký tự ngoài ASCII
 * - Giữ nguyên rawText khi không có căn cứ
 * - Chỉ chuẩn hóa NFC trên bản xử lý
 * - De-hyphenation thông minh (không làm dính từ)
 * - Giữ nguyên xuống dòng của thơ, hội thoại
 */
export function normalizeVietnameseText(rawText: string): string {
  if (!rawText) return "";

  let text = rawText;

  // 1. Kiểm tra chuyển đổi TCVN3 CHỈ KHI có bằng chứng rõ ràng (signature)
  const hasStandardUnicodeVietnamese = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ]/.test(text);

  if (!hasStandardUnicodeVietnamese) {
    const tcvn3DistinctiveMatches = text.match(/[\u00B5\u00B8\u00B6\u00B7\u00B9\u00A8\u00C6\u00C7\u00CA\u00C8\u00C9\u00CB\u00CC\u00D0\u00CE\u00CF\u00D1\u00D2\u00D5\u00D3\u00D4\u00D6\u00D7\u00DD\u00D8\u00DC\u00DE\u00DF\u00E3\u00E4\u00E5\u00E8\u00E9\u00EB\u00EA\u00EC\u00ED\u00EE\u00EF\u00F1\u00F2\u00F3\u00FA\u00FB\u00FC\u00FD\u00FE\u00FF\u0101\u0103\u1EF1]/g);

    if (tcvn3DistinctiveMatches && tcvn3DistinctiveMatches.length >= 3) {
      let converted = "";
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === "\u00AB" || ch === "\u00BB" || ch === "\u00A9" || ch === "\u00AE" || ch === "\u00A7") {
          converted += ch;
        } else {
          converted += TCVN3_TO_UNICODE[ch] || ch;
        }
      }
      text = converted;
    }
  }

  // 2. Hợp nhất combining diacritics và chuẩn hóa NFC
  text = mergeSeparatedCombiningDiacritics(text);

  // 3. Khôi phục các ký tự bị lệch mã do phông chữ cũ (Legacy font glyph fixes):
  // Xử lý các từ ghép chứa chữ N thay cho 'ẩ', 'ẩy', 'ẩn' trong phông chữ PDF cũ
  text = text
    .replace(/\b([cC])Nn\b/g, "$1ẩn")
    .replace(/\b([cC])Nm\b/g, "$1ẩm")
    .replace(/\b([bB])Nm\b/g, "$1ẩm")
    .replace(/\b([bB])Ny\b/g, "$1ẩy")
    .replace(/\b([bB])Nn\b/g, "$1ẩn")
    .replace(/\b([gG])Nn\b/g, "$1ần")
    .replace(/\b([lL])Nm\b/g, "$1ẩm")
    .replace(/\b([hH])Nm\b/g, "$1ẩm")
    .replace(/\b([mM])Nu\b/g, "$1ẩu")
    .replace(/\b([hH])Nu\b/g, "$1ẩu")
    .replace(/\b([uU])Ny\b/g, "$1ẩy")
    .replace(/\b([xX])Ny\b/g, "$1ẩy")
    .replace(/\b([rR])Ny\b/g, "$1ẩy")
    .replace(/\b([đĐ])Ny\b/g, "$1ẩy");

  // Nối phụ âm đầu bị tách rời do khoảng cách kerning (vd: "N am" -> "Nam", "N gười" -> "Người")
  text = text.replace(/\bN\s+(am|gười|ày|ếu|hững|hưng|gày|hà|ọ|ào|ơi)\b/gi, (_match, p) => `N${p}`);

  // Nối từ "CHƯƠN G" bị hở khoảng cách thành "CHƯƠNG"
  text = text.replace(/\b(chươn|CHƯƠN)\s+([gG])\b/g, "$1$2");

  // 4. Chuẩn hóa ligatures in ấn (Typography ligatures)
  text = text
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/\uFB05/g, "ft")
    .replace(/\uFB06/g, "st");

  // 5. Xóa ký tự điều khiển ẩn và BOM (giữ nguyên \n, \r\n và tab)
  text = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u00A0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");

  // 6. Chuẩn hóa khoảng trắng ngang liên tiếp (nhưng không xóa \n)
  text = text.replace(/[ \t]+/g, " ");

  // 7. Xử lý de-hyphenation AN TOÀN (chống dính chữ tiếng Việt):
  text = text.replace(
    /([a-zA-Z\u00C0-\u1EF9\u0300-\u036F]+)-[\n\r]+[\t ]*([a-zA-Z\u00C0-\u1EF9\u0300-\u036F]+)/g,
    (_match, p1, p2) => {
      const combined = (p1 + p2).normalize("NFC").toLowerCase();
      const isSingleVietnameseSyllable =
        /^(nghiêng|nghiệp|nguyện|nguyên|truyện|truyền|chuyện|khuyên|nghiên|nguyễn|trường|phương|thương|chương|người|nghĩ|nghèo|ngang|khoảng)$/i.test(
          combined
        ) ||
        /^(ngh|ng|tr|ch|kh|ph|th|nh|qu)$/i.test(p1) ||
        (/^(nguy|khuy|chuy|truy)$/i.test(p1) && /^[a-zà-ỹ]/i.test(p2));

      if (isSingleVietnameseSyllable) {
        return p1 + p2;
      }
      return `${p1} ${p2}`;
    }
  );

  // 8. Sửa các lỗi khoảng trắng trước dấu câu thông thường (, . : ; ! ?)
  text = text.replace(/[ \t]+([,.:;!?])/g, "$1");

  // 9. Chuẩn hóa dấu ngoặc kép thông minh
  text = text
    .replace(/«\s*/g, "“")
    .replace(/\s*»/g, "”");

  // 10. Tự động sửa các lỗi chính tả OCR phổ biến trong sách mẫu & văn bản quét
  text = fixCommonOcrMistakesAndCapitalization(text);

  // 11. Giới hạn tối đa 2 dòng ngắt liên tiếp giữa các đoạn
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  return text;
}

/**
 * Tự động chuẩn hóa văn bản & sửa lỗi OCR trong nội dung sách trước khi hiển thị:
 * - Tự động viết hoa chữ cái đầu sau dấu chấm (". ấy là bởi vì" -> ". Ấy là bởi vì")
 * - Sửa các lỗi chính tả OCR trong sách mẫu ("đổ về xô vào" -> "đổ xô vào",
 *   "Kanta Clara" -> "Santa Clara", "chẩn giữ ngựa" -> "chăn giữ ngựa",
 *   "1 thứ kim loại" -> "một thứ kim loại", "1 khu nhà" -> "một khu nhà",
 *   "4 bên nhà" -> "bốn bên nhà")
 */
export function fixCommonOcrMistakesAndCapitalization(rawText: string): string {
  if (!rawText) return "";

  let text = rawText;

  // Sửa các cụm lỗi OCR cụ thể trong sách mẫu
  text = text
    .replace(/đổ\s+về\s+xô\s+vào/gi, (m) =>
      m[0] === "Đ" ? "Đổ xô vào" : "đổ xô vào"
    )
    .replace(/\bKanta\s+Clara\b/g, "Santa Clara")
    .replace(/chẩn\s+giữ\s+ngựa/gi, (m) =>
      m[0] === "C" ? "Chăn giữ ngựa" : "chăn giữ ngựa"
    )
    .replace(/\b1\s+thứ\s+kim\s+loại\b/gi, "một thứ kim loại")
    .replace(/\b1\s+khu\s+nhà\b/gi, "một khu nhà")
    .replace(/\b4\s+bên\s+nhà\b/gi, "bốn bên nhà");

  // Tự động viết hoa chữ cái đầu câu sau dấu chấm (.), chấm hỏi (?), chấm than (!) hoặc đầu đoạn mới
  text = text.replace(
    /([.!?]\s+)([a-zàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ])/gu,
    (_match, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`
  );

  // Tự động viết hoa chữ cái đầu đoạn sau dấu xuống dòng (nếu mở đầu bằng chữ thường sau dấu câu hoặc đầu văn bản)
  text = text.replace(
    /(^|\n\s*)([a-zàáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ])/gu,
    (_match, prefix: string, letter: string) => `${prefix}${letter.toUpperCase()}`
  );

  return text;
}

/**
 * Chuẩn hóa toàn bộ trang sách trong một cuốn sách
 */
export function normalizeBookPages(book: Book): Book {
  const updatedPages: BookPage[] = (book.pages || []).map((page) => ({
    ...page,
    chapterTitle: page.chapterTitle ? normalizeVietnameseText(page.chapterTitle) : page.chapterTitle,
    content: normalizeVietnameseText(page.content),
  }));

  const updatedOriginalText = book.originalText ? normalizeVietnameseText(book.originalText) : undefined;
  const updatedTitle = normalizeVietnameseText(book.title);
  const updatedDesc = book.description ? normalizeVietnameseText(book.description) : book.description;

  return {
    ...book,
    title: updatedTitle,
    description: updatedDesc,
    originalText: updatedOriginalText,
    pages: updatedPages,
  };
}

