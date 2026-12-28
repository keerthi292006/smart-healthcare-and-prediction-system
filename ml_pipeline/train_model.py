import json
import os
import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_PATH = os.path.join(BASE_DIR, "historical_appointments.csv")
MODEL_OUT = os.path.join(BASE_DIR, "no_show_risk_model.pkl")
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "outputs")
METRICS_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "model_metrics.json")

os.makedirs(OUTPUT_DIR, exist_ok=True)
sns.set_theme(style="whitegrid")


def run_eda(df: pd.DataFrame) -> dict:
    """Perform basic EDA and save summary charts."""
    eda_summary = {
        "total_rows": int(len(df)),
        "total_columns": int(df.shape[1]),
        "duplicates_removed": 0,
        "missing_values": {k: int(v) for k, v in df.isnull().sum().items() if v > 0},
        "no_show_rate": round(float(df["target"].mean()), 4),
    }

    # Chart 1: Target distribution & Reminder Response vs No-Show Rate
    fig, axes = plt.subplots(1, 2, figsize=(11, 4.2))
    counts = df["target"].value_counts().sort_index()
    axes[0].bar(["Showed Up (0)", "No-Show (1)"], counts.values, color=["#0d9488", "#dc2626"])
    axes[0].set_title("Appointment Attendance Distribution (Synthetic Data)")
    axes[0].set_ylabel("Count")
    for i, v in enumerate(counts.values):
        axes[0].text(i, v + 400, f"{v:,}", ha="center", fontweight="bold")

    rem_rates = df.groupby("reminder_response")["target"].mean() * 100
    axes[1].bar(["No Reminder Reply (0)", "Replied to Reminder (1)"], rem_rates.values, color=["#d97706", "#0f1e36"])
    axes[1].set_title("No-Show Rate (%) by Reminder Response")
    axes[1].set_ylabel("No-Show Rate (%)")
    for i, v in enumerate(rem_rates.values):
        axes[1].text(i, v + 0.5, f"{v:.1f}%", ha="center", fontweight="bold")

    plt.tight_layout()
    plt.savefig(os.path.join(OUTPUT_DIR, "eda_target_and_reminder.png"), dpi=150)
    plt.close()

    # Chart 2: Numeric correlation heatmap
    num_cols = [
        "age",
        "past_no_shows",
        "total_past_appointments",
        "lead_time",
        "distance_to_clinic",
        "attendance_ratio",
        "is_first_appointment",
        "reminder_response",
        "target",
    ]
    plt.figure(figsize=(9, 7))
    corr = df[num_cols].corr()
    sns.heatmap(corr, annot=True, fmt=".2f", cmap="YlGnBu", square=True, linewidths=0.5)
    plt.title("Correlation Heatmap (Numeric Features & Target)")
    plt.tight_layout()
    plt.savefig(os.path.join(OUTPUT_DIR, "eda_correlation_heatmap.png"), dpi=150)
    plt.close()

    return eda_summary


def main():
    print("1. Loading dataset...")
    df = pd.read_csv(DATA_PATH)
    raw_rows = len(df)
    dup_count = int(df.duplicated().sum())
    if dup_count > 0:
        df = df.drop_duplicates().reset_index(drop=True)

    print(f"   Loaded {raw_rows:,} rows, {df.shape[1]} columns. Duplicates removed: {dup_count}")
    eda_summary = run_eda(df)
    eda_summary["duplicates_removed"] = dup_count

    # 2. Select pre-appointment features only (exclude patient_id and target)
    numeric_features = [
        "age",
        "past_no_shows",
        "total_past_appointments",
        "lead_time",
        "distance_to_clinic",
        "attendance_ratio",
    ]
    categorical_features = [
        "gender",
        "time_of_day",
        "doctor_specialty",
        "insurance_type",
        "day_of_week",
        "is_first_appointment",
        "reminder_response",
    ]
    feature_cols = numeric_features + categorical_features

    X = df[feature_cols]
    y = df["target"].astype(int)

    # 3. Split BEFORE fitting any imputer/scaler/encoder to prevent data leakage
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    numeric_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("onehot", OneHotEncoder(handle_unknown="ignore")),
        ]
    )

    preprocessor = ColumnTransformer(
        transformers=[
            ("num", numeric_transformer, numeric_features),
            ("cat", categorical_transformer, categorical_features),
        ]
    )

    # 4. Define 3 interpretable ML models
    candidates = {
        "Logistic Regression": LogisticRegression(
            max_iter=1000, class_weight="balanced", random_state=42
        ),
        "Decision Tree": DecisionTreeClassifier(
            max_depth=8, min_samples_leaf=20, class_weight="balanced", random_state=42
        ),
        "Random Forest": RandomForestClassifier(
            n_estimators=100,
            max_depth=12,
            min_samples_leaf=10,
            class_weight="balanced",
            random_state=42,
            n_jobs=-1,
        ),
    }

    results = []
    trained_pipelines = {}
    roc_curves = {}
    conf_matrices = {}

    for name, estimator in candidates.items():
        print(f"Training {name}...")
        pipe = Pipeline(steps=[("preprocessor", preprocessor), ("classifier", estimator)])
        pipe.fit(X_train, y_train)

        y_pred = pipe.predict(X_test)
        y_proba = pipe.predict_proba(X_test)[:, 1]

        acc = float(accuracy_score(y_test, y_pred))
        prec = float(precision_score(y_test, y_pred, zero_division=0))
        rec = float(recall_score(y_test, y_pred, zero_division=0))
        f1 = float(f1_score(y_test, y_pred, zero_division=0))
        auc = float(roc_auc_score(y_test, y_proba))
        cm = confusion_matrix(y_test, y_pred).tolist()
        fpr, tpr, _ = roc_curve(y_test, y_proba)

        results.append(
            {
                "model": name,
                "accuracy": round(acc, 4),
                "precision": round(prec, 4),
                "recall": round(rec, 4),
                "f1_score": round(f1, 4),
                "roc_auc": round(auc, 4),
                "confusion_matrix": cm,
            }
        )
        trained_pipelines[name] = pipe
        roc_curves[name] = (fpr, tpr, auc)
        conf_matrices[name] = cm
        print(
            f"   {name}: Acc={acc:.4f}, Prec={prec:.4f}, Rec={rec:.4f}, F1={f1:.4f}, ROC-AUC={auc:.4f}"
        )

    # 5. Model Comparison Charts
    res_df = pd.DataFrame(results).drop(columns=["confusion_matrix"])
    fig, axes = plt.subplots(1, 2, figsize=(13, 5))

    melted = res_df.melt(id_vars="model", var_name="Metric", value_name="Score")
    sns.barplot(data=melted, x="Metric", y="Score", hue="model", ax=axes[0], palette="mako")
    axes[0].set_title("Model Evaluation Comparison (Test Set)")
    axes[0].set_ylim(0, 1.0)
    axes[0].legend(title="Algorithm")

    for name, (fpr, tpr, auc) in roc_curves.items():
        axes[1].plot(fpr, tpr, linewidth=2, label=f"{name} (AUC = {auc:.3f})")
    axes[1].plot([0, 1], [0, 1], linestyle="--", color="gray")
    axes[1].set_title("ROC Curves Comparison")
    axes[1].set_xlabel("False Positive Rate")
    axes[1].set_ylabel("True Positive Rate")
    axes[1].legend(loc="lower right")

    plt.tight_layout()
    plt.savefig(os.path.join(OUTPUT_DIR, "model_comparison.png"), dpi=150)
    plt.close()

    # Confusion Matrices Chart
    fig, axes = plt.subplots(1, 3, figsize=(14, 4.2))
    for idx, (name, cm) in enumerate(conf_matrices.items()):
        sns.heatmap(
            cm,
            annot=True,
            fmt="d",
            cmap="Blues",
            cbar=False,
            ax=axes[idx],
            xticklabels=["Pred Show", "Pred No-Show"],
            yticklabels=["Actual Show", "Actual No-Show"],
        )
        axes[idx].set_title(name)
    plt.tight_layout()
    plt.savefig(os.path.join(OUTPUT_DIR, "confusion_matrices.png"), dpi=150)
    plt.close()

    # 6. Select best model by ROC-AUC
    best_entry = max(results, key=lambda r: r["roc_auc"])
    best_name = best_entry["model"]
    best_pipeline = trained_pipelines[best_name]
    print(f"\nSelected Best Model: {best_name} (ROC-AUC = {best_entry['roc_auc']:.4f})")

    # 7. Extract Global Feature Importance from Random Forest
    rf_pipe = trained_pipelines["Random Forest"]
    rf_clf = rf_pipe.named_steps["classifier"]
    ohe = rf_pipe.named_steps["preprocessor"].named_transformers_["cat"].named_steps["onehot"]
    cat_names = list(ohe.get_feature_names_out(categorical_features))
    all_feature_names = numeric_features + cat_names
    importances = rf_clf.feature_importances_

    # Aggregate one-hot columns back to their original feature names for clear interpretation
    grouped_imp = {col: 0.0 for col in feature_cols}
    for feat_name, imp in zip(all_feature_names, importances):
        if feat_name in numeric_features:
            grouped_imp[feat_name] += float(imp)
        else:
            for cat in categorical_features:
                if feat_name.startswith(f"{cat}_"):
                    grouped_imp[cat] += float(imp)
                    break

    sorted_imp = sorted(
        [{"feature": k, "importance": round(v, 4)} for k, v in grouped_imp.items()],
        key=lambda x: x["importance"],
        reverse=True,
    )

    # Save Global Feature Importance Chart
    top_imp = sorted_imp[:10]
    plt.figure(figsize=(9, 5))
    sns.barplot(
        x=[x["importance"] for x in top_imp],
        y=[x["feature"] for x in top_imp],
        color="#0d9488",
    )
    plt.title("Random Forest Global Feature Importance (Top 10 Pre-Appointment Features)")
    plt.xlabel("Relative Importance (Gini Impurity Reduction)")
    plt.ylabel("Feature")
    plt.tight_layout()
    plt.savefig(os.path.join(OUTPUT_DIR, "rf_feature_importance.png"), dpi=150)
    plt.close()

    # 8. Save best model with Joblib & metrics JSON
    joblib.dump(best_pipeline, MODEL_OUT)
    payload = {
        "dataset": eda_summary,
        "train_size": int(len(X_train)),
        "test_size": int(len(X_test)),
        "selected_model": best_name,
        "models": results,
        "global_feature_importance": sorted_imp,
    }
    with open(METRICS_OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    print(f"Saved model to {MODEL_OUT}")
    print(f"Saved metrics & feature importance to {METRICS_OUT}")


if __name__ == "__main__":
    main()
