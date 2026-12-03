const express = require('express');
const router = express.Router();
const pool = require('../db');

// GET /api/graph/:categoryId - 특정 카테고리의 노드 및 에지 시각화 데이터 반환
router.get('/:categoryId', async (req, res) => {
    const { categoryId } = req.params;
    const limit = parseInt(req.query.limit) || 30;

    try {
        // 1. 해당 카테고리의 빈도수(frequency) 상위 N개 노드(Nodes) 조회
        const nodeSql = `
            SELECT node_id AS id, keyword AS label, frequency AS value
            FROM nodes
            WHERE category_id = ?
            ORDER BY frequency DESC
            LIMIT ?
        `;
        const [nodes] = await pool.query(nodeSql, [parseInt(categoryId), limit]);

        if (nodes.length === 0) {
            return res.json({ success: true, categoryId: parseInt(categoryId), data: { nodes: [], edges: [] } });
        }

        const nodeIds = nodes.map(node => node.id);

        // 2. 해당 노드들과 연결된 에지(Edges) 조회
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
        const [edges] = await pool.query(edgeSql, [parseInt(categoryId), nodeIds, nodeIds]);

        // 3. Vis.js / D3.js 호환 JSON 구조로 반환
        res.json({
            success: true,
            categoryId: parseInt(categoryId),
            data: {
                nodes: nodes,
                edges: edges
            }
        });

    } catch (error) {
        console.error('[API Error] Graph Data Fetch Failed:', error.message);
        res.status(500).json({ success: false, message: '서버 내부 오류가 발생했습니다.' });
    }
});

module.exports = router;