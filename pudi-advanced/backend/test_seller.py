import unittest
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.testclient import TestClient

from .seller import SELLER_TOWNS, seller_router

SELLER_A = uuid4()
SELLER_B = uuid4()
ACTIVE_ID = uuid4()
SESSION_A = b"a" * 32
SESSION_B = b"b" * 32
BODY = {
    "title": "Boer goats", "category": "goats", "breed": "Boer",
    "age_months": 12, "town": "Polokwane", "price_cents": 325000,
    "quantity": 3, "purpose": ["breeding"],
}


class Pool:
    """Exercise HTTP and DB call boundaries without a running database."""

    def __init__(self):
        self.queries = []
        self.owner = SELLER_A
        self.status = "active"

    @asynccontextmanager
    async def acquire(self):
        yield self

    @asynccontextmanager
    async def transaction(self):
        yield

    async def fetchval(self, sql, session, listing_id, *args):
        self.queries.append((sql, session, listing_id, *args))
        if session != SESSION_A or listing_id not in (None, ACTIVE_ID):
            return None
        if "pudi_change_listing" in sql:
            if args == ("sold",):
                self.status = "sold"
            elif self.status != "active":
                return None
        return ACTIVE_ID

    async def fetch(self, sql, seller, limit, offset):
        self.queries.append((sql, seller, limit, offset))
        row = await self.fetchrow(sql, seller, ACTIVE_ID)
        return [row] if row else []

    async def fetchrow(self, sql, seller, listing_id):
        self.queries.append((sql, seller, listing_id))
        if seller != self.owner or listing_id != ACTIVE_ID:
            return None
        return {**BODY, "id": listing_id, "description": "", "image_url": None,
                "status": self.status, "availability_confirmed_at": datetime(2026, 12, 7, tzinfo=timezone.utc)}


class SellerTests(unittest.TestCase):
    def setUp(self):
        app = FastAPI()
        self.pool = app.state.pool = Pool()

        async def auth(request: Request):
            if request.headers.get("x-test-seller") == "A":
                return SELLER_A, SESSION_A
            if request.headers.get("x-test-seller") == "B":
                return SELLER_B, SESSION_B
            raise HTTPException(401, "Sign in required")

        app.include_router(seller_router(auth, "images.example.org"))
        self.client = TestClient(app)
        self.seller = {"x-test-seller": "A"}
        self.other = {"x-test-seller": "B"}
        self.listings = "/api/seller/listings"

    def test_create_uses_session_and_town_centre(self):
        r = self.client.post(self.listings, headers=self.seller, json=BODY)
        self.assertEqual(r.status_code, 201, r.text)
        self.assertEqual(r.json()["age_months"], 12)
        self.assertEqual(r.json()["availability_confirmed_at"], "2026-12-07T00:00:00Z")
        self.assertNotIn("location", r.json())
        sql, digest, identifier, *args = self.pool.queries[0]
        self.assertIn("pudi_write_listing", sql)
        self.assertEqual((digest, identifier), (SESSION_A, None))
        self.assertEqual(tuple(args[-2:]), SELLER_TOWNS["Polokwane"])
        self.assertEqual(self.pool.queries[1][1], SELLER_A)

    def test_nationwide_pickup_town_uses_server_catalogue_coordinates(self):
        options = self.client.get("/api/seller/options", headers=self.seller).json()
        self.assertIn("Cape Town", options["towns"])
        town = "Middelburg (Eastern Cape)"
        response = self.client.post(self.listings, headers=self.seller, json={**BODY, "town": town})
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(tuple(self.pool.queries[0][-2:]), (25.00633, -31.49285))
        self.assertEqual(self.client.post(self.listings, headers=self.seller,
                                         json={**BODY, "town": "Middelburg"}).status_code, 422)

    def test_no_client_owner_verification_or_exact_gps(self):
        for extra in ({"seller_id": str(SELLER_B)}, {"is_verified_seller": True}, {"longitude": 29.5}):
            r = self.client.post(self.listings, headers=self.seller, json={**BODY, **extra})
            self.assertEqual(r.status_code, 422, r.text)
        self.assertFalse(self.pool.queries)

    def test_photo_allowlist_and_unsafe_links(self):
        for url in ("http://images.example.org/a.jpg", "https://other.example.org/a.jpg",
                    "https://images.example.org@other.example.org/a.jpg", "https://images.example.org/a.svg",
                    "https://images.example.org/a.jpg?token=1", "https://images.example.org/a.jpg#x"):
            self.assertEqual(self.client.post(self.listings, headers=self.seller,
                                            json={**BODY, "image_url": url}).status_code, 422)
        self.assertFalse(self.pool.queries)
        self.assertEqual(self.client.post(self.listings, headers=self.seller,
                                        json={**BODY, "image_url": "https://images.example.org/a.webp"}).status_code, 201)

    def test_requires_authentication_and_mutates_only_own_listing(self):
        self.assertEqual(self.client.get(self.listings).status_code, 401)
        self.assertEqual(self.client.get(self.listings, headers=self.other).json(), {"listings": [], "next_offset": None})
        path = f"{self.listings}/{ACTIVE_ID}"
        for suffix in ("sold", "reconfirm"):
            self.assertEqual(self.client.post(f"{path}/{suffix}", headers=self.other).status_code, 404)
        self.assertEqual(self.client.put(path, headers=self.other, json=BODY).status_code, 404)
        self.assertEqual(self.client.put(path, headers=self.seller, json=BODY).status_code, 200)
        self.assertEqual(self.client.post(f"{path}/reconfirm", headers=self.seller).status_code, 200)
        self.assertEqual(self.client.post(f"{path}/sold", headers=self.seller).json()["status"], "sold")
        self.assertEqual(self.client.post(f"{path}/sold", headers=self.seller).json()["status"], "sold")
        self.assertEqual(self.client.post(f"{path}/reconfirm", headers=self.seller).status_code, 404)


if __name__ == "__main__":
    unittest.main()
