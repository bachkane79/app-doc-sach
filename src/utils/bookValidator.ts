/**
 * Bộ quy tắc kiểm định khắt khe phát hiện tài liệu KHÔNG PHẢI SÁCH
 * Ngăn chặn tuyệt đối việc đề thi, bài tập, slide, hóa đơn bị gắn bìa và hiển thị như sách thật.
 */

export interface NonBookDetectionResult {
  isNonBook: boolean;
  category?: string;
  reason?: string;
}

export function detectNonBookContent(fileName: string, sampleText: string): NonBookDetectionResult {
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
      // Trường hợp ngoại lệ hiếm hoi: Sách chuyên khảo tuyển tập đã xuất bản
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

  // 5. Tài liệu hướng dẫn sử dụng thiết bị (manual)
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
