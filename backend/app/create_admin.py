import getpass
import re
from sqlalchemy import select, text
from app.db.session import SessionLocal
from app.models.auth import User
from app.core.auth import hasher

def main():
    username = input('Administrator username: ').strip()
    if not re.fullmatch(r'[a-z0-9_.-]{3,64}', username):
        raise SystemExit('Invalid username')
    password = getpass.getpass('Password (12+ characters): ')
    if not 12 <= len(password) <= 256 or password != getpass.getpass('Confirm password: '):
        raise SystemExit('Invalid password or mismatch')
    with SessionLocal() as db:
        db.execute(text('SELECT pg_advisory_xact_lock(140002)'))
        if db.scalar(select(User.username).where(User.role == 'administrator', User.active.is_(True))) or db.get(User, username):
            raise SystemExit('Administrator or username already exists')
        db.add(User(username=username, password_hash=hasher.hash(password), role='administrator', active=True)); db.commit()
    print('Administrator created')

if __name__ == '__main__':
    main()
