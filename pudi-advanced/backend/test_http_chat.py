import unittest
from unittest.mock import AsyncMock, patch
from uuid import uuid4

from fastapi.testclient import TestClient
from redis.exceptions import RedisError

from .main import Settings, create_app


class PilotHttpChatTest(unittest.TestCase):
    def setUp(self):
        self.origin = "http://localhost:5173"
        self.session = "s" * 64
        self.room, self.user, self.msg = uuid4(), uuid4(), uuid4()
        self.settings = Settings(database_url="postgresql://localhost/pudi", redis_url="redis://localhost:6379",
                                 allowed_origins=[self.origin], cursor_signing_key="x"*48)
        self.app = create_app(self.settings)
        self.pool = object()
        self.app.state.pool = self.pool
        self.rate = AsyncMock()
        self.rate.eval.return_value = 1
        self.app.state.redis = self.rate
        self.client = TestClient(self.app)
        self.url = f"/api/conversations/{self.room}/messages"
        self.body = {"type": "message", "client_message_id": str(self.msg), "body": "Is Saturday good for a viewing?"}
        self.mod = create_app.__module__

    def send(self, origin=None, auth=True):
        headers = {"Origin": origin or self.origin}
        if auth:
            headers["Cookie"] = self.settings.session_cookie + "=" + self.session
        return self.client.post(self.url, json=self.body, headers=headers)

    def test_requires_session_and_rejects_unknown_origin(self):
        self.assertEqual(self.send(auth=False).status_code, 401)
        with patch(f"{self.mod}.active_user", new=AsyncMock(return_value=self.user)), patch(
            f"{self.mod}.participant", new=AsyncMock()
        ) as room:
            self.assertEqual(self.send(origin="https://untrusted.invalid").status_code, 403)
            room.assert_not_awaited()

    def test_nonparticipant_cannot_send(self):
        with patch(f"{self.mod}.active_user", new=AsyncMock(return_value=self.user)), patch(
            f"{self.mod}.participant", new=AsyncMock(return_value=None)
        ), patch(f"{self.mod}.persist_message", new=AsyncMock()) as store:
            self.assertEqual(self.send().status_code, 404)
            store.assert_not_awaited()
            self.rate.eval.assert_not_awaited()

    def test_persists_own_message_and_reuses_client_message_id(self):
        event = {"id": "32", "type": "message", "sender_id": str(self.user), "client_message_id": str(self.msg)}
        with patch(f"{self.mod}.active_user", new=AsyncMock(return_value=self.user)), patch(
            f"{self.mod}.participant", new=AsyncMock(return_value=self.user)
        ), patch(f"{self.mod}.persist_message", new=AsyncMock(return_value=event)) as store:
            for _ in range(2):
                response = self.send()
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), event)
            for call in store.await_args_list:
                self.assertEqual(call.args[:3], (self.pool, self.room, self.user))
                self.assertEqual(call.args[3].client_message_id, self.msg)
            self.rate.eval.return_value = 31
            self.assertEqual(self.send().status_code, 429)
            self.rate.eval.side_effect = RedisError("unavailable")
            self.assertEqual(self.send().status_code, 503)
            self.assertEqual(store.await_count, 2)
