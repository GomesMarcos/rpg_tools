"""Pull endpoints (server -> device), owner-scoped.

Design §3.1 (Outros endpoints Ninja) and §3.3 (Pull).
"""

from uuid import UUID

from django.shortcuts import get_object_or_404
from ninja import Router
from ninja.security import django_auth

from sync.schemas import CampaignDetailSchema, CampaignSchema

from .models import Campaign

router = Router(tags=["campaigns"])


@router.get("", response=list[CampaignSchema], auth=django_auth)
def list_campaigns(request):
    return Campaign.objects.filter(owner=request.user).order_by("created_at", "id")


@router.get("/{campaign_id}", response=CampaignDetailSchema, auth=django_auth)
def get_campaign(request, campaign_id: UUID):
    campaign = get_object_or_404(
        Campaign.objects.prefetch_related("characters", "notes", "journal"),
        id=campaign_id,
        owner=request.user,
    )
    return {
        "id": campaign.id,
        "name": campaign.name,
        "version": campaign.version,
        "created_at": campaign.created_at,
        "updated_at": campaign.updated_at,
        "characters": sorted(campaign.characters.all(), key=lambda c: str(c.id)),
        "notes": sorted(campaign.notes.all(), key=lambda n: (n.created_at, str(n.id))),
        "journal": sorted(
            campaign.journal.all(), key=lambda j: (j.created_at, str(j.id))
        ),
    }
