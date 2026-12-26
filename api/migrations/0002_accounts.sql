-- Accounts, profiles, avatars, preferences and sessions.

-- A user is either a guest (no credentials) or a registered account with an
-- email and a password hash, a Google subject id, or both.
CREATE TABLE users (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    email           text,
    email_verified  boolean     NOT NULL DEFAULT false,
    password_hash   text,
    google_sub      text,
    is_guest        boolean     NOT NULL DEFAULT false,
    failed_logins   integer     NOT NULL DEFAULT 0,
    locked_until    timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    last_login_at   timestamptz,
    CONSTRAINT users_guest_has_no_credentials CHECK (
        NOT is_guest OR (email IS NULL AND password_hash IS NULL AND google_sub IS NULL)
    ),
    CONSTRAINT users_account_has_credentials CHECK (
        is_guest OR (email IS NOT NULL AND (password_hash IS NOT NULL OR google_sub IS NOT NULL))
    )
);

CREATE UNIQUE INDEX users_email_key ON users (lower(email)) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX users_google_sub_key ON users (google_sub) WHERE google_sub IS NOT NULL;

CREATE TABLE profiles (
    user_id                 uuid        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    username                text,
    bio                     text        NOT NULL DEFAULT '',
    visibility              text        NOT NULL DEFAULT 'private'
                            CHECK (visibility IN ('public', 'private')),
    onboarding_completed_at timestamptz,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX profiles_username_key ON profiles (lower(username)) WHERE username IS NOT NULL;

-- Avatar traits as a JSON object of trait name to allowed value. The allowed
-- names and values live in app/avatar.py and are validated before saving.
CREATE TABLE avatars (
    user_id     uuid        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    traits      jsonb       NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE preferences (
    user_id                 uuid        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    timezone                text        NOT NULL DEFAULT 'UTC',
    theme                   text        NOT NULL DEFAULT 'system'
                            CHECK (theme IN ('light', 'dark', 'system')),
    layout                  text        NOT NULL DEFAULT 'auto'
                            CHECK (layout IN ('auto', 'website', 'phone')),
    -- Preferred reading languages (BCP 47 codes such as hi-IN). The first is the primary language.
    languages               text[]      NOT NULL DEFAULT ARRAY['en-IN']::text[],
    genres                  text[]      NOT NULL DEFAULT '{}'::text[],
    reading_goal_unit       text
                            CHECK (reading_goal_unit IN
                                   ('minutes_per_day', 'pages_per_day', 'books_per_month', 'books_per_year')),
    reading_goal_amount     integer     CHECK (reading_goal_amount BETWEEN 1 AND 10000),
    -- Notification preferences. Email is opt-in.
    notify_in_app           boolean     NOT NULL DEFAULT true,
    notify_email            boolean     NOT NULL DEFAULT false,
    notify_daily_reminder   boolean     NOT NULL DEFAULT true,
    notify_streak_at_risk   boolean     NOT NULL DEFAULT true,
    notify_achievements     boolean     NOT NULL DEFAULT true,
    reminder_time           time        NOT NULL DEFAULT '20:00',
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT preferences_goal_complete CHECK (
        (reading_goal_unit IS NULL) = (reading_goal_amount IS NULL)
    )
);

-- Server-side sessions. Only a keyed hash of the cookie token is stored.
CREATE TABLE sessions (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id         uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash      text        NOT NULL UNIQUE,
    created_at      timestamptz NOT NULL DEFAULT now(),
    last_seen_at    timestamptz NOT NULL DEFAULT now(),
    expires_at      timestamptz NOT NULL
);

CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);
