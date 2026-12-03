"""Django Ninja API entry point. Routers are registered here by later tasks."""

from ninja import NinjaAPI

api = NinjaAPI(title="RPG Tools API", version="1.0.0")
