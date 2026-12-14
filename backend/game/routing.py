from django.urls import re_path

from .consumers import GameConsumer

websocket_urlpatterns = [
    re_path(r'^ws/games/(?P<code>[A-HJ-NP-Z2-9]{6})/$', GameConsumer.as_asgi()),
]
