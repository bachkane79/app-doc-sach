import { TerminologyItem } from "../types";

export const DEFAULT_BOOK_GLOSSARIES: TerminologyItem[] = [
  // --- SỐ ĐỎ (Vũ Trọng Phụng) ---
  {
    id: "term-so-do-au-hoa",
    term: "Âu hóa",
    category: "văn học",
    etymology: "Gốc Hán-Việt: Âu (Châu Âu) + Hóa (biến đổi theo). Chỉ phong trào bắt chước lối sống phương Tây.",
    definition: "Phong trào phỏng theo lối sống, cách ăn mặc, tư tưởng và thói quen sinh hoạt phương Tây (Pháp) trong xã hội thành thị Việt Nam đầu thế kỷ 20.",
    contextUsage: "Trong tác phẩm 'Số Đỏ', Vũ Trọng Phụng dùng thuật ngữ 'Âu hóa' với giọng điệu trào phúng sâu cay nhằm đả kích lối học đòi lố lăng, kệch cỡm của tầng lớp thượng lưu thành thị, tiêu biểu là tiệm may Âu hóa của vợ chồng Văn Minh.",
    exampleSentence: "Phong trào Âu hóa nửa mùa lúc bấy giờ đã tạo nên những bi kịch dở khóc dở cười cho các gia đình tiểu tư sản.",
    synonyms: ["Tây hóa", "Tân thời", "Hiện đại hóa nửa mùa"],
    bookId: "so-do",
    bookTitle: "Số Đỏ"
  },
  {
    id: "term-so-do-trao-phung",
    term: "Trào phúng",
    category: "nghệ thuật",
    etymology: "Gốc Hán-Việt: Trào (chế giễu, cười cợt) + Phúng (mỉa mai khuyên răn kín đáo).",
    definition: "Bút pháp nghệ thuật văn học dùng tiếng cười châm biếm, mỉa mai, thậm xưng để vạch trần cái xấu xa, vô lý, đồi bại của một hiện tượng hay một lớp người trong xã hội.",
    contextUsage: "Là linh hồn nghệ thuật của kiệt tác 'Số Đỏ', biến đám tang cụ Cố Tổ thành đỉnh cao trào phúng 'Hạnh phúc của một tang gia'.",
    exampleSentence: "Ngòi bút trào phúng bậc thầy của Vũ Trọng Phụng đã lột trần bộ mặt đạo đức giả của giới thượng lưu Hà thành.",
    synonyms: ["Châm biếm", "Hài hước châm chích", "Mỉa mai"],
    bookId: "so-do",
    bookTitle: "Số Đỏ"
  },
  {
    id: "term-so-do-cho-deu",
    term: "Xã hội chó đểu",
    category: "văn học",
    etymology: "Cụm từ cửa miệng hiện sinh mang tính đả phá mạnh mẽ của Vũ Trọng Phụng.",
    definition: "Khái niệm khái quát toàn bộ hiện thực xã hội kim tiền, nơi danh dự, luân thường đạo lý và nhân phẩm bị chà đạp; kẻ lưu manh vô lại lại được tôn vinh làm bậc cứu tinh.",
    contextUsage: "Vũ Trọng Phụng khắc họa một xã hội đảo điên, nơi một tên nhặt bóng quần vợt (Xuân Tóc Đỏ) bỗng chốc trở thành 'anh hùng cứu quốc'.",
    exampleSentence: "Tiếng cười đắng cay trong tiểu thuyết bắt nguồn từ nỗi phẫn uất trước một xã hội chó đểu.",
    synonyms: ["Xã hội đảo điên", "Xã hội kim tiền", "Hỗn loạn luân lý"],
    bookId: "so-do",
    bookTitle: "Số Đỏ"
  },

  // --- CHÍ PHÈO (Nam Cao) ---
  {
    id: "term-chi-pheo-tha-hoa",
    term: "Tha hóa",
    category: "triết học",
    etymology: "Gốc Hán-Việt: Tha (khác đi, tha nhân) + Hóa (biến chuyển). Trong triết học chỉ sự biến chất đánh mất bản thể gốc.",
    definition: "Hiện tượng con người bị biến đổi theo chiều hướng suy thoái cả về nhân hình lẫn nhân tính do hoàn cảnh nghiệt ngã, sự áp bức bóc lột và tệ nạn xã hội.",
    contextUsage: "Chí Phèo từ một anh canh điền lương thiện, hiền lành như đất sau khi bị Bá Kiến vu oan đẩy vào tù đã bị nhà tù thực dân tha hóa thành một con quỷ dữ của làng Vũ Đại chuyên rạch mặt ăn vạ.",
    exampleSentence: "Quá trình tha hóa của nhân vật Chí Phèo là bản cáo trạng đanh thép tố cáo chế độ phong kiến thực dân tàn bạo.",
    synonyms: ["Biến chất", "Thoái hóa", "Mất nhân tính"],
    bookId: "chi-pheo",
    bookTitle: "Chí Phèo"
  },
  {
    id: "term-chi-pheo-luong-thien",
    term: "Lương thiện",
    category: "triết học",
    etymology: "Gốc Hán-Việt: Lương (tốt đẹp, thanh sạch) + Thiện (lành, có đức hạnh).",
    definition: "Phẩm chất đạo đức trong sạch, ngay thẳng, không làm điều ác, biết yêu thương và sống hòa hợp với mọi người.",
    contextUsage: "Câu nói 'Ai cho tao lương thiện?' của Chí Phèo ở cuối truyện là tiếng kêu xé lòng biểu tượng cho bi kịch bị cự tuyệt quyền làm người của người nông dân.",
    exampleSentence: "Khát khao trở về con đường lương thiện đã trỗi dậy mãnh liệt trong Chí Phèo sau khi gặp Thị Nở và nếm hương vị bát cháo hành.",
    synonyms: ["Hiền lành", "Chân chính", "Thánh thiện"],
    bookId: "chi-pheo",
    bookTitle: "Chí Phèo"
  },
  {
    id: "term-chi-pheo-rach-mat-an-va",
    term: "Rạch mặt ăn vạ",
    category: "thành ngữ",
    etymology: "Hiện tượng xã hội có thật ở nông thôn miền Bắc trước năm 1945.",
    definition: "Hành động tự hủy hoại thân thể (lấy mảnh chai rạch mặt chảy máu) rồi la làng, đe dọa người khác nhằm tống tiền hoặc đòi quyền lợi bất chính.",
    contextUsage: "Phương thức sinh tồn cay đắng và cùng quẫn của Chí Phèo khi trở thành tay sai dưới trướng cụ Bá Kiến.",
    exampleSentence: "Mỗi lần say rượu, hắn lại đến cổng nhà Bá Kiến đập đầu rạch mặt ăn vạ đòi tiền uống rượu.",
    synonyms: ["Làm mình làm mẩy", "Tống tiền bằng bạo lực tự thân"],
    bookId: "chi-pheo",
    bookTitle: "Chí Phèo"
  },

  // --- TẮT ĐÈN (Ngô Tất Tố) ---
  {
    id: "term-tat-den-tien-suu",
    term: "Tiền sưu (Thuế thân)",
    category: "lịch sử",
    etymology: "Sưu (sưu dịch, lao dịch bắt buộc) + Thuế (khoản nộp ngân khố).",
    definition: "Một thứ thuế đánh trực tiếp vào đầu mỗi người đàn ông trong độ tuổi lao động dưới thời Pháp thuộc, kể cả người nghèo đói cùng cực hoặc vừa qua đời trong năm.",
    contextUsage: "Khoản tiền sưu oan nghiệt cho anh Dậu và người em chồng đã chết (Hợi) là động cơ thúc đẩy tấn bi kịch chị Dậu phải bán con, bán chó và chịu nhục hình.",
    exampleSentence: "Vụ thuế sưu hàng năm là nỗi kinh hoàng giáng xuống đầu mọi gia đình nông dân bần hàn.",
    synonyms: ["Thuế đinh", "Thuế thân", "Sưu dịch"],
    bookId: "tat-den",
    bookTitle: "Tắt Đèn"
  },
  {
    id: "term-tat-den-cung-dinh",
    term: "Cùng đinh",
    category: "lịch sử",
    etymology: "Gốc Hán-Việt: Cùng (nghèo kiệt cùng, tột bậc) + Đinh (người đàn ông trong làng chịu thuế).",
    definition: "Tầng lớp nông dân nghèo khổ nhất ở nông thôn xưa, không có ruộng đất, không tài sản, thường xuyên chịu sự áp bức nặng nề nhất của cường hào địa phương.",
    contextUsage: "Gia đình chị Dậu thuộc diện cùng đinh bậc nhất của làng Đông Xá, không có nổi hai đồng bạc nộp thuế.",
    exampleSentence: "Những người cùng đinh trong làng phải bán đến manh áo cuối cùng khi vụ thuế kéo đến.",
    synonyms: ["Bần nông", "Dân nghèo khổ", "Vô sản nông thôn"],
    bookId: "tat-den",
    bookTitle: "Tắt Đèn"
  },

  // --- DẾ MÈN PHIÊU LƯU KÝ (Tô Hoài) ---
  {
    id: "term-de-men-an-xoi-o-thi",
    term: "Ăn xổi ở thì",
    category: "thành ngữ",
    etymology: "Thành ngữ dân gian Việt Nam: Ăn xổi (ăn đồ muối dưa chưa kỹ, tạm bợ) + Ở thì (ở theo mùa, tạm bợ không tính kế dài lâu).",
    definition: "Lối sống tạm bợ, tùy tiện, chỉ thấy cái lợi trước mắt mà không có sự lo toan, chuẩn bị chu đáo cho tương lai lâu dài.",
    contextUsage: "Dế Mèn phê phán thói 'ăn xổi ở thì' của Dế Choắt khi đào tổ nông choèn, không có ngách phụ phòng thân dẫn đến cái chết thảm trước mỏ chị Cốc.",
    exampleSentence: "Lối sống ăn xổi ở thì sẽ dễ dàng đẩy con người vào thế bị động khi giông bão bất ngờ ập tới.",
    synonyms: ["Tạm bợ", "Nhất thời", "Thiển cận"],
    bookId: "de-men-phieu-luu-ky",
    bookTitle: "Dế Mèn Phiêu Lưu Ký"
  },
  {
    id: "term-de-men-bach-bo",
    term: "Đi bách bộ",
    category: "hán việt",
    etymology: "Gốc Hán-Việt: Bách (trăm) + Bộ (bước đi). Nghĩa gốc là đi dạo thong thả cả trăm bước.",
    definition: "Đi bộ dạo mát một cách nhàn nhã, thong thả, vừa đi vừa quan sát cảnh vật xung quanh mà không vội vã.",
    contextUsage: "Tô Hoài miêu tả Dế Mèn khi trở thành chàng thanh niên cường tráng thường 'đi bách bộ' với dáng vẻ uy nghi, tự đắc.",
    exampleSentence: "Mỗi buổi chiều buông xuống, ông cụ lại chậm rãi đi bách bộ quanh bờ hồ.",
    synonyms: ["Tản bộ", "Đi dạo", "Dạo bước"],
    bookId: "de-men-phieu-luu-ky",
    bookTitle: "Dế Mèn Phiêu Lưu Ký"
  },

  // --- HOÀNG TỬ BÉ (Antoine de Saint-Exupéry) ---
  {
    id: "term-hoang-tu-be-thuan-hoa",
    term: "Thuần hóa (Apprivoiser)",
    category: "triết học",
    etymology: "Dịch từ tiếng Pháp 'Apprivoiser'. Saint-Exupéry đã nâng từ ngữ huấn luyện động vật thành một khái niệm triết học nhân văn tuyệt đẹp.",
    definition: "Hành động kiên nhẫn tạo dựng mối ràng buộc tình cảm thiêng liêng, biến một đối tượng xa lạ thành người độc nhất vô nhị trên thế giới đối với trái tim mình.",
    contextUsage: "Con Cáo giải thích cho Hoàng Tử Bé: 'Nếu cậu thuần hóa tớ, thì hai chúng mình sẽ cần đến nhau. Cậu sẽ là duy nhất trên đời đối với tớ, và tớ sẽ là duy nhất trên đời đối với cậu'.",
    exampleSentence: "Tình bạn sâu sắc thực chất là hành trình hai tâm hồn kiên nhẫn thuần hóa lẫn nhau bằng sự quan tâm chân thành.",
    synonyms: ["Gắn kết tâm hồn", "Thiết lập ràng buộc yêu thương", "Cảm hóa"],
    bookId: "little-prince",
    bookTitle: "Hoàng Tử Bé"
  },
  {
    id: "term-hoang-tu-be-vo-hinh",
    term: "Cốt lõi vô hình đối với mắt trần",
    category: "triết học",
    etymology: "Bản gốc tiếng Pháp: 'L'essentiel est invisible pour les yeux'.",
    definition: "Chân lý triết học chỉ ra rằng những giá trị quan trọng nhất của cuộc đời (như tình yêu, sự thủy chung, vẻ đẹp tâm hồn) không thể đo lường bằng thị giác hay vật chất, mà chỉ cảm nhận được bằng trái tim.",
    contextUsage: "Bí mật mà con Cáo tặng Hoàng Tử Bé trước khi chia tay, giúp cậu nhận ra giá trị duy nhất của đóa hoa hồng nơi hành tinh xa xôi.",
    exampleSentence: "Khi nhìn nhận một con người, hãy nhớ rằng những điều cốt lõi nhất thường vô hình đối với mắt trần.",
    synonyms: ["Chân giá trị tâm hồn", "Vẻ đẹp vô hình", "Bản chất phi vật thể"],
    bookId: "little-prince",
    bookTitle: "Hoàng Tử Bé"
  },

  // --- ĐẮC NHÂN TÂM (Dale Carnegie) ---
  {
    id: "term-dac-nhan-tam-thau-cam",
    term: "Thấu cảm (Empathy)",
    category: "tâm lý",
    etymology: "Thấu (hiểu thấu suốt, xuyên qua) + Cảm (rung cảm, cảm nhận tâm tư).",
    definition: "Khả năng đặt mình trọn vẹn vào hoàn cảnh, cảm xúc và suy nghĩ của người khác để hiểu thấu những gì họ đang trải qua mà không vội phán xét.",
    contextUsage: "Dale Carnegie khẳng định thấu cảm là chìa khóa vàng mở khóa mọi cánh cửa giao tiếp và thuyết phục người khác.",
    exampleSentence: "Sự thấu cảm sâu sắc giúp xoa dịu những cơn giận dữ và tạo dựng niềm tin bền vững giữa các cộng sự.",
    synonyms: ["Đồng cảm", "Thấu hiểu", "Trắc ẩn"],
    bookId: "dac-nhan-tam",
    bookTitle: "Đắc Nhân Tâm"
  },
  {
    id: "term-dac-nhan-tam-dac-nhan-tam",
    term: "Đắc nhân tâm",
    category: "hán việt",
    etymology: "Gốc Hán-Việt: Đắc (thu phục, đạt được) + Nhân (người) + Tâm (trái tim, lòng dạ).",
    definition: "Nghệ thuật thu phục lòng người một cách chân thành và tự nhiên, khiến người khác yêu mến, tôn trọng và tin tưởng đi cùng mình.",
    contextUsage: "Nguyên lý trung tâm của cuốn sách: thu phục lòng người bằng tình yêu thương và sự tôn trọng chứ không bằng thủ thuật thao túng.",
    exampleSentence: "Muốn đắc nhân tâm, trước hết phải học cách tôn trọng lòng tự trọng của người khác.",
    synonyms: ["Thu phục lòng người", "Cảm hóa nhân tâm", "Chiếm trọn niềm tin"],
    bookId: "dac-nhan-tam",
    bookTitle: "Đắc Nhân Tâm"
  },

  // --- NHÀ GIẢ KIM (Paulo Coelho) ---
  {
    id: "term-nha-gia-kim-personal-legend",
    term: "Vận mệnh cá nhân (Personal Legend)",
    category: "triết học",
    etymology: "Thuật ngữ trung tâm được Paulo Coelho sáng tạo trong 'O Alquimista'.",
    definition: "Sứ mệnh hay ước mơ đích thực cao đẹp nhất mà mỗi con người sinh ra trên cõi đời này đều có bổn phận và khát khao phải khám phá và hoàn thành.",
    contextUsage: "Cậu bé chăn cừu Santiago quyết định rời bỏ đàn cừu thân quen để dấn thân vào hành trình vượt sa mạc tìm kho báu theo đuổi Vận mệnh cá nhân.",
    exampleSentence: "Khi bạn nỗ lực sống vì Vận mệnh cá nhân của mình, cuộc đời sẽ ngập tràn ý nghĩa và dấu chỉ dẫn đường.",
    synonyms: ["Sứ mệnh cuộc đời", "Thiên mệnh", "Lý tưởng sống"],
    bookId: "the-alchemist",
    bookTitle: "Nhà Giả Kim"
  },
  {
    id: "term-nha-gia-kim-dong-muu",
    term: "Vũ trụ đồng mưu hiệp lực",
    category: "triết học",
    etymology: "Câu danh ngôn kinh điển: 'When you want something, all the universe conspires in helping you to achieve it'.",
    definition: "Niềm tin vũ trụ học rằng khi một người thực sự khao khát bằng cả con tim và hành động kiên trì vì ước mơ của mình, mọi nguồn năng lượng và cơ duyên của đất trời sẽ chuyển dịch để hỗ trợ họ.",
    contextUsage: "Lời khuyên then chốt của Vua xứ Salem trao cho Santiago trước khi cậu bước chân vào sa mạc Sahara.",
    exampleSentence: "Đừng bao giờ từ bỏ ước mơ, bởi toàn bộ vũ trụ sẽ đồng mưu hiệp lực khi bạn kiên tâm tiến bước.",
    synonyms: ["Thuận theo thiên ý", "Cơ duyên tương trợ", "Quy luật hấp dẫn"],
    bookId: "the-alchemist",
    bookTitle: "Nhà Giả Kim"
  }
];

export function getGlossaryForBook(bookId: string): TerminologyItem[] {
  return DEFAULT_BOOK_GLOSSARIES.filter((item) => item.bookId === bookId);
}
