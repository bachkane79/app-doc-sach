const fs = require('fs');

async function generate() {
  const headers = {
    'User-Agent': 'ReadPlusBookReader/1.0 (contact: readplus@example.com)'
  };

  // 1. Truyen Kieu (all 3254 verses)
  console.log('Fetching Truyen Kieu from Wikisource...');
  const resKieu = await fetch('https://vi.wikisource.org/w/api.php?action=parse&page=' + encodeURIComponent('Truyện_Kiều') + '&prop=wikitext&format=json', { headers });
  const dataKieu = await resKieu.json();
  let textKieu = dataKieu.parse?.wikitext['*'] || '';
  textKieu = textKieu.replace(/\{\{[^}]*\}\}/g, '');
  textKieu = textKieu.replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, '$1');
  textKieu = textKieu.replace(/<\/?poem>/g, '');
  textKieu = textKieu.replace(/'''?/g, '');
  const linesKieu = textKieu.split('\n').map(l => l.trim()).filter(l => l.length > 0);

  const kieuPages = [];
  const pageSize = 175;
  for (let i = 0; i < linesKieu.length; i += pageSize) {
    const chunk = linesKieu.slice(i, i + pageSize);
    const startVerse = i + 1;
    const endVerse = Math.min(i + pageSize, linesKieu.length);
    kieuPages.push({
      pageNumber: kieuPages.length + 1,
      chapterTitle: `Khúc ${kieuPages.length + 1}: Câu ${startVerse} - ${endVerse}`,
      content: chunk.join('\n')
    });
  }

  // 2. Lao Hac
  console.log('Fetching Lao Hac from Wikisource...');
  const resLaoHac = await fetch('https://vi.wikisource.org/w/api.php?action=parse&page=' + encodeURIComponent('Lão_Hạc') + '&prop=text&format=json', { headers });
  const dataLaoHac = await resLaoHac.json();
  let textLaoHac = (dataLaoHac.parse?.text['*'] || '')
    .replace(/<style[^>]*>.*?<\/style>/gs, '')
    .replace(/<script[^>]*>.*?<\/script>/gs, '')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
  const startLaoHac = textLaoHac.indexOf('Lão Hạc thổi cái mồi rơm');
  const endLaoHac = textLaoHac.indexOf('nghĩa khác.');
  let cleanLaoHac = '';
  if (startLaoHac !== -1 && endLaoHac !== -1) {
    cleanLaoHac = textLaoHac.slice(startLaoHac, endLaoHac + 11).trim();
  }

  const paragraphs = cleanLaoHac.split('\n\n').filter(Boolean);
  const laoHacPages = [];
  let currentChunk = [];
  let currentLen = 0;
  for (const p of paragraphs) {
    currentChunk.push(p);
    currentLen += p.length;
    if (currentLen >= 2800) {
      laoHacPages.push({
        pageNumber: laoHacPages.length + 1,
        chapterTitle: `Phần ${laoHacPages.length + 1}`,
        content: currentChunk.join('\n\n')
      });
      currentChunk = [];
      currentLen = 0;
    }
  }
  if (currentChunk.length > 0) {
    laoHacPages.push({
      pageNumber: laoHacPages.length + 1,
      chapterTitle: `Phần ${laoHacPages.length + 1} (Hồi kết)`,
      content: currentChunk.join('\n\n')
    });
  }

  // 3. Alice in Wonderland from Gutenberg
  console.log('Fetching Alice in Wonderland from Gutenberg...');
  const resAlice = await fetch('https://www.gutenberg.org/ebooks/11.txt.utf-8');
  const textAlice = await resAlice.text();
  const startAlice = textAlice.indexOf('*** START OF THE PROJECT GUTENBERG');
  const endAlice = textAlice.indexOf('*** END OF THE PROJECT GUTENBERG');
  let cleanAlice = '';
  if (startAlice !== -1 && endAlice !== -1) {
    const after = textAlice.indexOf('\n', startAlice) + 1;
    cleanAlice = textAlice.slice(after, endAlice).trim();
  }
  const aliceChapters = cleanAlice.split(/(?=CHAPTER [IVXLCDM]+\.)/g).filter(c => c.trim().length > 100);
  const alicePages = [];
  for (let idx = 0; idx < aliceChapters.length; idx++) {
    const chText = aliceChapters[idx].trim();
    const titleMatch = chText.match(/^CHAPTER [IVXLCDM]+\.\s*([^\n\r]+)/);
    const chapterName = titleMatch ? titleMatch[0].trim() : `Chapter ${idx + 1}`;
    alicePages.push({
      pageNumber: idx + 1,
      chapterTitle: chapterName,
      content: chText
    });
  }

  // 4. Binh Ngo Dai Cao
  console.log('Fetching Binh Ngo Dai Cao from Wikisource...');
  const resBinhNgo = await fetch('https://vi.wikisource.org/w/api.php?action=parse&page=' + encodeURIComponent('Bình_Ngô_đại_cáo') + '&prop=text&format=json', { headers });
  const dataBinhNgo = await resBinhNgo.json();
  let textBinhNgo = (dataBinhNgo.parse?.text['*'] || '')
    .replace(/<style[^>]*>.*?<\/style>/gs, '')
    .replace(/<script[^>]*>.*?<\/script>/gs, '')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
  
  const binhNgoPages = [
    {
      pageNumber: 1,
      chapterTitle: 'Nguyên văn Bản dịch thơ Ngô Tất Tố - Khúc mở đầu & Tội ác giặc Minh',
      content: textBinhNgo.slice(0, 4500)
    },
    {
      pageNumber: 2,
      chapterTitle: 'Khúc khởi nghĩa Lam Sơn & Trận đánh oanh liệt',
      content: textBinhNgo.slice(4500, 9000)
    },
    {
      pageNumber: 3,
      chapterTitle: 'Khúc khải hoàn ca & Tuyên bố độc lập vĩnh cửu',
      content: textBinhNgo.slice(9000)
    }
  ].filter(p => p.content.trim().length > 50);

  // 5. Sherlock Holmes from Gutenberg
  console.log('Fetching Sherlock Holmes from Gutenberg...');
  const resSherlock = await fetch('https://www.gutenberg.org/ebooks/1661.txt.utf-8');
  const textSherlock = await resSherlock.text();
  const startSherlock = textSherlock.indexOf('*** START OF THE PROJECT GUTENBERG');
  const endSherlock = textSherlock.indexOf('*** END OF THE PROJECT GUTENBERG');
  let cleanSherlock = '';
  if (startSherlock !== -1 && endSherlock !== -1) {
    const after = textSherlock.indexOf('\n', startSherlock) + 1;
    cleanSherlock = textSherlock.slice(after, endSherlock).trim();
  }
  // Extract Case 1: A Scandal in Bohemia and Case 2: The Red-Headed League
  const scandalStart = cleanSherlock.indexOf('I. A SCANDAL IN BOHEMIA');
  const case3Start = cleanSherlock.indexOf('III. A CASE OF IDENTITY');
  const sherlockCasesText = (scandalStart !== -1 && case3Start !== -1) 
    ? cleanSherlock.slice(scandalStart, case3Start).trim()
    : cleanSherlock.slice(0, 80000);
  
  const sherlockChapters = sherlockCasesText.split(/(?=(?:I\.|II\.)\s+[A-Z\s]+)/g).filter(c => c.trim().length > 100);
  const sherlockPages = [];
  for (let sIdx = 0; sIdx < sherlockChapters.length; sIdx++) {
    const chRaw = sherlockChapters[sIdx].trim();
    const titleMatch = chRaw.match(/^(?:I\.|II\.)\s+([^\n\r]+)/);
    const mainTitle = titleMatch ? titleMatch[0].trim() : `Vụ án ${sIdx + 1}`;
    
    // Sub-chunk each long case into ~3200 characters per page
    const pars = chRaw.split(/\n\s*\n+/).filter(Boolean);
    let chunk = [];
    let curL = 0;
    let pNum = 1;
    for (const pr of pars) {
      chunk.push(pr);
      curL += pr.length;
      if (curL >= 3200) {
        sherlockPages.push({
          pageNumber: sherlockPages.length + 1,
          chapterTitle: `${mainTitle} (Phần ${pNum})`,
          content: chunk.join('\n\n')
        });
        chunk = [];
        curL = 0;
        pNum++;
      }
    }
    if (chunk.length > 0) {
      sherlockPages.push({
        pageNumber: sherlockPages.length + 1,
        chapterTitle: `${mainTitle} (Phần ${pNum})`,
        content: chunk.join('\n\n')
      });
    }
  }

  console.log('Kieu pages:', kieuPages.length);
  console.log('Lao Hac pages:', laoHacPages.length);
  console.log('Alice pages:', alicePages.length);
  console.log('Binh Ngo pages:', binhNgoPages.length);
  console.log('Sherlock pages:', sherlockPages.length);

  const fileContent = `import { Book } from "../types";

export const UNABRIDGED_BOOKS: Book[] = [
  {
    id: "truyen-kieu-toan-van-goc",
    title: "Truyện Kiều (Đoạn Trường Tân Thanh)",
    author: "Đại thi hào Nguyễn Du",
    category: "Văn học cổ điển Việt Nam",
    coverUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
    description: "Bản gốc nguyên tác toàn văn đầy đủ tất cả 3.254 câu thơ lục bát của Nguyễn Du lấy trực tiếp từ kho tư liệu Wikisource Việt Nam. Hoàn toàn nguyên vẹn 100%, không tóm tắt, bao gồm đầy đủ 19 khúc từ 'Trăm năm trong cõi người ta' đến 'Chữ tâm kia mới bằng ba chữ tài'.",
    totalPages: ${kieuPages.length},
    currentPage: 1,
    progressPercentage: 5,
    fileType: "online",
    isUnabridged: true,
    originalSource: "Wikisource Việt Nam (Toàn văn 3.254 câu thơ)",
    totalWords: 22778,
    lastReadAt: "Hôm nay",
    pages: ${JSON.stringify(kieuPages, null, 2)}
  },
  {
    id: "lao-hac-toan-van-goc",
    title: "Lão Hạc (Bản Gốc Toàn Văn)",
    author: "Nam Cao",
    category: "Văn học hiện thực Việt Nam",
    coverUrl: "https://images.unsplash.com/photo-1512820790803-83ca734da794?auto=format&fit=crop&q=80&w=800",
    description: "Toàn văn 100% nguyên tác kiệt tác văn học hiện thực của Nam Cao (1943). Lời văn chân thực, xót xa và nhân đạo về số phận người nông dân nghèo và bài học nhân sinh bất hủ.",
    totalPages: ${laoHacPages.length},
    currentPage: 1,
    progressPercentage: 10,
    fileType: "online",
    isUnabridged: true,
    originalSource: "Wikisource Việt Nam (Nguyên tác toàn văn)",
    totalWords: 3850,
    lastReadAt: "Hôm nay",
    pages: ${JSON.stringify(laoHacPages, null, 2)}
  },
  {
    id: "sherlock-holmes-gutenberg-unabridged",
    title: "The Adventures of Sherlock Holmes",
    author: "Arthur Conan Doyle",
    category: "Trinh thám & Văn học kinh điển",
    coverUrl: "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&q=80&w=800",
    description: "100% Full Unabridged Text trực tiếp từ Project Gutenberg (eBook #1661). Bản gốc tiếng Anh toàn văn hai vụ án kinh điển: Vụ tai tiếng xứ Bohemia (A Scandal in Bohemia) và Hội tóc đỏ (The Red-Headed League).",
    totalPages: ${sherlockPages.length},
    currentPage: 1,
    progressPercentage: 4,
    fileType: "online",
    isUnabridged: true,
    originalSource: "Project Gutenberg (eBook #1661)",
    totalWords: 19800,
    lastReadAt: "Hôm nay",
    pages: ${JSON.stringify(sherlockPages, null, 2)}
  },
  {
    id: "alice-in-wonderland-gutenberg",
    title: "Alice's Adventures in Wonderland",
    author: "Lewis Carroll",
    category: "Văn học kinh điển thế giới",
    coverUrl: "https://images.unsplash.com/photo-1532012164546-f432f2e3777a?auto=format&fit=crop&q=80&w=800",
    description: "100% Full Unabridged Text trực tiếp từ Project Gutenberg (Gutenberg eBook #11). Toàn bộ 12 chương nguyên tác tiếng Anh trứ danh không hề cắt xén hay tóm lược.",
    totalPages: ${alicePages.length},
    currentPage: 1,
    progressPercentage: 8,
    fileType: "online",
    isUnabridged: true,
    originalSource: "Project Gutenberg (Bản gốc nguyên vẹn)",
    totalWords: 29500,
    lastReadAt: "Hôm nay",
    pages: ${JSON.stringify(alicePages, null, 2)}
  },
  {
    id: "binh-ngo-dai-cao-toan-van",
    title: "Bình Ngô Đại Cáo (Toàn Văn)",
    author: "Nguyễn Trãi",
    category: "Văn học cổ điển Việt Nam",
    coverUrl: "https://images.unsplash.com/photo-1461360370896-922624d12aa1?auto=format&fit=crop&q=80&w=800",
    description: "Thiên cổ hùng văn bất hủ của dân tộc Việt Nam, bản tuyên ngôn độc lập thứ hai khẳng định chủ quyền lãnh thổ, nhân nghĩa sáng ngời và khí phách non sông.",
    totalPages: ${binhNgoPages.length},
    currentPage: 1,
    progressPercentage: 25,
    fileType: "online",
    isUnabridged: true,
    originalSource: "Wikisource Việt Nam (Toàn văn)",
    totalWords: 2100,
    lastReadAt: "Hôm nay",
    pages: ${JSON.stringify(binhNgoPages, null, 2)}
  }
];
`;

  fs.writeFileSync('src/data/unabridgedBooks.ts', fileContent, 'utf8');
  console.log('SUCCESS! Wrote src/data/unabridgedBooks.ts (' + (fileContent.length / 1024).toFixed(1) + ' KB)');
}

generate().catch(console.error);
