from django.contrib import admin
from django.urls import path

from game import views

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/stats/', views.stats),
    path('api/games/', views.recent_games),
]
