require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const cron = require('node-cron');
const graphRouter = require('./routes/graph');
const chatRouter = require('./routes/chat'); // <-- 1. 여기에 추가
const { runDataPipeline, getPipelineStatus } = require('./pipeline');

const app = express();
const PORT = process.env.PORT || 5000;

// 미들웨어 설정
app.use(cors());
app.use(express.json());

// 프론트엔드 정적 파일(HTML/JS/CSS) 제공 설정
app.use(express.static(path.join(__dirname, '../frontend')));

// API 라우터 등록
app.use('/api/graph', graphRouter);
app.use('/api/chat', chatRouter); 

// 8주차 추가: 파이프라인 상태 조회 및 즉시 수집 실행 API
app.get('/api/pipeline/status', (req, res) => {
    res.json({ success: true, ...getPipelineStatus() });
});

app.post('/api/pipeline/run', async (req, res) => {
    const result = await runDataPipeline();
    res.json(result);
});

// 메인 페이지 접속 시 frontend/index.html 라우팅
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// 8주차 추가: 매 30분마다 자동 데이터 수집 및 가중치 연산 스케줄러 실행
cron.schedule('*/30 * * * *', () => {
    console.log('⏰ [Cron Scheduler] 정기 트렌드 데이터 수집 및 분석을 시작합니다.');
    runDataPipeline();
});

// 서버 실행
app.listen(PORT, () => {
    console.log('========================================');
    console.log('🚀 Trend Tracker Dashboard Running!');
    console.log(`📡 URL: http://localhost:${PORT}`);
    console.log('⏰ Auto-Sync Scheduler: Active (Every 30 mins)');
    console.log('========================================');
});