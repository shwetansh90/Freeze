import os
from pathlib import Path

import dj_database_url

BASE_DIR = Path(__file__).resolve().parent.parent

DEBUG = os.environ.get('DEBUG', '1') == '1'
SECRET_KEY = os.environ.get('SECRET_KEY') or ('dev-only-key' if DEBUG else None)

RENDER_HOST = os.environ.get('RENDER_EXTERNAL_HOSTNAME')
ALLOWED_HOSTS = ['localhost', '127.0.0.1'] + ([RENDER_HOST] if RENDER_HOST else [])

# Websites allowed to open a game connection.
ALLOWED_ORIGINS = [
    'http://localhost:8010', 'http://127.0.0.1:8010',
    'http://localhost:5173', 'http://localhost:4173',
] + ([f'https://{RENDER_HOST}'] if RENDER_HOST else []) + [
    o for o in os.environ.get('ALLOWED_ORIGINS', '').split(',') if o
]

INSTALLED_APPS = [
    'daphne',  # makes runserver handle live connections
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    'channels',
    'game',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
]

ROOT_URLCONF = 'server.urls'
ASGI_APPLICATION = 'server.asgi.application'

TEMPLATES = [{
    'BACKEND': 'django.template.backends.django.DjangoTemplates',
    'APP_DIRS': True,
    'OPTIONS': {'context_processors': [
        'django.template.context_processors.request',
        'django.contrib.auth.context_processors.auth',
        'django.contrib.messages.context_processors.messages',
    ]},
}]

# SQLite on your machine; set DATABASE_URL to use PostgreSQL when hosted.
DATABASES = {'default': dj_database_url.config(default=f'sqlite:///{BASE_DIR / "db.sqlite3"}', conn_max_age=600)}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# Live messages stay in memory, so run a single server process.
CHANNEL_LAYERS = {'default': {'BACKEND': 'channels.layers.InMemoryChannelLayer', 'CONFIG': {'capacity': 500}}}

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
# The built game (npm run build) is served from the site root.
DIST = BASE_DIR.parent / 'dist'
if DIST.exists():
    WHITENOISE_ROOT = DIST
    WHITENOISE_INDEX_FILE = True

TIME_ZONE = 'Asia/Kolkata'
USE_TZ = True

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
