"""Django Ninja API entry point. Routers are registered here."""

from ninja import NinjaAPI

from accounts.api import router as auth_router
from accounts.api_subscription import router as subscription_router
from campaigns.api import router as campaigns_router
from sync.api import router as sync_router
from tables.api import router as tables_router

api = NinjaAPI(title="RPG Tools API", version="1.0.0")
api.add_router("/auth", auth_router)
api.add_router("/campaigns", campaigns_router)
api.add_router("", sync_router)
api.add_router("", tables_router)
api.add_router("", subscription_router)
