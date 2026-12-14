from django.contrib import admin

from .models import Game, Participant


class ParticipantInline(admin.TabularInline):
    model = Participant
    extra = 0
    fields = ['name', 'role', 'coins', 'times_caught']


@admin.register(Game)
class GameAdmin(admin.ModelAdmin):
    list_display = ['code', 'mode', 'created_at', 'started_at', 'ended_at', 'winner']
    list_filter = ['mode', 'winner']
    search_fields = ['code']
    inlines = [ParticipantInline]
