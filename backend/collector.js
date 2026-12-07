require('dotenv').config();
const axios = require('axios');
const pool = require('./db');

const CLIENT_ID = process.env.NAVER_CLIENT_ID;
const CLIENT_SECRET = process.env.NAVER_CLIENT_SECRET;

// 카테고리별 수집 키워드 매핑 (3: 뉴스/경제, 2: IT/기술)
const TARGET_QUERIES = [
    { categoryId: 3, keywords: ['경제', '증시', '금리', '부동산', '환율'] },
    { categoryId: 2, keywords: ['인공지능', '반도체', '클라우드', '보안', '소프트웨어'] },
    { categoryId: 4, keywords: ['게임', '애니메이션', '웹툰', '닌텐도', '피규어'] }
];

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function fetchNaverNews(categoryId, query) {
    try {
        // sort=sim: 관련도·인기도순으로 메인 이슈 기사 우선 수집
        const url = `https://openapi.naver.com/v1/search/news.json?query=${encodeURIComponent(query)}&display=20&sort=sim`;
        const response = await axios.get(url, {
            headers: {
                'X-Naver-Client-Id': CLIENT_ID,
                'X-Naver-Client-Secret': CLIENT_SECRET
            }
        });

        const items = response.data.items;
        let insertedCount = 0;

        for (let idx = 0; idx < items.length; idx++) {
            const item = items[idx];
            const cleanTitle = item.title.replace(/<[^>]*>?/gm, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
            const link = item.originallink || item.link;

            // 상위 노출 기사일수록 높은 관심도 점수 부여 (1위: 20점 ~ 20위: 1점)
            const popularityScore = Math.max(1, 20 - idx);

            const sql = `
                INSERT INTO raw_feeds (category_id, site_name, title, origin_url, likes)
                VALUES (?, 'NAVER_NEWS', ?, ?, ?)
                ON DUPLICATE KEY UPDATE likes = GREATEST(likes, VALUES(likes))
            `;
            const [result] = await pool.query(sql, [categoryId, cleanTitle, link, popularityScore]);
            if (result.affectedRows === 1) insertedCount++;
        }

        console.log(`[News - Cat ${categoryId}] '${query}' 수집 완료: 신규 ${insertedCount}건 (인기도순)`);
    } catch (error) {
        console.error(`[News Error] '${query}':`, error.message);
    }
}

async function runNewsCollector() {
    console.log('=== 네이버 뉴스 다중 카테고리 인기도순 수집 시작 ===');
    for (const group of TARGET_QUERIES) {
        for (const keyword of group.keywords) {
            await fetchNaverNews(group.categoryId, keyword);
            // 기존: await delay(1000 + Math.random() * 1000);
            await delay(250); // 0.25초로 단축 (15개 키워드 약 4초 만에 완료)
        }
    }
    console.log('=== 네이버 뉴스 수집 완료 ===');
}

if (require.main === module) {
    runNewsCollector().then(() => process.exit(0));
}

module.exports = { runNewsCollector };