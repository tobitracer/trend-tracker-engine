const { exec } = require('child_process');
const util = require('util');
const path = require('path');

const execPromise = util.promisify(exec);

let lastUpdatedTime = null;
let isRunning = false;

// 1. 수집 및 텍스트 분석 파이프라인 순차 실행 함수
async function runDataPipeline() {
    if (isRunning) {
        console.log('⏳ [Pipeline] 이미 데이터 수집 및 분석 작업이 진행 중입니다.');
        return { success: false, message: '이미 작업이 실행 중입니다.' };
    }

    isRunning = true;
    console.log('\n========================================');
    console.log(`🔄 [Pipeline 시작] ${new Date().toLocaleString()}`);

    try {
        const backendDir = __dirname;

        console.log('1️⃣ 뉴스 데이터 수집 중 (collector.js)...');
        await execPromise('node collector.js', { cwd: backendDir });

        console.log('2️⃣ 커뮤니티 데이터 수집 중 (communityCollector.js)...');
        await execPromise('node communityCollector.js', { cwd: backendDir });

        console.log('3️⃣ 텍스트 정제 및 가중치 연산 중 (textEngine.js)...');
        await execPromise('node textEngine.js', { cwd: backendDir });

        lastUpdatedTime = new Date().toLocaleString('ko-KR', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        });

        console.log(`✅ [Pipeline 완료] 최근 갱신 시각: ${lastUpdatedTime}`);
        console.log('========================================\n');

        return { success: true, lastUpdated: lastUpdatedTime };
    } catch (error) {
        console.error('❌ [Pipeline 오류]:', error.message);
        return { success: false, message: error.message };
    } finally {
        isRunning = false;
    }
}

function getPipelineStatus() {
    return {
        isRunning,
        lastUpdated: lastUpdatedTime || '서버 시작 후 대기 중 (수동 갱신 가능)'
    };
}

module.exports = { runDataPipeline, getPipelineStatus };