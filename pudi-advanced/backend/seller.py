"""Seller listings: only authenticated owners, with public town centres."""
import re
from datetime import datetime
from typing import Annotated, Literal
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator

Category = Literal["cattle", "sheep", "goats"]
Purpose = Literal["breeding", "slaughter", "ceremonial", "lobola"]

# Approximate Limpopo town centres (longitude, latitude), never collection addresses.
# Keep paired with the public pilot towns in frontend/src/towns.ts.
SELLER_TOWNS = {
    "Bela-Bela": (28.295, -24.885),
    "Giyani": (30.718, -23.303),
    "Jane Furse": (29.87, -24.761),
    "Lebowakgomo": (29.482, -24.294),
    "Lephalale": (27.744, -23.683),
    "Louis Trichardt (Makhado)": (29.904, -23.043),
    "Modimolle": (28.407, -24.702),
    "Mokopane": (29.009, -24.184),
    "Musina": (30.041, -22.349),
    "Phalaborwa": (31.141, -23.948),
    "Polokwane": (29.4689, -23.9045),
    "Thohoyandou": (30.485, -22.945),
    "Tzaneen": (30.163, -23.833),
}

HOST_RE = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?")


def photo_hosts(value: str) -> frozenset[str]:
    hosts = frozenset(x.strip().lower() for x in value.split(",") if x.strip())
    if any(not HOST_RE.fullmatch(x) or x.endswith((".localhost", ".local", ".internal", ".test")) for x in hosts):
        raise ValueError("PUDI_LISTING_PHOTO_HOSTS must contain exact public hostnames")
    return hosts


def validate_photo(value: str | None, allowed_hosts: frozenset[str]) -> str | None:
    if not value:
        return None
    try:
        url = urlsplit(value)
    except ValueError as exc:
        raise HTTPException(422, "Enter a direct HTTPS photo URL on an approved host.") from exc
    # No server-side requests: only display the approved public image in the browser.
    if (url.scheme != "https" or url.netloc.lower() not in allowed_hosts
            or not url.path.startswith("/") or not url.path.lower().endswith((".jpg", ".jpeg", ".png", ".webp", ".avif"))
            or url.query or url.fragment or "\\" in value or any(c.isspace() or ord(c) < 32 for c in value)):
        raise HTTPException(422, "Enter a direct public HTTPS JPG, PNG, WebP or AVIF URL on an approved host.")
    return value


class ListingIn(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=5000)
    category: Category
    breed: str = Field(min_length=1, max_length=100)
    age_months: int = Field(ge=0, le=480, strict=True)
    town: str
    price_cents: int = Field(gt=0, le=999_999_999_999, strict=True)
    quantity: int = Field(gt=0, le=100_000, strict=True)
    purpose: list[Purpose] = Field(min_length=1, max_length=4)
    image_url: str | None = Field(default=None, max_length=2048)

    @field_validator("town")
    @classmethod
    def known_town(cls, value: str) -> str:
        if value not in SELLER_TOWNS:
            raise ValueError("Choose a supported Limpopo pickup town.")
        return value

    @field_validator("purpose")
    @classmethod
    def unique_purpose(cls, value: list[Purpose]) -> list[Purpose]:
        if len(set(value)) != len(value):
            raise ValueError("Select each purpose only once.")
        return value


class SellerListing(BaseModel):
    id: UUID
    title: str
    description: str
    category: Category
    breed: str
    age_months: int | None
    town: str
    price_cents: int
    quantity: int
    purpose: list[Purpose]
    image_url: str | None
    status: Literal["active", "sold", "withdrawn"]
    availability_confirmed_at: datetime | None


_COLUMNS = """
id, title, description, category::text, breed, age_months, town,
(price_zar * 100)::bigint AS price_cents, quantity, purpose::text[],
image_url, status::text, availability_confirmed_at
"""
_FIND = f"SELECT {_COLUMNS} FROM livestock_listings WHERE seller_id=$1 AND id=$2"
_LIST = f"""SELECT {_COLUMNS} FROM livestock_listings
WHERE seller_id=$1 ORDER BY (status='active') DESC, updated_at DESC, id LIMIT $2 OFFSET $3"""


def seller_router(authenticated, configured_photo_hosts=""):
    router = APIRouter(prefix="/api/seller", tags=["seller"])
    allowed_photos = photo_hosts(configured_photo_hosts)

    @router.get("/options")
    async def options(_auth=Depends(authenticated)):
        return {"towns": list(SELLER_TOWNS), "photo_hosts": sorted(allowed_photos)}

    @router.get("/listings")
    async def listings(
        request: Request,
        offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
        auth=Depends(authenticated),
    ):
        rows = await request.app.state.pool.fetch(_LIST, auth[0], 101, offset)
        return {"listings": [SellerListing.model_validate(dict(row)) for row in rows[:100]],
                "next_offset": offset + 100 if len(rows) > 100 else None}

    async def result(conn, user_id, listing_id):
        row = await conn.fetchrow(_FIND, user_id, listing_id) if listing_id else None
        if row is None:
            raise HTTPException(404, "Active listing not found.")
        return SellerListing.model_validate(dict(row))

    async def save(request, auth, listing_id, body):
        longitude, latitude = SELLER_TOWNS[body.town]
        image_url = validate_photo(body.image_url, allowed_photos)
        async with request.app.state.pool.acquire() as conn, conn.transaction():
            updated = await conn.fetchval(
                """SELECT pudi_write_listing($1,$2,$3,$4,$5::livestock_category,
                    $6,$7,$8,$9,$10,$11::listing_purpose[],$12,$13,$14)""",
                auth[1], listing_id, body.title, body.description, body.category,
                body.breed, body.age_months, body.town, body.price_cents, body.quantity,
                body.purpose, image_url, longitude, latitude,
            )
            return await result(conn, auth[0], updated)

    @router.post("/listings", response_model=SellerListing, status_code=201)
    async def create(body: ListingIn, request: Request, auth=Depends(authenticated)):
        return await save(request, auth, None, body)

    @router.put("/listings/{listing_id}", response_model=SellerListing)
    async def edit(listing_id: UUID, body: ListingIn, request: Request, auth=Depends(authenticated)):
        return await save(request, auth, listing_id, body)

    async def change_status(listing_id, request, auth, op):
        async with request.app.state.pool.acquire() as conn, conn.transaction():
            updated = await conn.fetchval("SELECT pudi_change_listing($1,$2,$3)", auth[1], listing_id, op)
            return await result(conn, auth[0], updated)

    @router.post("/listings/{listing_id}/reconfirm", response_model=SellerListing)
    async def reconfirm(listing_id: UUID, request: Request, auth=Depends(authenticated)):
        return await change_status(listing_id, request, auth, "reconfirm")

    @router.post("/listings/{listing_id}/sold", response_model=SellerListing)
    async def sold(listing_id: UUID, request: Request, auth=Depends(authenticated)):
        return await change_status(listing_id, request, auth, "sold")

    return router
