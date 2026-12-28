import pandas as pd
import numpy as np
import uuid

def generate_data(n_samples=50000):
    np.random.seed(42)
    
    # 50k patients is a bit too many unique individuals, let's have 5k unique patients that have multiple appointments
    patient_ids = [str(uuid.uuid4()) for _ in range(5000)]
    
    data = {
        "patient_id": np.random.choice(patient_ids, n_samples),
        "age": np.random.normal(45, 18, n_samples).astype(int), # normal dist age
        "gender": np.random.choice(["Male", "Female"], n_samples, p=[0.48, 0.52]),
        "past_no_shows": np.random.poisson(0.5, n_samples), # poisson dist
        "total_past_appointments": np.random.poisson(3.0, n_samples) + 1,
        "lead_time": np.random.exponential(14.0, n_samples).astype(int) + 1, # exponential lead time
        "day_of_week": np.random.randint(0, 6, n_samples), # 0-5 (Mon-Sat)
        "time_of_day": np.random.choice(["Morning", "Afternoon", "Evening"], n_samples, p=[0.4, 0.45, 0.15]),
        "doctor_specialty": np.random.choice(["Cardiology", "General", "Orthopedics", "Neurology", "Dermatology"], n_samples, p=[0.2, 0.4, 0.15, 0.1, 0.15]),
        "is_first_appointment": np.random.choice([0, 1], n_samples, p=[0.7, 0.3]),
        "reminder_response": np.random.choice([0, 1], n_samples, p=[0.4, 0.6]),
        "insurance_type": np.random.choice(["Private", "Medicare", "None"], n_samples, p=[0.5, 0.3, 0.2]),
        "distance_to_clinic": np.random.lognormal(mean=2.0, sigma=0.8, size=n_samples),
    }
    
    df = pd.DataFrame(data)
    
    # Cap age
    df["age"] = np.clip(df["age"], 18, 95)
    
    # Ensure distance isn't wildly off
    df["distance_to_clinic"] = np.clip(df["distance_to_clinic"], 0.1, 100.0)
    
    # Fix logically invalid past totals
    # Make sure total_past_appointments >= past_no_shows
    df["total_past_appointments"] = np.maximum(df["total_past_appointments"], df["past_no_shows"] + 1)
    
    df["attendance_ratio"] = 1 - (df["past_no_shows"] / df["total_past_appointments"])
    
    # Target variable: 'no_show' (1 = No-Show, 0 = Attended)
    # Give higher risk to those with high past_no_shows and high lead_time, low reminder response
    base_risk = 0.05
    past_ns_risk = (df["past_no_shows"] / np.maximum(1, df["total_past_appointments"])) * 0.4
    lead_time_risk = np.minimum(df["lead_time"] / 30.0 * 0.2, 0.2) # Max 20% risk from lead time
    reminder_protective = df["reminder_response"] * 0.2 # 20% protective factor
    distance_risk = np.minimum(df["distance_to_clinic"] / 50.0 * 0.15, 0.15)
    insurance_risk = np.where(df["insurance_type"] == "None", 0.1, 0.0)
    
    risk_prob = base_risk + past_ns_risk + lead_time_risk - reminder_protective + distance_risk + insurance_risk
    
    # Add noise
    risk_prob += np.random.normal(0, 0.05, n_samples)
    risk_prob = np.clip(risk_prob, 0.01, 0.95) # cap risk probability
    
    df["target"] = np.random.binomial(1, risk_prob)
    
    df.to_csv("historical_appointments.csv", index=False)
    print(f"Mock data generated (N={n_samples}) and saved to historical_appointments.csv")
    print(f"Overall No-Show Rate: {df['target'].mean()*100:.1f}%")

if __name__ == "__main__":
    generate_data()
