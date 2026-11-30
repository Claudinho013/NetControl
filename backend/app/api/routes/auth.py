import secrets
from datetime import timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select, delete, func, text
from app.core.auth import COOKIE, DUMMY, csrf, current_user, digest, hasher, now, verify
from app.db.session import SessionLocal
from app.models.auth import User, LoginSession, AuthEvent
from app.core.config import settings

router = APIRouter(prefix='/auth', tags=['Authentication'])
Role = Literal['administrator', 'operator', 'viewer']
class Credentials(BaseModel):
    username: str = Field(pattern=r'^[a-z0-9_.-]{3,64}$')
    password: str = Field(min_length=1, max_length=256)
class NewUser(Credentials):
    password: str = Field(min_length=12, max_length=256)
    role: Role
class PasswordChange(BaseModel):
    old_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)
class UserUpdate(BaseModel):
    role: Role
    active: bool

def event(db, username, name):
    db.add(AuthEvent(username=username, event=name, created=now()))

def admin(request: Request):
    user = current_user(request)
    if user['role'] != 'administrator':
        raise HTTPException(403, 'Permission denied')
    return user

def public(user):
    return dict(username=user.username, role=user.role, active=user.active)

@router.post('/login')
def login(data: Credentials, request: Request, response: Response):
    csrf(request)
    with SessionLocal() as db:
        # Serialize login admission across processes; local deployment only.
        db.execute(text('SELECT pg_advisory_xact_lock(140001)'))
        count = db.scalar(select(func.count()).select_from(AuthEvent).where(AuthEvent.event == 'login_failed', AuthEvent.username == data.username, AuthEvent.created > now()-timedelta(minutes=5)))
        if count >= 5:
            raise HTTPException(429, 'Too many attempts; try again later')
        user = db.get(User, data.username)
        valid = verify(user.password_hash if user else DUMMY, data.password)
        if not user or not valid or not user.active:
            event(db, data.username, 'login_failed'); db.commit()
            raise HTTPException(401, 'Invalid credentials')
        token = secrets.token_urlsafe(32)
        db.execute(delete(LoginSession).where(LoginSession.expires <= now()))
        old = request.cookies.get(COOKIE, '')
        if old:
            db.execute(delete(LoginSession).where(LoginSession.digest == digest(old)))
        db.add(LoginSession(digest=digest(token), username=user.username, expires=now()+timedelta(hours=8)))
        result = public(user)
        event(db, user.username, 'login_success'); db.commit()
    response.set_cookie(COOKIE, token, httponly=True, secure=settings.AUTH_COOKIE_SECURE, samesite='strict', max_age=28800, path='/')
    return result

@router.get('/me')
def me(user=Depends(current_user)):
    return user

@router.post('/logout', status_code=204)
def logout(request: Request):
    csrf(request)
    with SessionLocal() as db:
        token = request.cookies.get(COOKIE, '')
        session = db.get(LoginSession, digest(token)) if token else None
        if session:
            event(db, session.username, 'logout'); db.delete(session); db.commit()
    response = Response(status_code=204)
    response.delete_cookie(COOKIE, path='/', secure=settings.AUTH_COOKIE_SECURE, httponly=True, samesite='strict')
    return response

@router.post('/password', status_code=204)
def password(data: PasswordChange, request: Request, actor=Depends(current_user)):
    csrf(request)
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.username == actor['username']).with_for_update())
        if not user or not verify(user.password_hash, data.old_password):
            raise HTTPException(400, 'Invalid current password')
        user.password_hash = hasher.hash(data.new_password)
        db.execute(delete(LoginSession).where(LoginSession.username == user.username))
        event(db, user.username, 'password_changed'); db.commit()
    return Response(status_code=204)

@router.get('/users')
def users(actor=Depends(admin)):
    with SessionLocal() as db:
        return [public(u) for u in db.scalars(select(User).order_by(User.username))]

@router.post('/users', status_code=201)
def create(data: NewUser, request: Request, actor=Depends(admin)):
    csrf(request)
    with SessionLocal() as db:
        db.execute(text('SELECT pg_advisory_xact_lock(140002)'))
        if db.get(User, data.username):
            raise HTTPException(409, 'Username already exists')
        user = User(username=data.username, password_hash=hasher.hash(data.password), role=data.role, active=True)
        db.add(user); event(db, actor['username'], 'user_created'); db.commit()
        return public(user)

@router.patch('/users/{username}')
def update(username: str, data: UserUpdate, request: Request, actor=Depends(admin)):
    csrf(request)
    if username == actor['username']:
        raise HTTPException(400, 'Cannot change own role or status')
    with SessionLocal() as db:
        db.execute(text('SELECT pg_advisory_xact_lock(140002)'))
        user = db.get(User, username)
        if not user:
            raise HTTPException(404, 'User not found')
        if user.role == 'administrator' and user.active and (not data.active or data.role != 'administrator'):
            count = db.scalar(select(func.count()).select_from(User).where(User.role == 'administrator', User.active.is_(True)))
            if count <= 1:
                raise HTTPException(409, 'Last administrator')
        user.role = data.role; user.active = data.active
        db.execute(delete(LoginSession).where(LoginSession.username == username))
        event(db, actor['username'], 'user_updated'); db.commit()
        return public(user)
