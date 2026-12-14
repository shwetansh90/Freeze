"""Read-only numbers from the database. Codenames only, nothing personal."""
from django.db.models import Count, Sum
from django.http import JsonResponse
from django.views.decorators.http import require_GET

from .models import Game, Participant


@require_GET
def stats(request):
    played = Game.objects.filter(started_at__isnull=False)
    totals = Participant.objects.filter(game__in=played).aggregate(
        players=Count('id'), coins=Sum('coins'), catches=Sum('times_caught'))
    return JsonResponse({
        'games_started': played.count(),
        'games_finished': played.filter(ended_at__isnull=False).count(),
        'players': totals['players'],
        'coins': totals['coins'] or 0,
        'catches': totals['catches'] or 0,
    })


@require_GET
def recent_games(request):
    games = Game.objects.filter(ended_at__isnull=False).order_by('-ended_at').prefetch_related('players')[:10]
    return JsonResponse({'games': [{
        'mode': g.mode,
        'winner': g.winner,
        'ended_at': g.ended_at.isoformat(),
        'players': [{'name': p.name, 'coins': p.coins, 'role': p.role}
                    for p in sorted(g.players.all(), key=lambda p: -p.coins)],
    } for g in games]})
