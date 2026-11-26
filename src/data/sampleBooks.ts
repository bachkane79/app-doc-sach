import { Book } from "../types";
import { SO_DO_FULL_CHAPTERS } from "./soDoText";
import { TAT_DEN_FULL_CHAPTERS } from "./tatDenText";
import { SCHOOL_LIBRARY_BOOKS_SEED } from "./defaultBooks";

const OWNER_PDF_DEFAULT_BOOKS: Book[] = [
  {
    id: "so-do-vu-trong-phung",
    title: "Số Đỏ",
    author: "Vũ Trọng Phụng",
    category: "Văn học Việt Nam",
    coverUrl: "/covers/so-do.jpg",
    fileUrl: "/books/so-do.pdf",
    description:
      "Tiểu thuyết châm biếm kiệt xuất của nhà văn Vũ Trọng Phụng (1936), phản ánh hiện thực xã hội Việt Nam thời kỳ Âu hóa. Tích hợp sẵn tệp PDF nguyên bản và toàn văn 20 hồi.",
    totalPages: SO_DO_FULL_CHAPTERS.length,
    currentPage: 1,
    progressPercentage: 0,
    fileType: "pdf",
    sourceType: "uploaded_pdf",
    isUnabridged: true,
    isVerifiedAuthentic: true,
    verificationSource: "Tệp PDF gốc do Chủ sở hữu cấu hình (/books/so-do.pdf)",
    completenessScore: "100% Toàn văn PDF & 20 Hồi nguyên tác",
    originalSource: "Kho Sách PDF Gốc Mặc Định (/books/so-do.pdf)",
    totalWords: 28600,
    lastReadAt: "Chưa đọc",
    copyrightStatus: "free_public_domain",
    isLibraryBook: false,
    status: "AVAILABLE",
    borrowerName: null,
    borrowedAt: null,
    dueDate: null,
    pages: SO_DO_FULL_CHAPTERS,
  },
  {
    id: "tat-den-ngo-tat-to",
    title: "Tắt Đèn",
    author: "Ngô Tất Tố",
    category: "Văn học Việt Nam",
    coverUrl: "/covers/tat-den.jpg",
    fileUrl: "/books/tat-den.pdf",
    description:
      "Tác phẩm hiện thực xuất sắc của nhà văn Ngô Tất Tố (1939) viết về người nông dân Việt Nam trước Cách mạng tháng Tám trong mùa sưu thuế khốc liệt. Tích hợp sẵn tệp PDF nguyên bản.",
    totalPages: TAT_DEN_FULL_CHAPTERS.length,
    currentPage: 1,
    progressPercentage: 0,
    fileType: "pdf",
    sourceType: "uploaded_pdf",
    isUnabridged: true,
    isVerifiedAuthentic: true,
    verificationSource: "Tệp PDF gốc do Chủ sở hữu cấu hình (/books/tat-den.pdf)",
    completenessScore: "100% Toàn văn PDF & 8 Hồi nguyên tác",
    originalSource: "Kho Sách PDF Gốc Mặc Định (/books/tat-den.pdf)",
    totalWords: 12500,
    lastReadAt: "Chưa đọc",
    copyrightStatus: "free_public_domain",
    isLibraryBook: false,
    status: "AVAILABLE",
    borrowerName: null,
    borrowedAt: null,
    dueDate: null,
    pages: TAT_DEN_FULL_CHAPTERS,
  },
];

export const SCHOOL_LIBRARY_DEFAULT_BOOKS: Book[] = SCHOOL_LIBRARY_BOOKS_SEED.map((item) => ({
  id: item.id,
  title: item.title,
  author: item.author,
  category: item.category,
  coverUrl:
    item.coverUrl ||
    "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=600",
  description: item.description,
  isLibraryBook: true,
  status: (item.status as "AVAILABLE" | "BORROWED") || "AVAILABLE",
  borrowerName: item.borrowerName ?? null,
  borrowedAt: item.borrowedAt ?? null,
  dueDate: item.dueDate ?? null,
  totalPages: 1,
  currentPage: 1,
  progressPercentage: 0,
  fileType: "builtin",
  sourceType: "builtin",
  isUnabridged: false,
  isVerifiedAuthentic: true,
  copyrightStatus: "copyrighted",
  contentKind: "summary",
  copyrightNotice:
    "Sách bản quyền lưu hành dưới dạng sách giấy tại Thư viện trường. READ+ chỉ hiển thị lời giới thiệu hợp pháp và hỗ trợ theo dõi trạng thái mượn – trả sách vật lý, không lưu trữ tệp PDF đọc toàn văn.",
  lastReadAt: "Mượn tại thư viện trường",
  pages: [
    {
      pageNumber: 1,
      chapterTitle: `Giới thiệu & Cảm nhận hợp pháp: ${item.title}`,
      content: `${item.description}\n\n---\n\n📚 THÔNG TIN BẢN QUYỀN & MƯỢN SÁCH VẬT LÝ:\nTác phẩm "${item.title}" của tác giả ${item.author} là sách có bản quyền được trang bị tại Thư viện trường.\nNhằm tôn trọng Luật Sở hữu trí tuệ, hệ thống READ+ không đăng tải tệp PDF toàn văn trực tuyến đối với cuốn sách này. Học sinh vui lòng kiểm tra trạng thái "Sách đang có sẵn tại thư viện trường" ở khung bên cạnh và đến trực tiếp Thư viện trường để đăng ký mượn sách giấy (thời hạn mượn tối đa 14 ngày).`,
    },
  ],
}));

export const INITIAL_BOOKS: Book[] = [
  ...OWNER_PDF_DEFAULT_BOOKS.map((book) => {
    const fullText = (book.pages || [])
      .map((p) => (p.chapterTitle ? `${p.chapterTitle}\n\n` : "") + p.content)
      .join("\n\n---\n\n");
    return {
      ...book,
      contentOrigin: "source_file" as const,
      originalText: book.originalText || fullText,
      completeness: "verified_full" as const,
    };
  }),
  ...SCHOOL_LIBRARY_DEFAULT_BOOKS,
];

