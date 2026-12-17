"""
Sovereign-Shield 2.0 — Machine Learning Pipeline
Flood Risk & Wildfire Risk Classification (Pakistan)

Requirements:
  pip install pandas numpy scikit-learn xgboost shap joblib

Usage:
  python3 ml/train_pipeline.py --task flood --data data/pakistan_flood_labeled.csv
  python3 ml/train_pipeline.py --task wildfire --data data/pakistan_wildfire_labeled.csv
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys

try:
    import joblib
    import numpy as np
    import pandas as pd
    import shap
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.impute import SimpleImputer
    from sklearn.metrics import (
        classification_report,
        confusion_matrix,
        f1_score,
        precision_score,
        recall_score,
        roc_auc_score,
    )
    from sklearn.pipeline import Pipeline
    from xgboost import XGBClassifier
except ImportError as exc:
    print(
        json.dumps(
            {
                "status": "missing_dependencies",
                "error": str(exc),
                "required_packages": ["pandas", "numpy", "scikit-learn", "xgboost", "shap", "joblib"],
            },
            indent=2,
        )
    )
    sys.exit(1)

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"

REQUIRED_COLUMNS = {
    "flood": [
        "date",
        "district",
        "precip_mm",
        "precip_3d_sum",
        "precip_7d_sum",
        "temp_max_c",
        "humidity_pct",
        "river_discharge_m3s",
        "elevation_m",
        "flood_occurred",
    ],
    "wildfire": [
        "date",
        "district",
        "temp_max_c",
        "humidity_pct",
        "wind_speed_kmh",
        "precip_7d_sum",
        "elevation_m",
        "fire_occurred",
    ],
}


def engineer_features(df: pd.DataFrame, task: str) -> tuple[pd.DataFrame, pd.Series, list[str]]:
    df = df.copy()
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values("date").reset_index(drop=True)

    # Seasonal cyclic encoding (prevents ordinal month distortion)
    day_of_year = df["date"].dt.dayofyear
    df["doy_sin"] = np.sin(2 * np.pi * day_of_year / 365.25)
    df["doy_cos"] = np.cos(2 * np.pi * day_of_year / 365.25)

    # Vapor pressure deficit proxy (kPa)
    es = 0.6108 * np.exp((17.27 * df["temp_max_c"]) / (df["temp_max_c"] + 237.3))
    df["vpd_kpa"] = es * (1.0 - np.clip(df["humidity_pct"], 0, 100) / 100.0)

    if task == "flood":
        feature_cols = [
            "precip_mm",
            "precip_3d_sum",
            "precip_7d_sum",
            "temp_max_c",
            "humidity_pct",
            "river_discharge_m3s",
            "elevation_m",
            "vpd_kpa",
            "doy_sin",
            "doy_cos",
        ]
        target_col = "flood_occurred"
    else:
        feature_cols = [
            "temp_max_c",
            "humidity_pct",
            "wind_speed_kmh",
            "precip_7d_sum",
            "elevation_m",
            "vpd_kpa",
            "doy_sin",
            "doy_cos",
        ]
        target_col = "fire_occurred"

    return df[feature_cols], df[target_col].astype(int), feature_cols


def train_and_evaluate(task: str, csv_path: Path) -> dict:
    if not csv_path.exists():
        raise FileNotFoundError(f"Training dataset not found: {csv_path}")

    df = pd.read_csv(csv_path)
    missing = [col for col in REQUIRED_COLUMNS[task] if col not in df.columns]
    if missing:
        raise ValueError(f"Dataset missing required columns for {task}: {missing}")

    X, y, feature_cols = engineer_features(df, task)

    # Strict temporal train/test split (80% earliest -> 20% latest) to prevent leakage
    split_idx = int(len(df) * 0.8)
    X_train, X_test = X.iloc[:split_idx], X.iloc[split_idx:]
    y_train, y_test = y.iloc[:split_idx], y.iloc[split_idx:]

    imputer = SimpleImputer(strategy="median")
    X_train_imp = imputer.fit_transform(X_train)
    X_test_imp = imputer.transform(X_test)

    models = {
        "random_forest": RandomForestClassifier(
            n_estimators=300, max_depth=12, class_weight="balanced", random_state=42
        ),
        "xgboost": XGBClassifier(
            n_estimators=300,
            max_depth=6,
            learning_rate=0.05,
            subsample=0.8,
            colsample_bytree=0.8,
            eval_metric="logloss",
            random_state=42,
        ),
    }

    results = {}
    best_name = None
    best_f1 = -1.0

    for name, clf in models.items():
        clf.fit(X_train_imp, y_train)
        preds = clf.predict(X_test_imp)
        probs = clf.predict_proba(X_test_imp)[:, 1]
        f1 = float(f1_score(y_test, preds, zero_division=0))

        explainer = shap.TreeExplainer(clf)
        shap_vals = explainer.shap_values(X_test_imp[:200])
        if isinstance(shap_vals, list):
            shap_vals = shap_vals[1]
        mean_abs_shap = np.mean(np.abs(shap_vals), axis=0)

        results[name] = {
            "precision": float(precision_score(y_test, preds, zero_division=0)),
            "recall": float(recall_score(y_test, preds, zero_division=0)),
            "f1_score": f1,
            "roc_auc": float(roc_auc_score(y_test, probs)) if len(np.unique(y_test)) > 1 else None,
            "confusion_matrix": confusion_matrix(y_test, preds).tolist(),
            "classification_report": classification_report(y_test, preds, output_dict=True, zero_division=0),
            "shap_global_importance": {
                col: float(val) for col, val in zip(feature_cols, mean_abs_shap)
            },
        }
        if f1 > best_f1:
            best_f1 = f1
            best_name = name

    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    best_pipeline = Pipeline([("imputer", imputer), ("classifier", models[best_name])])
    joblib.dump(best_pipeline, ARTIFACTS_DIR / f"{task}_model.joblib")

    metadata = {
        "task": task,
        "best_model": best_name,
        "feature_columns": feature_cols,
        "train_rows": len(X_train),
        "test_rows": len(X_test),
        "evaluation": results,
    }
    with open(ARTIFACTS_DIR / f"{task}_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return metadata


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Sovereign-Shield ML Training Pipeline")
    parser.add_argument("--task", choices=["flood", "wildfire"], required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()
    summary = train_and_evaluate(args.task, args.data)
    print(json.dumps(summary, indent=2))
