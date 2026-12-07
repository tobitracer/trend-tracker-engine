const axios = require('axios');
const cheerio = require('cheerio');
const pool = require('./db');

// 카테고리별 커뮤니티 갤러리 매핑 (1: 종합/커뮤니티, 4: 서브컬처/취미)
const TARGET_GALLERIES = [
    { categoryId: 1, name: '실시간베스트', url: 'https://gall.dcinside.com/board/lists/?id=dcbest' }
];

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function scrapeGallery(categoryId, name, url) {
    try {
        const response = await axios.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            },
            timeout: 10000
        });

        const $ = cheerio.load(response.data);
        let insertedCount = 0;

        const rows = $('.ub-content.us-post');
        for (let i = 0; i < rows.length; i++) {
            const el = rows[i];

            // 상단 고정 공지/설문/이슈 글 제외 (글번호가 숫자인 일반 게시글만 수집)
            const numText = $(el).find('.gall_num').text().trim();
            if (!/^\d+$/.test(numText)) continue;

            const titleEl = $(el).find('.gall_tit a').first();
            const title = titleEl.text().trim();
            const href = titleEl.attr('href');

            if (!title || !href || href.includes('javascript:')) continue;

            const viewsText = $(el).find('.gall_count').text().replace(/[^0-9]/g, '');
            const likesText = $(el).find('.gall_recommend').text().replace(/[^0-9]/g, '');
            const views = parseInt(viewsText, 10) || 0;
            const likes = parseInt(likesText, 10) || 0;

            const fullUrl = href.startsWith('http') ? href : `https://gall.dcinside.com${href}`;
            const sql = `
                INSERT INTO raw_feeds (category_id, site_name, title, origin_url, views, likes)
                VALUES (?, 'DCINSIDE', ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE views = VALUES(views), likes = VALUES(likes)
            `;
            const [result] = await pool.query(sql, [categoryId, title, fullUrl, views, likes]);
            if (result.affectedRows === 1) insertedCount++;
        }

        console.log(`[Community - Cat ${categoryId}] ${name} 수집 완료: 신규 ${insertedCount}건`);
    } catch (error) {
        console.error(`[Community Error] ${name}:`, error.message);
    }
}

async function runCommunityCollector() {
    console.log('=== 커뮤니티 다중 카테고리 인기도 기반 수집 시작 ===');
    for (const target of TARGET_GALLERIES) {
        await scrapeGallery(target.categoryId, target.name, target.url);
        // 기존: await delay(1500 + Math.random() * 1500);
        await delay(500);
    }
    console.log('=== 커뮤니티 수집 완료 ===');
}

if (require.main === module) {
    runCommunityCollector().then(() => process.exit(0));
}

module.exports = { runCommunityCollector };