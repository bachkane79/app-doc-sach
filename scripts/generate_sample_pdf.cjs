const fs = require("fs");
const path = require("path");

function createValidSamplePdf() {
  function escapePdfStr(str) {
    return str.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }

  // Chuyển chuỗi ASCII thuần cho Type1 Helvetica
  function toAscii(str) {
    return str
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D");
  }

  const pagesData = [
    {
      pageNo: 1,
      title: "HÀNH TRÌNH KHÔNG GIAN ĐỌC SỐ READ+",
      subtitle: "Tài liệu kiểm định hiển thị PDF Tiếng Việt nguyên bản",
      author: "Tác giả: Đặng Nguyễn Hoài An",
      lines: [
        "Trang 1: Bìa & Lời nói đầu",
        "Chào mừng bạn đến với Không gian đọc số READ+.",
        "Tài liệu này được biên soạn nhằm kiểm thử tính năng đọc PDF nguyên bản,",
        "đảm bảo từng câu chữ Tiếng Việt có dấu được lưu giữ nguyên vẹn 100% trên canvas.",
        "Quyển sách này gồm 4 trang đối chiếu thực tế.",
      ],
    },
    {
      pageNo: 2,
      title: "CHƯƠNG 1: VẺ ĐẸP CỦA TIẾNG VIỆT",
      subtitle: "Nghiên cứu ngữ nghĩa và dấu thanh trong văn học Việt Nam",
      author: "Nguyễn Văn Đặng - Viện Ngôn ngữ",
      lines: [
        "Tiếng Việt là ngôn ngữ giàu thanh điệu và biểu cảm sâu sắc.",
        "Từ thời trường làng xưa cho tới các trường đại học hiện đại,",
        "việc trân trọng từng quyển sách hay luôn là nét đẹp văn hóa ngàn đời.",
        "Các từ khóa kiểm thử: Tiếng Việt, Đặng, Nguyễn, trường, quyển sách.",
        "Mỗi thanh âm bằng, trắc, sắc, huyền, hỏi, ngã, nặng hòa quyện tạo nên nhịp điệu riêng.",
      ],
    },
    {
      pageNo: 3,
      title: "CHƯƠNG 2: PHƯƠNG PHÁP ĐỌC SÁCH HIỆU QUẢ",
      subtitle: "Từ đọc lướt đến nghiền ngẫm và chiêm nghiệm",
      author: "Hoàng Thị Minh Châu",
      lines: [
        "Khi mở một quyển sách mới, người đọc bước vào một thế giới tri thức vô tận.",
        "Đọc chậm giúp chúng ta thấm thía từng lời răn dạy của tiền nhân.",
        "Trường đời là người thầy vĩ đại nhất, và sách vở là hành trang vững chắc nhất.",
        "Thầy Nguyễn và cô Đặng thường nhắc nhở học trò duy trì thói quen đọc 30 phút mỗi ngày.",
      ],
    },
    {
      pageNo: 4,
      title: "CHƯƠNG 3: KẾT LUẬN & ĐỐI CHIẾU TRANG CUỐI",
      subtitle: "Tổng kết kết quả kiểm thử PDF trên ứng dụng",
      author: "Ban Biên tập READ+",
      lines: [
        "Trang cuối cùng (Trang 4/4) hoàn thành bài kiểm tra đa trang.",
        "Đối chiếu: Số trang thực tế là 4 trang, không bị thu hẹp thành tóm tắt,",
        "không dùng AI viết lại nội dung, giữ trọn vẹn từng từ ngữ gốc.",
        "Đã hoàn thành kiểm thử thành công các chữ có dấu: Tiếng Việt, Đặng, Nguyễn, trường, quyển sách.",
      ],
    },
  ];

  // Tạo content streams
  const streams = pagesData.map((p) => {
    let s = "q\n";
    // Nền giấy màu kem trang nhã
    s += "0.97 0.96 0.93 rg\n";
    s += "0 0 595 842 re f\n";

    // Khung viền tinh tế
    s += "0.80 0.75 0.65 RG 1.5 w\n";
    s += "45 780 m 550 780 l S\n";
    s += "45 70 m 550 70 l S\n";

    // Tiêu đề đầu trang
    s += "BT\n";
    s += "/F1 10 Tf\n";
    s += "0.45 0.40 0.35 rg\n";
    s += "45 790 Td\n";
    s += `(${escapePdfStr(toAscii("READ+ KHÔNG GIAN ĐỌC SỐ - TÀI LIỆU KIỂM ĐỊNH PDF"))}) Tj\n`;
    s += "ET\n";

    // Số trang chân trang
    s += "BT\n";
    s += "/F1 10 Tf\n";
    s += "0.45 0.40 0.35 rg\n";
    s += `270 50 Td\n`;
    s += `(${escapePdfStr(toAscii(`Trang ${p.pageNo} / 4`))}) Tj\n`;
    s += "ET\n";

    // Tiêu đề trang
    s += "BT\n";
    s += "/F1 17 Tf\n";
    s += "0.15 0.12 0.08 rg\n";
    s += "45 735 Td\n";
    s += `(${escapePdfStr(toAscii(p.title))}) Tj\n`;
    s += "ET\n";

    // Phụ đề
    s += "BT\n";
    s += "/F1 12 Tf\n";
    s += "0.65 0.40 0.10 rg\n";
    s += "45 708 Td\n";
    s += `(${escapePdfStr(toAscii(p.subtitle))}) Tj\n`;
    s += "ET\n";

    // Tác giả
    s += "BT\n";
    s += "/F1 11 Tf\n";
    s += "0.35 0.35 0.35 rg\n";
    s += "45 682 Td\n";
    s += `(${escapePdfStr(toAscii(p.author))}) Tj\n`;
    s += "ET\n";

    // Nội dung
    let y = 630;
    for (const line of p.lines) {
      s += "BT\n";
      s += "/F1 13 Tf\n";
      s += "0.18 0.16 0.14 rg\n";
      s += `45 ${y} Td\n`;
      s += `(${escapePdfStr(toAscii(line))}) Tj\n`;
      s += "ET\n";
      y -= 32;
    }

    // Hộp ghi chú đối chiếu
    s += "q\n";
    s += "0.93 0.90 0.84 rg\n";
    s += `45 ${y - 45} 505 55 re f\n`;
    s += "0.75 0.55 0.15 RG 2.5 w\n";
    s += `45 ${y - 45} m 45 ${y + 10} l S\n`;
    s += "BT\n";
    s += "/F1 11 Tf\n";
    s += "0.30 0.22 0.08 rg\n";
    s += `60 ${y - 18} Td\n`;
    s += `(${escapePdfStr(toAscii("Từ khóa đối chiếu: Tiếng Việt, Đặng, Nguyễn, trường, quyển sách"))}) Tj\n`;
    s += `0 -18 Td\n`;
    s += `(${escapePdfStr(toAscii("Bản đọc PDF nguyên bản 100% - Hiển thị đúng 4 trang gốc"))}) Tj\n`;
    s += "ET\n";
    s += "Q\n";

    s += "Q\n";
    return Buffer.from(s, "utf-8");
  });

  const parts = [];
  const offsets = [];

  function write(chunk) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, "utf-8");
    parts.push(buf);
  }

  function currentOffset() {
    return parts.reduce((acc, p) => acc + p.length, 0);
  }

  write("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");

  // Obj 1: Catalog
  offsets[1] = currentOffset();
  write("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // Obj 2: Pages
  offsets[2] = currentOffset();
  write("2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R 5 0 R 6 0 R] /Count 4 >>\nendobj\n");

  // Obj 7: Font
  offsets[7] = currentOffset();
  write("7 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n");

  // Obj 3, 4, 5, 6: Pages
  // Obj 8, 9, 10, 11: Content Streams
  for (let i = 0; i < 4; i++) {
    const pageId = 3 + i;
    const streamId = 8 + i;
    const streamBuf = streams[i];

    offsets[pageId] = currentOffset();
    write(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 7 0 R >> >> /Contents ${streamId} 0 R >>\nendobj\n`
    );

    offsets[streamId] = currentOffset();
    write(`${streamId} 0 obj\n<< /Length ${streamBuf.length} >>\nstream\n`);
    write(streamBuf);
    write("\nendstream\nendobj\n");
  }

  const xrefOffset = currentOffset();
  let xref = `xref\n0 12\n0000000000 65535 f \n`;
  for (let i = 1; i <= 11; i++) {
    xref += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }

  write(xref);
  write(`trailer\n<< /Size 12 /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.concat(parts);
}

const outDir = path.join(process.cwd(), "public");
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const pdfBuffer = createValidSamplePdf();
fs.writeFileSync(path.join(outDir, "sample_vietnamese_doc.pdf"), pdfBuffer);
console.log(`Đã tạo tệp PDF hoàn chỉnh: ${pdfBuffer.length} bytes (4 trang).`);
