from django.contrib.auth import authenticate, login
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from ninja import Field, Router, Schema, Status
from ninja.errors import HttpError, ValidationError

from .models import User

router = Router(tags=["auth"])


class RegisterIn(Schema):
    username: str = Field(min_length=1, max_length=150, pattern=r"^[\w.@+-]+$")
    password: str = Field(min_length=1, max_length=128)
    email: str = Field(default="", max_length=254)


class LoginIn(Schema):
    username: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=1, max_length=128)


class UserOut(Schema):
    id: int
    username: str


@router.post("/register", response={201: UserOut})
def register(request, payload: RegisterIn):
    user = User(username=payload.username, email=payload.email)
    try:
        validate_password(payload.password, user)
    except DjangoValidationError as exc:
        raise ValidationError(
            [{"loc": ["body", "payload", "password"], "msg": m} for m in exc.messages]
        )
    try:
        with transaction.atomic():
            user = User.objects.create_user(
                username=payload.username,
                email=payload.email,
                password=payload.password,
            )
    except IntegrityError:
        raise HttpError(409, "Username already taken")
    login(request, user, backend="django.contrib.auth.backends.ModelBackend")
    return Status(201, user)


@router.post("/login", response=UserOut)
def login_view(request, payload: LoginIn):
    user = authenticate(request, username=payload.username, password=payload.password)
    if user is None:
        raise HttpError(401, "Invalid credentials")
    login(request, user)
    return user
