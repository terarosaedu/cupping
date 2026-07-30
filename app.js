// ══════════════════════════════════════════════════
// ★ Google Apps Script 웹앱 URL ★
// 배포 후 URL을 여기에 붙여넣으세요 (apps-script.gs.txt 참고)
// cupping-notes 프로젝트와는 별도의 Google Sheet/Apps Script를 사용합니다.
// ══════════════════════════════════════════════════
const GOOGLE_SHEET_URL = 'https://script.google.com/macros/s/AKfycbyDTGcBvzv7PaCYyU4TyAWdpzR8hZLCLm0P75NXCdS557h2YH1bacTmumOwX-WNSNg/exec';
// ══════════════════════════════════════════════════

const ADMIN_CODE = '0000'; // ← 원하는 관리자 코드로 변경

// ── CoE 공식 점수 눈금: 0~5는 1단위, 6~7은 0.5단위, 7~8은 0.25단위 ──
const VALID_SCORES = [0, 1, 2, 3, 4, 5, 6, 6.5, 7, 7.25, 7.5, 7.75, 8];
const DEFAULT_SCORE = 6;

const SCORE_ITEMS = [
  { id: 'clean',      label: 'Clean Cup',   hasStrength: false },
  { id: 'sweetness',  label: 'Sweetness',   hasStrength: false },
  { id: 'acidity',    label: 'Acidity',     hasStrength: true  },
  { id: 'mouthfeel',  label: 'Mouth Feel',  hasStrength: true  },
  { id: 'flavor',     label: 'Flavor',      hasStrength: false },
  { id: 'aftertaste', label: 'Aftertaste',  hasStrength: false },
  { id: 'balance',    label: 'Balance',     hasStrength: false },
  { id: 'overall',    label: 'Overall',     hasStrength: false },
];

// ── 세션 / 샘플 상태 ──
let sessionId = 'SESS-' + Date.now();
let samples = [];
let activeIndex = 0;
let sampleSeq = 0;
let defectSeq = 0;
let activePresetId = null;
let radarChart = null;
let trendChart = null;

function makeEmptySample() {
  const scores = {};
  const strengths = {};
  SCORE_ITEMS.forEach(item => {
    scores[item.id] = DEFAULT_SCORE;
    if (item.hasStrength) strengths[item.id] = 'M';
  });
  return {
    id: ++sampleSeq,
    bean: '', origin: '', roast: '', aromaDry: '', aromaCrust: '', aromaBreak: '',
    scores, strengths,
    defects: [],
    notes: '',
  };
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('s_date').value = new Date().toISOString().slice(0, 10);
  samples.push(makeEmptySample());
  activeIndex = 0;
  renderAll();
});

// ── 탭 전환 (메인 3탭: 세션입력/내 이력/관리자) ──
function showSection(name, btn) {
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.getElementById('section-' + name).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
}

function fmtScore(v) { return String(v); }

// ── 샘플별 점수 계산 ──
function calcSampleTotals(sample) {
  const sum8 = SCORE_ITEMS.reduce((s, item) => s + sample.scores[item.id], 0);
  const deduction = sample.defects.reduce((s, d) => s + (Number(d.count) || 0) * (Number(d.intensity) || 0) * 4, 0);
  const final = sum8 - deduction + 36;
  return { sum8, deduction, final, grade: gradeFor(final) };
}

function gradeFor(score) {
  if (score >= 90) return 'Presidential Award / Best of the Best';
  if (score >= 87) return 'Cup of Excellence Selection (Optimum)';
  if (score >= 85) return 'National Award Selection (Exceptional)';
  if (score >= 80) return 'Specialty';
  if (score >= 75) return 'Commercial / Standard (Not specialty)';
  return 'Defect / Low quality';
}

function defectDetailText(sample) {
  if (sample.defects.length === 0) return '';
  return sample.defects.map(d => `${d.type} x${d.count}(강도${d.intensity})`).join(', ');
}

// ── 전체 렌더링 ──
function renderAll() {
  renderSampleTabs();
  renderSummaryTable();
  loadCurrentIntoForm();
}

// ── 샘플 탭바 ──
function renderSampleTabs() {
  const bar = document.getElementById('sampleTabbar');
  const chips = samples.map((s, i) => {
    const started = s.bean.trim().length > 0;
    const scoreLabel = started ? calcSampleTotals(s).final.toFixed(2) : '–';
    return `
      <div class="sample-chip ${i === activeIndex ? 'active' : ''} ${started ? '' : 'empty'}" onclick="setActiveSample(${i})">
        <div class="num">#${i + 1}</div>
        <div class="bean">${started ? escapeHtml(s.bean) : '미입력'}</div>
        <div class="sc">${scoreLabel}</div>
      </div>`;
  }).join('');
  bar.innerHTML = chips + `<div class="sample-chip-add" onclick="addSample()">+</div>`;
  document.getElementById('sampleCountLabel').textContent = `(${samples.length}개)`;
}

// ── 요약 테이블 ──
function renderSummaryTable() {
  const table = document.getElementById('summaryTable');
  const head = '<tr><th>#</th><th>원두명</th><th>원산지</th><th>최종점수</th><th>등급</th></tr>';
  const rows = samples.map((s, i) => {
    const started = s.bean.trim().length > 0;
    const t = calcSampleTotals(s);
    return `<tr class="${i === activeIndex ? 'current-row' : ''}">
      <td>${i + 1}</td>
      <td>${started ? escapeHtml(s.bean) : '<span class="helper-text">미입력</span>'}</td>
      <td>${escapeHtml(s.origin || '')}</td>
      <td class="sc">${started ? t.final.toFixed(2) : '–'}</td>
      <td>${started ? escapeHtml(t.grade) : ''}</td>
    </tr>`;
  }).join('');
  table.innerHTML = head + rows;
}

// ── 샘플 추가/삭제/전환 ──
function addSample() {
  samples.push(makeEmptySample());
  activeIndex = samples.length - 1;
  renderAll();
}

function bulkAddSamples() {
  const n = Math.max(1, Math.min(30, Number(document.getElementById('bulkAddCount').value) || 1));
  for (let i = 0; i < n; i++) samples.push(makeEmptySample());
  renderAll();
  showToast(`빈 샘플 ${n}개를 추가했습니다`);
}

function removeCurrentSample() {
  if (samples.length <= 1) {
    showToast('최소 1개의 샘플은 있어야 합니다');
    return;
  }
  if (!confirm(`#${activeIndex + 1} 샘플을 삭제할까요?`)) return;
  samples.splice(activeIndex, 1);
  activeIndex = Math.max(0, activeIndex - 1);
  renderAll();
}

function setActiveSample(i) {
  activeIndex = i;
  renderSampleTabs();
  renderSummaryTable();
  loadCurrentIntoForm();
}

// ── 현재 샘플 ↔ 폼 동기화 ──
function loadCurrentIntoForm() {
  const s = samples[activeIndex];
  document.getElementById('activeSampleLabel').textContent = `Sample ${activeIndex + 1}`;
  document.getElementById('c_bean').value = s.bean;
  document.getElementById('c_origin').value = s.origin;
  document.getElementById('c_roast').value = s.roast;
  document.getElementById('c_aroma_dry').value = s.aromaDry;
  document.getElementById('c_aroma_crust').value = s.aromaCrust;
  document.getElementById('c_aroma_break').value = s.aromaBreak;
  document.getElementById('c_notes').value = s.notes;
  renderScoreItems();
  renderDefects();
  updateSummary();
}

function onCurrentFieldChange(field, value) {
  samples[activeIndex][field] = value;
  if (field === 'bean' || field === 'origin') {
    renderSampleTabs();
    renderSummaryTable();
  }
}

// ── 채점 항목 렌더링 (현재 활성 샘플 기준) ──
function renderScoreItems() {
  const s = samples[activeIndex];
  const container = document.getElementById('scoreItems');
  container.innerHTML = SCORE_ITEMS.map(item => `
    <div class="score-item" data-id="${item.id}">
      <div class="score-item-head">
        <span class="score-item-name">${item.label}</span>
      </div>
      <div class="score-stepper">
        <button type="button" class="stepper-btn" onclick="stepScore('${item.id}', -1)">&minus;</button>
        <div class="stepper-value" id="val_${item.id}" onclick="openPresetOverlay('${item.id}')">${fmtScore(s.scores[item.id])}</div>
        <button type="button" class="stepper-btn" onclick="stepScore('${item.id}', 1)">+</button>
      </div>
      ${item.hasStrength ? `
      <div class="hstrength" id="strength_${item.id}">
        <button type="button" data-val="H" onclick="setStrength('${item.id}','H')">High</button>
        <button type="button" data-val="M" onclick="setStrength('${item.id}','M')">Medium</button>
        <button type="button" data-val="L" onclick="setStrength('${item.id}','L')">Low</button>
      </div>` : ''}
    </div>
  `).join('');
  SCORE_ITEMS.filter(i => i.hasStrength).forEach(i => updateStrengthButtons(i.id));
}

function stepScore(id, dir) {
  const s = samples[activeIndex];
  const cur = s.scores[id];
  let idx = VALID_SCORES.indexOf(cur);
  if (idx === -1) idx = VALID_SCORES.reduce((closest, v, i) => Math.abs(v - cur) < Math.abs(VALID_SCORES[closest] - cur) ? i : closest, 0);
  idx = Math.min(VALID_SCORES.length - 1, Math.max(0, idx + dir));
  s.scores[id] = VALID_SCORES[idx];
  document.getElementById('val_' + id).textContent = fmtScore(s.scores[id]);
  updateSummary();
}

function setStrength(id, val) {
  samples[activeIndex].strengths[id] = val;
  updateStrengthButtons(id);
}

function updateStrengthButtons(id) {
  const wrap = document.getElementById('strength_' + id);
  if (!wrap) return;
  const s = samples[activeIndex];
  wrap.querySelectorAll('button').forEach(b => {
    b.classList.toggle('selected', b.dataset.val === s.strengths[id]);
  });
}

// ── 프리셋 그리드 오버레이 ──
function openPresetOverlay(id) {
  activePresetId = id;
  const item = SCORE_ITEMS.find(i => i.id === id);
  document.getElementById('presetTitle').textContent = item.label + ' 점수 선택';
  const grid = document.getElementById('presetGrid');
  const cur = samples[activeIndex].scores[id];
  grid.innerHTML = VALID_SCORES.map(v => `
    <button type="button" class="${v === cur ? 'selected' : ''}" onclick="pickPresetScore(${v})">${fmtScore(v)}</button>
  `).join('');
  document.getElementById('presetOverlay').classList.remove('hidden');
}

function pickPresetScore(v) {
  if (!activePresetId) return;
  samples[activeIndex].scores[activePresetId] = v;
  document.getElementById('val_' + activePresetId).textContent = fmtScore(v);
  updateSummary();
  closePresetOverlay();
}

function closePresetOverlay() {
  document.getElementById('presetOverlay').classList.add('hidden');
  activePresetId = null;
}

// ── 결점 입력 (현재 활성 샘플 기준) ──
function addDefectRow() {
  samples[activeIndex].defects.push({ id: ++defectSeq, type: 'Taint', count: 1, intensity: 1 });
  renderDefects();
  updateSummary();
}

function removeDefectRow(id) {
  const s = samples[activeIndex];
  s.defects = s.defects.filter(d => d.id !== id);
  renderDefects();
  updateSummary();
}

function updateDefectField(id, field, value) {
  const d = samples[activeIndex].defects.find(x => x.id === id);
  if (!d) return;
  d[field] = (field === 'type') ? value : Number(value);
  updateSummary();
}

function renderDefects() {
  const s = samples[activeIndex];
  const container = document.getElementById('defectRows');
  if (s.defects.length === 0) {
    container.innerHTML = '<div class="helper-text">등록된 결점이 없습니다</div>';
    return;
  }
  container.innerHTML = s.defects.map(d => `
    <div class="defect-row">
      <select onchange="updateDefectField(${d.id},'type',this.value)">
        <option value="Taint" ${d.type === 'Taint' ? 'selected' : ''}>Taint</option>
        <option value="Fault" ${d.type === 'Fault' ? 'selected' : ''}>Fault</option>
      </select>
      <input type="number" min="1" step="1" value="${d.count}" style="width:56px;" placeholder="개수" onchange="updateDefectField(${d.id},'count',this.value)"/>
      <select onchange="updateDefectField(${d.id},'intensity',this.value)">
        <option value="1" ${d.intensity == 1 ? 'selected' : ''}>강도 1</option>
        <option value="2" ${d.intensity == 2 ? 'selected' : ''}>강도 2</option>
        <option value="3" ${d.intensity == 3 ? 'selected' : ''}>강도 3</option>
      </select>
      <button type="button" class="defect-remove" onclick="removeDefectRow(${d.id})">&times;</button>
    </div>
  `).join('');
}

// ── 요약 (현재 활성 샘플) ──
function updateSummary() {
  const s = samples[activeIndex];
  const t = calcSampleTotals(s);
  document.getElementById('sumFinal').textContent = t.final.toFixed(2);
  document.getElementById('sumGrade').textContent = t.grade;
  document.getElementById('sumBreakdown').textContent =
    `8항목 합계 ${t.sum8.toFixed(2)} − 결점차감 ${t.deduction.toFixed(2)} + 36`;
  renderSampleTabs();
  renderSummaryTable();
}

// ── 세션 전체 저장 ──
async function submitSession() {
  const name = document.getElementById('s_name').value.trim();
  const date = document.getElementById('s_date').value;
  const round = document.getElementById('s_round').value.trim();
  const tableNo = document.getElementById('s_table').value.trim();

  if (!name || !date) {
    showToast('이름과 날짜는 필수입니다');
    return;
  }

  const valid = samples.filter(s => s.bean.trim().length > 0);
  if (valid.length === 0) {
    showToast('원두명이 입력된 샘플이 하나도 없습니다');
    return;
  }

  const payload = valid.map(s => {
    const t = calcSampleTotals(s);
    return {
      sessionId,
      name,
      bean: s.bean,
      origin: s.origin,
      date,
      round,
      tableNo,
      roast: s.roast,
      aromaDry: s.aromaDry,
      aromaCrust: s.aromaCrust,
      aromaBreak: s.aromaBreak,
      clean: s.scores.clean,
      sweetness: s.scores.sweetness,
      acidity: s.scores.acidity,
      acidityStrength: s.strengths.acidity,
      mouthfeel: s.scores.mouthfeel,
      mouthfeelStrength: s.strengths.mouthfeel,
      flavor: s.scores.flavor,
      aftertaste: s.scores.aftertaste,
      balance: s.scores.balance,
      overall: s.scores.overall,
      hasDefect: s.defects.length > 0 ? 'Y' : 'N',
      defectDetail: defectDetailText(s),
      defectDeduction: t.deduction,
      sum8: t.sum8,
      finalScore: Number(t.final.toFixed(2)),
      grade: t.grade,
      notes: s.notes,
    };
  });

  const btn = document.getElementById('submitBtn');
  btn.disabled = true;
  btn.textContent = `저장 중... (${payload.length}개)`;

  const ok = await postToSheetBatch(payload);

  btn.disabled = false;
  btn.textContent = '세션 전체 저장';

  if (ok) {
    showToast(`${payload.length}개 샘플이 저장되었습니다`);
    resetSession(name);
  } else {
    showToast('저장에 실패했습니다. 잠시 후 다시 시도해주세요');
  }
}

function resetSession(keepName) {
  sessionId = 'SESS-' + Date.now();
  samples = [makeEmptySample()];
  activeIndex = 0;
  document.getElementById('s_name').value = keepName || '';
  document.getElementById('s_date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('s_round').value = '';
  document.getElementById('s_table').value = '';
  renderAll();
}

// ── Google Sheets 연동 (POST, 배열 일괄 저장) ──
async function postToSheetBatch(records) {
  try {
    const res = await fetch(GOOGLE_SHEET_URL, {
      method: 'POST',
      body: JSON.stringify(records),
      redirect: 'follow',
    });
    const json = await res.json();
    return json.success === true;
  } catch (e) {
    console.error('GAS 저장 오류:', e);
    return false;
  }
}

// ── Google Sheets 연동 (GET, 조회/필터) ──
async function fetchFromSheet(params) {
  try {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`${GOOGLE_SHEET_URL}?${qs}`, { redirect: 'follow' });
    return await res.json();
  } catch (e) {
    console.error('GAS 조회 오류:', e);
    return [];
  }
}

// ── 내 이력 ──
let lastHistoryRecords = [];

async function loadHistory() {
  const name = document.getElementById('h_name').value.trim();
  if (!name) {
    showToast('이름을 입력해주세요');
    return;
  }
  const params = { name };
  const bean = document.getElementById('h_bean').value.trim();
  const dateFrom = document.getElementById('h_dateFrom').value;
  const dateTo = document.getElementById('h_dateTo').value;
  if (bean) params.bean = bean;
  if (dateFrom) params.dateFrom = dateFrom;
  if (dateTo) params.dateTo = dateTo;

  const records = await fetchFromSheet(params);
  lastHistoryRecords = records;

  const card = document.getElementById('historyResultCard');
  const list = document.getElementById('historyList');
  card.style.display = 'block';
  document.getElementById('historyCount').textContent = `(${records.length}건)`;

  if (records.length === 0) {
    list.innerHTML = '<div class="helper-text">조회된 기록이 없습니다</div>';
    return;
  }

  list.innerHTML = records.map((rec, i) => `
    <div class="note-row" onclick="openDetail(${i}, 'history')">
      <div class="left">
        <span class="bean">${escapeHtml(rec.bean)}</span>
        <span class="meta">${escapeHtml(rec.date)} · ${escapeHtml(rec.origin || '')}</span>
      </div>
      <span class="score">${Number(rec.finalScore).toFixed(2)}</span>
    </div>
  `).join('');
}

// ── 관리자 ──
function checkAdminCode() {
  const input = document.getElementById('a_code').value.trim();
  if (input === ADMIN_CODE) {
    sessionStorage.setItem('cs_admin', '1');
    document.getElementById('adminGate').style.display = 'none';
    document.getElementById('adminContent').style.display = 'block';
  } else {
    document.getElementById('a_codeError').style.display = 'block';
  }
}

if (sessionStorage.getItem('cs_admin') === '1') {
  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('adminGate').style.display = 'none';
    document.getElementById('adminContent').style.display = 'block';
  });
}

let lastAdminRecords = [];

const ADMIN_COLUMNS = [
  { key: 'date', label: '날짜' },
  { key: 'name', label: '이름' },
  { key: 'bean', label: '원두명' },
  { key: 'origin', label: '원산지' },
  { key: 'finalScore', label: '최종점수' },
  { key: 'grade', label: '등급' },
  { key: 'hasDefect', label: '결점여부' },
  { key: 'sessionId', label: '세션ID' },
];

async function loadAdmin() {
  const params = {};
  const name = document.getElementById('ad_name').value.trim();
  const bean = document.getElementById('ad_bean').value.trim();
  const dateFrom = document.getElementById('ad_dateFrom').value;
  const dateTo = document.getElementById('ad_dateTo').value;
  if (name) params.name = name;
  if (bean) params.bean = bean;
  if (dateFrom) params.dateFrom = dateFrom;
  if (dateTo) params.dateTo = dateTo;

  const records = await fetchFromSheet(params);
  lastAdminRecords = records;

  const card = document.getElementById('adminResultCard');
  card.style.display = 'block';
  document.getElementById('adminCount').textContent = `(${records.length}건)`;

  const table = document.getElementById('adminTable');
  const thead = `<tr>${ADMIN_COLUMNS.map(c => `<th>${c.label}</th>`).join('')}</tr>`;
  const rows = records.map((rec, i) => `
    <tr onclick="openDetail(${i}, 'admin')" style="cursor:pointer;">
      ${ADMIN_COLUMNS.map(c => `<td>${escapeHtml(String(rec[c.key] ?? ''))}</td>`).join('')}
    </tr>
  `).join('');
  table.innerHTML = thead + rows;
}

// ── 상세 보기 (레이더 차트 + 추이 차트) ──
function openDetail(index, source) {
  const rec = source === 'history' ? lastHistoryRecords[index] : lastAdminRecords[index];
  if (!rec) return;

  document.getElementById('detailTitle').textContent = rec.bean;
  document.getElementById('detailSub').textContent =
    `${rec.name} · ${rec.date} · ${rec.origin || ''} · 최종점수 ${Number(rec.finalScore).toFixed(2)} (${rec.grade})`;
  document.getElementById('detailNotes').textContent = rec.notes ? `메모: ${rec.notes}` : '';

  const labels = SCORE_ITEMS.map(i => i.label);
  const values = SCORE_ITEMS.map(i => Number(rec[i.id]) || 0);

  if (radarChart) radarChart.destroy();
  radarChart = new Chart(document.getElementById('detailRadar'), {
    type: 'radar',
    data: {
      labels,
      datasets: [{
        label: '점수 (0~8)',
        data: values,
        borderColor: '#C3171E',
        backgroundColor: 'rgba(195,23,30,0.15)',
        pointBackgroundColor: '#C3171E',
      }],
    },
    options: {
      scales: { r: { min: 0, max: 8, ticks: { stepSize: 2 } } },
      plugins: { legend: { display: false } },
    },
  });

  const sourceList = source === 'history' ? lastHistoryRecords : lastAdminRecords;
  const sameBean = sourceList
    .filter(r => r.bean === rec.bean && r.name === rec.name)
    .sort((a, b) => new Date(a.date) - new Date(b.date));

  const trendWrap = document.getElementById('detailTrendWrap');
  if (sameBean.length > 1) {
    trendWrap.style.display = 'block';
    if (trendChart) trendChart.destroy();
    trendChart = new Chart(document.getElementById('detailTrend'), {
      type: 'line',
      data: {
        labels: sameBean.map(r => r.date),
        datasets: [{
          label: '최종점수 추이',
          data: sameBean.map(r => Number(r.finalScore)),
          borderColor: '#C3171E',
          backgroundColor: 'rgba(195,23,30,0.1)',
          tension: 0.25,
        }],
      },
      options: { plugins: { legend: { display: false } } },
    });
  } else {
    trendWrap.style.display = 'none';
  }

  document.getElementById('detailModal').classList.remove('hidden');
}

function closeDetailModal() {
  document.getElementById('detailModal').classList.add('hidden');
}

// ── 유틸 ──
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
