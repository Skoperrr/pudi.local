import asyncio
import unittest
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
from redis.exceptions import RedisError

from .main import Settings, create_app
from .pilot_auth import new_invite_code, secret_digest

ORIGIN = "https://pudi.example"


class PilotAuthTests(unittest.TestCase):
    def test_cookie_access_redeem_replay_csrf_and_logout(self):
        async def run():
            app = create_app(Settings(database_url="postgresql://localhost/pudi", redis_url="redis://localhost",
                                      allowed_origins=[ORIGIN], cursor_signing_key="k"*48, pilot_auth_enabled=True))
            user_id, room_id = uuid4(), uuid4()
            code = new_invite_code()
            invitations = {secret_digest(code)}
            sessions = {}
            now = datetime.now(timezone.utc)
            user = {"id": user_id, "display_name": "Pilot farmer"}

            class Redis:
                fail = False
                n = 1

                async def eval(self, script, numkeys, key):
                    self_test.assertIn("pilot-auth:redeem:", key)
                    if self.fail:
                        raise RedisError("service unavailable")
                    return self.n

            class Pool:
                async def fetchrow(self, sql, *args):
                    if "pudi_redeem_pilot_invite" in sql:
                        invite_hash, token_hash = args
                        self_test.assertIsInstance(invite_hash, bytes)
                        self_test.assertEqual(len(token_hash), 32)
                        if invite_hash not in invitations:
                            return None
                        invitations.remove(invite_hash)
                        sessions[token_hash] = user_id
                        return {**user, "session_expires_at": now + timedelta(hours=8)}
                    self_test.assertEqual(args, (user_id,))
                    return user

                async def fetchval(self, sql, token_hash):
                    return sessions.get(token_hash)

                async def fetch(self, sql, uid):
                    self_test.assertIn("WHERE c.seller_id = $1 OR c.buyer_id = $1", sql)
                    self_test.assertEqual(uid, user_id)
                    return [{"id": room_id, "listing_title": "Young Boer goats",
                             "participant_name": "Pilot buyer", "last_message_at": now}]

                async def execute(self, sql, token_hash):
                    self_test.assertIn("pudi_revoke_session", sql)
                    sessions.pop(token_hash, None)

            self_test = self
            app.state.pool, app.state.redis = Pool(), Redis()
            transport = httpx.ASGITransport(app=app)
            async with httpx.AsyncClient(transport=transport, base_url=ORIGIN) as client:
                hdr = {"origin": ORIGIN}
                path = "/api/auth/invite"
                self.assertEqual((await client.get("/api/auth/session")).status_code, 401)
                self.assertEqual((await client.get("/api/conversations")).status_code, 401)
                self.assertEqual((await client.post(path, json={"code": code})).status_code, 403)
                self.assertEqual((await client.post(path, json={"code": code}, headers={"origin": "https://other.example"})).status_code, 403)
                self.assertEqual((await client.post(path, json={"code": code, "user_id": str(user_id)}, headers=hdr)).status_code, 401)
                self.assertEqual((await client.post(path, json={"code": "a"*1024}, headers=hdr)).status_code, 413)
                app.state.redis.fail = True
                self.assertEqual((await client.post(path, json={"code": code}, headers=hdr)).status_code, 503)
                app.state.redis.fail = False
                app.state.redis.n = 21
                self.assertEqual((await client.post(path, json={"code": code}, headers=hdr)).status_code, 429)
                app.state.redis.n = 1
                login = await client.post(path, json={"code": code}, headers=hdr)
                self.assertEqual(login.status_code, 200)
                self.assertEqual(login.headers["cache-control"], "no-store")
                cookie = login.headers["set-cookie"].lower()
                for field in ["__host-pudi_session=", "httponly", "secure", "samesite=lax", "path=/"]:
                    self.assertIn(field, cookie)
                self.assertNotIn(code, login.text)
                self.assertEqual((await client.get("/api/auth/session")).json()["user"]["id"], str(user_id))
                self.assertEqual((await client.get("/api/conversations")).json()["conversations"][0]["id"], str(room_id))
                self.assertEqual((await client.post(path, json={"code": code}, headers=hdr)).status_code, 409)
                self.assertEqual((await client.post("/api/auth/logout")).status_code, 403)
                self.assertEqual((await client.post("/api/auth/logout", headers=hdr)).status_code, 200)
                self.assertFalse(sessions)
                self.assertEqual((await client.get("/api/auth/session")).status_code, 401)
                self.assertEqual((await client.post(path, json={"code": code}, headers=hdr)).status_code, 401)

        asyncio.run(run())

    def test_pilot_invites_disabled_by_default(self):
        async def run():
            app = create_app(Settings(database_url="postgresql://localhost/pudi", redis_url="redis://localhost",
                                      allowed_origins=[ORIGIN], cursor_signing_key="k"*48))
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=ORIGIN) as client:
                response = await client.post("/api/auth/invite", json={"code": new_invite_code()}, headers={"origin": ORIGIN})
                self.assertEqual(response.status_code, 404)
        asyncio.run(run())
