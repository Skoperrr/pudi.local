"""Opt-in, invitation-only pilot access using the existing chat session cookie."""

import hashlib
import json
import re
import secrets

from fastapi import APIRouter, HTTPException, Request, Response
from redis.exceptions import RedisError

TOKEN_BODY = re.compile(r"[A-Za-z0-9_-]{43}")
INVITE_PREFIX = "pudi_"
RATE_LUA = """
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], 60) end
return n
"""


def secret_digest(value: str) -> bytes:
    return hashlib.sha256(value.encode("utf-8")).digest()


def new_invite_code() -> str:
    return INVITE_PREFIX + secrets.token_urlsafe(32)


def require_known_origin(settings, request: Request) -> str:
    origin = request.headers.get("origin")
    if not origin or origin not in settings.allowed_origins:
        raise HTTPException(403, "Origin not allowed")
    return origin


async def throttle(request: Request, settings, endpoint: str):
    # Never key this solely on an untrusted forwarded header.
    peer = request.client.host if request.client else "unknown"
    key = f"{settings.redis_namespace}:pilot-auth:{endpoint}:{secret_digest(peer).hex()}"
    try:
        count = int(await request.app.state.redis.eval(RATE_LUA, 1, key))
    except (RedisError, OSError):
        raise HTTPException(503, "Sign-in temporarily unavailable") from None
    if count > 20:
        raise HTTPException(429, "Too many attempts. Try again in a minute.", headers={"Retry-After": "60"})


async def read_invitation(request: Request) -> str:
    body = bytearray()
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "Expected JSON")
    async for chunk in request.stream():
        if len(body) + len(chunk) > 1024:
            raise HTTPException(413, "Sign-in request too large")
        body.extend(chunk)
    try:
        parsed = json.loads(body)
    except (ValueError, UnicodeError):
        parsed = None
    code = parsed.get("code") if isinstance(parsed, dict) and set(parsed) == {"code"} else None
    if not isinstance(code, str) or not code.startswith(INVITE_PREFIX) or not TOKEN_BODY.fullmatch(code[len(INVITE_PREFIX):]):
        raise HTTPException(401, "Invitation is invalid, expired, or already used")
    return code


def create_pilot_auth_router(settings, authenticated):
    router = APIRouter(prefix="/api")

    @router.get("/auth/session")
    async def session(request: Request):
        # A same-origin GET does not always send Origin; read-only session check.
        user_id, _ = await authenticated(request)
        row = await request.app.state.pool.fetchrow(
            "SELECT id, display_name FROM public.app_users WHERE id=$1 AND disabled_at IS NULL", user_id
        )
        if row is None:
            raise HTTPException(401, "Sign in required")
        return {"user": {"id": str(row["id"]), "display_name": row["display_name"]}}

    @router.post("/auth/invite")
    async def invite(request: Request, response: Response):
        if not settings.pilot_auth_enabled:
            raise HTTPException(404, "Pilot sign-in is not enabled")
        origin = require_known_origin(settings, request)
        await throttle(request, settings, "redeem")
        code = await read_invitation(request)
        secure = origin.startswith("https://")
        cookie_name = settings.session_cookie
        if not secure and cookie_name.startswith(("__Host-", "__Secure-")):
            raise HTTPException(503, "Use HTTPS or configure a local development session cookie")

        # No session fixation; refuse replacing an active authenticated account.
        if request.headers.get("authorization"):
            raise HTTPException(400, "Use a browser session to redeem an invitation")
        pool = request.app.state.pool
        current = request.cookies.get(cookie_name)
        if current and 32 <= len(current) <= 256:
            try:
                await authenticated(request)
            except HTTPException as exc:
                if exc.status_code != 401:
                    raise
            else:
                raise HTTPException(409, "Sign out before redeeming another invitation")
        token = secrets.token_urlsafe(32)
        row = await pool.fetchrow("SELECT * FROM public.pudi_redeem_pilot_invite($1,$2)",
                                  secret_digest(code), secret_digest(token))
        if row is None:
            raise HTTPException(401, "Invitation is invalid, expired, or already used")
        response.set_cookie(cookie_name, token, secure=secure, httponly=True,
                            samesite="lax", path="/", expires=row["session_expires_at"])
        return {"user": {"id": str(row["id"]), "display_name": row["display_name"]}}

    @router.post("/auth/logout")
    async def logout(request: Request, response: Response):
        origin = require_known_origin(settings, request)
        if request.headers.get("authorization"):
            raise HTTPException(400, "Use a browser session to sign out")
        token = request.cookies.get(settings.session_cookie)
        if token and 32 <= len(token) <= 256:
            await request.app.state.pool.execute("SELECT public.pudi_revoke_session($1)", secret_digest(token))
        response.delete_cookie(settings.session_cookie, path="/", secure=origin.startswith("https://"),
                               httponly=True, samesite="lax")
        return {"signed_out": True}

    @router.get("/conversations")
    async def conversations(request: Request):
        user_id, _ = await authenticated(request)
        rows = await request.app.state.pool.fetch("""
            SELECT c.id, l.title AS listing_title, other.display_name AS participant_name,
                   latest.created_at AS last_message_at
            FROM public.conversations AS c
            JOIN public.livestock_listings AS l ON l.id = c.listing_id
            JOIN public.app_users AS other
              ON other.id = CASE WHEN c.seller_id = $1 THEN c.buyer_id ELSE c.seller_id END
            JOIN LATERAL (
                SELECT m.created_at FROM public.chat_messages AS m
                WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1
            ) AS latest ON true
            WHERE c.seller_id = $1 OR c.buyer_id = $1
            ORDER BY latest.created_at DESC, c.id DESC
            LIMIT 25
        """, user_id)
        return {"conversations": [
            {"id": str(row["id"]), "listing_title": row["listing_title"],
             "participant_name": row["participant_name"],
             "last_message_at": row["last_message_at"].isoformat()}
            for row in rows
        ]}

    return router
