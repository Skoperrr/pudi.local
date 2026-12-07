"""Issue a pilot code as a trusted operator using a separate administration DSN."""
import argparse
import asyncio
import os
from getpass import getpass
from uuid import UUID

import asyncpg

from .pilot_auth import new_invite_code, secret_digest


async def issue(dsn: str, hours: int, user_id: UUID | None, display_name: str | None):
    connection = await asyncpg.connect(dsn, timeout=10, command_timeout=10)
    try:
        code = new_invite_code()
        async with connection.transaction():
            if display_name is not None:
                user_id = await connection.fetchval(
                    "INSERT INTO public.app_users(display_name) VALUES($1) RETURNING id", display_name
                )
            else:
                user_id = await connection.fetchval(
                    "SELECT id FROM public.app_users WHERE id=$1 AND disabled_at IS NULL FOR UPDATE", user_id
                )
                if user_id is None:
                    raise ValueError("No active pilot account matches that ID")
            # Drop prior unused invitations for this account, so a lost one cannot be redeemed later.
            await connection.execute(
                "DELETE FROM public.pilot_login_invites WHERE user_id=$1 AND used_at IS NULL", user_id
            )
            expiry = await connection.fetchval(
                """
                INSERT INTO public.pilot_login_invites(code_hash,user_id,expires_at)
                VALUES($1,$2,now()+($3::int * interval '1 hour')) RETURNING expires_at
                """,
                secret_digest(code), user_id, hours,
            )
        return user_id, code, expiry
    finally:
        await connection.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    identity = parser.add_mutually_exclusive_group(required=True)
    identity.add_argument("--user-id", type=UUID, help="Reinvite the same existing pilot account")
    identity.add_argument("--new-display-name", help="Create a new unverified participant")
    parser.add_argument("--hours", type=int, default=24, choices=range(1, 73), metavar="1–72")
    args = parser.parse_args()
    display_name = args.new_display_name.strip() if args.new_display_name is not None else None
    if display_name is not None and not 1 <= len(display_name) <= 100:
        parser.error("A display name must have 1–100 characters")
    dsn = os.environ.get("PUDI_PILOT_ADMIN_DATABASE_URL") or getpass("Pilot administration DSN: ")
    try:
        user_id, code, expiry = asyncio.run(issue(dsn, args.hours, args.user_id, display_name))
    except (asyncpg.PostgresError, OSError, ValueError) as exc:
        parser.exit(1, f"Could not issue an invitation ({type(exc).__name__}). Check access and migrations.\n")
    print(f"Account: {user_id}\nExpires: {expiry.isoformat()}\nOne-time code: {code}")


if __name__ == "__main__":
    main()
