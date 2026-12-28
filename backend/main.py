from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from routers import auth, appointments, notifications, admin, reports, chatbot, billing, lifestyle
from database import engine, Base
from core.audit import ensure_sqlite_columns
from core.scheduler import start_scheduler, stop_scheduler
import models  # ensure all models are registered before create_all

# Create any missing tables (e.g. lifestyle_logs, prescriptions, activity_logs, waitlist_entries) on startup
Base.metadata.create_all(bind=engine)
ensure_sqlite_columns(engine)


@asynccontextmanager
async def lifespan(app: FastAPI):
    start_scheduler()
    yield
    stop_scheduler()


app = FastAPI(
    title="Smart Healthcare System Platform API",
    description="Backend API for the Appointment and Prediction System",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS configuration – covers any Vite dev port
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api/v1/auth")
app.include_router(appointments.router, prefix="/api/v1/appointments")
app.include_router(notifications.router, prefix="/api/v1/notifications")
app.include_router(admin.router, prefix="/api/v1/admin")
app.include_router(reports.router, prefix="/api/v1/reports")
app.include_router(chatbot.router, prefix="/api/v1/chatbot")
app.include_router(billing.router, prefix="/api/v1/billing")
app.include_router(lifestyle.router, prefix="/api/v1/lifestyle")

@app.get("/")
def root():
    return {"status": "ok", "message": "Smart Healthcare System API is running."}
