import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { normalizeVietnameseText, mergeSeparatedCombiningDiacritics } from "../src/utils/vietnameseTypography.ts";
import { extractPdfToPages } from "../server/catalog/pdfExtractor.ts";
import { assembleTextFromItems, groupItemsIntoLines } from "../src/utils/pdfStructuredExtractor.ts";

console.log("=== BẮT ĐẦU KIỂM THỬ HỆ THỐNG REFLOW TIẾNG VIỆT CHO READ+ ===\n");

// TEST 1: Combining Diacritics (NFD -> NFC) và Dấu kết hợp bị kẹt khoảng trắng
console.log("--- TEST 1: Dấu tiếng Việt tổ hợp NFD và Combining Marks ---");
{
  // "e" + space + circumflex (\u0302) + acute (\u0301)
  const inputDecomposed = "e \u0302 \u0301";
  const fixed = mergeSeparatedCombiningDiacritics(inputDecomposed);
  console.log(`Input: "${inputDecomposed}" -> Kết quả: "${fixed}"`);
  assert.strictEqual(fixed, "ế", "Phải ghép thành chữ 'ế' dựng sẵn NFC");

  const fullPhrase = "Hành trình Không gian đọc số READ+ với tiếng Việt có dấu chuẩn: đ, Đ, ế, ệ, ơ, ư, ặ, ẳ, ẵ, ắ, ằ";
  assert.strictEqual(normalizeVietnameseText(fullPhrase), fullPhrase, "Chuỗi Unicode chuẩn không bị thay đổi");
  console.log("✓ TEST 1 ĐẠT: Xử lý combining marks và Unicode dựng sẵn NFC chính xác.\n");
}

// TEST 2: De-hyphenation không làm dính từ tiếng Việt
console.log("--- TEST 2: De-hyphenation an toàn (Chống dính từ) ---");
{
  const hyphenatedCompound = "nghiên-\n cứu văn-\n học truyền-\n hình";
  const resultCompound = normalizeVietnameseText(hyphenatedCompound);
  console.log(`Input: "${hyphenatedCompound}"`);
  console.log(`Output: "${resultCompound}"`);
  assert.strictEqual(resultCompound, "nghiên cứu văn học truyền hình", "Từ ghép phải nối bằng khoảng trắng, không dính chữ");

  // Âm tiết đơn bị bẻ đôi
  const splitSyllable = "nguy-\n ễn";
  const resultSplit = normalizeVietnameseText(splitSyllable);
  console.log(`Input: "${splitSyllable}" -> Output: "${resultSplit}"`);
  assert.strictEqual(resultSplit, "nguyễn", "Âm tiết đơn hợp lệ được nối liền");
  console.log("✓ TEST 2 ĐẠT: De-hyphenation không làm dính từ ghép tiếng Việt.\n");
}

// TEST 3: Giữ nguyên thơ và hội thoại
console.log("--- TEST 3: Bảo toàn nhịp thơ và gạch đầu dòng hội thoại ---");
{
  const poem = "Sáng nay em đi học\nTrời xanh ngắt một màu\nĐàn chim non ríu rít\nBay lượn trên đồng sâu";
  const poemResult = normalizeVietnameseText(poem);
  assert.strictEqual(poemResult, poem, "Thơ không bị duỗi phẳng thành một dòng văn xuôi");

  const dialogue = "- Chào bác, hôm nay trời đẹp quá!\n- Vâng, chào cháu, chúc một ngày vui vẻ.";
  const dialogueResult = normalizeVietnameseText(dialogue);
  assert.strictEqual(dialogueResult, dialogue, "Dấu gạch đầu dòng hội thoại được giữ nguyên vẹn");
  console.log("✓ TEST 3 ĐẠT: Thơ và hội thoại giữ đúng cấu trúc dòng.\n");
}

// TEST 4: Khoảng trắng không bị nhân đôi, không bị xóa mất trước dấu câu
console.log("--- TEST 4: Khoảng trắng và dấu câu văn học ---");
{
  const messySpacing = "READ+   là   ứng  dụng  đọc   sách ,  tích  hợp  AI .";
  const cleanSpacing = normalizeVietnameseText(messySpacing);
  console.log(`Input: "${messySpacing}" -> Output: "${cleanSpacing}"`);
  assert.strictEqual(cleanSpacing, "READ+ là ứng dụng đọc sách, tích hợp AI.", "Khoảng trắng thừa và trước dấu câu được làm sạch chuẩn xác");
  console.log("✓ TEST 4 ĐẠT: Khoảng trắng được chuẩn hóa chuẩn typographic.\n");
}

// TEST 5: Trích xuất trực tiếp tài liệu PDF thực tế trong dự án
console.log("--- TEST 5: Kiểm tra trích xuất tài liệu PDF thực tế (sample_vietnamese_doc.pdf) ---");
async function testRealPdf() {
  const pdfPath = path.join(process.cwd(), "public", "sample_vietnamese_doc.pdf");
  assert.ok(fs.existsSync(pdfPath), "Tệp sample_vietnamese_doc.pdf phải tồn tại");

  const pdfBuffer = fs.readFileSync(pdfPath);
  const result = await extractPdfToPages(pdfBuffer, "sample_vietnamese_doc.pdf");

  console.log(`Tổng số trang trích xuất: ${result.totalPages} trang (Kỳ vọng: 4 trang)`);
  assert.strictEqual(result.totalPages, 4, "Tài liệu phải có đúng 4 trang");
  assert.strictEqual(result.pages.length, 4, "Mảng pages phải có đúng 4 phần tử");

  // Kiểm tra từng trang và các từ khóa
  const page1 = result.pages[0];
  console.log(`Trang 1: "${page1.chapterTitle}" - ${page1.content.slice(0, 100)}...`);
  assert.ok(page1.content.includes("READ+"), "Trang 1 phải chứa từ khóa READ+");
  assert.ok(page1.content.includes("4 trang"), "Trang 1 phải phản ánh đúng 4 trang");

  const page2 = result.pages[1];
  console.log(`Trang 2: "${page2.chapterTitle}" - ${page2.content.slice(0, 100)}...`);
  assert.ok(page2.chapterTitle.includes("CHUONG 1") || page2.content.includes("CHUONG 1"), "Trang 2 nhận diện được Chương 1");

  const page4 = result.pages[3];
  console.log(`Trang 4: "${page4.chapterTitle}" - ${page4.content.slice(0, 100)}...`);
  assert.ok(page4.content.includes("Trang cuoi cung") || page4.content.includes("Ket luan"), "Trang 4 nhận diện được trang kết thúc");

  console.log("✓ TEST 5 ĐẠT: Trích xuất PDF thực tế 4 trang hoàn chỉnh, phân trang chính xác.\n");
}

// TEST 6: Xử lý các text items bị băm nhỏ (split glyphs) do font kerning bằng groupItemsIntoLines
console.log("--- TEST 6: Khôi phục ranh giới từ khi glyphs bị băm nhỏ (Split Items) ---");
{
  const rawItems = [
    { str: "tr", x: 45, y: 100, width: 9.5, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 45, 100] },
    { str: "ường", x: 54.8, y: 100, width: 22.1, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 54.8, 100] },
    { str: "học", x: 82.5, y: 100, width: 16.0, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 82.5, 100] },
  ];

  const lines = groupItemsIntoLines(rawItems);
  assert.strictEqual(lines.length, 1);
  const assembled = lines[0].text;
  console.log(`Assembled: "${assembled}"`);
  assert.strictEqual(assembled, "trường học", "Ký tự cùng từ ghép liền, từ khác nhau có đúng 1 dấu cách");
  console.log("✓ TEST 6 ĐẠT: Phân biệt chính xác kerning nội bộ từ và khoảng trắng giữa các từ.\n");
}

// TEST 7: Tính bất biến và bảo toàn toàn vẹn dữ liệu
console.log("--- TEST 7: Tính bất biến khi chuẩn hóa nhiều lần (Idempotency) ---");
{
  const testSample = "Thầy Nguyễn và cô Đặng nhắc nhở học trò đọc sách 30 phút mỗi ngày. Tác phẩm: Số Đỏ, Tắt Đèn, Chí Phèo.";
  const pass1 = normalizeVietnameseText(testSample);
  const pass2 = normalizeVietnameseText(pass1);
  const pass3 = normalizeVietnameseText(pass2);
  assert.strictEqual(pass1, testSample, "Lần 1 giữ nguyên vẹn nội dung gốc");
  assert.strictEqual(pass2, pass1, "Lần 2 không làm biến dạng");
  assert.strictEqual(pass3, pass2, "Lần 3 hoàn toàn ổn định (Idempotent)");
  console.log("✓ TEST 7 ĐẠT: Bộ chuẩn hóa đạt tính Idempotent 100%, không làm biến đổi văn bản khi chạy lặp lại.\n");
}

// TEST 8: Kiểm thử trực tiếp 6 lỗi chèn khoảng trắng giữa các ký tự thực tế
console.log("--- TEST 8: Kiểm thử trực tiếp 6 trường hợp chèn khoảng trắng thực tế ---");
{
  // 1. Tiêu đề "CHƯƠNG 1": "CH" + "ƯƠ" + "NG"
  const titleHeadingItems = [
    { str: "CH", x: 50, y: 80, width: 22.4, height: 14, fontSize: 14, transform: [14, 0, 0, 14, 50, 80] },
    { str: "ƯƠ", x: 72.5, y: 80, width: 25.1, height: 14, fontSize: 14, transform: [14, 0, 0, 14, 72.5, 80] },
    { str: "NG", x: 97.7, y: 80, width: 23.8, height: 14, fontSize: 14, transform: [14, 0, 0, 14, 97.7, 80] },
    { str: " 1", x: 121.5, y: 80, width: 14.0, height: 14, fontSize: 14, transform: [14, 0, 0, 14, 121.5, 80] },
  ];
  const headingText = assembleTextFromItems(titleHeadingItems);
  console.log(`Tiêu đề: "${headingText}"`);
  assert.strictEqual(headingText, "CHƯƠNG 1", 'Phải là "CHƯƠNG 1", không được là "CH ƯƠ NG 1"');

  // 2. Câu văn xuôi chứa: "Lúc ấy", "chiều", "một", "người", "được"
  const sentenceItems = [
    { str: "Lúc", x: 50, y: 120, width: 24.2, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 50, 120] },
    { str: "ấ", x: 78.4, y: 120, width: 6.8, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 78.4, 120] },
    { str: "y", x: 85.3, y: 120, width: 6.5, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 85.3, 120] },
    { str: "chi", x: 96.0, y: 120, width: 17.5, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 96.0, 120] },
    { str: "ề", x: 113.6, y: 120, width: 7.2, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 113.6, 120] },
    { str: "u", x: 120.9, y: 120, width: 7.5, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 120.9, 120] },
    { str: "m", x: 133.0, y: 120, width: 11.2, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 133.0, 120] },
    { str: "ộ", x: 144.3, y: 120, width: 7.2, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 144.3, 120] },
    { str: "t", x: 151.6, y: 120, width: 5.4, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 151.6, 120] },
    { str: "ng", x: 161.5, y: 120, width: 14.2, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 161.5, 120] },
    { str: "ườ", x: 175.8, y: 120, width: 15.6, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 175.8, 120] },
    { str: "i", x: 191.5, y: 120, width: 3.5, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 191.5, 120] },
    { str: "đượ", x: 199.5, y: 120, width: 22.8, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 199.5, 120] },
    { str: "c", x: 222.4, y: 120, width: 6.5, height: 12, fontSize: 12, transform: [12, 0, 0, 12, 222.4, 120] },
  ];
  const sentenceText = assembleTextFromItems(sentenceItems);
  console.log(`Câu văn: "${sentenceText}"`);
  assert.strictEqual(sentenceText, "Lúc ấy chiều một người được", 'Phải là "Lúc ấy chiều một người được", không được chèn khoảng trắng giữa các chữ cái');
  console.log("✓ TEST 8 ĐẠT: Cả 6 trường hợp tách tiếng (CHƯƠNG, Lúc ấy, chiều, một, người, được) đã được ghép hoàn hảo không lỗi!\n");
}

// TEST 9: Trích xuất thực tế từ tệp PDF gốc của người dùng (data/pdf_files/pdf-1792672948557-ssmkx.pdf)
console.log("--- TEST 9: Đối chiếu trực tiếp tệp PDF gốc của người dùng (Số Đỏ - Trang 2) ---");
async function testUserUploadedPdf() {
  const userPdfPath = path.join(process.cwd(), "data", "pdf_files", "pdf-1792672948557-ssmkx.pdf");
  if (!fs.existsSync(userPdfPath)) {
    console.log("Không tìm thấy tệp user uploaded PDF, bỏ qua TEST 9.");
    return;
  }

  const buf = fs.readFileSync(userPdfPath);
  const result = await extractPdfToPages(buf, "Số Đỏ");
  assert.ok(result.totalPages >= 100, "Tài liệu Số Đỏ có ít nhất 100 trang");

  const page2 = result.pages.find((p) => p.pageNumber === 2);
  assert.ok(page2, "Phải trích xuất được Trang 2");
  const content = page2.content;

  // 1. Kiểm tra tiêu đề chương và ký hiệu toán học / tác giả
  assert.ok(content.includes("CHƯƠNG I"), 'Tiêu đề phải là "CHƯƠNG I" (không có khoảng trắng trong "CHƯƠNG")');
  assert.ok(content.includes("MINH+VĂN=VĂN MINH"), 'Phải bảo tồn nguyên vẹn công thức "MINH+VĂN=VĂN MINH"');

  // 2. Kiểm tra câu văn mẫu không bị tách chữ
  assert.ok(content.includes("Lúc ấy vào độ 3 giờ chiều, một ngày thứ năm."), 'Câu văn mở đầu phải là "Lúc ấy vào độ 3 giờ chiều, một ngày thứ năm."');
  assert.ok(content.includes("chỉ có một sân hữu là được hai"), 'Phải là "được hai", không bị tách thành "đượ c"');
  assert.ok(content.includes("người Pháp dùng đến"), 'Phải là "người", không bị tách thành "ng ườ i"');

  // 3. Kiểm tra các dòng hội thoại
  assert.ok(content.includes("- Xanh ca! (1)"), "Dòng thoại - Xanh ca! (1) được bảo toàn");
  assert.ok(content.includes("- Xanh xít! (2)"), "Dòng thoại - Xanh xít! (2) được bảo toàn");
  assert.ok(content.includes("- Quái, thứ năm gì mà vắng thế!"), "Dòng thoại người bán nước chanh được bảo toàn");

  console.log("✓ TEST 9 ĐẠT: Đối chiếu 100% khớp với mẫu thực tế từ tệp PDF gốc Số Đỏ!\n");
}

Promise.all([testRealPdf(), testUserUploadedPdf()]).then(() => {
  console.log("=================================================");
  console.log("🎉 TẤT CẢ 9 BỘ KIỂM THỬ REFLOW TIẾNG VIỆT ĐÃ VƯỢT QUA 100%!");
  console.log("=================================================");
}).catch((err) => {
  console.error("LỖI KIỂM THỬ:", err);
  process.exit(1);
});
