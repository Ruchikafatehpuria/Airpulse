"""Entry point for hosting: gunicorn wsgi:app --workers 1 --threads 8"""
from app import app, start_background

start_background()
