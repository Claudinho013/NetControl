import hashlib
from datetime import datetime, timezone
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import HTTPException, Request
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from app.db.session import SessionLocal
from app.models.auth import User, LoginSession

hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)
DUMMY = hasher.hash('not-a-real-account')
COOKIE = 'netcontrol_session'

def now():
    return datetime.now(timezone.utc)

def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()

def verify(encoded, password):
    try:
        return hasher.verify(encoded, password)
    except (VerificationError, InvalidHashError):
        return False

def csrf(request):
    # Custom header forces preflight for cross-origin browser requests.
    if request.headers.get('x-netcontrol-request') != '1':
        raise HTTPException(403, 'Missing request header')
    if request.headers.get('sec-fetch-site') == 'cross-site':
        raise HTTPException(403, 'Cross-site request')

def current_user(request: Request):
    token = request.cookies.get(COOKIE, '')
    if not token or len(token) > 128:
        raise HTTPException(401, 'Authentication required')
    try:
        with SessionLocal() as db:
            user = db.scalar(select(User).join(LoginSession).where(LoginSession.digest == digest(token), LoginSession.expires > now(), User.active.is_(True)))
            if user is None:
                raise HTTPException(401, 'Authentication required')
            return {'username': user.username, 'role': user.role}
    except SQLAlchemyError:
        raise HTTPException(503, "Database unavailable") from None

def protect(request: Request):
    user = current_user(request)
    if request.method not in ('GET', 'HEAD', 'OPTIONS'):
        csrf(request)
        if user['role'] == 'viewer' or (request.method == 'DELETE' and user['role'] != 'administrator'):
            raise HTTPException(403, 'Permission denied')
    return user
