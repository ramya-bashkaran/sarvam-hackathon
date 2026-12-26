"""Google sign-in with OpenID Connect (authorization code flow with PKCE).

The ID token is fetched directly from Google's token endpoint over HTTPS and its
signature, issuer, audience, expiry and nonce are all checked.
"""

import base64
import hashlib
import logging
import secrets
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx
import jwt
from jwt import PyJWKClient

logger = logging.getLogger("readora.google")

AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token"
JWKS_URI = "https://www.googleapis.com/oauth2/v3/certs"
ISSUERS = ("https://accounts.google.com", "accounts.google.com")
TIMEOUT_SECONDS = 10.0


class GoogleError(Exception):
    """Google sign-in failed. The message never carries tokens or personal data."""


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    email_verified: bool


@dataclass(frozen=True)
class AuthRequest:
    url: str
    state: str
    nonce: str
    code_verifier: str


class GoogleOIDC:
    def __init__(self, client_id: str, client_secret: str, redirect_uri: str) -> None:
        self._client_id = client_id
        self._client_secret = client_secret
        self._redirect_uri = redirect_uri
        self._jwks = PyJWKClient(JWKS_URI, timeout=TIMEOUT_SECONDS)

    def start(self) -> AuthRequest:
        state = secrets.token_urlsafe(24)
        nonce = secrets.token_urlsafe(24)
        verifier = secrets.token_urlsafe(48)
        challenge = (
            base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
            .rstrip(b"=")
            .decode()
        )
        query = urlencode(
            {
                "client_id": self._client_id,
                "redirect_uri": self._redirect_uri,
                "response_type": "code",
                "scope": "openid email",
                "state": state,
                "nonce": nonce,
                "code_challenge": challenge,
                "code_challenge_method": "S256",
                "prompt": "select_account",
            }
        )
        return AuthRequest(f"{AUTHORIZATION_ENDPOINT}?{query}", state, nonce, verifier)

    def identity(self, code: str, code_verifier: str, nonce: str) -> GoogleIdentity:
        try:
            response = httpx.post(
                TOKEN_ENDPOINT,
                data={
                    "code": code,
                    "client_id": self._client_id,
                    "client_secret": self._client_secret,
                    "redirect_uri": self._redirect_uri,
                    "grant_type": "authorization_code",
                    "code_verifier": code_verifier,
                },
                timeout=TIMEOUT_SECONDS,
            )
            if response.status_code != 200:
                raise GoogleError("token exchange rejected")
            id_token = response.json()["id_token"]
            signing_key = self._jwks.get_signing_key_from_jwt(id_token)
            claims = jwt.decode(
                id_token,
                signing_key.key,
                algorithms=["RS256"],
                audience=self._client_id,
                options={"require": ["exp", "iat", "iss", "sub", "aud"]},
            )
        except (httpx.HTTPError, jwt.PyJWTError, KeyError, ValueError):
            logger.warning("google sign-in failed")
            raise GoogleError("google sign-in failed") from None
        if claims["iss"] not in ISSUERS or not secrets.compare_digest(
            str(claims.get("nonce", "")), nonce
        ):
            raise GoogleError("invalid id token")
        email = claims.get("email")
        if not isinstance(email, str):
            raise GoogleError("no email")
        return GoogleIdentity(
            sub=str(claims["sub"]),
            email=email.strip().lower(),
            email_verified=claims.get("email_verified") is True,
        )
