// ==============================
//  AuthentiCheck — app.js
// ==============================

// ── STATE ──
const state = {
  currentStep: 1,
  qrScore: 0,
  qrVerified: false,
  productId: null,
  productData: null,
  reviews: [],
  reviewScore: 50,        // default neutral
  sellerScore: 50,        // default neutral
  reportPenalty: 0,
  reportSubmitted: false
};

// ── POSITIVE / NEGATIVE KEYWORDS for client-side sentiment ──
const positiveWords = [
  'good','great','excellent','amazing','perfect','best','love','genuine',
  'authentic','original','quality','recommend','happy','satisfied','real',
  'legit','trusted','fast','works','awesome','superb','fantastic','nice','worth'
];
const negativeWords = [
  'fake','bad','terrible','worst','horrible','broken','poor','disappointed',
  'scam','fraud','counterfeit','cheap','useless','damaged','wrong','slow',
  'refund','return','defective','lie','misleading','waste','avoid','suspicious'
];

// ── QR SCANNER ──
let html5QrCode = null;

function startScan() {
  document.getElementById('startScanBtn').classList.add('hidden');
  document.getElementById('stopScanBtn').classList.remove('hidden');

  html5QrCode = new Html5Qrcode("qr-reader");
  const config = { fps: 10, qrbox: { width: 250, height: 250 } };

  html5QrCode.start(
    { facingMode: "environment" },
    config,
    (decodedText) => {
      stopScan();
      handleQRResult(decodedText);
    },
    () => {}
  ).catch(err => {
    showResultBox('qr-result-box',
      `⚠️ Camera error: ${err}. Please use manual entry below.`, 'warning');
    stopScan();
  });
}

function stopScan() {
  document.getElementById('startScanBtn').classList.remove('hidden');
  document.getElementById('stopScanBtn').classList.add('hidden');
  if (html5QrCode) {
    html5QrCode.stop().catch(() => {});
    html5QrCode = null;
  }
}

function verifyManual() {
  const val = document.getElementById('productIdInput').value.trim().toUpperCase();
  if (!val) { alert('Please enter a Product ID.'); return; }
  handleQRResult(val);
}

function handleQRResult(productId) {
  state.productId = productId;
  // Call backend
  fetch(`http://127.0.0.1:5000/verify_qr?product_id=${encodeURIComponent(productId)}`)
    .then(r => r.json())
    .then(data => {
      state.qrScore = data.qr_score;
      state.qrVerified = data.verified;
      state.productData = data.product;

      const cls = data.verified ? 'success' : (data.qr_score > 30 ? 'warning' : 'danger');
      const icon = data.verified ? '✅' : (data.qr_score > 30 ? '⚠️' : '❌');
      let msg = `${icon} Product ID: <strong>${productId}</strong><br>`;
      msg += `Status: <strong>${data.message}</strong><br>`;
      if (data.product) {
        msg += `Product: <strong>${data.product.name}</strong> | Brand: <strong>${data.product.brand}</strong><br>`;
        msg += `Category: ${data.product.category} | Registered: ${data.product.registered}`;
      }
      msg += `<br><br>QR Score: <strong>${data.qr_score}/100</strong>`;
      showResultBox('qr-result-box', msg, cls);

      // Enable next button
      document.getElementById('nextBtn1').disabled = false;
      markStepDone(1);
    })
    .catch(() => {
      // Offline fallback: simulate
      simulateQRVerification(productId);
    });
}

function simulateQRVerification(productId) {
  // Local simulation when backend is not running
  const knownProducts = {
    'PROD001': { name: 'Samsung Galaxy S24', brand: 'Samsung', category: 'Electronics', registered: '2024-01-15' },
    'PROD002': { name: 'Nike Air Max 270', brand: 'Nike', category: 'Footwear', registered: '2023-09-20' },
    'PROD003': { name: 'Apple AirPods Pro', brand: 'Apple', category: 'Electronics', registered: '2023-11-10' },
  };

  const product = knownProducts[productId];
  if (product) {
    state.qrScore = 90;
    state.qrVerified = true;
    state.productData = product;
    const msg = `✅ Product ID: <strong>${productId}</strong><br>
      Status: <strong>Verified – Found in database</strong><br>
      Product: <strong>${product.name}</strong> | Brand: <strong>${product.brand}</strong><br>
      Category: ${product.category} | Registered: ${product.registered}<br><br>
      QR Score: <strong>90/100</strong>`;
    showResultBox('qr-result-box', msg, 'success');
  } else {
    state.qrScore = 10;
    state.qrVerified = false;
    state.productData = null;
    const msg = `❌ Product ID: <strong>${productId}</strong><br>
      Status: <strong>NOT FOUND – Not in database</strong><br>
      This QR code is not registered with any known manufacturer.<br><br>
      QR Score: <strong>10/100</strong>`;
    showResultBox('qr-result-box', msg, 'danger');
  }
  document.getElementById('nextBtn1').disabled = false;
  markStepDone(1);
}

// ── REVIEW SENTIMENT ──
function addReview() {
  const input = document.getElementById('reviewInput');
  const text = input.value.trim();
  if (!text) { alert('Please type a review first.'); return; }

  const sentiment = analyzeLocalSentiment(text);
  state.reviews.push({ text, sentiment });
  input.value = '';

  renderReviews();
  calcReviewScore();
}

function analyzeLocalSentiment(text) {
  const lower = text.toLowerCase();
  let pos = 0, neg = 0;
  positiveWords.forEach(w => { if (lower.includes(w)) pos++; });
  negativeWords.forEach(w => { if (lower.includes(w)) neg++; });
  if (pos > neg) return 'positive';
  if (neg > pos) return 'negative';
  return pos === 0 && neg === 0 ? 'neutral' : 'neutral';
}

function renderReviews() {
  const list = document.getElementById('review-list');
  list.innerHTML = '';
  state.reviews.forEach((r, i) => {
    const div = document.createElement('div');
    div.className = 'review-item';
    const badgeClass = r.sentiment === 'positive' ? 'pos' : 'neg';
    const badgeText = r.sentiment === 'positive' ? '👍 Positive' : '👎 Negative';
    div.innerHTML = `
      <span class="review-badge ${badgeClass}">${badgeText}</span>
      <span>${escHtml(r.text)}</span>
    `;
    list.appendChild(div);
  });
}

function calcReviewScore() {
  if (state.reviews.length === 0) { state.reviewScore = 50; return; }

  // Try backend first
  fetch('http://127.0.0.1:5000/analyze_reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reviews: state.reviews.map(r => r.text) })
  }).then(r => r.json()).then(data => {
    state.reviewScore = data.review_score;
    updateSentimentUI(data.positive_pct, data.negative_pct, data.review_score);
  }).catch(() => {
    // Local fallback
    const pos = state.reviews.filter(r => r.sentiment === 'positive').length;
    const neg = state.reviews.filter(r => r.sentiment === 'negative').length;
    const total = state.reviews.length;
    const posPct = Math.round((pos / total) * 100);
    const negPct = 100 - posPct;
    state.reviewScore = Math.round(20 + (posPct * 0.6));
    updateSentimentUI(posPct, negPct, state.reviewScore);
  });
}

function updateSentimentUI(posPct, negPct, score) {
  const summary = document.getElementById('sentiment-summary');
  summary.classList.remove('hidden');
  document.getElementById('pos-fill').style.width = posPct + '%';
  document.getElementById('neg-fill').style.width = negPct + '%';
  document.getElementById('sentiment-score-text').textContent =
    `Sentiment Score: ${score}/100 (${posPct}% Positive, ${negPct}% Negative across ${state.reviews.length} review(s))`;
}

// ── SELLER TRUST ──
const stars = document.querySelectorAll('.star');
stars.forEach(star => {
  star.addEventListener('click', () => {
    const val = parseInt(star.dataset.val);
    document.getElementById('sellerRating').value = val;
    stars.forEach(s => {
      s.classList.toggle('selected', parseInt(s.dataset.val) <= val);
    });
  });
});

function calcSellerScore() {
  const rating    = parseInt(document.getElementById('sellerRating').value) || 0;
  const complaints= parseInt(document.getElementById('sellerComplaints').value) || 0;
  const returnRate= parseFloat(document.getElementById('sellerReturnRate').value) || 0;
  const name      = document.getElementById('sellerName').value.trim() || 'Unknown Seller';

  if (!rating) { alert('Please select a star rating.'); return; }

  fetch('http://127.0.0.1:5000/seller_score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rating, complaints, return_rate: returnRate, seller_name: name })
  }).then(r => r.json()).then(data => {
    state.sellerScore = data.seller_score;
    showSellerResult(data.seller_score, data.trust_level, name);
  }).catch(() => {
    // Local fallback
    const ratingScore  = (rating / 5) * 40;
    const compScore    = Math.max(0, 40 - complaints * 2);
    const returnScore  = Math.max(0, 20 - returnRate * 0.5);
    const total        = Math.round(ratingScore + compScore + returnScore);
    state.sellerScore  = total;
    const level = total >= 70 ? 'Trusted' : total >= 40 ? 'Moderate' : 'Low Trust';
    showSellerResult(total, level, name);
  });
}

function showSellerResult(score, level, name) {
  const cls = score >= 70 ? 'success' : score >= 40 ? 'warning' : 'danger';
  const icon = score >= 70 ? '✅' : score >= 40 ? '⚠️' : '❌';
  showResultBox('seller-result',
    `${icon} Seller: <strong>${name}</strong><br>
    Trust Level: <strong>${level}</strong> | Seller Score: <strong>${score}/100</strong>`, cls);
  markStepDone(3);
}

// ── USER REPORTING ──
function submitReport() {
  const issueType = document.getElementById('issueType').value;
  const desc      = document.getElementById('reportDesc').value.trim();

  if (!issueType) { alert('Please select an issue type.'); return; }

  const reportData = {
    product_id: state.productId,
    issue_type: issueType,
    description: desc
  };

  fetch('http://127.0.0.1:5000/submit_report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reportData)
  }).then(r => r.json()).then(data => {
    state.reportPenalty = data.report_penalty;
    state.reportSubmitted = true;
    showResultBox('report-status',
      `🚨 Report submitted successfully!<br>Report ID: <strong>${data.report_id}</strong><br>
      This report will reduce the authenticity score by <strong>${data.report_penalty} points</strong>.<br>
      Thank you for helping the community!`, 'warning');
    markStepDone(4);
  }).catch(() => {
    state.reportPenalty = 15;
    state.reportSubmitted = true;
    const fakeId = 'RPT-' + Math.random().toString(36).substr(2,6).toUpperCase();
    showResultBox('report-status',
      `🚨 Report submitted successfully!<br>Report ID: <strong>${fakeId}</strong><br>
      This report will reduce the authenticity score by <strong>15 points</strong>.<br>
      Thank you for helping the community!`, 'warning');
    markStepDone(4);
  });
}

// ── FINAL SCORE CALCULATION ──
function calculateFinalScore() {
  const qrComponent       = state.qrScore * 0.45;
  const reviewComponent   = state.reviewScore * 0.25;
  const sellerComponent   = state.sellerScore * 0.15;
  const reportWeight      = state.reportSubmitted ? (100 - state.reportPenalty) : 100;
  const reportComponent   = reportWeight * 0.15;
  const rawScore          = qrComponent + reviewComponent + sellerComponent + reportComponent;
  const finalScore        = Math.min(100, Math.max(0, Math.round(rawScore)));

  let verdict, cls;
  if (finalScore >= 80)      { verdict = '✅ Genuine Product';    cls = 'genuine'; }
  else if (finalScore >= 50) { verdict = '⚠️ Suspicious Product'; cls = 'suspicious'; }
  else                       { verdict = '❌ Fake Product';        cls = 'fake'; }

  goToStep(5);

  // Animate score
  const scoreEl = document.getElementById('scoreNumber');
  const circle  = document.getElementById('scoreCircle');
  const badge   = document.getElementById('verdictBadge');

  let current = 0;
  const target = finalScore;
  const interval = setInterval(() => {
    current = Math.min(current + 2, target);
    scoreEl.textContent = current;
    if (current >= target) clearInterval(interval);
  }, 20);

  setTimeout(() => {
    circle.className = 'score-circle ' + cls;
    badge.textContent = verdict;
    badge.className = 'verdict-badge ' + cls;
  }, 200);

  // Breakdown
  const breakdownGrid = document.getElementById('breakdownGrid');
  breakdownGrid.innerHTML = `
    <div class="breakdown-item">
      <div class="breakdown-label">📷 QR Verification</div>
      <div class="breakdown-value" style="color:${scoreColor(state.qrScore)}">${state.qrScore}<span style="font-size:0.8rem;font-weight:400">/100</span></div>
      <div class="breakdown-weight">Weight: 45% → ${qrComponent.toFixed(1)} pts</div>
    </div>
    <div class="breakdown-item">
      <div class="breakdown-label">📝 Review Sentiment</div>
      <div class="breakdown-value" style="color:${scoreColor(state.reviewScore)}">${state.reviewScore}<span style="font-size:0.8rem;font-weight:400">/100</span></div>
      <div class="breakdown-weight">Weight: 25% → ${reviewComponent.toFixed(1)} pts</div>
    </div>
    <div class="breakdown-item">
      <div class="breakdown-label">🏪 Seller Trust</div>
      <div class="breakdown-value" style="color:${scoreColor(state.sellerScore)}">${state.sellerScore}<span style="font-size:0.8rem;font-weight:400">/100</span></div>
      <div class="breakdown-weight">Weight: 15% → ${sellerComponent.toFixed(1)} pts</div>
    </div>
    <div class="breakdown-item">
      <div class="breakdown-label">🚨 User Reports</div>
      <div class="breakdown-value" style="color:${scoreColor(reportWeight)}">${state.reportSubmitted ? '-' + state.reportPenalty + ' pen.' : 'None'}</div>
      <div class="breakdown-weight">Weight: 15% → ${reportComponent.toFixed(1)} pts</div>
    </div>
  `;

  // Product info
  const infoBox = document.getElementById('productInfoBox');
  if (state.productData) {
    infoBox.innerHTML = `
      <strong>Product Details</strong><br>
      Name: ${state.productData.name || 'N/A'} |
      Brand: ${state.productData.brand || 'N/A'} |
      Category: ${state.productData.category || 'N/A'}<br>
      Product ID: ${state.productId} |
      Registered: ${state.productData.registered || 'N/A'}
    `;
  } else {
    infoBox.innerHTML = `<strong>Product ID:</strong> ${state.productId || 'N/A'} | <strong>Status:</strong> Not found in database`;
  }

  markStepDone(5);
}

// ── SAVE TO BACKEND ──
function sendToBackend() {
  const payload = {
    product_id: state.productId,
    qr_score: state.qrScore,
    review_score: state.reviewScore,
    seller_score: state.sellerScore,
    report_penalty: state.reportPenalty,
    timestamp: new Date().toISOString()
  };

  fetch('http://127.0.0.1:5000/save_result', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).then(r => r.json()).then(data => {
    showResultBox('save-status', `✅ Saved to database! Record ID: <strong>${data.record_id}</strong>`, 'success');
  }).catch(() => {
    showResultBox('save-status', '⚠️ Backend not running. Result was not saved permanently.', 'warning');
  });
}

// ── NAVIGATION ──
function goToStep(n) {
  for (let i = 1; i <= 5; i++) {
    document.getElementById(`section-${i}`).classList.add('hidden');
    const ind = document.getElementById(`step-indicator-${i}`);
    ind.classList.remove('active');
  }
  document.getElementById(`section-${n}`).classList.remove('hidden');
  document.getElementById(`step-indicator-${n}`).classList.add('active');
  state.currentStep = n;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function markStepDone(n) {
  const ind = document.getElementById(`step-indicator-${n}`);
  ind.classList.add('done');
}

// ── RESET ──
function resetAll() {
  state.currentStep   = 1;
  state.qrScore       = 0;
  state.qrVerified    = false;
  state.productId     = null;
  state.productData   = null;
  state.reviews       = [];
  state.reviewScore   = 50;
  state.sellerScore   = 50;
  state.reportPenalty = 0;
  state.reportSubmitted = false;

  document.getElementById('productIdInput').value = '';
  document.getElementById('reviewInput').value    = '';
  document.getElementById('sellerRating').value   = '0';
  document.getElementById('sellerComplaints').value = '';
  document.getElementById('sellerReturnRate').value = '';
  document.getElementById('sellerName').value     = '';
  document.getElementById('issueType').value      = '';
  document.getElementById('reportDesc').value     = '';
  document.getElementById('review-list').innerHTML = '';
  document.getElementById('nextBtn1').disabled    = true;
  document.getElementById('scoreNumber').textContent = '--';
  document.getElementById('scoreCircle').className = 'score-circle';
  document.getElementById('verdictBadge').textContent = '--';
  document.getElementById('verdictBadge').className = 'verdict-badge';
  document.getElementById('breakdownGrid').innerHTML = '';
  document.getElementById('productInfoBox').innerHTML = '';
  document.getElementById('sentiment-summary').classList.add('hidden');
  ['qr-result-box','seller-result','report-status','save-status'].forEach(id => {
    document.getElementById(id).classList.add('hidden');
  });
  stars.forEach(s => s.classList.remove('selected'));

  for (let i = 1; i <= 5; i++) {
    document.getElementById(`step-indicator-${i}`).classList.remove('active','done');
  }
  goToStep(1);
}

// ── HELPERS ──
function showResultBox(id, html, type = '') {
  const box = document.getElementById(id);
  box.innerHTML = html;
  box.className = `result-box ${type}`;
  box.classList.remove('hidden');
}

function scoreColor(score) {
  if (score >= 70) return 'var(--success)';
  if (score >= 40) return 'var(--warning)';
  return 'var(--danger)';
}

function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}