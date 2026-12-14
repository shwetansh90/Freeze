import os

from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'server.settings')
django_app = get_asgi_application()  # must load Django before the imports below

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from channels.security.websocket import OriginValidator  # noqa: E402
from django.conf import settings  # noqa: E402

from game.routing import websocket_urlpatterns  # noqa: E402

application = ProtocolTypeRouter({
    'http': django_app,
    'websocket': OriginValidator(URLRouter(websocket_urlpatterns), settings.ALLOWED_ORIGINS),
})
