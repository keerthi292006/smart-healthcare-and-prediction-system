# MediSmart — Machine Learning Model Report (`ML_MODEL_REPORT.md`)

> **Important Disclaimer:** The dataset used to train and evaluate these models (`historical_appointments.csv`) is **100% synthetic** (generated for academic demonstration). These evaluation metrics reflect performance on synthetic patterns and **do not** guarantee real-world clinical effectiveness without prospective validation on real hospital records.

---

## 1. Dataset Description

- **Source File:** `historical_appointments.csv`
- **Total Records:** 50,000 rows × 15 columns
- **Duplicates Found & Removed:** 0
- **Missing Values:** `insurance_type` had **10,108** missing values (~20.2%). All other columns had 0 missing values.
- **Target Variable (`target`):**
  - `0` (Showed Up): 43,031 records (**86.06%**)
  - `1` (No-Show): 6,969 records (**13.94%**)

### Pre-Appointment Features Selected (13 Features)
Only information available **before** the appointment takes place is used, avoiding post-appointment leakage. `patient_id` is excluded because it is an identifier, not a predictive signal.

- **Numeric Features (6):** `age`, `past_no_shows`, `total_past_appointments`, `lead_time`, `distance_to_clinic`, `attendance_ratio`
- **Categorical Features (7):** `gender`, `time_of_day`, `doctor_specialty`, `insurance_type`, `day_of_week`, `is_first_appointment`, `reminder_response`

---

## 2. Preprocessing & Data Leakage Prevention

1. **Train/Test Split First:** The dataset was split into **80% training (40,000 rows)** and **20% testing (10,000 rows)** using `stratify=y` (`random_state=42`) *before* any imputation, scaling, or encoding. This guarantees zero test-set information leaks into training statistics.
2. **Missing Value Imputation (Inside `Pipeline`):**
   - Numeric features: `SimpleImputer(strategy="median")`
   - Categorical features: `SimpleImputer(strategy="most_frequent")` (handles the 10,108 missing `insurance_type` values)
3. **Feature Scaling & Encoding (Inside `ColumnTransformer`):**
   - Numeric features: `StandardScaler()`
   - Categorical features: `OneHotEncoder(handle_unknown="ignore")`
4. **Class Imbalance Handling:** Because only 13.94% of appointments are no-shows, all three models use `class_weight="balanced"` so they do not simply predict "Showed Up" for every patient.

---

## 3. Algorithms Trained (Simple-English Explanation)

1. **Logistic Regression (`max_iter=1000`, `class_weight="balanced"`):**
   - Assigns a positive or negative weight to each pre-appointment feature and combines them through a sigmoid curve to output a probability between 0 and 1. Fast, transparent, and well-calibrated.
2. **Decision Tree (`max_depth=8`, `min_samples_leaf=20`, `class_weight="balanced"`):**
   - Learns a flowchart of simple yes/no threshold rules (e.g., *did the patient reply to the reminder?* → *is lead time > 10 days?*). Easy to visualize, though a single tree can overfit or have coarser probabilities.
3. **Random Forest (`n_estimators=100`, `max_depth=12`, `min_samples_leaf=10`, `class_weight="balanced"`):**
   - Trains 100 decision trees on random subsets of data/features and averages their predictions. Reduces overfitting compared to a single Decision Tree and provides global feature importance scores.

---

## 4. Actual Evaluation Results (Test Set: 10,000 Records)

| Model | Accuracy | Precision | Recall | F1-Score | ROC-AUC | Confusion Matrix `[[TN, FP], [FN, TP]]` |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **Logistic Regression** *(Selected)* | **0.7003** | **0.2753** | **0.7044** | **0.3959** | **0.7737** | `[[6021, 2585], [412, 982]]` |
| **Decision Tree** | 0.6899 | 0.2635 | 0.6822 | 0.3802 | 0.7490 | `[[5948, 2658], [443, 951]]` |
| **Random Forest** | 0.7245 | 0.2831 | 0.6370 | 0.3920 | 0.7662 | `[[6357, 2249], [506, 888]]` |

### Why Logistic Regression Was Selected
- **Highest ROC-AUC (0.7737):** Best overall ability to rank higher-risk appointments above lower-risk ones across all probability thresholds.
- **Highest Recall (0.7044) & F1-Score (0.3959):** Catches **70.44%** of actual no-shows (`982 / 1,394`), which is the priority when the intervention is low-cost and supportive (sending a reminder or offering rescheduling).

### Generated Charts (`ml_pipeline/outputs/`)
- `eda_target_and_reminder.png` — Class distribution & no-show rate by reminder response
- `eda_correlation_heatmap.png` — Numeric feature correlation heatmap
- `model_comparison.png` — Metric bar chart & ROC curves across all 3 models
- `confusion_matrices.png` — Side-by-side confusion matrices
- `rf_feature_importance.png` — Random Forest global feature importance

---

## 5. Global Feature Importance vs. Individual Prediction Explanations

From the Random Forest model, the top **global** pre-appointment drivers across all 50,000 synthetic records are:

1. `reminder_response` (**0.2845**)
2. `lead_time` (**0.1606**)
3. `attendance_ratio` (**0.1285**)
4. `distance_to_clinic` (**0.0964**)
5. `past_no_shows` (**0.0817**)
6. `age` (**0.0651**)

> **Important Distinction:** Global feature importance shows which features matter *on average across the entire dataset*. It does **not** explain why a *single individual patient* received their specific risk score (which would require per-instance explanation methods such as SHAP or local feature contributions).

---

## 6. Ethical Use & Limitations

- **Supportive Interventions Only:** Risk tiers (`Low` ≤ 0.30, `Medium` 0.31–0.60, `High` > 0.60) are used in MediSmart strictly to trigger **friendly reminders and easy rescheduling options**—never to deny, penalize, or restrict patient access to healthcare.
- **Synthetic Data Limitation:** `historical_appointments.csv` is synthetic; feature distributions, missingness in `insurance_type`, and class relationships may differ significantly from real clinic populations.
- **Missing-Value Handling at Inference:** Patient profile fields (`age`, `gender`, `insurance_type`, `distance_to_clinic`) are passed when provided in the patient's profile; any unprovided fields (and `reminder_response` prior to reminder delivery) are passed as `NaN` / `None` so the pipeline's trained `SimpleImputer` handles them consistently with training rather than inventing hardcoded values.
