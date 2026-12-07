const express = require('express');
const router = express.Router();
const pool = require('../db');

// 1. GET /api/graph/:categoryId - 노드, 에지 및 카테고리 대표 브리핑용 최신 원문 반환
router.get('/:categoryId', async (req, res) => {
    const categoryId = parseInt(req.params.categoryId);
    const limit = parseInt(req.query.limit) || 30;

    try {
        // 상위 빈도 노드 조회
        const nodeSql = `
            SELECT node_id AS id, keyword AS label, frequency AS value
            FROM nodes
            WHERE category_id = ?
            ORDER BY frequency DESC
            LIMIT ?
        `;
        const [nodes] = await pool.query(nodeSql, [categoryId, limit]);

        if (nodes.length === 0) {
            return res.json({
                success: true,
                categoryId,
                data: { nodes: [], edges: [], recentFeeds: [] }
            });
        }

        const nodeIds = nodes.map(node => node.id);

        // 연결 에지 조회
        const edgeSql = `
            SELECT 
                edge_id AS id, 
                source_node_id AS 'from', 
                target_node_id AS 'to', 
                weight AS value
            FROM edges
            WHERE category_id = ? 
              AND source_node_id IN (?) 
              AND target_node_id IN (?)
            ORDER BY weight DESC
        `;
        const [edges] = await pool.query(edgeSql, [categoryId, nodeIds, nodeIds]);

        // 10주차 추가: 해당 카테고리의 최신 대표 기사/게시글 5건 조회
        const recentFeedSql = `
            SELECT feed_id, site_name, title, origin_url, views, likes, created_at
            FROM raw_feeds
            WHERE category_id = ?
            ORDER BY (likes * 5 + views) DESC, feed_id DESC
            LIMIT 5
        `;
        const [recentFeeds] = await pool.query(recentFeedSql, [categoryId]);

        res.json({
            success: true,
            categoryId,
            data: {
                nodes,
                edges,
                recentFeeds
            }
        });

    } catch (error) {
        console.error('[API Error] Graph Data Fetch Failed:', error.message);
        res.status(500).json({ success: false, message: '서버 내부 오류가 발생했습니다.' });
    }
});

// 2. 10주차 추가: GET /api/graph/:categoryId/feeds?keyword=단어 - 특정 키워드 포함 원문 및 링크 조회
router.get('/:categoryId/feeds', async (req, res) => {
    const categoryId = parseInt(req.params.categoryId);
    const keyword = (req.query.keyword || '').trim();

    if (!keyword) {
        return res.json({ success: true, feeds: [] });
    }

    try {
        const sql = `
            SELECT feed_id, site_name, title, origin_url, views, likes, created_at
            FROM raw_feeds
            WHERE category_id = ? AND title LIKE ?
            ORDER BY (likes * 5 + views) DESC, feed_id DESC
            LIMIT 6
        `;
        const [feeds] = await pool.query(sql, [categoryId, `%${keyword}%`]);

        res.json({
            success: true,
            keyword,
            feeds
        });
    } catch (error) {
        console.error('[API Error] Keyword Feeds Fetch Failed:', error.message);
        res.status(500).json({ success: false, message: '원문 조회 중 오류가 발생했습니다.' });
    }
});

module.exports = router;