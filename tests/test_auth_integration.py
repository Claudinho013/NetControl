import json
import secrets
from datetime import timedelta
from http.client import HTTPConnection
from test_device_crud import DatabaseApiCase, DEVICES
from app.core.auth import digest, hasher, now
from app.models.auth import User, LoginSession


class AuthIntegrationTests(DatabaseApiCase):
    def call(self, method, path, body=None, token='', csrf=True):
        headers = {'Content-Type': 'application/json'}
        if csrf:
            headers['X-NetControl-Request'] = '1'
        if token:
            headers['Cookie'] = 'netcontrol_session=' + token
        conn = HTTPConnection('127.0.0.1', self.port, timeout=15)
        try:
            conn.request(method, path, json.dumps(body) if body is not None else None, headers)
            response = conn.getresponse()
            cookie = response.getheader('Set-Cookie', '')
            response.read()
            return response.status, cookie
        finally:
            conn.close()

    def account(self, role, expired=False):
        username = 'test-' + secrets.token_hex(8)
        password = secrets.token_urlsafe(24)
        token = secrets.token_urlsafe(32)
        with self.isolated_session() as db, db.begin():
            db.add(User(username=username, password_hash=hasher.hash(password), role=role, active=True))
            db.flush()
            db.add(LoginSession(digest=digest(token), username=username, expires=now()+timedelta(hours=-1 if expired else 1)))
        return username, password, token

    def test_anonymous_and_expired(self):
        self.assertEqual(self.call('GET', DEVICES)[0], 401)
        _, _, token = self.account('viewer', expired=True)
        self.assertEqual(self.call('GET', DEVICES, token=token)[0], 401)

    def test_roles_and_csrf(self):
        for role in ('viewer', 'operator', 'administrator'):
            _, _, token = self.account(role)
            self.assertEqual(self.call('GET', DEVICES, token=token)[0], 200)
            self.assertEqual(self.call('GET', '/api/v1/auth/users', token=token)[0], 200 if role == 'administrator' else 403)
            self.assertEqual(self.call('POST', DEVICES, self.body, token, csrf=False)[0], 403)
            self.assertEqual(self.call('POST', DEVICES, self.body, token)[0], 403 if role == 'viewer' else 201)
            self.assertEqual(self.call('DELETE', DEVICES+'/00000000-0000-4000-8000-000000000001', token=token)[0], 404 if role == 'administrator' else 403)

    def test_login_logout(self):
        username, password, _ = self.account('viewer')
        path = '/api/v1/auth/'
        self.assertEqual(self.call('POST', path+'login', dict(username=username,password='wrong'))[0], 401)
        status, cookie = self.call('POST', path+'login', dict(username=username,password=password))
        self.assertEqual(status, 200)
        self.assertIn('httponly', cookie.lower())
        self.assertIn('samesite=strict', cookie.lower())
        token = cookie.split(';')[0].split('=',1)[1]
        self.assertEqual(self.call('GET', path+'me', token=token)[0], 200)
        self.assertEqual(self.call('POST', path+'logout', token=token)[0], 204)
        self.assertEqual(self.call('GET', path+'me', token=token)[0], 401)

    def test_password_revokes_session(self):
        _, password, token = self.account('viewer')
        self.assertEqual(self.call('POST', '/api/v1/auth/password', dict(old_password=password,new_password=secrets.token_urlsafe(24)), token)[0], 204)
        self.assertEqual(self.call('GET', DEVICES, token=token)[0], 401)

    def test_login_limit_isolated_by_username(self):
        first, password, _ = self.account('viewer')
        second, second_password, _ = self.account('viewer')
        path = '/api/v1/auth/login'
        for _ in range(5):
            self.assertEqual(self.call('POST', path, dict(username=first, password='wrong'))[0], 401)
        self.assertEqual(self.call('POST', path, dict(username=first, password=password))[0], 429)
        self.assertEqual(self.call('POST', path, dict(username=second, password=second_password))[0], 200)
