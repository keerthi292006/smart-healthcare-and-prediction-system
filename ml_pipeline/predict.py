import joblib
import os
import pandas as pd


def load_model(root_path=None):
    if root_path is None:
        root_path = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return joblib.load(os.path.join(root_path, "no_show_risk_model.pkl"))


def predict_risk(model, patient_data: dict):
    df = pd.DataFrame([patient_data])
    risk_score = float(model.predict_proba(df)[0][1])

    if risk_score > 0.6:
        tier = "High"
    elif risk_score > 0.3:
        tier = "Medium"
    else:
        tier = "Low"

    return {"risk_score": round(risk_score, 4), "risk_tier": tier}


if __name__ == "__main__":
    model = load_model()
    test_patient = {
        "age": 45,
        "gender": "Male",
        "past_no_shows": 2,
        "total_past_appointments": 5,
        "lead_time": 14,
        "day_of_week": 2,
        "time_of_day": "Afternoon",
        "doctor_specialty": "Cardiology",
        "is_first_appointment": 0,
        "reminder_response": 0,
        "insurance_type": "Private",
        "distance_to_clinic": 12.5,
        "attendance_ratio": 0.6,
    }
    print(predict_risk(model, test_patient))
