"""Database work for the live connection. Each function is one small step of a game."""
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from .models import Game, Participant

MAX_PLAYERS = 20


class Refused(Exception):
    pass


@transaction.atomic
def join(code, player_id, secret, name, connection):
    game, _ = Game.objects.get_or_create(code=code)
    seat = game.players.filter(player_id=player_id).first()
    if seat:
        if seat.secret != secret:
            raise Refused('That player is already taken.')
        seat.connection = connection
        if not game.started_at:
            seat.name = name
        seat.save(update_fields=['name', 'connection'])
        return
    if game.started_at:
        raise Refused('That game has already started.')
    if game.players.count() >= MAX_PLAYERS:
        raise Refused('That game is full.')
    Participant.objects.create(game=game, player_id=player_id, secret=secret, name=name, connection=connection)


@transaction.atomic
def start(code, mode, radius, hunters):
    """Returns False if the game had already started."""
    game = Game.objects.select_for_update().get(code=code)
    if game.started_at:
        return False
    game.mode, game.radius, game.started_at = mode, radius, timezone.now()
    game.save()
    game.players.filter(player_id__in=hunters).update(role='hunter')
    return True


def is_hunter(code, player_id):
    return Participant.objects.filter(game__code=code, player_id=player_id, role='hunter').exists()


def set_coins(code, player_id, coins):
    Participant.objects.filter(game__code=code, player_id=player_id).update(coins=coins)


def caught(code, player_id, coins, role):
    Participant.objects.filter(game__code=code, player_id=player_id).update(
        coins=coins, role=role, times_caught=F('times_caught') + 1)


def finish(code, winner):
    Game.objects.filter(code=code, started_at__isnull=False, ended_at__isnull=True).update(
        winner=winner, ended_at=timezone.now())


def leave(code, player_id, connection):
    """False if the player has already reconnected on another socket."""
    seat = Participant.objects.filter(game__code=code, player_id=player_id, connection=connection)
    if not seat.exists():
        return False
    seat.filter(game__started_at__isnull=True).delete()
    return True


def lobby(code):
    """Who is in the waiting room, or None once the game has started."""
    if Game.objects.filter(code=code, started_at__isnull=False).exists():
        return None
    return list(Participant.objects.filter(game__code=code).values_list('player_id', flat=True))
