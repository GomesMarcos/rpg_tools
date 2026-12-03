from django.contrib import admin

from .models import Campaign, Character, JournalEntry, SessionNote


@admin.register(Campaign)
class CampaignAdmin(admin.ModelAdmin):
    list_display = ("name", "owner", "version", "updated_at")
    list_filter = ("owner",)
    search_fields = ("name", "owner__username")


@admin.register(Character)
class CharacterAdmin(admin.ModelAdmin):
    list_display = ("name", "campaign", "character_class", "hp", "version")
    list_filter = ("campaign__owner", "campaign")
    search_fields = ("name", "campaign__name")


@admin.register(SessionNote)
class SessionNoteAdmin(admin.ModelAdmin):
    list_display = ("id", "campaign", "created_at")
    list_filter = ("campaign__owner", "campaign")
    search_fields = ("text",)


@admin.register(JournalEntry)
class JournalEntryAdmin(admin.ModelAdmin):
    list_display = ("id", "campaign", "entry_type", "created_at")
    list_filter = ("campaign__owner", "campaign", "entry_type")
