import { Book } from "../types";

export const CURATED_ONLINE_CATALOG: Omit<Book, "id" | "lastReadAt" | "currentPage" | "progressPercentage">[] = [
  {
    title: "Truyện Kiều",
    author: "Đại thi hào Nguyễn Du",
    category: "Văn học cổ điển Việt Nam",
    coverUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
    description: "Tuyệt tác thi ca bất hủ của dân tộc Việt Nam kể về cuộc đời tài hoa bạc mệnh mười lăm năm lưu lạc của Thúy Kiều.",
    totalPages: 4,
    fileType: "online",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Khúc dạo đầu & Chị em Thúy Kiều",
        content: `Trăm năm trong cõi người ta,
Chữ tài chữ mệnh khéo là ghét nhau.
Trải qua một cuộc bể dâu,
Những điều trông thấy mà đau đớn lòng.
Lạ gì bỉ sắc tư phong,
Trời xanh quen thói má hồng đánh ghen.

Đầu lòng hai ả tố nga,
Thúy Kiều là chị, em là Thúy Vân.
Mai cốt cách, tuyết tinh thần,
Mỗi người một vẻ, mười phân vẹn mười.
Vân xem trang trọng khác vời,
Khuôn trăng đầy đặn, nét ngài nở nang.
Hoa cười ngọc thốt đoan trang,
Mây thua nước tóc, tuyết nhường màu da.

Kiều càng sắc sảo mặn mà,
So bề tài sắc lại là phần hơn.
Làn thu thủy, nét xuân sơn,
Hoa ghen thua thắm, liễu hờn kém xanh.
Một hai nghiêng nước nghiêng thành,
Sắc đành đòi một, tài đành họa hai.
Thông minh vốn sẵn tính trời,
Pha nghề thi họa đủ mùi ca ngâm.
Cung thương lầu bậc ngũ âm,
Nghề riêng ăn đứt hồ cầm một trương.
Khúc nhà tay lựa nên chương,
Một thiên Bạc mệnh lại càng não nhân.

Vẻ đẹp của Thúy Kiều không chỉ đơn thuần là nhan sắc trần thế, mà là sự hội tụ tinh hoa của trời đất nhưng mang dự cảm của giông bão cuộc đời. Nghệ thuật miêu tả ước lệ của Nguyễn Du đã đạt đến đỉnh cao khi qua nét vẽ tài hoa, số phận của từng nhân vật đã được hé lộ một cách tinh tế và dự cảm sâu sắc.`
      },
      {
        pageNumber: 2,
        chapterTitle: "Hội Đạp Thanh & Gặp Gỡ Kim Trọng",
        content: `Thanh minh trong tiết tháng ba,
Lễ là tảo mộ, hội là đạp thanh.
Gần xa nô nức yến anh,
Chị em sắm sửa bộ hành chơi xuân.
Dập dìu tài tử giai nhân,
Ngựa xe như nước, áo quần như nêm.

Bên cầu tơ liễu bóng chiều thướt tha, buổi hoàng hôn buông xuống dải đồng xanh, cũng là lúc Kim Trọng xuất hiện. Chàng công tử hào hoa, phong nhã, tuấn tú khôi ngô:
"Đề huề lưng túi gió trăng,
Sau lưng theo một vài thằng con con.
Tuyết in sắc ngựa câu giòn,
Cỏ pha màu áo nhuộm non da trời."

Khoảnh khắc bốn mắt chạm nhau giữa ráng chiều mùa xuân đã khơi dậy ngọn lửa tình yêu tinh khôi và mãnh liệt nhất. Tình yêu Kim - Kiều là biểu tượng của khát vọng tự do yêu đương vượt lên trên lễ giáo phong kiến hà khắc đương thời. Một cái nhìn trao duyên mà vấn vương muôn kiếp, khởi đầu cho thiên tình sử diễm lệ nhưng chất chứa ngàn cơn bão táp về sau.`
      },
      {
        pageNumber: 3,
        chapterTitle: "Gia Biến & Nỗi Đau Bán Mình Chuộc Cha",
        content: `Sóng gió bất thần ập xuống gia đình Vương viên ngoại. Lời vu oan của tên bán tơ gian ác đã khiến cả gia đình lâm vào cảnh ngục tù, xiềng xích:
"Rập rình phường khốc môn tiền,
Dưới sàn vung roi, trên giường khua gông."

Đứng trước chữ Hiếu và chữ Tình, Thúy Kiều đã không ngần ngại hy sinh hạnh phúc cá nhân để vẹn tròn đạo làm con:
"Duyên hội ngộ, đức cù lao,
Bên tình bên hiếu, bên nào nặng hơn?
Để lời thệ hải minh sơn,
Làm con trước phải đền ơn sinh thành."

Nàng trao lại duyên tình cho em gái Thúy Vân trong một đêm trăng nghẹn ngào nước mắt. Từng kỷ vật thiêng liêng: chiếc vành, bức tờ mây, phím đàn ngày cũ được Kiều nâng niu trao lại với tất cả nỗi đau xé lòng. Cuộc đời Kiều từ đây bước vào chuỗi ngày mười lăm năm truân chuyên, chìm nổi nơi lầu xanh, chịu đủ mọi đắng cay nhân thế nhưng tấm lòng trinh bạch, nhân ái vẫn sáng ngời như ngọc trong bùn.`
      },
      {
        pageNumber: 4,
        chapterTitle: "Đoàn Viên & Triết Lý Chữ Tâm",
        content: `Sau mười lăm năm lưu lạc khắp bốn phương trời, nếm trải mọi vinh nhục kiếp người từ lầu xanh Bích Chu đến dinh thự Từ Hải rồi trầm mình nơi sông Tiền Đường, Thúy Kiều cuối cùng được cứu vớt và hội ngộ cùng Kim Trọng, gia đình trong niềm xúc động nghẹn ngào.

Nguyễn Du kết lại áng thơ bất hủ bằng triết lý nhân sinh sâu sắc:
"Thiện căn ở tại lòng ta,
Chữ tâm kia mới bằng ba chữ tài."

Tài năng nếu không đi liền với lòng thiện lương và tấm lòng nhân ái thì chỉ chuốc lấy bi kịch. Tác phẩm Truyện Kiều không chỉ là khúc ca thương cảm cho thân phận người phụ nữ tài hoa bạc mệnh, mà còn là bản cáo trạng đanh thép đối với xã hội phong kiến thối nát và lời ngợi ca tha thiết vẻ đẹp phẩm giá con người.`
      }
    ]
  },
  {
    title: "Sapiens: Lược Sử Loài Người",
    author: "Yuval Noah Harari",
    category: "Lịch sử & Tri thức nhân loại",
    coverUrl: "https://images.unsplash.com/photo-1457369804613-52c61a468e7d?auto=format&fit=crop&q=80&w=800",
    description: "Hành trình phi thường của một loài vượn người vô danh vươn lên thống trị hành tinh thông qua sức mạnh của trí tưởng tượng và các huyền thoại hư cấu.",
    totalPages: 4,
    fileType: "online",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Cuộc Cách Mạng Nhận Thức",
        content: `Khoảng 70.000 năm trước, một sinh vật nhỏ bé, không có gì nổi bật giữa thảo nguyên châu Phi bỗng nhiên bắt đầu làm những điều chưa từng loài động vật nào làm được. Đó là tổ tiên trực tiếp của chúng ta: Homo sapiens.

Điều gì đã khiến Sapiens vượt qua các loài người khác như Neanderthal hay Homo erectus? Câu trả lời không nằm ở sức mạnh cơ bắp hay kích thước bộ não, mà nằm ở một đột biến gen kỳ diệu khai sinh ra "Cách mạng Nhận thức". 

Nhờ ngôn ngữ độc nhất vô nhị, con người không chỉ truyền đạt thông tin về vị trí của sư tử hay con sông, mà quan trọng hơn cả: chúng ta có khả năng bàn luận về những thứ không hề tồn tại trong thế giới vật lý. Chúng ta có thể sáng tạo và tin vào các câu chuyện hư cấu. Thần linh, quốc gia, công ty trách nhiệm hữu hạn, tiền tệ, và luật pháp quốc tế đều là sản phẩm của trí tưởng tượng tập thể. Chính khả năng cùng tin vào một huyền thoại chung đã cho phép hàng triệu người xa lạ hợp tác linh hoạt với nhau – điều không loài kiến hay tinh tinh nào làm được.`
      },
      {
        pageNumber: 2,
        chapterTitle: "Cách Mạng Nông Nghiệp: Cú Lừa Lớn Nhất Lịch Sử?",
        content: `Khoảng 10.000 năm trước, Sapiens bắt đầu từ bỏ lối sống săn bắt hái lượm tự do để định cư và thuần hóa lúa mì, ngô, gia súc. Nhiều sử gia ca ngợi đây là bước tiến vĩ đại đưa nhân loại đến với văn minh. Nhưng Harari đặt ra một câu hỏi chấn động: Liệu có phải con người đã thuần hóa lúa mì, hay chính lúa mì đã thuần hóa chúng ta?

Trước đó, người hái lượm chỉ làm việc vài giờ mỗi ngày, ăn uống đa dạng và ít bị dịch bệnh. Khi chuyển sang làm nông, người nông dân phải lao động cật lực từ sáng sớm đến tối mịt dưới cái nắng gay gắt, cơ thể thoái hóa vì cúi gập gieo hạt, và luôn sống trong nỗi sợ hãi mất mùa. Số lượng dân số bùng nổ, nhưng chất lượng cuộc sống của từng cá nhân phần lớn lại giảm sút.

Cách mạng Nông nghiệp là một cái bẫy lịch sử: con người theo đuổi một cuộc sống dễ dàng hơn, nhưng lại vô tình xây dựng nên một guồng máy ràng buộc chính mình vào mảnh đất và tài sản tích lũy.`
      },
      {
        pageNumber: 3,
        chapterTitle: "Sự Thống Nhất Của Nhân Loại",
        content: `Trong suốt hàng vạn năm, nhân loại chia rẽ thành vô vàn bộ lạc biệt lập. Nhưng lịch sử thế giới lại vận hành theo một xu hướng không thể đảo ngược: sự hợp nhất toàn cầu. Có ba thế lực tối thượng đã kết nối thế giới lại thành một ngôi làng chung:

1. **Thế lực Tiền tệ**: Tiền là hệ thống niềm tin phổ quát và khoan dung nhất từng được tạo ra. Hai người khác biệt hoàn toàn về tôn giáo, quốc tịch, sắc tộc vẫn có thể hoàn toàn tin tưởng nhau khi trao đổi cùng một đồng tiền chung.
2. **Thế lực Đế quốc**: Bằng cách hòa trộn các nền văn hóa và áp đặt một trật tự chung, các đế chế đã phá bỏ ranh giới biệt lập của các nhóm nhỏ để tạo ra những bản sắc rộng lớn hơn.
3. **Thế lực Tôn giáo toàn cầu**: Các tôn giáo lớn như Phật giáo, Kitô giáo, Hồi giáo đã cung cấp một khuôn khổ đạo đức siêu việt, gắn kết các cộng đồng người vượt ra ngoài dòng máu và lãnh thổ.`
      },
      {
        pageNumber: 4,
        chapterTitle: "Cách Mạng Khoa Học & Tương Lai Homo Deus",
        content: `Trong 500 năm qua, một cuộc bùng nổ chưa từng thấy đã tái định hình hành tinh: Cách mạng Khoa học. Nền tảng sâu xa của nó chính là sự thừa nhận dũng cảm: "Chúng ta không biết". Khi con người chấp nhận sự thiếu hiểu biết của mình, chúng ta bắt đầu quan sát, làm thí nghiệm và tìm kiếm tri thức thực nghiệm thay vì chỉ bám vào kinh sách cổ.

Khoa học kết hợp với Chủ nghĩa Tư bản và Công nghệ đã mang lại sự phồn vinh chưa từng có. Chúng ta đã đẩy lùi được nạn đói kinh niên, kiểm soát hầu hết các đại dịch chết chóc và hạn chế chiến tranh quy mô lớn. 

Nhưng cuộc hành trình chưa dừng lại ở đó. Với công nghệ sinh học và trí tuệ nhân tạo, Sapiens đang đứng trước ngưỡng cửa tự nâng cấp chính mình thành một giống loài mới: Homo Deus (Người - Chúa Trời). Câu hỏi quan trọng nhất đối với thế hệ hôm nay không còn là "Chúng ta muốn trở thành gì?", mà là: "Chúng ta muốn muốn điều gì?".`
      }
    ]
  },
  {
    title: "Tội Ác Và Trừng Phạt",
    author: "Fyodor Dostoevsky",
    category: "Văn học cổ điển Nga",
    coverUrl: "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&q=80&w=800",
    description: "Bản phân tích tâm lý thiên tài về tội lỗi, sự sám hối và con đường cứu rỗi linh hồn của chàng sinh viên nghèo Raskolnikov giữa lòng Saint Petersburg.",
    totalPages: 4,
    fileType: "online",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Căn Phòng Áp Mái & Thuyết Siêu Nhân",
        content: `Mùa hè oi bức ngột ngạt ở Saint Petersburg năm ấy như bóp nghẹt tâm can chàng cựu sinh viên luật nghèo Rodion Romanovich Raskolnikov. Sống thu mình trong căn phòng áp mái chật hẹp tựa như một cỗ quan tài, ngày ngày nhịn đói và ngập trong nợ nần, trong đầu chàng nảy sinh một lý thuyết kỳ quái và nguy hiểm.

Raskolnikov chia nhân loại thành hai hạng người:
Hạng thứ nhất là những con người bình thường, phục tùng lề luật và duy trì nòi giống.
Hạng thứ hai là những vĩ nhân phi thường như Napoleon – những người có quyền vượt qua mọi giới hạn đạo đức thông thường, thậm chí có quyền bước qua xác chết để phụng sự cho một mục đích vĩ đại của lịch sử.

Để thử nghiệm xem mình thuộc hạng người nào, Raskolnikov đã lên kế hoạch sát hại mụ già cầm đồ Alyona Ivanovna – kẻ mà chàng coi là một "con rận hút máu" vô giá trị trong xã hội.`
      },
      {
        pageNumber: 2,
        chapterTitle: "Vụ Án Mạng & Cơn Chấn Động Lương Tâm",
        content: `Tội ác đã được thực hiện bằng một lưỡi rìu lạnh toát trong căn hộ u tối. Nhưng bi kịch ngoài dự tính xảy ra khi cô em gái hiền lành Lizaveta bất ngờ xuất hiện, buộc Raskolnikov phải xuống tay sát hại cả một sinh mạng vô tội thứ hai.

Kể từ khoảnh khắc chiếc rìu hạ xuống, thế giới xung quanh Raskolnikov sụp đổ hoàn toàn. Chàng không cảm nhận được niềm kiêu hãnh của một Napoleon như hằng tưởng tượng, mà thay vào đó là một vực thẳm cô đơn rợn ngợp. Chàng phát sốt, mê sảng, sợ hãi từng tiếng bước chân ngoài hành lang và cảm thấy mình bị cắt đứt vĩnh viễn khỏi mối liên hệ với loài người.

Lương tâm con người chính là tòa án khắc nghiệt nhất. Không phải viên cảnh sát Porfiry Petrovich, mà chính sự dằn vặt của nội tâm đã truy đuổi Raskolnikov từng giờ từng phút, biến mỗi nhịp thở của chàng thành một cực hình tinh thần vô tận.`
      },
      {
        pageNumber: 3,
        chapterTitle: "Ánh Sáng Từ Đáy Sâu Của Sonya",
        content: `Giữa bóng tối của sự tuyệt vọng, Raskolnikov gặp Sonya Marmeladova – cô gái trẻ có số phận cùng cực, buộc phải bán thân nuôi sống cả gia đình người cha nát rượu. Trái ngược với Raskolnikov kiêu hãnh và lý tính sắc lạnh, Sonya là hiện thân của đức tin thuần khiết, lòng vị tha và tình yêu thương vô điều kiện.

Chính trước mặt Sonya, Raskolnikov đã quỳ xuống hôn chân nàng và thốt lên câu nói kinh điển: "Tôi không quỳ trước em, mà tôi quỳ trước toàn bộ nỗi đau khổ của nhân loại."

Sonya không lên án tội ác của Raskolnikov, nàng lắng nghe lời thú tội của chàng trong dòng nước mắt xót thương và khuyên chàng hãy ra ngã tư đường quỳ xuống hôn mảnh đất mình đã vấy máu, xưng tội trước mọi người để đón nhận sự trừng phạt và tìm lại sự bình yên cho linh hồn.`
      },
      {
        pageNumber: 4,
        chapterTitle: "Siberia & Con Đường Tái Sinh",
        content: `Raskolnikov bị đày đi lao động khổ sai ở vùng đất Siberia lạnh giá. Sonya đã lặng lẽ đi theo chàng, ngày ngày mang tình yêu thương thầm lặng sưởi ấm tâm hồn băng giá của người tử tù.

Tại đây, bên bờ con sông lớn nhìn ra thảo nguyên bao la, lớp vỏ bọc kiêu ngạo của lý thuyết "siêu nhân" cuối cùng đã vỡ vụn. Raskolnikov bật khóc nức nở dưới chân Sonya. Đó không phải là nước mắt của sự yếu đuối, mà là sự phục sinh kỳ diệu của một tâm hồn sau cơn mê lầm tội lỗi.

Dostoevsky khép lại thiên tiểu thuyết bằng một thông điệp vĩnh hằng: Sự cứu rỗi con người không bao giờ đến từ sự tính toán lạnh lùng của lý trí, mà chỉ có thể nảy mầm từ tình yêu thương chân thành, sự hy sinh và lòng sám hối sâu sắc.`
      }
    ]
  },
  {
    title: "Đắc Nhân Tâm",
    author: "Dale Carnegie",
    category: "Phát triển bản thân & Giao tiếp",
    coverUrl: "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?auto=format&fit=crop&q=80&w=800",
    description: "Cuốn cẩm nang nghệ thuật thu phục lòng người kinh điển nhất mọi thời đại, chìa khóa mở ra cánh cửa thấu cảm và thành công.",
    totalPages: 4,
    fileType: "online",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Nghệ Thuật Đối Nhân Xử Thế Căn Bản",
        content: `Nếu bạn muốn lấy mật, đừng phá tổ ong. Nguyên tắc đầu tiên và quan trọng nhất trong Đắc Nhân Tâm là: "Không chỉ trích, oán trách hay than phiền".

Chỉ trích là một ngọn lửa nguy hiểm, nó có thể làm bùng cháy lòng tự ái và lòng tự trọng của người khác, biến một người có thiện chí thành kẻ thù dai dẳng. 99% con người trong mọi hoàn cảnh đều có xu hướng tự biện minh cho hành động của mình, dù việc làm ấy có tồi tệ đến đâu. Thay vì lên án người khác, hãy cố gắng thấu hiểu động cơ phía sau hành vi của họ.

Bên cạnh đó, hãy trao tặng sự khen ngợi chân thành và thành thật. Bản năng khao khát sâu kín nhất trong bản chất con người là khao khát được cảm thấy mình quan trọng. Đừng tiếc những lời khích lệ chân thành, bởi đó là chất dinh dưỡng nuôi dưỡng tâm hồn con người.`
      },
      {
        pageNumber: 2,
        chapterTitle: "Sáu Cách Tạo Thiện Cảm Với Người Khác",
        content: `Làm thế nào để người khác yêu mến bạn ngay từ cái nhìn đầu tiên? Dale Carnegie đúc kết 6 nguyên tắc vàng:

1. **Thật lòng quan tâm đến người khác**: Bạn có thể kết bạn trong 2 tháng bằng cách quan tâm đến người khác nhiều hơn là mất 2 năm cố gắng làm cho người khác quan tâm đến bạn.
2. **Luôn nở một nụ cười**: Nụ cười là ánh nắng ấm áp xua tan sự giá lạnh trong giao tiếp.
3. **Ghi nhớ tên của họ**: Tên của một người là âm thanh êm đềm và quan trọng nhất đối với họ trong bất kỳ ngôn ngữ nào.
4. **Biết lắng nghe và khuyến khích người khác nói về họ**: Lắng nghe chân thành là lời khen ngợi tinh tế nhất.
5. **Nói về điều người khác quan tâm**: Đặt góc nhìn vào thế giới của người đối diện.
6. **Thành thật làm cho người khác thấy họ quan trọng**.`
      },
      {
        pageNumber: 3,
        chapterTitle: "Cách Hướng Người Khác Theo Suy Nghĩ Của Bạn",
        content: `Cách duy nhất để giành phần thắng trong một cuộc tranh cãi là tránh xa nó. Một cuộc tranh cãi gay gắt không bao giờ mang lại sự đồng thuận thực sự; người thua cuộc vẫn giữ nguyên quan điểm ban đầu của họ cùng với một sự bất mãn cay đắng.

Tôn trọng ý kiến của người khác. Đừng bao giờ nói: "Anh đã sai rồi!". Thay vào đó, nếu bản thân bạn mắc lỗi, hãy nhanh chóng và thẳng thắn thừa nhận sai lầm của mình.

Bắt đầu bằng sự thân thiện và luôn dẫn dắt người đối thoại nói "Có, có" ngay từ đầu. Hãy để đối phương cảm nhận rằng ý tưởng tuyệt vời đó là do chính họ nghĩ ra. Khi bạn để người khác làm chủ ý tưởng, họ sẽ cống hiến hết mình để biến nó thành hiện thực.`
      },
      {
        pageNumber: 4,
        chapterTitle: "Nghệ Thuật Lãnh Đạo & Thay Đổi Con Người",
        content: `Một nhà lãnh đạo xuất chúng không phải là người ra lệnh hà khắc, mà là người biết khơi dậy niềm cảm hứng và tiềm năng ngủ quên bên trong mỗi con người.

Khi cần góp ý sửa sai, hãy bắt đầu bằng lời khen ngợi chân thành về những nỗ lực họ đã làm được, giống như người thợ cạo thoa bọt xà phòng êm ái trước khi cạo râu. Hãy chỉ ra lỗi lầm một cách gián tiếp và hãy nói về lỗi lầm của bản thân trước khi phê bình người khác.

Đặt câu hỏi gợi mở thay vì ra lệnh trực tiếp. Giữ thể diện cho người khác trong mọi tình huống. Khen ngợi từng tiến bộ nhỏ nhất để truyền cho họ động lực bước tiếp. Khi trao cho một người một danh tiếng tốt để họ gìn giữ, họ sẽ không ngần ngại nỗ lực gấp bội để sống xứng đáng với niềm tin ấy.`
      }
    ]
  },
  {
    title: "Bố Già (The Godfather)",
    author: "Mario Puzo",
    category: "Tiểu thuyết trinh thám & Xã hội",
    coverUrl: "https://images.unsplash.com/photo-1534447677768-be436bb09401?auto=format&fit=crop&q=80&w=800",
    description: "Bản hùng ca bi tráng về gia đình, danh dự, quyền lực và sự giằng xé giữa tình thân và thế giới ngầm mafia New York.",
    totalPages: 4,
    fileType: "online",
    pages: [
      {
        pageNumber: 1,
        chapterTitle: "Lời Thỉnh Cầu Trong Ngày Cưới",
        content: `Vito Corleone là một người đàn ông hiểu rõ quy luật của cuộc đời. Vào ngày cưới của cô con gái Connie, theo truyền thống Sicilia, một người cha không thể từ chối bất kỳ lời thỉnh cầu nào. Trong căn phòng làm việc khép kín râm mát, bóng tối và ánh sáng giao hòa, Amerigo Bonasera – người làm nghề an táng – run rẩy bước vào cầu xin sự công lý mà tòa án Mỹ đã từ chối trao cho con gái ông.

Don Corleone không đòi hỏi tiền bạc. Ông đòi hỏi sự tôn trọng và tình bằng hữu: "Một ngày nào đó, và ngày đó có thể không bao giờ đến, tôi sẽ nhờ anh một ân huệ. Nhưng cho đến lúc đó, hãy coi công lý này là món quà ngày cưới của con gái tôi."

Quyền lực của Bố Già không xây dựng trên súng đạn mù quáng, mà trên mạng lưới ân tình và danh dự. Một lời hứa của ông nặng tựa núi non, và một lời cảnh báo của ông là bản án không thể đảo ngược.`
      },
      {
        pageNumber: 2,
        chapterTitle: "Sự Thay Đổi Của Michael Corleone",
        content: `Michael Corleone là người con trai út – một anh hùng chiến tranh trong quân đội Mỹ, người luôn muốn tách mình ra khỏi thế giới ngầm của gia đình. Chàng từng nói với Kay Adams – người bạn gái ngây thơ: "Đó là gia đình anh, Kay. Không phải là anh."

Thế nhưng khi Don Vito bị kẻ thù ám sát hụt trên phố và nằm bất lực trong bệnh viện giữa vòng vây sát thủ, bản năng bảo vệ gia đình đã trỗi dậy mãnh liệt trong huyết quản Michael. Đứng trước giường bệnh người cha già, Michael khẽ nắm lấy bàn tay lạnh ngắt của ông và thì thầm: "Con ở đây rồi, Bố. Con sẽ bảo vệ Bố."

Cái giá của sự lựa chọn ấy là phát súng kết liễu tên trùm ma túy Sollozzo và viên đại úy cảnh sát McCluskey tại nhà hàng Ý ở Bronx, mở đầu cho cuộc đời giông bão của người kế vị đế chế Corleone.`
      },
      {
        pageNumber: 3,
        chapterTitle: "Lưu Vong Nơi Quê Hương Sicilia",
        content: `Sau vụ ám sát chấn động, Michael phải trốn chạy sang vùng đồi núi cằn cỗi của Corleone, Sicilia. Tại mảnh đất tổ tiên ngập tràn nắng gió và hương hoa cam dại, Michael gặp gỡ và yêu tha thiết Apollonia – người con gái có đôi mắt đen lay láy và vẻ đẹp tinh khôi như ban mai.

Nhưng thế giới của bạo lực và thù hận không buông tha cho chàng. Một vụ gài bom xe định mệnh nhằm vào Michael đã cướp đi sinh mạng người vợ trẻ của chàng trong gang tấc. Nỗi đau xé ruột ấy đã đốt cháy những tàn dư cuối cùng của sự ngây thơ và lòng trắc ẩn trong con người Michael, biến chàng thành một người đàn ông lạnh lùng, sắt đá và thấu triệt bản chất tàn nhẫn của quyền lực.`
      },
      {
        pageNumber: 4,
        chapterTitle: "Thanh Trừng & Bố Già Mới",
        content: `Don Vito Corleone qua đời thanh thản giữa vườn cà chua mùa hạ, để lại Michael nắm giữ vận mệnh gia tộc trong tình thế ngàn cân treo sợi tóc trước âm mưu thôn tính của Ngũ đại gia tộc mafia New York.

Trong buổi lễ rửa tội thiêng liêng cho đứa cháu trai, khi Michael đứng trước bàn thờ Chúa long trọng tuyên thệ: "Tôi từ bỏ ma quỷ và mọi cám dỗ của nó", thì cũng là lúc những sát thủ trung thành của chàng đồng loạt ra tay trên khắp thành phố, tiêu diệt toàn bộ kẻ thù và những kẻ phản bội.

Khi cánh cửa phòng làm việc từ từ khép lại trước mắt Kay, chàng nhìn thấy những cận vệ cúi đầu hôn lên tay Michael và kính cẩn cất tiếng: "Don Corleone". Một Bố Già mới đã ra đời, cô độc tuyệt đối trên đỉnh cao quyền lực tối thượng.`
      }
    ]
  }
];
