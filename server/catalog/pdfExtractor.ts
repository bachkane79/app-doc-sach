import "../runtime/pdfPolyfills.ts";
import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import path from "path";

export interface ExtractedPage {
  pageNumber: number;
  chapterTitle: string;
  content: string;
}

export interface PdfExtractResult {
  totalPages: number;
  pages: ExtractedPage[];
  fullText: string;
  wordCount: number;
  isScanned: boolean;
}

/**
 * Chuẩn hóa văn bản tiếng Việt sang Unicode NFC chuẩn quốc tế (W3C),
 * sửa lỗi liên tự (ligatures) và khoảng trắng, TUYỆT ĐỐI không thay đổi
 * hay bóp méo nguyên âm tiếng Việt chuẩn.
 */
export function cleanAndNormalizeVietnamese(rawText: string): string {
  if (!rawText) return "";

  // 1. Chuẩn hóa sang Unicode NFC (chuyển đổi mọi nguyên âm tổ hợp decomposed e + ^ + sắc thành nguyên âm dựng sẵn ế)
  let text = rawText.normalize("NFC");

  // 2. Khôi phục các ký tự bị lệch mã do phông chữ cũ (Legacy font glyph fixes):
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

  // 3. Chuẩn hóa các liên tự in ấn (typography ligatures) thường gặp trong PDF
  text = text
    .replace(/\uFB00/g, "ff")
    .replace(/\uFB01/g, "fi")
    .replace(/\uFB02/g, "fl")
    .replace(/\uFB03/g, "ffi")
    .replace(/\uFB04/g, "ffl")
    .replace(/\uFB05/g, "ft")
    .replace(/\uFB06/g, "st");

  // 4. Làm sạch ký tự điều khiển ẩn & chuẩn hóa khoảng trắng
  text = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\u00A0/g, " ") // Dấu cách không ngắt
    .replace(/[\u200B-\u200D\uFEFF]/g, "") // Dấu cách độ rộng bằng 0
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "") // Mã điều khiển ASCII
    .replace(/[ \t]+/g, " "); // Gộp nhiều khoảng trắng liên tiếp trên một dòng

  // 5. Nối từ bị ngắt dấu gạch ngang cuối dòng an toàn
  text = text.replace(
    /([a-zA-Z\u00C0-\u1EF9])-[\n\r]+[\t ]*([a-zA-Z\u00C0-\u1EF9]+)/g,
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

  // 6. Chuẩn hóa ngắt đoạn (tối đa 2 dòng trống liên tiếp giữa các đoạn)
  text = text.replace(/\n{3,}/g, "\n\n").trim();

  return text;
}

interface TextItemInfo {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface LineInfo {
  y: number;
  height: number;
  items: TextItemInfo[];
}

/**
 * Trích xuất toàn bộ các trang từ tệp PDF nguyên bản,
 * giữ nguyên 100% số lượng trang thực tế của tệp (dù là 5, 50, 100 hay 1.000 trang).
 */
export async function extractPdfToPages(
  pdfBuffer: Buffer,
  filenameHint?: string
): Promise<PdfExtractResult> {
  const cMapUrl = path.join(process.cwd(), "node_modules/pdfjs-dist/cmaps") + "/";
  const standardFontDataUrl = path.join(process.cwd(), "node_modules/pdfjs-dist/standard_fonts") + "/";

  const loadingTask = (pdfjs as any).getDocument({
    data: new Uint8Array(pdfBuffer),
    cMapUrl,
    cMapPacked: true,
    standardFontDataUrl,
    disableFontFace: false,
    useSystemFonts: true,
  });

  const doc = await loadingTask.promise;
  const numPages = doc.numPages; // Số trang thực tế chính xác của tệp PDF

  const pages: ExtractedPage[] = [];
  const allTextParts: string[] = [];
  let totalExtractedWords = 0;

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent({
      disableNormalization: false,
      includeMarkedContent: false,
    });

    const items: TextItemInfo[] = [];

    for (const rawItem of textContent.items) {
      if (!rawItem || typeof (rawItem as any).str !== "string") continue;
      const str = (rawItem as any).str;
      if (!str && str !== " ") continue;

      const transform = (rawItem as any).transform || [1, 0, 0, 1, 0, 0];
      const [vpX, vpY] = viewport.convertToViewportPoint(transform[4], transform[5]);
      const height = Math.max(Math.abs(transform[3]) || (rawItem as any).height || 11, 8);
      const width = (rawItem as any).width || 0;

      items.push({
        str,
        x: vpX,
        y: vpY,
        width,
        height,
      });
    }

    // Nhóm các từ theo tọa độ dòng ngang (Y)
    const lineTolerance = 4;
    const lines: LineInfo[] = [];

    items.sort((a, b) => a.y - b.y);

    for (const item of items) {
      let foundLine: LineInfo | null = null;
      for (const line of lines) {
        if (Math.abs(line.y - item.y) <= Math.max(lineTolerance, Math.min(line.height, item.height) * 0.45)) {
          foundLine = line;
          break;
        }
      }

      if (foundLine) {
        foundLine.items.push(item);
        foundLine.height = Math.max(foundLine.height, item.height);
      } else {
        lines.push({
          y: item.y,
          height: item.height,
          items: [item],
        });
      }
    }

    // Sắp xếp các dòng từ trên xuống dưới
    lines.sort((a, b) => a.y - b.y);

    // Trong từng dòng, sắp xếp từ trái qua phải (X tăng dần) và giữ khoảng cách giữa các từ
    const lineStrings: { text: string; y: number; height: number; width: number }[] = [];

    for (const line of lines) {
      line.items.sort((a, b) => a.x - b.x);

      let lineText = "";
      let lastRight = -1;
      let minX = Infinity;
      let maxX = -Infinity;

      for (const it of line.items) {
        const itemStr = it.str;
        if (!itemStr && itemStr !== " ") continue;

        minX = Math.min(minX, it.x);
        const effectiveWidth = it.width > 0 ? it.width : Math.max(itemStr.length * it.height * 0.50, 1);
        maxX = Math.max(maxX, it.x + effectiveWidth);

        const isCombining = /^[\u0300-\u036F\u0323\u0309\u0303\u0306\u031B]/.test(itemStr);
        const isPunctuation = /^[.,:;!?%)\]”’»]/.test(itemStr);
        const prevEndsWithOpening = /[\(\[\{"“‘«]$/.test(lineText);
        const alreadyHasSpace = lineText.endsWith(" ") || itemStr.startsWith(" ");

        if (lastRight >= 0 && !isCombining && !isPunctuation && !prevEndsWithOpening && !alreadyHasSpace) {
          const gap = it.x - lastRight;
          const spaceThreshold = Math.max(1.4, it.height * 0.23);
          if (gap >= spaceThreshold) {
            lineText += " ";
          }
        }

        lineText += itemStr;
        lastRight = it.x + effectiveWidth;
      }

      // Hợp nhất combining diacritics bị kẹt dấu cách
      lineText = lineText.replace(
        /([a-zA-Z\u00C0-\u024F\u1EA0-\u1EF9])[\t ]+([\u0300-\u036F\u0323\u0309\u0303\u0306\u031B])/g,
        "$1$2"
      );

      const trimmedLine = lineText.normalize("NFC").trim();
      if (trimmedLine.length > 0) {
        lineStrings.push({
          text: trimmedLine,
          y: line.y,
          height: line.height,
          width: maxX - minX,
        });
      }
    }

    // Ghép các dòng thành văn bản trang hoàn chỉnh theo đúng cấu trúc đoạn văn
    let pageText = "";
    for (let k = 0; k < lineStrings.length; k++) {
      const curr = lineStrings[k];
      if (k === 0) {
        pageText = curr.text;
        continue;
      }

      const prev = lineStrings[k - 1];
      const verticalGap = curr.y - prev.y;
      const avgHeight = (prev.height + curr.height) / 2;

      // Khoảng cách lớn hơn 1.45 chiều cao dòng -> Ngắt đoạn văn bản mới
      if (verticalGap > avgHeight * 1.45) {
        pageText += "\n\n" + curr.text;
      } else if (prev.text.endsWith("-") && /^[a-zA-Z\u00C0-\u1EF9]/.test(curr.text)) {
        const combined = (prev.text.slice(0, -1).split(/\s+/).pop() + curr.text.split(/\s+/)[0]).toLowerCase();
        const isSingleSyllable = /^(nghiêng|nghiệp|nguyện|nguyên|truyện|truyền|chuyện|khuyên|nghiên|nguyễn|trường|phương|thương|chương)$/i.test(combined);
        if (isSingleSyllable) {
          pageText = pageText.slice(0, -1) + curr.text;
        } else {
          pageText = pageText.slice(0, -1) + " " + curr.text;
        }
      } else {
        pageText += "\n" + curr.text;
      }
    }

    const cleanContent = cleanAndNormalizeVietnamese(pageText);

    // Nhận diện tiêu đề chương/hồi nếu có trên trang
    let chapterTitle = `Trang ${pageNum}`;
    const chapterMatch = cleanContent.match(/^(Chương\s+[0-9IVXLCDM]+[^\n]*|Chapter\s+[0-9IVXLCDM]+[^\n]*|Phần\s+[0-9IVXLCDM]+[^\n]*|Hồi\s+[0-9IVXLCDM]+[^\n]*|Mục\s+lục[^\n]*|Lời\s+nói\s+đầu[^\n]*)/i);
    if (chapterMatch && chapterMatch[0].length < 80) {
      chapterTitle = chapterMatch[0].trim();
    }

    pages.push({
      pageNumber: pageNum,
      chapterTitle,
      content: cleanContent || `(Trang ${pageNum})`,
    });

    if (cleanContent) {
      allTextParts.push(cleanContent);
      totalExtractedWords += cleanContent.split(/\s+/).filter(Boolean).length;
    }

    page.cleanup();
  }

  doc.cleanup();
  await loadingTask.destroy();

  const fullText = allTextParts.join("\n\n---\n\n");
  const isScanned = numPages > 0 && totalExtractedWords < 15;

  return {
    totalPages: numPages,
    pages,
    fullText,
    wordCount: totalExtractedWords,
    isScanned,
  };
}
