-- Run as the migration owner after 002_runtime_privileges.sql.
BEGIN;

CREATE TABLE public.pilot_login_invites (
    code_hash bytea PRIMARY KEY CHECK (octet_length(code_hash) = 32),
    user_id uuid NOT NULL REFERENCES public.app_users(id),
    issued_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL,
    used_at timestamptz,
    CHECK (expires_at > issued_at)
);
CREATE INDEX pilot_login_invites_user_idx ON public.pilot_login_invites (user_id);
REVOKE ALL ON public.pilot_login_invites FROM PUBLIC, pudi_api;

-- Consuming the invitation and issuing the existing chat session are atomic.
-- Only the trusted API role may execute; it cannot read invitation hashes or
-- create users, issue invitations, or directly insert arbitrary sessions.
CREATE FUNCTION public.pudi_redeem_pilot_invite(invite_hash bytea, session_hash bytea)
RETURNS TABLE (id uuid, display_name text, session_expires_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
    WITH redeemed AS (
        UPDATE public.pilot_login_invites AS i SET used_at = now()
        FROM public.app_users AS u
        WHERE i.code_hash = invite_hash AND i.used_at IS NULL AND i.expires_at > now()
          AND u.id = i.user_id AND u.disabled_at IS NULL
        RETURNING i.user_id
    ),
    session_row AS (
        INSERT INTO public.auth_sessions (token_hash, user_id, expires_at)
        SELECT session_hash, user_id, now() + interval '8 hours' FROM redeemed
        RETURNING user_id, expires_at
    )
    SELECT u.id, u.display_name, s.expires_at
    FROM session_row AS s JOIN public.app_users AS u ON u.id = s.user_id;
$$;

CREATE FUNCTION public.pudi_revoke_session(session_hash bytea)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
    UPDATE public.auth_sessions AS s SET revoked_at = now()
    WHERE s.token_hash = session_hash AND s.revoked_at IS NULL;
$$;

REVOKE ALL ON FUNCTION public.pudi_redeem_pilot_invite(bytea, bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pudi_revoke_session(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pudi_redeem_pilot_invite(bytea, bytea) TO pudi_api;
GRANT EXECUTE ON FUNCTION public.pudi_revoke_session(bytea) TO pudi_api;


COMMIT;
