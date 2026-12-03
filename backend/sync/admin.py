from django.contrib import admin

from .models import ProcessedOperation


@admin.register(ProcessedOperation)
class ProcessedOperationAdmin(admin.ModelAdmin):
    list_display = ("op_id", "user", "entity_type", "entity_id", "result", "applied_at")
    list_filter = ("result", "entity_type", "user")
    search_fields = ("op_id", "entity_id", "user__username")
