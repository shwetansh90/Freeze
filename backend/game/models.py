"""What we keep about games. Player positions are never stored."""
from django.db import models


class Game(models.Model):
    code = models.CharField(max_length=6, unique=True)
    mode = models.CharField(max_length=12, blank=True)
    radius = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    winner = models.CharField(max_length=10, blank=True)  # 'hunters' or 'coins'

    def __str__(self):
        return self.code


class Participant(models.Model):
    ROLES = [('runner', 'Runner'), ('hunter', 'Hunter'), ('out', 'Out')]

    game = models.ForeignKey(Game, on_delete=models.CASCADE, related_name='players')
    player_id = models.CharField(max_length=16)
    secret = models.CharField(max_length=64)  # proves a reconnect is the same phone
    connection = models.CharField(max_length=100, blank=True)  # the socket in use now
    name = models.CharField(max_length=40)
    role = models.CharField(max_length=6, choices=ROLES, default='runner')
    coins = models.PositiveIntegerField(default=0)
    times_caught = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['game', 'player_id'], name='one_seat_per_player')]

    def __str__(self):
        return f'{self.name} in {self.game}'
