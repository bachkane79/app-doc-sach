import { Book, BookQuiz, QuizQuestion } from "../types";

export const BUILTIN_BOOK_QUIZZES: Record<string, BookQuiz> = {
  "de-men-phieu-luu-ky": {
    bookId: "de-men-phieu-luu-ky",
    bookTitle: "Dế Mèn Phiêu Lưu Ký",
    author: "Tô Hoài",
    timeLimitMinutes: 10,
    maxViolationsAllowed: 3,
    questions: [
      {
        id: "dm-1",
        question: "Trong Chương I, bài học đường đời đầu tiên cay đắng mà Dế Mèn phải trả giá bằng tính mạng của ai?",
        options: [
          "Dế Trũi - người bạn kết nghĩa chu du thiên hạ",
          "Dế Choắt - người bạn hàng xóm ốm yếu, gầy gò",
          "Xiến Tóc - võ sĩ cao ngạo bị mất một sợi râu",
          "Bọ Ngựa - thủ lĩnh kiêu căng vùng đầm lầy"
        ],
        correctAnswerIndex: 1,
        explanation: "Do thói ngông cuồng trêu chọc chị Cốc, Dế Mèn đã gián tiếp gây ra cái chết thương tâm cho Dế Choắt. Lời trăn trối của Choắt trở thành bài học khắc cốt ghi tâm đầu tiên của Mèn.",
        sourceChapter: "Chương I: Bài học đường đời đầu tiên"
      },
      {
        id: "dm-2",
        question: "Dế Choắt đã để lại lời khuyên trăn trối nào cho Dế Mèn trước khi nhắm mắt qua đời?",
        options: [
          "Phải rèn luyện đôi càng cho thật cứng cáp mới không bị kẻ khác bắt nạt.",
          "Ở đời có thói hung hăng bậy bạ, có óc mà không biết nghĩ, sớm muộn rồi cũng mang vạ vào mình.",
          "Hãy mau chóng rời khỏi đầm lầy này để tránh sự trả thù của chị Cốc.",
          "Đừng bao giờ tin tưởng bất kỳ ai ngoài chính bản thân mình."
        ],
        correctAnswerIndex: 1,
        explanation: "Dế Choắt khuyên: 'Ở đời mà có thói hung hăng bậy bạ, có óc mà không biết nghĩ, sớm muộn rồi cũng mang vạ vào mình đấy...', nhấn mạnh tầm quan trọng của sự thấu đáo và lòng nhân hậu.",
        sourceChapter: "Chương I: Bài học đường đời đầu tiên"
      },
      {
        id: "dm-3",
        question: "Người bạn tri kỷ kết nghĩa anh em cùng Dế Mèn vượt qua bao gian nan, chu du thiên hạ là ai?",
        options: [
          "Bọ Hung",
          "Dế Trũi",
          "Cào Cào",
          "Cà Cuống"
        ],
        correctAnswerIndex: 1,
        explanation: "Dế Trũi là người bạn trung kiên, nghĩa khí cùng Dế Mèn thề nguyền kết nghĩa 'tứ hải giai huynh đệ', vượt qua ngàn trùng gian nan.",
        sourceChapter: "Chương IV & V"
      },
      {
        id: "dm-4",
        question: "Lý tưởng cao đẹp và thông điệp nhân văn lớn nhất mà Dế Mèn cùng Dế Trũi hướng tới là gì?",
        options: [
          "Trở thành chúa tể muôn loài ở khắp đồng cỏ cỏ may.",
          "Tích trữ thật nhiều lương thực để sống an nhàn lúc về già.",
          "Muôn loài kết thành anh em bè bạn, cùng xây dựng thế giới hòa bình, không thù hận.",
          "Chinh phục loài người và trả thù lũ trẻ con đã nhốt mình vào lồng tre."
        ],
        correctAnswerIndex: 2,
        explanation: "Dế Mèn mong muốn đem lại một thế giới đại đồng cho loài vật: 'Muôn loài cùng là bạn hữu, xóa bỏ mọi hiềm khích chia rẽ, muôn nơi chung một nhà'.",
        sourceChapter: "Chương X: Kết thúc hành trình"
      },
      {
        id: "dm-5",
        question: "Ngoại hình chàng Dế Mèn lúc mới lớn được nhà văn Tô Hoài miêu tả với đặc điểm nổi bật nào?",
        options: [
          "Đôi cánh ngắn ngủn, mình gầy lêu nghêu, râu cụt một mẩu.",
          "Đôi càng mẫm bóng, vuốt cứng nhọn hoắt, râu uốn cong hùng dũng, đầu to bướng bỉnh.",
          "Toàn thân phủ lông xơ xác, màu da nhợt nhạt vì thiếu nắng.",
          "Thấp bé nhẹ cân nhưng đôi mắt tinh ranh như mắt chim cú mèo."
        ],
        correctAnswerIndex: 1,
        explanation: "Tô Hoài miêu tả Dế Mèn thanh niên tràn đầy sức sống: 'Đôi càng tôi mẫm bóng. Những chiếc vuốt ở chân, ở khoeo cứ cứng dần và nhọn hoắt... Sợi râu tôi dài và uốn cong một vẻ rất đỗi hùng dũng.'",
        sourceChapter: "Chương I"
      }
    ]
  },
  "chi-pheo-toan-van-goc": {
    bookId: "chi-pheo-toan-van-goc",
    bookTitle: "Chí Phèo",
    author: "Nam Cao",
    timeLimitMinutes: 10,
    maxViolationsAllowed: 3,
    questions: [
      {
        id: "cp-1",
        question: "Mở đầu kiệt tác, Chí Phèo bước đi trong trạng thái say rượu và cất tiếng chửi. Đối tượng đầu tiên hắn chửi là gì?",
        options: [
          "Chửi trời",
          "Chửi đời",
          "Chửi cả làng Vũ Đại",
          "Chửi đứa chết mẹ nào đẻ ra thân hắn"
        ],
        correctAnswerIndex: 0,
        explanation: "Trình tự tiếng chửi của Chí Phèo: Bắt đầu chửi trời, chửi đời, chửi cả làng Vũ Đại, chửi đứa nào không chửi nhau với hắn, và đau đớn nhất là chửi đứa chết mẹ nào đã đẻ ra hắn.",
        sourceChapter: "Đoạn mở đầu tác phẩm"
      },
      {
        id: "cp-2",
        question: "Kẻ gián tiếp và trực tiếp đẩy Chí Phèo từ một anh canh điền lương thiện vào con đường tha hóa, lưu manh hóa là ai?",
        options: [
          "Bà Ba nhà Bá Kiến và Đội Tảo",
          "Bá Kiến (đại diện cho cường hào ác bá phong kiến)",
          "Thị Nở và bà cô Thị Nở",
          "Tự Lãng và Binh Chức"
        ],
        correctAnswerIndex: 1,
        explanation: "Bá Kiến vì ghen tuông vô cớ đã câu kết với quan trên tống Chí Phèo vào tù, biến một anh nông dân chất phác thành con quỷ dữ của làng Vũ Đại.",
        sourceChapter: "Bi kịch tha hóa"
      },
      {
        id: "cp-3",
        question: "Chi tiết nghệ thuật nào được coi là bước ngoặt làm thức tỉnh nhân tính và khát vọng làm người lương thiện của Chí Phèo?",
        options: [
          "Chai rượu và bao thuốc lá mua ở quán nước đầu làng",
          "Bát cháo hành ấm nóng và tình thương mộc mạc của Thị Nở",
          "Những vết sẹo dài chằng chịt trên gương mặt Chí",
          "Tiếng chim hót ríu rít ngoài bờ sông lúc sáng sớm"
        ],
        correctAnswerIndex: 1,
        explanation: "Bát cháo hành của Thị Nở là hương vị của tình người hiếm hoi mà Chí Phèo được nhận trong đời, đánh thức lương tri và ước mơ làm người lương thiện đã bị chôn vùi bấy lâu.",
        sourceChapter: "Gặp gỡ Thị Nở tại vườn chuối"
      },
      {
        id: "cp-4",
        question: "Câu nói đau đớn, bất hủ và bi kịch tột cùng của Chí Phèo trước mặt Bá Kiến trước khi kết liễu đời hắn là gì?",
        options: [
          "'Tao muốn tiền! Mày phải trả công cho tao!'",
          "'Tao không đến đây để xin tiền! Tao muốn làm người lương thiện! Ai cho tao lương thiện?'",
          "'Làng Vũ Đại này không ai được phép coi thường tao!'",
          "'Tao với mày hôm nay phải phân chia cao thấp!'"
        ],
        correctAnswerIndex: 1,
        explanation: "Câu nói 'Tao muốn làm người lương thiện! Ai cho tao lương thiện?' thể hiện bi kịch cự tuyệt quyền làm người sâu sắc nhất của người nông dân trước cách mạng trong ngòi bút Nam Cao.",
        sourceChapter: "Đoạn kết tại nhà Bá Kiến"
      },
      {
        id: "cp-5",
        question: "Hình ảnh xuất hiện ở phần kết thúc truyện khi Thị Nở nhìn xuống bụng mình gợi liên tưởng đến điều gì?",
        options: [
          "Cánh đồng ngô xanh bát ngát hứa hẹn mùa màng bội thu.",
          "Cái lò gạch cũ bỏ hoang - vòng luẩn quẩn tha hóa của những số phận như Chí Phèo.",
          "Căn nhà ngói ba gian khang trang của gia đình Bá Kiến.",
          "Bến đò làng Vũ Đại tấp nập khách buôn qua lại."
        ],
        correctAnswerIndex: 1,
        explanation: "Hình ảnh cái lò gạch cũ bỏ hoang ám ảnh cho thấy nếu xã hội bất công tàn bạo không thay đổi, sẽ còn những 'Chí Phèo con' tiếp tục ra đời và chịu chung số phận cay đắng.",
        sourceChapter: "Kết thúc tác phẩm"
      }
    ]
  },
  "so-do-toan-van-goc": {
    bookId: "so-do-toan-van-goc",
    bookTitle: "Số Đỏ",
    author: "Vũ Trọng Phụng",
    timeLimitMinutes: 10,
    maxViolationsAllowed: 3,
    questions: [
      {
        id: "sd-1",
        question: "Trước khi bước chân vào xã hội thượng lưu 'Âu hóa', Xuân Tóc Đỏ xuất thân làm nghề gì?",
        options: [
          "Thầy giáo dạy chữ Nho nghèo ở ngoại thành",
          "Thằng nhặt bóng (nhặt ban) ở sân quần vợt và chạy cờ rạp hát",
          "Ký giả viết phóng sự cho tờ báo Hà Thành",
          "Thợ may âu phục cho tiệm may May Mới"
        ],
        correctAnswerIndex: 1,
        explanation: "Xuân Tóc Đỏ xuất thân từ tầng lớp đáy xã hội, là đứa trẻ mồ côi đi lang thang, nhặt banh ở sân quần vợt trước khi được bà Phó Đoan nâng đỡ.",
        sourceChapter: "Chương I & II"
      },
      {
        id: "sd-2",
        question: "Đám ma cụ cố tổ trong tiểu thuyết 'Số Đỏ' được miêu tả với tính chất trào phúng đỉnh cao thông qua tiêu đề chương nào?",
        options: [
          "'Nỗi buồn thương vô hạn của dòng tộc họ Cố'",
          "'Hạnh phúc của một tang gia' - ai cũng vui sướng vì cụ chết",
          "'Cảnh tang tóc nghẹn ngào giữa phố phường Hà Nội'",
          "'Lễ an táng long trọng theo nghi thức phương Tây'"
        ],
        correctAnswerIndex: 1,
        explanation: "Chương 'Hạnh phúc của một tang gia' là kiệt tác trào phúng: Cụ cố tổ chết đem lại niềm vui cho cả gia đình vì chúc thư được thực thi, mọi người tha hồ khoe âu phục tân thời.",
        sourceChapter: "Chương XV: Hạnh phúc của một tang gia"
      },
      {
        id: "sd-3",
        question: "Nhân vật Cụ Cố Hồng có câu nói cửa miệng nổi tiếng nào thể hiện tính cách lố bịch, đạo đức giả?",
        options: [
          "'Loạn rồi! Loạn cả rồi!'",
          "'Biết rồi! Khổ lắm, nói mãi!'",
          "'Văn minh! Đây mới là tối tân văn minh!'",
          "'Tiền bạc là phù du, danh dự mới là mãi mãi!'"
        ],
        correctAnswerIndex: 1,
        explanation: "Cụ Cố Hồng nghiện thuốc phiện, mắt lúc nào cũng lim dim mơ màng và câu cửa miệng bất hủ là 'Biết rồi, khổ lắm, nói mãi!'.",
        sourceChapter: "Chân dung gia đình cụ Cố Hồng"
      },
      {
        id: "sd-4",
        question: "Đỉnh cao sự nghiệp và danh vọng lố lăng của Xuân Tóc Đỏ đạt được khi hắn trở thành danh xưng gì?",
        options: [
          "Đại văn hào của hội Khai Trí Tiến Đức",
          "Bậc 'Anh hùng cứu quốc' sau trận đấu quần vợt đình đám",
          "Thượng nghị sĩ viện dân biểu Bắc Kỳ",
          "Tổng đốc toàn quyền Đông Dương"
        ],
        correctAnswerIndex: 1,
        explanation: "Sau khi 'nhường' trận đấu quần vợt vì mục đích ngoại giao và diễn thuyết mị dân, Xuân Tóc Đỏ được tung hô thành 'bậc vĩ nhân, anh hùng cứu quốc'.",
        sourceChapter: "Chương cuối"
      }
    ]
  },
  "little-prince": {
    bookId: "little-prince",
    bookTitle: "Hoàng Tử Bé",
    author: "Antoine de Saint-Exupéry",
    timeLimitMinutes: 10,
    maxViolationsAllowed: 3,
    questions: [
      {
        id: "lp-1",
        question: "Bí mật sâu sắc nhất mà chú Cáo đã tặng cho Hoàng Tử Bé trước lúc chia tay là gì?",
        options: [
          "'Bông hoa hồng của bạn không có gì đặc biệt hơn hàng ngàn bông hồng khác.'",
          "'Người ta chỉ có thể nhìn thấy rõ ràng bằng trái tim. Những gì cốt lõi nhất thì vô hình đối với mắt trần.'",
          "'Hãy mau chóng quay về hành tinh B612 để nhổ sạch cây bao-báp.'",
          "'Sa mạc đẹp là vì nơi nào đó nó đang cất giấu một giếng nước ngọt.'"
        ],
        correctAnswerIndex: 1,
        explanation: "Lời dạy của Cáo: 'On ne voit bien qu'avec le coeur. L'essentiel est invisible pour les yeux' (Chỉ có trái tim mới thấy rõ; điều cốt lõi thì mắt thường không thể thấy).",
        sourceChapter: "Cuộc gặp gỡ chú Cáo"
      },
      {
        id: "lp-2",
        question: "Khái niệm 'Thuần hóa' (Tame) theo giải nghĩa của chú Cáo mang ý nghĩa gì?",
        options: [
          "Bắt giữ và huấn luyện con vật làm theo mệnh lệnh của con người.",
          "Tạo dựng những mối ràng buộc; làm cho ta và đối phương trở thành duy nhất trên đời đối với nhau.",
          "Thích nghi với hoàn cảnh sống khắc nghiệt nơi hoang mạc.",
          "Dùng bánh mì và nước ngọt để thu hút loài vật hoang dã."
        ],
        correctAnswerIndex: 1,
        explanation: "Theo Cáo, 'thuần hóa' nghĩa là thiết lập những mối dây liên kết thiêng liêng. Khi được thuần hóa, giữa hàng triệu người, ta cần nhau và ta trở nên duy nhất trên cõi đời.",
        sourceChapter: "Chương XXI"
      },
      {
        id: "lp-3",
        question: "Mối đe dọa nguy hiểm nhất đối với tiểu hành tinh B612 của Hoàng Tử Bé nếu không được nhổ rễ mỗi ngày là gì?",
        options: [
          "Những cơn bão cát khổng lồ",
          "Những cây bao-báp (baobabs) có rễ đâm xuyên làm vỡ toang hành tinh",
          "Những ngọn núi lửa đang phun trào dữ dội",
          "Những đàn cừu ăn sạch cây cỏ"
        ],
        correctAnswerIndex: 1,
        explanation: "Rễ cây bao-báp tượng trưng cho những thói hư tật xấu và mầm mống độc hại: Nếu không phát hiện và nhổ tận gốc từ sớm, chúng sẽ đâm toạc cả hành tinh.",
        sourceChapter: "Chương V: Cây bao-báp"
      },
      {
        id: "lp-4",
        question: "Bức vẽ đầu tiên của người phi công khi còn là cậu bé 6 tuổi vẽ gì mà người lớn chỉ tưởng là cái mũ?",
        options: [
          "Một cái mũ phớt bằng nỉ của nhà quý tộc",
          "Một con trăn đang nuốt chửng một con voi bên trong bụng",
          "Một con cừu đang ngủ trong chiếc hộp gỗ",
          "Một ngọn núi lửa đang ngủ yên"
        ],
        correctAnswerIndex: 1,
        explanation: "Người lớn nhìn vào bức tranh chỉ thấy một cái mũ bình thường, nhưng tâm hồn trẻ thơ vẽ một con trăn khổng lồ đang tiêu hóa một con voi.",
        sourceChapter: "Chương I"
      }
    ]
  },
  "the-alchemist": {
    bookId: "the-alchemist",
    bookTitle: "Nhà Giả Kim",
    author: "Paulo Coelho",
    timeLimitMinutes: 10,
    maxViolationsAllowed: 3,
    questions: [
      {
        id: "na-1",
        question: "Khái niệm trung tâm xuyên suốt cuốn tiểu thuyết 'Nhà Giả Kim' của Paulo Coelho là gì?",
        options: [
          "Công thức biến chì thành vàng ròng nguyên chất",
          "'Vận Mệnh' (Personal Legend / Khát vọng cá nhân) - điều ta khao khát thực hiện nhất trong đời",
          "Cách buôn bán ngọc trai sinh lời ở ốc đảo sa mạc",
          "Bí thuật trường sinh bất lão của các đạo sĩ Ả Rập"
        ],
        correctAnswerIndex: 1,
        explanation: "'Personal Legend' (Vận mệnh / Khát vọng chân chính) là sứ mệnh cuộc đời mỗi con người. Khi ta quyết tâm theo đuổi, toàn bộ vũ trụ sẽ đồng tâm hiệp lực trợ giúp ta.",
        sourceChapter: "Triết lý tác phẩm"
      },
      {
        id: "na-2",
        question: "Santiago là một chàng trai trẻ làm nghề gì trước khi quyết định dấn thân theo đuổi giấc mơ?",
        options: [
          "Một thầy tu trong tu viện Tây Ban Nha",
          "Một chàng chăn cừu tự do xứ Andalusia",
          "Một thương gia tơ lụa giàu có",
          "Một người đãi vàng dọc bờ biển Địa Trung Hải"
        ],
        correctAnswerIndex: 1,
        explanation: "Santiago chọn làm người chăn cừu để được đi du ngoạn khắp nơi, trước khi gặp Vua Xứ Salem và bắt đầu hành trình tìm kho báu.",
        sourceChapter: "Phần I"
      },
      {
        id: "na-3",
        question: "Cuối cùng, Santiago đã tìm thấy kho báu thực sự ở đâu?",
        options: [
          "Ngay dưới chân các Kim Tự Tháp hùng vĩ ở Ai Cập",
          "Dưới gốc cây tiêu huyền bên cạnh tu viện đổ nát ở quê nhà Tây Ban Nha - nơi chàng từng nằm mơ",
          "Trong lều của nàng Fatima ở ốc đảo Al-Fayoum",
          "Dưới đáy đại dương gần eo biển Gibraltar"
        ],
        correctAnswerIndex: 1,
        explanation: "Kho báu nằm ngay dưới gốc cây tiêu huyền ở nhà thờ đổ nát nơi chàng khởi hành. Nhưng chỉ khi trải qua hành trình muôn trùng thử thách, chàng mới đủ trí tuệ để thấu cảm giá trị của nó.",
        sourceChapter: "Đoạn kết tác phẩm"
      }
    ]
  }
};

/**
 * Generate a dynamic book quiz if no builtin quiz exists,
 * using the book's chapter contents and pages.
 */
export function getQuizForBook(book: Book): BookQuiz {
  // Normalize ID checking
  const normalizedId = book.id.toLowerCase();
  
  for (const [key, quiz] of Object.entries(BUILTIN_BOOK_QUIZZES)) {
    if (normalizedId.includes(key) || key.includes(normalizedId) || 
        book.title.toLowerCase().includes(quiz.bookTitle.toLowerCase())) {
      return {
        ...quiz,
        bookId: book.id,
        bookTitle: book.title,
        author: book.author
      };
    }
  }

  // Generate dynamic 5 questions based on book pages & chapters
  const pages = book.pages || [];
  const dynamicQuestions: QuizQuestion[] = [];

  // Question 1: Author & Main subject
  dynamicQuestions.push({
    id: `dyn-${book.id}-1`,
    question: `Tác phẩm "${book.title}" được sáng tác bởi tác giả nào và thuộc thể loại gì?`,
    options: [
      `${book.author} — Thể loại: ${book.category || "Văn học nghệ thuật"}`,
      `Khuyết danh thế kỷ XVIII — Thể loại: Thần thoại dân gian`,
      `Nhiều tác giả biên khảo chung — Thể loại: Giáo trình đại cương`,
      `Một tác giả bút danh ẩn danh — Thể loại: Phóng sự báo chí`
    ],
    correctAnswerIndex: 0,
    explanation: `Tác phẩm "${book.title}" là trước tác tiêu biểu của tác giả ${book.author}, được xếp vào nhóm ${book.category || "Văn học nghệ thuật"}.`,
    sourceChapter: "Thông tin tổng quan tác phẩm"
  });

  // Question 2: First chapter / Opening
  const p1 = pages[0]?.content || "";
  const firstSnippet = p1.slice(0, 140).trim();
  dynamicQuestions.push({
    id: `dyn-${book.id}-2`,
    question: `Nội dung mở đầu của tác phẩm "${book.title}" tập trung khắc họa bối cảnh hay chi tiết nào?`,
    options: [
      `Mở đầu tác phẩm: "${firstSnippet ? firstSnippet.slice(0, 85) + "..." : "Giới thiệu nhân vật chính và hoàn cảnh khởi đầu..."}"`,
      `Một trận chiến kinh thiên động địa giữa hai vương triều cổ xưa`,
      `Khung cảnh tương lai năm 3000 với công nghệ du hành không gian`,
      `Bản thống kê số liệu khoa học tự nhiên chính xác từng milimet`
    ],
    correctAnswerIndex: 0,
    explanation: `Phần mở đầu của sách dẫn dắt người đọc vào thế giới tác phẩm qua lời văn của ${book.author}.`,
    sourceChapter: pages[0]?.chapterTitle || "Trang mở đầu"
  });

  // Question 3: Chapter count & reading scope
  dynamicQuestions.push({
    id: `dyn-${book.id}-3`,
    question: `Tác phẩm này có quy mô gồm bao nhiêu chương / phần văn bản trong bản đọc hiện tại?`,
    options: [
      `Tổng cộng gồm ${pages.length} chương / trang với nội dung liền mạch`,
      `Chỉ có duy nhất 1 chương ngắn dạng tóm tắt`,
      `Hơn 500 chương biên niên sử`,
      `Không phân chia thành các phần rõ rệt`
    ],
    correctAnswerIndex: 0,
    explanation: `Bản đọc chuẩn bị bài test gồm ${pages.length} trang/chương để người học theo dõi và nắm vững cấu trúc.`,
    sourceChapter: "Cấu trúc tác phẩm"
  });

  // Question 4: Middle excerpt
  const middlePageIndex = Math.floor(pages.length / 2);
  const midPage = pages[middlePageIndex] || pages[0];
  const midSnippet = (midPage?.content || "").slice(0, 100);
  dynamicQuestions.push({
    id: `dyn-${book.id}-4`,
    question: `Trong phần "${midPage?.chapterTitle || `Phần ${middlePageIndex + 1}`}", tình tiết nào được làm nổi bật?`,
    options: [
      `Tình tiết: "${midSnippet ? midSnippet.slice(0, 75) + "..." : "Sự chuyển biến trong suy nghĩ của nhân vật..."}"`,
      `Nhân vật chính từ bỏ toàn bộ cuộc sống để trở thành tu sĩ ẩn dật`,
      `Sự xuất hiện đột ngột của một con tàu vũ trụ ngoài hành tinh`,
      `Màn trình diễn xiếc thú giữa quảng trường thành phố cổ`
    ],
    correctAnswerIndex: 0,
    explanation: `Tình tiết trong phần giữa của cuốn sách mang tính chuyển biến và phát triển tâm lý quan trọng.`,
    sourceChapter: midPage?.chapterTitle || `Chương ${middlePageIndex + 1}`
  });

  // Question 5: Key message / theme
  dynamicQuestions.push({
    id: `dyn-${book.id}-5`,
    question: `Thông điệp ý nghĩa nhân văn hay giá trị cốt lõi mà cuốn sách "${book.title}" mang lại cho độc giả là gì?`,
    options: [
      `Gợi mở bài học sâu sắc về cuộc sống, tư duy, nhân phẩm và sự thấu cảm con người`,
      `Khuyên con người không nên học hành hay đọc thêm bất kỳ sách nào`,
      `Hướng dẫn kỹ thuật chế tạo vũ khí hạt nhân tự chế`,
      `Cổ xúy lối sống cô độc và bất cần với thế giới xung quanh`
    ],
    correctAnswerIndex: 0,
    explanation: `Tác phẩm của ${book.author} truyền tải những giá trị nhân văn cao đẹp và tinh thần học hỏi không ngừng.`,
    sourceChapter: "Tổng kết thông điệp"
  });

  return {
    bookId: book.id,
    bookTitle: book.title,
    author: book.author,
    timeLimitMinutes: 8,
    maxViolationsAllowed: 3,
    questions: dynamicQuestions
  };
}
