let network = null;
let nodesDataSet = new vis.DataSet();
let edgesDataSet = new vis.DataSet();

// 원본 데이터 캐싱용 배열
let rawNodes = [];
let rawEdges = [];
let isPhysicsEnabled = true;

const categorySelect = document.getElementById('categorySelect');
const refreshBtn = document.getElementById('refreshBtn');
const nodeInfo = document.getElementById('nodeInfo');
const weightSlider = document.getElementById('weightSlider');
const weightValue = document.getElementById('weightValue');
const physicsToggleBtn = document.getElementById('physicsToggleBtn');
const searchInput = document.getElementById('searchInput');
const searchBtn = document.getElementById('searchBtn');
const searchMsg = document.getElementById('searchMsg');

// 1. Vis.js Network 초기화
function initNetwork() {
    const container = document.getElementById('network-canvas');
    const data = { nodes: nodesDataSet, edges: edgesDataSet };
    
    const options = {
        nodes: {
            shape: 'dot',
            scaling: { min: 15, max: 45, label: { enabled: true, min: 12, max: 20 } },
            font: { color: '#ffffff', size: 14, strokeWidth: 2, strokeColor: '#000000' },
            color: { background: '#3b82f6', border: '#60a5fa', highlight: { background: '#ef4444', border: '#f87171' } }
        },
        edges: {
            color: { color: '#475569', highlight: '#ef4444' },
            smooth: { type: 'continuous' }
        },
        physics: {
            enabled: isPhysicsEnabled,
            barnesHut: { gravitationalConstant: -3000, centralGravity: 0.3, springLength: 95 }
        },
        interaction: { hover: true, tooltipDelay: 200 }
    };

    network = new vis.Network(container, data, options);

    // 노드 클릭 이벤트
    network.on('click', function (params) {
        if (params.nodes.length > 0) {
            updateNodeDetailPanel(params.nodes[0]);
        } else {
            nodeInfo.innerHTML = "그래프 상의 노드를 클릭하거나 검색하면 상세 빈도수와 연관 키워드가 표시됩니다.";
        }
    });
}

// 선택된 노드 상세 정보 및 연결 키워드 목록 표시 함수
function updateNodeDetailPanel(nodeId) {
    const clickedNode = nodesDataSet.get(nodeId);
    if (!clickedNode) return;

    const connectedNodeIds = network.getConnectedNodes(nodeId);
    const connectedLabels = connectedNodeIds
        .map(id => nodesDataSet.get(id)?.label)
        .filter(Boolean);

    const listHtml = connectedLabels.length > 0
        ? `<ul id="relatedList">${connectedLabels.slice(0, 10).map(lbl => `<li>${lbl}</li>`).join('')}</ul>`
        : `<p style="margin-top:6px; color:#64748b;">현재 필터 조건 내 연결된 노드가 없습니다.</p>`;

    nodeInfo.innerHTML = `
        <b>키워드:</b> <span style="color: #e94560; font-size:1rem;">${clickedNode.label}</span><br>
        <b>언급 빈도수:</b> ${clickedNode.value} 회<br>
        <b>연결된 연관 노드 (${connectedLabels.length}개):</b>
        ${listHtml}
    `;
}

// 2. 가중치 Threshold 기반 그래프 필터링 적용 함수
function applyWeightFilter() {
    const minWeight = Number(weightSlider.value);
    weightValue.innerText = minWeight;

    let filteredEdges = rawEdges.filter(edge => Number(edge.value) >= minWeight);

    // 모든 에지의 가중치가 1인 경우, 슬라이더 단계(1~10)에 따라 연결선을 대폭 가지치기
    if (filteredEdges.length === 0 && rawEdges.length > 0) {
        const maxSlider = Number(weightSlider.max);
        // 슬라이더가 최댓값에 가까워질수록 최소 5개 연결선만 남김
        const ratio = Math.pow(0.55, minWeight - 1);
        const keepCount = Math.max(5, Math.floor(rawEdges.length * ratio));
        filteredEdges = rawEdges.slice(0, keepCount);
    }

    let filteredNodes = rawNodes;
    if (minWeight > 1) {
        const activeNodeIds = new Set();
        filteredEdges.forEach(edge => {
            activeNodeIds.add(edge.from);
            activeNodeIds.add(edge.to);
        });
        filteredNodes = rawNodes.filter(node => activeNodeIds.has(node.id));
    }

    nodesDataSet.clear();
    edgesDataSet.clear();
    nodesDataSet.add(filteredNodes);
    edgesDataSet.add(filteredEdges);

    searchMsg.style.color = "#94a3b8";
    searchMsg.innerText = `필터 적용됨: 노드 ${filteredNodes.length}개 / 연결선 ${filteredEdges.length}개 표시 중`;
}

// 3. 백엔드 API 데이터 요청
async function fetchGraphData(categoryId) {
    try {
        nodeInfo.innerText = "데이터를 불러오는 중입니다...";
        searchMsg.innerText = "";
        const response = await fetch(`http://localhost:5000/api/graph/${categoryId}`);
        const result = await response.json();

        if (result.success && result.data) {
            rawNodes = result.data.nodes;
            rawEdges = result.data.edges;

            // 데이터 내 최대 가중치를 슬라이더 최댓값으로 동적 설정
            const maxWeight = rawEdges.reduce((max, e) => Math.max(max, e.value), 1);
            weightSlider.max = Math.max(maxWeight, 10);
            weightSlider.value = 1;

            applyWeightFilter();
            nodeInfo.innerText = `총 ${rawNodes.length}개 노드, ${rawEdges.length}개 연관 관계 로드 완료.`;
        } else {
            nodeInfo.innerText = "데이터를 불러오지 못했습니다.";
        }
    } catch (error) {
        console.error("API Fetch Error:", error);
        nodeInfo.innerText = "백엔드 서버와 통신 중 오류가 발생했습니다.";
    }
}

// 4. 키워드 검색 및 카메라 포커스 이동
function searchAndFocusNode() {
    const query = searchInput.value.trim().toLowerCase();
    if (!query) {
        searchMsg.innerText = "검색할 키워드를 입력하세요.";
        return;
    }

    const currentNodes = nodesDataSet.get();
    const targetNode = currentNodes.find(n => n.label.toLowerCase().includes(query));

    if (targetNode) {
        searchMsg.style.color = "#10b981";
        searchMsg.innerText = `'${targetNode.label}' 노드로 이동했습니다.`;

        // 노드 선택 하이라이트 및 카메라 포커스 애니메이션
        network.selectNodes([targetNode.id]);
        network.focus(targetNode.id, {
            scale: 1.5,
            animation: { duration: 600, easingFunction: 'easeInOutQuad' }
        });
        updateNodeDetailPanel(targetNode.id);
    } else {
        searchMsg.style.color = "#ef4444";
        searchMsg.innerText = "현재 그래프에 일치하는 키워드가 없습니다.";
    }
}

// 이벤트 리스너 등록
categorySelect.addEventListener('change', (e) => fetchGraphData(e.target.value));
refreshBtn.addEventListener('click', () => fetchGraphData(categorySelect.value));
weightSlider.addEventListener('input', applyWeightFilter);

physicsToggleBtn.addEventListener('click', () => {
    isPhysicsEnabled = !isPhysicsEnabled;
    network.setOptions({ physics: { enabled: isPhysicsEnabled } });

    if (isPhysicsEnabled) {
        physicsToggleBtn.innerText = "⚡ 물리 엔진: ON";
        physicsToggleBtn.className = "btn-active";
    } else {
        physicsToggleBtn.innerText = "⏸️ 물리 엔진: OFF";
        physicsToggleBtn.className = "btn-paused";
    }
});

searchBtn.addEventListener('click', searchAndFocusNode);
searchInput.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') searchAndFocusNode();
});

// 최초 실행
window.onload = () => {
    initNetwork();
    fetchGraphData(categorySelect.value);
};