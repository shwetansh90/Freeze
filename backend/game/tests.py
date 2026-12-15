from channels.testing import WebsocketCommunicator
from django.test import TransactionTestCase

from server.asgi import application

from .models import Game, Participant

ORIGIN = [(b'origin', b'http://localhost:5173')]


class LiveGameTests(TransactionTestCase):
    async def phone(self, player_id, code='ABC234', secret=None, waiting=True):
        socket = WebsocketCommunicator(application, f'/ws/games/{code}/', headers=ORIGIN)
        connected, _ = await socket.connect()
        self.assertTrue(connected)
        await socket.send_json_to({'to': 'all', 'secret': secret or player_id,
                                   'message': {'type': 'hello', 'id': player_id, 'name': player_id, 'reply': False}})
        if waiting:  # in the waiting room the server first says who is there
            frame = await socket.receive_json_from()
            self.assertEqual(frame['type'], 'roster')
            self.assertIn(player_id, frame['ids'])
        return socket

    async def start(self, host, hunters):
        game = {'mode': 'snap', 'radius': 60, 'hunters': hunters}
        await host.send_json_to({'to': 'all', 'message': {'type': 'start', 'game': game}})

    async def test_round_is_relayed_and_saved_without_positions(self):
        hunter = await self.phone('a')
        runner = await self.phone('b')
        self.assertEqual((await hunter.receive_json_from())['id'], 'b')

        await self.start(hunter, ['a'])
        self.assertEqual((await runner.receive_json_from())['type'], 'start')
        await hunter.send_json_to({'join': 'hunters'})

        await runner.send_json_to({'join': 'hunters'})  # ignored: not a hunter
        position = {'type': 'pos', 'id': 'b', 'role': 'runner', 'p': {'x': 1, 'y': 2}}
        await runner.send_json_to({'to': 'hunters', 'message': position})
        self.assertEqual(await hunter.receive_json_from(), position)

        await runner.send_json_to({'to': 'all', 'message': {'type': 'coin', 'n': 0, 'by': 'b', 'coins': 4}})
        await runner.send_json_to({'to': 'all', 'message': {'type': 'caught', 'id': 'b', 'coins': 2, 'role': 'hunter'}})
        await runner.send_json_to({'to': 'all', 'message': {'type': 'over', 'id': 'b', 'winner': 'hunters'}})
        kinds = [(await hunter.receive_json_from())['type'] for _ in range(3)]
        self.assertEqual(kinds, ['coin', 'caught', 'over'])

        game = await Game.objects.aget(code='ABC234')
        self.assertEqual((game.mode, game.winner), ('snap', 'hunters'))
        seat = await Participant.objects.aget(player_id='b')
        self.assertEqual((seat.coins, seat.role, seat.times_caught), (2, 'hunter', 1))
        await hunter.disconnect()
        await runner.disconnect()

    async def test_a_runner_never_receives_hunter_only_messages(self):
        hunter = await self.phone('a')
        one = await self.phone('b')
        two = await self.phone('c')
        for _ in range(2):
            await hunter.receive_json_from()
        await one.receive_json_from()
        await self.start(hunter, ['a'])
        await one.receive_json_from()
        await two.receive_json_from()

        await two.send_json_to({'join': 'hunters'})
        await one.send_json_to({'to': 'hunters', 'message': {'type': 'hidden', 'id': 'b'}})
        self.assertTrue(await two.receive_nothing())
        for socket in (hunter, one, two):
            await socket.disconnect()

    async def test_nobody_can_speak_for_someone_else(self):
        one = await self.phone('a')
        two = await self.phone('b')
        await one.receive_json_from()
        await two.send_json_to({'to': 'all', 'message': {'type': 'caught', 'id': 'a', 'coins': 0, 'role': 'out'}})
        self.assertTrue(await one.receive_nothing())

        thief = await self.phone('a', secret='wrong', waiting=False)
        self.assertEqual((await thief.receive_json_from())['type'], 'refused')
        await one.disconnect()
        await two.disconnect()

    async def test_no_joining_after_the_start_and_lobby_leavers_are_removed(self):
        host = await self.phone('a')
        quitter = await self.phone('b')
        await host.receive_json_from()
        await quitter.disconnect()
        self.assertEqual(await host.receive_json_from(), {'type': 'bye', 'id': 'b'})
        self.assertEqual(await Participant.objects.acount(), 1)

        await self.start(host, ['a'])
        late = await self.phone('c', waiting=False)
        self.assertEqual((await late.receive_json_from())['reason'], 'That game has already started.')
        await host.disconnect()

    async def test_a_dropped_phone_reconnecting_keeps_its_seat(self):
        host = await self.phone('a')
        old = await self.phone('b')
        await host.receive_json_from()
        new = await self.phone('b')  # same phone, new socket, before the old one closes
        await host.receive_json_from()
        await old.disconnect()
        self.assertTrue(await host.receive_nothing())
        self.assertEqual(await Participant.objects.acount(), 2)
        await host.disconnect()
        await new.disconnect()

    async def test_stats(self):
        response = await self.async_client.get('/api/stats/')
        self.assertEqual(response.json()['games_started'], 0)
