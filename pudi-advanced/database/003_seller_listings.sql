-- Apply after 001 and 002 as the trusted table/function owner, not the runtime role.
BEGIN;

ALTER TABLE public.livestock_listings
    ADD COLUMN age_months integer CHECK (age_months BETWEEN 0 AND 480),
    ADD COLUMN availability_confirmed_at timestamptz;

-- Never claim legacy listings were confirmed without a seller action.
-- The live marketplace searches and measures from the public snapped point,
-- including for legacy rows where the stored location may be an exact address.
CREATE INDEX livestock_active_public_geography_gist
    ON public.livestock_listings USING GIST ((display_location::geography))
    WHERE status = 'active';

-- Runtime does not get INSERT/UPDATE on listings. These constrained functions
-- re-resolve the active session, scope all writes to its owner, and expose no way
-- to write verification, change the owner, or reactivate sold/withdrawn stock.
CREATE FUNCTION public.pudi_write_listing(
    p_session bytea, p_id uuid, p_title text, p_description text,
    p_category public.livestock_category, p_breed text, p_age_months integer,
    p_town text, p_price_cents bigint, p_quantity integer,
    p_purpose public.listing_purpose[], p_image_url text,
    p_longitude double precision, p_latitude double precision
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_owner uuid;
    v_id uuid;
BEGIN
    SELECT s.user_id INTO v_owner FROM public.auth_sessions AS s
    JOIN public.app_users AS u ON u.id = s.user_id
    WHERE s.token_hash = p_session AND s.revoked_at IS NULL
      AND s.expires_at > now() AND u.disabled_at IS NULL;
    IF v_owner IS NULL THEN
        RETURN NULL;
    END IF;

    IF p_id IS NULL THEN
        INSERT INTO public.livestock_listings
            (seller_id, title, description, category, breed, age_months, town,
             price_zar, quantity, purpose, image_url, location, availability_confirmed_at)
        VALUES (v_owner, p_title, p_description, p_category, p_breed, p_age_months, p_town,
                p_price_cents::numeric / 100, p_quantity, p_purpose, p_image_url,
                ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326), now())
        RETURNING id INTO v_id;
    ELSE
        UPDATE public.livestock_listings
        SET title = p_title, description = p_description, category = p_category,
            breed = p_breed, age_months = p_age_months, town = p_town,
            price_zar = p_price_cents::numeric / 100, quantity = p_quantity,
            purpose = p_purpose, image_url = p_image_url,
            location = ST_SetSRID(ST_MakePoint(p_longitude, p_latitude), 4326)
        WHERE id = p_id AND seller_id = v_owner AND status = 'active'
        RETURNING id INTO v_id;
    END IF;
    RETURN v_id;
END;
$$;

CREATE FUNCTION public.pudi_change_listing(p_session bytea, p_id uuid, p_op text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_owner uuid;
    v_id uuid;
BEGIN
    SELECT s.user_id INTO v_owner FROM public.auth_sessions AS s
    JOIN public.app_users AS u ON u.id = s.user_id
    WHERE s.token_hash = p_session AND s.revoked_at IS NULL
      AND s.expires_at > now() AND u.disabled_at IS NULL;
    IF v_owner IS NULL THEN
        RETURN NULL;
    END IF;

    IF p_op = 'reconfirm' THEN
        UPDATE public.livestock_listings SET availability_confirmed_at = now()
        WHERE id = p_id AND seller_id = v_owner AND status = 'active'
        RETURNING id INTO v_id;
    ELSIF p_op = 'sold' THEN
        UPDATE public.livestock_listings SET status = 'sold'
        WHERE id = p_id AND seller_id = v_owner AND status = 'active'
        RETURNING id INTO v_id;
        IF v_id IS NULL THEN
            SELECT id INTO v_id FROM public.livestock_listings
            WHERE id = p_id AND seller_id = v_owner AND status = 'sold';
        END IF;
    END IF;
    RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.pudi_write_listing(
    bytea, uuid, text, text, public.livestock_category, text, integer, text,
    bigint, integer, public.listing_purpose[], text, double precision, double precision
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pudi_write_listing(
    bytea, uuid, text, text, public.livestock_category, text, integer, text,
    bigint, integer, public.listing_purpose[], text, double precision, double precision
) TO pudi_api;

REVOKE ALL ON FUNCTION public.pudi_change_listing(bytea, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pudi_change_listing(bytea, uuid, text) TO pudi_api;
COMMIT;
