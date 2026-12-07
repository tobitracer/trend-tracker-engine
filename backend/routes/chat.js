require('dotenv').config();
const express = require('express');
const router = express.Router();
const axios = require('axios');
const pool = require('../db');

// POST /api/chat - DB 기반 RAG 트렌드 AI 챗봇
router.post('/', async (req, res) => {
    const { categoryId, categoryName, selectedKeyword, message } = req.body;
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();

    if (!apiKey) {
        return res.status(500).json({
            success: false,
            message: '.env 파일에 GEMINI_API_KEY가 비어 있습니다. 키를 입력하고 서버를 재시작해 주세요.'
        });
    }

    if (!message || !message.trim()) {
        return res.status(400).json({ success: false, message: '질문 내용을 입력해 주세요.' });
    }

    try {
        // 1. 현재 카테고리의 상위 핵심 키워드 10개 조회
        const [topNodes] = await pool.query(
            `SELECT keyword, frequency FROM nodes WHERE category_id = ? ORDER BY frequency DESC LIMIT 10`,
            [categoryId]
        );
        const keywordSummary = topNodes.map(n => `${n.keyword}(${n.frequency}회)`).join(', ');

        // 2. 검색어 추출
        const queryTokens = message
            .replace(/[^\w\s가-힣]/g, ' ')
            .split(/\s+/)
            .filter(w => w.length >= 2 && !['무슨', '일이야', '알려줘', '요약해줘', '설명해줘', '왜', '어떻게', '최근', '요즘', '이슈'].includes(w));

        if (selectedKeyword && !queryTokens.includes(selectedKeyword)) {
            queryTokens.unshift(selectedKeyword);
        }

        // 3. 관련 원문 피드 조회 (MySQL only_full_group_by 호환: MAX(feed_id) 사용)
        let matchedFeeds = [];
        if (queryTokens.length > 0) {
            const likeClauses = queryTokens.slice(0, 4).map(() => `title LIKE ?`).join(' OR ');
            const likeParams = queryTokens.slice(0, 4).map(t => `%${t}%`);
            const [rows] = await pool.query(
                `SELECT site_name, title FROM raw_feeds WHERE category_id = ? AND (${likeClauses}) GROUP BY site_name, title ORDER BY MAX(feed_id) DESC LIMIT 10`,
                [categoryId, ...likeParams]
            );
            matchedFeeds = rows;
        }

        if (matchedFeeds.length < 5) {
            const [fallbackRows] = await pool.query(
                `SELECT site_name, title FROM raw_feeds WHERE category_id = ? GROUP BY site_name, title ORDER BY MAX(feed_id) DESC LIMIT 8`,
                [categoryId]
            );
            matchedFeeds = [...matchedFeeds, ...fallbackRows].slice(0, 12);
        }

        const feedContext = matchedFeeds.length > 0
            ? matchedFeeds.map((f, i) => `${i + 1}. [${f.site_name === 'NAVER_NEWS' ? '뉴스' : '커뮤니티'}] ${f.title}`).join('\n')
            : '수집된 관련 피드가 없습니다.';

        // 4. 프롬프트 구성
        const prompt = `당신은 실시간 트렌드 분석 대시보드 'Trend Tracker Engine'의 AI 애널리스트입니다.
아래 제공된 [수집된 실시간 데이터]만을 근거로 사용자의 질문에 한국어로 명확하고 간결하게 답변하세요.
데이터에 없는 내용은 지어내지 말고 "수집된 데이터 내에서는 해당 세부 내용을 확인할 수 없습니다"라고 솔직히 안내하세요.
답변은 핵심 위주로 3~5문장 또는 불릿 포인트로 가독성 좋게 정리하세요.

[현재 카테고리]: ${categoryName || categoryId}
[현재 선택된 노드 키워드]: ${selectedKeyword || '없음'}
[카테고리 주요 키워드 TOP 10]: ${keywordSummary || '없음'}

[수집된 실시간 데이터 (기사 및 게시글 제목)]:
${feedContext}

[사용자 질문]: ${message}`;

        // 5. Gemini API 호출
        const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;
        const response = await axios.post(
            geminiUrl,
            {
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    temperature: 0.3,
                    maxOutputTokens: 600
                }
            },
            {
                headers: { 'Content-Type': 'application/json' },
                timeout: 20000
            }
        );

        const aiReply = response.data?.candidates?.[0]?.content?.parts?.[0]?.text
            || 'AI 응답을 생성하지 못했습니다.';

        res.json({
            success: true,
            reply: aiReply.trim(),
            referencedCount: matchedFeeds.length
        });

    } catch (error) {
        const apiDetail = error.response?.data?.error?.message || error.message;
        console.error('[AI Chat Error]:', apiDetail);
        res.status(500).json({
            success: false,
            message: `AI 분석 오류: ${apiDetail}`
        });
    }
});

module.exports = router;