"""The live connection for one phone. It relays messages and records results.

Frames from the phone:  {"to": "all" | "hunters", "message": {...}, "secret": "..."}
                        {"join": "hunters"}
Frames to the phone:    the message itself, or {"type": "refused", "reason": "..."}
"""
from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from . import store

MAX_FRAME = 12000
MODES = {'demo', 'snap', 'raid', 'stalk', 'winter', 'last'}


class GameConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        self.code = self.scope['url_route']['kwargs']['code']
        self.everyone = f'game.{self.code}'
        self.hunters = f'game.{self.code}.hunters'
        self.player_id = None
        await self.accept()

    async def disconnect(self, close_code):
        if not self.player_id:
            return
        await self.channel_layer.group_discard(self.everyone, self.channel_name)
        await self.channel_layer.group_discard(self.hunters, self.channel_name)
        if await database_sync_to_async(store.leave)(self.code, self.player_id, self.channel_name):
            await self.relay(self.everyone, {'type': 'bye', 'id': self.player_id})

    async def receive(self, text_data=None, bytes_data=None):
        if not text_data or len(text_data) > MAX_FRAME:
            return await self.close()
        try:
            frame = await self.decode_json(text_data)
            await self.handle(frame)
        except store.Refused as refusal:
            await self.send_json({'type': 'refused', 'reason': str(refusal)})
            await self.close()
        except (KeyError, TypeError, ValueError):
            await self.close()

    async def handle(self, frame):
        if frame.get('join') == 'hunters':
            if self.player_id and await database_sync_to_async(store.is_hunter)(self.code, self.player_id):
                await self.channel_layer.group_add(self.hunters, self.channel_name)
            return

        message = frame['message']
        kind = message['type']
        if kind == 'hello':
            return await self.hello(message, str(frame['secret'])[:64])
        # Everything else must come from a player who has said hello, about themselves.
        if not self.player_id:
            return
        if kind != 'start' and message.get('by' if kind == 'coin' else 'id') != self.player_id:
            return
        if kind == 'bye':
            return  # sent for us when the connection closes

        if not await self.record(kind, message):
            return
        group = self.hunters if frame.get('to') == 'hunters' else self.everyone
        await self.relay(group, message)

    async def hello(self, message, secret):
        player_id = str(message['id'])[:16]
        if self.player_id not in (None, player_id):
            return
        await database_sync_to_async(store.join)(
            self.code, player_id, secret, str(message['name'])[:40], self.channel_name)
        self.player_id = player_id
        await self.channel_layer.group_add(self.everyone, self.channel_name)
        ids = await database_sync_to_async(store.lobby)(self.code)
        if ids is not None:
            await self.send_json({'type': 'roster', 'ids': ids})
        await self.relay(self.everyone, message)

    async def record(self, kind, message):
        """Save what matters. Positions are passed on and forgotten."""
        save = database_sync_to_async
        if kind == 'start':
            game = message['game']
            if game['mode'] not in MODES:
                return False
            return await save(store.start)(self.code, game['mode'], int(game['radius']), list(game['hunters']))
        if kind == 'coin':
            await save(store.set_coins)(self.code, self.player_id, max(0, int(message['coins'])))
        elif kind == 'caught':
            if message['role'] not in ('hunter', 'out'):
                return False
            await save(store.caught)(self.code, self.player_id, max(0, int(message['coins'])), message['role'])
        elif kind == 'over':
            if message['winner'] not in ('hunters', 'coins'):
                return False
            await save(store.finish)(self.code, message['winner'])
        elif kind not in ('pos', 'hidden', 'resume', 'trail'):  # passed on, never saved
            return False
        return True

    async def relay(self, group, message):
        await self.channel_layer.group_send(group, {'type': 'game.message', 'message': message, 'from': self.channel_name})

    async def game_message(self, event):
        if event['from'] != self.channel_name:
            await self.send_json(event['message'])
