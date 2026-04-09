"""
AuthentiCheck - Flask Backend (app.py)
Run: python app.py
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import json
import os
import uuid
from datetime import datetime

app = Flask(__name__)
CORS(app)

# ─── FILE PATHS ───
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PRODUCTS_FILE = os.path.join(BASE_DIR, "data", "products.json")
REPORTS_FILE  = os.path.join(BASE_DIR, "data", "reports.json")
RESULTS_FILE  = os.path.join(BASE_DIR, "data", "results.json")


# ─── HELPERS ───
def load_json(filepath):
    if not os.path.exists(filepath):
        return {}
    with open(filepath, "r") as f:
        return json.load(f)


def save_json(filepath, data):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    with open(filepath, "w") as f:
        json.dump(data, f, indent=2)


# ─── SIMPLE SENTIMENT ANALYSIS (keyword-based) ───
POSITIVE_WORDS = {
    "good","great","excellent","amazing","perfect","best","love","genuine",
    "authentic","original","quality","recommend","happy","satisfied","real",
    "legit","trusted","fast","works","awesome","superb","fantastic","nice",
    "worth","reliable","durable","strong","beautiful","smooth","clear"
}
NEGATIVE_WORDS = {
    "fake","bad","terrible","worst","horrible","broken","poor","disappointed",
    "scam","fraud","counterfeit","cheap","useless","damaged","wrong","slow",
    "refund","return","defective","lie","misleading","waste","avoid","suspicious",
    "trash","garbage","junk","overpriced","late","missing","incomplete"
}

def analyze_sentiment(text: str) -> str:
    words = text.lower().split()
    pos = sum(1 for w in words if w.strip(".,!?") in POSITIVE_WORDS)
    neg = sum(1 for w in words if w.strip(".,!?") in NEGATIVE_WORDS)
    if pos > neg:   return "positive"
    if neg > pos:   return "negative"
    return "neutral"


# ═══════════════════════════════
#   ROUTE 1: QR CODE VERIFICATION
# ═══════════════════════════════
@app.route("/verify_qr", methods=["GET"])
def verify_qr():
    product_id = request.args.get("product_id", "").strip().upper()
    if not product_id:
        return jsonify({"error": "No product_id provided"}), 400

    products = load_json(PRODUCTS_FILE)

    if product_id in products:
        product = products[product_id]

        # Check duplicate / invalid flags
        if product.get("flagged", False):
            return jsonify({
                "verified": False,
                "qr_score": 20,
                "message": "Product is flagged as potentially fake",
                "product": product,
                "product_id": product_id
            })

        return jsonify({
            "verified": True,
            "qr_score": 90,
            "message": "Verified – Found in database",
            "product": product,
            "product_id": product_id
        })
    else:
        return jsonify({
            "verified": False,
            "qr_score": 10,
            "message": "NOT FOUND – Not registered with any manufacturer",
            "product": None,
            "product_id": product_id
        })


# ═══════════════════════════════
#   ROUTE 2: REVIEW SENTIMENT
# ═══════════════════════════════
@app.route("/analyze_reviews", methods=["POST"])
def analyze_reviews():
    data = request.get_json()
    reviews = data.get("reviews", [])

    if not reviews:
        return jsonify({"review_score": 50, "positive_pct": 50, "negative_pct": 50,
                        "total": 0, "positive": 0, "negative": 0, "neutral": 0})

    sentiments = [analyze_sentiment(r) for r in reviews]
    pos     = sentiments.count("positive")
    neg     = sentiments.count("negative")
    neutral = sentiments.count("neutral")
    total   = len(sentiments)

    pos_pct = round((pos / total) * 100)
    neg_pct = round((neg / total) * 100)

    # Score: 20 baseline + up to 80 from positivity
    review_score = min(100, max(0, round(20 + pos_pct * 0.8)))

    return jsonify({
        "review_score": review_score,
        "positive_pct": pos_pct,
        "negative_pct": neg_pct,
        "total": total,
        "positive": pos,
        "negative": neg,
        "neutral": neutral,
        "sentiments": sentiments
    })


# ═══════════════════════════════
#   ROUTE 3: SELLER TRUST SCORE
# ═══════════════════════════════
@app.route("/seller_score", methods=["POST"])
def seller_score():
    data        = request.get_json()
    rating      = float(data.get("rating", 0))        # 1–5
    complaints  = int(data.get("complaints", 0))
    return_rate = float(data.get("return_rate", 0))   # %
    seller_name = data.get("seller_name", "Unknown")

    # Weighted calculation
    rating_score   = (rating / 5) * 40          # max 40
    complaint_score = max(0, 40 - complaints * 2) # max 40, decreases with complaints
    return_score   = max(0, 20 - return_rate * 0.5) # max 20

    total = round(rating_score + complaint_score + return_score)
    total = min(100, max(0, total))

    if total >= 70:
        trust_level = "Trusted"
    elif total >= 40:
        trust_level = "Moderate"
    else:
        trust_level = "Low Trust"

    return jsonify({
        "seller_score": total,
        "trust_level": trust_level,
        "seller_name": seller_name,
        "breakdown": {
            "rating_score": round(rating_score),
            "complaint_score": round(complaint_score),
            "return_score": round(return_score)
        }
    })


# ═══════════════════════════════
#   ROUTE 4: USER REPORT
# ═══════════════════════════════
@app.route("/submit_report", methods=["POST"])
def submit_report():
    data = request.get_json()
    product_id  = data.get("product_id", "UNKNOWN")
    issue_type  = data.get("issue_type", "other")
    description = data.get("description", "")

    # Load existing reports
    all_reports = load_json(REPORTS_FILE)
    if not isinstance(all_reports, list):
        all_reports = []

    report_id = "RPT-" + str(uuid.uuid4())[:6].upper()
    new_report = {
        "report_id": report_id,
        "product_id": product_id,
        "issue_type": issue_type,
        "description": description,
        "timestamp": datetime.now().isoformat()
    }
    all_reports.append(new_report)
    save_json(REPORTS_FILE, all_reports)

    # Count total reports for this product
    product_reports = [r for r in all_reports if r.get("product_id") == product_id]
    report_count    = len(product_reports)

    # Penalty increases with reports (max 40)
    report_penalty = min(40, report_count * 15)

    return jsonify({
        "success": True,
        "report_id": report_id,
        "report_count": report_count,
        "report_penalty": report_penalty,
        "message": "Report submitted successfully"
    })


# ═══════════════════════════════
#   ROUTE 5: SAVE FINAL RESULT
# ═══════════════════════════════
@app.route("/save_result", methods=["POST"])
def save_result():
    data = request.get_json()

    all_results = load_json(RESULTS_FILE)
    if not isinstance(all_results, list):
        all_results = []

    qr_score     = data.get("qr_score", 0)
    review_score = data.get("review_score", 50)
    seller_score = data.get("seller_score", 50)
    penalty      = data.get("report_penalty", 0)
    report_weight = (100 - penalty)

    final_score = round(
        qr_score * 0.45 +
        review_score * 0.25 +
        seller_score * 0.15 +
        report_weight * 0.15
    )
    final_score = min(100, max(0, final_score))

    if final_score >= 80:   verdict = "Genuine"
    elif final_score >= 50: verdict = "Suspicious"
    else:                   verdict = "Fake"

    record_id = "REC-" + str(uuid.uuid4())[:8].upper()
    record = {
        "record_id": record_id,
        "product_id": data.get("product_id"),
        "qr_score": qr_score,
        "review_score": review_score,
        "seller_score": seller_score,
        "report_penalty": penalty,
        "final_score": final_score,
        "verdict": verdict,
        "timestamp": data.get("timestamp", datetime.now().isoformat())
    }
    all_results.append(record)
    save_json(RESULTS_FILE, all_results)

    return jsonify({
        "success": True,
        "record_id": record_id,
        "final_score": final_score,
        "verdict": verdict
    })


# ═══════════════════════════════
#   ROOT HEALTH CHECK
# ═══════════════════════════════
@app.route("/", methods=["GET"])
def index():
    return jsonify({"status": "AuthentiCheck API is running ✅", "version": "1.0"})


if __name__ == "__main__":
    print("=" * 50)
    print("  AuthentiCheck Backend Starting...")
    print("  URL: http://127.0.0.1:5000")
    print("=" * 50)
    app.run(debug=True, port=5000)